/* Copies the pinned libraries of package.json into app/vendor, so the
   application serves every script, style and font itself. */
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const nm = join(root, 'node_modules');
const out = join(root, 'site', 'app', 'vendor');
const copy = (from, to) => cpSync(join(nm, from), join(out, to), { recursive: true });

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
copy('leaflet/dist/leaflet.css', 'leaflet/leaflet.css');
copy('leaflet/dist/leaflet.js', 'leaflet/leaflet.js');
copy('leaflet/dist/images', 'leaflet/images');
copy('@turf/turf/turf.min.js', 'turf.min.js');
copy('three/build/three.min.js', 'three.min.js');
copy('maptalks/dist/maptalks.min.js', 'maptalks/maptalks.min.js');
copy('maptalks/dist/maptalks.css', 'maptalks/maptalks.css');
copy('maptalks/dist/images', 'maptalks/images');
copy('maptalks.three/dist/maptalks.three.min.js', 'maptalks.three.min.js');
copy('cesium/Build/Cesium', 'cesium');
rmSync(join(out, 'cesium', 'index.js'), { force: true });
rmSync(join(out, 'cesium', 'index.cjs'), { force: true });

let css = '';
for (const [family, weights] of [
  ['inter', [400, 500, 600, 700, 800]],
  ['jetbrains-mono', [400, 500, 600, 700]]
]) {
  for (const w of weights) {
    for (const subset of ['latin', 'latin-ext']) {
      const file = `${family}-${subset}-${w}-normal.woff2`;
      copy(`@fontsource/${family}/files/${file}`, `fonts/${file}`);
    }
    css += readFileSync(join(nm, `@fontsource/${family}/${w}.css`), 'utf8')
      .split('@font-face')
      .filter((b) => /-(latin|latin-ext)-\d/.test(b))
      .map(
        (b) =>
          '@font-face' +
          b.replace(/url\(\.\/files\//g, 'url(fonts/').replace(/, url\([^)]*\.woff\) format\('woff'\)/g, '')
      )
      .join('');
  }
}
writeFileSync(join(out, 'fonts.css'), css);
console.log('vendor -> app/vendor');
