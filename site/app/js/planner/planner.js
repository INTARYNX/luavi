import * as OperationsUI from '../operations/ui.js';
import * as Category from './category.js';
import * as Deliverables from './deliverables.js';
import { bindActions } from '../shared/actions.js';
import * as DataPanel from './data-panel.js';
import * as I18n from '../shared/i18n.js';
import * as Zones from '../shared/zones.js';

const C = '#a8c8e0';
const CORAL = '#e8694a';
const WARN = '#e8a04a';

const IS_MOBILE = window.matchMedia('(max-width: 900px)').matches;
const CLOSE_PX = IS_MOBILE ? 30 : 18;

/* ─── Map setup ──────────────────────────────── */
const map = L.map('mapid', {
  doubleClickZoom: false,
  zoomControl: true,
  tap: true,
  tapTolerance: 20
}).setView([46.948, 7.4474], 13); // Bern default

// Try geolocation — if user is in Switzerland, recenter on them
if (navigator.geolocation) {
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      const lat = pos.coords.latitude;
      const lng = pos.coords.longitude;
      if (lat >= 45.8 && lat <= 47.85 && lng >= 5.95 && lng <= 10.5) {
        map.setView([lat, lng], 14);
      }
    },
    () => {},
    { timeout: 5000 }
  );
}

const osm = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
  attribution: '&copy; OpenStreetMap'
});
const droneZones = L.tileLayer(
  'https://wmts.geo.admin.ch/1.0.0/ch.bazl.einschraenkungen-drohnen/default/current/3857/{z}/{x}/{y}.png',
  { attribution: 'swisstopo', opacity: 0.7, maxZoom: 18 }
);
const cantons = L.tileLayer(
  'https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.swissboundaries3d-kanton-flaeche.fill/default/current/3857/{z}/{x}/{y}.png',
  { attribution: 'swisstopo', opacity: 0.4, maxZoom: 18 }
);

osm.addTo(map);
droneZones.addTo(map);
L.control.layers({ OpenStreetMap: osm }, { 'No-Fly Zones (CH)': droneZones, Cantons: cantons }).addTo(map);

const drawnLayer = L.featureGroup().addTo(map);
const bufferLayer = L.featureGroup().addTo(map);
const takeoffLayer = L.featureGroup().addTo(map);
const previewLayer = L.featureGroup().addTo(map);

let state = { coords: null, shape: null, centroid: null };
let mode = null;
let pts = [];
let previewLine = null;
let firstPointMarker = null;
let lastClickTime = 0;
let lastClickLatLng = null;

const takeoffIcon = L.divIcon({
  html:
    '<svg viewBox="0 0 32 32" width="30" height="30" xmlns="http://www.w3.org/2000/svg">' +
    '<circle cx="16" cy="16" r="14" fill="#e8694a" fill-opacity="0.3"/>' +
    '<circle cx="16" cy="16" r="9" fill="#e8694a" stroke="#e0f4f7" stroke-width="2"/>' +
    '<circle cx="16" cy="16" r="3" fill="#e0f4f7"/>' +
    '</svg>',
  iconSize: [30, 30],
  iconAnchor: [15, 15],
  className: ''
});

document.getElementById('flightType').addEventListener('change', function () {
  const ft = this.value;
  document.getElementById('btn-polyline').style.display = ft === 'Path' ? '' : 'none';
  document.getElementById('btn-polygon').style.display = ft === 'Path' ? 'none' : '';
  document.getElementById('btn-circle').style.display = ft === 'Area' ? '' : 'none';
  stopMode();
});

/* ─── Drawing modes ──────────────────────────── */
function startMode(m) {
  if (mode === m) {
    stopMode();
    setStatus(I18n.t('st.deselected'));
    return;
  }
  stopMode();
  mode = m;
  map.dragging.disable();
  document.getElementById('mapid').classList.remove('panning');
  document.querySelectorAll('.btn-tool').forEach((b) => {
    b.classList.remove('active');
  });
  const btnId = m === 'polyline' ? 'btn-polyline' : m === 'takeoff' ? 'btn-takeoff' : 'btn-' + m;
  document.getElementById(btnId).classList.add('active');

  const msgs = {
    polygon: I18n.t('st.polygon'),
    polyline: I18n.t('st.polyline'),
    circle: I18n.t('st.circle'),
    takeoff: I18n.t('st.takeoff')
  };
  setStatus(msgs[m]);

  if (IS_MOBILE) {
    document.getElementById('sidebar').classList.add('collapsed');
    const hint = document.getElementById('mapHint');
    hint.textContent = msgs[m];
    hint.classList.add('show');
  }

  if (m === 'circle') {
    if (IS_MOBILE) map.on('click', onCircleTapStart);
    else map.on('mousedown', onCircleStart);
  } else {
    map.on('click', onMapClick);
    map.on('dblclick', onMapDblClick);
    if (!IS_MOBILE) map.on('mousemove', onMapMove);
  }
}

function stopMode() {
  mode = null;
  pts = [];
  previewLayer.clearLayers();
  previewLine = null;
  firstPointMarker = null;
  circleStart = null;
  if (circlePreview) {
    previewLayer.removeLayer(circlePreview);
    circlePreview = null;
  }
  map.off('click', onMapClick);
  map.off('dblclick', onMapDblClick);
  map.off('mousemove', onMapMove);
  map.off('mousedown', onCircleStart);
  map.off('mousemove', onCircleDrag);
  map.off('mouseup', onCircleEnd);
  map.off('click', onCircleTapStart);
  map.off('click', onCircleTapEnd);
  map.dragging.enable();
  document.getElementById('mapid').classList.add('panning');
  document.querySelectorAll('.btn-tool').forEach((b) => {
    b.classList.remove('active');
  });
  const hint = document.getElementById('mapHint');
  if (hint) hint.classList.remove('show');
}

