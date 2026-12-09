# Misstep

**Find the exact step where an algebra solution goes wrong, and the misconception behind it.**

Live app: https://itzghostx10.github.io/misstep/ · Demo video: [v1.0.0 release](https://github.com/iTzGhostx10/misstep/releases/tag/v1.0.0) · Evaluation: [docs/EVALUATION.md](docs/EVALUATION.md) · Pilot plan: [docs/PILOT.md](docs/PILOT.md)

Most maths checkers look only at the final answer: *right* or *wrong*. But when a student writes five lines and the answer is wrong, the useful question is **which line broke, and why**. A teacher can answer that for one student. Misstep answers it for every student, instantly and privately.

You type an equation and your steps, one per line, the way you would on paper. Misstep then does four things:

1. **Locates the first step that changes the solution.** Every correct algebraic step keeps the same solution set, so Misstep solves each line and finds the first one where the set changes.
2. **Names the misconception.** It compares the faulty step against a library of 15 well-documented algebra misconceptions ("mal-rules"), such as distributing a minus sign to the first term only, moving a term across without changing its sign, or squaring a sum term by term.
3. **Explains it with the student's own numbers.** It gives a concrete counterexample ("try x = 4: −(2x − 5) = −3, but your version gives −2x − 5 = −13"), the rule, and a Socratic question. It does not just hand over the answer.
4. **Generates targeted practice** for that specific misconception and keeps a private log of the student's recurring patterns, which can be exported as CSV for a teacher.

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

Supported: linear and polynomial equations in `x` (exact up to degree 2, numeric up to degree 6), fractions with numeric or variable denominators (values that make a denominator zero are excluded), and disjunctive answers (`x = 2 or x = 3`, `x = ±3`).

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
2. **Teacher view.** Aggregate the exported CSV logs of a class into a heat map of misconceptions, to plan the next lesson.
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

Built with React, Vite, [mathjs](https://mathjs.org) and [KaTeX](https://katex.org). Development was assisted by an AI coding agent (Claude Code); the design, the misconception library, the evaluation and every number in this README can be checked by running the tests.

MIT licensed.
