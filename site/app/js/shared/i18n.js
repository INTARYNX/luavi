/* Interface languages. t() takes either a message id of locales/messages.js
   (planner, landing page, report) or an English source text that has a
   French translation in locales/fr.js (Operations, SORA wizard). An unknown
   key is returned as it is, which gives the English text.
   Static markup uses data-i18n (text), data-i18n-ph (placeholder) and
   data-i18n-label (aria-label + title). */
import { MESSAGES } from '../locales/messages.js';
import FRENCH from '../locales/fr.js';

const LANGS = ['fr', 'de', 'en'];
const KEY = 'luavi.lang';

function detect() {
  let saved = null;
  try {
    saved = localStorage.getItem(KEY);
  } catch (e) {}
  const q = /[?&]lang=(fr|de|en)/.exec(window.location.search);
  const nav = (navigator.language || 'en').slice(0, 2);
  const l = (q && q[1]) || saved || nav;
  return LANGS.indexOf(l) !== -1 ? l : 'en';
}

const lang = typeof window !== 'undefined' ? detect() : 'en';

function lookup(key, locale) {
  const row = MESSAGES[key];
  if (row) return row[LANGS.indexOf(locale)] || row[0];
  return locale === 'fr' && Object.hasOwn(FRENCH, key) ? FRENCH[key] : key;
}

function t(key, params, locale = lang) {
  return lookup(key, locale).replace(/\{(\w+)\}/g, (m, name) => {
    return params && params[name] !== undefined ? params[name] : m;
  });
}

function apply(root) {
  const sel = document.getElementById('lang');
  if (sel) sel.value = lang;
  const r = root || document;
  const each = function (sel, fn) {
    Array.prototype.forEach.call(r.querySelectorAll(sel), fn);
  };
  /* *word* marks the accented part of a headline. */
  each('[data-i18n]', (el) => {
    const parts = t(el.getAttribute('data-i18n')).split('*');
    if (parts.length < 3) {
      el.textContent = parts.join('*');
      return;
    }
    el.textContent = '';
    parts.forEach((p, i) => {
      if (i % 2 === 0) {
        el.appendChild(document.createTextNode(p));
        return;
      }
      const s = document.createElement('span');
      s.className = 'grad';
      s.textContent = p;
      el.appendChild(s);
    });
  });
  each('[data-i18n-ph]', (el) => {
    el.placeholder = t(el.getAttribute('data-i18n-ph'));
  });
  each('[data-i18n-label]', (el) => {
    const v = t(el.getAttribute('data-i18n-label'));
    el.setAttribute('aria-label', v);
    el.title = v;
  });
  if (!root) document.documentElement.lang = lang;
}

/* Changing language reloads: every panel is rebuilt in one language. */
function set(l) {
  try {
    localStorage.setItem(KEY, l);
  } catch (e) {}
  const u = new URL(window.location.href);
  u.searchParams.delete('lang');
  window.location.replace(u.toString());
}

export { t, apply, set, LANGS, MESSAGES as STRINGS, lang };
