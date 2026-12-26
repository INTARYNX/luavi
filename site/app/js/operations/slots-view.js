/* Slots: day timeline, month calendar, list and authorisation status. */

import { t, lang } from '../shared/i18n.js';
import * as OperationsData from './data.js';
import * as OperationsRules from './rules.js';
import { ops } from './state.js';
import { persist, renderSlots } from './ui.js';
import { IS_MOBILE } from '../planner/planner.js';
import {
  $,
  $$,
  esc,
  cur,
  scanCache,
  pad,
  dayKey,
  todayKey,
  hhmm,
  dateLong,
  toast,
  contextFor,
  scanAirspace,
  labelCells
} from './context.js';
import { renderDrawer } from './slot-drawer.js';
import { openSlotDialog } from './slot-dialog.js';

/* ── Slots ─────────────────────────────────────────────────────────── */

export function slotsOfDay(day) {
  return ops.state.slots
    .filter((s) => {
      return dayKey(new Date(s.start)) === day;
    })
    .sort((a, b) => {
      return new Date(a.start) - new Date(b.start);
    });
}

/* The timeline shows the day from 06:00 to 22:00. */
const TL_FROM = 6 * 60;
const TL_SPAN = 16 * 60;

export function renderTimeline() {
  const root = $('#slotTimeline');
  const day = cur.date;
  const hours = [];
  for (let hour = 6; hour < 22; hour++) hours.push(hour);

  let h =
    '<div class="tl-head"><div class="label">' +
    t('Aircraft') +
    '</div><div class="tl-hours">' +
    hours
      .map((x) => {
        return '<span>' + pad(x) + ':00</span>';
      })
      .join('') +
    '</div></div>';

  ops.state.fleet.forEach((d) => {
    h +=
      '<div class="tl-row"><div class="tl-drone"><b>' +
      esc(d.label) +
      '</b>' +
      '<small>' +
      esc(d.droneClass) +
      ' · ' +
      d.mtomKg +
      ' kg</small></div>' +
      '<div class="tl-track" data-drone="' +
      esc(d.id) +
      '"></div></div>';
  });
  root.innerHTML = h;

  $$('.tl-track', root).forEach((track) => {
    const droneId = track.dataset.drone;
    slotsOfDay(day)
      .filter((s) => {
        return s.droneId === droneId && s.status !== 'CANCELLED';
      })
      .forEach((s) => {
        track.appendChild(makeSlotBlock(s, track));
      });
    track.onclick = function (e) {
      if (e.target !== track) return;
      const rect = track.getBoundingClientRect();
      const frac = (e.clientX - rect.left) / rect.width;
      const mins = TL_FROM + Math.round((frac * TL_SPAN) / 15) * 15;
      openSlotDialog(null, droneId, day, mins / 60);
    };
  });
}

/* A block on the timeline. It can be dragged to another time and resized
   by its handles, in steps of 15 minutes, with a conflict check. */
