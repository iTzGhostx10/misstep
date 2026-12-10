# Misstep

**Find the exact step where an algebra solution goes wrong, and the misconception behind it.**

Live app: https://itzghostx10.github.io/misstep/ · Demo video: [v1.0.0 release](https://github.com/iTzGhostx10/misstep/releases/tag/v1.0.0) · Evaluation: [docs/EVALUATION.md](docs/EVALUATION.md) · Pilot plan: [docs/PILOT.md](docs/PILOT.md)

Most maths checkers look only at the final answer: *right* or *wrong*. But when a student writes five lines and the answer is wrong, the useful question is **which line broke, and why**. A teacher can answer that for one student. Misstep answers it for every student, instantly and privately.

You type an equation and your steps, one per line, the way you would on paper. Misstep then does four things:

1. **Locates the first step that changes the solution.** Every correct algebraic step keeps the same solution set, so Misstep solves each line and finds the first one where the set changes.
2. **Names the misconception.** It compares the faulty step against a library of 16 well-documented algebra misconceptions ("mal-rules"), such as distributing a minus sign to the first term only, moving a term across without changing its sign, or squaring a sum term by term.
3. **Explains it with the student's own numbers.** It gives a concrete counterexample ("try x = 2: −(2x − 5) = 1, but your version gives −2x − 5 = −9"), the rule, and a Socratic question. It does not just hand over the answer.
4. **Generates targeted practice** for that specific misconception and keeps a private log of the student's recurring patterns, which can be exported as CSV for a teacher.
5. **Gives teachers a class view.** The teacher loads the CSV logs that students export, and Misstep ranks the misconceptions by how many students show them. For the top three it suggests a mini-lesson and warm-up problems for the next class. Everything stays in the teacher's browser.

It also has an optional **on-device AI tutor** for follow-up questions in the student's own words (see [Responsible AI](#responsible-ai)).

It also has a **truth tracer** that substitutes the true solution into every line, so you can watch the equality hold until the exact row where it breaks.

## Why it matters

