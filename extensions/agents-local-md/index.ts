/**
 * AGENTS.local.md Extension
 *
 * Pi discovers AGENTS.md / CLAUDE.md but not their `.local.md` variants. Other
 * harnesses treat AGENTS.local.md as a private, git-ignored supplement for
 * personal instructions that should not be committed for the team. This
 * extension loads it from the working directory and every ancestor directory
 * and injects it into the system prompt as an extra context file, rendered
 * exactly like Pi renders AGENTS.md.
 *
 * Files are re-read on every run, so edits apply from the next turn; Pi diffs
 * the section between runs, so the provider prompt cache survives turns where
 * nothing changed. `--no-context-files` is respected: when context loading is
 * disabled, the extension contributes nothing.
 */

import { readFileSync, realpathSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

const FILENAME = "AGENTS.local.md";

/** Files Pi discovers on its own; used to detect disabled context loading. */
const STANDARD_CANDIDATES = ["AGENTS.override.md", "AGENTS.md", "AGENTS.MD", "CLAUDE.md", "CLAUDE.MD"];

export interface ContextFile {
	path: string;
	content: string;
}

function stripBom(text: string): string {
	return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

/** Canonical path with normalized casing — the dedupe key across symlinked or differently cased paths. */
function pathKey(path: string): string {
	let canonical: string;
	try {
		canonical = realpathSync(path);
	} catch {
		canonical = resolve(path);
	}
	return process.platform === "win32" ? canonical.toLowerCase() : canonical;
}

function isFile(path: string): boolean {
	try {
		return statSync(path).isFile();
	} catch {
		return false;
	}
}

/** Returns null when the file is missing, unreadable, or whitespace-only. */
function readIfFile(path: string): string | null {
	if (!isFile(path)) return null;
	try {
		const content = stripBom(readFileSync(path, "utf-8"));
		return content.trim().length > 0 ? content : null;
	} catch {
		return null;
	}
}

/** Directories from `cwd` up to the filesystem root, root-most first. */
export function ancestorDirs(cwd: string): string[] {
	const dirs: string[] = [];
	let current = resolve(cwd);
	while (true) {
		dirs.push(current);
		const parent = dirname(current);
		if (parent === current) break;
		current = parent;
	}
	return dirs.reverse();
}

/** Load AGENTS.local.md from `cwd` and every ancestor, root-most first — Pi's context-file order. */
export function loadLocalFiles(cwd: string): ContextFile[] {
	const files: ContextFile[] = [];
	const seen = new Set<string>();
	for (const dir of ancestorDirs(cwd)) {
		const candidate = join(dir, FILENAME);
		const content = readIfFile(candidate);
		if (content === null) continue;
		const key = pathKey(candidate);
		if (seen.has(key)) continue;
		seen.add(key);
		files.push({ path: candidate, content });
	}
	return files;
}

/** True when a standard context file exists in the project but Pi loaded none — i.e. `--no-context-files` is active. */
export function isContextLoadingDisabled(baseFiles: readonly ContextFile[], cwd: string): boolean {
	if (baseFiles.length > 0) return false;
	return ancestorDirs(cwd).some((dir) => STANDARD_CANDIDATES.some((name) => isFile(join(dir, name))));
}

/**
 * Local files land right after their same-directory sibling; leftovers append
 * root-most-first; a file already in the base list is refreshed in place.
 */
export function mergeContextFiles(base: readonly ContextFile[], local: readonly ContextFile[]): ContextFile[] {
	const result = [...base];
	const indexByKey = new Map<string, number>();
	result.forEach((file, index) => indexByKey.set(pathKey(file.path), index));

	const byDir = new Map<string, ContextFile>();
	for (const file of local) {
		const existing = indexByKey.get(pathKey(file.path));
		if (existing !== undefined) {
			result[existing] = { ...result[existing], content: file.content };
			continue;
		}
		byDir.set(pathKey(dirname(file.path)), file);
	}

	for (let i = result.length - 1; i >= 0; i--) {
		const dirKey = pathKey(dirname(result[i].path));
		const sibling = byDir.get(dirKey);
		if (!sibling) continue;
		result.splice(i + 1, 0, sibling);
		byDir.delete(dirKey);
	}
	// Map iteration keeps insertion order, i.e. root-most first.
	for (const file of byDir.values()) result.push(file);
	return result;
}

export default function (pi: ExtensionAPI) {
	pi.on("before_agent_start", async (event) => {
		const options = event.systemPromptOptions;
		const { cwd, contextFiles } = options;
		if (!cwd) return;
		if (isContextLoadingDisabled(contextFiles, cwd)) return;
		const local = loadLocalFiles(cwd);
		if (local.length === 0) return;
		options.contextFiles = mergeContextFiles(contextFiles, local);
	});
}
