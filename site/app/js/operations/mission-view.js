/* Current flight: the mission of the planner read against the operator obligations. */

import { t } from '../shared/i18n.js';
import { Luavi } from '../planner/planner.js';
import * as OperationsRules from './rules.js';
import * as Deliverables from '../planner/deliverables.js';
import { ops } from './state.js';
import { $, esc, cur, toast, operator, curDrone, contextFor } from './context.js';
import { openSlotDialog } from './slot-dialog.js';

/* ── Mission view ──────────────────────────────────────────────────── */

/* The mission belongs to the planner: Luavi draws the volume, scans the
   airspace and holds the parameters. The module reads that same mission,
   evaluates it against the obligations of the operator and books it.
   One volume, one map, one set of parameters. */
function plannerMission() {
  if (!Luavi.mission) return null;
  const m = Luavi.mission();
  if (!m || !m.coordinates) return null;
  let drone = curDrone();
  /* The planner's class drives the choice of aircraft until the user picks one. */
  if (!cur.droneChosen && drone && drone.droneClass !== m.droneClass) {
    const match = ops.state.fleet.filter((d) => {
      return d.droneClass === m.droneClass && d.status === 'available';
    })[0];
    if (match) {
      cur.droneId = match.id;
      drone = match;
    }
  }
  const copy = {};
  Object.keys(m).forEach((k) => {
    copy[k] = m[k];
  });
  copy.droneClass = (drone && drone.droneClass) || m.droneClass;
  return copy;
}

function plannerZones() {
  if (!Luavi.zones) return null;
  return Luavi.zones();
}

/* Evaluate the flight of the planner against the rules of the operator. */
export function refreshMission() {
  const m = plannerMission();
  cur.mission = m;
  renderMissionSummary();
  if (!m) {
    cur.evaluation = null;
    renderPlanResult();
    return;
  }
  const z = plannerZones();
  const ctx = contextFor(null, m, (z && z.features) || []);
  ctx.coverage = (z && z.coverage) || 'unknown';
  ctx.scanned = !!z;
  cur.evaluation = OperationsRules.evaluate(m, ctx);
  cur.evaluation.scanFailed = ((z && z.failed) || []).map((f) => {
    return f.layer.label;
  });
  renderPlanResult();
}

function renderMissionSummary() {
  const box = $('#missionSummary');
  if (!box) return;
  const m = cur.mission;
  if (!m) {
    box.innerHTML =
      '<p class="empty">' +
      t('No flight drawn. Draw a flight area in the Luavi planner') +
      ' : ' +
      t('the volume, its buffers and its ceiling exist in one place only.') +
      '</p>' +
      '<div class="row" style="margin-top:12px">' +
      '<button class="btn small" id="btnBackToPlan">← ' +
      t('Open the planner') +
      '</button></div>';
    const back0 = $('#btnBackToPlan');
    if (back0)
      back0.onclick = function () {
        Luavi.setMode('plan');
      };
    return;
  }
  const z = plannerZones();
  const drone = curDrone();
  box.innerHTML =
    '<dl class="kv">' +
    '<dt>' +
    t('Shape') +
    '</dt><dd>' +
    esc(m.shape === 'Line' ? t('Line') : m.shape === 'Circle' ? t('Circle') : t('Polygon')) +
    ' · ' +
    esc(m.flightType === 'Path' ? 'ligne' : t('area survey')) +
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
    '<dt><label for="missionDrone">' +
    t('Operator’s aircraft') +
    '</label></dt><dd>' +
    (ops.state.fleet.length
      ? '<select id="missionDrone">' +
        ops.state.fleet
          .map((d) => {
            return (
              '<option value="' +
              esc(d.id) +
              '"' +
              (drone && d.id === drone.id ? ' selected' : '') +
              '>' +
              esc(d.label) +
              ' (' +
              esc(d.droneClass) +
              ')</option>'
            );
          })
          .join('') +
        '</select>'
      : t('No aircraft registered')) +
    '</dd>' +
    '<dt>' +
    t('Zones examined') +
    '</dt><dd>' +
    (z ? (z.features || []).length : '—') +
    '</dd>' +
    '</dl>' +
    '<div class="row" style="margin-top:14px">' +
    '<button class="btn small" id="btnBackToPlan">← ' +
    t('Edit in the planner') +
    '</button>' +
    '<button class="btn accent small" id="btnBookFromMission">' +
    t('Book a slot') +
    '</button></div>';
  const pick = $('#missionDrone');
  if (pick)
    pick.onchange = function () {
      cur.droneId = pick.value;
      cur.droneChosen = true;
      const d = curDrone();
      if (d) Luavi.setDroneClass(d.droneClass);
      refreshMission();
    };
  const back = $('#btnBackToPlan');
  if (back)
    back.onclick = function () {
      Luavi.setMode('plan');
    };
  const book = $('#btnBookFromMission');
  if (book)
    book.onclick = function () {
      openSlotDialog(null, cur.droneId, cur.date, 9);
    };
}

