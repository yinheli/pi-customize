/** CustomEditor that renders a dim next-prompt suggestion when the input is empty; Tab accepts it. */

import { CustomEditor } from "@earendil-works/pi-coding-agent";
import {
	CURSOR_MARKER,
	renderFakeCursor,
	truncateToWidth,
	visibleWidth,
} from "@earendil-works/pi-tui";
import type { EditorTheme, KeybindingsManager, TUI } from "@earendil-works/pi-tui";

export interface GhostEditorOptions {
	dim?: (text: string) => string;
}

export class GhostEditor extends CustomEditor {
	private ghostText: string | null = null;
	private readonly dim: (text: string) => string;

	constructor(
		tui: TUI,
		theme: EditorTheme,
		keybindings: KeybindingsManager,
		options?: GhostEditorOptions,
	) {
		// setEditorComponent passes the app-level manager; CustomEditor needs that type for app.* dispatch.
		super(tui, theme, keybindings as never, { embedWorkingStatus: true });
		this.dim = options?.dim ?? ((text) => text);
	}

	getGhostText(): string | null {
		return this.ghostText;
	}

	setGhostText(text: string | null): void {
		this.ghostText = text;
		this.tui.requestRender();
	}

	handleInput(data: string): void {
		if (data === "\t" && this.ghostText && this.getText() === "") {
			const suggestion = this.ghostText;
			this.ghostText = null;
			this.insertTextAtCursor(suggestion);
			return;
		}
		super.handleInput(data);
		if (this.getText() !== "") this.ghostText = null;
	}

	render(width: number): string[] {
		const lines = super.render(width);
		const ghost = this.ghostText;
		if (!ghost || this.getText() !== "" || lines.length < 3) return lines;
		// Empty editor: one content line between the borders.
		const paddingX = this.getPaddingX();
		const contentWidth = Math.max(1, width - paddingX * 2);
		const maxGhostWidth = contentWidth - 1; // one column for the cursor
		if (maxGhostWidth <= 0) return lines;
		const collapsed = ghost.replace(/\s+/g, " ").trim();
		const truncated = truncateToWidth(collapsed, maxGhostWidth);
		if (!truncated) return lines;
		const ghostWidth = visibleWidth(truncated);
		const marker = this.focused ? CURSOR_MARKER : "";
		const leftPad = " ".repeat(paddingX);
		lines[1] =
			`${leftPad}${marker}${renderFakeCursor(" ")}` +
			`${this.dim(truncated)}${" ".repeat(Math.max(0, maxGhostWidth - ghostWidth))}` +
			`${leftPad}`;
		return lines;
	}
}
