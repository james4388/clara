import assert from 'node:assert/strict';
import { test } from 'node:test';

test('settings saved before notes were named by piano key get the new default and keep the rest', async () => {
  const kept = new Map([['fb.settings', JSON.stringify({ view: 'both', labels: 'octaves', keyLabels: false, volume: 0.3 })]]);
  (globalThis as unknown as { localStorage: unknown }).localStorage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v) };
  const { loadSettings, saveSettings } = await import('../src/store.ts'), s = loadSettings();
  assert.equal(s.names, 'keys'); assert.deepEqual([s.view, s.labels, s.keyLabels, s.volume], ['both', 'octaves', false, 0.3]);
  s.names = 'song'; saveSettings(s); assert.equal(loadSettings().names, 'song');
});
