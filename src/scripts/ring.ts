import { t } from "../i18n/en";
import { onProgress, recallAverage } from "./progress";

/** The scheduler aims for this chance of recall; a ring at or above it is full. */
const TARGET_RECALL = 0.9;

/** Progress ring for a set of question ids (see progress-ring.astro). */
class QuizRing extends HTMLElement {
	connectedCallback() {
		this.render();
		onProgress(() => this.render());
	}

	render() {
		const average = recallAverage((this.dataset["ids"] ?? "").split(" ").filter(Boolean));
		const pct = Math.round(average * 100);
		const arc = this.querySelector<SVGCircleElement>("[data-arc]");
		if (arc) arc.style.strokeDasharray = `${pct} 100`;
		const label = t.quiz.recall(pct);
		const count = this.querySelector<HTMLElement>("[data-count]");
		if (count) count.textContent = count.dataset["count"] === "long" ? label : `${pct}%`;
		this.setAttribute("aria-label", label);
		this.title = label;
		this.toggleAttribute("data-complete", average >= TARGET_RECALL);
	}
}

if (!customElements.get("quiz-ring")) customElements.define("quiz-ring", QuizRing);
