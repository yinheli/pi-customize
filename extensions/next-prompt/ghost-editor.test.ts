import { describe, expect, it, vi } from "vitest";
import { visibleWidth } from "@earendil-works/pi-tui";
import type { EditorTheme, TUI } from "@earendil-works/pi-tui";
import { GhostEditor } from "./ghost-editor.ts";

function makeEditor(dim?: (text: string) => string) {
	const tui = { requestRender: vi.fn(), terminal: { rows: 30 } } as unknown as TUI;
	const theme = { borderColor: (s: string) => s } as unknown as EditorTheme;
	const keybindings = { matches: () => false } as never;
	return new GhostEditor(tui, theme, keybindings, dim ? { dim } : undefined);
}

describe("GhostEditor", () => {
	it("tab inserts the ghost text and clears it", () => {
		const editor = makeEditor();
		editor.setGhostText("run the tests");
		editor.handleInput("\t");
		expect(editor.getText()).toBe("run the tests");
		expect(editor.getGhostText()).toBeNull();
	});

	it("hides the ghost once the editor has text", () => {
		const editor = makeEditor();
		editor.setGhostText("run the tests");
		editor.handleInput("x");
		expect(editor.getGhostText()).toBeNull();
		const lines = editor.render(80);
		expect(lines.join("\n")).not.toContain("run the tests");
	});

	it("renders the ghost dim after the cursor on an empty editor", () => {
		const editor = makeEditor((text) => `<${text}>`);
		editor.setGhostText("run the tests");
		const lines = editor.render(80);
		expect(lines[1]).toContain("<run the tests>");
	});

	it("truncates long ghost text to the editor width", () => {
		const editor = makeEditor();
		editor.setGhostText("first part\nsecond part that keeps going on and on and on and on");
		const lines = editor.render(40);
		expect(visibleWidth(lines[1])).toBeLessThanOrEqual(40);
		expect(lines[1]).toContain("first part");
	});
});
