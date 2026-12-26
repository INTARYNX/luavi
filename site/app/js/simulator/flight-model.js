/* Flight model of the simulator — pure maths, no Cesium, no DOM.

   It turns a route (waypoints + heights) into a flyable profile:
   - corners are rounded with a radius set by the lateral acceleration allowed
     at the speed the drone can hold in that corner (sharp turn = slow, wide
     arc = fast), instead of an instantaneous pivot at constant speed;
   - speed ramps up and down at bounded acceleration/deceleration, climbs at
     the vertical rate, and the time of a segment follows from that profile;
   - wind changes the ground speed along each leg; the drone crabs into the
     crosswind to hold its track (the nose points off the track);
   - the power drawn is integrated into the energy used, and the energy needed
     to fly home from every point gives a return-to-home margin;
   - pitch (acceleration) and roll (turns) come from the accelerations.

   The aircraft is a generic multirotor of the C2 class: it is a plausible
   model to judge a plan, not the data sheet of a given drone. */
const G = 9.81;
const DEG = Math.PI / 180;

const DEFAULTS = {
  cruise: 12, // m/s horizontal airspeed in cruise
  climb: 5, // m/s vertical speed, up and down
  accel: 2.5, // m/s² along the path
  decel: 3, // m/s²
  latAccel: 3, // m/s² lateral acceleration used to size the corners
  minCornerSpeed: 1.5, // m/s
  massKg: 3.5,
  batteryWh: 100,
  reservePct: 20, // part of the battery kept as reserve
  hoverW: 230, // electrical power in hover
  dragK: 0.03, // W per (m/s)³ of horizontal airspeed
  climbEff: 0.6, // efficiency of the climb power
  windLimit: 10 // m/s — above, the plan is flagged
};

function params(over) {
  const p = {};
  for (const k in DEFAULTS) p[k] = DEFAULTS[k];
  if (over) for (const j in over) if (over[j] !== undefined && over[j] !== null) p[j] = over[j];
  return p;
}

/* ── local metric frame (east, north) around a reference point ── */
function frame(lon0, lat0) {
  const R = 6371000;
  const kx = R * Math.cos(lat0 * DEG) * DEG,
    ky = R * DEG;
  return {
    x(lon) {
      return (lon - lon0) * kx;
    },
    y(lat) {
      return (lat - lat0) * ky;
    },
    lon(x) {
      return lon0 + x / kx;
    },
    lat(y) {
      return lat0 + y / ky;
    }
  };
}

function wrapPi(a) {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}
function meanAngle(a, b) {
  // compass angles, shortest way
  return a + wrapPi(b - a) / 2;
}

/* ── 1. rounded corners ──────────────────────────────────────────────
   coords: [[lon, lat], …]. Each interior waypoint with a noticeable turn is
   replaced by an arc tangent to both legs. Speed in the corner v_c follows
   from the turn angle; the radius is v_c² / latAccel, cut short so that two
   neighbouring corners never overlap (then the corner is taken slower).
   Returns { coords, caps } — caps[i] is the speed limit at that point
   (Infinity on straight sections). */
