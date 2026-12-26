/* Scripted flight: the route over the terrain, its profile and the scene that plays it. */

import * as Zones from '../shared/zones.js';
import * as FlightModel from './flight-model.js';
import { sim } from './state.js';
import {
  fd,
  viewer,
  coordinatesFlyOver,
  horizontalDistance,
  getDroneModelUri,
  setWaitSub,
  setStatus,
  waitForTilesLoaded
} from './simulator.js';
import { frameDrone, followDrone, updatePathLineWidth, droneWheelZoom, droneMouseOrbit } from './camera.js';
import { startHud } from './hud.js';
import { fetchNearbyZones } from './zone-watch.js';
import { initMiniMap } from './minimap.js';

/* Legs are cut into pieces of at most ROUTE_STEP metres so the terrain is
   sampled along the whole route, not only at the waypoints: on a long leg over
   hills the drone used to fly in a straight line between two heights and cut
   through the ground in between. */
const ROUTE_STEP = 20,
  ROUTE_MAX_POINTS = 2500;
function densifyRoute(coords, caps) {
  let total = 0,
    i;
  for (i = 0; i < coords.length - 1; i++) {
    total += horizontalDistance(coords[i][0], coords[i][1], coords[i + 1][0], coords[i + 1][1]);
  }
  const step = Math.max(ROUTE_STEP, total / ROUTE_MAX_POINTS);
  const out = [[coords[0][0], coords[0][1]]],
    outCaps = [caps ? caps[0] : Infinity];
  for (i = 0; i < coords.length - 1; i++) {
    const a = coords[i],
      b = coords[i + 1];
    const n = Math.ceil(horizontalDistance(a[0], a[1], b[0], b[1]) / step);
    for (let k = 1; k <= n; k++) {
      const f = k / n;
      out.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
      outCaps.push(k === n && caps ? caps[i + 1] : Infinity);
    }
  }
  return { coords: out, caps: outCaps };
}

export function buildRoute() {
  viewer.entities.removeAll();

  // Corners are rounded first (radius from the speed the drone can hold in
  // them), then every leg is cut into short steps to sample the terrain.
  const rounded = FlightModel.roundCorners(coordinatesFlyOver, FlightModel.params());
  const dense = densifyRoute(rounded.coords, rounded.caps);
  const route = dense.coords,
    routeCaps = dense.caps;
  const globe = viewer.scene.globe;
  function globeHeights() {
    return route.map((c) => {
      const h = globe.getHeight(Cesium.Cartographic.fromDegrees(c[0], c[1]));
      return typeof h === 'number' ? h : 0;
    });
  }

  // Real terrain heights along the route (most detailed level available). The
  // tiles on screen are only the fallback, so they are waited for only then.
  let settled = false;
  function proceed(heights) {
    if (settled) return;
    settled = true;
    buildFlight(route, routeCaps, heights);
  }
  function useLoadedTiles() {
    if (settled) return;
    setWaitSub('Loading terrain tiles…');
    waitForTilesLoaded(() => proceed(globeHeights()));
  }
  const timer = setTimeout(useLoadedTiles, 8000);
  try {
    const samples = route.map((c) => {
      return Cesium.Cartographic.fromDegrees(c[0], c[1]);
    });
    Cesium.sampleTerrainMostDetailed(viewer.terrainProvider, samples)
      .then((res) => {
        clearTimeout(timer);
        const known = (c) => typeof c.height === 'number' && isFinite(c.height);
        if (res.every(known)) proceed(res.map((c) => c.height));
        else
          waitForTilesLoaded(() => {
            const fallback = globeHeights();
            proceed(res.map((c, i) => (known(c) ? c.height : fallback[i])));
          });
      })
      .catch((e) => {
        console.warn('Terrain sampling failed, using loaded tiles', e);
        clearTimeout(timer);
        useLoadedTiles();
      });
  } catch (e) {
    clearTimeout(timer);
    useLoadedTiles();
  }
}

