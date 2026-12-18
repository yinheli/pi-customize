import { describe, expect, it, vi } from "vitest";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import type { EditorTheme, KeybindingsManager, TUI } from "@earendil-works/pi-tui";
import nextPrompt, { cleanSuggestion, lastAssistantText } from "./index.ts";
import { GhostEditor } from "./ghost-editor.ts";

type Handler = (event: unknown, ctx: ExtensionContext) => unknown;
type TestEditorFactory = (
	tui: TUI,
	theme: EditorTheme,
	keybindings: KeybindingsManager,
) => unknown;
type ModelResponse = string | (() => unknown);

function makeTui() {
	return { requestRender: vi.fn(), terminal: { rows: 30 } } as unknown as TUI;
}

function makeTheme() {
	return { borderColor: (s: string) => s } as unknown as EditorTheme;
}

function makeKeybindings() {
	return { matches: () => false } as unknown as KeybindingsManager;
}

function assistantMessage(text: string) {
	return {
		role: "assistant",
		content: [{ type: "text", text }],
		stopReason: "stop",
	};
}

function setup(modelResponse: ModelResponse = "run the tests", branch: unknown[] = []) {
	const handlers = new Map<string, Handler[]>();
	const editorFactories: TestEditorFactory[] = [];
	const builtEditors: GhostEditor[] = [];
	const streamSimple = vi.fn((_model: unknown, _context: unknown, _options: unknown) => ({
		result: async () =>
			typeof modelResponse === "function" ? modelResponse() : assistantMessage(modelResponse),
	}));

	const pi = {
		on(event: string, handler: Handler) {
			handlers.set(event, [...(handlers.get(event) ?? []), handler]);
		},
	} as unknown as ExtensionAPI;

	const ctx = {
		ui: {
			setEditorComponent: (factory: TestEditorFactory) => {
				editorFactories.push(factory);
				builtEditors.push(
					factory(makeTui(), makeTheme(), makeKeybindings()) as GhostEditor,
				);
			},
			theme: { fg: (_color: string, text: string) => text },
		},
		hasUI: true,
		model: {},
		modelRegistry: { streamSimple },
		sessionManager: { getBranch: () => branch },
	} as unknown as ExtensionContext;

	nextPrompt(pi);

	const emit = async (event: string, payload: unknown = {}) => {
		for (const handler of handlers.get(event) ?? []) await handler(payload, ctx);
	};

	const buildEditor = (): GhostEditor => builtEditors.at(-1)!;

	return { emit, streamSimple, buildEditor, editorFactories };
}

describe("lastAssistantText", () => {
	it("returns the last assistant text, or null if none", () => {
		const messages = [
			{ role: "user", content: [{ type: "text", text: "hi" }] },
			assistantMessage("first"),
			{ role: "user", content: [{ type: "text", text: "more" }] },
			assistantMessage("second"),
		];
		expect(lastAssistantText(messages)).toBe("second");
		expect(lastAssistantText([{ role: "user", content: [] }])).toBeNull();
		expect(lastAssistantText([])).toBeNull();
	});

	it("joins text blocks and skips non-text content", () => {
		const message = {
			role: "assistant",
			content: [
				{ type: "thinking", text: "hidden" },
				{ type: "toolCall", id: "1", name: "read" },
				{ type: "text", text: "part one" },
				{ type: "text", text: "part two" },
			],
		};
		expect(lastAssistantText([message])).toBe("part one\npart two");
	});

	it("keeps only the tail of very long output", () => {
		const text = "a".repeat(6100);
		const result = lastAssistantText([assistantMessage(text)])!;
		expect(result.startsWith("…")).toBe(true);
		expect(result.length).toBe(6001);
	});
});

describe("cleanSuggestion", () => {
	it("strips wrapping quotes and markers", () => {
		expect(cleanSuggestion('"run the tests"')).toBe("run the tests");
		expect(cleanSuggestion("`run the tests`")).toBe("run the tests");
		expect(cleanSuggestion("*run the tests*")).toBe("run the tests");
	});

	it("keeps multi-line prompts", () => {
		expect(cleanSuggestion("run the tests\nthen update the changelog")).toBe(
			"run the tests\nthen update the changelog",
		);
		expect(cleanSuggestion('"run the tests\nthen commit"')).toBe("run the tests\nthen commit");
	});

	it("caps length with an ellipsis", () => {
		const capped = cleanSuggestion("a".repeat(2500))!;
		expect(capped.length).toBe(2000);
		expect(capped.endsWith("…")).toBe(true);
	});

	it("returns null for empty replies", () => {
		expect(cleanSuggestion("")).toBeNull();
		expect(cleanSuggestion("   \n  ")).toBeNull();
		expect(cleanSuggestion('"""')).toBeNull();
	});
});

