/* Free flight: orbit camera, physics step, keyboard, buttons and touch sticks. */

import { sim } from './state.js';
import { viewer, PIP, DRONE_REST_OFFSET, toDegrees, horizontalDistance } from './simulator.js';
import { ORBIT_RATE, ORBIT_EL_MIN, ORBIT_EL_MAX } from './camera.js';
import {
  FLY_SPEED,
  FLY_BOOST,
  FLY_YAW_RATE,
  FLY_CLIMB_RATE,
  FLY_TRAIL_STEP,
  FLY_TRAIL_MAX,
  terrainHeightAt,
  freeQuaternion,
  addTrailPoint,
  trimTrailFront
} from './free-flight.js';

/* ─── Free-flight camera: orbit around the drone (Path-view style) ───
   The camera always looks at the drone from an orbiting pose in the local
   east-north-up frame at the drone (world-fixed azimuth, so turning the
   drone does not swing the view — same feel as the Path-view camera).
   Left-drag orbits, right-drag dollies, wheel / + - keys / on-screen + -
   buttons zoom. The opening pose frames the whole zone cage; zooming in
   reaches a close-up just outside the 0.37 m airframe. */
const FREE_ORBIT_ZOOM_MIN = 0.9; // m — camera-to-drone floor
const FREE_ORBIT_ZOOM_MAX = 1800; // m — camera-to-drone ceiling
const FREE_ORBIT_WHEEL = 1.2; // distance factor per wheel notch
const FREE_ORBIT_KEY = 1.12; // distance factor per key / button step
const FREE_ORBIT_DRAG = 0.004; // right-drag dolly rate (per pixel)

