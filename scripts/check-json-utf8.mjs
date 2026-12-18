#!/usr/bin/env node

/**
 * Data files are saved as UTF-8: "é", "°", "×", not "\u00e9". Escaped non-ASCII turns a
 * one-line data change into a diff of thousands of lines, and escaped control characters
 * (\u0003) are always a copy-paste or PDF-extraction accident. Checks every JSON file git
 * tracks, except generated files that escape on purpose (EXEMPT).
 *
 * To fix a file: load it and write it back with the repo's formatter or JSON.stringify,
 * which keep non-ASCII as is (Python: json.dump(..., ensure_ascii=False)).
 */

import fs from 'node:fs';
import { execSync } from 'node:child_process';

const EXEMPT = new Set(process.argv.slice(2));
const files = execSync('git ls-files "*.json"', { encoding: 'utf8' }).split('\n').filter(f => f && !EXEMPT.has(f));
const problems = [];

files.forEach(file => {
  const text = fs.readFileSync(file, 'utf8');
  const re = /(?<!\\)((?:\\\\)*)\\u([0-9a-fA-F]{4})/g;
  let m;
  let count = 0;
  let first = '';
  while ((m = re.exec(text))) {
    const code = parseInt(m[2], 16);
    if (code >= 0x80 || code < 0x20) {
      count++;
      if (!first) {
        const line = text.slice(0, m.index).split('\n').length;
        first = `line ${line}: \\u${m[2]}` + (code < 0x20 ? ' (control character)' : ` (${String.fromCharCode(code)})`);
      }
    }
  }
  // Raw control characters (other than newline, tab, carriage return) don't belong either.
  let raw = -1;
  for (let i = 0; i < text.length && raw < 0; i++) {
    const c = text.charCodeAt(i);
    if (c < 0x20 && c !== 0x0a && c !== 0x09 && c !== 0x0d) raw = i;
  }
  if (raw >= 0) problems.push(`${file}: raw control character on line ${text.slice(0, raw).split('\n').length}`);
  if (count) problems.push(`${file}: ${count} escaped character(s), first at ${first}`);
});

if (problems.length) {
  console.error('JSON files must be saved as UTF-8 without \\u escapes:');
  problems.forEach(p => console.error('  ' + p));
  process.exit(1);
}
console.log(`OK: ${files.length} JSON files are plain UTF-8 (no \\u escapes)`);
