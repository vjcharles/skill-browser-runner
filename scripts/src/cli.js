import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import mri from 'mri';
import { chromium } from 'playwright';

import { loadRecipe, makeExpander, prepareOutDir } from './recipe.js';
import { runRecipeSteps } from './steps.js';
import {
  launchContext,
  loadProbeScript,
  parseDuration,
  runInspectFlow,
  stringifyJson,
  runEvalFile,
} from './runner.js';

function help() {
  console.log(`browser-runner — headless JS surface inspector & recipe runner

Usage:
  browser-runner inspect <url> [options]
  browser-runner run <recipe.yaml> --out <dir>
  browser-runner --url <url> [flags-mode steps...]

Commands:
  inspect    Dump probe JSON for a page (default watch 5s)
  run        Execute a YAML recipe

Inspect options:
  --watch <dur>         Observe window after load (default 5s); e.g. 1s, 500ms
  --watch-after <dur>   After --click, observe this long (default: same as --watch)
  --click <selector>    Click selector then continue observation
  --ready <expr>        waitForFunction body (page JS)
  --headed              Show browser window
  --screenshot <path>   Save PNG after observation
  -o, --out <file>      Write JSON to file instead of stdout

Run options:
  --out, -o <dir>       Output directory (required)

Flags mode (ordered):
  --url <url> --ready <expr> --headed
  --eval-file <path> [--eval-stdout-to <path>]
  --click <selector>
  --capture-download <glob> --capture-download-to <path>
  --duration <dur>
  --out <dir>

Environment:
  PLAYWRIGHT_BROWSERS_PATH  Optional browsers cache path
`);
}

function prettyStdout() {
  return process.stdout.isTTY;
}

function resolveRecipeSteps(recipePath, recipe) {
  const base = path.dirname(path.resolve(recipePath));
  const steps = recipe.steps || [];
  return steps.map((st, i) => {
    if (st && typeof st === 'object' && st.eval) {
      assertEvalIsPath(st.eval, i);
      return { ...st, eval: path.resolve(base, st.eval) };
    }
    return st;
  });
}