describe("next-prompt extension", () => {
	it("re-registers the editor and clears stale ghost text on session start", async () => {
		const { emit, buildEditor, editorFactories } = setup();

		await emit("session_start");
		const editor = buildEditor();
		await emit("agent_end", { messages: [assistantMessage("done")] });
		await emit("agent_settled", { aborted: false });
		expect(editor.getGhostText()).toBe("run the tests");

		await emit("session_start");
		expect(editorFactories.length).toBe(2);
		expect(buildEditor().getGhostText()).toBeNull();
	});

	it("generates one suggestion from the last output after settling", async () => {
		const { emit, streamSimple, buildEditor } = setup();

		await emit("session_start");
		const editor = buildEditor();
		expect(editor.getGhostText()).toBeNull();

		await emit("agent_end", { messages: [assistantMessage("Fixed the login bug and added tests.")] });
		await emit("agent_settled", { aborted: false });

		expect(streamSimple).toHaveBeenCalledTimes(1);
		expect(streamSimple.mock.calls[0][2]).toMatchObject({ reasoning: "minimal", maxTokens: 700 });
		expect(editor.getGhostText()).toBe("run the tests");
	});

	it("clears the ghost when a run starts", async () => {
		const { emit, buildEditor } = setup();

		await emit("session_start");
		const editor = buildEditor();
		await emit("agent_end", { messages: [assistantMessage("done")] });
		await emit("agent_settled", { aborted: false });
		expect(editor.getGhostText()).toBe("run the tests");

		await emit("agent_start");
		expect(editor.getGhostText()).toBeNull();
	});

	it("does not generate when the run was aborted", async () => {
		const { emit, streamSimple, buildEditor } = setup();

		await emit("session_start");
		const editor = buildEditor();
		await emit("agent_end", { messages: [assistantMessage("partial")] });
		await emit("agent_settled", { aborted: true });

		expect(streamSimple).not.toHaveBeenCalled();
		expect(editor.getGhostText()).toBeNull();
	});

	it("generates a suggestion from session history on resume", async () => {
		const { emit, streamSimple, buildEditor } = setup("run the tests", [
			{ type: "message", message: { role: "user", content: "hi" } },
			{ type: "message", message: assistantMessage("Fixed the login bug.") },
			{ type: "model_change" },
		]);

		await emit("session_start");
		const editor = buildEditor();
		await new Promise((resolve) => setTimeout(resolve, 0));

		expect(streamSimple).toHaveBeenCalledTimes(1);
		expect(editor.getGhostText()).toBe("run the tests");
	});

	it("does not generate on a fresh session without history", async () => {
		const { emit, streamSimple } = setup();

		await emit("session_start");
		await new Promise((resolve) => setTimeout(resolve, 0));

		expect(streamSimple).not.toHaveBeenCalled();
	});

	it("discards an in-flight history suggestion once a run starts", async () => {
		let resolveGeneration: (value: unknown) => void = () => {};
		const pending = new Promise((resolve) => {
			resolveGeneration = resolve;
		});
		const { emit, streamSimple, buildEditor } = setup(() => pending, [
			{ type: "message", message: assistantMessage("old") },
		]);

		await emit("session_start");
		const editor = buildEditor();
		await emit("agent_start");
		resolveGeneration(assistantMessage("late suggestion"));
		await new Promise((resolve) => setTimeout(resolve, 0));

		expect(streamSimple).toHaveBeenCalledTimes(1);
		expect(editor.getGhostText()).toBeNull();
	});

	it("handles generation failures by clearing the suggestion", async () => {
		const { emit, buildEditor } = setup(() => {
			throw new Error("boom");
		});

		await emit("session_start");
		const editor = buildEditor();
		await emit("agent_end", { messages: [assistantMessage("done")] });
		await expect(emit("agent_settled", { aborted: false })).resolves.toBeUndefined();
		expect(editor.getGhostText()).toBeNull();
	});
});
