/* Free flight of an area mission: scene set-up, geofence and flown trail. */

import { sim } from './state.js';
import {
  fd,
  viewer,
  osmBuildingsTileset,
  DRONE_REST_OFFSET,
  horizontalDistance,
  getDroneModelUri,
  setWaitSub,
  setStatus
} from './simulator.js';
import {
  lockFreeCameraControls,
  applyFreeOrbitPose,
  initFreeCamera,
  bindFreeOrbit,
  stepFreeFlight,
  bindFreeFlightInput
} from './free-controls.js';
import { initDroneCamPip } from './drone-cam.js';
import { pad } from './hud.js';
import { drawMiniMap } from './minimap.js';

/* ─── Area free flight (geofence sandbox) ─────── */
/* Free flight is opt-in: the 'Free Flight' button of an Area mission sets
   fd.freeFlight. The geofence is drawn as a glowing cage and the drone responds
   to the keyboard and the on-screen pad immediately. Every other mission,
   including Area opened with 'Flight Simulator', keeps the scripted
   computeCoordinatesFlyOver / flight-clock playback. */

export const FLY_SPEED = 12; // m/s horizontal
export const FLY_BOOST = 2; // Shift multiplier
export const FLY_YAW_RATE = 72; // deg/s
export const FLY_CLIMB_RATE = 5; // m/s vertical
export const FLY_TRAIL_STEP = 4; // metres between breadcrumbs
export const FLY_TRAIL_MAX = 1400;

function isTouchUi() {
  try {
    if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) return true;
    return typeof navigator.maxTouchPoints === 'number' && navigator.maxTouchPoints > 0;
  } catch (e) {
    return false;
  }
}

function closedRing(coords) {
  const r = [];
  for (let i = 0; i < coords.length; i++) r.push([coords[i][0], coords[i][1]]);
  const a = r[0],
    b = r[r.length - 1];
  if (r.length > 1 && (a[0] !== b[0] || a[1] !== b[1])) r.push([a[0], a[1]]);
  return r;
}

export function terrainHeightAt(lon, lat, fallback) {
  const h = viewer.scene.globe.getHeight(Cesium.Cartographic.fromDegrees(lon, lat));
  if (typeof h === 'number' && isFinite(h)) return h;
  return typeof fallback === 'number' ? fallback : 0;
}

