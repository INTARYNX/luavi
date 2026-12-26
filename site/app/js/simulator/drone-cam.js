/* Picture-in-picture feed of the camera on board the drone. */

import { sim } from './state.js';
import { viewer, PIP } from './simulator.js';
import { freeEnu, freeEnuUp, freeCameraUp } from './free-controls.js';

/* ─── Drone cam PiP: live on-board FPV feed ─────────────────────
   A camera mounted on the drone's nose renders the same Cesium scene into a
   small picture-in-picture canvas while the main view keeps the locked chase
   camera. The pass is throttled and reuses the single scene: no extra viewer,
   no network. Visible only in Area survey free flight. */
const PIP_INTERVAL_AIR = 150; // ms between FPV frames in flight (main view stays smooth)
const PIP_INTERVAL_IDLE = 420; // ms while waiting on the pad (static view)
const PIP_STATIC_REFRESH = 1000; // ms — slow refresh while the view is static
const PIP_FOV_H = 66; // deg — horizontal field of view inside the PiP crop
const PIP_ASPECT = 1.6; // PiP crop aspect (480 × 300)
const PIP_MAX_FOV = 115; // deg — clamp on very narrow portrait canvases
const PIP_NOSE_FWD = 1.0; // m — camera mount ahead of the drone origin
const PIP_NOSE_UP = 0.35; // m — camera mount above the drone origin
const PIP_PITCH = -10; // deg — slight downward tilt
let pipCanvasCtx = null;
let pipRafId = 0;
let pipTimer = 0;

function pipTargetFov(aspect) {
  const t = Math.tan((PIP_FOV_H * Math.PI) / 360);
  let fov;
  if (aspect >= PIP_ASPECT) {
    // Landscape canvas: Cesium applies fov to the larger (horizontal) axis.
    // The crop keeps the full height, so widen the render until the crop
    // shows PIP_FOV_H horizontally.
    fov = 2 * Math.atan((t * aspect) / PIP_ASPECT);
  } else if (aspect >= 1) {
    // Slightly wide canvas: the crop uses the full width, fov is horizontal.
    fov = (PIP_FOV_H * Math.PI) / 180;
  } else {
    // Portrait canvas: fov applies to the vertical axis and the crop uses the
    // full width, so open the vertical angle until the width covers PIP_FOV_H.
    fov = 2 * Math.atan(t / aspect);
  }
  return Math.min(fov, (PIP_MAX_FOV * Math.PI) / 180);
}

function pipSourceRect(cw, ch) {
  if (cw / ch >= PIP_ASPECT) {
    const sw = ch * PIP_ASPECT;
    return { sx: (cw - sw) / 2, sy: 0, sw, sh: ch };
  }
  const sh = cw / PIP_ASPECT;
  return { sx: 0, sy: (ch - sh) / 2, sw: cw, sh };
}

function droneCamPose() {
  const h = (sim.FREE.heading * Math.PI) / 180;
  const p = (PIP_PITCH * Math.PI) / 180;
  const enu = freeEnu(sim.FREE.pos);
  const off = new Cesium.Cartesian3(Math.sin(h) * PIP_NOSE_FWD, Math.cos(h) * PIP_NOSE_FWD, PIP_NOSE_UP);
  const pos = Cesium.Matrix4.multiplyByPoint(enu, off, new Cesium.Cartesian3());
  const dirLocal = new Cesium.Cartesian3(Math.sin(h) * Math.cos(p), Math.cos(h) * Math.cos(p), Math.sin(p));
  const dir = Cesium.Cartesian3.normalize(
    Cesium.Matrix4.multiplyByPointAsVector(enu, dirLocal, new Cesium.Cartesian3()),
    new Cesium.Cartesian3()
  );
  const up = freeCameraUp(dir, freeEnuUp(pos));
  return { pos, dir, up };
}