function onMapClick(e) {
  if (mode === 'takeoff') {
    placeTakeoff(e.latlng);
    return;
  }
  if (mode !== 'polygon' && mode !== 'polyline') return;

  // Manual double-click detection
  const now = Date.now();
  if (lastClickLatLng && now - lastClickTime < 350) {
    const prevPx = map.latLngToContainerPoint(lastClickLatLng);
    const curPx = map.latLngToContainerPoint(e.latlng);
    const dx = prevPx.x - curPx.x,
      dy = prevPx.y - curPx.y;
    if (Math.sqrt(dx * dx + dy * dy) < CLOSE_PX) {
      if (pts.length > 0) {
        pts.pop();
        const layers = previewLayer.getLayers();
        for (let i = layers.length - 1; i >= 0; i--) {
          if (layers[i] instanceof L.CircleMarker) {
            previewLayer.removeLayer(layers[i]);
            break;
          }
        }
      }
      if (mode === 'polygon' && pts.length >= 3) {
        finalizePolygon();
        return;
      }
      if (mode === 'polyline' && pts.length >= 2) {
        finalizePolyline();
        return;
      }
    }
  }

  // Close-by-tap on first point
  if (pts.length >= (mode === 'polygon' ? 3 : 2)) {
    const firstPx = map.latLngToContainerPoint(pts[0]);
    const clickPx = map.latLngToContainerPoint(e.latlng);
    const fdx = firstPx.x - clickPx.x,
      fdy = firstPx.y - clickPx.y;
    if (Math.sqrt(fdx * fdx + fdy * fdy) < CLOSE_PX) {
      if (mode === 'polygon') finalizePolygon();
      else finalizePolyline();
      return;
    }
  }

  pts.push(e.latlng);
  const isFirst = pts.length === 1;
  const marker = L.circleMarker(e.latlng, {
    radius: isFirst ? 8 : 5,
    color: isFirst ? CORAL : C,
    fillColor: isFirst ? CORAL : C,
    fillOpacity: 1,
    weight: 2
  });
  previewLayer.addLayer(marker);
  if (isFirst) firstPointMarker = marker;

  lastClickTime = now;
  lastClickLatLng = e.latlng;
  updatePreviewLine();
}

function onMapMove(e) {
  if (pts.length) updatePreviewLine(e.latlng);
  if (firstPointMarker && pts.length >= (mode === 'polygon' ? 3 : 2)) {
    const firstPx = map.latLngToContainerPoint(pts[0]);
    const curPx = map.latLngToContainerPoint(e.latlng);
    const dx = firstPx.x - curPx.x,
      dy = firstPx.y - curPx.y;
    const near = Math.sqrt(dx * dx + dy * dy) < CLOSE_PX;
    firstPointMarker.setStyle({
      radius: near ? 12 : 8,
      color: near ? '#ffffff' : CORAL,
      fillColor: CORAL,
      weight: near ? 3 : 2
    });
  }
}

function updatePreviewLine(cursor) {
  if (previewLine) previewLayer.removeLayer(previewLine);
  const lls = cursor ? pts.concat([cursor]) : pts.slice();
  if (mode === 'polygon' && lls.length > 1) lls.push(lls[0]);
  if (lls.length < 2) return;
  previewLine = L.polyline(lls, { color: C, weight: 2, dashArray: '6,4' });
  previewLayer.addLayer(previewLine);
}

function onMapDblClick() {
  if (mode === 'polygon' && pts.length >= 3) finalizePolygon();
  else if (mode === 'polyline' && pts.length >= 2) finalizePolyline();
}

function finalizePolygon() {
  const coords = pts.map((ll) => {
    return [ll.lng, ll.lat];
  });
  coords.push(coords[0]);
  stopMode();
  applyShape('Polygon', coords);
}

function finalizePolyline() {
  const coords = pts.map((ll) => {
    return [ll.lng, ll.lat];
  });
  stopMode();
  applyShape('Line', coords);
}

/* ─── Circle drawing ─────────────────────────── */
let circleStart = null,
  circlePreview = null;

function onCircleStart(e) {
  circleStart = e.latlng;
  map.on('mousemove', onCircleDrag);
  map.on('mouseup', onCircleEnd);
}
function onCircleDrag(e) {
  if (!circleStart) return;
  const r = circleStart.distanceTo(e.latlng);
  if (circlePreview) previewLayer.removeLayer(circlePreview);
  circlePreview = L.circle(circleStart, { radius: r, color: C, fillColor: C, fillOpacity: 0.2, weight: 2 });
  previewLayer.addLayer(circlePreview);
}
function onCircleEnd(e) {
  map.off('mousemove', onCircleDrag);
  map.off('mouseup', onCircleEnd);
  if (!circleStart) return;
  const r = circleStart.distanceTo(e.latlng);
  if (r < 10) {
    circleStart = null;
    return;
  }
  const coords = circleToCoords(circleStart, r, 64);
  circleStart = null;
  stopMode();
  applyShape('Circle', coords);
}

function onCircleTapStart(e) {
  circleStart = e.latlng;
  L.circleMarker(e.latlng, { radius: 6, color: CORAL, fillColor: CORAL, fillOpacity: 1 }).addTo(previewLayer);
  setStatus(I18n.t('st.radius'));
  map.off('click', onCircleTapStart);
  map.on('click', onCircleTapEnd);
}
function onCircleTapEnd(e) {
  if (!circleStart) return;
  const r = circleStart.distanceTo(e.latlng);
  if (r < 10) {
    setStatus(I18n.t('st.tooSmall'));
    return;
  }
  const coords = circleToCoords(circleStart, r, 64);
  circleStart = null;
  stopMode();
  applyShape('Circle', coords);
}

function circleToCoords(center, radius, steps) {
  const c = [];
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * 2 * Math.PI;
    const lat = center.lat + (radius * Math.cos(a)) / 111320;
    const lng = center.lng + (radius * Math.sin(a)) / (111320 * Math.cos((center.lat * Math.PI) / 180));
    c.push([lng, lat]);
  }
  c.push(c[0]);
  return c;
}

function placeTakeoff(latlng) {
  if (!state.coords) return;
  const pt = turf.point([latlng.lng, latlng.lat]);
  const ring = state.shape === 'Line' ? [state.coords.concat([state.coords[0]])] : [state.coords];
  const poly = turf.polygon(ring);
  if (turf.booleanPointInPolygon(pt, poly)) {
    takeoffLayer.clearLayers();
    L.marker(latlng, { icon: takeoffIcon, title: 'Takeoff point' }).addTo(takeoffLayer);
    state.centroid = [latlng.lng, latlng.lat];
    stopMode();
    setStatus(I18n.t('st.takeoffSet'));
  } else {
    setStatus(I18n.t('st.takeoffOut'));
  }
}

