import { t } from "../i18n/en";
import { clearProgress, onProgress, recallAverage, recallOf, recordAnswer } from "./progress";

const strings = {
	correct: `${t.quiz.correct}.`,
	incorrect: `${t.quiz.incorrect}.`,
};

/** One question: checks the answer, shows feedback, records the answer. */
export class QuizQuestion extends HTMLElement {
	private form!: HTMLFormElement;
	// Made once per answer: the same submit handled twice is one answer, Try again starts a new one.
	private answerId: string | undefined;

	connectedCallback() {
		this.form = this.querySelector("form")!;
		this.form.addEventListener("submit", (e) => {
			e.preventDefault();
			this.check();
		});
		this.querySelector("[data-retry]")!.addEventListener("click", () => this.reset());
		this.showHistory();
		onProgress(() => this.showHistory());
	}

	override get id(): string {
		return this.dataset["id"] ?? "";
	}

	private check() {
		const answer = JSON.parse(this.dataset["answer"] ?? "[]") as number[];
		const chosen = [...this.form.querySelectorAll<HTMLInputElement>("input:checked")].map((i) =>
			Number(i.value),
		);
		if (chosen.length === 0 || this.answerId) return;
		this.answerId = crypto.randomUUID();
		const correct = chosen.length === answer.length && chosen.every((c) => answer.includes(c));

		for (const label of this.form.querySelectorAll<HTMLElement>("[data-option]")) {
			const i = Number(label.dataset["option"]);
			if (answer.includes(i)) label.dataset["state"] = "correct";
			else if (chosen.includes(i)) label.dataset["state"] = "incorrect";
			label.querySelector("input")!.disabled = true;
		}

		const template = this.querySelector<HTMLTemplateElement>("[data-feedback-template]")!;
		const feedback = template.content.firstElementChild!.cloneNode(true) as HTMLElement;
		feedback.dataset["result"] = correct ? "correct" : "incorrect";
		feedback.querySelector("[data-result-label]")!.textContent = correct
			? strings.correct
			: strings.incorrect;
		this.querySelector("[data-feedback]")!.replaceChildren(feedback);

		this.querySelector<HTMLButtonElement>("[data-check]")!.hidden = true;
		const retry = this.querySelector<HTMLButtonElement>("[data-retry]")!;
		retry.hidden = false;
		recordAnswer(this.id, correct, this.answerId);
	}

	reset() {
		this.answerId = undefined;
		this.form.reset();
		for (const label of this.form.querySelectorAll<HTMLElement>("[data-option]")) {
			delete label.dataset["state"];
			label.querySelector("input")!.disabled = false;
		}
		this.querySelector("[data-feedback]")!.replaceChildren();
		this.querySelector<HTMLButtonElement>("[data-check]")!.hidden = false;
		this.querySelector<HTMLButtonElement>("[data-retry]")!.hidden = true;
	}

	private showHistory() {
		const badge = this.querySelector<HTMLElement>("[data-history]")!;
		const recall = recallOf(this.id);
		badge.hidden = recall === undefined;
		if (recall !== undefined) badge.textContent = t.quiz.recallBadge(Math.round(recall * 100));
	}
}

/** "40% chance of recall", for a set of question ids. */
export class QuizSummary extends HTMLElement {
	connectedCallback() {
		this.render();
		onProgress(() => this.render());
		this.querySelector("[data-reset]")?.addEventListener("click", () => {
			if (confirm(this.dataset["confirm"] ?? "Clear progress?")) clearProgress();
		});
	}

	render() {
		const percent = Math.round(
			recallAverage((this.dataset["ids"] ?? "").split(" ").filter(Boolean)) * 100,
		);
		const text = this.querySelector("[data-text]");
		if (text) text.textContent = t.quiz.recall(percent);
		const bar = this.querySelector<HTMLElement>("[data-bar]");
		if (bar) bar.style.width = `${percent}%`;
	}
}

customElements.define("quiz-question", QuizQuestion);
customElements.define("quiz-summary", QuizSummary);