function roundCorners(coords, P) {
  P = P || params();
  // drop consecutive duplicates (< 0.5 m)
  const f = frame(coords[0][0], coords[0][1]);
  const pts = [];
  coords.forEach((c) => {
    const x = f.x(c[0]),
      y = f.y(c[1]);
    const last = pts[pts.length - 1];
    if (!last || Math.hypot(x - last.x, y - last.y) >= 0.5) pts.push({ x, y });
  });
  if (pts.length < 3) {
    return {
      coords: pts.map((p) => {
        return [f.lon(p.x), f.lat(p.y)];
      }),
      caps: pts.map(() => {
        return Infinity;
      })
    };
  }
  const out = [pts[0]],
    caps = [Infinity];
  for (let i = 1; i < pts.length - 1; i++) {
    const A = pts[i - 1],
      B = pts[i],
      C = pts[i + 1];
    const l1 = Math.hypot(B.x - A.x, B.y - A.y),
      l2 = Math.hypot(C.x - B.x, C.y - B.y);
    const u1 = { x: (B.x - A.x) / l1, y: (B.y - A.y) / l1 };
    const u2 = { x: (C.x - B.x) / l2, y: (C.y - B.y) / l2 };
    const cosT = Math.max(-1, Math.min(1, u1.x * u2.x + u1.y * u2.y));
    const theta = Math.acos(cosT); // turn angle, 0 = straight on
    if (theta < 3 * DEG) {
      out.push(B);
      caps.push(Infinity);
      continue;
    }
    if (theta > 160 * DEG) {
      out.push(B);
      caps.push(P.minCornerSpeed);
      continue;
    } // near-reversal: no arc fits, the drone nearly stops

    let cos2 = Math.cos(theta / 2);
    cos2 *= cos2;
    let vc = Math.max(P.minCornerSpeed, P.cruise * cos2);
    let r = (vc * vc) / P.latAccel;
    const tanH = Math.tan(theta / 2);
    let trim = r * tanH;
    const maxTrim = 0.45 * Math.min(l1, l2);
    if (trim > maxTrim) {
      trim = maxTrim;
      r = trim / tanH;
      vc = Math.max(1, Math.sqrt(r * P.latAccel));
    }

    const T1 = { x: B.x - u1.x * trim, y: B.y - u1.y * trim };
    const sign = u1.x * u2.y - u1.y * u2.x > 0 ? 1 : -1; // +1 = left turn
    const n1 = { x: -u1.y * sign, y: u1.x * sign }; // towards the centre
    const Cc = { x: T1.x + n1.x * r, y: T1.y + n1.y * r };
    const a0 = Math.atan2(T1.y - Cc.y, T1.x - Cc.x);
    const steps = Math.max(2, Math.ceil(theta / (15 * DEG)));
    for (let s = 0; s <= steps; s++) {
      const a = a0 + (sign * theta * s) / steps;
      out.push({ x: Cc.x + r * Math.cos(a), y: Cc.y + r * Math.sin(a) });
      caps.push(vc);
    }
  }
  out.push(pts[pts.length - 1]);
  caps.push(Infinity);
  return {
    coords: out.map((p) => {
      return [f.lon(p.x), f.lat(p.y)];
    }),
    caps
  };
}

/* ── 3. survey pattern ───────────────────────────────────────────────
   Parallel sweep lines over a polygon, flown back and forth (boustrophedon).
   The lines run along the polygon's longest edge, which keeps the number of
   turns low. `ring` is [[lon, lat], …]; `spacing` the distance between
   lines in metres. Returns [[lon, lat], …] (line ends, in flying order) or
   null if the polygon is too small to hold a line. */
