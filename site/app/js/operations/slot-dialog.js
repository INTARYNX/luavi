/* Dialog that creates or edits a slot. */

import { t } from '../shared/i18n.js';
import * as OperationsData from './data.js';
import { ops } from './state.js';
import { persist, renderSlots, switchView } from './ui.js';
import { $, esc, cur, pad, dayKey, toast } from './context.js';
import { openSlot } from './slots-view.js';

/* ── Slot dialog ───────────────────────────────────────────────────── */

function buildDialog() {
  if ($('#slotDialog')) return;
  const d = document.createElement('dialog');
  d.id = 'slotDialog';
  d.style.cssText =
    'border:0;border-radius:14px;padding:0;width:min(620px,calc(100vw - 28px));box-shadow:0 24px 70px rgba(29,51,78,.35)';
  d.innerHTML =
    '<form method="dialog" id="slotForm" style="padding:22px">' +
    '<div class="row" style="justify-content:space-between;margin-bottom:18px">' +
    '<div><div class="kicker" style="color:var(--muted);font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:.08em">' +
    t('Slot') +
    '</div>' +
    '<h2 id="slotDialogTitle" style="margin:2px 0 0;font-size:19px">' +
    t('New slot') +
    '</h2></div>' +
    '<button type="button" class="btn small" id="slotCancel">' +
    t('Close') +
    '</button></div>' +
    '<div class="row" style="gap:12px;align-items:flex-start">' +
    '<div class="field" style="flex:1"><label for="dHub">' +
    t('Flight site') +
    '</label><select id="dHub"></select></div>' +
    '<div class="field" style="flex:1"><label for="dDrone">' +
    t('Aircraft') +
    '</label><select id="dDrone"></select></div></div>' +
    '<div class="row" style="gap:12px;align-items:flex-start;margin-top:12px">' +
    '<div class="field" style="flex:1"><label for="dPilot">' +
    t('Remote pilot') +
    '</label><select id="dPilot"></select></div>' +
    '<div class="field" style="flex:1"><label for="dDate">' +
    t('Date') +
    '</label><input type="date" id="dDate"/></div></div>' +
    '<div class="row" style="gap:12px;align-items:flex-start;margin-top:12px">' +
    '<div class="field" style="flex:1"><label for="dStart">' +
    t('Start') +
    '</label><input type="time" id="dStart" value="09:00"/></div>' +
    '<div class="field" style="flex:1"><label for="dDur">' +
    t('Duration') +
    '</label><select id="dDur">' +
    '<option value="30">' +
    t('30 min') +
    '</option><option value="45">' +
    t('45 min') +
    '</option><option value="60" selected>' +
    t('60 min') +
    '</option>' +
    '<option value="90">' +
    t('90 min') +
    '</option><option value="120">' +
    t('120 min') +
    '</option></select></div></div>' +
    '<div class="field" style="margin-top:12px"><label for="dType">' +
    t('Activity') +
    '</label><select id="dType">' +
    '<option value="flight">' +
    t('Flight — carries an authorisation chain') +
    '</option>' +
    '<option value="maintenance">' +
    t('Grounding — no authorisation required') +
    '</option></select></div>' +
    '<div class="field" style="margin-top:12px"><label for="dNotes">' +
    t('Note') +
    '</label><textarea id="dNotes" rows="2" placeholder="' +
    t('Purpose of the flight, instructions…') +
    '"></textarea></div>' +
    '<div class="notice blue" style="margin-top:14px" id="dMissionInfo"></div>' +
    '<p id="dError" style="color:var(--bad-ink);min-height:18px;margin:10px 0 0"></p>' +
    '<div class="row" style="justify-content:flex-end;gap:9px;margin-top:16px">' +
    '<button type="button" class="btn ghost" id="slotCancel2">' +
    t('Cancel') +
    '</button>' +
    '<button type="submit" class="btn primary">' +
    t('Create the slot') +
    '</button></div>' +
    '</form>';
  $('#operationsOverlays').appendChild(d);
  $('#slotCancel').onclick = function () {
    d.close();
  };
  $('#slotCancel2').onclick = function () {
    d.close();
  };
  $('#slotForm').addEventListener('submit', (e) => {
    e.preventDefault();
    submitSlotDialog();
  });
}

