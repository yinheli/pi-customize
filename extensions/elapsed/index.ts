/**
 * Elapsed Time Extension
 *
 * Shows live elapsed time in the working indicator and appends the task
 * duration as a dim transcript line when the task settles.
 */

import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { Text } from "@earendil-works/pi-tui";

const ENTRY_TYPE = "elapsed";

interface ElapsedData {
	durationMs: number;
}

function formatDuration(ms: number): string {
	const totalSeconds = Math.floor(ms / 1000);
	const hours = Math.floor(totalSeconds / 3600);
	const minutes = Math.floor((totalSeconds % 3600) / 60);
	const seconds = totalSeconds % 60;
	if (hours > 0) return `${hours}h${String(minutes).padStart(2, "0")}m`;
	if (minutes > 0) return `${minutes}m${String(seconds).padStart(2, "0")}s`;
	return `${seconds}s`;
}

export default function (pi: ExtensionAPI) {
	pi.registerEntryRenderer<ElapsedData>(ENTRY_TYPE, (entry, _options, theme) => {
		const durationMs = entry.data?.durationMs ?? 0;
		return new Text(theme.fg("dim", `⏱ Task finished in ${formatDuration(durationMs)}`), 1, 0);
	});

	let startedAt: number | null = null;
	let timer: ReturnType<typeof setInterval> | null = null;

	const stopTimer = () => {
		if (timer) {
			clearInterval(timer);
			timer = null;
		}
	};

	const show = (ctx: ExtensionContext) => {
		if (startedAt === null) return;
		ctx.ui.setWorkingMessage(`Working… ${formatDuration(Date.now() - startedAt)}`);
	};

	pi.on("agent_start", async (_event, ctx) => {
		// Retries and queued follow-ups start a new run before the task settles.
		if (startedAt === null) startedAt = Date.now();
		if (!timer) timer = setInterval(() => show(ctx), 1000);
		show(ctx);
	});

	pi.on("agent_settled", async (_event, ctx) => {
		stopTimer();
		ctx.ui.setWorkingMessage();
		if (startedAt === null) return;
		const durationMs = Date.now() - startedAt;
		startedAt = null;
		pi.appendEntry(ENTRY_TYPE, { durationMs });
	});

	pi.on("session_start", async (_event, ctx) => {
		stopTimer();
		startedAt = null;
		ctx.ui.setWorkingMessage();
	});

	pi.on("session_shutdown", async (_event, ctx) => {
		stopTimer();
		ctx.ui.setWorkingMessage();
	});
}
