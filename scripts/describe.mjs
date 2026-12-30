import { readFileSync, writeFileSync } from 'node:fs';
import STEP4 from '../src/index.mjs';

const file = new URL('../describe.json', import.meta.url);
const { key, title, role, path } = STEP4.create().webUi().promptDocs[0];
const content = readFileSync(path, 'utf8').replaceAll('\r\n', '\n');
const expected = JSON.stringify({ ...STEP4.describe, prompts: [{ key, title, role, content }] }, null, 2) + '\n';
if (process.argv.includes('--check')) {
  if (readFileSync(file, 'utf8').replaceAll('\r\n', '\n') !== expected) {
    throw new Error('describe.json is stale. Run npm run describe and review the diff.');
  }
} else {
  writeFileSync(file, expected);
}