export function freeEnu(pos) {
  return Cesium.Transforms.eastNorthUpToFixedFrame(pos);
}
export function freeEnuUp(pos) {
  const enu = freeEnu(pos);
  const c = Cesium.Matrix4.getColumn(enu, 2, new Cesium.Cartesian4());
  return Cesium.Cartesian3.normalize(new Cesium.Cartesian3(c.x, c.y, c.z), new Cesium.Cartesian3());
}
export function freeCameraUp(dir, upRef) {
  const right = Cesium.Cartesian3.normalize(
    Cesium.Cartesian3.cross(dir, upRef, new Cesium.Cartesian3()),
    new Cesium.Cartesian3()
  );
  return Cesium.Cartesian3.normalize(
    Cesium.Cartesian3.cross(right, dir, new Cesium.Cartesian3()),
    new Cesium.Cartesian3()
  );
}
export function lockFreeCameraControls() {
  const c = viewer.scene.screenSpaceCameraController;
  c.enableInputs = false; // Cesium's own controls stay off (orbit/zoom are ours)
  c.enableRotate = false;
  c.enableTranslate = false;
  c.enableZoom = false;
  c.enableTilt = false;
  c.enableLook = false;
}
function setFreeCameraPose(pos, target) {
  const dir = Cesium.Cartesian3.normalize(
    Cesium.Cartesian3.subtract(target, pos, new Cesium.Cartesian3()),
    new Cesium.Cartesian3()
  );
  const up = freeCameraUp(dir, freeEnuUp(target));
  viewer.camera.setView({ destination: pos, orientation: { direction: dir, up } });
}
export function applyFreeOrbitPose() {
  if (!sim.FREE || !viewer || PIP.busy) return;
  const enu = freeEnu(sim.FREE.pos);
  const ce = Math.cos(sim.FREE.orbitEl),
    se = Math.sin(sim.FREE.orbitEl);
  const off = new Cesium.Cartesian3(
    sim.FREE.orbitD * ce * Math.cos(sim.FREE.orbitAz),
    sim.FREE.orbitD * ce * Math.sin(sim.FREE.orbitAz),
    sim.FREE.orbitD * se
  );
  const camWorld = Cesium.Matrix4.multiplyByPoint(enu, off, new Cesium.Cartesian3());
  // Keep the camera above the terrain: the opening shot sits on the ground
  // and low orbits hug the relief, so never let it sink below the surface.
  try {
    const carto = Cesium.Cartographic.fromCartesian(camWorld);
    const ground = viewer.scene.globe.getHeight(carto);
    if (typeof ground === 'number' && isFinite(ground)) {
      const minH = ground + 0.45;
      if (carto.height < minH) {
        carto.height = minH;
        Cesium.Cartographic.toCartesian(carto, Cesium.Ellipsoid.WGS84, camWorld);
      }
    }
  } catch (e) {}
  setFreeCameraPose(camWorld, sim.FREE.pos);
}
function setFreeOrbitDistance(d) {
  if (!sim.FREE) return;
  sim.FREE.orbitD = Math.max(FREE_ORBIT_ZOOM_MIN, Math.min(FREE_ORBIT_ZOOM_MAX, d));
}
const FREE_GROUND_SHOT_DIST = 6.5; // m — opening camera distance from the drone
const FREE_GROUND_EYE = 1.05; // m — opening camera height above the terrain (near level with the drone)
export function initFreeCamera() {
  // Opening shot: the camera starts on the ground beside the home pad, at
  // eye height, framing the landed drone at its real 0.37 m size (looking
  // north over the drone from the south side). Zoom out with the wheel to
  // reveal the rest of the geofence cage; orbit / zoom freely from there.
  const az = -Math.PI / 2; // camera offset direction: due south
  const d = FREE_GROUND_SHOT_DIST;
  let southPt = sim.FREE.centroid;
  try {
    southPt = turf.destination(turf.point(sim.FREE.centroid), d, 180, { units: 'meters' }).geometry.coordinates;
  } catch (e) {}
  const camGround = terrainHeightAt(southPt[0], southPt[1], 0) + FREE_GROUND_EYE;
  const posCarto = Cesium.Cartographic.fromCartesian(sim.FREE.pos);
  let dhM = horizontalDistance(sim.FREE.centroid[0], sim.FREE.centroid[1], southPt[0], southPt[1]);
  if (!(dhM > 0.5)) dhM = d;
  const vz = camGround - posCarto.height;
  const el = Math.max(ORBIT_EL_MIN, Math.min(ORBIT_EL_MAX, Math.atan2(vz, dhM)));
  sim.FREE.orbitAz = az;
  sim.FREE.orbitEl = el;
  sim.FREE.orbitD = Math.sqrt(dhM * dhM + vz * vz);
  if (Math.abs(el - Math.atan2(vz, dhM)) > 1e-6) {
    // elevation clamped: keep the horizontal stand-off and recompute range
    sim.FREE.orbitD = Math.max(FREE_ORBIT_ZOOM_MIN, dhM / Math.cos(el));
  }
  sim.FREE.camMode = 'orbit';
  applyFreeOrbitPose();
}
/* Pointer orbit (same feel as the Path-view camera): left-drag orbits
   around the drone, right-drag dollies in/out, drone stays centred. */
let freeOrbitBound = false;
export function bindFreeOrbit() {
  if (freeOrbitBound) return;
  freeOrbitBound = true;
  let dragging = false,
    mode = 0,
    lastX = 0,
    lastY = 0;
  function inViewport(t) {
    return t === viewer.scene.canvas || viewer.container.contains(t);
  }
  window.addEventListener(
    'pointerdown',
    (e) => {
      if (!sim.FREE || dragging || !inViewport(e.target)) return;
      if (e.button !== 0 && e.button !== 2) return;
      dragging = true;
      mode = e.button === 2 ? 2 : 1;
      lastX = e.clientX;
      lastY = e.clientY;
    },
    true
  );
  window.addEventListener(
    'pointermove',
    (e) => {
      if (!dragging || !sim.FREE) return;
      const dx = e.clientX - lastX,
        dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      if (!dx && !dy) return;
      if (mode === 1) {
        sim.FREE.orbitAz -= dx * ORBIT_RATE;
        sim.FREE.orbitEl = Math.max(ORBIT_EL_MIN, Math.min(ORBIT_EL_MAX, sim.FREE.orbitEl + dy * ORBIT_RATE));
      } else {
        setFreeOrbitDistance(sim.FREE.orbitD * Math.exp(dy * FREE_ORBIT_DRAG));
      }
      e.preventDefault();
    },
    true
  );
  window.addEventListener(
    'pointerup',
    () => {
      dragging = false;
    },
    true
  );
  window.addEventListener(
    'pointercancel',
    () => {
      dragging = false;
    },
    true
  );
  window.addEventListener(
    'contextmenu',
    (e) => {
      if (sim.FREE && inViewport(e.target)) e.preventDefault();
    },
    true
  );
}

