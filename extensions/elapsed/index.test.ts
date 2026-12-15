import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import elapsed from "./index.ts";

type Handler = (event: unknown, ctx: ExtensionContext) => unknown;
type Renderer = (entry: unknown, options: unknown, theme: { fg: (color: string, text: string) => string }) => {
	render(width: number): readonly string[];
};

function setup() {
	vi.useFakeTimers();
	vi.setSystemTime(1_000_000);

	const handlers = new Map<string, Handler[]>();
	const renderers = new Map<string, Renderer>();
	const entries: Array<{ type: string; data: unknown }> = [];
	const setWorkingMessage = vi.fn();

	const pi = {
		on(event: string, handler: Handler) {
			handlers.set(event, [...(handlers.get(event) ?? []), handler]);
		},
		registerEntryRenderer(type: string, renderer: Renderer) {
			renderers.set(type, renderer);
		},
		appendEntry(type: string, data: unknown) {
			entries.push({ type, data });
		},
	} as unknown as ExtensionAPI;

	const ctx = { ui: { setWorkingMessage } } as unknown as ExtensionContext;
	elapsed(pi);

	const emit = async (event: string, payload: unknown = {}) => {
		for (const handler of handlers.get(event) ?? []) await handler(payload, ctx);
	};

	return { renderers, entries, emit, messages: () => setWorkingMessage.mock.calls.map((call) => call[0]) };
}

describe("elapsed extension", () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => vi.useRealTimers());

	it("formats entry durations", () => {
		const { renderers } = setup();
		const theme = { fg: (_color: string, text: string) => text };
		const render = (data?: { durationMs: number }) =>
			renderers.get("elapsed")!({ type: "elapsed", data }, {}, theme).render(120).join("");

		expect(render({ durationMs: 59_999 })).toContain("59s");
		expect(render({ durationMs: 65_000 })).toContain("1m05s");
		expect(render({ durationMs: 3_661_000 })).toContain("1h01m");
		expect(render()).toContain("0s");
	});

	it("updates the working message while the agent runs", async () => {
		const { emit, messages } = setup();

		await emit("agent_start");
		await vi.advanceTimersByTimeAsync(3_500);

		expect(messages()).toEqual(["Working… 0s", "Working… 1s", "Working… 2s", "Working… 3s"]);
	});

	it("does not reset elapsed time when agent_start fires again", async () => {
		const { emit, messages } = setup();

		await emit("agent_start");
		await vi.advanceTimersByTimeAsync(4_000);
		await emit("agent_start");

		expect(messages().at(-1)).toBe("Working… 4s");
	});

	it("records the duration and stops the timer when settled", async () => {
		const { emit, entries, messages } = setup();

		await emit("agent_start");
		await vi.advanceTimersByTimeAsync(65_000);
		await emit("agent_settled");

		expect(entries).toEqual([{ type: "elapsed", data: { durationMs: 65_000 } }]);
		expect(messages().at(-1)).toBeUndefined();
		const count = messages().length;
		await vi.advanceTimersByTimeAsync(5_000);
		expect(messages().length).toBe(count);
	});

	it("does not record an entry when settling without a start", async () => {
		const { emit, entries } = setup();

		await emit("agent_settled");

		expect(entries).toEqual([]);
	});

	it("resets state on session_start", async () => {
		const { emit, entries, messages } = setup();

		await emit("agent_start");
		await vi.advanceTimersByTimeAsync(5_000);
		await emit("session_start", { reason: "resume" });
		await vi.advanceTimersByTimeAsync(5_000);

		expect(messages().at(-1)).toBeUndefined();
		await emit("agent_settled");
		expect(entries).toEqual([]);
	});

	it("stops the timer on session_shutdown", async () => {
		const { emit, messages } = setup();

		await emit("agent_start");
		await vi.advanceTimersByTimeAsync(2_000);
		await emit("session_shutdown", { reason: "quit" });
		const count = messages().length;
		await vi.advanceTimersByTimeAsync(5_000);

		expect(messages().length).toBe(count);
	});
});
