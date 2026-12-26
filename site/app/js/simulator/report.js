/* Pre-flight report: replays the planned flight against the airspace zones and
   states, for every zone the route crosses, whether the drone is really inside
   its volume (footprint AND altitude band), when, for how long and at what
   height. Needs turf and zones.js. The flight is described by "samples":
     { t[], lon[], lat[], agl[], amsl[], d[] }   (seconds, degrees, metres)
   one entry per route point, linear in between — the same profile the
   simulator flies. */

import * as Zones from '../shared/zones.js';

/* Interpolated state of the flight at time t (clamped to its ends). */
function sampler(S) {
  const n = S.t.length;
  return function (t) {
    if (t <= S.t[0]) return at(0, 0, 0);
    if (t >= S.t[n - 1]) return at(n - 1, n - 1, 0);
    let lo = 0,
      hi = n - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (S.t[mid] <= t) lo = mid;
      else hi = mid;
    }
    const span = S.t[hi] - S.t[lo];
    return at(lo, hi, span > 0 ? (t - S.t[lo]) / span : 0);
  };
  function at(a, b, f) {
    function mix(arr) {
      return arr[a] + (arr[b] - arr[a]) * f;
    }
    return { lon: mix(S.lon), lat: mix(S.lat), agl: mix(S.agl), amsl: mix(S.amsl), d: mix(S.d) };
  }
}

function inside(zs, p) {
  const b = zs.bbox;
  if (!b || p.lon < b[0] || p.lon > b[2] || p.lat < b[1] || p.lat > b[3]) return false;
  try {
    return turf.booleanPointInPolygon(turf.point([p.lon, p.lat]), zs.zone.geometry);
  } catch (e) {
    return false;
  }
}

/* zones: the simulator's nearby zones { name, label, tag, attrs, band, geometry }.
   failed: layers that could not be read. meta: free-form mission parameters. */
