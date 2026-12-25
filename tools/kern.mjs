// Übersetzt den Rechenkern (wasm/, Rust) nach js/kern.wasm: npm run kern
// Braucht einmalig: rustup target add wasm32-unknown-unknown. Zum Entwickeln an allem anderen ist kein Rust nötig, die fertige Datei liegt bei.
import { execSync } from 'node:child_process';
import { copyFileSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
/** Prüfsumme der Quelltexte. Der Test vergleicht sie mit wasm/stand.txt und merkt so, wenn js/kern.wasm veraltet ist */
export const stand = () => { const d = new URL('../wasm/', import.meta.url), h = createHash('sha256'); for (const f of ['Cargo.toml', '.cargo/config.toml', ...readdirSync(new URL('src', d)).sort().map((f) => 'src/' + f)]) h.update(f).update(readFileSync(new URL(f, d))); return h.digest('hex'); };
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  execSync('cargo build --release --locked', { cwd: new URL('../wasm', import.meta.url), stdio: 'inherit' });
  const nach = new URL('../js/kern.wasm', import.meta.url); copyFileSync(new URL('../wasm/target/wasm32-unknown-unknown/release/krakelo_kern.wasm', import.meta.url), nach); console.log('js/kern.wasm:', statSync(nach).size, 'Byte');
  writeFileSync(new URL('../wasm/stand.txt', import.meta.url), stand() + '\n');
}
