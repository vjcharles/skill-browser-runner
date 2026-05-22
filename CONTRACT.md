# browser-runner: runtime contract

## Invocation

Three modes, all via `scripts/bin/browser-runner.js`:

- `inspect <url> [flags]`: one-shot JS-surface probe. Returns JSON.
- `run <recipe.yaml> --out <dir>`: declarative steps from YAML.
- `--url <url> [step-flags] --out <dir>`: flags-mode (ordered steps for shell pipelines).

## Input

- **URL** required for `inspect` and flags-mode; recipe-supplied for `run`.
- **Scripts** (`--eval-file`, recipe `eval:`): JS expression. Return value is what the runner captures. IIFE or async IIFE.
- **Recipe** (YAML): `url`, optional `ready` (waitForFunction expression), optional `headless` (default true), `steps:` list of `inspect | click | eval | screenshot | sleep`.
- **Path resolution.** Inside a recipe, `eval:` paths resolve relative to the **recipe file's directory**, not cwd and not `--out`. Co-locate scripts with the recipe and reference them by bare filename. Flags-mode `--eval-file` resolves against cwd.
- **Output names.** `inspect:`, `screenshot:`, `save_stdout:`, `capture_download_to:` are filenames written under `--out`. The `{n}` placeholder expands to a 3-digit step index.

## Output

- **inspect**: JSON to stdout (pretty on TTY) or `-o <file>`.
- **run / flags-mode**: files under `--out`. Step placeholders `{n}` expand to step index. Stdout suppressed.
- **Captured artifacts**: `*.json` (eval returns, inspect reports), `*.webm` / other downloads (`capture_download`), `*.png` (screenshots).

## Environment

- `BROWSER_RUNNER_CHANNEL`: `off` to use Playwright-bundled Chromium instead of system Chrome. Default: system Chrome on macOS.
- `BROWSER_RUNNER_NET`: `1` to enable live network in smoke tests.

## Exit codes

- `0`: all steps succeeded.
- Non-zero: step failure, browser launch failure, or recipe parse error. Error written to stderr.

## Composability

- **Stdout** carries inspect JSON when no `-o` is set, so `inspect | jq` works.
- **--out** isolates artifacts to a directory; safe to use in pipelines that fan out per-step results.
- **Stateless**: no global config, no persistent profile. Each run is self-contained.

## Stability

- Stable: the three modes, the JS-expression script contract, the `--out` artifact layout.
- Unstable / may change before 1.0: recipe step schema additions, probe-inject's report shape (additive fields only).
- Planned for v0.2: machine-readable `schemas/` directory (recipe input schema, inspect output schema). When added, schemas become the ground truth and this prose section narrows to deltas.
