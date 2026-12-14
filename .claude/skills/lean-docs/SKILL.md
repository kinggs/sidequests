---
name: lean-docs
description: Keep a plan short by moving shipped sessions to its append-only history file, and repair every `make lint-docs` failure or warning. Use when `make lint-docs` fails or warns, when a file is over its byte budget in `lean-docs.budget`, when a build session ships, or when splitting a long plan into a plan and a history.
---

# Lean docs: plan and history

A **plan** (`rack-it/V3-PLAN.md`) holds what is true now and what is next, and is read before
building. Its **history** (`rack-it/V3-HISTORY.md`) holds finished sessions and their handovers,
verbatim and append-only, and is opened only when a later session builds on one. Where they
disagree with the code or `SPEC.md`, the code and the spec win: append a dated note to the
history. This skill is the recipe; `make lint-docs` (`shared/lint-docs.sh`) is the control.

## When a build session ships

1. Move its section and its handover note verbatim to the end of the history, dated.
   Corrections are never made inside moved text: append them under "Dated notes".
2. The plan keeps only: the Status line (naming the history in its first 15 lines), lines
   that are still true (in "Still true from the handovers"), what is next, Parked, and
   "Owner steps outstanding".
3. **Re-read the handovers you moved for still-true facts the plan lacks.** A current rule
   sitting inside a shipped session's handover is easy to archive by mistake: the first
   conversion here missed 19, found only when a fresh session was quizzed. Carry each into
   the plan as one line.
4. **A heading that code or another file cites stays in the plan as a one-line stub** pointing
   at the history, when the citing file is costly to change (an app's `index.html` needs a
   version bump, rule 4). Search for the heading's text before moving it (`git grep`).
5. Run `make check`.

## When `make lint-docs` fails or warns

A file over its budget warns and still passes; over 1.5 times its budget it fails. Treat a
warning as work for this session, not a licence: trim it back under. Every other check fails.

| Message | Repair |
|---|---|
| over its budget (WARNING), or over 1.5 times it (FAIL) | Move shipped sessions, reasoning and superseded text to the history (above), keeping each rule and its one-line why. Never raise a max without Kenny; `ALLOW_BUDGET_RAISE=1` is for a raise Kenny has ruled |
| raises the budget | Put the max back; lowering one after a trim is free |
| does not name its history | Put the history's path back on the Status line, within the first 15 lines |
| paired with a history that does not exist | Create it with a header ("Historical. Where this file disagrees with the code, `SPEC.md` or the plan, they win; append a dated note here."), or correct the row |
| names a path that does not exist | Point the reference at where the text went, or remove it. Only for a path in another repository: an `elsewhere` row in `lean-docs.budget`, with a comment |
| history files are append-only | Restore the lines and append a dated note instead. `ALLOW_ARCHIVE_EDIT=1` is for a typo only; say so in the commit message |

`LINT_DOCS_BASE=<ref>` compares against another commit than the merge-base with `origin/main`.
