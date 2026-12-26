/* Nearby airspace zones: in-flight alerts, pre-flight report and zone volumes. */

import * as Zones from '../shared/zones.js';
import * as FlightReport from './report.js';
import { sim } from './state.js';
import { fd, viewer, buildingsReady } from './simulator.js';

/* ─── Nearby zones (alerts + mini-map) ────────── */
export function fetchNearbyZones(flightData) {
  const bbox = bboxFromFlight(flightData);
  sim.flightBBox = bbox;
  const pad = 0.005; // ~500m
  const bb = [bbox[0] - pad, bbox[1] - pad, bbox[2] + pad, bbox[3] + pad];

  const ZONE_LAYERS = Zones.LAYERS;

  const geomStr = JSON.stringify({
    rings: [
      [
        [bb[0], bb[1]],
        [bb[2], bb[1]],
        [bb[2], bb[3]],
        [bb[0], bb[3]],
        [bb[0], bb[1]]
      ]
    ],
    spatialReference: { wkid: 4326 }
  });

  const coverageCheck = Zones.coverage(fd.coordinates).catch(() => {
    return 'unknown';
  });

  Promise.all(
    ZONE_LAYERS.map((l) => {
      return Zones.identify(l, 'esriGeometryPolygon', geomStr, bb, true)
        .then((features) => {
          return {
            layer: l,
            error: null,
            zones: features.map((f) => {
              const a = Zones.attrs(f);
              return {
                name: Zones.extractName(f, l),
                label: l.label,
                severity: l.severity,
                tag: Zones.tag(a, l.severity),
                attrs: a,
                band: Zones.bandLabel(a),
                geometry: f.geometry
              };
            })
          };
        })
        .catch((e) => {
          return { layer: l, error: e.message, zones: [] };
        });
    })
  ).then((results) => {
    const all = [];
    const failed = [];
    results.forEach((r) => {
      if (r.error) {
        failed.push(r);
        return;
      }
      r.zones.forEach((z) => {
        all.push(z);
      });
    });
    sim.nearbyZones = all;
    sim.zoneFailed = failed;
    // A layer that cannot be read must never look like an empty area.
    const warn = document.getElementById('tbWarn');
    if (warn) {
      if (failed.length) {
        warn.textContent = '\u26A0 ' + failed.length + '/' + ZONE_LAYERS.length + ' layers unreachable';
        warn.classList.add('show');
      } else {
        warn.textContent = '';
        warn.classList.remove('show');
      }
    }
    coverageCheck.then((c) => {
      sim.zoneCoverage = c;
      if (c !== 'full' && warn && !failed.length) {
        warn.textContent =
          '\u26A0 ' +
          (c === 'none'
            ? 'outside Swiss airspace data'
            : c === 'partial'
              ? 'partly outside Swiss airspace data'
              : 'coverage unchecked');
        warn.classList.add('show');
      }
      onZonesLoaded();
    });
  });
}

function bboxFromFlight(flightData) {
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  flightData.forEach((p) => {
    if (p.longitude < minX) minX = p.longitude;
    if (p.longitude > maxX) maxX = p.longitude;
    if (p.latitude < minY) minY = p.latitude;
    if (p.latitude > maxY) maxY = p.latitude;
  });
  return [minX, minY, maxX, maxY];
}

/* Current drone height, refreshed by the HUD: above the terrain (AGL) and
   above sea level (AMSL), the two references zone limits are expressed in. */
export const droneAlt = { agl: 0, amsl: 0 };

function zoneContains(z, lon, lat) {
  if (!z.geometry) return false;
  try {
    return turf.booleanPointInPolygon(turf.point([lon, lat]), z.geometry);
  } catch (e) {
    return false;
  }
}

/* A zone binds the drone only if it is inside its footprint AND within its
   altitude band — a CTR from 120 m AGL says nothing to a drone at 60 m. */
function zoneBinds(z, lon, lat) {
  return zoneContains(z, lon, lat) && Zones.appliesAt(z.attrs || {}, droneAlt.agl, droneAlt.amsl);
}

