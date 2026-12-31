import { afterEach, describe, expect, it } from "vitest";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import agentsLocalMd, {
	ancestorDirs,
	ContextFile,
	isContextLoadingDisabled,
	loadLocalFiles,
	mergeContextFiles,
} from "./index.ts";

type Handler = (event: unknown, ctx: ExtensionContext) => unknown;

const createdDirs: string[] = [];

afterEach(() => {
	while (createdDirs.length > 0) rmSync(createdDirs.pop()!, { recursive: true, force: true });
});

/** A nested `root/project/sub` tree; all three directories exist. */
function makeTree(): { root: string; project: string; sub: string } {
	const root = mkdtempSync(join(tmpdir(), "agents-local-"));
	createdDirs.push(root);
	const project = join(root, "project");
	const sub = join(project, "sub");
	mkdirSync(project, { recursive: true });
	mkdirSync(sub);
	return { root, project, sub };
}

function file(path: string, content: string): ContextFile {
	return { path, content };
}

function setup() {
	const handlers = new Map<string, Handler[]>();
	const pi = {
		on(event: string, handler: Handler) {
			handlers.set(event, [...(handlers.get(event) ?? []), handler]);
		},
	} as unknown as ExtensionAPI;

	agentsLocalMd(pi);

	const emit = async (event: unknown) => {
		for (const handler of handlers.get("before_agent_start") ?? []) await handler(event, {} as ExtensionContext);
	};

	return { emit };
}

describe("ancestorDirs", () => {
	it("walks up to the filesystem root, root-most first", () => {
		const { root, project, sub } = makeTree();
		const dirs = ancestorDirs(sub);
		expect(dirs[0]).toBe(dirname(dirs[0])); // filesystem root has no parent
		expect(dirs.at(-1)).toBe(sub);
		expect(dirs.slice(-3)).toEqual([root, project, sub]);
	});
});

describe("loadLocalFiles", () => {
	it("finds AGENTS.local.md in the working directory", () => {
		const { root } = makeTree();
		writeFileSync(join(root, "AGENTS.local.md"), "local rules");
		expect(loadLocalFiles(root)).toEqual([file(join(root, "AGENTS.local.md"), "local rules")]);
	});

	it("walks up to ancestor directories when cwd has none", () => {
		const { root, sub } = makeTree();
		writeFileSync(join(root, "AGENTS.local.md"), "root local");
		expect(loadLocalFiles(sub)).toEqual([file(join(root, "AGENTS.local.md"), "root local")]);
	});

	it("orders files root-most first, like Pi renders context files", () => {
		const { root, project, sub } = makeTree();
		writeFileSync(join(project, "AGENTS.local.md"), "project local");
		writeFileSync(join(root, "AGENTS.local.md"), "root local");
		expect(loadLocalFiles(sub).map((f) => f.content)).toEqual(["root local", "project local"]);
	});

	it("returns nothing when no AGENTS.local.md exists", () => {
		const { sub } = makeTree();
		writeFileSync(join(sub, "AGENTS.md"), "not local");
		expect(loadLocalFiles(sub)).toEqual([]);
	});

	it("skips whitespace-only files", () => {
		const { root } = makeTree();
		writeFileSync(join(root, "AGENTS.local.md"), "  \n\t\n");
		expect(loadLocalFiles(root)).toEqual([]);
	});

	it("dedupes a file reached through a symlinked path", () => {
		const { root, project } = makeTree();
		writeFileSync(join(root, "AGENTS.local.md"), "root local");
		symlinkSync(root, join(project, "linked"), "dir");
		const linked = join(project, "linked");
		// Two walk entries pointing at the same real file load once.
		expect(loadLocalFiles(linked).map((f) => f.content)).toEqual(["root local"]);
	});
});

describe("isContextLoadingDisabled", () => {
	it("is true when a standard context file exists but Pi loaded none", () => {
		const { root } = makeTree();
		writeFileSync(join(root, "AGENTS.md"), "project rules");
		expect(isContextLoadingDisabled([], root)).toBe(true);
	});

	it("is true when the standard file is in an ancestor directory", () => {
		const { root, sub } = makeTree();
		writeFileSync(join(root, "CLAUDE.md"), "project rules");
		expect(isContextLoadingDisabled([], sub)).toBe(true);
	});

	it("is false when Pi loaded context files", () => {
		const { root } = makeTree();
		writeFileSync(join(root, "AGENTS.md"), "project rules");
		expect(isContextLoadingDisabled([file(join(root, "AGENTS.md"), "project rules")], root)).toBe(false);
	});

	it("is false when no standard context file exists", () => {
		const { root } = makeTree();
		expect(isContextLoadingDisabled([], root)).toBe(false);
	});
});

