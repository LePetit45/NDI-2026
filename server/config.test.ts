import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadConfig } from './config.ts';

test('defaults apply when no variable is set', () => {
  const config = loadConfig({});
  assert.equal(config.port, 3000);
  assert.equal(config.publicUrl, undefined);
  assert.equal(config.trustProxy, 0);
});

test('an empty variable counts as not set', () => {
  const config = loadConfig({ PUBLIC_URL: '', PORT: '', TRUST_PROXY: '1' });
  assert.equal(config.publicUrl, undefined);
  assert.equal(config.port, 3000);
  assert.equal(config.trustProxy, 1);
});

test('an invalid variable is rejected', () => {
  assert.throws(() => loadConfig({ PUBLIC_URL: 'not a url' }), /PUBLIC_URL/);
});
