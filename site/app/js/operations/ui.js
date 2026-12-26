/* OperationsUI — Operations, a mode of the Luavi application.

   Five views:
     Current flight  the flight drawn in the planner, read against the operator
                     obligations, ready to be booked
     Slots           the calendar of the operator; a slot carries its
                     authorisation chain
     SORA 2.5        the safety assessment of a specific-category operation
     Operator        registration, insurance, members, fleet, flight bases
     Flight log      the flown track compared with the authorised volume

   The module is not a page of its own: it shares the shell of the planner,
   its map, its airspace scan and its mission. The module keeps no state of
   its own beyond the current view: the operator record lives in OperationsData, the
   rules in OperationsRules, the airspace in zones.js, the mission in the planner. */

import { t, lang } from '../shared/i18n.js';
import { Luavi, IS_MOBILE } from '../planner/planner.js';
import * as OperationsData from './data.js';
import * as OperationsRules from './rules.js';
import * as DataPanel from '../planner/data-panel.js';
import * as Backup from '../shared/backup.js';
import * as SoraUI from '../sora/wizard.js';
import { ops } from './state.js';
import { $, $$, esc, cur, scanCache, dayKey, todayKey, toast, operator, contextFor } from './context.js';
import { refreshMission } from './mission-view.js';
import {
  slotsOfDay,
  renderTimeline,
  renderCalendar,
  renderSlotList,
  refreshSlot,
  deriveStatus,
  closeDrawer
} from './slots-view.js';
import { openSlotDialog } from './slot-dialog.js';
import { renderOperator } from './operator-view.js';
import { renderJournal } from './journal-view.js';
import { editMember, editDrone, editHub } from './editors.js';

/* ── Persistence & rendering ───────────────────────────────────────── */

export function persist() {
  OperationsData.save(ops.state);
  renderSide();
  renderTop();
}

function renderSide() {
  const c = operator();
  $('#sideOp').textContent = c.operatorNumber || t('not registered');
  const ins = c.insurance || {};
  const ok = Number(ins.sumCHF) >= 1000000 && (!ins.validUntil || new Date(ins.validUntil) > new Date());
  const el = $('#sideIns');
  el.className = 'ins' + (ok ? '' : ' bad');
  el.textContent = ok
    ? t('Insurance') + ' ' + Number(ins.sumCHF || 0).toLocaleString(lang + '-CH') + ' CHF · ' + (ins.validUntil || '')
    : t('Insurance to verify');
}

function renderTop() {
  const titles = {
    mission: [t('Current flight'), t('Operations')],
    slots: [t('Slots'), t('Operations')],
    sora: [t('SORA 2.5'), t('Operations')],
    operator: [t('Operator'), t('Operations')],
    journal: [t('Flight log'), t('Operations')]
  };
  const time = titles[cur.view] || titles.mission;
  $('#topTitle').textContent = time[0];
  $('#topKicker').textContent = time[1];

  let pending = 0,
    blocked = 0,
    ready = 0;
  ops.state.slots.forEach((s) => {
    const st = deriveStatus(s);
    if (st === 'PENDING') pending++;
    if (st === 'REFUSED') blocked++;
    if (st === 'AUTHORISED') ready++;
  });
  $('#topStats').innerHTML =
    '<div class="topstat"><b>' +
    ops.state.slots.length +
    '</b> ' +
    t('slots') +
    '</div>' +
    '<div class="topstat"><b>' +
    ready +
    '</b> ' +
    t('authorised') +
    '</div>' +
    '<div class="topstat"><b>' +
    pending +
    '</b> ' +
    t('pending') +
    '</div>' +
    (blocked ? '<div class="topstat"><b>' + blocked + '</b> ' + t('blocked') + '</div>' : '');
}

export function renderSlots(calendar = true) {
  if (calendar) renderCalendar();
  renderTimeline();
  renderSlotList();
  renderTop();
  /* Keep the regulatory picture current: each slot of the day is
     re-evaluated against the FOCA layer. */
  slotsOfDay(cur.date).forEach((s) => {
    refreshSlot(s.id).then(() => {
      if (cur.view === 'slots') {
        renderSlotList();
        renderTop();
      }
    });
  });
}

