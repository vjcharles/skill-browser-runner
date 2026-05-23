import { readFileSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { collectReport } from './report.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function parseDuration(input) {
  if (input == null || input === '') return 0;
  const s = String(input).trim();
  const m = s.match(/^(\d+(?:\.\d+)?)(ms|s|m)?$/i);
  if (!m) {
    const n = Number(s);
    return Number.isFinite(n) ? Math.round(n) : 0;
  }
  const n = parseFloat(m[1]);
  const u = (m[2] || 'ms').toLowerCase();
  if (u === 's') return Math.round(n * 1000);
  if (u === 'm') return Math.round(n * 60 * 1000);
  return Math.round(n);
}

export async function loadProbeScript() {
  const p = path.join(__dirname, 'probe-inject.js');
  return readFileSync(p, 'utf8');
}

export async function launchContext(chromium, { headless }) {
  // Default: bundled Chromium (isolated profile under ~/Library/Caches/ms-playwright,
  // cannot collide with the user's running Chrome). Opt into system Chrome via
  // BROWSER_RUNNER_CHANNEL=chrome (or chrome-beta, msedge, etc.) when a recipe needs
  // proprietary codecs (H.264, AAC) or Widevine. Empty / "off" / "0" keeps the default.
  const channelEnv = process.env.BROWSER_RUNNER_CHANNEL;
  const channel =
    !channelEnv || channelEnv === '0' || channelEnv === 'off' ? undefined : channelEnv;

  const browser = await chromium.launch({
    headless,
    channel,
    args: ['--autoplay-policy=no-user-gesture-required', '--no-sandbox'],
  });
  const context = await browser.newContext({ acceptDownloads: true });
  return { browser, context };
}

/**
 * @param {import('playwright').Page} page
 * @param {object} opts
 */
export async function runInspectFlow(page, opts) {
  const {
    url,
    readyExpr,
    watch = '5s',
    watchAfter,
    clickSel,
    screenshotPath,
  } = opts;

  const t0 = Date.now();
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 120000 });
  if (readyExpr) {
    await page.waitForFunction(readyExpr, { timeout: 120000 });
  }
  const loaded_ms = Date.now() - t0;

  await page.waitForTimeout(parseDuration(watch));

  if (clickSel) {
    await page.locator(clickSel).first().click({ timeout: 30000 });
    const after = watchAfter != null ? watchAfter : watch;
    await page.waitForTimeout(parseDuration(after));
  }

  if (screenshotPath) {
    await page.screenshot({ path: screenshotPath, fullPage: true });
  }

  const rep = await collectReport(page, page.url() || url);
  return { ...rep, loaded_ms };
}

/**
 * Eval user file as a JS expression in page context.
 * A script is a JS expression; its value is what the runner returns.
 * IIFE convention: (function () { ... return X; })() evaluates to X.
 * For top-level await, authors wrap: (async () => { ...; return X; })()
 * @param {import('playwright').Page} page
 * @param {string} filePath
 */
export async function runEvalFile(page, filePath) {
  const abs = path.resolve(filePath);
  const code = readFileSync(abs, 'utf8');
  return page.evaluate(code);
}

export async function ensureOutDir(dir) {
  if (!dir) return;
  await mkdir(dir, { recursive: true });
}

export function stringifyJson(obj, pretty) {
  return pretty ? `${JSON.stringify(obj, null, 2)}\n` : `${JSON.stringify(obj)}\n`;
}
