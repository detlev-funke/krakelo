// Gemeinsames Gerüst der Browsertests. Jede Datei tests/e2e/*.test.mjs startet ihren eigenen Server.
import { createRequire } from 'node:module';
import { serve } from '../../tools/serve.mjs';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
export { devices };
/** Startet App und Browser. f({page, base, errors, draw, set, app}) */
export async function mitApp(f, { dir = '.', context = {}, path = '' } = {}) {
  const s = await serve(dir, 0), base = `http://localhost:${s.address().port}/`, b = await chromium.launch();
  try {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, ...context }), page = await ctx.newPage(), errors = [];
    page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(base + path); await page.waitForSelector('html[data-bereit]');
    const draw = async (g, n = 30) => { await page.mouse.move(...g(0)); await page.mouse.down(); for (let i = 1; i <= n; i++) await page.mouse.move(...g(i / n)); await page.mouse.up(); };
    const app = (fn, arg) => page.evaluate(fn, arg), set = (o) => app((q) => { for (const [k, v] of Object.entries(q)) window.krakelo.set(k, v); }, o);
    await f({ page, ctx, base, errors, draw, set, app });
  } finally { await b.close(); s.close(); }
}