/* ─── Apply / clear shape ────────────────────── */
function applyShape(shape, coords) {
  drawnLayer.clearLayers();
  bufferLayer.clearLayers();
  takeoffLayer.clearLayers();

  state.coords = coords;
  state.shape = shape;

  if (shape === 'Line') {
    L.polyline(
      coords.map((c) => {
        return [c[1], c[0]];
      }),
      { color: C, weight: 4, opacity: 0.9 }
    ).addTo(drawnLayer);
    state.centroid = coords[0];
  } else {
    L.polygon(
      coords.map((c) => {
        return [c[1], c[0]];
      }),
      { color: C, fillColor: C, fillOpacity: 0.18, weight: 3 }
    ).addTo(drawnLayer);

    const ring = [coords];
    const tPoly = turf.polygon(ring);
    let c = turf.centroid(tPoly);
    if (!turf.booleanPointInPolygon(c.geometry.coordinates, tPoly))
      c = turf.nearest(c.geometry.coordinates, turf.explode(tPoly));
    state.centroid = c.geometry.coordinates;
  }

  L.marker([state.centroid[1], state.centroid[0]], {
    icon: takeoffIcon,
    title: shape === 'Line' ? 'Takeoff (start)' : 'Takeoff (auto)'
  }).addTo(takeoffLayer);

  document.getElementById('btn-takeoff').disabled = shape === 'Line';
  document.getElementById('btnSave').disabled = false;
  setMissionButtons(true);
  document.getElementById('btnSaveLocal').disabled = false;
  document.getElementById('btnOperations').disabled = false;
  document.getElementById('btnPreview').disabled = false;
  document.getElementById('btnFlight').disabled = false;
  document.getElementById('btnFree').disabled = !(state.shape && state.shape !== 'Line');

  drawBuffers();
  map.fitBounds(drawnLayer.getBounds(), { padding: [60, 60] });
  setStatus(I18n.t('st.analyzing'));

  updateAnalysisPanel();
  runAirspaceCheck();
}

function drawBuffers() {
  if (!state.coords) return;
  bufferLayer.clearLayers();
  const cb = parseInt(document.getElementById('contBuf').value) || 0;
  const gb = parseInt(document.getElementById('grndBuf').value) || 0;

  function makeBuffer(dist, color) {
    let geom;
    if (state.shape === 'Line') {
      geom = turf.buffer(turf.lineString(state.coords), dist, { units: 'meters' });
    } else {
      geom = turf.buffer(turf.polygon([state.coords]), dist, { units: 'meters' });
    }
    if (!geom) return;
    const ring = geom.geometry.coordinates[0];
    L.polygon(
      ring.map((c) => {
        return [c[1], c[0]];
      }),
      { color, fillColor: color, fillOpacity: 0.12, weight: 2, dashArray: '4,4' }
    ).addTo(bufferLayer);
  }

  if (cb > 0) makeBuffer(cb, WARN);
  if (gb > 0) makeBuffer(cb + gb, CORAL);
}

function onParamChange() {
  drawBuffers();
  updateAnalysisPanel();
  if (lastZones) {
    renderZones(lastZones.features, lastZones.failed);
    updateZoneStatus();
  }
  // the contingency buffer changes the scanned volume: scan again (debounced)
  if (state.coords && contingencyBuffer() !== lastScanCb) {
    clearTimeout(rescanTimer);
    rescanTimer = setTimeout(runAirspaceCheck, 500);
  }
}

function clearAll() {
  stopMode();
  drawnLayer.clearLayers();
  bufferLayer.clearLayers();
  takeoffLayer.clearLayers();
  state = { coords: null, shape: null, centroid: null };
  document.getElementById('btnSave').disabled = true;
  setMissionButtons(false);
  document.getElementById('btnSaveLocal').disabled = true;
  document.getElementById('btnOperations').disabled = true;
  document.getElementById('btn-takeoff').disabled = true;
  document.getElementById('btnPreview').disabled = true;
  document.getElementById('btnFlight').disabled = true;
  document.getElementById('btnFree').disabled = true;
  resetAnalysisPanel();
  setStatus(I18n.t('st.cleared'));
}

function saveData() {
  const data = getFlightData();
  data.maxAltitude = String(data.maxAltitude);
  data.contingencyBuffer = String(data.contingencyBuffer);
  data.groundRiskBuffer = String(data.groundRiskBuffer);
  data.lineSpacing = String(data.lineSpacing);
  data.windSpeed = String(data.windSpeed);
  data.windFrom = String(data.windFrom);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  a.download = 'luavi_mission.json';
  a.click();
}

function setMissionButtons(on) {
  Array.prototype.forEach.call(document.querySelectorAll('.needs-mission'), (b) => {
    b.disabled = !on;
  });
}

function setStatus(msg) {
  document.getElementById('statusbar').textContent = msg;
}

function getFlightData() {
  return {
    shape: state.shape,
    flightType: document.getElementById('flightType').value,
    droneClass: document.getElementById('droneClass').value,
    coordinates: state.coords,
    centroid: state.centroid,
    maxAltitude: parseInt(document.getElementById('maxAlt').value) || 120,
    contingencyBuffer: parseInt(document.getElementById('contBuf').value) || 0,
    groundRiskBuffer: parseInt(document.getElementById('grndBuf').value) || 0,
    pattern: document.getElementById('pattern').value,
    lineSpacing: Math.max(5, parseInt(document.getElementById('lineSpacing').value) || 40),
    windSpeed: Math.max(0, parseFloat(document.getElementById('windSpeed').value) || 0),
    windFrom: (((parseFloat(document.getElementById('windFrom').value) || 0) % 360) + 360) % 360,
    bvlos: document.getElementById('sight').value === 'bvlos',
    assembly: document.getElementById('assembly').value,
    overPeople: document.getElementById('assembly').value === 'yes',
    builtUp: document.getElementById('builtUp').value
  };
}