Research on algebra learning (from Brown & Burton's BUGGY model to later work on mal-rules) shows that most student errors are **systematic, not random**. Students apply a consistent but wrong rule. Marking only the answer hides the rule, so the student repeats it. Naming the rule at the step where it appeared is what tutors do, and it is what Misstep automates.

## Design principles

- **Beyond the right answer.** The feedback is about the reasoning, not the result. The solution is only revealed if the student opens the truth tracer.
- **Runs entirely in the browser.** No account, no server, no data collection, no API key. It works offline once loaded, so it suits schools with strict privacy rules or poor connectivity.
- **Accessible.** It uses the Atkinson Hyperlegible typeface, which was designed for low-vision readers. Status is shown with text and symbols, not colour alone. It is fully keyboard-operable (Enter for the next step, Ctrl+Enter to check), has a larger-text mode, reads explanations aloud with the browser's built-in speech, and has a skip link and live regions for screen readers.
- **Bilingual.** English and Spanish, chosen automatically from the browser language. The input accepts Spanish decimal commas (`2,5`), `o` for "or", `±`, `×`, `÷`, `²` and similar.
- **Honest about uncertainty.** When a student jumps several moves at once, Misstep labels its diagnosis as a *likely cause* and asks for the intermediate steps.

## How it works

```
problem + steps ──► parse (mathjs) ──► solution set of each line
                                          │
                     first line whose set differs from the line before
                                          │
          generate candidate "wrong next steps" from the previous line
          using 11 mal-rules, then keep those whose solution set matches
          the student's line and whose sides look like what was written
                                          │
               best match ─► explanation, counterexample, practice
               no match   ─► lost / extra solutions (÷x, √ without ±,
                             squaring) or "calculation slip"
```

- `src/engine/core.ts`: parsing, polynomial extraction, exact and numeric root finding, and solution-set comparison (equal, lost, gained or different).
- `src/engine/malrules.ts`: the misconception library as AST transformations.
- `src/engine/diagnose.ts`: step checking, ranking of hypotheses, plausibility checks, confidence and the truth tracer.
- `src/engine/practice.ts`: generators for targeted practice problems with integer answers.
- `src/eval/`: the reproducible evaluation (see below).

Supported:
- Linear and polynomial equations in `x`: exact up to degree 2, numeric up to degree 6.
- Fractions with numeric or variable denominators. Values that make a denominator zero are excluded.
- Disjunctive answers such as `x = 2 or x = 3` and `x = ±3`.
- **Linear inequalities** (`<`, `>`, `≤`, `≥`), solved as intervals. They have their own misconception for the sign flip: forgetting to reverse the inequality when multiplying or dividing by a negative, or reversing it when not needed. The equation misconceptions (distribution, moving terms and so on) are also detected inside inequalities. Quadratic inequalities are reported as unsupported rather than guessed.

## Responsible AI

The AI tutor is optional, and the design keeps the AI in the role of a **careful explainer, never the judge**:

- **Grounded in verified facts.** The exact engine decides what is right and wrong. The model receives only the engine's findings: which step is wrong, the concrete rewrite (`−(2x − 5)` became `−2x − 5`, but it equals `−2x + 5`), the rule and the counterexample. It is told never to contradict them.
- **Policy before the model.** If a student asks for the answer ("just tell me x", "dime la solución"), the request never reaches the model. Misstep answers with a refusal and a hint tied to the misconception.
- **Answer-leak guard.** Every streamed token is cleaned of LaTeX and checked. Any `x = …` equal to a true solution, in any format (`x = 8/2`, `x = −8/−2`, `\frac{8}{2}`), is masked before it is shown.
- **Private and free.** [Qwen3 4B](https://huggingface.co/Qwen) (Apache-2.0) runs in the browser through [WebLLM](https://github.com/mlc-ai/web-llm) and WebGPU. Nothing the student types leaves the device. There is no API key or cost, and it works offline after a one-time download of about 2.3 GB. The library is loaded only when the student asks for it.
- **Model chosen by testing, not by size alone.** We tested three open models on the same questions:

  | Model | Result |
  |---|---|
  | Qwen3 1.7B | Contradicted the verified diagnosis (it named the wrong step) |
  | Qwen2.5 1.5B | Solved the whole equation despite the instructions (the guard masked the answer every time), and gave unhelpful Spanish |
  | **Qwen3 4B** | Stayed grounded, quoted the student's own expressions, asked one guiding question, and wrote good Spanish |

  We ship only the model that behaved well, rather than a lighter one that would mislead students.
- Guard, policy and prompt are covered by unit tests (`src/ai/tutor.test.ts`). The manual model check is reproducible with `scripts/tutor-check.mjs`.

## Evaluation

`npm run eval` rebuilds [docs/EVALUATION.md](docs/EVALUATION.md) from scratch. Current results:

| Set | n | Error on the right line | Misconception named |
|---|---|---|---|
| Hand-written mistakes (independent of the generators) | 43 | 100% | 97.7% |
| Generated mistakes (literal, compressed, after a correct step, arithmetic slips) | 250 | 100% | 100% |
| Correct solutions: false alarms | 60 | 0 false alarms | – |

The generated set uses the same mal-rule library that the diagnoser uses, so it mainly checks **consistency and disambiguation**: does the right rule win when several could explain a step? The hand-written set was written independently from classic error catalogues and is the fairer measure. The single miss is a student who jumped straight from `3x + 12 = 2x + 1` to `x = -10`, where several causes fit; Misstep flags these as low confidence.

**What this does not show:** whether students learn more. That needs a classroom study. The planned pilot is described below.

## Roadmap and evaluation plan

The full study design is in [docs/PILOT.md](docs/PILOT.md).

1. **Classroom pilot.** Two groups of the same course practise the same linear-equation set for two weeks, one with answer-only checking and one with Misstep. Compare pre and post scores on a misconception-targeted test, and the recurrence of the same misconception, which Misstep's log already records.
2. **Teacher view across sessions.** The class view already aggregates exported logs. Next is tracking each misconception over weeks, to see whether the mini-lessons work.
3. **More algebra.** Inequalities (the sign flip when multiplying by a negative), systems of equations, and radical equations with extraneous roots.
4. **Handwriting input**, using on-device OCR for photos of paper work.

## Run locally

```bash
npm install
npm run dev     # app at http://localhost:5173
npm test        # unit tests and evaluation
npm run eval    # regenerate docs/EVALUATION.md
npm run build   # static site in dist/
```

## Credits

Built with React, Vite, [mathjs](https://mathjs.org), [KaTeX](https://katex.org) and [WebLLM](https://github.com/mlc-ai/web-llm) (Qwen3 4B). Development was assisted by an AI coding agent (Claude Code); the design, the misconception library, the evaluation and every number in this README can be checked by running the tests.

MIT licensed.