export function checkZoneAlert(lon, lat) {
  // Most severe zone that really contains the drone (footprint + altitude)
  let hit = null;
  for (let i = 0; i < sim.nearbyZones.length; i++) {
    const z = sim.nearbyZones[i];
    if (!zoneBinds(z, lon, lat)) continue;
    if (!hit || z.tag.rank > hit.tag.rank) hit = z;
  }

  const alertEl = document.getElementById('zoneAlert');
  if (hit) {
    const txt = '⚠ ' + hit.tag.alert + ': ' + hit.name + ' (' + hit.label + ')' + (hit.band ? ' · ' + hit.band : '');
    if (txt !== sim.lastAlertText) {
      document.getElementById('zoneAlertText').textContent = txt;
      sim.lastAlertText = txt;
    }
    alertEl.classList.add('show');
  } else {
    alertEl.classList.remove('show');
    sim.lastAlertText = '';
  }
}

/* ─── Pre-flight report + zone volumes ────────── */
/* Runs once the airspace layers answered: replays the flight against them
   (report.js) and draws the zone volumes in 3D. */
function onZonesLoaded() {
  if (!sim.flightSamples) return;
  // The airspace verdict does not wait for the buildings, which take a few
  // seconds to load: the report is completed when they are measured.
  finishReport({ pending: true });
  drawZoneVolumes();
  const zbtn = document.getElementById('btnZones');
  if (zbtn) zbtn.disabled = !sim.zoneEntities.length;
  assessObstacles()
    .catch((e) => {
      console.warn('Obstacle check failed', e);
      return null;
    })
    .then((obstacles) => {
      finishReport(obstacles);
      if (document.getElementById('reportOverlay').classList.contains('show')) openReport();
    });
}

/* Clearance between the drone and the OSM buildings under it. Building heights
   in OpenStreetMap are incomplete or approximate and the route is checked at
   intervals, so this is an indication, not a guarantee. Resolves to null when
   it cannot be measured. */
const PROBE_POINTS = 400;
async function assessObstacles() {
  const S = sim.flightSamples;
  if (!S || !viewer.scene.clampToHeightSupported) return null;
  const idx = [],
    stride = Math.max(1, Math.ceil(S.t.length / PROBE_POINTS));
  for (let i = 0; i < S.t.length; i += stride) if (S.agl[i] > 5) idx.push(i);
  if (!idx.length) return null;
  const roofs = await probeBuildings(
    idx.map((i) => Cesium.Cartesian3.fromDegrees(S.lon[i], S.lat[i], 0)),
    performance.now() + PROBE_DEADLINE
  );
  if (!roofs) return null;
  let minClear = null,
    at = 0,
    tallest = 0,
    tight = 0,
    over = 0,
    gap = 0;
  roofs.forEach((c, k) => {
    const i = idx[k];
    if (k) gap = Math.max(gap, S.d[i] - S.d[idx[k - 1]]);
    if (!c) return;
    const surface = Cesium.Cartographic.fromCartesian(c).height;
    const droneH = S.amsl[i] + Zones.GEOID_UNDULATION;
    const clearance = droneH - surface;
    over++;
    tallest = Math.max(tallest, surface - (droneH - S.agl[i]));
    if (clearance < 10) tight++;
    if (minClear === null || clearance < minClear) {
      minClear = clearance;
      at = S.d[i];
    }
  });
  return {
    minClearanceM: minClear === null ? null : Math.round(minClear), // null: no building under the points checked
    atMeters: Math.round(at),
    tallestM: Math.round(tallest),
    tightPoints: tight,
    overBuildings: over,
    sampled: idx.length,
    everyM: Math.ceil(gap)
  };
}

/* Roof under each position, undefined where there is no building. The answer is
   null when buildings failed to load or time runs out: a gap in the data must
   never look like free space.
   Every probe renders the scene once more and waits for the graphics card.
   Asked all at once, the probes of a long route froze the page for tens of
   seconds, so only a few run at a time. */
const PROBE_PARALLEL = 4,
  PROBE_DEADLINE = 60000; // ms