/* ─── Preview modal ──────────────────────────── */
function showPreview(file, free) {
  const overlay = document.getElementById('previewOverlay');
  overlay.classList.add('open');
  const title = document.getElementById('modalTitle');
  if (file && file.indexOf('simulator') === 0) {
    title.textContent = I18n.t(free ? 'b.free' : 'b.sim');
  } else {
    title.textContent = I18n.t('b.volume');
  }
  const iframe = document.getElementById('previewFrame');
  const data = getFlightData();
  if (free) {
    data.flightType = 'Area';
    data.freeFlight = true;
  }
  iframe.onload = function () {
    iframe.contentWindow.postMessage({ type: 'flightData', payload: data }, '*');
    // Hand keyboard focus to the simulator so flight controls respond at once.
    try {
      iframe.contentWindow.focus();
    } catch (e) {}
  };
  iframe.src = file || 'volume.html';
}

function closePreview() {
  document.getElementById('previewOverlay').classList.remove('open');
  document.getElementById('previewFrame').src = 'about:blank';
}

/* ─── Analysis panel ─────────────────────────── */
function resetAnalysisPanel() {
  lastZones = null;
  document.getElementById('apBadge').className = 'badge badge-idle';
  document.getElementById('apBadge').textContent = I18n.t('z.idle');
  renderVerdict(null);
  document.getElementById('euCat').textContent = '—';
  document.getElementById('apAlt').textContent = '—';
  document.getElementById('apArea').textContent = '—';
  document.getElementById('apPerim').textContent = '—';
  document.getElementById('zoneList').innerHTML = '<p class="muted">' + I18n.t('ap.draw') + '</p>';
  document.getElementById('complianceList').innerHTML = '<p class="muted">—</p>';
}

function updateAnalysisPanel() {
  if (!state.coords) return;
  const d = getFlightData();
  document.getElementById('apAlt').textContent = d.maxAltitude + ' m AGL';

  try {
    if (state.shape === 'Line') {
      const line = turf.lineString(state.coords);
      const len = turf.length(line, { units: 'kilometers' });
      document.getElementById('apArea').textContent = (len * 1000).toFixed(0) + ' m';
      document.getElementById('apPerim').textContent = '—';
    } else {
      const poly = turf.polygon([state.coords]);
      const area = turf.area(poly);
      const per = turf.length(turf.polygonToLine(poly), { units: 'meters' });
      document.getElementById('apArea').textContent =
        area > 10000 ? (area / 10000).toFixed(2) + ' ha' : area.toFixed(0) + ' m²';
      document.getElementById('apPerim').textContent = per.toFixed(0) + ' m';
    }
  } catch (e) {}

  evaluateCompliance(d);
}

function evaluateCompliance(d) {
  const a = Category.assess(d);
  document.getElementById('euCat').textContent = a.sub ? I18n.t('ap.open') + ' · ' + a.sub : '—';
  document.getElementById('complianceList').innerHTML = a.items
    .map((it) => {
      const icon = it.s === 'ok' ? '✓' : it.s === 'warn' ? '!' : '✗';
      return (
        '<div class="compl-item">' +
        '<div class="compl-icon ' +
        it.s +
        '" aria-hidden="true">' +
        icon +
        '</div>' +
        '<div class="compl-text">' +
        escapeHtml(I18n.t(it.key, it.params)) +
        '</div>' +
        '</div>'
      );
    })
    .join('');
  renderVerdict(a);
}

/* The last airspace scan, reduced to what the verdict needs. */
function scanSummary() {
  if (!lastZones) return { done: false, noFly: false, needsAuth: false, failed: false, covered: true };
  const ranks = lastZones.features.filter(isReachable).map((f) => {
    return Zones.tag(Zones.attrs(f), f.__layer.severity).rank;
  });
  return {
    done: true,
    noFly: ranks.some((r) => {
      return r >= 3;
    }),
    needsAuth: ranks.some((r) => {
      return r === 2;
    }),
    failed: lastZones.failed.length > 0,
    covered: (lastZones.coverage || 'full') === 'full'
  };
}

function renderVerdict(assessment) {
  const box = document.getElementById('verdict');
  if (!box) return;
  if (!assessment) {
    box.hidden = true;
    box.innerHTML = '';
    updateSteps(null);
    return;
  }
  const v = Category.verdict(assessment, scanSummary());
  box.hidden = false;
  box.className = 'verdict verdict-' + v;
  box.innerHTML =
    '<strong>' +
    I18n.t('v.' + v) +
    '</strong><span>' +
    I18n.t('v.' + v + '.sub') +
    '</span>' +
    (lastZones && lastZones.at
      ? '<small>' + I18n.t('ap.checkedAt', { when: lastZones.at.toLocaleString(I18n.lang + '-CH') }) + '</small>'
      : '');
  updateSteps(v);
}

/* The five-step guide: draw → check → authorise → fly → log. */
function updateSteps(verdict) {
  const current = !state.coords ? 0 : !lastZones ? 1 : verdict === 'ok' ? 3 : 2;
  Array.prototype.forEach.call(document.querySelectorAll('#steps li'), (li, i) => {
    li.className = i < current ? 'done' : i === current ? 'current' : '';
    if (i === current) li.setAttribute('aria-current', 'step');
    else li.removeAttribute('aria-current');
  });
}

/* ─── Airspace check (swisstopo identify) ────── */
/* The layer list, name extraction, altitude bands and classification live in
   zones.js, shared with the flight simulator so both apply the same rules. */
const ZONE_LAYERS = Zones.LAYERS;
let lastScanCb = 0; // contingency buffer (m) the last scan was run with
let scanToken = 0; // drops the answer of a scan superseded by a newer one
let rescanTimer = null;
let lastZones = null; // { features, failed } of the last scan, re-rendered when the ceiling changes