function clampUnit(v) {
  return v < -1 ? -1 : v > 1 ? 1 : v;
}

export function stepFreeFlight() {
  if (!sim.FREE || PIP.busy) return;
  const now = performance.now();
  if (!sim.FREE.lastFrame) {
    sim.FREE.lastFrame = now;
    return;
  }
  const dt = Math.min(0.1, Math.max(0, (now - sim.FREE.lastFrame) / 1000));
  sim.FREE.lastFrame = now;
  if (dt <= 0) return;

  // Mode 2 (DJI): left stick = altitude + yaw, right stick = forward/back +
  // strafe. Keyboard keys and the desktop pad add to the analog sticks and
  // everything is clamped to [-1, 1]; centred sticks mean hover in place.
  const k = sim.FREE.keys,
    pd = sim.FREE.pad,
    st = sim.FREE.stick;
  const kbFwd = (k.forward || pd.forward ? 1 : 0) - (k.backward || pd.backward ? 1 : 0);
  const kbStrafe = (k.strafeRight || pd.strafeRight ? 1 : 0) - (k.strafeLeft || pd.strafeLeft ? 1 : 0);
  const kbYaw = (k.yawRight || pd.yawRight ? 1 : 0) - (k.yawLeft || pd.yawLeft ? 1 : 0);
  const kbVert = (k.up || pd.up ? 1 : 0) - (k.down || pd.down ? 1 : 0);
  let fwd = clampUnit(kbFwd - st.ry); // stick pushed up -> forward
  let strafe = clampUnit(kbStrafe + st.rx); // stick pushed right -> strafe right
  let yaw = clampUnit(kbYaw + st.lx); // stick pushed right -> turn right
  let vert = clampUnit(kbVert - st.ly); // stick pushed up -> climb
  const boost = k.boost ? FLY_BOOST : 1;
  const command = fwd !== 0 || strafe !== 0 || yaw !== 0 || vert !== 0;

  // On the pad the drone stays perfectly still until the first flight
  // command: no drift, no residual speed, nothing can resume by itself.
  if (!sim.FREE.airborne) {
    if (!command) {
      sim.FREE.speed = 0;
      sim.FREE.prevLon = sim.FREE.lon;
      sim.FREE.prevLat = sim.FREE.lat;
      // Finer terrain tiles keep streaming in after the first sample: follow
      // them, or the drone floats above / sinks into the pad until take-off.
      const padH = terrainHeightAt(sim.FREE.lon, sim.FREE.lat, sim.FREE.groundH);
      if (padH !== sim.FREE.groundH) {
        sim.FREE.groundH = padH;
        sim.FREE.pos = Cesium.Cartesian3.fromDegrees(
          sim.FREE.lon,
          sim.FREE.lat,
          padH + sim.FREE.altAGL + DRONE_REST_OFFSET
        );
        sim.FREE.groundPos = Cesium.Cartesian3.fromDegrees(sim.FREE.lon, sim.FREE.lat, padH);
      }
      return;
    }
    sim.FREE.airborne = true;
    // The automatic lift-off starts on any first command EXCEPT a climb.
    // Pressing climb (R) climbs by hand at FLY_CLIMB_RATE: it must not throw
    // the drone up to 70 % of the ceiling.
    if (vert === 0) {
      sim.FREE.takeoffActive = true;
      sim.FREE.takeoffStart = now;
      sim.FREE.takeoffFrom = 0;
      sim.FREE.takeoffTo = sim.FREE.takeoffAlt;
      sim.FREE.takeoffDur = Math.max(2.6, sim.FREE.takeoffAlt / 15);
    }
  }

  // Any altitude input during an automatic lift-off hands control back to the
  // pilot from the current height (the lift-off used to swallow R / F).
  if (sim.FREE.takeoffActive && vert !== 0) sim.FREE.takeoffActive = false;

  // Smooth the inputs: a held key used to give full speed instantly and a
  // released one stopped the drone dead (0 <-> 12 m/s in one frame), which
  // made the controls jerky. The raw values above still decide take-off and
  // hand-over; the motion below follows these eased ones.
  const cmd = sim.FREE.cmd || (sim.FREE.cmd = { fwd: 0, strafe: 0, yaw: 0, vert: 0 });
  function easeCmd(cur, target, rate) {
    const v = cur + (target - cur) * (1 - Math.exp(-rate * dt));
    return target === 0 && Math.abs(v) < 0.01 ? 0 : v;
  }
  cmd.fwd = easeCmd(cmd.fwd, fwd, 5);
  cmd.strafe = easeCmd(cmd.strafe, strafe, 5);
  cmd.yaw = easeCmd(cmd.yaw, yaw, 8);
  cmd.vert = easeCmd(cmd.vert, vert, 7);
  fwd = cmd.fwd;
  strafe = cmd.strafe;
  yaw = cmd.yaw;
  vert = cmd.vert;

  let moved = false;

  if (yaw !== 0) {
    sim.FREE.heading = (sim.FREE.heading + yaw * FLY_YAW_RATE * dt + 360) % 360;
    moved = true;
  }

  if (fwd !== 0 || strafe !== 0) {
    const hRad = (sim.FREE.heading * Math.PI) / 180;
    // Forward = (sin h, cos h) east/north; right = (cos h, -sin h).
    let eComp = fwd * Math.sin(hRad) + strafe * Math.cos(hRad);
    let nComp = fwd * Math.cos(hRad) - strafe * Math.sin(hRad);
    let mag = Math.sqrt(eComp * eComp + nComp * nComp);
    if (mag > 1) {
      eComp /= mag;
      nComp /= mag;
      mag = 1;
    }
    const dist = FLY_SPEED * boost * dt * mag;
    if (dist > 0) {
      const brg = (toDegrees(Math.atan2(eComp, nComp)) + 360) % 360;
      const dest = turf.destination(turf.point([sim.FREE.lon, sim.FREE.lat]), dist, brg, { units: 'meters' });
      const nc = dest.geometry.coordinates;
      if (turf.booleanPointInPolygon(turf.point([nc[0], nc[1]]), sim.FREE.poly)) {
        sim.FREE.lon = nc[0];
        sim.FREE.lat = nc[1];
        sim.FREE.trailMoved += dist;
        moved = true;
      } else {
        // Snap to the furthest point still inside the geofence (binary
        // search) so the drone stops dead on the boundary instead of
        // creeping on short frames, then raise the coral boundary alert.
        let lo = 0,
          hi = dist;
        for (let bi = 0; bi < 10; bi++) {
          const bm = (lo + hi) / 2;
          const bp = turf.destination(turf.point([sim.FREE.lon, sim.FREE.lat]), bm, brg, { units: 'meters' }).geometry
            .coordinates;
          if (turf.booleanPointInPolygon(turf.point([bp[0], bp[1]]), sim.FREE.poly)) lo = bm;
          else hi = bm;
        }
        if (lo > 0.01) {
          const np = turf.destination(turf.point([sim.FREE.lon, sim.FREE.lat]), lo * 0.9999, brg, { units: 'meters' })
            .geometry.coordinates;
          sim.FREE.lon = np[0];
          sim.FREE.lat = np[1];
          sim.FREE.trailMoved += lo;
          moved = true;
        }
        triggerBoundaryHit();
      }
    }
  }

  const altBeforeStep = sim.FREE.altAGL;
  if (sim.FREE.takeoffActive) {
    // Automatic smooth takeoff: gentle lift-off, fluid climb, soft settle,
    // capped below the zone ceiling (takeoffTo <= maxAlt).
    const tk = Math.min(1, (now - sim.FREE.takeoffStart) / (sim.FREE.takeoffDur * 1000));
    const eased = tk * tk * (3 - 2 * tk);
    sim.FREE.altAGL = sim.FREE.takeoffFrom + (sim.FREE.takeoffTo - sim.FREE.takeoffFrom) * eased;
    if (sim.FREE.altAGL > sim.FREE.maxAlt) sim.FREE.altAGL = sim.FREE.maxAlt;
    moved = true;
    if (tk >= 1) {
      sim.FREE.altAGL = sim.FREE.takeoffTo;
      sim.FREE.takeoffActive = false;
    }
  } else if (vert !== 0) {
    const nextAlt = sim.FREE.altAGL + vert * FLY_CLIMB_RATE * dt;
    if (nextAlt > sim.FREE.maxAlt) {
      sim.FREE.altAGL = sim.FREE.maxAlt;
      if (vert > 0) triggerCeilingHit();
    } else if (nextAlt < 0) {
      sim.FREE.altAGL = 0;
      if (vert < 0) triggerGroundHit();
    } else {
      sim.FREE.altAGL = nextAlt;
      moved = true;
    }
  }
  // A climb or descent also lays breadcrumbs: without this, a vertical move
  // left no samples and the path became one straight segment from the ground
  // to the altitude reached, drawn in a single colour.
  sim.FREE.trailMoved += Math.abs(sim.FREE.altAGL - altBeforeStep);
  if (moved) dismissFlightHint();

  // Measured horizontal ground speed for the HUD
  const stepDist = horizontalDistance(sim.FREE.prevLon, sim.FREE.prevLat, sim.FREE.lon, sim.FREE.lat);
  sim.FREE.speed = stepDist / dt;
  sim.FREE.flown += stepDist;
  if (sim.FREE.altAGL > sim.FREE.altMax) sim.FREE.altMax = sim.FREE.altAGL;
  sim.FREE.prevLon = sim.FREE.lon;
  sim.FREE.prevLat = sim.FREE.lat;

  const gH = terrainHeightAt(sim.FREE.lon, sim.FREE.lat, sim.FREE.groundH);
  sim.FREE.groundH = gH;
  sim.FREE.pos = Cesium.Cartesian3.fromDegrees(sim.FREE.lon, sim.FREE.lat, gH + sim.FREE.altAGL + DRONE_REST_OFFSET);
  sim.FREE.groundPos = Cesium.Cartesian3.fromDegrees(sim.FREE.lon, sim.FREE.lat, gH);
  sim.FREE.quat = freeQuaternion(sim.FREE);

  if (sim.FREE.trailMoved >= FLY_TRAIL_STEP) {
    sim.FREE.trailMoved = 0;
    sim.FREE.trailPositions.push(Cesium.Cartesian3.clone(sim.FREE.pos));
    sim.FREE.trail2D.push([sim.FREE.lon, sim.FREE.lat]);
    sim.FREE.trailAlt.push(sim.FREE.altAGL);
    addTrailPoint(sim.FREE.pos, sim.FREE.altAGL);
    if (sim.FREE.trailPositions.length > FLY_TRAIL_MAX) {
      sim.FREE.trailPositions.shift();
      sim.FREE.trail2D.shift();
      sim.FREE.trailAlt.shift();
      trimTrailFront();
    }
  }
}

