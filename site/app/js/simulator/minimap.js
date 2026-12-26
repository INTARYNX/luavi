/* Mini-map drawn on a canvas. */

import * as Zones from '../shared/zones.js';
import { sim } from './state.js';
import { altRampColor } from './free-flight.js';
import { droneAlt, polygonsOf } from './zone-watch.js';

export function initMiniMap(flightData) {
  const canvas = document.getElementById('miniCanvas');
  sim.miniCtx = canvas.getContext('2d');
  sim.miniZone = null;
  sim.miniCentroid = null;
  sim.miniPad = 0.0008;
  sim.miniPath = flightData.map((p) => {
    return [p.longitude, p.latitude];
  });
  sim.miniLastLon = sim.miniLastLat = null;
  sim.miniLastHdgRad = 0;
  drawMiniMap();
}

function projectMini(lon, lat) {
  if (!sim.flightBBox) return [0, 0];
  const pad = sim.miniPad;
  const minX = sim.flightBBox[0] - pad,
    maxX = sim.flightBBox[2] + pad;
  const minY = sim.flightBBox[1] - pad,
    maxY = sim.flightBBox[3] + pad;
  const w = sim.miniCtx.canvas.width,
    h = sim.miniCtx.canvas.height;
  const x = ((lon - minX) / (maxX - minX)) * w;
  const y = h - ((lat - minY) / (maxY - minY)) * h;
  return [x, y];
}

export function drawMiniMap(droneLon, droneLat, headingDeg) {
  if (!sim.miniCtx) return;
  const ctx = sim.miniCtx;
  const w = ctx.canvas.width,
    h = ctx.canvas.height;

  ctx.fillStyle = '#1a2535';
  ctx.fillRect(0, 0, w, h);

  // Free flight: mission geofence + flown trail
  if (sim.miniZone && sim.miniZone.length > 1) {
    ctx.beginPath();
    sim.miniZone.forEach((pt, i) => {
      const p = projectMini(pt[0], pt[1]);
      if (i === 0) ctx.moveTo(p[0], p[1]);
      else ctx.lineTo(p[0], p[1]);
    });
    ctx.closePath();
    ctx.fillStyle = 'rgba(192,132,252,0.20)';
    ctx.fill();
    ctx.strokeStyle = sim.FREE && Date.now() < sim.FREE.hitUntil ? '#e8694a' : '#c9a8f5';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  if (sim.FREE && sim.FREE.trail2D && sim.FREE.trail2D.length > 1) {
    ctx.lineWidth = 1.5;
    for (let ti = 1; ti < sim.FREE.trail2D.length; ti++) {
      const pa = projectMini(sim.FREE.trail2D[ti - 1][0], sim.FREE.trail2D[ti - 1][1]);
      const pb = projectMini(sim.FREE.trail2D[ti][0], sim.FREE.trail2D[ti][1]);
      const ta = (sim.FREE.trailAlt && sim.FREE.trailAlt[ti - 1]) || 0;
      const tcol = altRampColor(sim.FREE.maxAlt > 0 ? ta / sim.FREE.maxAlt : 0, 1);
      ctx.strokeStyle =
        'rgb(' +
        Math.round(tcol.red * 255) +
        ',' +
        Math.round(tcol.green * 255) +
        ',' +
        Math.round(tcol.blue * 255) +
        ')';
      ctx.beginPath();
      ctx.moveTo(pa[0], pa[1]);
      ctx.lineTo(pb[0], pb[1]);
      ctx.stroke();
    }
  }

  // Draw nearby zones (filled)
  sim.nearbyZones.forEach((z) => {
    polygonsOf(z.geometry).forEach((poly) => {
      poly.forEach((ring) => {
        ctx.beginPath();
        ring.forEach((pt, i) => {
          const p = projectMini(pt[0], pt[1]);
          if (i === 0) ctx.moveTo(p[0], p[1]);
          else ctx.lineTo(p[0], p[1]);
        });
        ctx.closePath();
        // a zone that does not reach the drone's current altitude is drawn
        // faint and dashed — still visible on the map, but not binding now
        const active = Zones.appliesAt(z.attrs || {}, droneAlt.agl, droneAlt.amsl);
        ctx.fillStyle =
          z.severity === 'danger'
            ? active
              ? 'rgba(232,105,74,0.35)'
              : 'rgba(232,105,74,0.08)'
            : active
              ? 'rgba(232,160,74,0.3)'
              : 'rgba(232,160,74,0.08)';
        ctx.fill();
        ctx.strokeStyle = z.severity === 'danger' ? '#e8694a' : '#e8a04a';
        ctx.lineWidth = 1;
        ctx.setLineDash(active ? [] : [3, 3]);
        ctx.stroke();
        ctx.setLineDash([]);
      });
    });
  });

  // Draw flight path
  if (sim.miniPath.length > 1) {
    ctx.beginPath();
    sim.miniPath.forEach((c, i) => {
      const p = projectMini(c[0], c[1]);
      if (i === 0) ctx.moveTo(p[0], p[1]);
      else ctx.lineTo(p[0], p[1]);
    });
    ctx.strokeStyle = '#a8c8e0';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // Takeoff marker
  const takeoff = sim.miniPath.length ? sim.miniPath[0] : sim.miniCentroid;
  if (takeoff) {
    const t = projectMini(takeoff[0], takeoff[1]);
    ctx.fillStyle = '#7cb87c';
    ctx.beginPath();
    ctx.arc(t[0], t[1], 3, 0, 2 * Math.PI);
    ctx.fill();
  }

  // Drone marker (triangle pointing in actual canvas direction of travel)
  if (typeof droneLon === 'number') {
    const d = projectMini(droneLon, droneLat);

    // Compute heading from previous canvas position to current — this is the visual
    // direction of travel on the mini-map, which is what we want for the arrow.
    let hdgRad = sim.miniLastHdgRad;
    if (typeof headingDeg === 'number') {
      // Free flight: compass heading comes straight from the flight state
      hdgRad = (headingDeg * Math.PI) / 180;
      sim.miniLastHdgRad = hdgRad;
    } else if (sim.miniLastLon !== null) {
      const prev = projectMini(sim.miniLastLon, sim.miniLastLat);
      const dx = d[0] - prev[0],
        dy = d[1] - prev[1];
      if (dx * dx + dy * dy > 0.5) {
        // atan2(dy, dx) gives angle from +X axis. Our triangle's tip is at (0,-6) → points up (-Y).
        // To rotate the "up" tip toward (dx, dy), rotation = atan2(dy, dx) + π/2.
        hdgRad = Math.atan2(dy, dx) + Math.PI / 2;
        sim.miniLastHdgRad = hdgRad;
      }
    }
    sim.miniLastLon = droneLon;
    sim.miniLastLat = droneLat;

    ctx.save();
    ctx.translate(d[0], d[1]);
    ctx.rotate(hdgRad);
    ctx.fillStyle = typeof headingDeg === 'number' ? '#7cb87c' : '#e8694a';
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(5, 5);
    ctx.lineTo(0, 2);
    ctx.lineTo(-5, 5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}
