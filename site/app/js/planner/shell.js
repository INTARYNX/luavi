/* Entry point of the application page: wires the shell around the planner and Operations. */

import { Luavi, map, IS_MOBILE } from './planner.js';
import * as Deliverables from './deliverables.js';
import * as Backup from '../shared/backup.js';
import * as I18n from '../shared/i18n.js';

Backup.snapshot();
window.addEventListener('pagehide', () => {
  Backup.snapshot();
});

/* Deliverables */
Array.prototype.forEach.call(document.querySelectorAll('#deliverables [data-act]'), (b) => {
  b.onclick = function () {
    Deliverables.run(b.dataset.act, Luavi.mission(), Luavi.setWind);
  };
});

/* Place search (swisstopo), submitted on Enter. */
const input = document.getElementById('placeSearch');
const out = document.getElementById('placeResults');
function show(message) {
  out.innerHTML = '';
  const li = document.createElement('li');
  li.textContent = message;
  out.appendChild(li);
  out.hidden = false;
}
input.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    out.hidden = true;
    return;
  }
  if (e.key !== 'Enter' || input.value.trim().length < 2) return;
  fetch(
    'https://api3.geo.admin.ch/rest/services/api/SearchServer?type=locations&limit=6&sr=4326&lang=' +
      I18n.lang +
      '&searchText=' +
      encodeURIComponent(input.value.trim())
  )
    .then((r) => {
      if (!r.ok) throw new Error();
      return r.json();
    })
    .then((j) => {
      if (!j.results || !j.results.length) {
        show(I18n.t('search.none'));
        return;
      }
      out.innerHTML = '';
      j.results.forEach((res) => {
        const a = res.attrs,
          li = document.createElement('li'),
          b = document.createElement('button');
        b.type = 'button';
        b.textContent = String(a.label).replace(/<[^>]*>/g, '');
        b.onclick = function () {
          map.setView([a.lat, a.lon], 16);
          out.hidden = true;
          if (IS_MOBILE) document.getElementById('sidebar').classList.add('collapsed');
        };
        li.appendChild(b);
        out.appendChild(li);
      });
      out.hidden = false;
    })
    .catch(() => {
      show(I18n.t('search.fail'));
    });
});

/* Mobile tab bar: the four places of the application. */
const tabs = document.querySelectorAll('#tabbar [data-tab]');
const side = document.getElementById('sidebar');
const panel = document.getElementById('analysisPanel');
const operationsMode = function () {
  return !document.getElementById('operationsStage').hidden;
};
/* The bar follows what is on screen, however the user got there. */
function sync() {
  const id = operationsMode()
    ? 'ops'
    : panel.classList.contains('open')
      ? 'analysis'
      : side.classList.contains('collapsed')
        ? 'map'
        : 'plan';
  Array.prototype.forEach.call(tabs, (b) => {
    if (b.dataset.tab === id) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
}
Array.prototype.forEach.call(tabs, (b) => {
  b.onclick = function () {
    const id = b.dataset.tab;
    const again = id === 'ops' && operationsMode() && side.classList.contains('collapsed');
    Luavi.setMode(id === 'ops' ? 'operations' : 'plan');
    side.classList.toggle('collapsed', !(id === 'plan' || again));
    panel.classList.toggle('open', id === 'analysis');
    if (id === 'map')
      setTimeout(() => {
        map.invalidateSize();
      }, 300);
  };
});
const watcher = new MutationObserver(sync);
watcher.observe(side, { attributeFilter: ['class'] });
watcher.observe(panel, { attributeFilter: ['class'] });
watcher.observe(document.getElementById('operationsStage'), { attributeFilter: ['hidden'] });
sync();

/* Offline banner */
const banner = document.createElement('div');
banner.className = 'offline-banner';
banner.setAttribute('role', 'alert');
banner.textContent = I18n.t('net.offline');
document.body.appendChild(banner);
function net() {
  banner.hidden = navigator.onLine;
}
window.addEventListener('online', net);
window.addEventListener('offline', net);
net();

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('../sw.js').catch((e) => {
    console.warn('Service worker', e);
  });
}
