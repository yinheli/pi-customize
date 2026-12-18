# Changelog

## [0.2.0] - 2026-12-16

- Add `next-prompt` extension: after each run settles — and on session resume, fork, or
  reload — asks the session model (minimal reasoning, small token budget) for one follow-up
  prompt based on the last assistant output, preferring options or recommendations the
  reply offered. Rendered as dim ghost text inside the input box on an empty editor via a
  custom editor component; Tab accepts it.

## [0.1.0] - 2026-12-15

- Add `elapsed` extension: live duration next to the working indicator and a dim transcript
  line with the task duration after each task settles, restored from the session on resume.
