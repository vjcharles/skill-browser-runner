import { readdirSync, readFileSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

import YAML from 'yaml';

export function nextFreeIndex(outDir) {
  try {
    const names = readdirSync(outDir, { withFileTypes: true })
      .filter((d) => d.isFile())
      .map((d) => d.name);
    let max = 0;
    for (const n of names) {
      for (const m of n.matchAll(/\d+/g)) {
        const v = parseInt(m[0], 10);
        if (!Number.isNaN(v)) max = Math.max(max, v);
      }
    }
    return max + 1;
  } catch {
    return 1;
  }
}

export function makeExpander(outDir) {
  const ts = Date.now();
  let nOnce = null;
  return function expand(s) {
    let n = nOnce;
    if (n == null) {
      n = nextFreeIndex(outDir);
      nOnce = n;
    }
    const ns = String(n).padStart(3, '0');
    return String(s).replace(/\{n\}/g, ns).replace(/\{ts\}/g, String(ts));
  };
}

export function loadRecipe(filePath) {
  const raw = readFileSync(filePath, 'utf8');
  const doc = YAML.parse(raw);
  if (!doc || typeof doc !== 'object') throw new Error('Recipe: invalid YAML root');
  if (!doc.url) throw new Error('Recipe: missing url');
  return doc;
}

export async function prepareOutDir(outDir) {
  await mkdir(outDir, { recursive: true });
}

export { path };