function compute(S, zones, failed, meta, opts) {
  opts = opts || {};
  const total = S.t[S.t.length - 1];
  const step = Math.max(0.5, total / 1500);
  const at = sampler(S);

  const states = zones.map((z, idx) => {
    let bbox = null;
    try {
      bbox = z.geometry ? turf.bbox(z.geometry) : null;
    } catch (e) {}
    return {
      zone: z,
      idx,
      bbox,
      crossed: false,
      binding: false,
      entries: 0,
      first: null,
      last: null,
      meters: 0,
      aglMin: Infinity,
      aglMax: -Infinity,
      footAglMax: -Infinity,
      footAglMin: Infinity
    };
  });

  let maxAgl = -Infinity,
    minAmsl = Infinity,
    maxAmsl = -Infinity;
  let prev = at(0);
  for (let t = 0; ; t += step) {
    if (t > total) t = total;
    const p = at(t);
    if (p.agl > maxAgl) maxAgl = p.agl;
    if (p.amsl < minAmsl) minAmsl = p.amsl;
    if (p.amsl > maxAmsl) maxAmsl = p.amsl;
    for (let k = 0; k < states.length; k++) {
      const s = states[k];
      const inF = inside(s, p);
      const binds = inF && Zones.appliesAt(s.zone.attrs || {}, p.agl, p.amsl);
      if (inF) {
        s.crossed = true;
        s.footAglMin = Math.min(s.footAglMin, p.agl);
        s.footAglMax = Math.max(s.footAglMax, p.agl);
      }
      if (binds) {
        if (!s.wasBinding) s.entries++;
        s.binding = true;
        if (s.first === null) s.first = t;
        s.last = t;
        s.meters += Math.max(0, p.d - prev.d);
        s.aglMin = Math.min(s.aglMin, p.agl);
        s.aglMax = Math.max(s.aglMax, p.agl);
      }
      s.wasBinding = binds;
    }
    prev = p;
    if (t >= total) break;
  }

  const rows = [];
  states.forEach((s) => {
    if (!s.crossed) return;
    const z = s.zone;
    const auth = s.binding && z.tag.rank >= 2 ? Zones.authContact(z.attrs || {}) : null;
    rows.push({
      idx: s.idx,
      name: z.name,
      layer: z.label,
      tag: z.tag.label,
      rank: z.tag.rank,
      band: z.band || null,
      status: s.binding ? 'ENTERED' : 'NOT_REACHED',
      entries: s.entries,
      from: s.first,
      to: s.last,
      meters: Math.round(s.meters),
      aglMin: s.binding ? Math.round(s.aglMin) : null,
      aglMax: s.binding ? Math.round(s.aglMax) : null,
      flightAglMax: Math.round(s.footAglMax),
      authority: auth
    });
  });
  // Zones the route does not enter but that touch the contingency buffer:
  // the buffer is part of the operational volume, so they matter too.
  if (opts.buffer) {
    states.forEach((s) => {
      if (s.crossed || !s.zone.geometry) return;
      if (!Zones.reachableUpTo(s.zone.attrs || {}, opts.ceiling || 120)) return;
      let hit = false;
      try {
        hit = turf.booleanIntersects(opts.buffer, s.zone.geometry);
      } catch (e) {}
      if (!hit) return;
      const z = s.zone;
      rows.push({
        idx: s.idx,
        name: z.name,
        layer: z.label,
        tag: z.tag.label,
        rank: z.tag.rank,
        band: z.band || null,
        status: 'IN_BUFFER',
        entries: 0,
        from: null,
        to: null,
        meters: 0,
        aglMin: null,
        aglMax: null,
        flightAglMax: null,
        authority: z.tag.rank >= 2 ? Zones.authContact(z.attrs || {}) : null
      });
    });
  }
  const ORDER = { ENTERED: 0, IN_BUFFER: 1, NOT_REACHED: 2 };
  rows.sort((a, b) => {
    if (a.status !== b.status) return ORDER[a.status] - ORDER[b.status];
    return b.rank - a.rank || (a.from || 0) - (b.from || 0);
  });

  let worst = 0,
    inBuffer = false;
  rows.forEach((r) => {
    if (r.status === 'ENTERED') worst = Math.max(worst, r.rank);
    if (r.status === 'IN_BUFFER') inBuffer = true;
  });
  const failedNames = (failed || []).map((f) => {
    return f.layer.label;
  });
  let verdict;
  if (worst >= 3) verdict = { code: 'NOFLY', text: 'The planned flight enters a prohibited zone.' };
  else if (worst === 2) verdict = { code: 'AUTH', text: 'Authorisation is required for the planned flight.' };
  else if (worst === 1)
    verdict = { code: 'CAUTION', text: 'The flight enters a sensitive zone — check the conditions.' };
  else if (inBuffer)
    verdict = { code: 'CAUTION', text: 'The route is clear, but the contingency buffer touches a zone.' };
  else verdict = { code: 'CLEAR', text: 'The flight does not enter any zone of the layers read.' };
  if (inBuffer && worst >= 1) {
    const nBuf = rows.filter((r) => {
      return r.status === 'IN_BUFFER';
    }).length;
    verdict.text += ' The contingency buffer also touches ' + nBuf + ' other zone(s).';
  }
  const cov = opts.coverage || 'full';
  const notes = failedNames.slice();
  if (cov !== 'full') {
    notes.push(
      cov === 'none'
        ? 'route is outside Switzerland/Liechtenstein (no airspace data)'
        : cov === 'partial'
          ? 'part of the route is outside Switzerland/Liechtenstein (no airspace data there)'
          : 'national boundary could not be checked'
    );
  }
  if (notes.length) {
    if (verdict.code === 'CLEAR') {
      verdict = {
        code: 'INCOMPLETE',
        text:
          cov === 'none'
            ? 'Not cleared: the airspace data only covers Switzerland and Liechtenstein.'
            : 'Not cleared: the zone check is incomplete.'
      };
    }
    verdict.incomplete = notes;
  }

  const feasibility = feasibilityOf(opts.model, meta, opts.obstacles);
  return {
    generatedAt: new Date().toISOString(),
    meta: meta || {},
    summary: {
      durationS: Math.round(total),
      distanceM: Math.round(S.d[S.d.length - 1]),
      maxAglM: Math.round(maxAgl),
      minAmslM: Math.round(minAmsl),
      maxAmslM: Math.round(maxAmsl)
    },
    layersRead: Zones.LAYERS.length - failedNames.length,
    layersTotal: Zones.LAYERS.length,
    nearbyZones: zones.length,
    coverage: cov,
    verdict,
    feasibility,
    zones: rows
  };
}

