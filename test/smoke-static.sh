#!/usr/bin/env bash
# Offline smoke suite for browser-runner.
# All tests use local file:// fixtures — no network required.
# Gate: BROWSER_RUNNER_NET=1 to also run the live example.com check.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BIN="$ROOT/scripts/bin/browser-runner.js"
FIXTURE="$ROOT/test/fixture"
NODE_BIN="${NODE:-node}"
TMP="$ROOT/tmp/smoke-$$"
mkdir -p "$TMP"
trap 'rm -rf "$TMP"' EXIT

pass() { echo "PASS: $*"; }
fail() { echo "FAIL: $*" >&2; exit 1; }

# ── Test 1: probe self-noise ──────────────────────────────────────────────────
# inspect fixture page; probe's own error/unhandledrejection must NOT appear
# in listeners; the #hit click listener MUST appear.
echo "=== smoke 1: probe self-noise"
out1="$("$NODE_BIN" "$BIN" inspect "file://$FIXTURE/page.html" --watch 200ms)"
echo "$out1" | "$NODE_BIN" -e '
const j = JSON.parse(require("fs").readFileSync(0, "utf8"));
const ls = j.listeners || [];
const leak = ls.some(l => l.target === "window" && (l.type === "error" || l.type === "unhandledrejection"));
if (leak) { console.error("probe self-noise:", ls.filter(l => l.target === "window")); process.exit(1); }
const hasHit = ls.some(l => l.type === "click");
if (!hasHit) { console.error("missing click listener; got:", ls); process.exit(1); }
console.log("ok: no probe self-noise; click listener present");
'
pass "probe self-noise"

# ── Test 2: eval model (IIFE expression) ─────────────────────────────────────
# flags-mode --eval-file with IIFE that returns document.title;
# --eval-stdout-to is relative to --out.
echo "=== smoke 2: eval model"
"$NODE_BIN" "$BIN" \
  --url "file://$FIXTURE/page.html" \
  --eval-file "$FIXTURE/expr.js" \
  --eval-stdout-to "title.json" \
  --out "$TMP"
"$NODE_BIN" -e '
const val = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
if (val !== "fixture") { console.error("expected \"fixture\", got:", val); process.exit(1); }
console.log("ok: title =", val);
' "$TMP/title.json"
pass "eval model"

# ── Test 3: click + custom event + network ────────────────────────────────────
# inspect with --click '#hit' --watch-after 500ms; events_fired should contain
# hit-done; network should contain the data: fetch.
echo "=== smoke 3: click + custom event"
out3="$("$NODE_BIN" "$BIN" inspect "file://$FIXTURE/page.html" \
  --watch 200ms --click '#hit' --watch-after 500ms)"
echo "$out3" | "$NODE_BIN" -e '
const j = JSON.parse(require("fs").readFileSync(0, "utf8"));
const evs = j.events_fired || [];
const hitDone = evs.some(e => e.type === "hit-done");
if (!hitDone) { console.error("missing hit-done in events_fired:", evs); process.exit(1); }
const net = j.network || [];
const hasData = net.some(n => n.url && n.url.startsWith("data:"));
if (!hasData) { console.error("missing data: fetch in network:", net); process.exit(1); }
console.log("ok: hit-done event, data: fetch present");
'
pass "click + custom event"

# ── Test 4: download capture ──────────────────────────────────────────────────
# flags-mode: eval click-dl.js triggers <a download> click; capture the file.
# --capture-download-to is relative to --out.
echo "=== smoke 4: download capture"
"$NODE_BIN" "$BIN" \
  --url "file://$FIXTURE/download.html" \
  --eval-file "$FIXTURE/click-dl.js" \
  --capture-download 'fixture-download.txt' \
  --capture-download-to 'fixture-download.txt' \
  --out "$TMP"
test -s "$TMP/fixture-download.txt" || fail "download file empty or missing"
pass "download capture"

# ── Test 5 (network, opt-in) ──────────────────────────────────────────────────
if [[ "${BROWSER_RUNNER_NET:-0}" == "1" ]]; then
  echo "=== smoke 5: network — example.com inspect"
  out5="$("$NODE_BIN" "$BIN" inspect https://example.com --watch 1s)"
  echo "$out5" | "$NODE_BIN" -e '
  const j = JSON.parse(require("fs").readFileSync(0, "utf8"));
  if (!j.title || String(j.title).length < 2) { console.error("bad title"); process.exit(1); }
  if (!Array.isArray(j.listeners)) { console.error("no listeners array"); process.exit(1); }
  const ls = j.listeners || [];
  const leak = ls.some(l => l.target === "window" && (l.type === "error" || l.type === "unhandledrejection"));
  if (leak) { console.error("probe self-noise on real page"); process.exit(1); }
  console.log("ok:", j.title);
  '
  pass "network: example.com"
else
  echo "=== smoke 5: network (skipped — set BROWSER_RUNNER_NET=1 to enable)"
fi

echo ""
echo "OK: all browser-runner smoke tests passed"
