# browser-runner

**A programmatic headless browser CLI.** Use it from sessions, skills, scripts, or CI when an LLM or pipeline needs to drive a real browser: inspect a page's JS surface, run scripted clicks / evals / downloads, capture rendered HTML for SPAs.

Distributed as a **primitive skill** (Anthropic skill spec): the full skill is the binary plus its `SKILL.md`. Other skills can declare it in `depends_on:` and invoke `scripts/bin/browser-runner.js` directly. Tested on macOS and Linux.

## Install

Grab the latest release zip and unpack it into your skills directory:

```bash
curl -L https://github.com/vjcharles/skill-browser-runner/releases/latest/download/browser-runner.zip -o /tmp/browser-runner.zip
unzip /tmp/browser-runner.zip -d ~/.claude/skills/
cd ~/.claude/skills/browser-runner && npm install
```

`npm install` runs `playwright install chromium` as a postinstall, so the bundled browser lands in one command (~150MB, one time per host). To use system Chrome instead (H.264/AAC/Widevine codecs): `BROWSER_RUNNER_CHANNEL=chrome` per invocation. Note that on macOS, system Chrome shares the user's profile lock and can collide with a running Chrome.

> **Don't `git clone` into your skills directory.** The `.git/` directory creates noise that agents will read and host sandboxes will prompt on. Use the release zip above.

## Three audiences

### LLM session author: "what's on this page?"

```bash
./scripts/bin/browser-runner.js inspect https://example.com --watch 1s
```

Returns JSON: `title`, `globals`, `listeners`, `events_fired`, `network`, `buttons`, `selects`, `errors`. Pipe to `jq` or feed directly to the LLM.

```bash
# click a button then observe what changes
./scripts/bin/browser-runner.js inspect https://example.com \
  --click '#submit' --watch-after 3s

# screenshot + inspect together
./scripts/bin/browser-runner.js inspect https://example.com \
  --watch 2s --screenshot /tmp/page.png -o /tmp/report.json
```

### Skill / recipe author: recurring flows

Define steps in YAML; run with `--out <dir>`:

```bash
./scripts/bin/browser-runner.js run my-recipe.yaml --out tmp/out
```

Recipe schema:

```yaml
url: https://example.com
ready: <js-expr>           # optional waitForFunction
headless: true             # default true
steps:
  - inspect: report-{n}.json
  - click: "#button"
  - eval: script.js
    save_stdout: result-{n}.json
    capture_download: "*.csv"
    capture_download_to: data-{n}.csv
    duration: 500ms
  - screenshot: shot-{n}.png
  - sleep: 1s
```

### Pipeline / script author: shell pipelines and CI

Flags-mode (ordered steps) for one-liner pipelines:

```bash
./scripts/bin/browser-runner.js \
  --url https://example.com \
  --eval-file my-script.js --eval-stdout-to result.json \
  --out tmp/out
```

Scripts are **JS expressions**. The canonical form is an IIFE:

```js
(function () {
  return document.title;
})()
```

For async work, authors wrap themselves:

```js
(async () => {
  await new Promise(r => setTimeout(r, 500));
  return document.querySelector('h1').textContent;
})()
```

This matches the paste-in-devtools convention: scripts work identically in the browser console and through `browser-runner`.

## Probe

`probe-inject.js` wraps `addEventListener`, `dispatchEvent`, `fetch`, `XMLHttpRequest`, `postMessage`, `customElements.define`, and collects errors. The probe's own listeners are installed via the original unwrapped reference and never appear in the report.

## Examples

- [`examples/cookbook.md`](examples/cookbook.md): ~10 copy-pasteable recipes for common LLM patterns.

## Testing

```bash
# offline (no network, <10 s)
bash test/smoke-static.sh

# with live example.com check
BROWSER_RUNNER_NET=1 bash test/smoke-static.sh
```
