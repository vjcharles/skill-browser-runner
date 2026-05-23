# AGENTS.md

Agent-facing entry for the **browser-runner** skill. Human-facing docs are in [`README.md`](README.md) and [`SKILL.md`](SKILL.md); this file is for an LLM agent that lands here cold (most likely because another skill declared `depends_on: browser-runner`).

## You are here

This is a **primitive skill**: one capability, no domain logic. It drives a real browser via Playwright and gives you three things:

- **`inspect <url>`** — JSON probe of a page: globals, listeners, events, network, form controls, errors.
- **`run <recipe.yaml>`** — execute a declarative recipe of clicks, evals, screenshots, downloads.
- **flags-mode** (`--url ... --eval-file ...`) — one-liner shell-pipeline composition.

You compose this with a domain skill (e.g., `dronetones`). The domain skill knows what to click and what to record; this skill knows how to talk to the browser.

## Read in this order

1. [`SKILL.md`](SKILL.md) — the operating manual: install, three modes, script contract, path resolution, gotchas.
2. [`examples/cookbook.md`](examples/cookbook.md) — ~10 worked recipes for common patterns. Copy and adapt; don't reinvent.
3. The binary itself: `scripts/bin/browser-runner.js --help`.

**Do not read `scripts/src/`** unless you are debugging a runner bug. The contract is documented; the source is the determinism boundary, not your reference material.

## Hard rules

- **Use the binary; do not import the modules.** Call `node scripts/bin/browser-runner.js <args>` from your tool calls. The skill is a CLI, not a library.
- **`eval:` in a recipe takes a path to a `.js` file.** Inline `eval: |` is rejected with a fast-fail error pointing to the sidecar pattern. Write your code to a sibling `.js` file:
  ```yaml
  steps:
    - eval: my-step.js   # not eval: |
  ```
- **Script contract: a JS expression.** Your `.js` file's contents are passed to `page.evaluate(code)`. Wrap in an IIFE for return values; wrap in an async IIFE for top-level await:
  ```js
  (async () => {
    await new Promise(r => setTimeout(r, 500));
    return document.title;
  })()
  ```
- **Default browser channel is bundled Chromium.** Do not set `BROWSER_RUNNER_CHANNEL=chrome` unless the recipe genuinely needs H.264/AAC/Widevine. On macOS, system Chrome shares the user's profile lock and concurrent invocations serialize.
- **Path resolution rules** (see SKILL.md table for the full version):
  - Recipe `eval: foo.js` resolves against **the recipe file's directory**.
  - Flags-mode `--eval-file foo.js` resolves against **cwd**.
  - Recipe outputs (`save_stdout`, `capture_download_to`, etc.) resolve against `--out`.

## Common asks → canonical answers

| Domain-skill author wants to                | They do                                                          |
|---------------------------------------------|------------------------------------------------------------------|
| "Get the JSON shape of this SPA"            | `browser-runner inspect <url> --watch 2s`                        |
| "Run a click + eval + download flow"        | YAML recipe + `browser-runner run recipe.yaml --out tmp/out`     |
| "One-shot a script and pipe its result"     | flags-mode: `--url ... --eval-file step.js --eval-stdout-to result.json --out tmp/out` |
| "Number outputs across re-runs"             | Use `{n}` placeholder in output names: `take-{n}.webm`           |

## Don't

- Don't write your own Playwright driver. This skill is the driver.
- Don't inline JS into recipes (`eval: |`); write sidecar `.js` files.
- Don't fork the runner to change a default. Open an issue or pass an env var.
- Don't `git clone` this repo into your agent host's skills directory; install from the release zip (the `.git/` directory creates host-sandbox and agent noise).
- Don't use `save_stdout` and `capture_download` on the same `eval` step. The download lands but the stdout write may not. Pick one per step.

## When in doubt

Re-read [`SKILL.md`](SKILL.md). It is the source of truth for the CLI surface, the script contract, and the known interaction gotchas.
