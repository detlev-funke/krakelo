// Erzeugt die App-Symbole (benötigt Playwright): node tools/icons.cjs
const { chromium } = require('playwright'), fs = require('fs');
// Eine Kringel-Schlaufe, wie man sie beim Telefonieren malt
let d = ''; for (let i = 0; i <= 240; i++) { const t = i / 240, a = t * Math.PI * 2 * 4.5 - 1.2, r = 58 + 42 * Math.sin(t * Math.PI); d += (i ? 'L' : 'M') + (128 + t * 256 - Math.cos(a) * r * 0.82).toFixed(1) + ' ' + (256 - Math.sin(a) * r * 1.25 + (t - 0.5) * -46).toFixed(1); }
const svg = (r, k) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="${r}" fill="#2f55d4"/><path d="M0 128H512M0 256H512M0 384H512M128 0V512M256 0V512M384 0V512" stroke="#fff" stroke-opacity=".16" stroke-width="5"/><path transform="translate(256 256) scale(${k}) translate(-256 -256)" d="${d}" fill="none" stroke="#fff" stroke-width="27" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
(async () => {
  fs.writeFileSync('icons/icon.svg', svg(112, 1)); const b = await chromium.launch(), p = await b.newPage();
  for (const [n, s, r, k] of [['icon-192', 192, 112, 1], ['icon-512', 512, 112, 1], ['maskable-512', 512, 0, 0.78], ['apple-touch-icon', 180, 0, 0.9]]) { await p.setViewportSize({ width: s, height: s }); await p.setContent(`<style>body{margin:0}svg{display:block;width:${s}px;height:${s}px}</style>` + svg(r, k)); await p.screenshot({ path: `icons/${n}.png`, omitBackground: true }); }
  await b.close();
})();
