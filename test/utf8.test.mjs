import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

// JSON data stays plain UTF-8 (see scripts/check-json-utf8.mjs and AGENTS.md).
test('JSON files are UTF-8 without \\u escapes', () => {
  assert.doesNotThrow(() => execFileSync(process.execPath, ['scripts/check-json-utf8.mjs'], { stdio: 'pipe' }));
});