function triggerBoundaryHit() {
  sim.FREE.hitUntil = Date.now() + 450;
  showGeoAlert('GEOFENCE LIMIT — zone boundary', 'hit');
}

function triggerCeilingHit() {
  sim.FREE.ceilUntil = Date.now() + 450;
  showGeoAlert('CEILING ' + Math.round(sim.FREE.maxAlt) + ' m AGL — maximum altitude', 'amber');
}

function triggerGroundHit() {
  showGeoAlert('GROUND — minimum altitude', 'amber');
}

function showGeoAlert(text, kind) {
  if (!sim.FREE) return;
  const el = document.getElementById('geoAlert');
  const txt = document.getElementById('geoAlertText');
  if (txt.textContent !== text) txt.textContent = text;
  el.className = 'show' + (kind === 'amber' ? ' amber' : '');
  if (sim.FREE.alertTimer) clearTimeout(sim.FREE.alertTimer);
  sim.FREE.alertTimer = setTimeout(() => {
    el.className = '';
  }, 1100);
}

function dismissFlightHint() {
  if (sim.FLY_HINT_DONE) return;
  sim.FLY_HINT_DONE = true;
  const h = document.getElementById('flightHint');
  if (h) h.classList.add('hide');
}

export function bindFreeFlightInput() {
  const keyMap = {
    KeyW: 'forward',
    ArrowUp: 'forward',
    KeyS: 'backward',
    ArrowDown: 'backward',
    KeyA: 'strafeLeft',
    ArrowLeft: 'strafeLeft',
    KeyD: 'strafeRight',
    ArrowRight: 'strafeRight',
    KeyQ: 'yawLeft',
    KeyE: 'yawRight',
    KeyR: 'up',
    KeyF: 'down',
    ShiftLeft: 'boost',
    ShiftRight: 'boost'
  };
  window.addEventListener('keydown', (e) => {
    if (!sim.FREE || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'Equal' || e.code === 'NumpadAdd') {
      setFreeOrbitDistance(sim.FREE.orbitD / FREE_ORBIT_KEY);
      e.preventDefault();
      return;
    }
    if (e.code === 'Minus' || e.code === 'NumpadSubtract') {
      setFreeOrbitDistance(sim.FREE.orbitD * FREE_ORBIT_KEY);
      e.preventDefault();
      return;
    }
    const act = keyMap[e.code];
    if (!act) return;
    sim.FREE.keys[act] = true;
    e.preventDefault();
  });
  window.addEventListener('keyup', (e) => {
    if (!sim.FREE) return;
    const act = keyMap[e.code];
    if (!act) return;
    sim.FREE.keys[act] = false;
    e.preventDefault();
  });
  window.addEventListener('blur', () => {
    if (sim.FREE) {
      sim.FREE.keys = {};
      sim.FREE.pad = {};
    }
    resetTouchSticks();
    document.querySelectorAll('#flightPad .pad-btn.active').forEach((b) => {
      b.classList.remove('active');
    });
  });

  // On-screen pad — pointer events so mouse and touch share one code path
  document.querySelectorAll('#flightPad .pad-btn').forEach((btn) => {
    const act = btn.getAttribute('data-act');
    function release() {
      if (sim.FREE && act) sim.FREE.pad[act] = false;
      btn.classList.remove('active');
    }
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (!sim.FREE || !act) return;
      sim.FREE.pad[act] = true;
      btn.classList.add('active');
      try {
        btn.setPointerCapture(e.pointerId);
      } catch (err) {}
    });
    btn.addEventListener('pointerup', (e) => {
      e.preventDefault();
      release();
    });
    btn.addEventListener('pointercancel', release);
    btn.addEventListener('lostpointercapture', release);
    btn.addEventListener('contextmenu', (e) => {
      e.preventDefault();
    });
  });

  bindTouchSticks();
  bindFreeZoomInput();

  // Any click inside the simulator grabs keyboard focus; the hint stays until
  // the drone actually moves (orbiting the camera does not dismiss it).
  window.addEventListener(
    'pointerdown',
    () => {
      window.focus();
    },
    true
  );
}