describe("mergeContextFiles", () => {
	it("inserts a local file right after its sibling from the same directory", () => {
		const { root } = makeTree();
		const agents = file(join(root, "AGENTS.md"), "project rules");
		const local = file(join(root, "AGENTS.local.md"), "local rules");
		expect(mergeContextFiles([agents], [local])).toEqual([agents, local]);
	});

	it("leaves directories without a local file untouched", () => {
		const { root, project } = makeTree();
		const agents = file(join(root, "AGENTS.md"), "root rules");
		const local = file(join(project, "AGENTS.local.md"), "project local");
		expect(mergeContextFiles([agents], [local])).toEqual([agents, local]);
	});

	it("appends leftovers without a sibling last, root-most first", () => {
		const { root, project, sub } = makeTree();
		const agents = file(join(sub, "AGENTS.md"), "sub rules");
		const rootLocal = file(join(root, "AGENTS.local.md"), "root local");
		const projectLocal = file(join(project, "AGENTS.local.md"), "project local");
		expect(mergeContextFiles([agents], [rootLocal, projectLocal])).toEqual([
			agents,
			rootLocal,
			projectLocal,
		]);
	});

	it("refreshes content in place for a local file already present in the base list", () => {
		const { root } = makeTree();
		const base = file(join(root, "AGENTS.local.md"), "stale content");
		expect(mergeContextFiles([base], [file(join(root, "AGENTS.local.md"), "fresh content")])).toEqual([
			file(join(root, "AGENTS.local.md"), "fresh content"),
		]);
	});

	it("returns the base unchanged when no local files are pending", () => {
		const { root } = makeTree();
		const agents = file(join(root, "AGENTS.md"), "project rules");
		expect(mergeContextFiles([agents], [])).toEqual([agents]);
	});
});

describe("extension", () => {
	it("merges AGENTS.local.md into contextFiles on before_agent_start", async () => {
		const { root, project } = makeTree();
		writeFileSync(join(root, "AGENTS.md"), "root rules");
		writeFileSync(join(project, "AGENTS.local.md"), "project local");
		const { emit } = setup();
		const options = {
			cwd: project,
			contextFiles: [file(join(root, "AGENTS.md"), "root rules")],
		};
		await emit({ systemPromptOptions: options });
		expect(options.contextFiles.map((f) => f.content)).toEqual(["root rules", "project local"]);
	});

	it("re-reads the file, so edits apply from the next run", async () => {
		const { root } = makeTree();
		const localPath = join(root, "AGENTS.local.md");
		writeFileSync(localPath, "v1");
		const { emit } = setup();
		const options = { cwd: root, contextFiles: [] as ContextFile[] };
		await emit({ systemPromptOptions: options });
		expect(options.contextFiles.map((f) => f.content)).toEqual(["v1"]);
		writeFileSync(localPath, "v2");
		await emit({ systemPromptOptions: options });
		expect(options.contextFiles.map((f) => f.content)).toEqual(["v2"]);
	});

	it("leaves contextFiles alone when no AGENTS.local.md exists", async () => {
		const { root } = makeTree();
		const { emit } = setup();
		const options = { cwd: root, contextFiles: [file(join(root, "AGENTS.md"), "root rules")] };
		await emit({ systemPromptOptions: options });
		expect(options.contextFiles).toEqual([file(join(root, "AGENTS.md"), "root rules")]);
	});

	it("contributes nothing when context loading is disabled", async () => {
		const { root } = makeTree();
		writeFileSync(join(root, "AGENTS.md"), "root rules");
		writeFileSync(join(root, "AGENTS.local.md"), "project local");
		const { emit } = setup();
		const options = { cwd: root, contextFiles: [] as ContextFile[] };
		await emit({ systemPromptOptions: options });
		expect(options.contextFiles).toEqual([]);
	});
});
