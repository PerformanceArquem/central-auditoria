import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import workerHtml from '../cloudflare/admin-settings-index.mjs';

test('Cloudflare root HTML stays byte-for-byte synchronized with index.html', async () => {
  const source = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  assert.equal(workerHtml, source);
});
