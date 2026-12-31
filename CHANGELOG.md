# Changelog

## [0.6.1] - 2026-12-31

- Make the `partner` instructions more project-neutral and safer across projects:
  adapt explanation depth to the user's background instead of assuming low
  technical knowledge, ask with a recommendation and options instead of
  empty-handed, scope autonomous decisions to agreed goals, and clarify that
  product intent is understood rather than owned.

## [0.6.0] - 2026-12-31

- Add `agents-local-md` extension: load `AGENTS.local.md` — a private, git-ignored
  supplement to `AGENTS.md` that Pi does not discover natively — from the working
  directory and every ancestor directory, and inject it into the system prompt rendered
  exactly like a native context file. Re-read on every run, so edits apply from the next
  turn; Pi diffs the section, so the provider prompt cache survives unchanged turns.
  Respects `--no-context-files`.

## [0.5.0] - 2026-12-31

- Add `partner` extension: appends `extensions/partner/instructions.md` as a `partner`
  section of the system prompt in every session and project where the package is
  installed. The file is re-read on every run, so edits apply from the next turn; an empty
  or missing file disables it. Sections are diffed by Pi, so the provider prompt cache
  survives unchanged turns.

## [0.4.1] - 2026-12-26

- Add `docs/prompts.md`, a Chinese index of all prompt templates grouped by scenario.

## [0.4.0] - 2026-12-26

- Add 12 English prompt templates and their Chinese counterparts (`-zh` suffix):
  `socratic-questions`, `two-layer-explanation`, `reverse-deconstruction`,
  `two-axis-analysis`, `fact-check`, `expert-panel`, `first-principles`,
  `cross-domain-borrowing`, `dual-steelman`, `minimal-experiment`, `hidden-talent`,
  and `life-design`.
- All templates accept a single free-form input via `${@}`, so the model semantically maps
  the user's raw input to each prompt's fields instead of requiring fixed positional
  arguments.

## [0.3.0] - 2026-12-18

- Add `/needs-approve` prompt template: present a concise, human-readable plan in chat
  with details in `local/plan/` (when present) or a temp file, treat every change request
  as a plan revision, and only start executing after explicit approval of the current
  full plan.
- Add `/interview-me` prompt template: interview the user one question at a time about
  direction only, re-evaluating after each answer, skipping common-sense questions, and
  showing decisions the agent makes on its own in chat.

## [0.2.0] - 2026-12-16

- Add `next-prompt` extension: after each run settles — and on session resume, fork, or
  reload — asks the session model (minimal reasoning, small token budget) for one follow-up
  prompt based on the last assistant output, preferring options or recommendations the
  reply offered. Rendered as dim ghost text inside the input box on an empty editor via a
  custom editor component; Tab accepts it.

## [0.1.0] - 2026-12-15

- Add `elapsed` extension: live duration next to the working indicator and a dim transcript
  line with the task duration after each task settles, restored from the session on resume.
