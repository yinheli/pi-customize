# AGENTS.md

Guidance for coding agents working in this repository.

## Project

`pi-customize` is a personal [Pi](https://pi.dev) package: extensions, skills, prompts,
and themes bundled as one repo and installed into Pi via `pi install`.

Pi requires Node.js >=22.19.0 (`engines.node` in `package.json`). CI runs the same checks
on Node 22.19.0 (minimum), 22.x, 24.x, and 26.x.

## Layout

```text
extensions/<name>/index.ts        # extension entry
extensions/<name>/index.test.ts   # colocated vitest tests
skills/                           # <skill-name>/SKILL.md
prompts/                          # *.md prompt templates
themes/                           # *.json themes
```

Pi discovers resources by convention. Do **not** add a `pi` manifest to `package.json`:
the current setup relies on auto-discovery, and adding a manifest would restrict
discovery to only the paths listed in it.

## Conventions

- Always use the directory form `extensions/<name>/index.ts`, with tests colocated as
  `extensions/<name>/*.test.ts`. Pi only loads `index.ts` from a subdirectory, so test
  files beside it are ignored by discovery. Never put test files directly under
  `extensions/`, because `extensions/*.ts` would be loaded as extensions.
- Extensions run through jiti, so TypeScript needs no build step.
- Host-provided packages (`@earendil-works/pi-*`, `typebox`) belong in `peerDependencies`
  with `"*"`; runtime deps go in `dependencies` and are installed on user machines
  (`--omit=dev`), so `devDependencies` must never be required at runtime.
- Follow the existing style in `extensions/elapsed.ts`: tabs, named exports/default
  export function, typed against `@earendil-works/pi-coding-agent`.
- Keep `README.md` minimal: it only states that this is a personal customization plus
  the install command.
- Commit messages use Conventional Commits (e.g. `feat: ...`, `fix: ...`, `chore: ...`).

## When changing things

- New/removed extension, skill, prompt, or theme: add colocated `*.test.ts` tests for new
  extension behavior.
- User-visible changes: add an entry to `CHANGELOG.md` under a new/current version, and
  bump `version` in `package.json` (the changelog is shown after a version-increasing update).
- Before committing, run `npm run ci` (typecheck + tests).
- Keep `package-lock.json` untracked (it is gitignored).

## Verification

```bash
npm run ci
# Try the package in one Pi invocation without registering:
pi -e /absolute/path/to/pi-customize
```
