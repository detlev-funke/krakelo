// Stellt dist/ für GitHub Pages zusammen: Version und Dateiliste mit Prüfsummen in den Service Worker schreiben.
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execSync } from 'node:child_process';
import { join, relative } from 'node:path';
const out = process.argv[2] || 'dist', git = (c) => { try { return execSync('git ' + c, { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return ''; } };
const pkg = JSON.parse(await readFile('package.json', 'utf8')), sha = process.env.KRAKELO_SHA || (process.env.GITHUB_SHA || git('rev-parse HEAD') || Date.now().toString(36)).slice(0, 7), version = `${pkg.version}+${sha}`;
if (!relative(out, '.').startsWith('..')) throw new Error('Der Zielordner darf das Projekt nicht enthalten: ' + out);
await rm(out, { recursive: true, force: true }); await mkdir(out, { recursive: true });
for (const p of ['index.html', 'theorie.html', 'manifest.webmanifest', 'css', 'js', 'icons', 'LICENSE']) await cp(p, join(out, p), { recursive: true });
const v = await readFile('js/version.js', 'utf8'); await writeFile(join(out, 'js/version.js'), v.replace("VERSION = 'dev'", `VERSION = '${version}'`).replace("BUILT = ''", `BUILT = '${new Date().toISOString()}'`));
const files = (await readdir(out, { recursive: true, withFileTypes: true })).filter((f) => f.isFile() && f.name !== 'LICENSE').map((f) => relative(out, join(f.parentPath ?? f.path, f.name)).replace(/\\/g, '/')).sort(), assets = {};
for (const f of files) assets[f === 'index.html' ? './' : './' + f] = createHash('sha256').update(await readFile(join(out, f))).digest('hex');
const sw = await readFile('sw.js', 'utf8'), done = sw.replace("const VERSION = 'dev'", `const VERSION = '${version}'`).replace('const ASSETS = {}', `const ASSETS = ${JSON.stringify(assets, null, 1)}`);
if (done === sw || !done.includes(assets['./'])) throw new Error('Platzhalter in sw.js nicht gefunden');
await writeFile(join(out, 'sw.js'), done); await writeFile(join(out, '.nojekyll'), '');
console.log(`Krakelo ${version}: ${files.length} Dateien in ${out}/`);