function makeSlotBlock(slot, track) {
  const start = new Date(slot.start),
    end = new Date(slot.end);
  const from = (start.getHours() * 60 + start.getMinutes() - TL_FROM) / TL_SPAN;
  const to = (end.getHours() * 60 + end.getMinutes() - TL_FROM) / TL_SPAN;
  const status = deriveStatus(slot);
  const b = document.createElement('button');
  b.className = 'slotblock ' + (slot.type === 'maintenance' ? 'MAINTENANCE' : status);
  b.style.left = from * 100 + '%';
  b.style.width = Math.max(0.02, to - from) * 100 + '%';
  b.innerHTML =
    esc(hhmm(slot.start)) +
    '–' +
    esc(hhmm(slot.end)) +
    '<small>' +
    esc(
      slot.type === 'maintenance' ? t('Grounding') : (OperationsData.member(ops.state, slot.pilotId) || {}).name || ''
    ) +
    '</small>' +
    '<i class="handle left"></i><i class="handle right"></i>';
  b.title = slot.reference + ' · ' + status;

  let drag = null;
  b.addEventListener('click', (e) => {
    e.stopPropagation();
    if (drag && drag.moved) {
      drag.moved = false;
      return;
    }
    openSlot(slot.id);
  });
  /* The drag is followed on the window: the pointer may leave the block
     while it is being moved. Mouse events are used rather than pointer
     events because the browser cancels the pointer stream when a drag
     starts on a control. */
  function onWindowMove(e) {
    if (!drag) return;
    const delta = Math.round((((e.clientX - drag.x) / track.clientWidth) * TL_SPAN) / 15) * 15;
    if (!delta && drag.mode === 'move') return;
    drag.moved = true;
    let s = drag.origStart,
      en = drag.origEnd;
    if (drag.mode === 'move') {
      s = Math.max(TL_FROM, Math.min(TL_FROM + TL_SPAN - (drag.origEnd - drag.origStart), s + delta));
      en = s + (drag.origEnd - drag.origStart);
    } else if (drag.mode === 'left') {
      s = Math.max(TL_FROM, Math.min(en - 15, s + delta));
    } else {
      en = Math.min(TL_FROM + TL_SPAN, Math.max(s + 15, en + delta));
    }
    drag.pending = { s, e: en };
    b.style.left = ((s - TL_FROM) / TL_SPAN) * 100 + '%';
    b.style.width = ((en - s) / TL_SPAN) * 100 + '%';
    b.innerHTML =
      esc(pad(Math.floor(s / 60)) + ':' + pad(s % 60)) +
      '–' +
      esc(pad(Math.floor(en / 60)) + ':' + pad(en % 60)) +
      '<small>' +
      esc(
        slot.type === 'maintenance' ? t('Grounding') : (OperationsData.member(ops.state, slot.pilotId) || {}).name || ''
      ) +
      '</small>' +
      '<i class="handle left"></i><i class="handle right"></i>';
  }

  function onWindowUp() {
    window.removeEventListener('mousemove', onWindowMove);
    window.removeEventListener('mouseup', onWindowUp);
    if (!drag) return;
    const pending = drag.pending;
    drag = null;
    if (!pending) return;
    const day0 = new Date(cur.date + 'T00:00');
    const s = new Date(day0.getTime());
    s.setMinutes(pending.s);
    const en = new Date(day0.getTime());
    en.setMinutes(pending.e);
    const candidate = { droneId: slot.droneId, start: s.toISOString(), end: en.toISOString() };
    const clash = OperationsData.conflict(ops.state, candidate, slot.id);
    if (clash) {
      toast(t('Slot unavailable') + ' — ' + clash.reference + ' ' + t('already holds this aircraft.'));
      renderTimeline();
      return;
    }
    slot.start = candidate.start;
    slot.end = candidate.end;
    OperationsData.addLogEntry(ops.state, slot.id, {
      actor: t('Operator'),
      action: t('Slot adjusted'),
      note: t('New time window') + ' ' + hhmm(slot.start) + '–' + hhmm(slot.end) + '.'
    });
    persist();
    renderTimeline();
    renderCalendar();
    renderSlotList();
    toast(t('Slot adjusted'));
  }

  b.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const handle = e.target.classList.contains('left')
      ? 'left'
      : e.target.classList.contains('right')
        ? 'right'
        : 'move';
    drag = {
      mode: handle,
      x: e.clientX,
      moved: false,
      origStart: start.getHours() * 60 + start.getMinutes(),
      origEnd: end.getHours() * 60 + end.getMinutes()
    };
    window.addEventListener('mousemove', onWindowMove);
    window.addEventListener('mouseup', onWindowUp);
  });
  return b;
}

/* Month calendar of the operator's activity — flights and immobilisations.
   The month tells the operator how its fleet and its authorisations
   are spread over time. */