async function probeBuildings(positions, deadline) {
  const scene = viewer.scene;
  let stopped = false,
    stop;
  const interrupted = new Promise((resolve) => {
    stop = () => {
      stopped = true;
      resolve(null);
    };
  });
  const timer = setTimeout(stop, deadline - performance.now());
  const cleanup = [() => clearTimeout(timer)];

  async function probeAll() {
    const tileset = await buildingsReady;
    if (!tileset || stopped) return null;
    cleanup.push(tileset.tileFailed.addEventListener(stop));

    /* Only buildings may answer: the ground is known already and is loaded only
       around the camera, and the path, the drone and the zones are no obstacles.
       The probes run between two frames, so all of it is hidden there and shown
       again before the next frame is drawn. */
    let hidden = [];
    const hide = () => {
      const all = [scene.globe];
      for (let i = 0; i < scene.primitives.length; i++) all.push(scene.primitives.get(i));
      hidden = all.filter((p) => p !== tileset && p.show);
      hidden.forEach((p) => (p.show = false));
    };
    const restore = () => {
      hidden.forEach((p) => (p.show = true));
      hidden = [];
    };
    cleanup.push(scene.postRender.addEventListener(hide), scene.preUpdate.addEventListener(restore), restore);

    const out = new Array(positions.length);
    let next = 0;
    async function worker() {
      while (next < positions.length && !stopped) {
        const i = next++;
        out[i] = (await scene.clampToHeightMostDetailed([positions[i]]))[0];
      }
    }
    await Promise.all(Array.from({ length: PROBE_PARALLEL }, worker));
    return stopped ? null : out;
  }

  try {
    return await Promise.race([probeAll(), interrupted]);
  } finally {
    stopped = true;
    cleanup.forEach((f) => f());
  }
}

function finishReport(obstacles) {
  try {
    sim.flightReportData = FlightReport.compute(
      sim.flightSamples,
      sim.nearbyZones,
      sim.zoneFailed,
      {
        flightType: fd.flightType,
        droneClass: fd.droneClass,
        maxAltitude: Number(fd.maxAltitude) || 120,
        contingencyBuffer: fd.contingencyBuffer,
        groundRiskBuffer: fd.groundRiskBuffer
      },
      {
        buffer: contingencyVolume(),
        ceiling: Number(fd.maxAltitude) || 120,
        coverage: sim.zoneCoverage,
        model: sim.flightModelResult,
        obstacles
      }
    );
  } catch (e) {
    console.warn('Pre-flight report failed', e);
    sim.flightReportData = null;
  }
  const chip = document.getElementById('tbVerdict');
  const btn = document.getElementById('btnReport');
  if (sim.flightReportData && chip) {
    const v = sim.flightReportData.verdict.code;
    chip.textContent = {
      NOFLY: 'NO FLY',
      AUTH: 'AUTHORISATION REQUIRED',
      CAUTION: 'CAUTION',
      INCOMPLETE: 'NOT CLEARED',
      CLEAR: 'CLEAR'
    }[v];
    chip.className = 'tb-verdict show v-' + v;
  }
  const feas = document.getElementById('tbFeas');
  if (sim.flightReportData && feas && sim.flightReportData.feasibility.status !== 'OK') {
    feas.textContent = { ENERGY: 'BATTERY', NO_RTH: 'NO RETURN', WIND: 'WIND', OBSTACLE: 'OBSTACLE' }[
      sim.flightReportData.feasibility.status
    ];
    feas.className = 'tb-verdict show v-AUTH';
  }
  if (btn) btn.disabled = !sim.flightReportData;
}

/* Flight geography widened by the contingency buffer, as a turf feature (null
   without buffer). Same construction as the planner's buffer ring. */
function contingencyVolume() {
  const cb = Number(fd.contingencyBuffer) || 0;
  if (!(cb > 0)) return null;
  try {
    const base = fd.shape === 'Line' ? turf.lineString(fd.coordinates) : turf.polygon([fd.coordinates]);
    return turf.buffer(base, cb, { units: 'meters' });
  } catch (e) {
    return null;
  }
}

