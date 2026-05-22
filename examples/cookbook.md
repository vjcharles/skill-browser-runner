# browser-runner cookbook

Copy-pasteable recipes for common LLM-driven browser patterns.

All shell examples assume `cd skill-browser-runner` first.

---

## 1. Get a page's title and visible text after JS load

```bash
./scripts/bin/browser-runner.js inspect https://example.com --watch 2s | jq '{title, text: .text_preview}'
```

---

## 2. List all clickable controls with selectors

```bash
./scripts/bin/browser-runner.js inspect https://example.com --watch 2s \
  | jq '{buttons: .buttons, selects: .selects}'
```

---

## 3. Watch which fetch URLs a page hits during load

```bash
./scripts/bin/browser-runner.js inspect https://example.com --watch 5s \
  | jq '.network[] | {method, url, status}'
```

---

## 4. Click a button, then dump the next XHR/fetch

```bash
./scripts/bin/browser-runner.js inspect https://example.com \
  --click '#load-data' \
  --watch 1s --watch-after 3s \
  | jq '.network[] | select(.t > 0)'
```

Or via recipe to save both before/after snapshots:

```yaml
url: https://example.com
steps:
  - inspect: before.json
  - click: "#load-data"
  - sleep: 3s
  - inspect: after.json
```

```bash
./scripts/bin/browser-runner.js run recipe.yaml --out tmp/out
```

---

## 5. Wait for a selector to appear, then extract a value

Use `--ready` to gate on a JS expression before observation:

```bash
./scripts/bin/browser-runner.js inspect https://example.com \
  --ready "document.querySelector('#results') !== null" \
  --watch 1s \
  | jq '.globals.named_of_interest'
```

Or extract via eval:

```js
// get-result.js
(function () {
  const el = document.querySelector('#results');
  return el ? el.textContent.trim() : null;
})()
```

```bash
./scripts/bin/browser-runner.js \
  --url https://example.com \
  --eval-file get-result.js --eval-stdout-to result.json \
  --out tmp/out
```

---

## 6. Capture a download triggered by an in-page click

```js
// click-export.js: triggers the download button
(function () { document.querySelector('button.export').click(); })()
```

```bash
./scripts/bin/browser-runner.js \
  --url https://example.com \
  --eval-file click-export.js \
  --capture-download '*.csv' \
  --capture-download-to export.csv \
  --out tmp/out
```

Or via recipe step:

```yaml
steps:
  - eval: click-export.js
    capture_download: "*.csv"
    capture_download_to: export-{n}.csv
```

---

## 7. Inspect before and after a click; diff the two reports

```bash
OUT=tmp/compare-$$
./scripts/bin/browser-runner.js inspect https://example.com --watch 1s -o "$OUT-before.json"
./scripts/bin/browser-runner.js inspect https://example.com --click '#toggle' --watch 1s --watch-after 2s -o "$OUT-after.json"
node -e '
const a = require("./'$OUT'-before.json"), b = require("./'$OUT'-after.json");
const evA = (a.events_fired||[]).reduce((n,x)=>n+x.count,0);
const evB = (b.events_fired||[]).reduce((n,x)=>n+x.count,0);
console.log({eventsBeforeClick: evA, eventsAfterClick: evB, networkDelta: (b.network||[]).length - (a.network||[]).length});
'
```

Or via recipe for a clean artifact:

```yaml
url: https://example.com
steps:
  - inspect: before.json
  - click: "#toggle"
  - sleep: 2s
  - inspect: after.json
```

---

## 8. Drive a multi-step form (fill, submit, observe)

```js
// fill-form.js
(async () => {
  document.querySelector('#name').value = 'Test User';
  document.querySelector('#email').value = 'test@example.com';
  document.querySelector('form').submit();
  await new Promise(r => setTimeout(r, 1000));
  return { submitted: true, url: location.href };
})()
```

```yaml
url: https://example.com/form
steps:
  - inspect: form-state.json
  - eval: fill-form.js
    save_stdout: submit-result.json
  - sleep: 2s
  - inspect: post-submit.json
```

---

## 9. Screenshot + inspect in one pass

```bash
./scripts/bin/browser-runner.js inspect https://example.com \
  --wait 3s \
  --screenshot tmp/page.png \
  -o tmp/page.json
```

Via recipe:

```yaml
url: https://example.com
steps:
  - inspect: report.json
  - screenshot: shot-{n}.png
```

---

## 10. SPA surface inventory: globals, custom elements, frameworks

```bash
./scripts/bin/browser-runner.js inspect https://example.com --watch 5s \
  | jq '{globals: .globals.named_of_interest, frameworks: .frameworks, customEls: .customEls}'
```

---

## See also

- `README.md`: install, usage, script contract.