export function renderCalendar() {
  const grid = $('#calendarGrid');
  if (!grid) return;
  const cursor = cur.calendarCursor;
  $('#monthLabel').textContent = new Intl.DateTimeFormat(lang + '-CH', { month: 'long', year: 'numeric' }).format(
    cursor
  );

  const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
  const offset = (first.getDay() + 6) % 7;
  const start = new Date(first);
  start.setDate(first.getDate() - offset);

  const showMaint = $('#showMaintenance') ? $('#showMaintenance').checked : true;
  grid.innerHTML = '';
  for (let i = 0; i < 42; i++) {
    const date = new Date(start);
    date.setDate(start.getDate() + i);
    const key = dayKey(date);
    const cell = document.createElement('div');
    cell.className = 'calendar-day';
    if (date.getMonth() !== cursor.getMonth()) cell.classList.add('outside');
    if (key === todayKey()) cell.classList.add('today');
    if (key === cur.date) cell.classList.add('picked');
    cell.innerHTML = '<span class="day-number">' + date.getDate() + '</span>';

    ops.state.slots
      .filter((s) => {
        return dayKey(new Date(s.start)) === key;
      })
      .sort((a, b) => {
        return new Date(a.start) - new Date(b.start);
      })
      .forEach((s) => {
        if (s.type === 'maintenance' && !showMaint) return;
        if (s.status === 'CANCELLED') return;
        const btn = document.createElement('button');
        const st = deriveStatus(s);
        btn.className = 'cal-event ' + (s.type === 'maintenance' ? 'maintenance' : st.toLowerCase());
        btn.textContent =
          hhmm(s.start) +
          ' ' +
          (s.type === 'maintenance'
            ? t('Grounding')
            : (OperationsData.drone(ops.state, s.droneId) || {}).label || t('Flight'));
        btn.title = s.reference + ' · ' + st;
        btn.onclick = function (e) {
          e.stopPropagation();
          openSlot(s.id);
        };
        cell.appendChild(btn);
      });

    /* One click shows the day. The calendar is kept as it is, so that the
       second click of a double click still finds its cell. */
    cell.onclick = function () {
      cur.date = key;
      $('#slotDate').value = key;
      $$('.picked', grid).forEach((c) => c.classList.remove('picked'));
      cell.classList.add('picked');
      renderSlots(false);
      if (IS_MOBILE) {
        const views = $('#views');
        views.scrollTop += $('#dayCard').getBoundingClientRect().top - views.getBoundingClientRect().top - 12;
      }
    };
    cell.ondblclick = function () {
      cur.date = key;
      $('#slotDate').value = key;
      openSlotDialog(null, null, key, 9);
    };
    grid.appendChild(cell);
  }
}

export function renderSlotList() {
  const list = slotsOfDay(cur.date);
  const box = $('#slotList');
  if (!list.length) {
    box.innerHTML = '<p class="empty">' + t('No slot on this day.') + '</p>';
    return;
  }
  box.innerHTML =
    '<table><thead><tr><th>' +
    t('Slot') +
    '</th><th>' +
    t('Site') +
    '</th><th>' +
    t('Aircraft') +
    '</th><th>' +
    t('Pilot') +
    '</th><th>' +
    t('Status') +
    '</th><th>' +
    t('Authorisations') +
    '</th><th></th></tr></thead><tbody>' +
    list
      .map((s) => {
        const auth = slotAuthorizations(s);
        const granted = auth.filter((a) => {
          return a.status === 'GRANTED';
        }).length;
        return (
          '<tr><td><b>' +
          esc(hhmm(s.start)) +
          '–' +
          esc(hhmm(s.end)) +
          '</b><br><small class="mono">' +
          esc(s.reference) +
          '</small></td>' +
          '<td>' +
          esc((OperationsData.hub(ops.state, s.hubId) || {}).name || '—') +
          '</td>' +
          '<td>' +
          esc((OperationsData.drone(ops.state, s.droneId) || {}).label || '—') +
          '</td>' +
          '<td>' +
          esc((OperationsData.member(ops.state, s.pilotId) || {}).name || '—') +
          '</td>' +
          '<td><span class="chip ' +
          esc(deriveStatus(s)) +
          '">' +
          esc(deriveStatus(s)) +
          '</span></td>' +
          '<td>' +
          (auth.length ? granted + '/' + auth.length + ' obtenues' : t('none required')) +
          '</td>' +
          '<td><button class="rowbtn" data-open="' +
          esc(s.id) +
          '">' +
          t('Open') +
          '</button></td></tr>'
        );
      })
      .join('') +
    '</tbody></table>';
  labelCells(box);
  $$('[data-open]', box).forEach((b) => {
    b.onclick = function () {
      openSlot(b.dataset.open);
    };
  });
}

