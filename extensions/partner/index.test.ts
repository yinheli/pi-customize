import { afterEach, describe, expect, it } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import partner, { applyPartnerPrompt, loadPartnerPrompt, PROMPT_FILE } from "./index.ts";

type Handler = (event: unknown, ctx: ExtensionContext) => unknown;

const createdDirs: string[] = [];

afterEach(() => {
	while (createdDirs.length > 0) rmSync(createdDirs.pop()!, { recursive: true, force: true });
});

function makePromptDir(content: string | null): string {
	const dir = mkdtempSync(join(tmpdir(), "partner-"));
	createdDirs.push(dir);
	if (content !== null) writeFileSync(join(dir, PROMPT_FILE), content);
	return dir;
}

function setup() {
	const handlers = new Map<string, Handler[]>();
	const pi = {
		on(event: string, handler: Handler) {
			handlers.set(event, [...(handlers.get(event) ?? []), handler]);
		},
	} as unknown as ExtensionAPI;

	partner(pi);

	const emit = async (event: string, payload: unknown) => {
		for (const handler of handlers.get(event) ?? []) await handler(payload, {} as ExtensionContext);
	};

	return { emit, handlers };
}

describe("loadPartnerPrompt", () => {
	it("returns the trimmed file content", () => {
		const dir = makePromptDir("  \nhello partner\n");
		expect(loadPartnerPrompt(join(dir, PROMPT_FILE))).toBe("hello partner");
	});

	it("returns null for a whitespace-only file", () => {
		const dir = makePromptDir("   \n\t\n");
		expect(loadPartnerPrompt(join(dir, PROMPT_FILE))).toBeNull();
	});

	it("returns null when the file is missing", () => {
		const dir = makePromptDir(null);
		expect(loadPartnerPrompt(join(dir, PROMPT_FILE))).toBeNull();
	});

	it("picks up edits on the next read, so per-run reload reflects changes", () => {
		const path = join(makePromptDir("v1"), PROMPT_FILE);
		expect(loadPartnerPrompt(path)).toBe("v1");
		writeFileSync(path, "v2");
		expect(loadPartnerPrompt(path)).toBe("v2");
	});
});

describe("applyPartnerPrompt", () => {
	it("sets the section when a prompt is given", () => {
		const sections: Record<string, string> = {};
		applyPartnerPrompt({ sections }, "be terse");
		expect(sections["partner"]).toBe("be terse");
	});

	it("deletes a stale section when the prompt is null", () => {
		const sections: Record<string, string> = { partner: "old" };
		applyPartnerPrompt({ sections }, null);
		expect(sections).not.toHaveProperty("partner");
	});

	it("does nothing without options or sections", () => {
		expect(() => applyPartnerPrompt(undefined, "be terse")).not.toThrow();
		expect(() => applyPartnerPrompt({}, "be terse")).not.toThrow();
	});
});

describe("partner extension", () => {
	it("registers a before_agent_start handler", () => {
		const { handlers } = setup();
		expect(handlers.get("before_agent_start")).toHaveLength(1);
	});

	it("applies the shipped instructions into the section on each run", async () => {
		const { emit } = setup();
		const options = { sections: {} as Record<string, string> };
		await emit("before_agent_start", { systemPromptOptions: options });

		expect(options.sections["partner"]).toBe(loadPartnerPrompt());
		// The shipped instructions must be present, otherwise the extension is a silent no-op.
		expect(options.sections["partner"]).toBeTruthy();
	});
});
