/* Head-up display and playback controls of the scripted flight. */

import * as Zones from '../shared/zones.js';
import { sim } from './state.js';
import { viewer, toDegrees, setStatus } from './simulator.js';
import { compassHeading, chase } from './camera.js';
import { droneAlt, checkZoneAlert } from './zone-watch.js';
import { drawMiniMap } from './minimap.js';

/* ─── HUD ─────────────────────────────────────── */
export function startHud(posProp, oriProp) {
  if (sim.hudInterval) clearInterval(sim.hudInterval);
  let prevPos = null,
    prevTime = null;
  sim.hudInterval = setInterval(() => {
    if (!viewer || !sim.flightStart || !sim.droneEntity) return;
    const ct = viewer.clock.currentTime;
    const pos = posProp.getValue(ct);
    if (!pos) return;

    const carto = Cesium.Cartographic.fromCartesian(pos);
    const terrainH = viewer.scene.globe.getHeight(carto) || 0;
    const altAgl = Math.max(0, carto.height - terrainH);
    droneAlt.agl = altAgl;
    droneAlt.amsl = carto.height - Zones.GEOID_UNDULATION;

    let speed = 0;
    if (prevPos && prevTime) {
      const dt = Cesium.JulianDate.secondsDifference(ct, prevTime);
      if (dt > 0) speed = Cesium.Cartesian3.distance(pos, prevPos) / dt;
    }
    prevPos = pos.clone();
    prevTime = ct.clone();

    const elapsed = Cesium.JulianDate.secondsDifference(ct, sim.flightStart);
    const prog = Math.max(0, Math.min(1, elapsed / sim.totalFlightSeconds));
    const remaining = Math.max(0, sim.totalFlightSeconds - elapsed);
    const distDone = distanceFlown(elapsed);
    if (sim.flightModelResult) {
      const usedWh = profileAt(sim.flightProfile.wh, elapsed);
      const pct = Math.max(0, 100 - (100 * usedWh) / sim.flightModelResult.batteryWh);
      const battEl = document.getElementById('hudBatt');
      battEl.innerHTML = Math.round(pct) + '<span class="hud-unit">%</span>';
      battEl.style.color = pct <= sim.flightModelResult.reservePct ? '#e8694a' : '';
    }

    let hdg = 0;
    const q = oriProp.getValue(ct);
    if (q) hdg = (toDegrees(compassHeading(pos, q)) + 360) % 360;

    document.getElementById('hudAlt').innerHTML = pad(Math.round(altAgl), 3) + '<span class="hud-unit">m</span>';
    document.getElementById('hudSpeed').innerHTML = speed.toFixed(1) + '<span class="hud-unit">m/s</span>';
    document.getElementById('hudDist').innerHTML = pad(Math.round(distDone), 4) + '<span class="hud-unit">m</span>';
    document.getElementById('hudEta').textContent = formatTime(remaining);
    const eta2 = document.getElementById('hudEta2');
    if (eta2) eta2.textContent = formatTime(remaining);
    document.getElementById('hudHdg').textContent = pad(Math.round(hdg), 3) + '°';
    document.getElementById('hudNeedle').style.transform = 'translate(-50%, -50%) rotate(' + hdg + 'deg)';
    document.getElementById('hudProgress').style.width = prog * 100 + '%';
    document.getElementById('hudProgPct').textContent = Math.round(prog * 100) + '%';

    if (prog >= 1) setStatus('● LANDED', '#a8c8e0');

    // Update mini-map and zone alert
    const carto2 = Cesium.Cartographic.fromCartesian(pos);
    const droneLon = toDegrees(carto2.longitude);
    const droneLat = toDegrees(carto2.latitude);
    drawMiniMap(droneLon, droneLat);
    checkZoneAlert(droneLon, droneLat);
  }, 100);
}

/* Value of a per-point profile array (distance flown, energy used…) after
   `elapsed` seconds, interpolated on the flight profile — climbs are slower
   than cruise, so these are not proportional to time. */
function profileAt(arr, elapsed) {
  const s = sim.flightProfile && sim.flightProfile.seconds;
  if (!s || !s.length || !arr) return 0;
  if (elapsed <= 0) return arr[0];
  if (elapsed >= s[s.length - 1]) return arr[arr.length - 1];
  let lo = 0,
    hi = s.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (s[mid] <= elapsed) lo = mid;
    else hi = mid;
  }
  const span = s[hi] - s[lo];
  return span > 0 ? arr[lo] + ((arr[hi] - arr[lo]) * (elapsed - s[lo])) / span : arr[lo];
}
function distanceFlown(elapsed) {
  return sim.flightProfile ? profileAt(sim.flightProfile.meters, elapsed) : 0;
}

export function pad(n, l) {
  let s = String(Math.max(0, n));
  while (s.length < l) s = '0' + s;
  return s;
}
function formatTime(s) {
  if (!isFinite(s) || s <= 0) return '--:--';
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return pad(m, 2) + ':' + pad(sec, 2);
}

/* ─── Controls ────────────────────────────────── */
export function replay() {
  if (sim.flightStart) {
    viewer.clock.currentTime = sim.flightStart.clone();
    viewer.clock.shouldAnimate = true;
    chase.snap = true; // the drone jumps back to the start: no camera swing
    setStatus('● FLIGHT', '#7cb87c');
    document.getElementById('btnPause').innerHTML =
      '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><rect x="6" y="5" width="4" height="14"/><rect x="14" y="5" width="4" height="14"/></svg> PAUSE';
  }
}
export function togglePause() {
  viewer.clock.shouldAnimate = !viewer.clock.shouldAnimate;
  const btn = document.getElementById('btnPause');
  if (viewer.clock.shouldAnimate) {
    btn.innerHTML =
      '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><rect x="6" y="5" width="4" height="14"/><rect x="14" y="5" width="4" height="14"/></svg> PAUSE';
    setStatus('● FLIGHT', '#7cb87c');
  } else {
    btn.innerHTML =
      '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><polygon points="6,4 20,12 6,20"/></svg> RESUME';
    setStatus('● PAUSED', '#e8a04a');
  }
}
export function setSpeed(m) {
  viewer.clock.multiplier = m;
  document.querySelectorAll('.ctrl-mini').forEach((b) => {
    b.classList.remove('active');
    if (b.getAttribute('data-speed') === String(m)) b.classList.add('active');
  });
}