function switchView(name) {
  cur.view = name;
  if (Luavi.setOperationsView) Luavi.setOperationsView(name);
  $$('#nav button, #opsTabs button').forEach((b) => {
    b.classList.toggle('active', b.dataset.view === name);
    if (b.dataset.view === name) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  $$('.view').forEach((v) => {
    v.classList.toggle('on', v.id === 'view-' + name);
  });
  $('#views').scrollTop = 0;
  if (name === 'slots') renderSlots();
  if (name === 'operator') renderOperator();
  if (name === 'journal') renderJournal();
  if (name === 'sora') SoraUI.render();
  if (name === 'mission') refreshMission();
  renderTop();
}

/* ── Wiring ────────────────────────────────────────────────────────── */

function bindNav() {
  $$('#nav button, #opsTabs button').forEach((b) => {
    b.onclick = function () {
      switchView(b.dataset.view);
      /* On a phone the menu covers the view it opens. */
      if (IS_MOBILE) $('#sidebar').classList.add('collapsed');
    };
  });
  $('#drawerClose').onclick = closeDrawer;
}

function bindMission() {
  const ev = $('#btnEvaluate');
  if (ev) ev.onclick = refreshMission;
  const back = $('#btnBackToPlanTop');
  if (back)
    back.onclick = function () {
      Luavi.setMode('plan');
    };
}

function bindSlots() {
  $('#slotDate').value = cur.date;
  $('#slotDate').onchange = function () {
    cur.date = this.value;
    renderSlots();
  };
  $('#btnPrevDay').onclick = function () {
    shiftDay(-1);
  };
  $('#btnNextDay').onclick = function () {
    shiftDay(1);
  };
  $('#btnNewSlot').onclick = function () {
    openSlotDialog(null);
  };
  $('#btnPrevMonth').onclick = function () {
    shiftMonth(-1);
  };
  $('#btnNextMonth').onclick = function () {
    shiftMonth(1);
  };
  $('#btnToday').onclick = function () {
    const now = new Date();
    cur.calendarCursor = new Date(now.getFullYear(), now.getMonth(), 1);
    cur.date = todayKey();
    $('#slotDate').value = cur.date;
    renderSlots();
  };
  $('#showMaintenance').onchange = renderCalendar;
}

function shiftDay(delta) {
  const d = new Date(cur.date + 'T12:00:00');
  d.setDate(d.getDate() + delta);
  cur.date = dayKey(d);
  $('#slotDate').value = cur.date;
  renderSlots();
}

function shiftMonth(delta) {
  const c = cur.calendarCursor;
  cur.calendarCursor = new Date(c.getFullYear(), c.getMonth() + delta, 1);
  renderCalendar();
}

function bindOperator() {
  $('#btnAddMember').onclick = function () {
    editMember(null);
  };
  $('#btnAddDrone').onclick = function () {
    editDrone(null);
  };
  $('#btnAddHub').onclick = function () {
    editHub(null);
  };
}

function bindJournal() {
  $('#btnImportLog').onclick = function () {
    $('#logFile').click();
  };
  $('#logFile').onchange = function () {
    const file = this.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function () {
      try {
        const payload = JSON.parse(reader.result);
        const samples = payload.track ? payload.track.samples : payload.samples;
        if (!samples) throw new Error(t('The file contains no track.'));
        const ref = payload.reference || (payload.meta && payload.meta.reference);
        let slot = ref
          ? ops.state.slots.filter((s) => {
              return s.reference === ref;
            })[0]
          : null;
        if (!slot) {
          slot = ops.state.slots.filter((s) => {
            return s.status === 'DRAFT' || s.status === 'AUTHORISED' || s.status === 'PENDING';
          })[0];
        }
        if (!slot) {
          toast(t('No matching slot'));
          return;
        }
        const ctx = contextFor(slot, slot.mission, (scanCache[slot.id] || {}).features || []);
        const check = OperationsRules.deviationCheck(slot.mission, ctx, samples);
        OperationsData.recordFlight(ops.state, slot.id, {
          flownAt: slot.start,
          durationS: check.stats.durationS,
          distanceM: check.stats.distanceM,
          maxAglM: check.stats.maxAgl,
          verdict: check.status,
          deviations: check.deviations
        });
        persist();
        renderJournal();
        renderSlots();
        toast(check.status === 'CONFORM' ? t('Flight compliant') : t('Deviation found on') + ' ' + slot.reference);
      } catch (err) {
        toast(t('Unreadable file') + ' : ' + err.message);
      }
    };
    reader.readAsText(file);
    this.value = '';
  };
}

/* ── Boot ──────────────────────────────────────────────────────────── */

function handleHandoff() {
  let raw;
  try {
    raw = localStorage.getItem('luavi.operations.handoff');
  } catch (e) {
    return;
  }
  if (!raw) return;
  try {
    const payload = JSON.parse(raw);
    localStorage.removeItem('luavi.operations.handoff');
    if (payload && payload.mission) {
      cur.mission = payload.mission;
      cur.droneId = payload.droneId || cur.droneId;
      cur.pilotId = payload.pilotId || cur.pilotId;
      switchView('slots');
      openSlotDialog(null, payload.droneId, payload.date || cur.date, payload.hour);
      toast(t('Volume handed over by the planner'));
    }
  } catch (e) {
    /* ignore */
  }
}

let booted = false;

function renderDataBanner() {
  const box = document.createElement('div');
  box.className = 'demo-banner';
  const lost = OperationsData.recoveredKey();
  box.innerHTML =
    '<span>' +
    (lost
      ? '<b>' +
        t('Unreadable data.') +
        '</b> ' +
        t('It has been set aside') +
        ' (' +
        esc(lost) +
        '), ' +
        t('nothing was overwritten.')
      : ops.state.demo
        ? '<b>' + t('Fictitious demonstration data.') + '</b> ' + t('No operator, pilot or number is real.')
        : '<b>' + t('Your data') + '</b>, ' + t('stored in this browser.')) +
    '</span>' +
    '<div class="demo-actions"><button class="btn small" data-d="empty">' +
    t('Empty operator') +
    '</button>' +
    '<button class="btn small" data-d="demo">' +
    t('Reload the demo') +
    '</button>' +
    '<button class="btn small" data-d="backup">' +
    t('Backup') +
    '</button></div>';
  /* Inside the scrolled area: it does not take height from the content. */
  $('#views').prepend(box);
  box.onclick = function (e) {
    const act = e.target.getAttribute && e.target.getAttribute('data-d');
    if (!act) return;
    if (act === 'backup') {
      DataPanel.open();
      return;
    }
    if (!confirm(t('Replace the operator’s data? An automatic copy is kept.'))) return;
    Backup.snapshot().then(() => {
      OperationsData.save(act === 'empty' ? OperationsData.empty() : OperationsData.seed());
      window.location.hash = '#operations';
      window.location.reload();
    });
  };
}

/* The module boots when the user opens it: no scan of the airspace runs
   before the module is actually used. */
function init() {
  if (booted) return;
  booted = true;
  ops.state = OperationsData.load();
  cur.date = todayKey();
  const now = new Date();
  cur.calendarCursor = new Date(now.getFullYear(), now.getMonth(), 1);
  cur.droneId = ops.state.fleet[0] && ops.state.fleet[0].id;
  cur.pilotId = ops.state.members[0] && ops.state.members[0].id;

  renderDataBanner();
  bindNav();
  bindMission();
  bindSlots();
  bindOperator();
  bindJournal();
  renderSide();
  renderTop();
  renderOperator();
  renderJournal();
  renderSlots();

  $$('[data-member]').forEach((b) => {
    b.onclick = function () {
      editMember(b.dataset.member);
    };
  });
  $$('[data-drone]').forEach((b) => {
    b.onclick = function () {
      editDrone(b.dataset.drone);
    };
  });
  $$('[data-hub]').forEach((b) => {
    b.onclick = function () {
      editHub(b.dataset.hub);
    };
  });

  handleHandoff();
}

/* Opening the module from the planner: it boots, then shows the
   requested view with the mission of the planner in hand. */
function open(view) {
  init();
  switchView(view || 'mission');
  refreshMission();
}

export function currentState() {
  return ops.state;
}

export { init, open, switchView, toast };
