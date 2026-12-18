/**
 * After each run settles, asks the session model for one follow-up prompt based
 * on the last assistant output and renders it as dim ghost text in the empty
 * editor; Tab accepts it.
 */

import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import type { Context, TextContent } from "@earendil-works/pi-ai";
import { GhostEditor } from "./ghost-editor.ts";

const MAX_OUTPUT_CHARS = 6000;
const MAX_SUGGESTION_CHARS = 2000;
const MAX_TOKENS = 700;

type AnyMessage = { role: string; content?: unknown };
type AnyEntry = { type?: string; message?: unknown };

function lastSessionAssistantText(ctx: ExtensionContext): string | null {
	for (const entry of [...ctx.sessionManager.getBranch()].reverse() as AnyEntry[]) {
		if (entry?.type !== "message") continue;
		const text = lastAssistantText([entry.message]);
		if (text) return text;
	}
	return null;
}

export function lastAssistantText(messages: readonly unknown[]): string | null {
	for (let i = messages.length - 1; i >= 0; i--) {
		const message = messages[i] as AnyMessage | undefined;
		if (message?.role !== "assistant" || !Array.isArray(message.content)) continue;
		const text = (message.content as Array<{ type?: string; text?: string }>)
			.filter((block) => block?.type === "text" && typeof block.text === "string")
			.map((block) => block.text as string)
			.join("\n")
			.trim();
		if (!text) continue;
		return text.length > MAX_OUTPUT_CHARS ? `…${text.slice(-MAX_OUTPUT_CHARS)}` : text;
	}
	return null;
}

export function cleanSuggestion(raw: string): string | null {
	const cleaned = raw
		.trim()
		.replace(/^["'`*]+/, "")
		.replace(/["'`*]+$/, "")
		.trim();
	if (!cleaned) return null;
	return cleaned.length > MAX_SUGGESTION_CHARS
		? `${cleaned.slice(0, MAX_SUGGESTION_CHARS - 1)}…`
		: cleaned;
}

function buildRequest(lastOutput: string): Context {
	return {
		messages: [
			{
				role: "user",
				timestamp: Date.now(),
				content: [
					"Predict the user's next input for a coding agent session.",
					"",
					"The assistant just replied (below). Write the exact text the user would type next — in their voice, as an instruction to the agent, not a question about the reply.",
					"",
					"Priority (use the first that applies):",
					"1. The reply offers options, alternatives, or asks the user to choose — write the user picking the option they would most likely take (confirmation, choice, or the command itself).",
					"2. The reply recommends or offers a next action — write the user approving or requesting it, e.g. \"run the tests then commit\".",
					"3. Otherwise — write the most useful continuation of the work.",
					"",
					"Rules:",
					"- Raw text only: no quotes, no explanation, no markdown, no trailing punctuation.",
					"- At most 255 words; shorter is better.",
					"- Same language as the reply.",
					"- Output nothing if no sensible next step exists.",
					"",
					"Assistant's last reply:",
					"<reply>",
					lastOutput,
					"</reply>",
				].join("\n"),
			},
		],
	};
}

async function generateSuggestion(ctx: ExtensionContext, lastOutput: string): Promise<string | null> {
	const model = ctx.model;
	if (!model) return null;
	const response = await ctx.modelRegistry
		.streamSimple(model, buildRequest(lastOutput), { reasoning: "minimal", maxTokens: MAX_TOKENS })
		.result();
	if (response.stopReason === "error" || response.errorMessage) return null;
	const text = response.content
		.filter((block): block is TextContent => block.type === "text")
		.map((block) => block.text)
		.join("\n");
	return cleanSuggestion(text);
}

export default function (pi: ExtensionAPI) {
	let suggestion: string | null = null;
	let capturedMessages: readonly unknown[] | null = null;
	// Only set in TUI mode; generation is skipped when null.
	let editorRef: GhostEditor | null = null;
	// Incremented by newer triggers to discard in-flight generations.
	let generationToken = 0;

	const syncGhost = () => editorRef?.setGhostText(suggestion);

	const generate = (ctx: ExtensionContext, lastOutput: string) => {
		if (!editorRef) return;
		const token = ++generationToken;
		void generateSuggestion(ctx, lastOutput)
			.then((next) => {
				if (token !== generationToken) return;
				suggestion = next;
				syncGhost();
			})
			.catch(() => {});
	};

	const applySettledSuggestion = async (ctx: ExtensionContext, lastOutput: string) => {
		if (!editorRef) return;
		const token = ++generationToken;
		const next = await generateSuggestion(ctx, lastOutput).catch(() => null);
		if (token !== generationToken) return;
		suggestion = next;
		syncGhost();
	};

	const registerEditor = (ctx: ExtensionContext) => {
		// The host clears custom editors on rebind, so re-register on every session start.
		ctx.ui.setEditorComponent((tui, theme, keybindings) => {
			const editor = new GhostEditor(tui, theme, keybindings, {
				dim: (text) => ctx.ui.theme.fg("dim", text),
			});
			editorRef = editor;
			return editor;
		});
	};

	// New run invalidates cached and in-flight suggestions.
	pi.on("agent_start", async () => {
		generationToken++;
		suggestion = null;
		syncGhost();
	});

	pi.on("agent_end", async (event) => {
		capturedMessages = event.messages;
	});

	pi.on("agent_settled", async (event, ctx) => {
		const messages = capturedMessages;
		capturedMessages = null;
		// Aborted output is a poor basis; keep the previous suggestion.
		if (event.aborted || !messages) return;
		const lastOutput = lastAssistantText(messages);
		if (!lastOutput) return;
		await applySettledSuggestion(ctx, lastOutput);
	});

	pi.on("session_start", async (event, ctx) => {
		suggestion = null;
		registerEditor(ctx);
		syncGhost();
		// Resume, fork, or reload: suggest from existing history.
		const lastOutput = lastSessionAssistantText(ctx);
		if (!lastOutput) return;
		generate(ctx, lastOutput);
	});
}
