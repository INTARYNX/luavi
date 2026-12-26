/* Flight log: flown tracks compared with the authorised volume. */

import { t } from '../shared/i18n.js';
import * as OperationsData from './data.js';
import * as OperationsRules from './rules.js';
import { ops } from './state.js';
import { persist, renderSlots } from './ui.js';
import { $, $$, esc, scanCache, dateLong, toast, contextFor, labelCells } from './context.js';

/* ── Journal ───────────────────────────────────────────────────────── */

export function renderJournal() {
  const rows = ops.state.slots.filter((s) => {
    return s.flight || s.status === 'FLOWN';
  });
  const box = $('#logTable');
  if (!rows.length) {
    box.innerHTML = '<p class="empty">' + t('No flight logged.') + '</p>';
  } else {
    box.innerHTML =
      '<table><thead><tr><th>' +
      t('Flight') +
      '</th><th>' +
      t('Pilot') +
      '</th><th>' +
      t('Duration') +
      '</th><th>' +
      t('Distance') +
      '</th><th>' +
      t('Height reached') +
      '</th><th>' +
      t('Compliance') +
      '</th><th></th></tr></thead><tbody>' +
      rows
        .map((s) => {
          const f = s.flight || {};
          return (
            '<tr><td><b>' +
            esc(s.reference) +
            '</b><br><small>' +
            esc(dateLong(s.start)) +
            '</small></td>' +
            '<td>' +
            esc((OperationsData.member(ops.state, s.pilotId) || {}).name || '—') +
            '</td>' +
            '<td>' +
            Math.round((f.durationS || 0) / 60) +
            ' min</td>' +
            '<td>' +
            (f.distanceM || 0) +
            ' m</td>' +
            '<td>' +
            (f.maxAglM || '—') +
            ' m</td>' +
            '<td><span class="chip ' +
            esc(f.verdict || '—') +
            '">' +
            esc(f.verdict || '—') +
            '</span>' +
            ((f.deviations || []).length
              ? '<br><small>' +
                f.deviations
                  .map((d) => {
                    return esc(d.label);
                  })
                  .join(', ') +
                '</small>'
              : '') +
            '</td>' +
            '<td><button class="rowbtn" data-flight="' +
            esc(s.id) +
            '">' +
            t('Detail') +
            '</button></td></tr>'
          );
        })
        .join('') +
      '</tbody></table>';
    labelCells(box);
    $$('[data-flight]', box).forEach((b) => {
      b.onclick = function () {
        const s = OperationsData.slot(ops.state, b.dataset.flight);
        const f = s.flight || {};
        alert(
          t('Flight') +
            ' ' +
            s.reference +
            '\n' +
            (f.deviations || [])
              .map((d) => {
                return '• ' + d.label + ' — ' + d.detail;
              })
              .join('\n') || t('No deviation.')
        );
      };
    });
  }

  $('#logHelp').innerHTML =
    '<p style="margin:0 0 10px;color:var(--muted)">' +
    t('The imported track is compared with the authorised volume: footprint, ceiling and time window.') +
    ' ' +
    t('A deviation is a record to keep — it is requested after an incident and belongs to the operator’s file.') +
    '</p>' +
    '<p style="margin:0;color:var(--muted)">' +
    t('The Luavi simulator export') +
    ' (<code>preflight_report.json</code>) ' +
    t('contains the flown track under the key') +
    ' <code>track</code>. ' +
    t('The expected format is the same: an object') +
    ' <code>track.samples</code> ' +
    t('with parallel arrays') +
    ' <code>t</code>, <code>lon</code>, <code>lat</code>, <code>agl</code>.</p>';
}

export function openLogDialog(slotId) {
  buildLogDialog();
  $('#logSlotId').value = slotId || '';
  const opts = ops.state.slots
    .map((s) => {
      return '<option value="' + esc(s.id) + '">' + esc(s.reference) + ' — ' + esc(dateLong(s.start)) + '</option>';
    })
    .join('');
  $('#logSlotSelect').innerHTML = opts;
  if (slotId) $('#logSlotSelect').value = slotId;
  $('#logDialog').showModal();
}

function buildLogDialog() {
  if ($('#logDialog')) return;
  const d = document.createElement('dialog');
  d.id = 'logDialog';
  d.style.cssText =
    'border:0;border-radius:14px;padding:0;width:min(560px,calc(100vw - 28px));box-shadow:0 24px 70px rgba(29,51,78,.35)';
  d.innerHTML =
    '<form method="dialog" style="padding:22px">' +
    '<h2 style="margin:0 0 14px;font-size:18px">' +
    t('Log a flight') +
    '</h2>' +
    '<div class="field"><label for="logSlotSelect">' +
    t('Slot') +
    '</label><select id="logSlotSelect"></select></div>' +
    '<input type="hidden" id="logSlotId"/>' +
    '<div class="field" style="margin-top:12px"><label for="logTrackFile">' +
    t('Track (simulator JSON)') +
    '</label><input type="file" id="logTrackFile" accept="application/json,.json"/></div>' +
    '<p id="logError" style="color:var(--bad-ink);min-height:18px;margin:10px 0 0"></p>' +
    '<div class="row" style="justify-content:flex-end;gap:9px;margin-top:16px">' +
    '<button type="button" class="btn ghost" id="logClose">' +
    t('Cancel') +
    '</button>' +
    '<button type="submit" class="btn primary">' +
    t('Check and record') +
    '</button></div>' +
    '</form>';
  $('#operationsOverlays').appendChild(d);
  $('#logClose').onclick = function () {
    d.close();
  };
  $('form', d).addEventListener('submit', (e) => {
    e.preventDefault();
    const file = $('#logTrackFile').files[0];
    if (!file) {
      $('#logError').textContent = t('Choose a track file.');
      return;
    }
    const slotId = $('#logSlotSelect').value || $('#logSlotId').value;
    const reader = new FileReader();
    reader.onload = function () {
      try {
        const payload = JSON.parse(reader.result);
        const samples = payload.track ? payload.track.samples : payload.samples;
        if (!samples) throw new Error(t('The file contains no track (key “track.samples”).'));
        const slot = OperationsData.slot(ops.state, slotId);
        if (!slot) throw new Error(t('Slot not found.'));
        const ctx = contextFor(slot, slot.mission, (scanCache[slot.id] || {}).features || []);
        const check = OperationsRules.deviationCheck(slot.mission, ctx, samples);
        const flight = {
          flownAt: slot.start,
          durationS: check.stats.durationS,
          distanceM: check.stats.distanceM,
          maxAglM: check.stats.maxAgl,
          verdict: check.status,
          deviations: check.deviations
        };
        OperationsData.recordFlight(ops.state, slot.id, flight);
        persist();
        d.close();
        renderJournal();
        renderSlots();
        toast(
          check.status === 'CONFORM'
            ? t('Flight within the authorised volume')
            : t('Flight logged') + ' — ' + check.deviations.length + ' ' + t('deviation(s)')
        );
      } catch (err) {
        $('#logError').textContent = err.message;
      }
    };
    reader.readAsText(file);
  });
}