function runAirspaceCheck() {
  if (!state.coords) return;
  lastZones = null;
  const listEl = document.getElementById('zoneList');
  const badge = document.getElementById('apBadge');
  badge.className = 'badge badge-loading';
  badge.textContent = I18n.t('z.scanning');
  listEl.innerHTML = '<p class="muted"><span class="spinner"></span> ' + I18n.t('z.querying') + '</p>';

  const bbox = computeBBox();
  const token = ++scanToken;
  lastScanCb = contingencyBuffer();
  const coverage = Zones.coverage(state.coords).catch(() => {
    return 'unknown';
  });

  Promise.all(
    ZONE_LAYERS.map((l) => {
      return queryLayer(l, bbox).then(
        (features) => {
          return { layer: l, features, error: null };
        },
        (err) => {
          return { layer: l, features: [], error: err.message };
        }
      );
    })
  )
    .then((results) => {
      return coverage.then((cov) => {
        return { results, coverage: cov };
      });
    })
    .then((scan) => {
      if (token !== scanToken) return; // a newer scan is running
      const results = scan.results;
      const allFeatures = [];
      const failed = [];
      results.forEach((r) => {
        if (r.error) {
          failed.push(r);
          return;
        }
        r.features.forEach((f) => {
          f.__layer = r.layer;
          allFeatures.push(f);
        });
      });
      const deduped = dedupeFeatures(allFeatures);
      lastZones = { features: deduped, failed, coverage: scan.coverage, at: new Date() };
      renderZones(deduped, failed);
      updateZoneStatus();
      evaluateCompliance(getFlightData());
    })
    .catch((err) => {
      if (token !== scanToken) return;
      listEl.innerHTML = '<p class="muted">⚠ ' + escapeHtml(I18n.t('z.failed', { err: err.message })) + '</p>';
      badge.className = 'badge badge-danger';
      badge.textContent = I18n.t('z.unavailable');
    });
}

/* Status-bar summary of the last scan — also refreshed when the ceiling changes. */
function updateZoneStatus() {
  if (!lastZones) return;
  const deduped = lastZones.features,
    failed = lastZones.failed;
  const reachable = deduped.filter(isReachable).length;
  const n = ZONE_LAYERS.length;
  if (reachable) {
    setStatus(
      I18n.t('st.found', { n: reachable }) +
        (deduped.length > reachable ? ' · ' + I18n.t('st.above', { n: deduped.length - reachable }) : '') +
        (failed.length ? ' · ' + I18n.t('st.unreach', { n: failed.length }) : '')
    );
  } else if (lastZones.coverage && lastZones.coverage !== 'full') {
    setStatus(I18n.t('st.nodata'));
  } else if (deduped.length && !failed.length) {
    setStatus(I18n.t('st.higher', { n: deduped.length }));
  } else if (failed.length) {
    setStatus(I18n.t('st.partial', { n: failed.length, total: n }));
  } else {
    setStatus(I18n.t('st.norestriction'));
  }
}

function computeBBox() {
  const coords = state.coords;
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  coords.forEach((p) => {
    if (p[0] < minX) minX = p[0];
    if (p[1] < minY) minY = p[1];
    if (p[0] > maxX) maxX = p[0];
    if (p[1] > maxY) maxY = p[1];
  });
  return [minX, minY, maxX, maxY];
}

/* Contingency buffer (m) from the parameters panel. */
function contingencyBuffer() {
  return parseInt(document.getElementById('contBuf').value) || 0;
}

/* Geometry sent to swisstopo: the drawn shape widened by the contingency
   buffer — the buffer is part of the operational volume, so a zone that only
   touches it still matters. Falls back to the bare shape if buffering fails. */
function scanGeometry() {
  const cb = contingencyBuffer();
  if (cb > 0) {
    try {
      const base = state.shape === 'Line' ? turf.lineString(state.coords) : turf.polygon([state.coords]);
      const buf = turf.buffer(base, cb, { units: 'meters' });
      if (buf && buf.geometry.type === 'Polygon') {
        return {
          type: 'esriGeometryPolygon',
          str: JSON.stringify({ rings: buf.geometry.coordinates, spatialReference: { wkid: 4326 } })
        };
      }
    } catch (e) {
      /* use the bare shape */
    }
  }
  if (state.shape === 'Line') {
    return {
      type: 'esriGeometryPolyline',
      str: JSON.stringify({ paths: [state.coords], spatialReference: { wkid: 4326 } })
    };
  }
  return {
    type: 'esriGeometryPolygon',
    str: JSON.stringify({ rings: [state.coords], spatialReference: { wkid: 4326 } })
  };
}

function queryLayer(layer, bbox) {
  const pad = 0.001 + contingencyBuffer() / 111320;
  const extent = [bbox[0] - pad, bbox[1] - pad, bbox[2] + pad, bbox[3] + pad];
  const g = scanGeometry();
  return Zones.identify(layer, g.type, g.str, extent, false);
}

function dedupeFeatures(features) {
  const seen = {};
  const out = [];
  features.forEach((f) => {
    const name = Zones.extractName(f, f.__layer);
    const key = (f.layerBodId || '') + '::' + name;
    if (!seen[key]) {
      seen[key] = true;
      out.push(f);
    }
  });
  return out;
}

function extractDescription(f) {
  const a = f.attributes || f.properties || {};
  const parts = [];
  const restriction = a['zone_restriction_' + I18n.lang] || a.zone_restriction_en || a.zone_restriction_de;
  if (restriction) parts.push(restriction);
  if (a.zone_reason_id) {
    parts.push(I18n.t('z.reason') + String(a.zone_reason_id).replace(/_/g, ' ').toLowerCase());
  }
  const band = Zones.bandLabel(a);
  if (band) parts.push(band);
  if (a.icao) parts.push('ICAO ' + a.icao);
  if (a.elevation !== undefined && a.elevation !== null && a.elevation !== '') {
    parts.push('Elev. ' + Math.round(a.elevation) + ' m');
  }
  if (a.fackind_text_de) parts.push(a.fackind_text_de);
  if (a.schutzkategorie_de) parts.push(a.schutzkategorie_de);
  if (a.typ) parts.push(String(a.typ).replace(/_/g, ' ').toLowerCase());
  if (a.kategorie) parts.push('Category ' + a.kategorie);
  return parts.join(' · ');
}

/* Planned ceiling (m AGL) from the parameters panel. */
function plannedCeiling() {
  return parseInt(document.getElementById('maxAlt').value) || 120;
}