function pipSignature() {
  const vc = viewer.canvas;
  const aspect = vc && vc.height ? (vc.width / vc.height).toFixed(3) : '0';
  return (
    sim.FREE.lon.toFixed(6) +
    ',' +
    sim.FREE.lat.toFixed(6) +
    ',' +
    sim.FREE.altAGL.toFixed(2) +
    ',' +
    sim.FREE.heading.toFixed(1) +
    ',' +
    aspect +
    ',' +
    sim.FREE.camMode
  );
}

function renderDroneCam() {
  if (!sim.FREE || !viewer || PIP.busy) return false;
  const canvas = document.getElementById('droneCamCanvas');
  const ctx = pipCanvasCtx;
  if (!canvas || !ctx) return false;
  const vc = viewer.canvas;
  const cw = vc.width,
    ch = vc.height;
  if (!(cw > 0) || !(ch > 0)) return false;
  const cam = viewer.camera;
  const savedPos = Cesium.Cartesian3.clone(cam.positionWC);
  const savedDir = Cesium.Cartesian3.clone(cam.directionWC);
  const savedUp = Cesium.Cartesian3.clone(cam.upWC);
  const savedFov = cam.frustum.fov;
  const t0 = performance.now();
  PIP.busy = true;
  try {
    const pose = droneCamPose();
    const fov = pipTargetFov(cw / ch);
    cam.lookAtTransform(Cesium.Matrix4.IDENTITY);
    cam.setView({ destination: pose.pos, orientation: { direction: pose.dir, up: pose.up } });
    cam.frustum.fov = fov;
    viewer.render();

    const src = pipSourceRect(cw, ch);
    ctx.imageSmoothingEnabled = true;
    if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(vc, src.sx, src.sy, src.sw, src.sh, 0, 0, canvas.width, canvas.height);

    PIP.fov = fov;
    PIP.frames++;
    PIP.last = t0;
    PIP.sig = pipSignature();
    PIP.error = null;
  } catch (e) {
    PIP.error = String(e && e.message ? e.message : e);
    PIP.ready = false; // scene render failed: stop retrying, keep last frame
  } finally {
    // Restore the main camera AND redraw the scene immediately: the PiP pass
    // renders into the shared Cesium canvas, and without this repaint the
    // browser could present the FPV frame for one animation frame (the view
    // appeared to jump / flick while flying).
    cam.frustum.fov = savedFov;
    cam.lookAtTransform(Cesium.Matrix4.IDENTITY);
    cam.setView({ destination: savedPos, orientation: { direction: savedDir, up: savedUp } });
    try {
      viewer.render();
    } catch (e2) {}
    PIP.drawMs = performance.now() - t0;
    PIP.busy = false;
  }
  return true;
}

export function initDroneCamPip() {
  const canvas = document.getElementById('droneCamCanvas');
  if (!canvas) return;
  try {
    pipCanvasCtx = canvas.getContext('2d');
  } catch (e) {
    pipCanvasCtx = null;
  }
  if (!pipCanvasCtx) return;
  PIP.ready = true;
  if (pipRafId) return;
  function loop() {
    pipRafId = requestAnimationFrame(loop);
    if (!PIP.ready || PIP.busy || !sim.FREE || pipTimer) return;
    const waiting = document.getElementById('waiting');
    if (waiting && waiting.style.display !== 'none') return;
    if (document.hidden) return;
    const now = performance.now();
    const interval = sim.FREE.airborne ? PIP_INTERVAL_AIR : PIP_INTERVAL_IDLE;
    if (now - PIP.last < interval) return;
    if (PIP.sig === pipSignature() && now - PIP.last < PIP_STATIC_REFRESH) return;
    // Run the FPV pass in a timer, between animation frames: the canvas is
    // redrawn by Cesium's own next frame before the browser composites.
    pipTimer = setTimeout(() => {
      pipTimer = 0;
      if (!PIP.ready || !sim.FREE || document.hidden) return;
      const w = document.getElementById('waiting');
      if (w && w.style.display !== 'none') return;
      renderDroneCam();
    }, 0);
  }
  pipRafId = requestAnimationFrame(loop);
}
