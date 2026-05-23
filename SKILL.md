---
name: browser-runner
description: >
  Programmatic headless-browser primitive. Use when an agent needs to drive a real
  browser: inspect a page's JS surface (globals, listeners, events, network, form
  controls, errors), run a recipe of clicks/evals/screenshots/downloads, or capture
  rendered HTML from an SPA. Three modes: `inspect <url>` (one-shot JSON probe),
  `run <recipe.yaml>` (declarative steps), and flags-mode (shell-pipeline composition).
  Backed by Playwright with bundled Chromium (isolated profile, no conflict with the user's Chrome).
exports:
  - inspect
  - run
  - flags-mode
depends_on: []
---

# browser-runner

A **primitive skill**: provides one capability (drive a real browser) that other skills compose. No domain logic, no app knowledge. Pair it with a domain skill for end-to-end flows.

## Why a skill, not just a CLI

`scripts/` is the determinism boundary. The LLM invokes the binary, reads the result, and never needs to read the code under `scripts/src/`. That separation is the point: probabilistic reasoning sits above an exact, testable substrate. This skill is the substrate.

The package is git-cloneable and the binary runs locally with your environment. Skills are LLM-agnostic and supported widely, so the same SKILL.md works across hosts.

## Install

```bash
curl -L https://github.com/vjcharles/skill-browser-runner/releases/latest/download/browser-runner.zip -o /tmp/browser-runner.zip
unzip /tmp/browser-runner.zip -d ~/.claude/skills/
cd ~/.claude/skills/browser-runner && npm install
```

`npm install` runs `playwright install chromium` as a postinstall step, so the bundled browser is ready after one command (~150MB download, one time per host). To use the system Chrome instead (proprietary codecs, Widevine): `BROWSER_RUNNER_CHANNEL=chrome` per invocation. Note that on macOS, system Chrome shares the user's profile lock and can collide with a running Chrome instance.

> **Don't `git clone` into `~/.claude/skills/`.** The `.git/` directory creates noise agents will read and host sandboxes will prompt on. Use the release zip.

## When to use

| Goal                                                       | Tool                         |
|------------------------------------------------------------|------------------------------|
| JSON of globals, listeners, events, fetches, form controls | `inspect <url>`              |
| "What does this page look like + what's on it?"            | `inspect --screenshot`       |
| Recurring flow: open → ready → eval → click → download     | YAML recipe / `run`          |
| Shell pipeline eval result or download capture             | flags-mode                   |

## Invocation

```bash
# inspect
./scripts/bin/browser-runner.js inspect https://example.com --watch 1s
./scripts/bin/browser-runner.js inspect <url> --click '#btn' --watch-after 3s
./scripts/bin/browser-runner.js inspect <url> --watch 2s --screenshot shot.png -o report.json

# recipe
./scripts/bin/browser-runner.js run my-recipe.yaml --out tmp/out

# flags-mode pipeline
./scripts/bin/browser-runner.js \
  --url <url> \
  --eval-file script.js --eval-stdout-to result.json \
  --out tmp/out
```

## Script contract

A script passed via `--eval-file` or a recipe `eval:` step is a **path to a `.js` file** whose contents form a **JS expression**. Inline JS (`eval: |` with a block scalar) is not supported; the runner reads the value as a path and opens the file. Write your script as a sidecar `.js` next to the recipe and reference it by filename:

```yaml
steps:
  - eval: dial-cheerie.js   # sibling file, contents are the JS expression
```

The expression's return value is what the runner captures.

- IIFE: `(function () { return x; })()` evaluates to `x`.
- Async IIFE: `(async () => { await ...; return x; })()` for top-level await.
- Same convention as paste-in-devtools, so scripts are portable.

### Path resolution

| Where the path appears             | Resolved against            |
|------------------------------------|-----------------------------|
| Recipe `eval: setup.js`            | The recipe file's directory |
| Flags-mode `--eval-file setup.js`  | Current working directory   |
| Recipe `inspect:` / `screenshot:` / `save_stdout:` / `capture_download_to:` | `--out` directory |

Co-locate `eval:` scripts next to the recipe and reference them by bare filename. Do not prefix with the recipe's own directory; that double-applies and the file is not found.

## Outputs

- **inspect**: JSON on stdout (pretty on TTY) or `-o file.json`.
- **run**: files under `--out` per recipe step (`*.json`, `*.webm`, `*.png`, etc.).
- **flags-mode**: files under `--out`; stdout suppressed.

## Platform

Tested on macOS and Linux. Node + Playwright are cross-platform; Windows is **not** a v0.1 target because the smoke test is bash. Porting `test/smoke-static.sh` to Node is the gating task for declaring Windows support.

## Composing with other skills

Other skills declare this as a dependency in their frontmatter:

```yaml
depends_on:
  - browser-runner
```

No runtime resolves this today, so the convention is documentation plus an install pointer. Domain skills (e.g. `skill-dronetones`) should:

1. List `browser-runner` in `depends_on`.
2. Link to this repo's install instructions.
3. **Invoke, do not include.** Call the binary; do not inline its surface into your SKILL.md.

## Gotchas

- Headless audio capture depends on browser codec support; downstream skill `skill-dronetones` has a worked pattern.
- Default channel is bundled Chromium. Opt into system Chrome via `BROWSER_RUNNER_CHANNEL=chrome` only when a recipe needs proprietary codecs (H.264, AAC) or Widevine. On macOS, system Chrome shares the user's profile lock and concurrent invocations serialize; bundled Chromium has none of that.
- `--capture-download-to` and `--eval-stdout-to` paths are relative to `--out`.
- `save_stdout` + `capture_download` on the same `eval` step interact: the download lands, but the eval return value may not write. Pick one per step.

## Examples

- `examples/cookbook.md`: ~10 copy-pasteable recipes for common patterns.

For a worked DAG-edge example (this primitive plus a domain skill), see `skill-dronetones`, which depends on `browser-runner` for its agent-driven mode.
