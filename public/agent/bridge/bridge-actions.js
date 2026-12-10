// The reads Misstep shares with other agent websites. A homework platform, a course site or a
// tutoring agent elsewhere can run Misstep's network and let it check a student's working with
// Misstep's exact engine. These reads return only public, answer-safe results computed from the
// arguments, never data from this page, so every site may call them.
import { diagnose, explainMisconception, practiceProblems, listMisconceptions } from "../engine.js";

const IDS = listMisconceptions().map((m) => m.id);
const STEPS = { type: "array", minItems: 1, maxItems: 20, items: { type: "string", minLength: 1, maxLength: 200 }, description: "The student's working, one step per item." };
const PROBLEM = { type: "string", minLength: 1, maxLength: 200, description: "The equation or inequality to solve, in x." };

class BridgeActions {
  static EVERY_SITE = ["*"];

  static registerActions(actions) {
    actions.register({
      name: "check_work",
      description: "Check a student's algebra working with Misstep's exact engine: the first step that changes the solutions, the misconception, a counterexample and a hint. Never returns the solution. Changes nothing.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: { type: "object", additionalProperties: false, required: ["problem", "steps"], properties: { problem: PROBLEM, steps: STEPS } },
      execute: (args) => diagnose(args.problem, args.steps),
    });
    actions.register({
      name: "explain_misconception",
      description: "Explain one algebra misconception by id. Changes nothing.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: { type: "object", additionalProperties: false, required: ["id"], properties: { id: { type: "string", enum: IDS } } },
      execute: (args) => explainMisconception(args.id),
    });
    actions.register({
      name: "practice_problems",
      description: "Generate 1 to 5 practice problems for one misconception, without solutions. Changes nothing.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: { type: "object", additionalProperties: false, required: ["id"], properties: { id: { type: "string", enum: IDS }, count: { type: "integer", minimum: 1, maximum: 5 } } },
      execute: (args) => practiceProblems(args.id, args.count ?? 3),
    });
  }
}

export const registerActions = BridgeActions.registerActions;