/* ─── Free-flight zoom input: wheel + on-screen + / − buttons ────── */
let freeZoomBound = false;
function bindFreeZoomInput() {
  if (freeZoomBound) return;
  freeZoomBound = true;
  // Wheel zooms the camera around the drone anywhere over the simulator
  // (including over the HUD / PiP / panels), except on the controls.
  window.addEventListener(
    'wheel',
    (e) => {
      if (!sim.FREE) return;
      const t = e.target;
      if (t && t.closest && t.closest('#flightPad, #zoomCtl, #touchSticks, #controls')) return;
      e.preventDefault();
      const unit = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1;
      const notches = Math.max(-3, Math.min(3, (e.deltaY * unit) / 100));
      if (!notches) return;
      setFreeOrbitDistance(sim.FREE.orbitD * Math.pow(FREE_ORBIT_WHEEL, notches));
    },
    { passive: false, capture: true }
  );
  document.querySelectorAll('#zoomCtl [data-zoom]').forEach((btn) => {
    const dir = btn.getAttribute('data-zoom');
    let timer = null;
    function step() {
      if (!sim.FREE) return;
      setFreeOrbitDistance(sim.FREE.orbitD * (dir === 'in' ? 1 / FREE_ORBIT_KEY : FREE_ORBIT_KEY));
    }
    function stop() {
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
      btn.classList.remove('active');
    }
    btn.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      if (timer) clearInterval(timer);
      btn.classList.add('active');
      step();
      timer = setInterval(step, 60);
      try {
        btn.setPointerCapture(e.pointerId);
      } catch (err) {}
    });
    btn.addEventListener('pointerup', stop);
    btn.addEventListener('pointercancel', stop);
    btn.addEventListener('lostpointercapture', stop);
    btn.addEventListener('contextmenu', (e) => {
      e.preventDefault();
    });
  });
}

