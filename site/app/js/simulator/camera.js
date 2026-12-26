/* Camera of the scripted flight: follows the drone, orbit, zoom and line widths. */

import { sim } from './state.js';
import { viewer, coordinatesFlyOver, bearing } from './simulator.js';

/* ─── Camera follow ───────────────────────────── */
/* The drone is followed with a moving reference frame — the local
   east-north-up frame at the drone — instead of viewer.trackedEntity:
   while an entity is tracked, Cesium drives the camera from the entity
   and ignores the mouse. With this frame the camera rides along with the
   drone, the drone stays centred and the user keeps the full camera
   control: drag to orbit, wheel to zoom, right-drag to tilt. */
function droneFrame(pos) {
  return Cesium.Transforms.eastNorthUpToFixedFrame(pos);
}

/* Compass bearing of the first flight segment (0 = north). */
function initialBearing() {
  if (!coordinatesFlyOver || coordinatesFlyOver.length < 2) return 0;
  const a = coordinatesFlyOver[0];
  const b = coordinatesFlyOver[1];
  return bearing(a[0], a[1], b[0], b[1]);
}

export function frameDrone() {
  const t = viewer.clock.currentTime;
  const p = sim.positionProperty && sim.positionProperty.getValue(t);
  if (!p) return;
  const b = initialBearing();
  // behind the drone (along the initial flight bearing) and above it, in
  // the local east-north-up frame: x = east, y = north
  viewer.camera.lookAt(p, new Cesium.Cartesian3(-55 * Math.sin(b), -55 * Math.cos(b), 24));
}

/* Compass heading (radians, 0 = north, clockwise) of the model's nose. Cesium's
   glTF axis correction maps the nose onto the model's local +X — see the axis
   note in buildFlight. */
const _noseLocal = new Cesium.Cartesian3(1, 0, 0);
const _noseRot = new Cesium.Matrix3();
const _noseWorld = new Cesium.Cartesian3();
const _noseEnu = new Cesium.Cartesian3();
const _enuInv = new Cesium.Matrix4();
export function compassHeading(pos, q) {
  Cesium.Matrix3.fromQuaternion(q, _noseRot);
  Cesium.Matrix3.multiplyByVector(_noseRot, _noseLocal, _noseWorld);
  Cesium.Matrix4.inverseTransformation(Cesium.Transforms.eastNorthUpToFixedFrame(pos), _enuInv);
  Cesium.Matrix4.multiplyByPointAsVector(_enuInv, _noseWorld, _noseEnu);
  return Math.atan2(_noseEnu.x, _noseEnu.y);
}

/* The camera pose in the follow frame, as spherical coordinates around the
   drone: azimuth (ENU, counter-clockwise from east), elevation, distance. */
function getOrbit() {
  const p = viewer.camera.position;
  return { az: Math.atan2(p.y, p.x), el: Math.atan2(p.z, Math.hypot(p.x, p.y)), r: Cesium.Cartesian3.magnitude(p) };
}
/* Places the camera on that orbit, looking at the drone (the frame origin). */
function setOrbit(az, el, r) {
  const cam = viewer.camera;
  const np = new Cesium.Cartesian3(r * Math.cos(el) * Math.cos(az), r * Math.cos(el) * Math.sin(az), r * Math.sin(el));
  cam.position = np;
  const dir = Cesium.Cartesian3.normalize(
    Cesium.Cartesian3.negate(np, new Cesium.Cartesian3()),
    new Cesium.Cartesian3()
  );
  const right = Cesium.Cartesian3.normalize(
    Cesium.Cartesian3.cross(dir, Cesium.Cartesian3.UNIT_Z, new Cesium.Cartesian3()),
    new Cesium.Cartesian3()
  );
  cam.direction = dir;
  cam.up = Cesium.Cartesian3.normalize(
    Cesium.Cartesian3.cross(right, dir, new Cesium.Cartesian3()),
    new Cesium.Cartesian3()
  );
}

/* Chase: the camera keeps the angle the user chose relative to the drone's nose.
   When the drone pivots at a waypoint the camera swings after it, smoothed over
   about CHASE_TAU seconds, instead of staying fixed in the world and ending up
   in front of the drone after the first turn. */
