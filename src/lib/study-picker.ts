/**
 * Which questions to show, and in what order. The scheduler (srs.ts) says what is due and how
 * likely each item is remembered; this decides what comes next.
 */
import type { Memory } from "./srs";

/** Due first (the longest overdue first), then new, then the least likely remembered. */
export function dueOrder(items: string[], memory: Memory, now: Date): string[] {
	const due: { id: string; at: number }[] = [];
	const fresh: string[] = [];
	const rest: { id: string; recall: number }[] = [];
	for (const id of items) {
		const dueAt = memory.dueAt(id);
		const recall = memory.recall(id, now);
		if (!dueAt || recall === undefined) fresh.push(id);
		else if (dueAt <= now) due.push({ id, at: dueAt.getTime() });
		else rest.push({ id, recall });
	}
	// Array.sort is stable, so ties keep the order the items came in.
	due.sort((a, b) => a.at - b.at);
	rest.sort((a, b) => a.recall - b.recall);
	return [...due.map((d) => d.id), ...fresh, ...rest.map((r) => r.id)];
}

/** How many of the items are due now. New items are not due: they are not yet learned. */
export function dueCount(items: string[], memory: Memory, now: Date): number {
	return items.filter((id) => {
		const dueAt = memory.dueAt(id);
		return dueAt !== undefined && dueAt <= now;
	}).length;
}
