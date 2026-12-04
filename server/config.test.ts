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

test('the guide is disabled without an OpenRouter key', () => {
  assert.equal(loadConfig({}).guide.apiKey, undefined);
  assert.equal(loadConfig({ OPENROUTER_API_KEY: '' }).guide.apiKey, undefined);
  const config = loadConfig({ OPENROUTER_API_KEY: 'test-key', OPENROUTER_MODEL: 'some/model' });
  assert.deepEqual(config.guide, { apiKey: 'test-key', model: 'some/model', maxTokens: 1000 });
});
