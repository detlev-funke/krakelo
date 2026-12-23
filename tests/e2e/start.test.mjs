import test from 'node:test';
import assert from 'node:assert/strict';
import { mitApp } from './helfer.mjs';
test('Startet, zeichnet, macht rückgängig und behält das Scribble nach dem Neuladen', () => mitApp(async ({ page, draw, app, errors }) => {
  const n = () => app(() => window.krakelo.store.layer.items.length);
  await draw((t) => [300 + t * 300, 300 + Math.sin(t * 8) * 50]); await draw((t) => [300 + t * 300, 450]); assert.equal(await n(), 2);
  await page.keyboard.press('Control+z'); assert.equal(await n(), 1); await page.keyboard.press('Control+Shift+z'); assert.equal(await n(), 2);
  await app(() => window.krakelo.saveNow()); await page.reload(); await page.waitForSelector('html[data-bereit]'); assert.equal(await n(), 2);
  assert.deepEqual(errors, []);
}));
