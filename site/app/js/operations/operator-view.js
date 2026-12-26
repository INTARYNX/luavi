/* Operator: registration, insurance, members, fleet and flight bases. */

import { t, lang } from '../shared/i18n.js';
import { ops } from './state.js';
import { $, esc, operator, labelCells } from './context.js';

/* ── Operator view ─────────────────────────────────────────────────────── */

export function renderOperator() {
  const c = operator();
  const ins = c.insurance || {};
  const insOk = Number(ins.sumCHF) >= 1000000 && (!ins.validUntil || new Date(ins.validUntil) > new Date());
  $('#operationsOperator').innerHTML =
    '<dl class="kv wide">' +
    '<dt>' +
    t('Operator') +
    '</dt><dd>' +
    esc(c.name) +
    ' (' +
    esc(c.legalForm || '') +
    ')</dd>' +
    '<dt>' +
    t('UAS operator number') +
    '</dt><dd class="mono">' +
    esc(c.operatorNumber || t('not registered')) +
    '</dd>' +
    '<dt>IDE</dt><dd class="mono">' +
    esc(c.uid || '—') +
    '</dd>' +
    '<dt>' +
    t('Address') +
    '</dt><dd>' +
    esc(c.address || '—') +
    '</dd>' +
    '<dt>' +
    t('Insurance') +
    '</dt><dd>' +
    esc(ins.insurer || '—') +
    ' · ' +
    (ins.policy ? esc(ins.policy) : '—') +
    ' · ' +
    (ins.sumCHF ? Number(ins.sumCHF).toLocaleString(lang + '-CH') + ' CHF' : '—') +
    ' · ' +
    t('until') +
    ' ' +
    esc(ins.validUntil || '—') +
    ' <span class="chip ' +
    (insOk ? 'ok' : 'bad') +
    '">' +
    (insOk ? t('VALID') : t('TO VERIFY')) +
    '</span></dd>' +
    '<dt>' +
    t('Consent of the landowner') +
    '</dt><dd>' +
    (c.landConsent ? t('Recorded') : t('Not recorded')) +
    ' <span class="chip ' +
    (c.landConsent ? 'ok' : 'warn') +
    '">' +
    (c.landConsent ? 'OK' : t('TO COMPLETE')) +
    '</span></dd>' +
    '<dt>' +
    t('Registration') +
    '</dt><dd><a href="https://www.dlis.bazl.admin.ch" target="_blank" rel="noopener">' +
    t('dLIS (FOCA)') +
    '</a></dd>' +
    '</dl>';

  $('#memberTable').innerHTML =
    '<table><thead><tr><th>' +
    t('Member') +
    '</th><th>' +
    t('Roles') +
    '</th><th>' +
    t('Certificate') +
    '</th><th>' +
    t('Status') +
    '</th><th></th></tr></thead><tbody>' +
    ops.state.members
      .map((m) => {
        const ok = !!m.remotePilotCert;
        return (
          '<tr><td><b>' +
          esc(m.name) +
          '</b><br><small>' +
          esc(m.email || '') +
          '</small></td>' +
          '<td>' +
          (m.roles || [])
            .map((r) => {
              return '<span class="chip mute">' + esc(t(r)) + '</span>';
            })
            .join(' ') +
          '</td>' +
          '<td class="mono">' +
          esc(m.remotePilotCert || '—') +
          (ok ? '' : ' <span class="chip bad">ABSENTE</span>') +
          '</td>' +
          '<td><span class="chip ' +
          (m.active ? 'ok' : 'mute') +
          '">' +
          (m.active ? t('Active') : t('Inactive')) +
          '</span></td>' +
          '<td><button class="rowbtn" data-member="' +
          esc(m.id) +
          '">' +
          t('Edit') +
          '</button></td></tr>'
        );
      })
      .join('') +
    '</tbody></table>';

  $('#fleetTable').innerHTML =
    '<table><thead><tr><th>' +
    t('Aircraft') +
    '</th><th>' +
    t('Class') +
    '</th><th>MTOM</th><th>' +
    t('Remote ID') +
    '</th><th></th></tr></thead><tbody>' +
    ops.state.fleet
      .map((f) => {
        return (
          '<tr><td><b>' +
          esc(f.label) +
          '</b><br><small>' +
          esc(f.note || '') +
          '</small></td>' +
          '<td>' +
          esc(f.droneClass) +
          '</td><td>' +
          f.mtomKg +
          ' kg</td>' +
          '<td>' +
          (f.remoteId ? '<span class="chip ok">OUI</span>' : '<span class="chip bad">NON</span>') +
          '</td>' +
          '<td><button class="rowbtn" data-drone="' +
          esc(f.id) +
          '">' +
          t('Edit') +
          '</button></td></tr>'
        );
      })
      .join('') +
    '</tbody></table>';

  $('#hubTable').innerHTML =
    '<table><thead><tr><th>' +
    t('Flight site') +
    '</th><th>' +
    t('Coordinates') +
    '</th><th>' +
    t('Note') +
    '</th><th></th></tr></thead><tbody>' +
    ops.state.hubs
      .map((h) => {
        return (
          '<tr><td><b>' +
          esc(h.name) +
          '</b><br><small>' +
          esc(h.address || '') +
          '</small></td>' +
          '<td class="mono">' +
          (h.lat != null ? Number(h.lat).toFixed(4) + ', ' + Number(h.lon).toFixed(4) : '—') +
          '</td>' +
          '<td><small>' +
          esc(h.note || '') +
          '</small></td>' +
          '<td><button class="rowbtn" data-hub="' +
          esc(h.id) +
          '">' +
          t('Edit') +
          '</button></td></tr>'
        );
      })
      .join('') +
    '</tbody></table>';

  labelCells($('#view-operator'));

  $('#standingList').innerHTML = (ops.state.standing || []).length
    ? (ops.state.standing || [])
        .map((s) => {
          const valid = !s.validUntil || new Date(s.validUntil) > new Date();
          return (
            '<div class="check ' +
            (valid ? 'OK' : 'BLOCK') +
            '" style="margin-bottom:10px"><div class="mark">' +
            (valid ? '✓' : '✗') +
            '</div>' +
            '<div><b>' +
            esc(s.name) +
            '</b>' +
            '<small>' +
            esc(s.authority || '') +
            (s.reference ? ' · ' + esc(s.reference) : '') +
            ' · plafond ' +
            (s.ceiling || 120) +
            ' m</small>' +
            '<small>' +
            t('Valid until') +
            ' ' +
            esc(String(s.validUntil || '').slice(0, 10)) +
            ' · ' +
            (s.coveredZones || []).length +
            ' ' +
            t('zone(s) covered') +
            '</small>' +
            (s.conditions && s.conditions.length ? '<small>' + s.conditions.map(esc).join('<br>') + '</small>' : '') +
            '</div></div>'
          );
        })
        .join('')
    : '<p class="empty">' +
      t('No standing authorisation. Each slot covering a zone subject to permission needs its own application.') +
      '</p>';
}
