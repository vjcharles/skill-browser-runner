import { writeFile } from 'node:fs/promises';
import path from 'node:path';

import { collectReport } from './report.js';
import {
  ensureOutDir,
  parseDuration,
  runEvalFile,
} from './runner.js';

function matchDownloadGlob(pattern, filename) {
  const name = filename || '';
  const p = String(pattern);
  if (!p.includes('*') && !p.includes('?')) return p === name;
  const re = new RegExp(
    `^${p.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')}$`,
    'i',
  );
  return re.test(name);
}

/**
 * @param {import('playwright').Page} page
 * @param {object} step
 * @param {object} ctx
 */
export async function executeStep(page, step, ctx) {
  const { outDir, expand, url } = ctx;

  if (step.inspect) {
    const name = expand(step.inspect);
    const rep = await collectReport(page, page.url() || url);
    const target = path.join(outDir, name);
    await writeFile(target, `${JSON.stringify({ ...rep, loaded_ms: ctx.loaded_ms_hint ?? rep.loaded_ms }, null, 2)}\n`);
    return;
  }

  if (step.click != null) {
    const sel = step.click;
    await page.locator(String(sel)).first().click({ timeout: 30000 });
    return;
  }

  if (step.eval) {
    const file = step.eval;
    const downloadGlob = step.capture_download;
    const downloadTo = step.capture_download_to
      ? expand(step.capture_download_to)
      : null;

    let result;
    if (downloadGlob && downloadTo) {
      const absTo = path.join(outDir, downloadTo);
      const dlPromise = page.waitForEvent('download', {
        timeout: 300000,
        predicate: (d) => matchDownloadGlob(downloadGlob, d.suggestedFilename()),
      });
      const [dl] = await Promise.all([dlPromise, runEvalFile(page, file)]);
      await dl.saveAs(absTo);
      result = undefined;
    } else {
      result = await runEvalFile(page, file);
    }

    if (step.save_stdout) {
      const outPath = path.join(outDir, expand(step.save_stdout));
      await writeFile(outPath, `${JSON.stringify(result, null, 2)}\n`);
    }

    if (step.duration) {
      const wait = parseDuration(step.duration);
      if (wait > 0) await page.waitForTimeout(wait);
    }
    return;
  }

  if (step.screenshot != null) {
    const name = expand(String(step.screenshot));
    const target = path.join(outDir, name);
    await page.screenshot({ path: target, fullPage: true });
    return;
  }

  if (step.sleep != null || step.duration != null) {
    const raw = step.sleep ?? step.duration;
    await page.waitForTimeout(parseDuration(raw));
    return;
  }

  const keys = Object.keys(step);
  throw new Error(`Unknown recipe step: ${keys.join(', ')}`);
}

/**
 * @param {import('playwright').Page} page
 * @param {object} recipe
 * @param {string} outDir
 * @param {(s: string) => string} expand
 */
export async function runRecipeSteps(page, recipe, outDir, expand) {
  await ensureOutDir(outDir);
  const url = recipe.url;
  const steps = recipe.steps || [];
  const ctx = { outDir, expand, url, loaded_ms_hint: undefined };

  const t0 = Date.now();
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 120000 });
  if (recipe.ready) {
    await page.waitForFunction(recipe.ready, { timeout: 120000 });
  }
  ctx.loaded_ms_hint = Date.now() - t0;

  for (const st of steps) {
    await executeStep(page, st, ctx);
  }
}
