/* Inline editors of the operator records. */

import { t } from '../shared/i18n.js';
import * as OperationsData from './data.js';
import { ops } from './state.js';
import { persist } from './ui.js';
import { $, $$, esc } from './context.js';
import { renderOperator } from './operator-view.js';

/* Simple inline editors for the operator records. */
function promptEditor(title, fields, values, onSave) {
  const body = fields
    .map((f, i) => {
      const v = values[f.key];
      if (f.type === 'select') {
        return (
          '<div class="field" style="margin-top:12px"><label for="pe-' +
          i +
          '">' +
          esc(f.label) +
          '</label><select id="pe-' +
          i +
          '" data-i="' +
          i +
          '">' +
          f.options
            .map((o) => {
              return (
                '<option value="' +
                esc(o) +
                '"' +
                (String(v) === String(o) ? ' selected' : '') +
                '>' +
                esc(o) +
                '</option>'
              );
            })
            .join('') +
          '</select></div>'
        );
      }
      if (f.type === 'checks') {
        return (
          '<fieldset style="margin-top:12px;border:1px solid var(--line);border-radius:9px;padding:10px"><legend style="font-size:11px;color:var(--muted)">' +
          esc(f.label) +
          '</legend>' +
          f.options
            .map((o) => {
              return (
                '<label style="display:inline-flex;gap:6px;align-items:center;margin-right:14px;font-size:13px"><input type="checkbox" data-i="' +
                i +
                '" value="' +
                esc(o) +
                '"' +
                ((values[f.key] || []).indexOf(o) !== -1 ? ' checked' : '') +
                '> ' +
                esc(t(o)) +
                '</label>'
              );
            })
            .join('') +
          '</fieldset>'
        );
      }
      return (
        '<div class="field" style="margin-top:12px"><label for="pe-' +
        i +
        '">' +
        esc(f.label) +
        '</label><input id="pe-' +
        i +
        '" data-i="' +
        i +
        '" type="' +
        (f.type || 'text') +
        '" value="' +
        esc(v === undefined || v === null ? '' : v) +
        '"/></div>'
      );
    })
    .join('');

  const d = document.createElement('dialog');
  d.style.cssText =
    'border:0;border-radius:14px;padding:0;width:min(520px,calc(100vw - 28px));box-shadow:0 24px 70px rgba(29,51,78,.35)';
  d.innerHTML =
    '<form method="dialog" style="padding:22px"><h2 style="margin:0 0 4px;font-size:18px">' +
    esc(title) +
    '</h2>' +
    body +
    '<div class="row" style="justify-content:flex-end;gap:9px;margin-top:18px"><button type="button" class="btn ghost" id="peCancel">' +
    t('Cancel') +
    '</button>' +
    '<button type="submit" class="btn primary">' +
    t('Save') +
    '</button></div></form>';
  $('#operationsOverlays').appendChild(d);
  d.addEventListener('close', () => {
    d.remove();
  });
  $('#peCancel', d).onclick = function () {
    d.close();
  };
  $('form', d).addEventListener('submit', (e) => {
    e.preventDefault();
    const out = {};
    fields.forEach((f, i) => {
      const nodes = $$('[data-i="' + i + '"]', d);
      if (f.type === 'checks') {
        out[f.key] = nodes
          .filter((n) => {
            return n.checked;
          })
          .map((n) => {
            return n.value;
          });
      } else {
        out[f.key] = nodes[0].value;
      }
    });
    onSave(out);
    d.close();
    persist();
    renderOperator();
  });
  d.showModal();
}

export function editMember(id) {
  const m = id
    ? OperationsData.member(ops.state, id)
    : { name: '', email: '', roles: ['Pilot'], remotePilotCert: '', birthYear: '' };
  promptEditor(
    id ? t('Edit member') : t('Add a member'),
    [
      { key: 'name', label: t('Name') },
      { key: 'email', label: 'E-mail', type: 'email' },
      { key: 'phone', label: t('Phone') },
      { key: 'remotePilotCert', label: t('Competency certificate') },
      { key: 'birthYear', label: t('Year of birth'), type: 'number' },
      { key: 'roles', label: t('Roles'), type: 'checks', options: OperationsData.ROLES }
    ],
    m,
    (v) => {
      v.birthYear = v.birthYear ? Number(v.birthYear) : null;
      if (id) Object.assign(OperationsData.member(ops.state, id), v);
      else OperationsData.upsertMember(ops.state, v);
    }
  );
}

export function editDrone(id) {
  const f = id ? OperationsData.drone(ops.state, id) : { label: '', maker: '', model: '', mtomKg: 1, droneClass: 'C2' };
  promptEditor(
    id ? t('Edit aircraft') : t('Add an aircraft'),
    [
      { key: 'label', label: t('Designation') },
      { key: 'maker', label: t('Manufacturer') },
      { key: 'model', label: t('Model') },
      { key: 'mtomKg', label: t('MTOM (kg)'), type: 'number' },
      { key: 'droneClass', label: t('Class'), type: 'select', options: ['C0', 'C1', 'C2', 'C3', 'C4'] },
      { key: 'note', label: t('Note') }
    ],
    f,
    (v) => {
      v.mtomKg = Number(v.mtomKg) || 0;
      if (id) Object.assign(OperationsData.drone(ops.state, id), v);
      else OperationsData.upsertDrone(ops.state, v);
    }
  );
}

export function editHub(id) {
  const h = id ? OperationsData.hub(ops.state, id) : { name: '', address: '', lat: '', lon: '', note: '' };
  promptEditor(
    id ? t('Edit flight site') : t('Add a flight site'),
    [
      { key: 'name', label: t('Name') },
      { key: 'address', label: t('Address') },
      { key: 'lat', label: t('Latitude'), type: 'number' },
      { key: 'lon', label: t('Longitude'), type: 'number' },
      { key: 'note', label: t('Note') }
    ],
    h,
    (v) => {
      v.lat = v.lat === '' ? null : Number(v.lat);
      v.lon = v.lon === '' ? null : Number(v.lon);
      if (id) Object.assign(OperationsData.hub(ops.state, id), v);
      else OperationsData.upsertHub(ops.state, v);
    }
  );
}