/* Scan the airspace of a slot and rebuild its regulatory evaluation.
   The scan is cached: the FOCA layer does not change between two reads
   of the same volume. */
export function refreshSlot(slotId) {
  const slot = OperationsData.slot(ops.state, slotId);
  if (!slot || !slot.mission || !slot.mission.coordinates) {
    slot._evaluation = null;
    return Promise.resolve(null);
  }
  return scanAirspace(slot.mission.coordinates, slot.mission.shape, slot.mission.contingencyBuffer)
    .then((res) => {
      scanCache[slotId] = res;
      const ctx = contextFor(slot, slot.mission, res.features);
      ctx.coverage = res.coverage;
      const ev = OperationsRules.evaluate(slot.mission, ctx);
      ev.coverage = res.coverage;
      ev.scanFailed = res.failed.map((f) => {
        return f.layer.label;
      });
      slot._evaluation = ev;
      return ev;
    })
    .catch(() => {
      slot._evaluation = null;
      return null;
    });
}

/* The authorisation chain of a slot: the rules decide which permissions
   are needed, the workflow recorded on the slot says where each one
   stands. */
export function slotAuthorizations(slot) {
  /* An immobilisation of the aircraft needs no airspace authorisation. */
  if (slot.type === 'maintenance') return [];
  const ev = slot._evaluation;
  if (!ev) return [];
  ev.authorizations.forEach((a) => {
    const w = (slot.authorizations || {})[a.id] || {};
    a.status = w.status || 'REQUIRED';
    a.reference = w.reference || '';
    a.submittedAt = w.submittedAt || '';
    a.note = w.note || '';
  });
  return ev.authorizations;
}

export function deriveStatus(slot) {
  if (slot.status === 'FLOWN' || slot.status === 'CANCELLED') return slot.status;
  if (slot.type === 'maintenance') return 'MAINTENANCE';
  if (!slot._evaluation) return slot.status || 'DRAFT';
  const auth = slotAuthorizations(slot);
  const ev = slot._evaluation;
  if (
    auth.some((a) => {
      return a.status === 'REFUSED';
    })
  )
    return 'REFUSED';
  if (
    auth.length &&
    auth.every((a) => {
      return a.status === 'GRANTED';
    })
  )
    return 'AUTHORISED';
  if (
    auth.some((a) => {
      return a.status === 'SUBMITTED';
    })
  )
    return 'PENDING';
  if (ev.readiness.level === 'BLOCKED') {
    const missing = auth.filter((a) => {
      return a.status === 'REQUIRED';
    });
    return missing.length ? 'PENDING' : 'REFUSED';
  }
  if (!auth.length && ev.readiness.level === 'READY') return 'AUTHORISED';
  return 'DRAFT';
}

export function openSlot(id) {
  cur.slotId = id;
  cur.tab = 'chain';
  const slot = OperationsData.slot(ops.state, id);
  if (!slot) return;
  $('#drawerTitle').textContent = slot.reference;
  $('#drawerSub').textContent = dateLong(slot.start) + ' · ' + hhmm(slot.start) + '–' + hhmm(slot.end);
  $('#drawer').classList.add('open');
  $('#drawer').setAttribute('aria-hidden', 'false');
  $('#drawer').inert = false;
  $('#drawerBody').innerHTML = '<p class="empty">' + t('Analysing the volume and the airspace…') + '</p>';
  refreshSlot(id).then(() => {
    if (cur.slotId === id) renderDrawer();
    renderSlots();
  });
}

export function closeDrawer() {
  $('#drawer').classList.remove('open');
  $('#drawer').setAttribute('aria-hidden', 'true');
  $('#drawer').inert = true;
  cur.slotId = null;
}
