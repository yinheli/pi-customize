/**
 * Partner Extension
 *
 * Appends `instructions.md` (next to this extension) as a `partner` section of
 * Pi's system prompt in every project where the package is installed. The file
 * is re-read on every run, so edits apply from the next turn without a reload.
 *
 * The section is set on `systemPromptOptions` rather than replacing the whole
 * prompt: Pi diffs sections between runs and patches only what changed, so the
 * provider prompt cache survives turns where the prompt is unchanged.
 */

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

const SECTION_KEY = "partner";

export const PROMPT_FILE = "instructions.md";

const defaultPromptPath = fileURLToPath(new URL(`./${PROMPT_FILE}`, import.meta.url));

/** Returns null when the file is missing, empty, whitespace-only, or unreadable. */
export function loadPartnerPrompt(path: string = defaultPromptPath): string | null {
	try {
		const content = readFileSync(path, "utf-8").trim();
		return content.length > 0 ? content : null;
	} catch {
		return null;
	}
}

/** Set or clear the partner section on the system prompt options. */
export function applyPartnerPrompt(
	options: { sections?: Record<string, string> } | undefined,
	prompt: string | null,
): void {
	const sections = options?.sections;
	if (!sections) return;
	if (prompt === null) delete sections[SECTION_KEY];
	else sections[SECTION_KEY] = prompt;
}

export default function (pi: ExtensionAPI) {
	pi.on("before_agent_start", async (event) => {
		applyPartnerPrompt(event.systemPromptOptions, loadPartnerPrompt());
	});
}