/* Can the flight, at its planned ceiling, ever reach this zone? A CTR from
   120 m AGL is irrelevant to a 100 m flight. */
function isReachable(f) {
  return Zones.reachableUpTo(Zones.attrs(f), plannedCeiling());
}

function renderZones(features, failed) {
  failed = failed || [];
  const listEl = document.getElementById('zoneList');
  const badge = document.getElementById('apBadge');
  const failedNames = failed.map((f) => {
    return f.layer.label;
  });
  const ceiling = plannedCeiling();
  let html = '';

  // Zones the flight can reach at its ceiling bind the mission; the others
  // (e.g. a CTR from 120 m AGL for a 100 m flight) are listed for information.
  const reachable = features.filter(isReachable);
  const above = features.filter((f) => {
    return !isReachable(f);
  });

  const coverage = (lastZones && lastZones.coverage) || 'full';
  const outside = coverage !== 'full';
  const box = function (cls, title, tagCls, tag, text) {
    return (
      '<div class="zone-item ' +
      cls +
      '"><div class="zt">' +
      title +
      ' <span class="zone-tag ' +
      tagCls +
      '">' +
      tag +
      '</span></div><div class="zd">' +
      text +
      '</div></div>'
    );
  };
  const unread = I18n.t('z.incompleteTxt', {
    n: failed.length,
    total: ZONE_LAYERS.length,
    names: escapeHtml(failedNames.join(', '))
  });
  if (outside) {
    html += box(
      'zone-warn',
      I18n.t(coverage === 'none' ? 'z.outside' : coverage === 'partial' ? 'z.partlyOutside' : 'z.unverified'),
      'tag-warn',
      I18n.t('z.noDataTag'),
      I18n.t(coverage === 'unknown' ? 'z.unknownCov' : 'z.noCov')
    );
  }

  if (!reachable.length) {
    if (outside && !failed.length) {
      badge.className = 'badge badge-warn';
      badge.textContent = I18n.t('z.nodata');
    } else if (failed.length) {
      badge.className = 'badge badge-warn';
      badge.textContent = I18n.t('z.partial');
      html += box('zone-warn', I18n.t('z.incomplete'), 'tag-warn', I18n.t('z.partial'), unread);
    } else {
      badge.className = 'badge badge-ok';
      badge.textContent = I18n.t('z.clear');
      html += box(
        'zone-ok',
        I18n.t('z.none'),
        'tag-ok',
        I18n.t('z.clear'),
        I18n.t(above.length ? 'z.noneAbove' : 'z.noneTxt', { total: ZONE_LAYERS.length, n: above.length, alt: ceiling })
      );
    }
  } else {
    const hasDanger = reachable.some((f) => {
      return f.__layer.severity === 'danger';
    });
    badge.className = 'badge ' + (hasDanger ? 'badge-danger' : 'badge-warn');
    badge.textContent = I18n.t(hasDanger ? 'z.restricted' : 'z.caution');
  }

  const MAX_SHOWN = 15;
  function item(f, notReached) {
    const sev = f.__layer.severity;
    const cls = notReached ? 'zone-na' : sev === 'danger' ? 'zone-danger' : '';
    const tag = notReached ? { label: I18n.t('z.above'), cls: 'tag-na' } : Zones.tag(Zones.attrs(f), sev);
    const desc = extractDescription(f);
    const auth = Zones.authContact(Zones.attrs(f));
    let out =
      '<div class="zone-item ' +
      cls +
      '">' +
      '<div class="zt">' +
      escapeHtml(Zones.extractName(f, f.__layer)) +
      '<span class="zone-tag ' +
      tag.cls +
      '">' +
      tag.label +
      '</span></div>' +
      '<div class="zd"><strong>' +
      escapeHtml(f.__layer.label) +
      '</strong>' +
      (desc ? ' · ' + escapeHtml(desc) : '') +
      '</div>';
    if (auth && !notReached) {
      out +=
        '<div class="zc">' +
        I18n.t('z.auth') +
        escapeHtml(auth.name) +
        (auth.service ? ' (' + escapeHtml(auth.service) + ')' : '') +
        (auth.email ? ' · ' + escapeHtml(auth.email) : '') +
        (auth.phone ? ' · ' + escapeHtml(auth.phone) : '') +
        '</div>';
    }
    if (!notReached)
      out += '<button class="zone-req" data-zone="' + features.indexOf(f) + '">' + I18n.t('z.request') + '</button>';
    return out + '</div>';
  }

  html += reachable
    .slice(0, MAX_SHOWN)
    .map((f) => {
      return item(f, false);
    })
    .join('');
  if (reachable.length > MAX_SHOWN) {
    html +=
      '<div class="zone-item"><div class="zd">' +
      I18n.t('z.more', { n: reachable.length - MAX_SHOWN }) +
      '</div></div>';
  }
  if (above.length) {
    html +=
      '<div class="zone-sep">' +
      I18n.t('z.notReached', { alt: ceiling }) +
      '</div>' +
      above
        .slice(0, MAX_SHOWN)
        .map((f) => {
          return item(f, true);
        })
        .join('');
  }
  if (failed.length && reachable.length) {
    html += box('zone-warn', I18n.t('z.incomplete'), 'tag-warn', I18n.t('z.partial'), unread);
  }
  listEl.innerHTML = html;
  Array.prototype.forEach.call(listEl.querySelectorAll('.zone-req'), (b) => {
    b.onclick = function () {
      Deliverables.draftRequest(getFlightData(), features[+b.dataset.zone]);
    };
  });
}

function escapeHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/* ─── Disclaimer ─────────────────────────────── */
function checkDisclaimer() {
  if (!localStorage.getItem('lumi.disclaimer.ok')) {
    document.getElementById('disclaimerOverlay').classList.add('show');
  } else if (!localStorage.getItem('lumi.howto.seen')) {
    // First time after accepting disclaimer → show how-to
    openHowto();
  }
}
function acceptDisclaimer() {
  if (document.getElementById('discDontShow').checked) {
    localStorage.setItem('lumi.disclaimer.ok', '1');
  }
  document.getElementById('disclaimerOverlay').classList.remove('show');
  // After dismissing the disclaimer, show the how-to once
  if (!localStorage.getItem('lumi.howto.seen')) {
    setTimeout(openHowto, 200);
  }
}

