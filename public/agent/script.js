// Misstep for agents: the page object. The page's own form, the assistant's actions and the
// bridge for other agent sites all call these same methods, so there is one set of rules.
import { diagnose, explainMisconception, practiceProblems, listMisconceptions } from "./engine.js";

/**
 * The page's state and operations. Every method returns plain JSON.
 * Operations refuse bad input with {ok: false, reason} and change nothing.
 */
class MisstepPage {
  constructor() {
    this.problem = "";
    this.steps = [];
    this.last = null;
    this.version = 0;
  }

  /** The work on the page and the last check, for the assistant. */
  getState() {
    return {
      ok: true,
      version: this.version,
      problem: this.problem,
      steps: [...this.steps],
      lastCheck: this.last,
      misconceptions: listMisconceptions(),
      note: "The page never shows or returns the solution of the problem.",
    };
  }

  /** Check a piece of working. Read-only: it does not change the page. */
  check(problem, steps) {
    return diagnose(problem, steps);
  }

  explain(id) {
    return explainMisconception(id);
  }

  practice(id, count) {
    return practiceProblems(id, count);
  }

  /** Put a problem and its steps on the page and show the check, as if the student typed them. */
  showWork(problem, steps) {
    const result = diagnose(problem, steps);
    if (!result.ok) return result;
    this.problem = String(problem).trim();
    this.steps = steps.map((s) => String(s).trim()).filter(Boolean);
    this.last = result;
    this.version += 1;
    this.render();
    return { ok: true, version: this.version, shown: true, check: result };
  }

  /** Fill the form from the state and draw the result. */
  render() {
    if (typeof document === "undefined") return;
    const problem = document.querySelector("#problem");
    const steps = document.querySelector("#steps");
    if (problem) problem.value = this.problem;
    if (steps) steps.value = this.steps.join("\n");
    const out = document.querySelector("#result");
    if (!out) return;
    out.replaceChildren();
    const r = this.last;
    if (!r) return;
    const add = (tag, text, cls) => {
      const el = document.createElement(tag);
      el.textContent = text;
      if (cls) el.className = cls;
      out.append(el);
      return el;
    };
    if (r.firstErrorStep === null) {
      add("p", r.finalAnswerCorrect ? "Every step keeps the solutions, and the final answer is right." : "Every step so far keeps the solutions.", "good");
      return;
    }
    add("p", `The solutions change in step ${r.firstErrorStep}: ${r.firstErrorText}`, "bad");
    if (r.misconception) {
      add("h3", r.misconception.title);
      add("p", r.misconception.whatHappened);
      add("p", `Rule: ${r.misconception.principle}`);
      add("p", `Ask yourself: ${r.misconception.hint}`, "hint");
    }
    if (r.counterexample) {
      const c = r.counterexample;
      add("p", `Check with x = ${c.x}: before the step it gives ${c.before}, after it gives ${c.after}.`);
    }
  }

  /** Wire the page's own form to the same methods the assistant uses. */
  mount() {
    const form = document.querySelector("#work");
    form?.addEventListener("submit", (event) => {
      event.preventDefault();
      const problem = document.querySelector("#problem").value;
      const steps = document.querySelector("#steps").value.split("\n");
      const res = this.showWork(problem, steps);
      if (!res.ok) {
        const out = document.querySelector("#result");
        out.replaceChildren();
        const p = document.createElement("p");
        p.className = "bad";
        p.textContent = res.reason;
        out.append(p);
      }
    });
  }
}

export class App {
  static page = new MisstepPage();
}

if (typeof document !== "undefined") {
  App.page.mount();
}