/* Energy, return margin and wind of the flown profile (see flight-model.js). */
function feasibilityOf(model, meta, obstacles) {
  if (!model) return { status: 'OK', notes: [], available: false };
  const notes = [];
  let status = 'OK';
  function flag(code, text) {
    notes.push(text);
    if (status === 'OK') status = code;
  }
  const usedPct = (100 * model.totalWh) / model.batteryWh;
  if (model.totalWh > model.usableWh) {
    flag(
      'ENERGY',
      'The flight needs ' +
        model.totalWh.toFixed(1) +
        ' Wh, more than the ' +
        model.usableWh.toFixed(0) +
        ' Wh usable before the ' +
        model.reservePct +
        ' % reserve.'
    );
  }
  if (model.rth.minMarginWh < 0) {
    flag(
      'NO_RTH',
      'Point of no return: around ' +
        Math.round(model.rth.atMeters) +
        ' m into the flight (' +
        mmss(model.rth.atSeconds) +
        ') the battery no longer covers the way back to the takeoff point (short by ' +
        (-model.rth.minMarginWh).toFixed(1) +
        ' Wh).'
    );
  }
  if (model.infeasibleM > 0) {
    flag(
      'WIND',
      'The wind prevents the drone from holding its track on ' + Math.round(model.infeasibleM) + ' m of the route.'
    );
  } else if (model.wind.speed > model.wind.limit) {
    flag(
      'WIND',
      'Wind of ' + model.wind.speed + ' m/s is above the ' + model.wind.limit + ' m/s limit assumed for this class.'
    );
  }
  if (obstacles && typeof obstacles.minClearanceM === 'number') {
    if (obstacles.minClearanceM < 0) {
      flag(
        'OBSTACLE',
        'The route passes through a building (' +
          obstacles.minClearanceM +
          ' m) around ' +
          obstacles.atMeters +
          ' m into the flight.'
      );
    } else if (obstacles.minClearanceM < 10) {
      flag(
        'OBSTACLE',
        'Clearance to buildings drops to ' +
          obstacles.minClearanceM +
          ' m around ' +
          obstacles.atMeters +
          ' m into the flight.'
      );
    }
  }
  return {
    available: true,
    status,
    notes,
    energyWh: +model.totalWh.toFixed(1),
    usedPct: Math.round(usedPct),
    usableWh: +model.usableWh.toFixed(0),
    batteryWh: model.batteryWh,
    reservePct: model.reservePct,
    rthMarginWh: +model.rth.minMarginWh.toFixed(1),
    rthAtMeters: Math.round(model.rth.atMeters),
    windSpeed: model.wind.speed,
    windFrom: model.wind.from,
    windLimit: model.wind.limit,
    windInfeasibleM: Math.round(model.infeasibleM),
    maxCrabDeg: Math.round(model.maxCrabDeg),
    obstacles: obstacles || null
  };
}

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}
function mmss(s) {
  if (s === null || s === undefined) return '—';
  const m = Math.floor(s / 60),
    r = Math.floor(s % 60);
  return (m < 10 ? '0' : '') + m + ':' + (r < 10 ? '0' : '') + r;
}

function buildingsText(o) {
  if (!o) return 'not assessed';
  if (o.pending) return 'being checked…';
  const scope = ' (checked every ' + o.everyM + ' m at most)';
  if (o.minClearanceM === null) return 'no building under the route' + scope;
  return 'min ' + o.minClearanceM + ' m, tallest ' + o.tallestM + ' m' + scope;
}