/* ─── Touch sticks: DJI-style dual virtual joysticks ──────────────
   Left stick = altitude + yaw, right stick = forward/back + strafe.
   Pointer events with capture give true multitouch (one pointer per
   stick) and never rely on the keyboard. */
const STICK_DEADZONE = 0.12;
let touchStickResets = [];

function applyStickVector(side, dx, dy, maxR) {
  const el = document.getElementById(side === 'left' ? 'stickLeft' : 'stickRight');
  const knob = el ? el.querySelector('.stick-knob') : null;
  const len = Math.sqrt(dx * dx + dy * dy);
  if (len > maxR) {
    dx = (dx / len) * maxR;
    dy = (dy / len) * maxR;
  }
  if (knob) {
    knob.style.transform = 'translate(-50%, -50%) translate(' + dx.toFixed(1) + 'px, ' + dy.toFixed(1) + 'px)';
  }
  let nx = maxR > 0 ? dx / maxR : 0;
  let ny = maxR > 0 ? dy / maxR : 0;
  const mag = Math.min(1, Math.sqrt(nx * nx + ny * ny));
  if (mag < STICK_DEADZONE) {
    nx = 0;
    ny = 0;
  } else {
    const scaled = (mag - STICK_DEADZONE) / (1 - STICK_DEADZONE) / mag;
    nx *= scaled;
    ny *= scaled;
  }
  if (sim.FREE) {
    if (side === 'left') {
      sim.FREE.stick.lx = nx;
      sim.FREE.stick.ly = ny;
    } else {
      sim.FREE.stick.rx = nx;
      sim.FREE.stick.ry = ny;
    }
  }
}