function renderPlanResult() {
  const box = $('#planResult');
  if (!cur.evaluation) {
    box.innerHTML = '<p class="empty">' + t('Draw a flight area, then run the check.') + '</p>';
    return;
  }
  const ev = cur.evaluation;

  let h = '';
  const lvl = ev.readiness.level;
  const lbl = { READY: 'CONFORME', CONDITIONAL: t('CONDITIONAL'), BLOCKED: t('NOT COMPLIANT') }[lvl];
  h +=
    '<div class="deadline ' +
    (lvl === 'READY' ? 'ok' : lvl === 'BLOCKED' ? 'bad' : '') +
    '">' +
    '<b>' +
    lbl +
    '</b><span>' +
    esc(ev.readiness.reasons.length ? ev.readiness.reasons.join(' ') : t('No blocking point found.')) +
    '</span></div>';

  h +=
    '<dl class="kv" style="margin-top:14px"><dt>' +
    t('Category') +
    '</dt><dd>' +
    esc(ev.category === 'OPEN' ? t('Open category') : t('Specific category')) +
    (ev.subcategory ? ' — ' + esc(ev.subcategory) : '') +
    '</dd>' +
    '<dt>' +
    t('Route') +
    '</dt><dd>' +
    esc(ev.path.label) +
    '</dd>' +
    '<dt>' +
    t('Area') +
    '</dt><dd>' +
    ev.metrics.areaHa +
    ' ' +
    t('ha · ceiling') +
    ' ' +
    (ev.ceiling || 120) +
    ' m AGL</dd>' +
    '<dt>' +
    t('Zones examined') +
    '</dt><dd>' +
    ev.zonesFound +
    '</dd></dl>';
  h += '<p class="ref" style="font-size:11px;color:var(--muted);margin:6px 0 14px">' + esc(ev.path.ref) + '</p>';

  h +=
    '<h4 style="margin:16px 0 8px;font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:var(--muted)">' +
    t('Operator obligations') +
    '</h4>';
  h +=
    '<div class="checklist">' +
    ev.obligations
      .map((o) => {
        return (
          '<div class="check ' +
          o.status +
          '"><div class="mark">' +
          (o.status === 'OK' ? '✓' : o.status === 'WARN' ? '!' : '✗') +
          '</div>' +
          '<div><b>' +
          esc(o.label) +
          '</b><small>' +
          esc(o.detail) +
          '</small><span class="ref">' +
          esc(o.ref) +
          '</span></div></div>'
        );
      })
      .join('') +
    '</div>';

  if (ev.authorizations.length) {
    h +=
      '<h4 style="margin:18px 0 8px;font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:var(--muted)">' +
      t('Authorisations to obtain') +
      '</h4>';
    h +=
      '<div class="chain">' +
      ev.authorizations
        .map((a) => {
          return (
            '<div class="auth"><header><div class="who"><b>' +
            esc(a.authority.name) +
            '</b>' +
            '<small>' +
            esc(a.authority.service || '') +
            '</small></div>' +
            '<span class="chip ' +
            (a.kind === 'CATEGORY' ? 'info' : 'warn') +
            '">' +
            (a.kind === 'CATEGORY' ? 'OFAC' : t('AIRSPACE')) +
            '</span></header>' +
            '<div class="body"><dl class="kv">' +
            '<dt>' +
            t('Subject') +
            '</dt><dd>' +
            esc(a.zoneNames ? a.zoneNames.join(', ') : t('Operational authorisation (specific category)')) +
            '</dd>' +
            (a.zone ? '<dt>' + t('Restriction') + '</dt><dd>' + esc(a.zone.restriction || '') + '</dd>' : '') +
            (a.zone && a.zone.band
              ? '<dt>' + t('Vertical band') + '</dt><dd>' + esc(a.zone.band.label) + '</dd>'
              : '') +
            '<dt>' +
            t('Legal basis') +
            '</dt><dd>' +
            esc(a.legalBasis) +
            '</dd>' +
            '<dt>' +
            t('Notice period') +
            '</dt><dd>' +
            (a.noticePeriodDays !== null ? a.noticePeriodDays + ' ' + t('days') : '—') +
            '</dd>' +
            (a.authority.email
              ? '<dt>' +
                t('Contact') +
                '</dt><dd><a href="mailto:' +
                esc(a.authority.email) +
                '">' +
                esc(a.authority.email) +
                '</a>' +
                (a.authority.phone ? ' · ' + esc(a.authority.phone) : '') +
                '</dd>'
              : '') +
            '</dl></div></div>'
          );
        })
        .join('') +
      '</div>';
  }

  if (ev.coveredByStanding && ev.coveredByStanding.length) {
    h +=
      '<div class="notice blue" style="margin-top:14px"><b>' +
      t('Covered by a standing authorisation') +
      '</b>' +
      ev.coveredByStanding
        .map((a) => {
          return esc(a.zoneNames.join(', ')) + ' — ' + esc(a.coveredBy.name) + ' (' + esc(a.coveredBy.reference) + ')';
        })
        .join('<br>') +
      '</div>';
  }

  h +=
    '<div class="row" style="margin-top:18px"><button class="btn accent" id="btnBookFromPlan"' +
    (cur.mission ? '' : ' disabled') +
    '>' +
    t('Book a slot') +
    '</button>' +
    '<button class="btn ghost" id="btnPrintPlan">' +
    t('Print the analysis') +
    '</button>' +
    (ev.deadlines.some((d) => {
      return d.due;
    })
      ? '<button class="btn ghost" id="btnIcs">' + t('Deadlines (.ics)') + '</button>'
      : '') +
    '</div>';

  box.innerHTML = h;
  $('#btnBookFromPlan').onclick = openSlotDialog;
  $('#btnPrintPlan').onclick = printPlan;
  if ($('#btnIcs'))
    $('#btnIcs').onclick = function () {
      const events = ev.deadlines
        .filter((d) => {
          return d.due;
        })
        .map((d) => {
          return {
            uid: d.id + '-' + new Date(d.due).getTime(),
            title: t('File the application') + ' — ' + d.label,
            start: d.due,
            description:
              (ops.state.demo ? t('DEMONSTRATION — fictitious data.') + ' ' : '') + t('Deadline computed by Luavi.')
          };
        });
      Deliverables.download('luavi_echeances.ics', Deliverables.ics(events), 'text/calendar');
    };
}

