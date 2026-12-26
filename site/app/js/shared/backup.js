/* The user's data lives in this browser. This module lets them take it out,
   put it back, and keeps the last automatic copies in IndexedDB. */
import { t } from './i18n.js';

const FORMAT = 'luavi-backup';
const VERSION = 1;
const PREFIX = /^(lumi|luavi)\./;
const META = 'luavi.backup.last'; // not part of a backup
const KEEP = 10;

function collect(store) {
  const items = {};
  for (let i = 0; i < store.length; i++) {
    const k = store.key(i);
    if (PREFIX.test(k) && k !== META) items[k] = store.getItem(k);
  }
  return items;
}

function serialize(items, now) {
  return JSON.stringify(
    { format: FORMAT, version: VERSION, exportedAt: (now || new Date()).toISOString(), items },
    null,
    2
  );
}

/* Throws on anything that is not a backup this version can read, so that a
   wrong file never touches the current data. */
function parse(text) {
  let j;
  try {
    j = JSON.parse(text);
  } catch (e) {
    throw new Error(t('backup.invalidJson'), { cause: e });
  }
  if (!j || j.format !== FORMAT) throw new Error(t('backup.notBackup'));
  if (!(j.version <= VERSION)) throw new Error(t('backup.newer'));
  const items = j.items;
  if (!items || typeof items !== 'object') throw new Error(t('backup.empty'));
  Object.keys(items).forEach((k) => {
    if (!PREFIX.test(k) || typeof items[k] !== 'string') throw new Error(t('backup.unexpected', { key: k }));
  });
  return items;
}

function restore(store, items) {
  Object.keys(collect(store)).forEach((k) => {
    store.removeItem(k);
  });
  Object.keys(items).forEach((k) => {
    store.setItem(k, items[k]);
  });
}

/* ── Automatic copies ─────────────────────────────────────────── */

function db() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('luavi', 1);
    req.onupgradeneeded = function () {
      req.result.createObjectStore('snapshots', { keyPath: 'at' });
    };
    req.onsuccess = function () {
      resolve(req.result);
    };
    req.onerror = function () {
      reject(req.error);
    };
  });
}

function list() {
  return db().then((d) => {
    return new Promise((resolve, reject) => {
      const r = d.transaction('snapshots').objectStore('snapshots').getAll();
      r.onsuccess = function () {
        resolve(r.result.reverse());
      };
      r.onerror = function () {
        reject(r.error);
      };
    });
  });
}

function snapshot() {
  const items = collect(localStorage);
  if (!Object.keys(items).length) return Promise.resolve();
  const body = JSON.stringify(items);
  return list()
    .then((all) => {
      if (all[0] && all[0].body === body) return;
      return db().then((d) => {
        return new Promise((resolve) => {
          const tx = d.transaction('snapshots', 'readwrite'),
            s = tx.objectStore('snapshots');
          s.put({ at: new Date().toISOString(), body });
          all.slice(KEEP - 1).forEach((old) => {
            s.delete(old.at);
          });
          tx.oncomplete = resolve;
        });
      });
    })
    .catch(() => {
      /* storage refused: exports still work */
    });
}

export { collect, serialize, parse, restore, snapshot, list, META };
