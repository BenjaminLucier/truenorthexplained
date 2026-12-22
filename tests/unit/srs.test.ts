import { describe, expect, it } from "vitest";
import {
	type Answer,
	appendAnswer,
	LEGACY_KEY,
	LOG_KEY,
	loadLog,
	MAX_ANSWERS,
	replay,
	type Store,
} from "~/lib/answer-log";
import { Memory } from "~/lib/srs";
import { dueCount, dueOrder } from "~/lib/study-picker";

const DAY = 86_400_000;
const T0 = new Date("2026-01-01T00:00:00Z");
const after = (days: number) => new Date(T0.getTime() + days * DAY);

function fakeStore(initial: Record<string, string> = {}): Store & { data: Map<string, string> } {
	const data = new Map(Object.entries(initial));
	return {
		data,
		getItem: (k) => data.get(k) ?? null,
		setItem: (k, v) => void data.set(k, v),
		removeItem: (k) => void data.delete(k),
	};
}

const blockedStore: Store = {
	getItem: () => {
		throw new Error("blocked");
	},
	setItem: () => {
		throw new Error("blocked");
	},
	removeItem: () => {
		throw new Error("blocked");
	},
};

const answer = (id: string, item: string, grade: Answer["grade"], at: Date): Answer => ({
	id,
	item,
	grade,
	at: at.getTime(),
});

describe("Memory", () => {
	it("knows nothing about an item never answered", () => {
		const memory = new Memory();
		expect(memory.recall("q", T0)).toBeUndefined();
		expect(memory.dueAt("q")).toBeUndefined();
	});

	it("recalls fully at once and less as time passes", () => {
		const memory = new Memory();
		memory.review("q", "good", T0);
		expect(memory.recall("q", T0)).toBeCloseTo(1, 3);
		const later = memory.recall("q", after(2));
		expect(later).toBeGreaterThan(0.9);
		expect(later).toBeLessThan(1);
		expect(memory.recall("q", after(60))).toBeLessThan(later!);
	});

	it("drops to 90% recall about when the item falls due", () => {
		const memory = new Memory();
		memory.review("q", "good", T0);
		const due = memory.dueAt("q")!;
		expect(memory.recall("q", due)).toBeCloseTo(0.9, 1);
		// FSRS-7 defaults: a first Good comes due in about 4.8 days.
		expect((due.getTime() - T0.getTime()) / DAY).toBeCloseTo(4.8, 1);
	});

	it("schedules a miss much sooner than a hit", () => {
		const memory = new Memory();
		memory.review("hit", "good", T0);
		memory.review("miss", "again", T0);
		expect(memory.dueAt("miss")!.getTime()).toBeLessThan(memory.dueAt("hit")!.getTime());
		expect(memory.dueAt("miss")!.getTime() - T0.getTime()).toBeLessThan(DAY);
	});

	it("spaces repeated hits further apart", () => {
		const memory = new Memory();
		let now = T0;
		const gaps: number[] = [];
		for (let i = 0; i < 4; i++) {
			memory.review("q", "good", now);
			const due = memory.dueAt("q")!;
			gaps.push((due.getTime() - now.getTime()) / DAY);
			now = due;
		}
		expect(gaps[1]).toBeGreaterThan(gaps[0]!);
		expect(gaps[2]).toBeGreaterThan(gaps[1]!);
		expect(gaps[3]).toBeGreaterThan(gaps[2]!);
	});

	it("treats an answer dated before the last one as simultaneous", () => {
		const memory = new Memory();
		memory.review("q", "good", after(5));
		expect(() => memory.review("q", "good", T0)).not.toThrow();
		expect(memory.recall("q", T0)).toBeLessThanOrEqual(1);
	});
});