function assertEvalIsPath(value, stepIndex) {
  const looksInline =
    typeof value !== 'string' ||
    value.includes('\n') ||
    /^[(]|^\s*(async|function|const|let|var)\b/.test(value) ||
    !/\.js$/.test(value.trim());
  if (looksInline) {
    const preview = String(value).slice(0, 60).replace(/\n/g, ' ');
    console.error(
      `recipe step ${stepIndex}: eval must be a path to a .js file, not inline JS.\n` +
      `  Got: ${preview}${String(value).length > 60 ? '...' : ''}\n` +
      `  Fix: write the JS to a sibling file (e.g. dial.js) and reference it:\n` +
      `       - eval: dial.js\n` +
      `  See SKILL.md "Script contract" for the sidecar pattern.`,
    );
    process.exit(1);
  }
}

export async function main() {
  const argv = process.argv.slice(2);
  if (argv.length === 0 || argv.includes('-h') || argv.includes('--help')) {
    help();
    process.exit(argv.length === 0 ? 1 : 0);
  }

  const cmd = argv[0];

  if (cmd === 'inspect') {
    const parsed = mri(argv.slice(1), {
      boolean: ['headed'],
      string: ['watch', 'watch-after', 'click', 'screenshot', 'out', 'ready', 'o'],
      alias: { o: 'out' },
      default: { watch: '5s' },
    });
    const url = parsed._[0];
    if (!url) {
      console.error('inspect: missing url');
      process.exit(1);
    }

    const probe = await loadProbeScript();
    const { browser, context } = await launchContext(chromium, {
      headless: !parsed.headed,
    });
    const page = await context.newPage();
    await page.addInitScript(probe);

    try {
      const report = await runInspectFlow(page, {
        url,
        readyExpr: parsed.ready,
        watch: parsed.watch,
        watchAfter: parsed['watch-after'],
        clickSel: parsed.click,
        screenshotPath: parsed.screenshot,
      });

      const body = stringifyJson(report, prettyStdout());
      if (parsed.out) {
        await writeFile(parsed.out, body);
      } else {
        process.stdout.write(body);
      }
    } finally {
      await browser.close();
    }
    return;
  }

  if (cmd === 'run') {
    const parsed = mri(argv.slice(1), {
      string: ['out', 'o'],
      boolean: ['headed'],
      alias: { o: 'out' },
    });
    const recipePath = parsed._[0];
    const outDir = parsed.out || parsed.o;
    if (!recipePath || !outDir) {
      console.error('usage: browser-runner run <recipe.yaml> --out <dir>');
      process.exit(1);
    }

    const recipe = loadRecipe(path.resolve(recipePath));
    recipe.steps = resolveRecipeSteps(recipePath, recipe);
    const expand = makeExpander(path.resolve(outDir));
    await prepareOutDir(path.resolve(outDir));

    const probe = await loadProbeScript();
    const headless = recipe.headless !== false && !parsed.headed;
    const { browser, context } = await launchContext(chromium, { headless });
    const page = await context.newPage();
    await page.addInitScript(probe);

    try {
      await runRecipeSteps(page, recipe, path.resolve(outDir), expand);
    } finally {
      await browser.close();
    }
    return;
  }

  if (cmd.startsWith('-') || argv.includes('--url')) {
    const parsed = parseFlagsMode(argv);
    if (!parsed.url || !parsed.outDir) {
      console.error('flags-mode requires --url and --out');
      process.exit(1);
    }

    await prepareOutDir(parsed.outDir);
    const probe = await loadProbeScript();
    const { browser, context } = await launchContext(chromium, {
      headless: !parsed.headed,
    });
    const page = await context.newPage();
    await page.addInitScript(probe);

    try {
      const t0 = Date.now();
      await page.goto(parsed.url, { waitUntil: 'domcontentloaded', timeout: 120000 });
      if (parsed.ready) {
        await page.waitForFunction(parsed.ready, { timeout: 120000 });
      }
      void (Date.now() - t0);

      for (const step of parsed.ordered) {
        if (step.type === 'eval') {
          let result;
          if (step.captureGlob && step.captureTo) {
            const to = path.join(parsed.outDir, step.captureTo);
            const dlPromise = page.waitForEvent('download', {
              timeout: 300000,
              predicate: (d) => {
                const pat = step.captureGlob;
                const name = d.suggestedFilename() || '';
                if (!pat.includes('*') && !pat.includes('?')) return pat === name;
                const re = new RegExp(
                  `^${pat.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')}$`,
                  'i',
                );
                return re.test(name);
              },
            });
            const [dl] = await Promise.all([dlPromise, runEvalFile(page, step.file)]);
            await dl.saveAs(to);
          } else {
            result = await runEvalFile(page, step.file);
          }
          if (step.stdoutTo) {
            await writeFile(
              path.join(parsed.outDir, step.stdoutTo),
              `${JSON.stringify(result, null, 2)}\n`,
            );
          }
        } else if (step.type === 'click') {
          await page.locator(step.selector).first().click({ timeout: 30000 });
        } else if (step.type === 'sleep') {
          await page.waitForTimeout(step.ms);
        }
        if (step.postDuration && step.postDuration > 0) {
          await page.waitForTimeout(step.postDuration);
        }
      }
    } finally {
      await browser.close();
    }
    return;
  }

  console.error(`Unknown command: ${cmd}`);
  help();
  process.exit(1);
}

/**
 * @param {string[]} argv
 */
function parseFlagsMode(argv) {
  const out = {
    url: null,
    ready: null,
    headed: false,
    outDir: null,
    ordered: /** @type {any[]} */ ([]),
  };

  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--url') {
      out.url = argv[++i];
    } else if (a === '--ready') {
      out.ready = argv[++i];
    } else if (a === '--headed') {
      out.headed = true;
    } else if (a === '--out') {
      out.outDir = argv[++i];
    } else if (a === '--eval-file') {
      const file = argv[++i];
      const step = { type: 'eval', file };
      out.ordered.push(step);
      let j = i + 1;
      while (j < argv.length && argv[j].startsWith('--')) {
        const k = argv[j];
        if (k === '--eval-stdout-to') {
          step.stdoutTo = argv[j + 1];
          j += 2;
        } else if (k === '--capture-download') {
          step.captureGlob = argv[j + 1];
          j += 2;
        } else if (k === '--capture-download-to') {
          step.captureTo = argv[j + 1];
          j += 2;
        } else if (k === '--duration') {
          step.postDuration = parseDuration(argv[j + 1]);
          j += 2;
        } else {
          break;
        }
      }
      i = j - 1;
    } else if (a === '--click') {
      out.ordered.push({ type: 'click', selector: argv[++i] });
    } else if (a === '--duration') {
      const ms = parseDuration(argv[++i]);
      out.ordered.push({ type: 'sleep', ms });
    }
  }

  return out;
}
