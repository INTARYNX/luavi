/* Helpers of the Operations screens: DOM, dates, operator context and airspace scan. */

import { lang } from '../shared/i18n.js';
import * as OperationsData from './data.js';
import * as OperationsRules from './rules.js';
import * as Zones from '../shared/zones.js';
import { ops } from './state.js';

export function $(sel, root) {
  return (root || document).querySelector(sel);
}
export function $$(sel, root) {
  return Array.prototype.slice.call((root || document).querySelectorAll(sel));
}

export function esc(s) {
  return String(s === null || s === undefined ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
export const cur = {
  view: 'mission',
  date: null,
  calendarCursor: null,
  slotId: null,
  tab: 'chain',
  mission: null,
  evaluation: null,
  zones: [],
  droneId: null,
  pilotId: null
};
export const scanCache = {};

/* ── Dates ─────────────────────────────────────────────────────────── */

export function pad(n) {
  return n < 10 ? '0' + n : '' + n;
}
export function dayKey(d) {
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}
export function todayKey() {
  return dayKey(new Date());
}
export function hhmm(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return isFinite(d.getTime()) ? pad(d.getHours()) + ':' + pad(d.getMinutes()) : '—';
}
export function dateLong(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return isFinite(d.getTime())
    ? d.toLocaleDateString(lang + '-CH', { weekday: 'short', day: 'numeric', month: 'short' })
    : '—';
}

export function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => {
    el.classList.remove('show');
  }, 2600);
}

/* ── Context helpers ───────────────────────────────────────────────── */

export function operator() {
  return ops.state.operator;
}
export function curDrone() {
  return OperationsData.drone(ops.state, cur.droneId) || ops.state.fleet[0] || null;
}

export function contextFor(slot, mission, zones) {
  const pilot = OperationsData.member(ops.state, slot ? slot.pilotId : cur.pilotId);
  const drone = OperationsData.drone(ops.state, slot ? slot.droneId : cur.droneId);
  const hub = OperationsData.hub(ops.state, slot ? slot.hubId : (ops.state.hubs[0] || {}).id);
  return {
    operator: operator(),
    pilot: pilot || {},
    drone: drone || {},
    hub: hub || {},
    standing: ops.state.standing || [],
    landConsent: !!operator().landConsent,
    start: slot ? slot.start : null,
    end: slot ? slot.end : null,
    slotReference: slot ? slot.reference : null,
    zones: zones || [],
    coverage: 'full'
  };
}

/* ── Airspace scan (same layers and rules as the planner) ──────────── */

function scanGeometry(coords, shape, buffer) {
  if (buffer > 0) {
    try {
      const base = shape === 'Line' ? turf.lineString(coords) : turf.polygon([coords]);
      const buf = turf.buffer(base, buffer, { units: 'meters' });
      if (buf && buf.geometry.type === 'Polygon') {
        return {
          type: 'esriGeometryPolygon',
          str: JSON.stringify({ rings: buf.geometry.coordinates, spatialReference: { wkid: 4326 } })
        };
      }
    } catch (e) {
      /* fall back to the bare shape */
    }
  }
  if (shape === 'Line') {
    return { type: 'esriGeometryPolyline', str: JSON.stringify({ paths: [coords], spatialReference: { wkid: 4326 } }) };
  }
  return { type: 'esriGeometryPolygon', str: JSON.stringify({ rings: [coords], spatialReference: { wkid: 4326 } }) };
}

export function scanAirspace(coords, shape, buffer) {
  const b = OperationsRules.bbox(coords);
  const pad = 0.001 + (buffer || 0) / 111320;
  const extent = [b[0] - pad, b[1] - pad, b[2] + pad, b[3] + pad];
  const g = scanGeometry(coords, shape, buffer || 0);

  const coverage = Zones.coverage(coords).catch(() => {
    return 'unknown';
  });

  const layers = Promise.all(
    Zones.LAYERS.map((l) => {
      return Zones.identify(l, g.type, g.str, extent, false).then(
        (features) => {
          return { layer: l, features, error: null };
        },
        (err) => {
          return { layer: l, features: [], error: err.message };
        }
      );
    })
  );

  return Promise.all([layers, coverage]).then((res) => {
    const features = [],
      failed = [];
    res[0].forEach((r) => {
      if (r.error) {
        failed.push(r);
        return;
      }
      r.features.forEach((f) => {
        f.__layer = r.layer;
        features.push(f);
      });
    });
    return { features, failed, coverage: res[1] };
  });
}

/* On a phone a table is shown as a list of cards, without its header row:
   each cell then carries the title of its column. */
export function labelCells(root) {
  $$('table', root).forEach((table) => {
    const titles = $$('thead th', table).map((th) => th.textContent);
    $$('tbody tr', table).forEach((tr) => {
      Array.from(tr.children).forEach((td, i) => {
        if (i && titles[i]) td.dataset.label = titles[i];
      });
    });
  });
}
