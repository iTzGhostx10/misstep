// Registers Misstep's operations with the agent runtime. They wrap the page object in
// script.js, so the assistant and the page's own form share one set of rules.
// agent-manifest.json lists them in actions.agentTools; the model sees them as website_<name>.
import { App } from "./script.js";
import { listMisconceptions } from "./engine.js";

const MISCONCEPTION_IDS = listMisconceptions().map((m) => m.id);

const STEPS = {
  type: "array",
  minItems: 1,
  maxItems: 20,
  items: { type: "string", minLength: 1, maxLength: 200 },
  description: "The student's working, one step per item, exactly as written (for example [\"3 - x - 2 = 7\", \"x = -6\"]).",
};
const PROBLEM = {
  type: "string",
  minLength: 1,
  maxLength: 200,
  description: "The equation or inequality to solve, in x, for example \"3 - (x - 2) = 7\" or \"5 - 2x < 11\".",
};

class SiteActions {
  static registerActions(actions) {
    actions.register({
      name: "get_page_state",
      description: "Read the problem and steps currently on the Misstep page, the last check shown there, and the list of misconception ids. Call it when the visitor refers to 'my work', 'this' or the page.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => App.page.getState(),
    });
    actions.register({
      name: "check_work",
      description: "Check a student's algebra working with Misstep's exact engine: returns the first step that changes the solutions, the misconception that explains it, the student's own local rewrite, a numeric counterexample and a Socratic hint. It never returns the solution. Call it before saying anything about whether a step is right. Changes nothing.",
      effect: "read",
      inputSchema: { type: "object", additionalProperties: false, required: ["problem", "steps"], properties: { problem: PROBLEM, steps: STEPS } },
      execute: (args) => App.page.check(args.problem, args.steps),
    });
    actions.register({
      name: "explain_misconception",
      description: "Explain one algebra misconception by id: what happens, the rule, and a question that helps the student see it. Changes nothing.",
      effect: "read",
      inputSchema: { type: "object", additionalProperties: false, required: ["id"], properties: { id: { type: "string", enum: MISCONCEPTION_IDS, description: "Misconception id from check_work or get_page_state." } } },
      execute: (args) => App.page.explain(args.id),
    });
    actions.register({
      name: "practice_problems",
      description: "Generate 1 to 5 fresh practice problems that target one misconception. Problems only, no solutions. Changes nothing.",
      effect: "read",
      inputSchema: { type: "object", additionalProperties: false, required: ["id"], properties: { id: { type: "string", enum: MISCONCEPTION_IDS, description: "Misconception id." }, count: { type: "integer", minimum: 1, maximum: 5, description: "How many problems (default 3)." } } },
      execute: (args) => App.page.practice(args.id, args.count ?? 3),
    });
    actions.register({
      name: "show_work",
      description: "Put a problem and the student's steps on the Misstep page and show the check there, so the student sees the highlighted step. Call it only when the visitor asks to see it on the page. The visitor can edit or replace it.",
      effect: "write",
      inputSchema: { type: "object", additionalProperties: false, required: ["problem", "steps"], properties: { problem: PROBLEM, steps: STEPS } },
      execute: (args) => App.page.showWork(args.problem, args.steps),
    });
  }
}

export const registerActions = SiteActions.registerActions;
