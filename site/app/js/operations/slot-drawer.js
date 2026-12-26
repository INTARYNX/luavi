/* Drawer of one slot: authorisations, checks, dossier and history. */

import { t } from '../shared/i18n.js';
import * as OperationsData from './data.js';
import * as OperationsRules from './rules.js';
import * as SoraUI from '../sora/wizard.js';
import { ops } from './state.js';
import { persist, renderSlots } from './ui.js';
import { $, $$, esc, cur, hhmm, dateLong, toast } from './context.js';
import { slotAuthorizations, closeDrawer } from './slots-view.js';
import { openLogDialog } from './journal-view.js';

export function renderDrawer() {
  const slot = OperationsData.slot(ops.state, cur.slotId);
  if (!slot) return;
  const body = $('#drawerBody');
  const ev = slot._evaluation || slotAuthorizations(slot);
  const auth = slotAuthorizations(slot);

  let h =
    '<div class="tabs">' +
    '<button data-tab="chain" class="' +
    (cur.tab === 'chain' ? 'active' : '') +
    '">' +
    t('Authorisation chain') +
    '</button>' +
    '<button data-tab="flight" class="' +
    (cur.tab === 'flight' ? 'active' : '') +
    '">' +
    t('Flight') +
    '</button>' +
    '<button data-tab="dossier" class="' +
    (cur.tab === 'dossier' ? 'active' : '') +
    '">' +
    t('File') +
    '</button>' +
    '<button data-tab="journal" class="' +
    (cur.tab === 'journal' ? 'active' : '') +
    '">' +
    t('History') +
    '</button>' +
    '</div>';

  if (cur.tab === 'chain') {
    const deadline = ev.deadlines && ev.deadlines.length ? ev.deadlines[0] : null;
    if (deadline) {
      const days = Math.round((new Date(deadline.due) - new Date()) / 86400000);
      h +=
        '<div class="deadline ' +
        (days < 0 ? 'bad' : days < 5 ? '' : 'ok') +
        '">' +
        '<b>' +
        esc(deadline.label) +
        '</b>' +
        '<span>' +
        t('File to submit by') +
        ' ' +
        esc(OperationsRules.dayOf(deadline.due)) +
        ' (J' +
        (days < 0 ? '+' + Math.abs(days) : '-' + days) +
        ') — ' +
        t('notice') +
        ' ' +
        deadline.noticeDays +
        ' ' +
        t('days') +
        '</span></div>';
    } else if (!auth.length) {
      h +=
        '<div class="deadline ok"><b>' +
        t('No authorisation required') +
        '</b><span>' +
        t('The flight falls under the Open category rules and enters no zone subject to permission.') +
        '</span></div>';
    }

    if (ev.coveredByStanding && ev.coveredByStanding.length) {
      h +=
        '<div class="notice blue" style="margin-top:12px"><b>' +
        t('Covered by a standing authorisation') +
        '</b>' +
        ev.coveredByStanding
          .map((a) => {
            return esc(a.zoneNames.join(', ')) + ' — ' + esc(a.coveredBy.name);
          })
          .join('<br>') +
        '</div>';
    }

    if (
      ev.obligations.filter((o) => {
        return o.status !== 'OK';
      }).length
    ) {
      h +=
        '<div class="notice" style="margin-top:12px"><b>' +
        t('Points to clear before the flight') +
        '</b>' +
        ev.obligations
          .filter((o) => {
            return o.status !== 'OK';
          })
          .map((o) => {
            return esc(o.label) + ' — ' + esc(o.detail);
          })
          .join('<br>') +
        '</div>';
    }

    h += '<div class="chain" style="margin-top:14px">';
    if (!auth.length) {
      h += '<p class="empty">' + t('No authorisation to obtain for this slot.') + '</p>';
    }
    auth.forEach((a) => {
      h +=
        '<div class="auth"><header>' +
        '<div class="who"><b>' +
        esc(a.authority.name) +
        '</b><small>' +
        esc(a.authority.service || a.kind === 'CATEGORY' ? a.authority.service || '' : '') +
        '</small></div>' +
        '<span class="chip ' +
        esc(a.status) +
        '">' +
        esc(a.status) +
        '</span></header>' +
        '<div class="body"><dl class="kv">' +
        '<dt>' +
        t('Subject') +
        '</dt><dd>' +
        esc(
          a.zoneNames ? a.zoneNames.join(', ') : t('Operational authorisation') + ' — ' + (a.path ? a.path.label : '')
        ) +
        '</dd>' +
        (a.zone ? '<dt>' + t('Restriction') + '</dt><dd>' + esc(a.zone.restriction || '') + '</dd>' : '') +
        (a.zone && a.zone.band ? '<dt>' + t('Vertical band') + '</dt><dd>' + esc(a.zone.band.label) + '</dd>' : '') +
        '<dt>' +
        t('Legal basis') +
        '</dt><dd>' +
        esc(a.legalBasis) +
        '</dd>' +
        '<dt>' +
        t('Advance notice') +
        '</dt><dd>' +
        (a.noticePeriodDays !== null ? a.noticePeriodDays + ' ' + t('days') : '—') +
        (a.deadline ? ' — ' + t('file before') + ' ' + esc(OperationsRules.dayOf(a.deadline)) : '') +
        '</dd>' +
        (a.reference ? '<dt>' + t('Reference') + '</dt><dd class="mono">' + esc(a.reference) + '</dd>' : '') +
        (a.authority.email
          ? '<dt>' +
            t('Contact') +
            '</dt><dd><a href="mailto:' +
            esc(a.authority.email) +
            '">' +
            esc(a.authority.email) +
            '</a>' +
            (a.authority.phone ? ' · ' + esc(a.authority.phone) : '') +
            (a.authority.url
              ? ' · <a href="' + esc(a.authority.url) + '" target="_blank" rel="noopener">site</a>'
              : '') +
            '</dd>'
          : '') +
        '</dl><div class="actions">' +
        (a.status === 'REQUIRED'
          ? '<button class="btn small primary" data-submit="' +
            esc(a.id) +
            '">' +
            t('File the application') +
            '</button>'
          : '') +
        (a.status === 'SUBMITTED'
          ? '<button class="btn small primary" data-grant="' +
            esc(a.id) +
            '">' +
            t('Grant') +
            '</button>' +
            '<button class="btn small" data-refuse="' +
            esc(a.id) +
            '">' +
            t('Refuse') +
            '</button>'
          : '') +
        (a.status === 'GRANTED'
          ? '<button class="btn small" data-revoke="' + esc(a.id) + '">' + t('Withdraw approval') + '</button>'
          : '') +
        (a.status === 'REFUSED'
          ? '<button class="btn small" data-submit="' + esc(a.id) + '">' + t('File again') + '</button>'
          : '') +
        '</div></div></div>';
    });
    h += '</div>';

    h +=
      '<div class="row" style="margin-top:16px">' +
      '<button class="btn accent" id="btnLogFlight">' +
      t('Log the flight') +
      '</button>' +
      '<button class="btn ghost" id="btnCancelSlot">' +
      t('Cancel the slot') +
      '</button>' +
      '<button class="btn ghost" id="btnDeleteSlot">' +
      t('Delete') +
      '</button></div>';
  }

  if (cur.tab === 'flight') {
    const m = slot.mission || {};
    const pilot = OperationsData.member(ops.state, slot.pilotId) || {};
    const drone = OperationsData.drone(ops.state, slot.droneId) || {};
    h +=
      '<div class="card"><div class="card-body"><dl class="kv" style="grid-template-columns:150px 1fr">' +
      '<dt>' +
      t('Flight site') +
      '</dt><dd>' +
      esc((OperationsData.hub(ops.state, slot.hubId) || {}).name || '—') +
      '</dd>' +
      '<dt>' +
      t('Aircraft') +
      '</dt><dd>' +
      esc(drone.label || '—') +
      ' (' +
      esc(drone.droneClass || '—') +
      ', ' +
      (drone.mtomKg || 0) +
      ' ' +
      t('kg)') +
      '</dd>' +
      '<dt>' +
      t('Remote pilot') +
      '</dt><dd>' +
      esc(pilot.name || '—') +
      ' · ' +
      esc(pilot.remotePilotCert || t('no certificate')) +
      '</dd>' +
      '<dt>' +
      t('Time window') +
      '</dt><dd>' +
      esc(dateLong(slot.start)) +
      ' ' +
      esc(hhmm(slot.start)) +
      '–' +
      esc(hhmm(slot.end)) +
      ' (' +
      t('local time)') +
      '</dd>' +
      '<dt>' +
      t('Flight type') +
      '</dt><dd>' +
      esc(m.flightType || '—') +
      '</dd>' +
      '<dt>' +
      t('Ceiling') +
      '</dt><dd>' +
      (m.maxAltitude || 120) +
      ' m AGL</dd>' +
      '<dt>' +
      t('Buffers') +
      '</dt><dd>' +
      t('contingency') +
      ' ' +
      (m.contingencyBuffer || 0) +
      ' ' +
      t('m · ground risk') +
      ' ' +
      (m.groundRiskBuffer || 0) +
      ' m</dd>' +
      '<dt>' +
      t('Area') +
      '</dt><dd>' +
      (ev.metrics ? ev.metrics.areaHa + ' ha' : '—') +
      ' · ' +
      (ev.metrics ? ev.metrics.durationS + ' s' : '—') +
      '</dd>' +
      '<dt>' +
      t('Note') +
      '</dt><dd>' +
      esc(slot.notes || '—') +
      '</dd>' +
      '</dl></div></div>';
  }

  if (cur.tab === 'dossier') {
    h +=
      '<div class="row" style="margin-bottom:12px">' +
      '<button class="btn small" id="btnSoraWizard">' +
      t('SORA 2.5 assistant') +
      '</button>' +
      '<button class="btn small" id="btnExportDossier">' +
      t('Export JSON') +
      '</button>' +
      '<button class="btn small" id="btnPrintDossier">' +
      t('Print') +
      '</button></div>' +
      '<p class="notice blue" style="margin-bottom:12px"><b>' +
      t('File structure') +
      '</b>' +
      t(
        'The sections follow the outline of the FOCA application for an operational authorisation (FOCA-UAS-APP-SORA2.5-PART1) and of the airspace authorisation request.'
      ) +
      ' ' +
      t('This document prepares the filing; it is not an authorisation.') +
      '</p>' +
      '<div class="pre" id="dossierPre">' +
      esc(JSON.stringify(ev.dossier, null, 2)) +
      '</div>';
  }

  if (cur.tab === 'journal') {
    const entries = slot.log || [];
    h +=
      '<table><thead><tr><th>' +
      t('When') +
      '</th><th>' +
      t('Who') +
      '</th><th>' +
      t('Action') +
      '</th><th>' +
      t('Note') +
      '</th></tr></thead><tbody>' +
      (entries.length
        ? entries
            .map((e) => {
              return (
                '<tr><td class="mono">' +
                esc(String(e.at).replace('T', ' ').slice(0, 16)) +
                '</td>' +
                '<td>' +
                esc(e.actor || '') +
                '</td><td>' +
                esc(e.action || '') +
                '</td><td>' +
                esc(e.note || '') +
                '</td></tr>'
              );
            })
            .join('')
        : '<tr><td colspan="4">' + t('No event.') + '</td></tr>') +
      '</tbody></table>';
  }

  body.innerHTML = h;

  $$('[data-tab]', body).forEach((b) => {
    b.onclick = function () {
      cur.tab = b.dataset.tab;
      renderDrawer();
    };
  });
  $$('[data-submit]', body).forEach((b) => {
    b.onclick = function () {
      OperationsData.setAuthorization(ops.state, slot.id, b.dataset.submit, {
        status: 'SUBMITTED',
        submittedAt: new Date().toISOString()
      });
      OperationsData.addLogEntry(ops.state, slot.id, {
        actor: t('Operator'),
        action: t('Submitted'),
        note: t('Application filed with the competent authority.')
      });
      persist();
      renderDrawer();
      toast(t('Application recorded'));
    };
  });
  $$('[data-grant]', body).forEach((b) => {
    b.onclick = function () {
      const ref = prompt(t('Approval reference') + ' :', '');
      if (ref === null) return;
      OperationsData.setAuthorization(ops.state, slot.id, b.dataset.grant, {
        status: 'GRANTED',
        reference: ref || t('Granted'),
        decidedAt: new Date().toISOString()
      });
      OperationsData.addLogEntry(ops.state, slot.id, {
        actor: t('Operator'),
        action: t('Granted'),
        note: t('Authorisation granted') + ' (' + (ref || '') + ').'
      });
      persist();
      renderDrawer();
      toast(t('Authorisation granted'));
    };
  });
  $$('[data-refuse]', body).forEach((b) => {
    b.onclick = function () {
      const note = prompt(t('Reason for refusal') + ' :', '');
      if (note === null) return;
      OperationsData.setAuthorization(ops.state, slot.id, b.dataset.refuse, { status: 'REFUSED', note });
      OperationsData.addLogEntry(ops.state, slot.id, { actor: t('Operator'), action: t('Refused'), note: note || '' });
      persist();
      renderDrawer();
      toast(t('Refusal recorded'));
    };
  });
  $$('[data-revoke]', body).forEach((b) => {
    b.onclick = function () {
      OperationsData.setAuthorization(ops.state, slot.id, b.dataset.revoke, { status: 'REQUIRED' });
      persist();
      renderDrawer();
      toast(t('Approval withdrawn'));
    };
  });

  const logBtn = $('#btnLogFlight', body);
  if (logBtn)
    logBtn.onclick = function () {
      openLogDialog(slot.id);
    };
  const cancelBtn = $('#btnCancelSlot', body);
  if (cancelBtn)
    cancelBtn.onclick = function () {
      slot.status = 'CANCELLED';
      OperationsData.addLogEntry(ops.state, slot.id, {
        actor: t('Operator'),
        action: t('Cancelled'),
        note: t('Slot cancelled.')
      });
      persist();
      renderDrawer();
      renderSlots();
      toast(t('Slot cancelled'));
    };
  const delBtn = $('#btnDeleteSlot', body);
  if (delBtn)
    delBtn.onclick = function () {
      if (!confirm(t('Delete this slot?'))) return;
      OperationsData.removeSlot(ops.state, slot.id);
      persist();
      closeDrawer();
      renderSlots();
      toast(t('Slot deleted'));
    };
  const soraBtn = $('#btnSoraWizard', body);
  if (soraBtn)
    soraBtn.onclick = function () {
      /* The wizard takes the whole stage: the drawer steps aside. */
      closeDrawer();
      SoraUI.open(slot);
    };
  const expBtn = $('#btnExportDossier', body);
  if (expBtn)
    expBtn.onclick = function () {
      exportDossier(ev.dossier, slot.reference);
    };
  const prnBtn = $('#btnPrintDossier', body);
  if (prnBtn)
    prnBtn.onclick = function () {
      printDossier(ev.dossier, slot);
    };
}