function buildFlight(route, routeCaps, terrain) {
  const alt = Number(fd.maxAltitude) || 120;
  const n = route.length;

  // Route points with their height and the ground under them. Takeoff and
  // landing are on the ground; the cruise follows the terrain at constant
  // height above it. The terrain is smoothed over three samples (never below
  // the raw ground) so the altitude does not jitter on every bump.
  const points = [{ lon: route[0][0], lat: route[0][1], h: terrain[0], g: terrain[0], cap: Infinity }];
  for (let j = 0; j < n; j++) {
    const prev = terrain[Math.max(0, j - 1)],
      next = terrain[Math.min(n - 1, j + 1)];
    const smooth = Math.max(terrain[j], (prev + terrain[j] + next) / 3);
    points.push({ lon: route[j][0], lat: route[j][1], h: smooth + alt, g: terrain[j], cap: routeCaps[j] });
  }
  points.push({ lon: route[n - 1][0], lat: route[n - 1][1], h: terrain[n - 1], g: terrain[n - 1], cap: Infinity });

  /* Speed profile, wind, corners, energy and orientation — see flight-model.js.
     The profile decides when the drone is where; everything below only
     samples it. */
  const model = FlightModel.simulate(points, FlightModel.params(), {
    speed: Number(fd.windSpeed) || 0,
    from: Number(fd.windFrom) || 0
  });
  sim.flightModelResult = model;

  const flightData = model.pts.map((p) => {
    return { longitude: p.lon, latitude: p.lat, height: p.h };
  });
  const segSeconds = model.t,
    cumDistances = model.d;
  sim.flightProfile = { seconds: segSeconds, meters: cumDistances, wh: model.wh };

  // Per-point state for the pre-flight report: height above the ground and
  // above sea level, as the HUD shows them (the drone flies 1 m above its path).
  const S = { t: segSeconds.slice(), lon: [], lat: [], agl: [], amsl: [], d: cumDistances.slice() };
  model.pts.forEach((p) => {
    S.lon.push(p.lon);
    S.lat.push(p.lat);
    S.agl.push(p.h + 1 - p.g);
    S.amsl.push(p.h + 1 - Zones.GEOID_UNDULATION);
  });
  sim.flightSamples = S;

  const totalSeconds = segSeconds[segSeconds.length - 1] + 3; // 3 s hover before shutdown
  sim.totalFlightSeconds = totalSeconds;
  const start = Cesium.JulianDate.fromIso8601('2026-05-25T10:00:00Z');
  const stop = Cesium.JulianDate.addSeconds(start, totalSeconds, new Cesium.JulianDate());
  sim.flightStart = start.clone();

  viewer.clock.startTime = start.clone();
  viewer.clock.stopTime = stop.clone();
  viewer.clock.currentTime = start.clone();
  viewer.clock.multiplier = 1;
  viewer.clock.shouldAnimate = false;
  viewer.clock.clockRange = Cesium.ClockRange.CLAMPED;

  const positionPropertyLocal = new Cesium.SampledPositionProperty();
  const orientationPropertyLocal = new Cesium.SampledProperty(Cesium.Quaternion);
  sim.positionProperty = positionPropertyLocal;
  sim.orientationProperty = orientationPropertyLocal;

  /* Orientation: nose heading (track + crab into the crosswind), pitch from the
     acceleration and roll from the turn, all taken from the model.

     Axis convention (verified on a running Cesium Model): Cesium's
     axis-correction matrix maps glTF +Z (the nose) onto the model's local
     +X. headingPitchRollQuaternion(H) points +X at azimuth 90° + H, so
     heading H = nose bearing − 90°. Positive pitch lifts the nose, positive
     roll lowers the right wing (a right bank). */
  const nPoints = flightData.length;
  let lastPosition = null,
    lastRotation = null;
  for (let i = 0; i < nPoints; i++) {
    const dataPoint = flightData[i];
    const time = Cesium.JulianDate.addSeconds(start, segSeconds[i], new Cesium.JulianDate());
    const position = Cesium.Cartesian3.fromDegrees(dataPoint.longitude, dataPoint.latitude, dataPoint.height + 1);
    positionPropertyLocal.addSample(time, position);
    lastPosition = position;
    lastRotation = Cesium.Transforms.headingPitchRollQuaternion(
      position,
      new Cesium.HeadingPitchRoll(model.nose[i] - Math.PI / 2, model.pitch[i], model.roll[i])
    );
    orientationPropertyLocal.addSample(time, lastRotation);
  }
  positionPropertyLocal.addSample(stop, lastPosition);
  orientationPropertyLocal.addSample(stop, lastRotation);

  const interval = new Cesium.TimeIntervalCollection([new Cesium.TimeInterval({ start, stop })]);

  // Full flight path — visible from start to end
  const pathPositions = flightData.map((dp) => {
    return Cesium.Cartesian3.fromDegrees(dp.longitude, dp.latitude, dp.height + 1);
  });
  sim.pathLineEntities = [
    viewer.entities.add({
      polyline: {
        positions: pathPositions,
        width: 8,
        material: new Cesium.PolylineGlowMaterialProperty({
          glowPower: 0.35,
          color: Cesium.Color.fromCssColorString('#a8c8e0').withAlpha(0.7)
        })
      }
    }),
    viewer.entities.add({
      polyline: {
        positions: pathPositions,
        width: 2,
        material: Cesium.Color.fromCssColorString('#e0f4f7').withAlpha(0.95)
      }
    }),
    viewer.entities.add({
      polyline: {
        positions: pathPositions,
        width: 3,
        material: new Cesium.PolylineDashMaterialProperty({
          color: Cesium.Color.fromCssColorString('#e8694a'),
          dashLength: 18,
          gapColor: Cesium.Color.TRANSPARENT
        })
      }
    })
  ];

  getDroneModelUri()
    .then((uri) => {
      sim.droneEntity = viewer.entities.add({
        name: 'Drone',
        availability: interval,
        position: positionPropertyLocal,
        model: {
          uri,
          minimumPixelSize: 64,
          maximumScale: 200,
          runAnimations: true
        },
        orientation: orientationPropertyLocal,
        path: new Cesium.PathGraphics({ width: 0 })
      });
      // Follow the drone with a moving reference frame instead of
      // viewer.trackedEntity: while an entity is tracked, Cesium drives the
      // camera from the entity and ignores the mouse (the view was dead).
      // With this frame the drone stays centred and the user keeps the full
      // camera control: drag to orbit, wheel to zoom, right-drag to tilt.
      frameDrone();
      followDrone();
      droneWheelZoom();
      droneMouseOrbit();
      updatePathLineWidth(Cesium.Cartesian3.magnitude(viewer.camera.position));

      // Compensate prop animation speed for clock multiplier (set once when speed changes,
      // not every frame — re-setting per frame stutters the animation).
      function applyPropMultiplier() {
        const clockMult = viewer.clock.multiplier || 1;
        const adj = 1 / Math.max(0.01, Math.abs(clockMult));
        const prims = viewer.scene.primitives;
        function scan(coll) {
          if (!coll || typeof coll.length !== 'number') return;
          for (let i = 0; i < coll.length; i++) {
            let p;
            try {
              p = coll.get(i);
            } catch (e) {
              continue;
            }
            if (!p) continue;
            if (p instanceof Cesium.Model && p.ready && p.activeAnimations) {
              for (let k = 0; k < p.activeAnimations.length; k++) {
                const anim = p.activeAnimations.get(k);
                if (anim) anim.multiplier = adj;
              }
            } else if (typeof p.get === 'function' && typeof p.length === 'number') {
              scan(p);
            }
          }
        }
        try {
          scan(prims);
        } catch (e) {}
      }
      // Apply once after the model loads, and re-apply only when clock multiplier changes
      let lastClockMult = viewer.clock.multiplier;
      setTimeout(applyPropMultiplier, 1500);
      setInterval(() => {
        if (viewer.clock.multiplier !== lastClockMult) {
          lastClockMult = viewer.clock.multiplier;
          applyPropMultiplier();
        }
      }, 200);

      document.getElementById('btnReplay').disabled = false;
      document.getElementById('btnPause').disabled = false;

      // Pre-fetch nearby zones for in-flight alerts + mini-map
      fetchNearbyZones(flightData);
      initMiniMap(flightData);

      setWaitSub('Cleared for takeoff…');
      setTimeout(() => {
        document.getElementById('waiting').style.display = 'none';
        setStatus('● FLIGHT', '#7cb87c');
        viewer.clock.shouldAnimate = true;
      }, 800);

      startHud(positionPropertyLocal, orientationPropertyLocal);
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