function sampleBorderRing(ring, stepM) {
  const out = [];
  for (let e = 0; e < ring.length - 1; e++) {
    const a = ring[e],
      b = ring[e + 1];
    const seg = horizontalDistance(a[0], a[1], b[0], b[1]);
    const n = Math.max(1, Math.min(60, Math.ceil(seg / stepM)));
    for (let k = 0; k < n; k++) {
      const t = k / n;
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return out;
}

function freeColor(base, alpha) {
  return new Cesium.Color(base.red, base.green, base.blue, alpha);
}

export function flyToZoneAndLoad() {
  setStatus('● SETUP', '#e8a04a');
  setWaitSub('Preparing geofence…');
  const ring = closedRing(fd.coordinates);
  const uniq = ring.slice(0, ring.length - 1);
  const c = fd.centroid && fd.centroid.length === 2 ? fd.centroid.slice() : [uniq[0][0], uniq[0][1]];
  let radius = 0;
  for (let i = 0; i < uniq.length; i++) {
    const d = horizontalDistance(c[0], c[1], uniq[i][0], uniq[i][1]);
    if (d > radius) radius = d;
  }
  radius = Math.max(radius, 40);
  const maxAlt = fd.maxAltitude || 120;
  const borderSamples = sampleBorderRing(ring, 8);
  let padRing = null;
  try {
    padRing = turf.circle(turf.point(c), 7, { steps: 32, units: 'meters' }).geometry.coordinates[0];
  } catch (e) {
    padRing = ring;
  }

  // Place the camera over the whole zone first so every terrain tile the
  // geofence needs is requested while the loading overlay is still up.
  let baseH = terrainHeightAt(c[0], c[1], 600);
  if (!(baseH > 0)) baseH = 600;
  viewer.camera.setView({
    destination: Cesium.Cartesian3.fromDegrees(c[0], c[1], baseH + radius * 1.8 + maxAlt),
    orientation: { heading: 0, pitch: Cesium.Math.toRadians(-55), roll: 0 }
  });

  // Wait for terrain heights at every ring / border / pad sample: building the
  // geofence from 0 m fallbacks would bury it under the relief.
  const samples = ring.concat(borderSamples, padRing, [c]);
  let attempts = 0;
  (function waitZoneTerrain() {
    attempts++;
    let ready = viewer.scene.globe.tilesLoaded;
    if (ready) {
      for (let s = 0; s < samples.length; s++) {
        const h = viewer.scene.globe.getHeight(Cesium.Cartographic.fromDegrees(samples[s][0], samples[s][1]));
        if (typeof h !== 'number' || !isFinite(h)) {
          ready = false;
          break;
        }
      }
    }
    if (ready || attempts >= 120) {
      setWaitSub('Building geofence…');
      initFreeFlight(radius, maxAlt, borderSamples, padRing);
    } else {
      if (attempts % 10 === 0) setWaitSub('Loading terrain tiles…');
      viewer.scene.requestRender();
      setTimeout(waitZoneTerrain, 200);
    }
  })();
}

function initFreeFlight(radius, maxAlt, borderSamples, padRing) {
  viewer.entities.removeAll();
  // Clock keeps running in free flight: the drone's glTF rotor animation is
  // advanced by the viewer clock (position/orientation come from FREE.pos,
  // a CallbackProperty, so the paused flight timeline is not needed here).
  viewer.clock.shouldAnimate = true;

  const ring = closedRing(fd.coordinates);
  const poly = turf.polygon([ring]);
  let centroid = fd.centroid && fd.centroid.length === 2 ? fd.centroid.slice() : null;
  if (!centroid || !turf.booleanPointInPolygon(turf.point(centroid), poly)) {
    const inside = turf.pointOnFeature(poly);
    centroid = inside.geometry.coordinates.slice();
  }
  // On the pad the drone starts at ground level. The takeoff target is the
  // former hover altitude, always kept below the zone ceiling.
  const takeoffAlt = Math.min(Math.round(maxAlt * 0.7), Math.max(0, maxAlt - 2));
  const gH = terrainHeightAt(centroid[0], centroid[1], 0);

  sim.FREE = {
    ring,
    poly,
    boundary: turf.lineString(ring),
    maxAlt,
    centroid,
    lon: centroid[0],
    lat: centroid[1],
    altAGL: 0,
    airborne: false,
    takeoffActive: false,
    takeoffStart: 0,
    takeoffFrom: 0,
    takeoffAlt,
    takeoffTo: takeoffAlt,
    takeoffDur: 0,
    heading: 0,
    speed: 0,
    keys: {},
    pad: {},
    stick: { lx: 0, ly: 0, rx: 0, ry: 0 },
    camMode: 'orbit',
    orbitAz: 0,
    orbitEl: 1.0,
    orbitD: 0,
    trailPositions: [],
    trail2D: [],
    trailAlt: [],
    trailMoved: 0,
    trailBands: [],
    trailBandMats: {},
    trailCollection: null,
    flown: 0,
    altMax: 0,
    hitUntil: 0,
    ceilUntil: 0,
    alertTimer: null,
    lastFrame: 0,
    prevLon: centroid[0],
    prevLat: centroid[1],
    groundH: gH,
    pos: Cesium.Cartesian3.fromDegrees(centroid[0], centroid[1], gH + DRONE_REST_OFFSET),
    groundPos: Cesium.Cartesian3.fromDegrees(centroid[0], centroid[1], gH),
    quat: null
  };
  sim.FREE.quat = freeQuaternion(sim.FREE);
  sim.FREE.trailPositions.push(Cesium.Cartesian3.clone(sim.FREE.pos), Cesium.Cartesian3.clone(sim.FREE.pos));
  sim.FREE.trail2D.push([sim.FREE.lon, sim.FREE.lat], [sim.FREE.lon, sim.FREE.lat]);
  sim.FREE.trailAlt.push(0, 0);

  buildGeofenceEntities(borderSamples, padRing);
  buildTrailEntities();
  initFreeMiniMap();

  sim.positionProperty = new Cesium.CallbackProperty(() => {
    return sim.FREE.pos;
  }, false);
  sim.orientationProperty = new Cesium.CallbackProperty(() => {
    return sim.FREE.quat;
  }, false);

  getDroneModelUri()
    .then((uri) => {
      sim.droneEntity = viewer.entities.add({
        name: 'Drone',
        position: sim.positionProperty,
        model: {
          uri,
          // The GLB is modelled in metres (0.37 m span): keep physical scale
          // and only a small visibility floor so the drone is not inflated
          // into a giant against the buildings; zoom in for a close-up.
          minimumPixelSize: 8,
          maximumScale: 200,
          runAnimations: true
        },
        orientation: sim.orientationProperty
      });

      document.body.classList.add('free-flight');
      if (isTouchUi()) document.body.classList.add('touch-ui');
      const mission = document.querySelector('.tb-mission');
      if (mission) mission.textContent = 'AREA SURVEY · FREE FLIGHT';
      const ceilEl = document.getElementById('hudCeil');
      if (ceilEl) ceilEl.innerHTML = pad(Math.round(maxAlt), 3) + '<span class="hud-unit">m AGL</span>';
      const pdCeil = document.getElementById('pdCeil');
      if (pdCeil) pdCeil.textContent = Math.round(maxAlt) + ' m';
      const pdMid = document.getElementById('pdMid');
      if (pdMid) pdMid.textContent = Math.round(maxAlt / 2) + ' m';

      lockFreeCameraControls();
      initFreeCamera();
      bindFreeOrbit();
      viewer.scene.preRender.addEventListener(stepFreeFlight);
      viewer.scene.preRender.addEventListener(applyFreeOrbitPose);
      bindFreeFlightInput();
      startFreeHud();
      initDroneCamPip();
      window.focus();

      let revealTries = 0;
      const revealStart = performance.now();
      // The opening camera is on the ground beside the drone: hold the overlay
      // until the nearby terrain tiles AND the OSM buildings have streamed in,
      // otherwise the first frame is a bare tinted ground with no city.
      setTimeout(function pollReveal() {
        revealTries++;
        const globeReady = viewer.scene.globe.tilesLoaded;
        const osmReady = !osmBuildingsTileset || osmBuildingsTileset.tilesLoaded;
        const elapsed = performance.now() - revealStart;
        const settled = elapsed > 1200;
        const tilesOk = (globeReady && osmReady && settled) || elapsed > 12000 || revealTries > 95;
        if (tilesOk) {
          document.getElementById('waiting').style.display = 'none';
          setStatus('● FLIGHT', '#7cb87c');
        } else {
          viewer.scene.requestRender();
          setTimeout(pollReveal, 120);
        }
      }, 500);
    })
    .catch((err) => {
      const msg = err && err.message ? err.message : String(err);
      setStatus('\u26A0 ERROR', '#e8694a');
      const warn = document.getElementById('tbWarn');
      if (warn) {
        warn.textContent = '\u26A0 ' + msg.slice(0, 90);
        warn.classList.add('show');
      }
      setWaitSub('Drone model unavailable');
      const waiting = document.getElementById('waiting');
      if (waiting) waiting.style.display = 'none';
    });
}

export function freeQuaternion(f) {
  return Cesium.Transforms.headingPitchRollQuaternion(
    f.pos,
    new Cesium.HeadingPitchRoll(Cesium.Math.toRadians(f.heading - 90), 0, 0)
  );
}

/* Geofence look: translucent ground area, pulsing glowing border, ceiling ring
   and vertical corner posts ("cage of light"). Vivid cyan reads clearly over the
   bright satellite imagery; coral marks a limit hit, green the home pad. */
function buildGeofenceEntities(borderSamples, padRing) {
  const ring = sim.FREE.ring;
  const flat = [];
  for (let i = 0; i < ring.length; i++) flat.push(ring[i][0], ring[i][1]);

  // Violet geofence: blue over satellite imagery read as a lake.
  const COL_ZONE = Cesium.Color.fromCssColorString('#c084fc');
  const COL_BRIGHT = Cesium.Color.fromCssColorString('#f5ecff');
  const COL_CORAL = Cesium.Color.fromCssColorString('#ff5a36');
  const COL_GREEN = Cesium.Color.fromCssColorString('#7cb87c');

  // Translucent ground fill (draped over the terrain)
  viewer.entities.add({
    name: 'Geofence fill',
    polygon: {
      hierarchy: Cesium.Cartesian3.fromDegreesArray(flat),
      material: Cesium.Color.fromCssColorString('#a855f7').withAlpha(0.16),
      classificationType: Cesium.ClassificationType.TERRAIN
    }
  });

  // Animated colours via CallbackProperties: the pulse is evaluated at draw
  // time without rebuilding the polyline geometry (mutating a ConstantProperty
  // every frame made Cesium 1.98 drop the geometry).
  function pulse() {
    return 0.5 + 0.5 * Math.sin(((Date.now() / 1000) * Math.PI * 2) / 1.8);
  }
  const haloProp = new Cesium.CallbackProperty(() => {
    if (Date.now() < sim.FREE.hitUntil) return freeColor(COL_CORAL, 0.92);
    return freeColor(COL_ZONE, 0.3 + 0.25 * pulse());
  }, false);
  const coreProp = new Cesium.CallbackProperty(() => {
    if (Date.now() < sim.FREE.hitUntil) return freeColor(COL_BRIGHT, 1);
    return freeColor(COL_BRIGHT, 0.82 + 0.18 * pulse());
  }, false);
  const ceilProp = new Cesium.CallbackProperty(() => {
    if (Date.now() < sim.FREE.ceilUntil) return freeColor(COL_CORAL, 1);
    return freeColor(COL_ZONE, 0.82 + 0.18 * pulse());
  }, false);
  const ceilGlowProp = new Cesium.CallbackProperty(() => {
    if (Date.now() < sim.FREE.ceilUntil) return freeColor(COL_CORAL, 0.7);
    return freeColor(COL_ZONE, 0.35 + 0.35 * pulse());
  }, false);
  const postProp = new Cesium.CallbackProperty(() => {
    if (Date.now() < sim.FREE.ceilUntil) return freeColor(COL_CORAL, 0.95);
    return freeColor(COL_ZONE, 0.6 + 0.3 * pulse());
  }, false);

  // Ground border — sampled along the terrain so it hugs the relief
  const borderArr = [];
  for (let bs = 0; bs < borderSamples.length; bs++) {
    const blon = borderSamples[bs][0],
      blat = borderSamples[bs][1];
    borderArr.push(blon, blat, terrainHeightAt(blon, blat, 0) + 1.8);
  }
  const b0 = borderSamples[0];
  borderArr.push(b0[0], b0[1], terrainHeightAt(b0[0], b0[1], 0) + 1.8);
  const borderPositions = Cesium.Cartesian3.fromDegreesArrayHeights(borderArr);

  viewer.entities.add({
    name: 'Geofence border glow',
    polyline: {
      positions: borderPositions,
      width: 16,
      material: new Cesium.ColorMaterialProperty(haloProp)
    }
  });
  viewer.entities.add({
    name: 'Geofence border',
    polyline: {
      positions: borderPositions,
      width: 4,
      material: new Cesium.ColorMaterialProperty(coreProp)
    }
  });

  // Ceiling ring at terrain + maxAltitude (soft glow + crisp core)
  const ceilArr = [];
  for (let v = 0; v < ring.length; v++) {
    const clon = ring[v][0],
      clat = ring[v][1];
    ceilArr.push(clon, clat, terrainHeightAt(clon, clat) + sim.FREE.maxAlt + 0.8);
  }
  const ceilPositions = Cesium.Cartesian3.fromDegreesArrayHeights(ceilArr);
  viewer.entities.add({
    name: 'Geofence ceiling glow',
    polyline: {
      positions: ceilPositions,
      width: 18,
      material: new Cesium.PolylineGlowMaterialProperty({ glowPower: 0.35, color: ceilGlowProp })
    }
  });
  viewer.entities.add({
    name: 'Geofence ceiling',
    polyline: {
      positions: ceilPositions,
      width: 4,
      material: new Cesium.ColorMaterialProperty(ceilProp)
    }
  });

  // Translucent vertical veil between the ground border and the ceiling ring.
  // The ground fill is draped under the OSM buildings, so this light curtain
  // keeps the geofence readable above the roofs without hiding them.
  try {
    if (sim.freeWallPrimitive) {
      viewer.scene.primitives.remove(sim.freeWallPrimitive);
      sim.freeWallPrimitive = null;
    }
    const wallPositions = [],
      wallMin = [],
      wallMax = [];
    for (let w = 0; w < borderSamples.length; w++) {
      const wlon = borderSamples[w][0],
        wlat = borderSamples[w][1];
      const wgh = terrainHeightAt(wlon, wlat, 0);
      wallPositions.push(Cesium.Cartesian3.fromDegrees(wlon, wlat));
      wallMin.push(wgh + 0.6);
      wallMax.push(wgh + sim.FREE.maxAlt + 0.8);
    }
    const w0 = borderSamples[0];
    const w0h = terrainHeightAt(w0[0], w0[1], 0);
    wallPositions.push(Cesium.Cartesian3.fromDegrees(w0[0], w0[1]));
    wallMin.push(w0h + 0.6);
    wallMax.push(w0h + sim.FREE.maxAlt + 0.8);
    sim.freeWallPrimitive = viewer.scene.primitives.add(
      new Cesium.Primitive({
        geometryInstances: new Cesium.GeometryInstance({
          geometry: new Cesium.WallGeometry({
            positions: wallPositions,
            minimumHeights: wallMin,
            maximumHeights: wallMax
          }),
          attributes: {
            color: Cesium.ColorGeometryInstanceAttribute.fromColor(
              Cesium.Color.fromCssColorString('#c084fc').withAlpha(0.1)
            )
          }
        }),
        appearance: new Cesium.PerInstanceColorAppearance({
          translucent: true,
          closed: false
        }),
        asynchronous: false
      })
    );
  } catch (e) {
    sim.freeWallPrimitive = null;
  }

  // Vertical corner posts (capped at 12 for the 64-vertex circle)
  const count = ring.length - 1;
  const stride = Math.max(1, Math.ceil(count / 12));
  for (let p = 0; p < count; p += stride) {
    const plon = ring[p][0],
      plat = ring[p][1];
    const gh = terrainHeightAt(plon, plat);
    viewer.entities.add({
      name: 'Geofence post',
      polyline: {
        positions: [
          Cesium.Cartesian3.fromDegrees(plon, plat, gh + 0.5),
          Cesium.Cartesian3.fromDegrees(plon, plat, gh + sim.FREE.maxAlt + 0.8)
        ],
        width: 3,
        material: new Cesium.ColorMaterialProperty(postProp)
      }
    });
  }

  // Takeoff / home pad at the centroid
  try {
    const padArr = [];
    for (let q = 0; q < padRing.length; q++) {
      padArr.push(padRing[q][0], padRing[q][1], terrainHeightAt(padRing[q][0], padRing[q][1], 0) + 1.8);
    }
    viewer.entities.add({
      name: 'Home pad',
      polyline: {
        positions: Cesium.Cartesian3.fromDegreesArrayHeights(padArr),
        width: 3,
        material: new Cesium.ColorMaterialProperty(freeColor(COL_GREEN, 0.95))
      }
    });
    viewer.entities.add({
      name: 'Home pad centre',
      position: Cesium.Cartesian3.fromDegrees(
        sim.FREE.centroid[0],
        sim.FREE.centroid[1],
        terrainHeightAt(sim.FREE.centroid[0], sim.FREE.centroid[1], 0) + 2
      ),
      point: {
        pixelSize: 9,
        color: freeColor(COL_GREEN, 1),
        outlineColor: Cesium.Color.fromCssColorString('#0a1018'),
        outlineWidth: 2
      }
    });
  } catch (e) {}
}

export function altRampColor(f, alpha) {
  // Altitude colour ramp shared by the 3D trail, the mini-map and the legend:
  // blue at 0 m AGL → green → yellow → coral at the ceiling.
  const stops = [
    [0.0, 63, 182, 255],
    [0.35, 92, 214, 138],
    [0.65, 242, 208, 74],
    [1.0, 255, 90, 54]
  ];
  f = Math.max(0, Math.min(1, f));
  const a = alpha === undefined ? 1 : Math.max(0, Math.min(1, alpha));
  for (let i = 1; i < stops.length; i++) {
    if (f <= stops[i][0]) {
      const s0 = stops[i - 1],
        s1 = stops[i];
      const t = (f - s0[0]) / (s1[0] - s0[0] || 1);
      return Cesium.Color.fromBytes(
        Math.round(s0[1] + (s1[1] - s0[1]) * t),
        Math.round(s0[2] + (s1[2] - s0[2]) * t),
        Math.round(s0[3] + (s1[3] - s0[3]) * t),
        Math.round(a * 255)
      );
    }
  }
  const z = stops[stops.length - 1];
  return Cesium.Color.fromBytes(z[1], z[2], z[3], Math.round(a * 255));
}

const TRAIL_BANDS = 9;
function trailBandForAlt(altAGL) {
  const f = sim.FREE.maxAlt > 0 ? altAGL / sim.FREE.maxAlt : 0;
  return Math.max(0, Math.min(TRAIL_BANDS - 1, Math.round(f * (TRAIL_BANDS - 1))));
}
function trailBandMaterial(band) {
  if (!sim.FREE.trailBandMats[band]) {
    sim.FREE.trailBandMats[band] = Cesium.Material.fromType('Color', {
      color: altRampColor(band / (TRAIL_BANDS - 1), 0.95)
    });
  }
  return sim.FREE.trailBandMats[band];
}

function buildTrailEntities() {
  // The flown trail is coloured by height AGL. It is drawn through a
  // PolylineCollection (not an entity) so appending breadcrumbs only
  // updates line buffers — no primitive rebuild, no blink while moving.
  sim.FREE.trailCollection = new Cesium.PolylineCollection();
  viewer.scene.primitives.add(sim.FREE.trailCollection);
  sim.FREE.trailBands = [];
  sim.FREE.trailBandMats = {};
  addTrailPoint(sim.FREE.trailPositions[0], 0);
  addTrailPoint(sim.FREE.trailPositions[1], 0);

  // Altitude tether: dynamic entity polyline (CallbackProperty positions
  // are rendered through Cesium's PolylineCollection, without rebuilds).
  sim.FREE.tetherEntity = viewer.entities.add({
    name: 'Altitude tether',
    polyline: {
      // Hidden while landed: a tether on the pad looked like the drone was hovering.
      positions: new Cesium.CallbackProperty(() => {
        if (!sim.FREE || sim.FREE.altAGL < 0.15) return [sim.FREE.pos, sim.FREE.pos];
        return [sim.FREE.groundPos, sim.FREE.pos];
      }, false),
      width: 1.5,
      arcType: Cesium.ArcType.NONE,
      material: new Cesium.PolylineDashMaterialProperty({
        color: Cesium.Color.fromCssColorString('#e0f4f7').withAlpha(0.55),
        dashLength: 10
      })
    }
  });
}

export function addTrailPoint(pos, altAGL) {
  if (!sim.FREE || !sim.FREE.trailCollection) return;
  const band = trailBandForAlt(altAGL);
  const last = sim.FREE.trailBands.length ? sim.FREE.trailBands[sim.FREE.trailBands.length - 1] : null;
  const p = Cesium.Cartesian3.clone(pos);
  if (last && last.band === band) {
    last.pts.push(p);
    if (!last.line) {
      if (last.pts.length >= 2) {
        last.line = sim.FREE.trailCollection.add({
          positions: last.pts.slice(),
          width: 4,
          material: trailBandMaterial(band)
        });
      }
    } else {
      last.line.positions = last.pts.slice();
    }
    return;
  }
  // New altitude band: start the segment at the previous breadcrumb so the
  // colour changes at the band boundary and the path stays continuous.
  const pts = last ? [last.pts[last.pts.length - 1], p] : [p];
  const entry = { band, pts, line: null };
  if (pts.length >= 2) {
    entry.line = sim.FREE.trailCollection.add({
      positions: pts.slice(),
      width: 4,
      material: trailBandMaterial(band)
    });
  }
  sim.FREE.trailBands.push(entry);
}

export function trimTrailFront() {
  if (!sim.FREE || !sim.FREE.trailBands.length) return;
  const first = sim.FREE.trailBands[0];
  first.pts.shift();
  if (first.pts.length < 2) {
    if (first.line) sim.FREE.trailCollection.remove(first.line);
    sim.FREE.trailBands.shift();
  } else if (first.line) {
    first.line.positions = first.pts.slice();
  }
}

function startFreeHud() {
  if (sim.hudInterval) clearInterval(sim.hudInterval);
  function update() {
    if (!sim.FREE || !sim.droneEntity) return;
    const alt = Math.max(0, sim.FREE.altAGL);
    document.getElementById('hudAlt').innerHTML = pad(Math.round(alt), 3) + '<span class="hud-unit">m</span>';
    document.getElementById('hudSpeed').innerHTML = sim.FREE.speed.toFixed(1) + '<span class="hud-unit">m/s</span>';
    const dcMeta = document.getElementById('droneCamMeta');
    if (dcMeta)
      dcMeta.textContent = 'ALT ' + pad(Math.round(alt), 3) + ' m \u00b7 ' + sim.FREE.speed.toFixed(1) + ' m/s';
    const hdg = ((sim.FREE.heading % 360) + 360) % 360;
    document.getElementById('hudHdg').textContent = pad(Math.round(hdg) % 360, 3) + '°';
    document.getElementById('hudNeedle').style.transform = 'translate(-50%, -50%) rotate(' + hdg + 'deg)';
    let edge = 0;
    try {
      edge = turf.pointToLineDistance(turf.point([sim.FREE.lon, sim.FREE.lat]), sim.FREE.boundary, { units: 'meters' });
    } catch (e) {}
    const edgeEl = document.getElementById('hudEdge');
    edgeEl.innerHTML = pad(Math.round(edge), 3) + '<span class="hud-unit">m</span>';
    if (edgeEl.classList) edgeEl.classList.toggle('near', edge < 10);
    const pdDist = document.getElementById('pdDist');
    if (pdDist) pdDist.textContent = Math.round(sim.FREE.flown) + ' m';
    const pdMax = document.getElementById('pdMax');
    if (pdMax) pdMax.textContent = Math.round(sim.FREE.altMax) + ' m';
    const pdPts = document.getElementById('pdPts');
    if (pdPts) pdPts.textContent = String(Math.max(0, sim.FREE.trail2D.length - 2));
    drawMiniMap(sim.FREE.lon, sim.FREE.lat, hdg);
  }
  update();
  sim.hudInterval = setInterval(update, 100);
}

function initFreeMiniMap() {
  const canvas = document.getElementById('miniCanvas');
  sim.miniCtx = canvas.getContext('2d');
  sim.miniZone = sim.FREE.ring;
  sim.miniCentroid = sim.FREE.centroid;
  sim.miniPath = [];
  sim.miniLastLon = sim.miniLastLat = null;
  sim.miniLastHdgRad = 0;

  // Square, aspect-correct box around the geofence
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  sim.FREE.ring.forEach((p) => {
    if (p[0] < minX) minX = p[0];
    if (p[0] > maxX) maxX = p[0];
    if (p[1] < minY) minY = p[1];
    if (p[1] > maxY) maxY = p[1];
  });
  const cx = (minX + maxX) / 2,
    cy = (minY + maxY) / 2;
  const cosLat = Math.cos((cy * Math.PI) / 180);
  const halfX = ((maxX - minX) / 2) * 111320 * cosLat;
  const halfY = ((maxY - minY) / 2) * 111320;
  let halfM = Math.max(halfX, halfY) * 1.12;
  if (halfM < 15) halfM = 15;
  const dLat = halfM / 111320;
  const dLon = halfM / (111320 * cosLat);
  sim.flightBBox = [cx - dLon, cy - dLat, cx + dLon, cy + dLat];
  sim.miniPad = 0;
  drawMiniMap();
}
