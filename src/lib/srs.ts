/**
 * Spaced repetition for the quizzes: FSRS-7 with its default parameters at 90% target recall, through
 * ts-fsrs. An item is an opaque id, so this module knows nothing about questions. Memory is only a
 * cache: replaying the answer log (answer-log.ts) rebuilds it.
 */
import { DefaultScheduler, type DefaultSchedulerCard, Rating } from "ts-fsrs";

/** Wrong is Again, right is Good. The quizzes have no hint and no timer, so no Hard or Easy. */
export type Grade = "again" | "good";

const scheduler = await DefaultScheduler({ version: "FSRS-7", desiredRetention: 0.9 });

export class Memory {
	private readonly cards = new Map<string, DefaultSchedulerCard>();

	/** Records one answer. An answer dated before the item's last one counts as simultaneous. */
	review(itemId: string, grade: Grade, now: Date): void {
		const card = this.cards.get(itemId) ?? scheduler.newCard({ now });
		const last = card.lastReviewAt;
		const at = last && now < last ? last : now;
		const result = scheduler.review({
			card,
			grade: grade === "good" ? Rating.Good : Rating.Again,
			now: at,
		});
		this.cards.set(itemId, result.card);
	}

	/** The chance, 0 to 1, that the item is recalled at `now`; undefined if it was never answered. */
	recall(itemId: string, now: Date): number | undefined {
		const card = this.cards.get(itemId);
		if (!card?.lastReviewAt) return undefined;
		const days = Math.max(0, scheduler.chrono.difference(card.lastReviewAt, now));
		return scheduler.model.forgettingCurve(card, days);
	}

	/** When the item is next due; undefined if it was never answered. */
	dueAt(itemId: string): Date | undefined {
		return this.cards.get(itemId)?.dueAt;
	}
}