function exportDossier(dossier, reference) {
  const blob = new Blob([JSON.stringify(dossier, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'dossier_' + (reference || 'operations') + '.json';
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
  }, 1000);
}

function printDossier(dossier, slot) {
  const w = window.open('', '_blank');
  if (!w) {
    toast(t('Printing blocked by the browser'));
    return;
  }
  w.document.write(
    '<html><head><meta charset="utf-8"><title>' +
      t('File') +
      ' ' +
      esc(slot.reference) +
      '</title>' +
      '<style>body{font:13px/1.6 Inter,sans-serif;color:#24313f;margin:30px;max-width:900px}' +
      'h1{font-size:19px}h2{font-size:14px;margin-top:22px;border-bottom:1px solid #ccd;padding-bottom:4px}' +
      'table{border-collapse:collapse;width:100%}td{border:1px solid #dde;padding:5px 8px;font-size:12px;vertical-align:top}' +
      'td.k{background:#f4f8fb;width:200px;font-weight:600}.meta{color:#6b7b8c;font-size:12px}' +
      'pre{background:#f6f8fa;padding:10px;font-size:11px;overflow:auto}</style></head><body>' +
      '<h1>' +
      t('Operator file') +
      ' — ' +
      esc(slot.reference) +
      '</h1>' +
      '<p class="meta">' +
      esc(dossier.A_general_information.operator_name) +
      ' · ' +
      esc(dossier.A_general_information.operator_registration_number) +
      '</p>' +
      Object.keys(dossier)
        .filter((k) => {
          return k !== 'meta';
        })
        .map((k) => {
          const v = dossier[k];
          return (
            '<h2>' +
            esc(k) +
            '</h2>' +
            (typeof v === 'object'
              ? '<table>' +
                Object.keys(v)
                  .map((kk) => {
                    const vv = v[kk];
                    return (
                      '<tr><td class="k">' +
                      esc(kk) +
                      '</td><td>' +
                      esc(typeof vv === 'object' ? JSON.stringify(vv, null, 1) : vv) +
                      '</td></tr>'
                    );
                  })
                  .join('') +
                '</table>'
              : '<p>' + esc(v) + '</p>')
          );
        })
        .join('') +
      '<p class="meta">' +
      t(
        'Document prepared by Luavi Operations. It accompanies the application; it does not replace the authorisation issued by the competent authority.'
      ) +
      '</p>' +
      '</body></html>'
  );
  w.document.close();
  w.print();
}
