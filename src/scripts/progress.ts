/**
 * Quiz progress, stored only in this browser: the answer log (lib/answer-log.ts) and the memory
 * rebuilt from it (lib/srs.ts). Private windows or blocked storage just mean progress isn't
 * remembered.
 */
import "./temporal";
import { type Answer, appendAnswer, clearLog, LOG_KEY, loadLog, replay } from "../lib/answer-log";
import type { Grade, Memory } from "../lib/srs";
import { dueCount, dueOrder } from "../lib/study-picker";

const EVENT = "tne:progress";

function store(): Storage | undefined {
	try {
		return localStorage;
	} catch {
		return undefined;
	}
}

interface Snapshot {
	memory: Memory;
	last: Map<string, Grade>;
}

// Replaying the log is cheap but not free, and every question asks: rebuild it only after a change.
let snapshot: Snapshot | undefined;

function current(): Snapshot {
	if (!snapshot) {
		const answers = loadLog(store());
		snapshot = {
			memory: replay(answers),
			last: new Map(answers.map((a: Answer) => [a.item, a.grade])),
		};
	}
	return snapshot;
}

function changed() {
	snapshot = undefined;
	window.dispatchEvent(new CustomEvent(EVENT));
}

/** The chance, 0 to 1, that the question is recalled now; undefined if it was never answered. */
export function recallOf(id: string): number | undefined {
	return current().memory.recall(id, new Date());
}

/** The average chance of recall over these questions; a question never answered counts as 0. */
export function recallAverage(ids: string[]): number {
	if (ids.length === 0) return 0;
	const now = new Date();
	const { memory } = current();
	return ids.reduce((sum, id) => sum + (memory.recall(id, now) ?? 0), 0) / ids.length;
}

export function wasMissed(id: string): boolean {
	return current().last.get(id) === "again";
}

export function wasAnswered(id: string): boolean {
	return current().last.has(id);
}

/** Due first, then new, then the least likely remembered. */
export function studyOrder(ids: string[]): string[] {
	return dueOrder(ids, current().memory, new Date());
}

export function countDue(ids: string[]): number {
	return dueCount(ids, current().memory, new Date());
}

/** Logs one answer; the same `answerId` twice is still one answer. */
export function recordAnswer(id: string, correct: boolean, answerId: string): void {
	const answer: Answer = {
		id: answerId,
		item: id,
		grade: correct ? "good" : "again",
		at: Date.now(),
	};
	appendAnswer(store(), answer);
	changed();
}

export function clearProgress(): void {
	clearLog(store());
	changed();
}

export function onProgress(callback: () => void): void {
	window.addEventListener(EVENT, callback);
	// Keep other open tabs in sync too.
	window.addEventListener("storage", (e) => {
		if (e.key === LOG_KEY || e.key === null) {
			snapshot = undefined;
			callback();
		}
	});
}