function surveyPattern(ring, spacing, maxLines) {
  maxLines = maxLines || 150;
  const f = frame(ring[0][0], ring[0][1]);
  const pts = ring.map((c) => {
    return { x: f.x(c[0]), y: f.y(c[1]) };
  });
  const last = pts[pts.length - 1];
  if (pts.length > 1 && Math.hypot(pts[0].x - last.x, pts[0].y - last.y) < 0.5) pts.pop();
  if (pts.length < 3) return null;

  // axis: longest edge
  let best = 0,
    alpha = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i],
      b = pts[(i + 1) % pts.length];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len > best) {
      best = len;
      alpha = Math.atan2(b.y - a.y, b.x - a.x);
    }
  }
  const ca = Math.cos(alpha),
    sa = Math.sin(alpha);
  const rot = pts.map((p) => {
    return { x: p.x * ca + p.y * sa, y: -p.x * sa + p.y * ca };
  });
  let ymin = Infinity,
    ymax = -Infinity;
  rot.forEach((p) => {
    ymin = Math.min(ymin, p.y);
    ymax = Math.max(ymax, p.y);
  });
  const extent = ymax - ymin;
  if (extent < 1) return null;

  const n = Math.max(1, Math.min(maxLines, Math.ceil(extent / Math.max(1, spacing))));
  const out = [];
  for (let k = 0; k < n; k++) {
    const y = ymin + ((k + 0.5) * extent) / n;
    const xs = [];
    for (let e = 0; e < rot.length; e++) {
      const p = rot[e],
        q = rot[(e + 1) % rot.length];
      if ((p.y <= y && q.y > y) || (q.y <= y && p.y > y)) xs.push(p.x + ((y - p.y) * (q.x - p.x)) / (q.y - p.y));
    }
    xs.sort((u, v) => {
      return u - v;
    });
    let segs = [];
    for (let m = 0; m + 1 < xs.length; m += 2) if (xs[m + 1] - xs[m] >= 1) segs.push([xs[m], xs[m + 1]]);
    if (k % 2 === 1) {
      segs.reverse();
      segs = segs.map((sg) => {
        return [sg[1], sg[0]];
      });
    }
    segs.forEach((sg) => {
      [sg[0], sg[1]].forEach((x) => {
        out.push({ x: x * ca - y * sa, y: x * sa + y * ca });
      });
    });
  }
  if (!out.length) return null;
  return out.map((p) => {
    return [f.lon(p.x), f.lat(p.y)];
  });
}

/* ── 2. profile along the route ──────────────────────────────────────
   points: [{ lon, lat, h, g, cap }] — h the flight height (ellipsoid), g the
   ground height under it, cap an optional speed limit (m/s). The first and
   last points are the takeoff and landing spots (speed 0).
   wind: { speed (m/s), from (° compass, direction the wind comes FROM) }.
   Returns arrays aligned with the (possibly subdivided) points. */
