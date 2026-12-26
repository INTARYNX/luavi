/* Assembles dist/: exactly what is published, plus the offline file list. */
import { createHash } from 'node:crypto';
import { cpSync, existsSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const site = join(root, 'site');
const dist = join(root, 'dist');
if (!existsSync(join(site, 'app', 'vendor', 'fonts.css'))) throw new Error('Run "npm run vendor" first.');

rmSync(dist, { recursive: true, force: true });
cpSync(site, dist, { recursive: true });
cpSync(join(root, 'LICENSE'), join(dist, 'LICENSE'));

/* Cesium loads its workers and assets by fixed names, so the version goes into
   the folder: an upgrade never meets files the CDN or a browser still holds. */
const cesium = `cesium-${JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).dependencies.cesium}`;
renameSync(join(dist, 'app', 'vendor', 'cesium'), join(dist, 'app', 'vendor', cesium));
const simulator = join(dist, 'app', 'simulator.html');
writeFileSync(simulator, readFileSync(simulator, 'utf8').replaceAll('vendor/cesium/', `vendor/${cesium}/`));

const walk = (dir) =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
/* The 3D engines are large and cached on first use instead. */
const shell = walk(dist)
  .map((p) => relative(dist, p).replace(/\\/g, '/'))
  .filter((p) => !/vendor\/(cesium|maptalks|three)|\.glb$|^landing|og-image|sw\.js$|sitemap|robots|LICENSE/.test(p));
const hash = createHash('sha256');
for (const p of walk(dist)) if (!p.includes('cesium')) hash.update(readFileSync(p));
const version = hash.digest('hex').slice(0, 12);

/* The CDN keeps scripts and styles for hours: a new address per release stops
   a fresh page from running with the previous code. */
const own = (p) => /\.(js|css)$/.test(p) && !p.includes('vendor/');
for (const p of walk(dist).filter((f) => f.endsWith('.html') && !f.includes('vendor'))) {
  writeFileSync(
    p,
    readFileSync(p, 'utf8').replace(/((?:src|href)=")([^":?]+\.(?:js|css))(?:\?[^"]*)?"/g, (all, attr, file) =>
      own(file) ? `${attr}${file}?v=${version}"` : all
    )
  );
}

for (const p of walk(dist).filter((f) => f.endsWith('.js') && own(relative(dist, f).replace(/\\/g, '/')))) {
  writeFileSync(
    p,
    readFileSync(p, 'utf8').replace(/(\bfrom |\bimport )'(\.{1,2}\/[^']+\.js)'/g, `$1'$2?v=${version}'`)
  );
}

const sw = readFileSync(join(dist, 'sw.js'), 'utf8')
  .replace("const VERSION = 'dev';", `const VERSION = '${version}';`)
  .replace(
    'const SHELL = [];',
    `const SHELL = ${JSON.stringify(shell.map((p) => (own(p) ? `${p}?v=${version}` : p)))};`
  );
writeFileSync(join(dist, 'sw.js'), sw);
console.log(`dist/ ready — version ${version}, ${shell.length} files available offline`);