export function openSlotDialog(slotId, droneId, day, hour) {
  buildDialog();
  const d = $('#slotDialog');
  const editing = slotId ? OperationsData.slot(ops.state, slotId) : null;

  $('#dHub').innerHTML = ops.state.hubs
    .map((h) => {
      return '<option value="' + esc(h.id) + '">' + esc(h.name) + '</option>';
    })
    .join('');
  $('#dDrone').innerHTML = ops.state.fleet
    .map((f) => {
      return '<option value="' + esc(f.id) + '">' + esc(f.label) + ' (' + esc(f.droneClass) + ')</option>';
    })
    .join('');
  $('#dPilot').innerHTML = ops.state.members
    .filter((m) => {
      return m.active !== false;
    })
    .map((m) => {
      return '<option value="' + esc(m.id) + '">' + esc(m.name) + '</option>';
    })
    .join('');

  const base = editing || {
    hubId: ops.state.hubs[0] && ops.state.hubs[0].id,
    droneId: droneId || (ops.state.fleet[0] && ops.state.fleet[0].id),
    pilotId: ops.state.members[0] && ops.state.members[0].id,
    start: cur.date + 'T09:00',
    end: cur.date + 'T10:00',
    notes: ''
  };
  $('#dHub').value = base.hubId || '';
  $('#dDrone').value = base.droneId || '';
  $('#dPilot').value = base.pilotId || '';

  const st = new Date(base.start);
  if (editing) {
    $('#dDate').value = dayKey(st);
    $('#dStart').value = pad(st.getHours()) + ':' + pad(st.getMinutes());
    $('#dDur').value = Math.max(15, Math.round((new Date(base.end) - st) / 60000));
  } else {
    const h = hour === undefined ? 9 : hour;
    $('#dDate').value = day || cur.date;
    $('#dStart').value = pad(Math.floor(h)) + ':' + pad(Math.round((h % 1) * 60));
    $('#dDur').value = 60;
  }
  $('#dNotes').value = base.notes || '';
  $('#dType').value = base.type || 'flight';
  $('#slotDialogTitle').textContent = editing ? t('Edit the slot') : t('New slot');
  $('#dError').textContent = '';

  const mission = editing ? editing.mission : cur.mission;
  $('#dMissionInfo').innerHTML = mission
    ? '<b>' +
      t('Flight volume') +
      '</b>' +
      mission.shape +
      ' · plafond ' +
      mission.maxAltitude +
      ' ' +
      t('m AGL · buffers') +
      ' ' +
      mission.contingencyBuffer +
      '/' +
      mission.groundRiskBuffer +
      ' m'
    : '<b>' +
      t('No volume') +
      '</b>' +
      t('First draw a flight area in the “Flight plan” tab: a slot without a volume cannot be authorised.');

  d.showModal();
}

function submitSlotDialog() {
  const date = $('#dDate').value;
  const time = $('#dStart').value;
  const dur = Number($('#dDur').value) || 60;
  if (!date || !time) {
    $('#dError').textContent = t('Date and time are required.');
    return;
  }
  const start = new Date(date + 'T' + time + ':00');
  if (!isFinite(start.getTime())) {
    $('#dError').textContent = t('Invalid date or time.');
    return;
  }
  const end = new Date(start.getTime() + dur * 60000);

  const droneId = $('#dDrone').value;
  const candidate = { droneId, start: start.toISOString(), end: end.toISOString() };
  const clash = OperationsData.conflict(ops.state, candidate, null);
  if (clash) {
    $('#dError').textContent = t('The aircraft is already booked for this slot') + ' (' + clash.reference + ').';
    return;
  }

  let mission = cur.mission;
  if (!mission) {
    const hub = OperationsData.hub(ops.state, $('#dHub').value);
    if (!hub || hub.lat == null) {
      $('#dError').textContent = t('First draw a flight area.');
      return;
    }
    mission = defaultMission(hub, droneId);
  }
  mission.droneClass = (OperationsData.drone(ops.state, droneId) || {}).droneClass || mission.droneClass;

  const slot = OperationsData.createSlot(ops.state, {
    hubId: $('#dHub').value,
    droneId,
    pilotId: $('#dPilot').value,
    start: candidate.start,
    end: candidate.end,
    type: $('#dType').value,
    mission,
    notes: $('#dNotes').value,
    actor: (OperationsData.member(ops.state, $('#dPilot').value) || {}).name
  });
  persist();
  $('#slotDialog').close();
  cur.date = dayKey(new Date(candidate.start));
  $('#slotDate').value = cur.date;
  switchView('slots');
  renderSlots();
  openSlot(slot.id);
  toast(t('Slot') + ' ' + slot.reference + ' ' + t('created'));
}

function defaultMission(hub, droneId) {
  const r = 300;
  return {
    shape: 'Circle',
    flightType: 'Area',
    droneClass: (OperationsData.drone(ops.state, droneId) || {}).droneClass || 'C2',
    coordinates: circleCoords(hub.lat, hub.lon, r),
    centroid: [hub.lon, hub.lat],
    maxAltitude: 120,
    contingencyBuffer: 30,
    groundRiskBuffer: 60,
    pattern: 'survey',
    lineSpacing: 40,
    windSpeed: 0,
    windFrom: 0
  };
}

function circleCoords(lat, lon, radius) {
  const c = [];
  for (let i = 0; i <= 48; i++) {
    const a = (i / 48) * 2 * Math.PI;
    c.push([
      lon + (radius * Math.sin(a)) / (111320 * Math.cos((lat * Math.PI) / 180)),
      lat + (radius * Math.cos(a)) / 111320
    ]);
  }
  c.push(c[0]);
  return c;
}