/* ─── How-to overlay ─────────────────────────── */
function openHowto() {
  document.getElementById('howtoOverlay').classList.add('show');
}
function closeHowto() {
  document.getElementById('howtoOverlay').classList.remove('show');
  localStorage.setItem('lumi.howto.seen', '1');
}

/* ─── Saved missions ─────────────────────────── */
const MISSIONS_KEY = 'lumi.missions';

function getMissions() {
  try {
    return JSON.parse(localStorage.getItem(MISSIONS_KEY) || '[]');
  } catch (e) {
    return [];
  }
}
function setMissions(list) {
  localStorage.setItem(MISSIONS_KEY, JSON.stringify(list));
}

function saveMissionToLocal() {
  if (!state.coords) return;
  const name = prompt(I18n.t('q.name'), 'Mission ' + new Date().toLocaleDateString());
  if (!name) return;
  let missions = getMissions();
  missions.unshift({
    id: Date.now(),
    name,
    date: new Date().toISOString(),
    data: getFlightData()
  });
  if (missions.length > 20) missions = missions.slice(0, 20);
  setMissions(missions);
  renderMissions();
  setStatus(I18n.t('st.saved', { name }));
}

function loadMission(id) {
  const m = getMissions().find((x) => {
    return x.id === id;
  });
  if (!m) return;
  const d = m.data;
  document.getElementById('flightType').value = d.flightType || 'Area';
  document.getElementById('flightType').dispatchEvent(new Event('change'));
  document.getElementById('droneClass').value = d.droneClass || 'C2';
  document.getElementById('maxAlt').value = d.maxAltitude || 120;
  document.getElementById('contBuf').value = d.contingencyBuffer || 0;
  document.getElementById('grndBuf').value = d.groundRiskBuffer || 0;
  document.getElementById('pattern').value = d.pattern || 'perimeter'; // missions saved before the option flew the outline
  document.getElementById('lineSpacing').value = d.lineSpacing || 40;
  document.getElementById('windSpeed').value = d.windSpeed || 0;
  document.getElementById('windFrom').value = d.windFrom || 0;
  document.getElementById('sight').value = d.bvlos ? 'bvlos' : 'vlos';
  document.getElementById('assembly').value = d.assembly || 'unknown';
  document.getElementById('builtUp').value = d.builtUp || 'unknown';
  state.centroid = d.centroid;
  applyShape(d.shape, d.coordinates);
  setStatus(I18n.t('st.loaded', { name: m.name }));
}

function deleteMission(id, e) {
  if (e) e.stopPropagation();
  if (!confirm(I18n.t('q.delete'))) return;
  setMissions(
    getMissions().filter((x) => {
      return x.id !== id;
    })
  );
  renderMissions();
}

function renderMissions() {
  const missions = getMissions();
  const section = document.getElementById('missionsSection');
  const list = document.getElementById('missionsList');
  if (!missions.length) {
    section.style.display = 'none';
    return;
  }
  section.style.display = 'block';
  list.innerHTML = missions
    .map((m) => {
      const d = new Date(m.date);
      const ds = d.getDate() + '/' + (d.getMonth() + 1);
      return (
        '<div class="mission-item">' +
        '<span class="mission-name" data-action="loadMission" data-arg="' +
        m.id +
        '">' +
        escapeHtml(m.name) +
        '</span>' +
        '<span class="mission-date">' +
        ds +
        '</span>' +
        '<button class="mission-del" data-action="deleteMission" data-arg="' +
        m.id +
        '">×</button>' +
        '</div>'
      );
    })
    .join('');
}

/* ─── Sidebar toggles ────────────────────────── */
function toggleSidebar() {
  document.getElementById('sidebar').classList.toggle('collapsed');
}

function animateMapResize() {
  if (!map) return;
  const start = Date.now();
  const duration = 300;
  function tick() {
    map.invalidateSize({ animate: false, pan: false });
    if (Date.now() - start < duration) {
      requestAnimationFrame(tick);
    }
  }
  tick();
}

function toggleSidebarDesktop() {
  const s = document.getElementById('sidebar');
  const collapsed = s.dataset.collapsed === '1';
  if (collapsed) {
    s.style.width = '';
    s.dataset.collapsed = '0';
    document.body.classList.remove('sidebar-collapsed');
  } else {
    s.style.width = '0px';
    s.dataset.collapsed = '1';
    document.body.classList.add('sidebar-collapsed');
  }
  const c = document.getElementById('sidebarChevron');
  c.innerHTML = collapsed ? '<polyline points="15 18 9 12 15 6"/>' : '<polyline points="9 18 15 12 9 6"/>';
  animateMapResize();
}

function toggleAnalysisDesktop() {
  const a = document.getElementById('analysisPanel');
  const collapsed = a.dataset.collapsed === '1';
  if (collapsed) {
    a.style.width = '';
    a.dataset.collapsed = '0';
    document.body.classList.remove('analysis-collapsed');
  } else {
    a.style.width = '0px';
    a.dataset.collapsed = '1';
    document.body.classList.add('analysis-collapsed');
  }
  const c = document.getElementById('analysisChevron');
  c.innerHTML = collapsed ? '<polyline points="9 18 15 12 9 6"/>' : '<polyline points="15 18 9 12 15 6"/>';
  animateMapResize();
}

