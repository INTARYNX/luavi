/* Planner assessment, translations, exports and backups. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import assert from 'node:assert/strict';
import * as Category from '../../site/app/js/planner/category.js';
import * as I18n from '../../site/app/js/shared/i18n.js';
import * as Deliverables from '../../site/app/js/planner/deliverables.js';
import * as Backup from '../../site/app/js/shared/backup.js';

import FRENCH from '../../site/app/js/locales/fr.js';
import { readdirSync } from 'node:fs';

/* Texts that read the same in both languages. */
const SAME_IN_FRENCH = new Set(['SAIL', 'maintenance']);
const site = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'site');

let n = 0;
const test = (name, fn) => {
  try {
    fn();
    n++;
  } catch (e) {
    console.error('  x ' + name + ' — ' + e.message);
    process.exitCode = 1;
  }
};

const M = { droneClass: 'C2', maxAltitude: 100, groundRiskBuffer: 100, bvlos: false, assembly: 'no', builtUp: 'no' };
const SCAN = { done: true, noFly: false, needsAuth: false, failed: false, covered: true };
const verdict = (m, s) => Category.verdict(Category.assess({ ...M, ...m }), { ...SCAN, ...s });

test('all clear', () => assert.equal(verdict(), 'ok'));
test('no scan is never ok', () => assert.equal(verdict({}, { done: false }), 'verify'));
test('failed layer is never ok', () => assert.equal(verdict({}, { failed: true }), 'verify'));
test('no-fly zone forbids', () => assert.equal(verdict({}, { noFly: true }), 'forbidden'));
test('above 120 m forbids', () => assert.equal(verdict({ maxAltitude: 121 }), 'forbidden'));
test('BVLOS forbids', () => assert.equal(verdict({ bvlos: true }), 'forbidden'));
test('A3 in a built-up area forbids', () => assert.equal(verdict({ droneClass: 'C3', builtUp: 'yes' }), 'forbidden'));
test('unknown assembly asks to verify', () => assert.equal(verdict({ assembly: 'unknown' }), 'verify'));
test('60 m buffer at 120 m is flagged', () =>
  assert.ok(
    Category.assess({ ...M, maxAltitude: 120, groundRiskBuffer: 60 }).items.some((i) => i.key === 'chk.grb.small')
  ));
test('every assessment key is translated', () => {
  for (const c of ['C0', 'C1', 'C2', 'C3'])
    for (const v of ['yes', 'no', 'unknown']) {
      for (const i of Category.assess({ ...M, droneClass: c, assembly: v, builtUp: v }).items)
        assert.ok(I18n.STRINGS[i.key], i.key);
    }
});
test('every string has three languages with the same placeholders', () => {
  for (const [k, row] of Object.entries(I18n.STRINGS)) {
    assert.equal(row.length, 3, k);
    const ph = row.map((s) => (s.match(/\{\w+\}/g) || []).sort().join());
    assert.ok(ph[0] === ph[1] && ph[1] === ph[2], k);
  }
});
test('markup only uses known keys', () => {
  const html =
    readFileSync(join(site, 'app', 'index.html'), 'utf8') +
    readFileSync(join(site, 'index.html'), 'utf8') +
    readFileSync(join(site, 'privacy.html'), 'utf8');
  for (const [, key] of html.matchAll(/data-(?:i18n(?:-ph|-label)?|alt)="([^"]+)"/g))
    assert.ok(I18n.STRINGS[key] || Object.hasOwn(FRENCH, key) || SAME_IN_FRENCH.has(key), key);
});
test('KML escapes names and closes over coordinates', () => {
  const k = Deliverables.kml('a<b', [
    {
      name: 'x&y',
      ring: [
        [6, 46],
        [7, 46],
        [6, 46]
      ],
      height: 50
    }
  ]);
  assert.ok(k.includes('a&lt;b') && k.includes('x&amp;y') && k.includes('6,46,50'));
});
test('ICS is folded and escaped', () => {
  const s = Deliverables.ics(
    [{ uid: '1', title: 'é'.repeat(100) + ', ok', start: '2026-03-01T08:00:00Z', description: 'a\nb' }],
    '2026-01-01T00:00:00Z'
  );
  assert.ok(s.split('\r\n').every((l) => Buffer.byteLength(l) <= 75));
  assert.ok(s.includes('DTSTART:20260301T080000Z') && s.includes('a\\nb'));
});
test('request follows the language', () =>
  assert.match(
    Deliverables.requestText({ centroid: [6.6, 46.5], maxAltitude: 80, droneClass: 'C2' }, 'Z', 'de').subject,
    /Gesuch/
  ));

const store = (init) => {
  const m = new Map(Object.entries(init));
  return {
    get length() {
      return m.size;
    },
    key: (i) => [...m.keys()][i],
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => m.set(k, v),
    removeItem: (k) => m.delete(k)
  };
};
test('backup round-trips only Luavi keys', () => {
  const a = store({ 'lumi.missions': '[1]', 'luavi.operations.v1': '{}', other: 'keep' });
  const b = store({ 'lumi.missions': '[9]', 'luavi.old': '1', untouched: 'x' });
  Backup.restore(b, Backup.parse(Backup.serialize(Backup.collect(a))));
  assert.equal(b.getItem('lumi.missions'), '[1]');
  assert.equal(b.getItem('luavi.old'), null);
  assert.equal(b.getItem('untouched'), 'x');
  assert.equal(b.getItem('other'), null);
});
test('a foreign or newer file is refused', () => {
  for (const bad of [
    '{',
    '{}',
    '{"format":"luavi-backup","version":2,"items":{}}',
    '{"format":"luavi-backup","version":1,"items":{"evil":"1"}}'
  ])
    assert.throws(() => Backup.parse(bad), bad);
});

if (!process.exitCode) console.log('OK — ' + n + ' checks passed (app).');
test('every English source text has a French translation', () => {
  const js = join(site, 'app', 'js');
  for (const file of readdirSync(js, { recursive: true }).filter(
    (f) => f.endsWith('.js') && !f.startsWith('locales')
  )) {
    const source = readFileSync(join(js, file), 'utf8');
    for (const [, , key] of source.matchAll(/(?<![\w$.])t\(\s*(['"])((?:\\.|(?!\1)[^\\])*)\1/g)) {
      const text = key.replace(/\\(.)/g, '$1');
      assert.ok(I18n.STRINGS[text] || Object.hasOwn(FRENCH, text) || SAME_IN_FRENCH.has(text), `${file}: ${text}`);
    }
  }
});
