/* "My data" dialog: backup file, restore and automatic snapshots. */

import * as Deliverables from './deliverables.js';
import * as Backup from '../shared/backup.js';
import * as I18n from '../shared/i18n.js';

function today() {
  return new Date().toISOString().slice(0, 10);
}

function open() {
  const last = localStorage.getItem(Backup.META);
  const d = Deliverables.dialog(
    '<h2>' +
      I18n.t('nav.data') +
      '</h2>' +
      '<p>' +
      I18n.t('data.intro') +
      ' <b>' +
      I18n.t('data.last', { date: last ? last.slice(0, 10) : I18n.t('data.never') }) +
      '</b>.</p>' +
      '<p><button type="button" class="btn-primary" data-export>' +
      I18n.t('data.download') +
      '</button> ' +
      '<button type="button" class="btn-secondary" data-import>' +
      I18n.t('data.restoreFile') +
      '</button>' +
      '<input type="file" accept="application/json,.json" hidden/></p>' +
      '<h3>' +
      I18n.t('data.snapshots') +
      '</h3><ul data-snaps><li>…</li></ul>'
  );
  const file = d.querySelector('input[type=file]');

  function load(items) {
    if (!confirm(I18n.t('data.confirm'))) return;
    Backup.snapshot().then(() => {
      Backup.restore(localStorage, items);
      window.location.reload();
    });
  }
  d.querySelector('[data-export]').onclick = function () {
    Deliverables.download(
      'luavi_backup_' + today() + '.json',
      Backup.serialize(Backup.collect(localStorage)),
      'application/json'
    );
    localStorage.setItem(Backup.META, new Date().toISOString());
  };
  d.querySelector('[data-import]').onclick = function () {
    file.click();
  };
  file.onchange = function () {
    if (!file.files[0]) return;
    file.files[0]
      .text()
      .then((t) => {
        load(Backup.parse(t));
      })
      .catch((e) => {
        alert(e.message);
      });
  };
  Backup.list()
    .then((all) => {
      const ul = d.querySelector('[data-snaps]');
      ul.innerHTML = all.length ? '' : '<li>' + I18n.t('data.none') + '</li>';
      all.forEach((s) => {
        const li = document.createElement('li');
        li.textContent = new Date(s.at).toLocaleString(I18n.lang + '-CH') + ' ';
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'linklike';
        b.textContent = I18n.t('data.restore');
        b.onclick = function () {
          load(JSON.parse(s.body));
        };
        li.appendChild(b);
        ul.appendChild(li);
      });
    })
    .catch(() => {
      d.querySelector('[data-snaps]').innerHTML = '<li>' + I18n.t('data.unavailable') + '</li>';
    });
}

export { open };