export function openReport() {
  if (!sim.flightReportData) return;
  document.getElementById('reportBody').innerHTML = FlightReport.render(sim.flightReportData);
  document.getElementById('reportOverlay').classList.add('show');
}
export function closeReport() {
  document.getElementById('reportOverlay').classList.remove('show');
}
export function printReport() {
  window.print();
}
export function downloadReport() {
  if (!sim.flightReportData) return;
  /* The flown samples travel with the report: the operations module compares the
     track with the volume that was authorised for the slot. */
  const payload = Object.assign({}, sim.flightReportData, {
    track: sim.flightSamples
      ? {
          samples: sim.flightSamples,
          note: 'Flown track of the simulated flight, for the operator compliance log.'
        }
      : null
  });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }));
  a.download = 'preflight_report.json';
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
  }, 1000);
}

/* Zone volumes. A zone's limits are metres AGL (follow the terrain) or AMSL
   (absolute, converted to the ellipsoid Cesium uses). A missing upper limit is
   drawn up to a display ceiling — it means "unbounded", not that the zone ends
   there. Zones the flight really enters are filled stronger. */
const ZONE_COLORS = { 3: '#e8694a', 2: '#e8a04a', 1: '#d8c24a' };
export function polygonsOf(geometry) {
  if (!geometry) return [];
  if (geometry.type === 'Polygon') return [geometry.coordinates];
  if (geometry.type === 'MultiPolygon') return geometry.coordinates;
  return [];
}
function drawZoneVolumes() {
  sim.zoneEntities.forEach((e) => {
    viewer.entities.remove(e);
  });
  sim.zoneEntities = [];
  const ceiling = Number(fd.maxAltitude) || 120;
  const displayTop = Math.max(300, ceiling * 2);
  const entered = {};
  if (sim.flightReportData) {
    sim.flightReportData.zones.forEach((r) => {
      if (r.status === 'ENTERED') entered[r.idx] = true;
    });
  }
  const HR = Cesium.HeightReference;
  sim.nearbyZones.forEach((z, idx) => {
    const b = Zones.band(z.attrs || {});
    const lowerAbs = b.lowerRef === 'AMSL',
      upperAbs = b.upperRef === 'AMSL';
    const low = b.lower === null ? 0 : b.lower;
    const base = lowerAbs ? low + Zones.GEOID_UNDULATION : low;
    const topVal = b.upper === null ? displayTop : b.upper;
    const top = b.upper !== null && upperAbs ? topVal + Zones.GEOID_UNDULATION : topVal;
    const topAbs = b.upper !== null && upperAbs;
    const color = Cesium.Color.fromCssColorString(ZONE_COLORS[z.tag.rank] || ZONE_COLORS[1]);
    const strong = !!entered[idx];
    polygonsOf(z.geometry).forEach((poly) => {
      try {
        const rings = poly.map((ring) => {
          const flat = [];
          ring.forEach((pt) => {
            flat.push(pt[0], pt[1]);
          });
          return Cesium.Cartesian3.fromDegreesArray(flat);
        });
        const hierarchy = new Cesium.PolygonHierarchy(
          rings[0],
          rings.slice(1).map((r) => {
            return new Cesium.PolygonHierarchy(r);
          })
        );
        sim.zoneEntities.push(
          viewer.entities.add({
            name: z.name,
            polygon: {
              hierarchy,
              height: base,
              heightReference: lowerAbs ? HR.NONE : HR.RELATIVE_TO_GROUND,
              extrudedHeight: top,
              extrudedHeightReference: topAbs ? HR.NONE : HR.RELATIVE_TO_GROUND,
              closeTop: true,
              closeBottom: false,
              material: color.withAlpha(strong ? 0.13 : 0.05)
            }
          })
        );
      } catch (e) {
        console.warn('Zone volume skipped', z.name, e);
      }
    });
  });
}
export function toggleZones() {
  const btn = document.getElementById('btnZones');
  const show = !btn.classList.contains('off');
  btn.classList.toggle('off', show);
  sim.zoneEntities.forEach((e) => {
    e.show = !show;
  });
}