const CHASE_TAU = 0.9;
export const chase = { hdg: null, last: 0, snap: true };
function chaseDrone(p, t) {
  const q = sim.orientationProperty && sim.orientationProperty.getValue(t);
  if (!q) return;
  const target = compassHeading(p, q);
  const now = performance.now();
  const dt = Math.min(0.5, Math.max(0, (now - chase.last) / 1000));
  chase.last = now;
  if (chase.hdg === null || chase.snap) {
    chase.hdg = target;
    chase.snap = false;
    return;
  }
  const diff = Math.atan2(Math.sin(target - chase.hdg), Math.cos(target - chase.hdg));
  const step = diff * (1 - Math.exp(-dt / CHASE_TAU));
  if (!step) return;
  chase.hdg += step;
  const o = getOrbit();
  if (o.r > 0.01) setOrbit(o.az - step, o.el, o.r); // clockwise heading = counter-clockwise-negative azimuth
}

/* Keeps the camera out of the ground: if its height above the terrain under it
   falls under GROUND_CLEARANCE, it climbs along its orbit (still looking at the
   drone). Matters near takeoff/landing and over slopes, where the low orbit
   used to dive into the terrain. */
const GROUND_CLEARANCE = 2;
function keepAboveGround() {
  const carto = viewer.camera.positionCartographic;
  const g = viewer.scene.globe.getHeight(carto);
  if (typeof g !== 'number') return;
  const deficit = g + GROUND_CLEARANCE - carto.height;
  if (deficit <= 0) return;
  const o = getOrbit();
  if (!(o.r > 0.01)) return;
  const el = Math.min(ORBIT_EL_MAX, Math.asin(Math.min(1, (o.r * Math.sin(o.el) + deficit) / o.r)));
  if (el > o.el) setOrbit(o.az, el, o.r);
}

export function followDrone() {
  viewer.scene.preRender.addEventListener(() => {
    const t = viewer.clock.currentTime;
    const p = sim.positionProperty && sim.positionProperty.getValue(t);
    if (!p) return;
    const cam = viewer.camera;
    // the camera pose expressed in the current frame is the user's orbit —
    // left untouched by us
    const pos = Cesium.Cartesian3.clone(cam.position);
    const dir = Cesium.Cartesian3.clone(cam.direction);
    const up = Cesium.Cartesian3.clone(cam.up);
    // move the frame onto the drone …
    cam.lookAtTransform(droneFrame(p));
    // … then restore the very same pose in the new frame: the camera rides
    // along with the drone and keeps the orbit the user chose
    cam.position = pos;
    cam.direction = dir;
    cam.up = up;
    chaseDrone(p, t);
    keepAboveGround();
  });
}

/* The wheel zooms towards the drone itself. Cesium's built-in wheel zoom
   scales its step with the distance to the ground under the cursor, so one
   notch leaps straight past the drone. Here the camera slides along its view
   axis — which passes through the drone, the origin of the follow frame —
   and stops ZOOM_MIN metres out so the model can fill the screen. */
/* Stop outside the model's bounding sphere (~0.41 m): closer, the camera sits
   inside/against the spinning rotors — the model gets clipped or culled and
   the mouse orbit has no clean target. 0.7 m gives a full-screen close-up. */
const ZOOM_MIN = 0.7,
  ZOOM_MAX = 1500,
  ZOOM_STEP = 0.35;

/* The path is drawn in screen pixels by Cesium. Its thickness follows the
   perspective of a real object: 8/2/3 px at the 60 m framing distance, and it
   grows while zooming in (capped at 4x so it does not hide the drone) and
   thins a little when zooming far out (floor 0.5x so it stays readable).
   The dash pattern scales with the line. */
const PATH_LINE_REF = 60,
  PATH_LINE_FACTOR_MIN = 0.5,
  PATH_LINE_FACTOR_MAX = 4;
export function updatePathLineWidth(dist) {
  if (!sim.pathLineEntities || !sim.pathLineEntities.length) return;
  const f = Math.max(PATH_LINE_FACTOR_MIN, Math.min(PATH_LINE_FACTOR_MAX, PATH_LINE_REF / Math.max(dist, 0.01)));
  const widths = [8 * f, 2 * f, 3 * f];
  for (let i = 0; i < sim.pathLineEntities.length; i++) {
    const widthProp = sim.pathLineEntities[i].polyline.width;
    if (!widthProp) continue;
    const cur = widthProp.getValue(Cesium.JulianDate.now());
    if (Math.abs(cur - widths[i]) > 0.05) widthProp.setValue(widths[i]);
  }
  const dashProp =
    sim.pathLineEntities[2] &&
    sim.pathLineEntities[2].polyline.material &&
    sim.pathLineEntities[2].polyline.material.dashLength;
  if (dashProp && dashProp.setValue) {
    const curDash = dashProp.getValue(Cesium.JulianDate.now());
    if (Math.abs(curDash - 18 * f) > 0.05) dashProp.setValue(18 * f);
  }
}