function render(r) {
  const v = r.verdict;
  const cls = { NOFLY: 'bad', AUTH: 'warn', CAUTION: 'warn', INCOMPLETE: 'warn', CLEAR: 'ok' }[v.code];
  const label = {
    NOFLY: 'NO FLY',
    AUTH: 'AUTHORISATION REQUIRED',
    CAUTION: 'CAUTION',
    INCOMPLETE: 'NOT CLEARED',
    CLEAR: 'CLEAR'
  }[v.code];
  const m = r.meta || {};
  let h =
    '<h2>Pre-flight report</h2>' +
    '<div class="rp-verdict rp-' +
    cls +
    '"><strong>' +
    label +
    '</strong><span>' +
    esc(v.text) +
    '</span></div>';
  if (v.incomplete) {
    h +=
      '<p class="rp-note">Check incomplete — ' +
      esc(v.incomplete.join('; ')) +
      '. The zone list below is not exhaustive.</p>';
  }
  h +=
    '<div class="rp-grid">' +
    cell('Flight type', m.flightType) +
    cell('Drone class', m.droneClass) +
    cell('Planned ceiling', m.maxAltitude != null ? m.maxAltitude + ' m AGL' : null) +
    cell('Contingency / ground-risk buffer', (m.contingencyBuffer || 0) + ' / ' + (m.groundRiskBuffer || 0) + ' m') +
    cell('Duration', mmss(r.summary.durationS)) +
    cell('Distance', r.summary.distanceM + ' m') +
    cell('Peak height', r.summary.maxAglM + ' m AGL') +
    cell('Altitude (AMSL)', r.summary.minAmslM + '–' + r.summary.maxAmslM + ' m') +
    '</div>';

  const fz = r.feasibility;
  if (fz && fz.available) {
    const fcls = fz.status === 'OK' ? 'ok' : 'warn';
    h +=
      '<h3>Energy &amp; wind</h3>' +
      '<div class="rp-verdict rp-' +
      fcls +
      '"><strong>' +
      (fz.status === 'OK' ? 'FEASIBLE' : 'CHECK THE PLAN') +
      '</strong><span>' +
      (fz.notes.length
        ? fz.notes.map(esc).join('<br>')
        : 'Energy and return margin hold under the assumed conditions.') +
      '</span></div>' +
      '<div class="rp-grid">' +
      cell('Energy used', fz.energyWh + ' Wh (' + fz.usedPct + ' % of ' + fz.batteryWh + ' Wh)') +
      cell('Usable before reserve', fz.usableWh + ' Wh (reserve ' + fz.reservePct + ' %)') +
      cell('Worst return margin', fz.rthMarginWh + ' Wh' + (fz.rthAtMeters ? ' at ' + fz.rthAtMeters + ' m' : '')) +
      cell(
        'Wind',
        fz.windSpeed ? fz.windSpeed + ' m/s from ' + fz.windFrom + '° (limit ' + fz.windLimit + ')' : 'calm'
      ) +
      (fz.windSpeed ? cell('Max crab angle', fz.maxCrabDeg + '°') : '') +
      cell('Clearance to buildings', buildingsText(fz.obstacles)) +
      '</div>' +
      '<p class="rp-foot">Generic C2 multirotor model (3.5 kg, ' +
      fz.batteryWh +
      ' Wh, 12 m/s cruise): a plausible estimate to judge a plan, not the data sheet of a given drone.</p>';
  }

  h += '<h3>Zones crossed by the route</h3>';
  if (!r.zones.length) {
    h += '<p class="rp-note">None of the ' + r.nearbyZones + ' zone(s) near the route is crossed.</p>';
  } else {
    h +=
      '<table class="rp-table"><thead><tr><th>Zone</th><th>Status</th><th>Inside</th><th>Height inside</th></tr></thead><tbody>';
    r.zones.forEach((z) => {
      const entered = z.status === 'ENTERED',
        inBuf = z.status === 'IN_BUFFER';
      h +=
        '<tr class="' +
        (entered || inBuf ? '' : 'rp-dim') +
        '"><td><strong>' +
        esc(z.name) +
        '</strong><br><small>' +
        esc(z.layer) +
        (z.band ? ' · ' + esc(z.band) : '') +
        '</small></td>' +
        '<td>' +
        (entered
          ? '<span class="rp-tag rp-' + (z.rank >= 3 ? 'bad' : 'warn') + '">' + esc(z.tag) + '</span>'
          : inBuf
            ? '<span class="rp-tag rp-warn">IN BUFFER</span>'
            : '<span class="rp-tag">NOT REACHED</span>') +
        '</td>';
      if (entered) {
        h +=
          '<td>' +
          mmss(z.from) +
          ' → ' +
          mmss(z.to) +
          '<br><small>' +
          z.meters +
          ' m' +
          (z.entries > 1 ? ' · ' + z.entries + ' entries' : '') +
          '</small></td>' +
          '<td>' +
          z.aglMin +
          '–' +
          z.aglMax +
          ' m AGL</td>';
      } else if (inBuf) {
        h +=
          '<td colspan="2"><small>The route does not enter it, but it lies within the ' +
          (m.contingencyBuffer || 0) +
          ' m contingency buffer (' +
          esc(z.tag) +
          ').</small></td>';
      } else {
        h +=
          '<td colspan="2"><small>The route crosses the footprint, but peak height is ' +
          z.flightAglMax +
          " m AGL — outside the zone's altitude band.</small></td>";
      }
      h += '</tr>';
      if (z.authority) {
        const a = z.authority;
        h +=
          '<tr class="rp-auth"><td colspan="4">Authorisation: ' +
          esc(a.name) +
          (a.service ? ' (' + esc(a.service) + ')' : '') +
          (a.email ? ' · ' + esc(a.email) : '') +
          (a.phone ? ' · ' + esc(a.phone) : '') +
          '</td></tr>';
      }
    });
    h += '</tbody></table>';
  }

  h +=
    '<p class="rp-foot">Source: swisstopo (geo.admin.ch) — ' +
    r.layersRead +
    ' of ' +
    r.layersTotal +
    ' layers read on ' +
    esc(r.generatedAt.replace('T', ' ').slice(0, 16)) +
    ' UTC. ' +
    'This is a simulation to support planning, not a flight authorisation: restrictions change (NOTAM, temporary zones) ' +
    'and must be confirmed with the competent authority before any flight.</p>';
  return h;

  function cell(k, val) {
    return val === null || val === undefined || val === ''
      ? ''
      : '<div><span>' + esc(k) + '</span><b>' + esc(val) + '</b></div>';
  }
}

export { compute, render };