function bindTouchSticks() {
  touchStickResets = [];
  document.querySelectorAll('#touchSticks .stick-zone').forEach((zone) => {
    const side = zone.getAttribute('data-stick');
    const ring = zone.querySelector('.stick-ring');
    const knob = zone.querySelector('.stick-knob');
    if (!side || !ring || !knob) return;
    const st = { id: null, cx: 0, cy: 0, maxR: 32 };

    function fromEvent(e) {
      applyStickVector(side, e.clientX - st.cx, e.clientY - st.cy, st.maxR);
    }
    function release(e) {
      if (st.id === null) return;
      if (e && e.pointerId !== undefined && e.pointerId !== st.id) return;
      st.id = null;
      zone.classList.remove('active');
      applyStickVector(side, 0, 0, st.maxR);
    }
    function resetAll() {
      st.id = null;
      zone.classList.remove('active');
      applyStickVector(side, 0, 0, st.maxR);
    }
    touchStickResets.push(resetAll);

    zone.addEventListener('pointerdown', (e) => {
      if (st.id !== null) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      st.id = e.pointerId;
      const rect = ring.getBoundingClientRect();
      st.cx = rect.left + rect.width / 2;
      st.cy = rect.top + rect.height / 2;
      const knobW = knob.offsetWidth || 54;
      st.maxR = Math.max(24, (ring.clientWidth - knobW) / 2);
      zone.classList.add('active');
      try {
        zone.setPointerCapture(e.pointerId);
      } catch (err) {}
      fromEvent(e);
    });
    zone.addEventListener('pointermove', (e) => {
      if (st.id === null || e.pointerId !== st.id) return;
      e.preventDefault();
      fromEvent(e);
    });
    zone.addEventListener('pointerup', (e) => {
      if (st.id === null || e.pointerId !== st.id) return;
      e.preventDefault();
      release(e);
    });
    zone.addEventListener('pointercancel', (e) => {
      release(e);
    });
    zone.addEventListener('lostpointercapture', (e) => {
      release(e);
    });
    zone.addEventListener('contextmenu', (e) => {
      e.preventDefault();
    });
    zone.addEventListener(
      'touchstart',
      (e) => {
        e.preventDefault();
      },
      { passive: false }
    );
    zone.addEventListener(
      'touchmove',
      (e) => {
        e.preventDefault();
      },
      { passive: false }
    );
  });
}

function resetTouchSticks() {
  if (sim.FREE) {
    sim.FREE.stick.lx = 0;
    sim.FREE.stick.ly = 0;
    sim.FREE.stick.rx = 0;
    sim.FREE.stick.ry = 0;
  }
  for (let i = 0; i < touchStickResets.length; i++) touchStickResets[i]();
}