/* Moves the camera along its view axis (through the drone) so the distance
   becomes dist * factor, within ZOOM_MIN..ZOOM_MAX. */
function zoomBy(factor) {
  const cam = viewer.camera;
  const dist = Cesium.Cartesian3.magnitude(cam.position); // follow frame: the drone is the origin
  if (!(dist > 0.01)) return;
  const target = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, dist * factor));
  const step = dist - target; // > 0: move towards the drone
  if (step > 1e-4) cam.zoomIn(Math.min(step, dist - ZOOM_MIN));
  else if (step < -1e-4) cam.zoomOut(-step);
  updatePathLineWidth(Cesium.Cartesian3.magnitude(cam.position));
}

export function droneWheelZoom() {
  const controller = viewer.scene.screenSpaceCameraController;
  controller.enableZoom = false; // wheel and pinch are handled here
  // Capture phase on the window: the wheel is seen even when a Cesium overlay
  // or another element sits under the cursor. Only the 3D viewport is handled.
  window.addEventListener(
    'wheel',
    (e) => {
      if (e.target !== viewer.scene.canvas && !viewer.container.contains(e.target)) return;
      e.preventDefault();
      const unit = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1;
      const notches = Math.max(-3, Math.min(3, (e.deltaY * unit) / 100));
      if (!notches) return;
      zoomBy(Math.pow(1 + ZOOM_STEP, notches));
    },
    { passive: false, capture: true }
  );
}

/* Left-drag orbits the camera around the drone in the follow frame.
   Cesium's built-in rotate scales its angular step with the camera offset,
   so at close zoom the same drag barely turned the view (6° for 140 px at
   1.2 m against 59° at 60 m). This orbit works in the drone's ENU frame
   with a constant rad/pixel rate at every distance, keeps the drone
   centred and clamps the elevation away from the poles. */
export const ORBIT_RATE = 0.005; // rad per pixel
export const ORBIT_EL_MIN = 0.02,
  ORBIT_EL_MAX = 1.53; // radians

export function droneMouseOrbit() {
  const controller = viewer.scene.screenSpaceCameraController;
  controller.enableRotate = false; // left-drag orbit is handled here
  const pointers = {}; // pointerId -> {x, y}, for the pinch
  let dragging = false,
    pinchDist = 0;
  function inViewport(t) {
    return t === viewer.scene.canvas || viewer.container.contains(t);
  }
  function pinchSpan() {
    const ids = Object.keys(pointers);
    if (ids.length < 2) return 0;
    const a = pointers[ids[0]],
      b = pointers[ids[1]];
    return Math.hypot(a.x - b.x, a.y - b.y);
  }
  window.addEventListener(
    'pointerdown',
    (e) => {
      if (!inViewport(e.target)) return;
      if (e.pointerType === 'touch') {
        pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
        if (Object.keys(pointers).length === 2) {
          dragging = false;
          pinchDist = pinchSpan();
          return;
        }
      }
      if (e.button !== 0) return;
      dragging = true;
    },
    true
  );
  window.addEventListener(
    'pointermove',
    (e) => {
      const tracked = pointers[e.pointerId];
      let dx, dy;
      if (tracked) {
        dx = e.clientX - tracked.x;
        dy = e.clientY - tracked.y;
        tracked.x = e.clientX;
        tracked.y = e.clientY;
        if (Object.keys(pointers).length >= 2) {
          // two fingers: pinch to zoom
          const span = pinchSpan();
          if (pinchDist > 0 && span > 0) zoomBy(pinchDist / span);
          pinchDist = span;
          return;
        }
      } else {
        if (!dragging) return;
        dx = e.movementX;
        dy = e.movementY;
      }
      if (!dragging || (!dx && !dy)) return;
      const o = getOrbit();
      if (!(o.r > 0.01)) return;
      setOrbit(o.az - dx * ORBIT_RATE, Math.max(ORBIT_EL_MIN, Math.min(ORBIT_EL_MAX, o.el + dy * ORBIT_RATE)), o.r);
    },
    true
  );
  function release(e) {
    delete pointers[e.pointerId];
    const n = Object.keys(pointers).length;
    pinchDist = n >= 2 ? pinchSpan() : 0;
    if (e.pointerType !== 'touch' || n === 0) dragging = false;
    else if (n === 1) dragging = true; // one finger left after a pinch: back to orbit
  }
  window.addEventListener('pointerup', release, true);
  window.addEventListener('pointercancel', release, true);
}