function printPlan() {
  if (!cur.evaluation) return;
  const w = window.open('', '_blank');
  if (!w) {
    toast(t('Printing blocked by the browser'));
    return;
  }
  const ev = cur.evaluation;
  const rows = ev.authorizations
    .map((a) => {
      return (
        '<tr><td>' +
        esc(a.authority.name) +
        '</td><td>' +
        esc(a.zoneNames ? a.zoneNames.join(', ') : t('Specific category')) +
        '</td>' +
        '<td>' +
        (a.noticePeriodDays !== null ? a.noticePeriodDays + ' j' : '—') +
        '</td><td>' +
        esc(a.legalBasis) +
        '</td></tr>'
      );
    })
    .join('');
  w.document.write(
    '<html><head><meta charset="utf-8"><title>' +
      t('Regulatory analysis') +
      ' — ' +
      esc(operator().name) +
      '</title>' +
      '<style>body{font:13px/1.5 Inter,sans-serif;color:#24313f;margin:28px}h1{font-size:19px}h3{margin-top:22px;font-size:14px}' +
      'table{border-collapse:collapse;width:100%;margin-top:8px}th,td{border:1px solid #ccd;padding:6px 8px;text-align:left;font-size:12px}' +
      'th{background:#f2f6fa}.meta{color:#6b7b8c;font-size:12px}</style></head><body>' +
      '<h1>' +
      t('Regulatory analysis of a flight') +
      '</h1>' +
      (ops.state.demo
        ? '<p style="border:2px solid #c0392b;color:#c0392b;padding:8px;font-weight:700">' +
          t('DEMONSTRATION — FICTITIOUS OPERATOR AND DATA') +
          '</p>'
        : '') +
      '<p class="meta">' +
      t('Rules') +
      ' ' +
      Deliverables.RULES_VERSION +
      ' · ' +
      esc(ev.path.ref) +
      '</p>' +
      '<p class="meta">' +
      esc(operator().name) +
      ' · ' +
      esc(operator().operatorNumber || t('not registered')) +
      ' · ' +
      new Date().toISOString().slice(0, 16).replace('T', ' ') +
      ' UTC</p>' +
      '<h3>' +
      t('Result') +
      '</h3><p><b>' +
      esc(ev.path.label) +
      '</b> — ' +
      esc(ev.readiness.level) +
      '</p>' +
      '<p>' +
      esc(ev.readiness.reasons.join(' ')) +
      '</p>' +
      '<h3>' +
      t('Obligations') +
      '</h3><ul>' +
      ev.obligations
        .map((o) => {
          return '<li>' + esc(o.label) + ' — ' + esc(o.status) + '</li>';
        })
        .join('') +
      '</ul>' +
      '<h3>' +
      t('Authorisations') +
      '</h3><table><thead><tr><th>' +
      t('Authority') +
      '</th><th>' +
      t('Subject') +
      '</th><th>' +
      t('Notice') +
      '</th><th>' +
      t('Legal basis') +
      '</th></tr></thead><tbody>' +
      rows +
      '</tbody></table>' +
      '<p class="meta">' +
      t(
        'This document helps prepare the file. It is not an authorisation: the decision rests with the competent authority.'
      ) +
      '</p>' +
      '</body></html>'
  );
  w.document.close();
  w.print();
}
