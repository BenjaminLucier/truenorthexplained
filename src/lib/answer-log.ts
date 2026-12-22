/**
 * The answer log: every quiz answer, kept once, in localStorage. It is the source of truth; the
 * memory in srs.ts is rebuilt from it. Every access is guarded, since private windows and full
 * storage throw: the quiz then works but nothing is remembered.
 */
import { type Grade, Memory } from "./srs";

export interface Answer {
	/** Made once per answer, so a retry or a double submit is not stored twice. */
	id: string;
	item: string;
	grade: Grade;
	/** Epoch milliseconds. */
	at: number;
}

export type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export const LOG_KEY = "tne-answers-v1";
/** The old format: each question's last attempt only. Converted once, then removed. */
export const LEGACY_KEY = "tne-quiz-v1";
/**
 * Newest answers kept. An entry is about 110 bytes, so the cap is about 330 KB of the roughly 5 MB
 * localStorage gives a site, and 3000 answers is 13 passes through all 223 questions.
 */
export const MAX_ANSWERS = 3000;

function parse(raw: string | null): Answer[] {
	try {
		const value: unknown = raw ? JSON.parse(raw) : [];
		if (!Array.isArray(value)) return [];
		return value.filter(
			(a): a is Answer =>
				typeof a?.id === "string" &&
				typeof a.item === "string" &&
				(a.grade === "again" || a.grade === "good") &&
				Number.isFinite(a.at),
		);
	} catch {
		return [];
	}
}

/** Old entries become one answer each: the grade from `correct`, the time from `at`. */
function fromLegacy(raw: string | null): Answer[] {
	try {
		const value: unknown = raw ? JSON.parse(raw) : {};
		if (!value || typeof value !== "object") return [];
		const answers: Answer[] = [];
		for (const [item, attempt] of Object.entries(value)) {
			const at = Date.parse(attempt?.at);
			if (typeof attempt?.correct !== "boolean" || Number.isNaN(at)) continue;
			answers.push({
				id: `legacy-${item}`,
				item,
				grade: attempt.correct ? "good" : "again",
				at,
			});
		}
		return answers;
	} catch {
		return [];
	}
}

function save(store: Store, answers: Answer[]): boolean {
	try {
		store.setItem(LOG_KEY, JSON.stringify(answers.slice(-MAX_ANSWERS)));
		return true;
	} catch {
		return false;
	}
}

function merge(a: Answer[], b: Answer[]): Answer[] {
	const seen = new Set<string>();
	const merged = [...a, ...b].filter((x) => !seen.has(x.id) && seen.add(x.id));
	// Stable, so answers with the same time keep the order they were logged in.
	return merged.sort((x, y) => x.at - y.at);
}

/** The log, oldest first. Converts the old key first when it is there. */
export function loadLog(store: Store | undefined): Answer[] {
	if (!store) return [];
	try {
		const answers = parse(store.getItem(LOG_KEY));
		const legacy = store.getItem(LEGACY_KEY);
		if (legacy === null) return answers;
		const merged = merge(answers, fromLegacy(legacy));
		// Drop the old key only once the new log is safely written, so no progress is lost.
		if (save(store, merged)) store.removeItem(LEGACY_KEY);
		return merged;
	} catch {
		return [];
	}
}

/** Keeps one answer per id. False when storage refused it. */
export function appendAnswer(store: Store | undefined, answer: Answer): boolean {
	if (!store) return false;
	const answers = loadLog(store);
	if (answers.some((a) => a.id === answer.id)) return true;
	return save(store, merge(answers, [answer]));
}

export function clearLog(store: Store | undefined): void {
	try {
		store?.removeItem(LOG_KEY);
		store?.removeItem(LEGACY_KEY);
	} catch {
		/* storage unavailable */
	}
}

/** Rebuilds memory from the log. */
export function replay(answers: Answer[]): Memory {
	const memory = new Memory();
	for (const a of answers) memory.review(a.item, a.grade, new Date(a.at));
	return memory;
}