describe("study order", () => {
	it("puts due first, then new, then the least likely remembered", () => {
		const memory = new Memory();
		memory.review("overdue", "good", T0);
		memory.review("less-overdue", "good", after(1));
		memory.review("fresh-ok", "good", after(9));
		memory.review("old-ok", "good", after(1));
		memory.review("old-ok", "good", after(7));
		const now = after(10);
		const order = dueOrder(
			["fresh-ok", "new-b", "less-overdue", "old-ok", "new-a", "overdue"],
			memory,
			now,
		);
		expect(order.slice(0, 2)).toEqual(["overdue", "less-overdue"]);
		expect(order.slice(2, 4)).toEqual(["new-b", "new-a"]);
		expect(order.slice(4)).toEqual(
			["old-ok", "fresh-ok"].sort((a, b) => memory.recall(a, now)! - memory.recall(b, now)!),
		);
		expect(dueCount(["overdue", "less-overdue", "fresh-ok", "new-a"], memory, now)).toBe(2);
	});
});

describe("answer log", () => {
	it("rebuilds the same memory by replaying the log", () => {
		const live = new Memory();
		const store = fakeStore();
		const grades = ["good", "good", "again", "good"] as const;
		grades.forEach((grade, i) => {
			const a = answer(`a${i}`, "q", grade, after(i * 3));
			live.review(a.item, a.grade, new Date(a.at));
			expect(appendAnswer(store, a)).toBe(true);
		});
		const rebuilt = replay(loadLog(store));
		expect(rebuilt.dueAt("q")).toEqual(live.dueAt("q"));
		expect(rebuilt.recall("q", after(20))).toBeCloseTo(live.recall("q", after(20))!, 10);
	});

	it("keeps one answer per id", () => {
		const store = fakeStore();
		const a = answer("same", "q", "good", T0);
		appendAnswer(store, a);
		appendAnswer(store, a);
		expect(loadLog(store)).toHaveLength(1);
		appendAnswer(store, answer("other", "q", "good", after(1)));
		expect(loadLog(store)).toHaveLength(2);
	});

	it("converts the old key once, then drops it", () => {
		const legacy = {
			a: { correct: true, at: "2026-01-02T00:00:00.000Z" },
			b: { correct: false, at: "2026-01-01T00:00:00.000Z" },
			junk: { correct: "yes", at: "not a date" },
		};
		const store = fakeStore({ [LEGACY_KEY]: JSON.stringify(legacy) });
		const log = loadLog(store);
		expect(log.map((x) => [x.item, x.grade])).toEqual([
			["b", "again"],
			["a", "good"],
		]);
		expect(log[1]!.at).toBe(Date.parse("2026-01-02T00:00:00.000Z"));
		expect(store.data.has(LEGACY_KEY)).toBe(false);
		expect(loadLog(store)).toEqual(log);
		expect(JSON.parse(store.data.get(LOG_KEY)!)).toHaveLength(2);
	});

	it("keeps the old key when the new log cannot be written", () => {
		const store = fakeStore({ [LEGACY_KEY]: JSON.stringify({ a: { correct: true, at: T0 } }) });
		store.setItem = () => {
			throw new Error("quota");
		};
		expect(loadLog(store)).toHaveLength(1);
		expect(store.data.has(LEGACY_KEY)).toBe(true);
	});

	it("ignores a damaged log", () => {
		expect(loadLog(fakeStore({ [LOG_KEY]: "{not json" }))).toEqual([]);
		expect(loadLog(fakeStore({ [LOG_KEY]: JSON.stringify([{ id: 1 }, "x"]) }))).toEqual([]);
	});

	it("works, remembering nothing, when storage is blocked", () => {
		expect(loadLog(blockedStore)).toEqual([]);
		expect(appendAnswer(blockedStore, answer("a", "q", "good", T0))).toBe(false);
		expect(loadLog(undefined)).toEqual([]);
		expect(appendAnswer(undefined, answer("a", "q", "good", T0))).toBe(false);
	});

	it("keeps only the newest answers past the cap", () => {
		const first = Array.from({ length: MAX_ANSWERS }, (_, i) =>
			answer(`a${i}`, "q", "good", new Date(T0.getTime() + i)),
		);
		const store = fakeStore({ [LOG_KEY]: JSON.stringify(first) });
		appendAnswer(store, answer("newest", "q", "good", after(1)));
		const log = loadLog(store);
		expect(log).toHaveLength(MAX_ANSWERS);
		expect(log[0]!.id).toBe("a1");
		expect(log.at(-1)!.id).toBe("newest");
	});
});