function simulate(points, P, wind) {
  P = P || params();
  wind = wind || { speed: 0, from: 0 };
  const ws = Math.max(0, Number(wind.speed) || 0);
  const wTo = ((Number(wind.from) || 0) + 180) * DEG; // direction the wind blows to
  const wE = ws * Math.sin(wTo),
    wN = ws * Math.cos(wTo);

  // subdivide long legs (vertical legs especially) so the speed profile is
  // sampled finely enough: a ramp does not fit inside one 60 m segment
  const pts = [];
  for (let i = 0; i < points.length; i++) {
    pts.push(points[i]);
    if (i === points.length - 1) break;
    const a = points[i],
      b = points[i + 1];
    const f0 = frame(a.lon, a.lat);
    const hz = Math.hypot(f0.x(b.lon), f0.y(b.lat)),
      vt = Math.abs(b.h - a.h);
    const L = Math.hypot(hz, vt);
    const step = hz < 0.5 ? 10 : 25;
    const n = Math.ceil(L / step);
    for (let k = 1; k < n; k++) {
      const q = k / n;
      pts.push({
        lon: a.lon + (b.lon - a.lon) * q,
        lat: a.lat + (b.lat - a.lat) * q,
        h: a.h + (b.h - a.h) * q,
        g: a.g + (b.g - a.g) * q,
        cap: Infinity
      });
    }
  }

  const N = pts.length;
  const fr = frame(pts[0].lon, pts[0].lat);
  const X = [],
    Y = [],
    Z = [];
  pts.forEach((p) => {
    X.push(fr.x(p.lon));
    Y.push(fr.y(p.lat));
    Z.push(p.h);
  });

  // segments
  const nSeg = N - 1;
  const seg = [];
  let infeasibleM = 0,
    maxCrab = 0;
  for (let s = 0; s < nSeg; s++) {
    const dx = X[s + 1] - X[s],
      dy = Y[s + 1] - Y[s],
      dz = Z[s + 1] - Z[s];
    const lh = Math.hypot(dx, dy),
      l3 = Math.hypot(lh, dz);
    const sg = {
      dx,
      dy,
      dz,
      lh,
      L: Math.max(l3, 1e-6),
      track: null,
      crab: 0,
      wPar: 0,
      wPerp: 0,
      shH: 0,
      shV: 0,
      cap: Infinity
    };
    sg.shH = lh / sg.L;
    sg.shV = Math.abs(dz) / sg.L;
    if (lh > 0.5) {
      const T = Math.atan2(dx, dy);
      sg.track = T;
      sg.wPar = wE * Math.sin(T) + wN * Math.cos(T);
      sg.wPerp = wE * Math.cos(T) - wN * Math.sin(T); // + = pushes to the right of the track
      const cross = Math.max(-0.95 * P.cruise, Math.min(0.95 * P.cruise, sg.wPerp));
      let vg = Math.sqrt(P.cruise * P.cruise - cross * cross) + sg.wPar;
      const feasible = Math.abs(sg.wPerp) < 0.95 * P.cruise && vg >= 1.5;
      if (!feasible) infeasibleM += lh;
      vg = Math.max(1.5, vg);
      sg.crab = -Math.asin(cross / P.cruise); // nose into the wind
      maxCrab = Math.max(maxCrab, Math.abs(sg.crab));
      sg.cap = vg / Math.max(sg.shH, 1e-6);
    }
    if (sg.shV > 1e-6) sg.cap = Math.min(sg.cap, P.climb / sg.shV);
    seg.push(sg);
  }
  // track and crab of every leg; vertical legs take those of the nearest
  // horizontal one (before it, else after it)
  const trk = [],
    crb = [];
  for (let s2 = 0; s2 < nSeg; s2++) {
    trk.push(seg[s2].track);
    crb.push(seg[s2].crab);
  }
  for (let s3 = 1; s3 < nSeg; s3++)
    if (trk[s3] === null && trk[s3 - 1] !== null) {
      trk[s3] = trk[s3 - 1];
      crb[s3] = crb[s3 - 1];
    }
  for (let s5 = nSeg - 2; s5 >= 0; s5--)
    if (trk[s5] === null && trk[s5 + 1] !== null) {
      trk[s5] = trk[s5 + 1];
      crb[s5] = crb[s5 + 1];
    }

  // speed limit at each point
  const vlim = [0];
  for (let k2 = 1; k2 < N - 1; k2++) {
    let m = Math.min(seg[k2 - 1].cap, seg[k2].cap, pts[k2].cap === undefined ? Infinity : pts[k2].cap);
    const vertPrev = seg[k2 - 1].lh <= 0.5,
      vertNext = seg[k2].lh <= 0.5;
    if (vertPrev !== vertNext) m *= 0.5; // top of the climb, start of the descent
    vlim.push(m);
  }
  vlim.push(0);

  // forward / backward passes at the allowed accelerations
  const v = vlim.slice();
  v[0] = 0;
  for (let f1 = 0; f1 < nSeg; f1++) v[f1 + 1] = Math.min(v[f1 + 1], Math.sqrt(v[f1] * v[f1] + 2 * P.accel * seg[f1].L));
  v[N - 1] = 0;
  for (let b1 = nSeg - 1; b1 >= 0; b1--)
    v[b1] = Math.min(v[b1], Math.sqrt(v[b1 + 1] * v[b1 + 1] + 2 * P.decel * seg[b1].L));

  // times, distances, energy
  const t = [0],
    d = [0],
    wh = [0];
  const usable = P.batteryWh * (1 - P.reservePct / 100);
  for (let s4 = 0; s4 < nSeg; s4++) {
    const sg4 = seg[s4];
    const vs = v[s4] + v[s4 + 1];
    const dt = vs > 1e-6 ? (2 * sg4.L) / vs : 2 * Math.sqrt((2 * sg4.L) / P.accel);
    sg4.dt = dt;
    sg4.aLong = (v[s4 + 1] * v[s4 + 1] - v[s4] * v[s4]) / (2 * sg4.L);
    t.push(t[s4] + dt);
    d.push(d[s4] + sg4.L);

    // air velocity (horizontal): ground velocity minus the wind
    const gx = sg4.dx / dt,
      gy = sg4.dy / dt;
    const vAir = Math.hypot(gx - wE, gy - wN);
    const vz = sg4.dz / dt;
    const climbW = vz > 0 ? (P.massKg * G * vz) / P.climbEff : Math.max(-0.45 * P.hoverW, P.massKg * G * vz * 0.25);
    const power = P.hoverW + P.dragK * vAir * vAir * vAir + climbW;
    sg4.power = Math.max(0.4 * P.hoverW, power);
    wh.push(wh[s4] + (sg4.power * dt) / 3600);
  }

  // orientation per point
  function segAng(s, which) {
    return trk[s] === null ? 0 : which === 'trk' ? trk[s] : trk[s] + crb[s];
  }
  const track = [],
    nose = [],
    pitch = [],
    roll = [],
    vH = [];
  for (let k3 = 0; k3 < N; k3++) {
    const sa = Math.max(0, k3 - 1),
      sb = Math.min(nSeg - 1, k3);
    const ta = segAng(sa, 'trk'),
      tb = segAng(sb, 'trk');
    const na = segAng(sa, 'nose'),
      nb = segAng(sb, 'nose');
    track.push(meanAngle(ta, tb));
    nose.push(meanAngle(na, nb));
    const shA = seg[sa].shH,
      shB = seg[sb].shH;
    const aH = (seg[sa].aLong * shA + seg[sb].aLong * shB) / 2;
    pitch.push(Math.max(-20 * DEG, Math.min(20 * DEG, -Math.atan(aH / G))));
    const vh = (v[k3] * (shA + shB)) / 2;
    vH.push(vh);
    let rl = 0;
    if (seg[sa].track !== null && seg[sb].track !== null && sa !== sb) {
      const dtc = (seg[sa].dt + seg[sb].dt) / 2;
      const om = wrapPi(seg[sb].track - seg[sa].track) / Math.max(dtc, 1e-3); // + = turning right
      rl = Math.atan((vh * om) / G);
    }
    roll.push(Math.max(-30 * DEG, Math.min(30 * DEG, rl)));
  }

  // return-to-home margin: from each point, fly straight home at cruise
  const home = { x: X[0], y: Y[0] };
  const cruiseW = P.hoverW + P.dragK * Math.pow(P.cruise, 3);
  let minMargin = Infinity,
    atIdx = 0;
  for (let k4 = 0; k4 < N; k4++) {
    const rx = home.x - X[k4],
      ry = home.y - Y[k4];
    const dist = Math.hypot(rx, ry);
    let vgHome = P.cruise;
    if (dist > 1) {
      const th = Math.atan2(rx, ry);
      const wp = wE * Math.sin(th) + wN * Math.cos(th),
        wq = wE * Math.cos(th) - wN * Math.sin(th);
      const cr = Math.max(-0.95 * P.cruise, Math.min(0.95 * P.cruise, wq));
      vgHome = Math.max(1.5, Math.sqrt(P.cruise * P.cruise - cr * cr) + wp);
    }
    const heightAbove = Math.max(0, pts[k4].h - pts[0].h);
    const eRet = (dist > 1 ? (cruiseW * dist) / vgHome : 0) / 3600 + (0.7 * P.hoverW * heightAbove) / P.climb / 3600;
    const margin = usable - wh[k4] - eRet;
    if (margin < minMargin) {
      minMargin = margin;
      atIdx = k4;
    }
  }

  return {
    pts,
    t,
    d,
    wh,
    v,
    vH,
    track,
    nose,
    pitch,
    roll,
    totalWh: wh[N - 1],
    usableWh: usable,
    batteryWh: P.batteryWh,
    reservePct: P.reservePct,
    rth: { minMarginWh: minMargin, atMeters: d[atIdx], atSeconds: t[atIdx] },
    wind: { speed: ws, from: Number(wind.from) || 0, limit: P.windLimit },
    infeasibleM,
    maxCrabDeg: maxCrab / DEG
  };
}

export { params, roundCorners, simulate, surveyPattern, DEFAULTS };