/* ─── Bottom sheet (mobile) ──────────────────── */
function setupBottomSheet() {
  const panel = document.getElementById('analysisPanel');
  const header = document.getElementById('apHeader');
  if (!IS_MOBILE) return;

  panel.classList.add('collapsed');
  let startY = 0,
    startTransform = 0,
    dragging = false;

  function getTransform() {
    const m = window.getComputedStyle(panel).transform;
    if (m === 'none') return 0;
    return parseFloat(m.split(',')[5]) || 0;
  }

  function onStart(e) {
    const y = e.touches ? e.touches[0].clientY : e.clientY;
    startY = y;
    startTransform = getTransform();
    dragging = true;
    panel.style.transition = 'none';
  }
  function onMove(e) {
    if (!dragging) return;
    const y = e.touches ? e.touches[0].clientY : e.clientY;
    const dy = y - startY;
    const maxClosed = panel.offsetHeight - 60;
    const newT = Math.max(0, Math.min(maxClosed, startTransform + dy));
    panel.style.transform = 'translateY(' + newT + 'px)';
  }
  function onEnd() {
    if (!dragging) return;
    dragging = false;
    panel.style.transition = '';
    const t = getTransform();
    const threshold = panel.offsetHeight / 2;
    panel.style.transform = '';
    if (t < threshold) panel.classList.add('open');
    else panel.classList.remove('open');
  }

  header.addEventListener('touchstart', onStart, { passive: true });
  header.addEventListener('touchmove', onMove, { passive: true });
  header.addEventListener('touchend', onEnd);
  header.addEventListener('mousedown', onStart);
  document.addEventListener('mousemove', onMove);
  document.addEventListener('mouseup', onEnd);

  header.addEventListener('click', () => {
    if (Math.abs(getTransform() - startTransform) < 5) {
      panel.classList.toggle('open');
    }
  });
}

/* ─── Operations ─────────────────────────────── */
/* Operations is a mode of this application, not a second app. It
   reads the mission drawn here, evaluates it against the obligations of
   the operator and books it. One volume, one map, one set of parameters.
   The planner keeps no copy of the operator state — it only reads what the
   operator published, so both screens stay consistent. */
function operatorRecord() {
  try {
    return JSON.parse(localStorage.getItem('luavi.operations.v1') || 'null');
  } catch (e) {
    return null;
  }
}

function renderOperatorInfo() {
  const section = document.getElementById('operationsSection');
  const box = document.getElementById('operationsInfo');
  if (!section || !box) return;
  const rec = operatorRecord();
  if (!rec || !rec.operator) {
    section.style.display = 'none';
    return;
  }
  section.style.display = 'block';
  const op = rec.operator.operatorNumber ? 'operator ' + rec.operator.operatorNumber : 'operator not registered';
  box.textContent = rec.operator.name + ' — ' + op;
}

/* The mode of the application: the flight planner or Operations. */
let operationsView = 'mission';

function setMode(mode) {
  const planner = document.getElementById('plannerRail');
  const rail = document.getElementById('side');
  const stage = document.getElementById('operationsStage');
  const btns = document.querySelectorAll('#modeSwitch .mode-btn');
  for (let i = 0; i < btns.length; i++) {
    btns[i].classList.toggle('is-active', btns[i].dataset.mode === mode);
  }
  if (planner) planner.hidden = mode !== 'plan';
  if (rail) rail.hidden = mode !== 'operations';
  if (stage) stage.hidden = mode !== 'operations';
  if (mode === 'operations') {
    if (IS_MOBILE) document.getElementById('sidebar').classList.add('collapsed');
    OperationsUI.open(operationsView);
  } else if (map) {
    setTimeout(() => {
      map.invalidateSize();
    }, 80);
  }
}

function bindModeSwitch() {
  const btns = document.querySelectorAll('#modeSwitch .mode-btn');
  for (let i = 0; i < btns.length; i++) {
    btns[i].onclick = function () {
      setMode(this.dataset.mode);
    };
  }
}

/* What the module reads from the planner: the mission, and the result of
   the airspace scan that goes with it. */
export const Luavi = {
  mission() {
    return state.coords ? getFlightData() : null;
  },
  zones() {
    return lastZones ? { features: lastZones.features, failed: lastZones.failed, coverage: lastZones.coverage } : null;
  },
  setMode,
  setWind(speed, direction) {
    document.getElementById('windSpeed').value = speed;
    document.getElementById('windFrom').value = Math.round(direction);
    onParamChange();
  },
  setDroneClass(cls) {
    document.getElementById('droneClass').value = cls;
    onParamChange();
  },
  setOperationsView(v) {
    operationsView = v;
  }
};

function bookOperationsSlot() {
  if (!state.coords) {
    setStatus(I18n.t('st.drawFirst'));
    return;
  }
  const d = new Date();
  const date = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  const payload = { mission: getFlightData(), date, hour: 9 };
  try {
    localStorage.setItem('luavi.operations.handoff', JSON.stringify(payload));
  } catch (e) {}
  operationsView = 'slots';
  setMode('operations');
  setStatus(I18n.t('st.handover'));
}

function openOperations() {
  operationsView = 'slots';
  setMode('operations');
}

/* ─── Init ───────────────────────────────────── */
I18n.apply();
document.getElementById('flightType').dispatchEvent(new Event('change'));
resetAnalysisPanel();
setStatus(I18n.t('st.begin'));
renderOperatorInfo();
bindModeSwitch();
if (window.location.hash === '#operations') setMode('operations');
setupBottomSheet();
checkDisclaimer();
renderMissions();

if (IS_MOBILE) {
  document.getElementById('sidebar').classList.add('collapsed');
}

// Auto-refresh Leaflet on window resize / orientation change
let _resizeTimer = null;
window.addEventListener('resize', () => {
  if (_resizeTimer) clearTimeout(_resizeTimer);
  _resizeTimer = setTimeout(() => {
    if (map) map.invalidateSize({ animate: false, pan: false });
  }, 100);
});
window.addEventListener('orientationchange', () => {
  setTimeout(() => {
    if (map) map.invalidateSize({ animate: false, pan: false });
  }, 300);
});
bindActions({
  setLanguage: (arg, element) => I18n.set(element.value),
  openHowto,
  toggleSidebar,
  onParamChange,
  clearAll,
  saveData,
  saveMissionToLocal,
  bookOperationsSlot,
  openOperations,
  runAirspaceCheck,
  toggleSidebarDesktop,
  toggleAnalysisDesktop,
  closePreview,
  acceptDisclaimer,
  closeHowto,
  openDataPanel: () => DataPanel.open(),
  startMode: (mode) => startMode(mode),
  showPreview: (file, element) => showPreview(file, element.hasAttribute('data-free')),
  loadMission: (id) => loadMission(Number(id)),
  deleteMission: (id) => deleteMission(Number(id))
});

export { map, IS_MOBILE, applyShape, showPreview };
