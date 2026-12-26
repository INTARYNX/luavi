/**
 * build-drone-glb.mjs — generates app/models/drone.glb
 *
 * A prosumer quadcopter built from scratch (no external asset, no Cesium ion
 * dependency). Pure Node, zero dependencies: writes a binary glTF 2.0 with PBR
 * materials and a spinning-rotor animation.
 *
 *   node scripts/build-drone-glb.mjs
 *
 * Convention: glTF is Y-up, right-handed, metres. The airframe is modelled with
 * the nose towards -Z, and the root node is then rotated 180° about Y so the
 * nose ends up on glTF +Z. Cesium maps glTF +Z onto the entity forward axis
 * (+X = the flight direction), so a nose left on -Z would fly backwards.
 *
 * Geometry comes from four primitives — lathe (surface of revolution), loft
 * (skinned cross-sections), tube (swept section) and rounded box. Each one is
 * emitted as a closed triangle soup, oriented outward, then shaded with a
 * crease angle: fillets come out smooth, real edges stay crisp.
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = resolve(HERE, '..', 'site', 'app', 'models', 'drone.glb');

/* ── tiny vector / matrix helpers ─────────────────────────────────── */
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const lerp = (a, b, t) => a + (b - a) * t;

const ident = () => [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1]
];
const rotY = (a) => {
  const c = Math.cos(a),
    s = Math.sin(a);
  return [
    [c, 0, s],
    [0, 1, 0],
    [-s, 0, c]
  ];
};

/** transform: { m: 3x3 rotation, t: [x,y,z] } */
const T = (t = [0, 0, 0], m = ident()) => ({ m, t });
const apply = (xf, p) => {
  const m = xf.m;
  return [
    m[0][0] * p[0] + m[0][1] * p[1] + m[0][2] * p[2] + xf.t[0],
    m[1][0] * p[0] + m[1][1] * p[1] + m[1][2] * p[2] + xf.t[1],
    m[2][0] * p[0] + m[2][1] * p[1] + m[2][2] * p[2] + xf.t[2]
  ];
};
/** Place a lathe (axis +Y) so its axis points along `dir` at `pos`. */
function aim(pos, dir) {
  const n = norm(dir);
  const h = Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
  const b1 = norm(cross(h, n));
  const b2 = cross(n, b1);
  return T(pos, [
    [b1[0], n[0], b2[0]],
    [b1[1], n[1], b2[1]],
    [b1[2], n[2], b2[2]]
  ]);
}

/** Catmull-Rom interpolation of every numeric field of `keys`, u ∈ [0, 1]. */
function spline(keys, u) {
  const n = keys.length;
  const x = Math.min(Math.max(u, 0), 1) * (n - 1);
  const i = Math.min(Math.floor(x), n - 2);
  const t = x - i;
  const k0 = keys[Math.max(i - 1, 0)],
    k1 = keys[i],
    k2 = keys[i + 1],
    k3 = keys[Math.min(i + 2, n - 1)];
  const out = {};
  for (const f of Object.keys(k1)) {
    const p0 = k0[f],
      p1 = k1[f],
      p2 = k2[f],
      p3 = k3[f];
    out[f] =
      0.5 *
      (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t);
  }
  return out;
}

/** Quadratic Bézier point. */
const bez2 = (a, c, b, t) => {
  const u = 1 - t;
  return [0, 1, 2].map((i) => u * u * a[i] + 2 * u * t * c[i] + t * t * b[i]);
};

/** Soften the interior corners of a 2D polyline (used on lathe profiles). */
function fillet(pts, r, steps = 3) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const [px, py] = pts[i],
      [ax, ay] = pts[i - 1],
      [bx, by] = pts[i + 1];
    const d1 = Math.hypot(px - ax, py - ay),
      d2 = Math.hypot(bx - px, by - py);
    const rr = Math.min(r, d1 / 2, d2 / 2);
    if (rr <= 0) {
      out.push(pts[i]);
      continue;
    }
    const s = [px + ((ax - px) / d1) * rr, py + ((ay - py) / d1) * rr];
    const e = [px + ((bx - px) / d2) * rr, py + ((by - py) / d2) * rr];
    for (let k = 0; k <= steps; k++) {
      const t = k / steps,
        u = 1 - t;
      out.push([u * u * s[0] + 2 * u * t * px + t * t * e[0], u * u * s[1] + 2 * u * t * py + t * t * e[1]]);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

/* ── geometry kernel ──────────────────────────────────────────────── */
class Mesh {
  constructor() {
    this.pos = []; // flat xyz
    this.tris = []; // flat indices
    this.pid = []; // primitive id per triangle
    this.cr = []; // crease angle (radians) per triangle
    this.np = 0; // primitives emitted so far
  }
  get vcount() {
    return this.pos.length / 3;
  }
  P(i) {
    return [this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2]];
  }

  /* A primitive is a run of triangles that smooth together (same id, same
     crease angle) and that are oriented together. */
  begin(crease) {
    this.np++;
    this._cr = (crease * Math.PI) / 180;
    this._first = this.tris.length;
  }
  v(p, xf) {
    const q = xf ? apply(xf, p) : p;
    this.pos.push(q[0], q[1], q[2]);
    return this.pos.length / 3 - 1;
  }
  tri(a, b, c) {
    this.tris.push(a, b, c);
    this.pid.push(this.np);
    this.cr.push(this._cr);
  }
  quad(a, b, c, d) {
    this.tri(a, b, c);
    this.tri(a, c, d);
  }
  /** Close the primitive. Closed solids are oriented outward from their signed
     volume; open sheets pass `hint`, the direction they must face. */
  end(hint) {
    const t = this.tris,
      n = t.length,
      m = (n - this._first) / 3;
    if (!m) return;
    const c = [0, 0, 0];
    for (let i = this._first; i < n; i++) {
      const p = this.P(t[i]);
      c[0] += p[0];
      c[1] += p[1];
      c[2] += p[2];
    }
    c[0] /= m;
    c[1] /= m;
    c[2] /= m;
    let s = 0;
    for (let i = this._first; i < n; i += 3) {
      const a = sub(this.P(t[i]), c),
        b = sub(this.P(t[i + 1]), c),
        d = sub(this.P(t[i + 2]), c);
      const nrm = cross(b, d);
      s += hint ? dot(nrm, hint) : dot(a, nrm);
    }
    if (!hint && Math.abs(s) < 1e-14) console.warn('  ! primitive #' + this.np + ' looks open or degenerate');
    if (s < 0) {
      for (let i = this._first; i < n; i += 3) {
        const tmp = t[i + 1];
        t[i + 1] = t[i + 2];
        t[i + 2] = tmp;
      }
    }
  }

  /** Surface of revolution about +Y. `profile` = [[radius, y], …]: either a
     closed loop (first point repeated at the end) or a run from axis to axis. */
  lathe(profile, xf = T(), { seg = 24, crease = 35, hint } = {}) {
    this.begin(crease);
    const rows = profile.map(([r, y]) => {
      const row = [];
      for (let j = 0; j < seg; j++) {
        const a = (j / seg) * Math.PI * 2;
        row.push(this.v([Math.cos(a) * r, y, Math.sin(a) * r], xf));
      }
      return row;
    });
    for (let i = 0; i < rows.length - 1; i++)
      for (let j = 0; j < seg; j++) {
        const j2 = (j + 1) % seg;
        this.quad(rows[i][j], rows[i][j2], rows[i + 1][j2], rows[i + 1][j]);
      }
    this.end(hint ? apply({ m: xf.m, t: [0, 0, 0] }, hint) : undefined);
  }

  /** Skin a list of closed rings (same point count) with end caps. `strip` caps
     rings made of two chains — the first half, then the same run reversed —
     which a centroid fan would fold over itself. */
  loft(rings, xf = T(), { crease = 50, capStart = true, capEnd = true, strip = false } = {}) {
    this.begin(crease);
    const rows = rings.map((ring) => ring.map((p) => this.v(p, xf)));
    const n = rings[0].length;
    for (let i = 0; i < rows.length - 1; i++)
      for (let j = 0; j < n; j++) {
        const j2 = (j + 1) % n;
        this.quad(rows[i][j], rows[i][j2], rows[i + 1][j2], rows[i + 1][j]);
      }
    // The side quads run j → j+1 on every ring, so the end cap repeats that order
    // and the start cap reverses it: the solid is then wound consistently.
    const cap = (row, ring, reverse) => {
      if (strip) {
        const h = n / 2;
        for (let j = 0; j < h - 1; j++) {
          const a = row[j],
            b = row[j + 1],
            c = row[n - 2 - j],
            d = row[n - 1 - j];
          if (reverse) {
            this.tri(a, c, b);
            this.tri(a, d, c);
          } else {
            this.tri(a, b, c);
            this.tri(a, c, d);
          }
        }
        return;
      }
      const c = [0, 0, 0];
      for (const p of ring) {
        c[0] += p[0];
        c[1] += p[1];
        c[2] += p[2];
      }
      const ci = this.v(mul(c, 1 / n), xf);
      for (let j = 0; j < n; j++) {
        if (reverse) this.tri(ci, row[(j + 1) % n], row[j]);
        else this.tri(ci, row[j], row[(j + 1) % n]);
      }
    };
    if (capStart) cap(rows[0], rings[0], true);
    if (capEnd) cap(rows[rows.length - 1], rings[rings.length - 1], false);
    this.end();
  }

  /** Sweep an elliptical section along a path. `radius` is a number, [rx, ry]
     or a function of t ∈ [0, 1]; `up` fixes the section's vertical axis. */
  tube(path, radius, { seg = 12, crease = 50, up = [0, 1, 0], capStart = true, capEnd = true } = {}) {
    const n = path.length;
    const rings = [];
    for (let i = 0; i < n; i++) {
      const tan = norm(sub(path[Math.min(i + 1, n - 1)], path[Math.max(i - 1, 0)]));
      let b = cross(tan, up);
      if (len(b) < 1e-6) b = cross(tan, [1, 0, 0]);
      b = norm(b);
      const upv = cross(b, tan);
      const r = typeof radius === 'function' ? radius(i / (n - 1)) : radius;
      const [rx, ry] = Array.isArray(r) ? r : [r, r];
      const ring = [];
      for (let j = 0; j < seg; j++) {
        const a = (j / seg) * Math.PI * 2;
        ring.push(add(path[i], add(mul(b, Math.cos(a) * rx), mul(upv, Math.sin(a) * ry))));
      }
      rings.push(ring);
    }
    this.loft(rings, T(), { crease, capStart, capEnd });
  }

  /** Box with a fillet of radius r on every edge. */
  roundedBox(hx, hy, hz, r, xf = T(), { seg = 2, crease = 40 } = {}) {
    const h = [hx, hy, hz];
    r = Math.min(r, hx, hy, hz);
    const axis = (i) => {
      const inner = h[i] - r,
        out = [];
      for (let k = seg; k >= 1; k--) out.push(-(inner + r * Math.tan(((k / seg) * Math.PI) / 4)));
      out.push(-inner, inner);
      for (let k = 1; k <= seg; k++) out.push(inner + r * Math.tan(((k / seg) * Math.PI) / 4));
      return out;
    };
    const co = [axis(0), axis(1), axis(2)];
    this.begin(crease);
    for (let a = 0; a < 3; a++) {
      const u = (a + 1) % 3,
        v = (a + 2) % 3;
      for (const s of [1, -1]) {
        const grid = co[u].map((cu) =>
          co[v].map((cv) => {
            const q = [0, 0, 0];
            q[a] = s * h[a];
            q[u] = cu;
            q[v] = cv;
            const c = q.map((x, i) => Math.max(-(h[i] - r), Math.min(h[i] - r, x)));
            return this.v(add(c, mul(norm(sub(q, c)), r)), xf);
          })
        );
        for (let i = 0; i < grid.length - 1; i++)
          for (let j = 0; j < grid[i].length - 1; j++) {
            // (u, v) = (a+1, a+2) winds towards +a, so the -a face has to be reversed
            if (s > 0) this.quad(grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]);
            else this.quad(grid[i][j], grid[i][j + 1], grid[i + 1][j + 1], grid[i + 1][j]);
          }
      }
    }
    this.end();
  }

  /** Plain box — for parts too small to deserve a fillet. */
  box(hx, hy, hz, xf = T()) {
    this.roundedBox(hx, hy, hz, 0, xf, { seg: 1, crease: 0 });
  }

  /** Drop degenerate triangles, shade with the per-triangle crease angle, weld. */
  finalize() {
    const { pos } = this;
    // 1. drop zero-area triangles
    const tri = [],
      pid = [],
      cr = [];
    for (let i = 0; i < this.tris.length; i += 3) {
      const a = this.tris[i],
        b = this.tris[i + 1],
        c = this.tris[i + 2];
      if (a === b || b === c || a === c) continue;
      if (len(cross(sub(this.P(b), this.P(a)), sub(this.P(c), this.P(a)))) < 1e-12) continue;
      tri.push(a, b, c);
      pid.push(this.pid[i]);
      cr.push(this.cr[i]);
    }
    const nT = tri.length / 3;
    // 2. face normals + areas
    const fn = new Float64Array(nT * 3),
      fa = new Float64Array(nT);
    for (let t = 0; t < nT; t++) {
      const a = this.P(tri[t * 3]),
        b = this.P(tri[t * 3 + 1]),
        c = this.P(tri[t * 3 + 2]);
      const n = cross(sub(b, a), sub(c, a));
      const l = len(n) || 1;
      fn[t * 3] = n[0] / l;
      fn[t * 3 + 1] = n[1] / l;
      fn[t * 3 + 2] = n[2] / l;
      fa[t] = l;
    }
    // 3. corners sharing a position inside a primitive smooth together
    const buckets = new Map();
    for (let t = 0; t < nT; t++)
      for (let k = 0; k < 3; k++) {
        const v = tri[t * 3 + k];
        const key =
          pid[t] +
          '|' +
          Math.round(pos[v * 3] * 1e6) +
          ',' +
          Math.round(pos[v * 3 + 1] * 1e6) +
          ',' +
          Math.round(pos[v * 3 + 2] * 1e6);
        let b = buckets.get(key);
        if (!b) buckets.set(key, (b = []));
        b.push(t * 3 + k);
      }
    // … one normal per triangle corner, not per vertex: a vertex shared by a cap
    // and a wall must keep both normals, or the hard edge between them is lost.
    const cn = new Float32Array(tri.length * 3);
    for (const b of buckets.values())
      for (const ca of b) {
        const ta = (ca / 3) | 0,
          lim = Math.cos(cr[ta]);
        let x = 0,
          y = 0,
          z = 0;
        for (const cb of b) {
          const tb = (cb / 3) | 0;
          if (fn[ta * 3] * fn[tb * 3] + fn[ta * 3 + 1] * fn[tb * 3 + 1] + fn[ta * 3 + 2] * fn[tb * 3 + 2] < lim)
            continue;
          x += fn[tb * 3] * fa[tb];
          y += fn[tb * 3 + 1] * fa[tb];
          z += fn[tb * 3 + 2] * fa[tb];
        }
        const l = Math.hypot(x, y, z) || 1;
        cn[ca * 3] = x / l;
        cn[ca * 3 + 1] = y / l;
        cn[ca * 3 + 2] = z / l;
      }
    // 4. weld identical (position, normal) pairs
    const remap = new Map(),
      outPos = [],
      outNrm = [],
      idx = [];
    for (let i = 0; i < tri.length; i++) {
      const v = tri[i] * 3;
      const key =
        Math.round(pos[v] * 1e6) +
        ',' +
        Math.round(pos[v + 1] * 1e6) +
        ',' +
        Math.round(pos[v + 2] * 1e6) +
        '|' +
        Math.round(cn[i * 3] * 500) +
        ',' +
        Math.round(cn[i * 3 + 1] * 500) +
        ',' +
        Math.round(cn[i * 3 + 2] * 500);
      let w = remap.get(key);
      if (w === undefined) {
        w = outPos.length / 3;
        remap.set(key, w);
        outPos.push(pos[v], pos[v + 1], pos[v + 2]);
        outNrm.push(cn[i * 3], cn[i * 3 + 1], cn[i * 3 + 2]);
      }
      idx.push(w);
    }
    const vcount = outPos.length / 3;
    return {
      pos: new Float32Array(outPos),
      nrm: new Float32Array(outNrm),
      idx: vcount > 65535 ? new Uint32Array(idx) : new Uint16Array(idx),
      triangles: idx.length / 3
    };
  }
}

/* ── the airframe ─────────────────────────────────────────────────── */
const GROUND = -0.084; // y of the plane the feet rest on
const PROP_R = 0.122; // propeller radius
const HALF_PI = Math.PI / 2;

/* Rotor layout: spin = +1 turns counter-clockwise seen from above. Diagonal
   pairs share a direction, as on a real quad. */
const MOTORS = [
  { x: -0.165, z: -0.145, front: true, spin: 1 },
  { x: 0.165, z: -0.145, front: true, spin: -1 },
  { x: -0.145, z: 0.155, front: false, spin: -1 },
  { x: 0.145, z: 0.155, front: false, spin: 1 }
];
for (const m of MOTORS) {
  m.y = m.front ? 0.03 : 0.022; // arm centreline height at the motor
  m.propY = m.y + 0.037; // rotor plane
}

const hull = new Mesh(),
  dark = new Mesh(),
  metal = new Mesh(),
  copper = new Mesh(),
  rubber = new Mesh(),
  glass = new Mesh(),
  accent = new Mesh(),
  ledRed = new Mesh(),
  ledGreen = new Mesh(),
  ledWhite = new Mesh();

/* fuselage: super-elliptic sections lofted from nose (-Z) to tail (+Z) */
const HULL_KEYS = [
  // z, half width, top height, bottom depth, centre height, squareness
  { z: -0.132, w: 0.01, hT: 0.008, hB: 0.008, cy: 0.006, n: 2.2 },
  { z: -0.124, w: 0.024, hT: 0.018, hB: 0.016, cy: 0.006, n: 2.5 },
  { z: -0.105, w: 0.035, hT: 0.026, hB: 0.022, cy: 0.005, n: 2.8 },
  { z: -0.075, w: 0.042, hT: 0.032, hB: 0.027, cy: 0.005, n: 3.0 },
  { z: -0.035, w: 0.046, hT: 0.036, hB: 0.03, cy: 0.005, n: 3.2 },
  { z: 0.02, w: 0.046, hT: 0.036, hB: 0.03, cy: 0.005, n: 3.2 },
  { z: 0.07, w: 0.042, hT: 0.034, hB: 0.028, cy: 0.005, n: 3.0 },
  { z: 0.105, w: 0.034, hT: 0.027, hB: 0.023, cy: 0.006, n: 2.8 },
  { z: 0.124, w: 0.022, hT: 0.018, hB: 0.016, cy: 0.007, n: 2.5 },
  { z: 0.131, w: 0.01, hT: 0.008, hB: 0.008, cy: 0.007, n: 2.2 }
];
const HULL_SAMPLES = 30,
  HULL_RING = 32;

function hullAt(z) {
  let lo = 0,
    hi = 1;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (spline(HULL_KEYS, mid).z < z) lo = mid;
    else hi = mid;
  }
  return spline(HULL_KEYS, (lo + hi) / 2);
}
function hullRaw(z, phi) {
  const k = hullAt(z);
  const c = Math.cos(phi),
    s = Math.sin(phi);
  return [
    k.w * Math.sign(c) * Math.pow(Math.abs(c), 2 / k.n),
    k.cy + (s >= 0 ? k.hT : k.hB) * Math.sign(s) * Math.pow(Math.abs(s), 2 / k.n),
    z
  ];
}
function hullNormal(z, phi) {
  const e = 1e-4;
  return norm(cross(sub(hullRaw(z, phi + e), hullRaw(z, phi - e)), sub(hullRaw(z + e, phi), hullRaw(z - e, phi))));
}
function hullPoint(z, phi, lift = 0) {
  const p = hullRaw(z, phi);
  return lift ? add(p, mul(hullNormal(z, phi), lift)) : p;
}
/** Thin slab that hugs the hull between two z and two angles — liveries,
     panel seams, vents. */
function hullBand(mesh, z0, z1, phi0, phi1, lift, ns = 6, np = 3) {
  const rings = [];
  for (let i = 0; i <= ns; i++) {
    const z = lerp(z0, z1, i / ns),
      ring = [];
    for (let j = 0; j <= np; j++) ring.push(hullPoint(z, lerp(phi0, phi1, j / np), lift));
    for (let j = np; j >= 0; j--) ring.push(hullPoint(z, lerp(phi0, phi1, j / np), lift - 0.003));
    rings.push(ring);
  }
  mesh.loft(rings, T(), { crease: 50, strip: true });
}

{
  const rings = [];
  for (let i = 0; i < HULL_SAMPLES; i++) {
    const s = spline(HULL_KEYS, i / (HULL_SAMPLES - 1));
    const ring = [];
    for (let k = 0; k < HULL_RING; k++) ring.push(hullRaw(s.z, (k / HULL_RING) * Math.PI * 2));
    rings.push(ring);
  }
  hull.loft(rings, T(), { crease: 60 });

  // livery: orange flank stripes, a nose marker and the front shell seam
  for (const side of [0, Math.PI]) {
    hullBand(accent, -0.052, 0.058, side - 0.13, side + 0.13, 0.0012, 8, 3);
    for (const z0 of [0.008, 0.022, 0.036, 0.05]) {
      // cooling vents, lower flank
      const a = side === 0 ? -0.95 : Math.PI + 0.62,
        b = side === 0 ? -0.62 : Math.PI + 0.95;
      hullBand(dark, z0, z0 + 0.008, a, b, 0.0006, 2, 2);
    }
  }
  hullBand(accent, -0.094, -0.088, 1.05, Math.PI - 1.05, 0.001, 1, 10);
  hullBand(dark, 0.0015, 0.0032, 1.0, Math.PI - 1.0, 0.0005, 1, 10);

  // sensor visors wrapping the nose and the tail
  hullBand(dark, -0.1285, -0.117, -0.85, 0.85, 0.0008, 3, 8);
  hullBand(dark, 0.112, 0.1275, -0.85, 0.85, 0.0008, 3, 8);
}

/** Vision / ToF sensor: dark bezel plus a glass lens, seated on the hull. */
function sensor(z, phi, r, lift = 0.0008) {
  const n = hullNormal(z, phi);
  const xf = aim(sub(hullPoint(z, phi, lift), mul(n, 0.003)), n);
  dark.lathe(
    [
      [0, 0],
      [r + 0.0018, 0],
      [r + 0.0018, 0.0042],
      [r, 0.0042],
      [r, 0.0028],
      [0, 0.0028]
    ],
    xf,
    { seg: 16 }
  );
  glass.lathe(
    [
      [0, 0.0028],
      [r, 0.0028],
      [r, 0.004],
      [r * 0.5, 0.0044],
      [0, 0.0045]
    ],
    xf,
    { seg: 16 }
  );
}
for (const s of [1, -1]) {
  sensor(-0.1235, s * 0.5, 0.0052); // forward obstacle sensing
  sensor(0.12, s * 0.5, 0.0046); // rear obstacle sensing
  sensor(0.02, -HALF_PI + s * 0.36, 0.0048); // downward vision
}
sensor(0.052, -HALF_PI, 0.0058); // downward ToF / IR
for (const s of [1, -1]) {
  // belly landing lights
  const n = hullNormal(-0.022, -HALF_PI + s * 0.42);
  ledWhite.roundedBox(0.0045, 0.0009, 0.0105, 0.0006, aim(hullPoint(-0.022, -HALF_PI + s * 0.42, 0.0004), n), {
    seg: 1
  });
}

/* battery pack, latched into the rear top of the hull */
hull.roundedBox(0.031, 0.016, 0.047, 0.006, T([0, 0.034, 0.05]));
dark.lathe(
  [
    [0, 0],
    [0.0058, 0],
    [0.0058, 0.0012],
    [0, 0.0012]
  ],
  T([0, 0.0498, 0.014]),
  { seg: 16 }
);
for (const x of [-0.012, -0.004, 0.004, 0.012]) ledGreen.box(0.0022, 0.0008, 0.0014, T([x, 0.0502, 0.032]));
for (const s of [1, -1]) accent.roundedBox(0.0016, 0.005, 0.01, 0.0012, T([s * 0.0314, 0.0405, 0.05]), { seg: 1 });

/* arms: tapered carbon booms from a folding hinge on the hull to the motor pod */
function armPath(m) {
  const sx = Math.sign(m.x);
  const S = [sx * 0.038, m.front ? 0.018 : 0.013, m.front ? -0.062 : 0.078];
  const M = [m.x, m.y, m.z];
  const C = [lerp(S[0], M[0], 0.45), lerp(S[1], M[1], 0.8), lerp(S[2], M[2], 0.45)];
  const pts = [];
  for (let i = 0; i <= 6; i++) pts.push(bez2(S, C, M, i / 6));
  return { S, M, C, pts };
}
const armRadius = (t) => [lerp(0.0125, 0.0085, t), lerp(0.0095, 0.0075, t)];

for (const m of MOTORS) {
  const sx = Math.sign(m.x);
  const sz = Math.sign(m.z);
  const arm = armPath(m);
  dark.tube(arm.pts, armRadius, { seg: 14, crease: 55 });
  // folding hinge at the shoulder
  dark.lathe(
    fillet(
      [
        [0, -0.013],
        [0.0125, -0.013],
        [0.0125, 0.013],
        [0, 0.013]
      ],
      0.0025,
      2
    ),
    T(arm.S),
    { seg: 16 }
  );
  // orange sleeve on the front booms — the nose marker
  if (m.front) {
    const sleeve = [0.46, 0.56, 0.66, 0.76, 0.86].map((t) => bez2(arm.S, arm.C, arm.M, t));
    accent.tube(
      sleeve,
      (t) => {
        const r = armRadius(lerp(0.46, 0.86, t));
        return [r[0] + 0.0011, r[1] + 0.0011];
      },
      { seg: 14, crease: 55 }
    );
  }

  // motor: pod, visible copper windings, bell with cooling slots, shaft
  const at = T([m.x, m.y, m.z]);
  dark.lathe(
    fillet(
      [
        [0, -0.018],
        [0.013, -0.018],
        [0.0205, -0.006],
        [0.0205, 0.006],
        [0, 0.006]
      ],
      0.003,
      2
    ),
    at,
    { seg: 20 }
  );
  copper.lathe(
    [
      [0, 0.006],
      [0.0178, 0.006],
      [0.0178, 0.0095],
      [0, 0.0095]
    ],
    at,
    { seg: 20 }
  );
  metal.lathe(
    fillet(
      [
        [0, 0.0095],
        [0.0208, 0.0095],
        [0.0208, 0.03],
        [0.01, 0.0322],
        [0.004, 0.0326],
        [0.004, 0.039],
        [0, 0.039]
      ],
      0.0016,
      2
    ),
    at,
    { seg: 24 }
  );
  dark.lathe(
    [
      [0.0212, 0.017],
      [0.0212, 0.0235],
      [0.0195, 0.0235],
      [0.0195, 0.017],
      [0.0212, 0.017]
    ],
    at,
    { seg: 24 }
  );
  // navigation LED: red to the front, green to the rear
  (m.front ? ledRed : ledGreen).box(0.006, 0.0026, 0.0016, T([m.x, m.y - 0.002, m.z + sz * 0.0205]));

  // landing leg with a rubber foot
  const top = [m.x, m.y - 0.014, m.z];
  const foot = [m.x + sx * 0.005, GROUND + 0.006, m.z + sz * 0.006];
  const mid = [lerp(top[0], foot[0], 0.45), lerp(top[1], foot[1], 0.5), lerp(top[2], foot[2], 0.45)];
  dark.tube([top, mid, foot], (t) => lerp(0.0086, 0.006, t), { seg: 12, up: [0, 0, 1] });
  rubber.lathe(
    fillet(
      [
        [0, 0],
        [0.0076, 0],
        [0.0076, 0.01],
        [0, 0.01]
      ],
      0.0025,
      2
    ),
    T([foot[0], GROUND, foot[2]]),
    { seg: 16 }
  );
}

/* gimbal: damping plate, yaw motor, arm, yoke, pitch motors, camera, lens */
const GZ = -0.1,
  GY = -0.052,
  CAM_Z = -0.118;
dark.roundedBox(0.015, 0.003, 0.015, 0.002, T([0, -0.0185, GZ]));
dark.lathe(
  fillet(
    [
      [0, -0.03],
      [0.0105, -0.03],
      [0.0105, -0.0215],
      [0, -0.0215]
    ],
    0.0012,
    2
  ),
  T([0, 0, GZ]),
  { seg: 18 }
);
dark.tube(
  [
    [0, -0.029, GZ],
    [0, -0.04, -0.097],
    [0, -0.049, -0.092],
    [0, GY, -0.09]
  ],
  0.0045,
  { seg: 10, up: [0, 0, 1] }
);
dark.roundedBox(0.027, 0.0042, 0.0042, 0.002, T([0, GY, -0.09]));
for (const s of [1, -1]) {
  dark.tube(
    [
      [s * 0.0235, GY, -0.09],
      [s * 0.0235, GY, -0.118]
    ],
    0.0042,
    { seg: 10 }
  );
  dark.lathe(
    fillet(
      [
        [0, 0],
        [0.0085, 0],
        [0.0085, 0.007],
        [0, 0.007]
      ],
      0.0015,
      2
    ),
    aim([s * 0.0235, GY, CAM_Z], [s, 0, 0]),
    { seg: 16 }
  );
}
dark.roundedBox(0.019, 0.017, 0.02, 0.005, T([0, GY, CAM_Z]));
for (const z of [-0.106, -0.111, -0.116, -0.121, -0.126]) dark.box(0.013, 0.0013, 0.001, T([0, GY + 0.0178, z]));
{
  const lens = aim([0, GY, CAM_Z - 0.02], [0, 0, -1]);
  dark.lathe(
    [
      [0, 0],
      [0.0115, 0],
      [0.0115, 0.006],
      [0, 0.006]
    ],
    lens,
    { seg: 20 }
  );
  metal.lathe(
    fillet(
      [
        [0.0105, 0.006],
        [0.0128, 0.006],
        [0.0128, 0.01],
        [0.0105, 0.01]
      ],
      0.0006,
      2
    ),
    lens,
    { seg: 20 }
  );
  glass.lathe(
    [
      [0, 0.0082],
      [0.0103, 0.0082],
      [0.0103, 0.0098],
      [0.006, 0.0108],
      [0, 0.0111]
    ],
    lens,
    { seg: 20 }
  );
}

/* rotors: hub, two twisted blades, quick-release cap and a faint blur disc.
   One mesh per spin direction — the blades are mirrored, as on a real quad. */
function buildRotor(dir) {
  const blade = new Mesh(),
    cap = new Mesh(),
    blur = new Mesh();
  blade.lathe(
    fillet(
      [
        [0, -0.0045],
        [0.0078, -0.0045],
        [0.0078, 0.0045],
        [0, 0.0045]
      ],
      0.0015,
      2
    ),
    T(),
    { seg: 16 }
  );
  const rings = [];
  const SPAN = 9,
    AROUND = 10;
  for (let i = 0; i <= SPAN; i++) {
    const s = (i / SPAN) * 0.965;
    const chord = 0.026 * Math.pow(Math.sin(Math.PI * (0.12 + 0.88 * s)), 0.75);
    const thick = 0.0016 * (1 - 0.55 * s);
    const beta = lerp(0.42, 0.14, s); // pitch, root to tip
    const ring = [];
    for (let k = 0; k < AROUND; k++) {
      const th = (k / AROUND) * Math.PI * 2;
      const u = (1 - Math.cos(th)) / 2; // 0 = leading edge, 1 = trailing edge
      const xc = (u - 0.3) * chord;
      const yc = Math.sign(Math.sin(th)) * 2.6 * thick * Math.sqrt(u) * (1 - u);
      ring.push([
        0.004 + s * (PROP_R - 0.004),
        yc * Math.cos(beta) - xc * Math.sin(beta),
        dir * (yc * Math.sin(beta) + xc * Math.cos(beta) + 0.006 * s * s)
      ]);
    }
    rings.push(ring);
  }
  for (const a of [0, Math.PI]) blade.loft(rings, T([0, 0, 0], rotY(a)), { crease: 50 });
  cap.lathe(
    fillet(
      [
        [0, 0.0045],
        [0.005, 0.0045],
        [0.005, 0.0068],
        [0.003, 0.0098],
        [0, 0.0098]
      ],
      0.0008,
      2
    ),
    T(),
    { seg: 12 }
  );
  blur.lathe(
    [
      [0, 0.0006],
      [PROP_R, 0.0006]
    ],
    T(),
    { seg: 40, hint: [0, 1, 0] }
  );
  return { blade, cap, blur };
}
const rotorCCW = buildRotor(1),
  rotorCW = buildRotor(-1);

/* ── glTF assembly ────────────────────────────────────────────────── */
const buffers = [];
let byteLength = 0;
function pushBuffer(buf, target) {
  const pad = (4 - (byteLength % 4)) % 4;
  if (pad) {
    buffers.push(Buffer.alloc(pad));
    byteLength += pad;
  }
  const view = { buffer: 0, byteOffset: byteLength, byteLength: buf.length };
  if (target) view.target = target;
  buffers.push(buf);
  byteLength += buf.length;
  return views.push(view) - 1;
}
const views = [];
const accessors = [];

function addPrimitive(geo, material) {
  const { pos, nrm, idx } = geo;
  const min = [Infinity, Infinity, Infinity],
    max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3)
    for (let c = 0; c < 3; c++) {
      min[c] = Math.min(min[c], pos[i + c]);
      max[c] = Math.max(max[c], pos[i + c]);
    }
  const pv = pushBuffer(Buffer.from(pos.buffer, pos.byteOffset, pos.byteLength), 34962);
  const nv = pushBuffer(Buffer.from(nrm.buffer, nrm.byteOffset, nrm.byteLength), 34962);
  const iv = pushBuffer(Buffer.from(idx.buffer, idx.byteOffset, idx.byteLength), 34963);
  const aPos =
    accessors.push({
      bufferView: pv,
      componentType: 5126,
      count: pos.length / 3,
      type: 'VEC3',
      min,
      max
    }) - 1;
  const aNrm = accessors.push({ bufferView: nv, componentType: 5126, count: nrm.length / 3, type: 'VEC3' }) - 1;
  const aIdx =
    accessors.push({
      bufferView: iv,
      componentType: idx instanceof Uint32Array ? 5125 : 5123,
      count: idx.length,
      type: 'SCALAR'
    }) - 1;
  return { attributes: { POSITION: aPos, NORMAL: aNrm }, indices: aIdx, material };
}

/* materials */
const materials = [
  {
    name: 'hull',
    pbrMetallicRoughness: { baseColorFactor: [0.8, 0.82, 0.83, 1], metallicFactor: 0.0, roughnessFactor: 0.52 },
    doubleSided: true
  },
  {
    name: 'dark',
    pbrMetallicRoughness: { baseColorFactor: [0.1, 0.11, 0.12, 1], metallicFactor: 0.15, roughnessFactor: 0.55 },
    doubleSided: true
  },
  {
    name: 'metal',
    pbrMetallicRoughness: { baseColorFactor: [0.22, 0.23, 0.25, 1], metallicFactor: 0.9, roughnessFactor: 0.38 },
    doubleSided: true
  },
  {
    name: 'copper',
    pbrMetallicRoughness: { baseColorFactor: [0.72, 0.42, 0.2, 1], metallicFactor: 0.9, roughnessFactor: 0.45 },
    doubleSided: true
  },
  {
    name: 'rubber',
    pbrMetallicRoughness: { baseColorFactor: [0.03, 0.03, 0.035, 1], metallicFactor: 0.0, roughnessFactor: 0.95 },
    doubleSided: true
  },
  {
    name: 'glass',
    pbrMetallicRoughness: { baseColorFactor: [0.02, 0.03, 0.05, 1], metallicFactor: 0.3, roughnessFactor: 0.05 },
    doubleSided: true
  },
  {
    name: 'accent',
    pbrMetallicRoughness: { baseColorFactor: [0.91, 0.41, 0.29, 1], metallicFactor: 0.05, roughnessFactor: 0.5 },
    doubleSided: true
  },
  {
    name: 'ledRed',
    pbrMetallicRoughness: { baseColorFactor: [0.35, 0.03, 0.02, 1], metallicFactor: 0.0, roughnessFactor: 0.4 },
    emissiveFactor: [1.0, 0.12, 0.08],
    doubleSided: true
  },
  {
    name: 'ledGreen',
    pbrMetallicRoughness: { baseColorFactor: [0.03, 0.28, 0.06, 1], metallicFactor: 0.0, roughnessFactor: 0.4 },
    emissiveFactor: [0.15, 1.0, 0.3],
    doubleSided: true
  },
  {
    name: 'ledWhite',
    pbrMetallicRoughness: { baseColorFactor: [0.8, 0.8, 0.8, 1], metallicFactor: 0.0, roughnessFactor: 0.4 },
    emissiveFactor: [0.9, 0.92, 1.0],
    doubleSided: true
  },
  {
    name: 'prop',
    pbrMetallicRoughness: { baseColorFactor: [0.13, 0.14, 0.16, 1], metallicFactor: 0.0, roughnessFactor: 0.35 },
    doubleSided: true
  },
  {
    name: 'blur',
    pbrMetallicRoughness: { baseColorFactor: [0.85, 0.88, 0.9, 0.06], metallicFactor: 0.0, roughnessFactor: 0.4 },
    alphaMode: 'BLEND',
    doubleSided: true
  }
];
const M_HULL = 0,
  M_DARK = 1,
  M_METAL = 2,
  M_COPPER = 3,
  M_RUBBER = 4,
  M_GLASS = 5,
  M_ACCENT = 6,
  M_LED_RED = 7,
  M_LED_GREEN = 8,
  M_LED_WHITE = 9,
  M_PROP = 10,
  M_BLUR = 11;

const BODY_PARTS = [
  [hull, M_HULL],
  [dark, M_DARK],
  [metal, M_METAL],
  [copper, M_COPPER],
  [rubber, M_RUBBER],
  [glass, M_GLASS],
  [accent, M_ACCENT],
  [ledRed, M_LED_RED],
  [ledGreen, M_LED_GREEN],
  [ledWhite, M_LED_WHITE]
];
const meshes = [
  { name: 'Body', primitives: BODY_PARTS.map(([m, mat]) => addPrimitive(m.finalize(), mat)) },
  ...[rotorCCW, rotorCW].map((r, i) => ({
    name: i ? 'RotorCW' : 'RotorCCW',
    primitives: [
      [r.blade, M_PROP],
      [r.cap, M_METAL],
      [r.blur, M_BLUR]
    ].map(([m, mat]) => addPrimitive(m.finalize(), mat))
  }))
];

/* nodes: 0 root, 1 body, 2..5 rotors */
const nodes = [
  { name: 'Drone', children: [1, 2, 3, 4, 5], rotation: [0, 1, 0, 0] },
  { name: 'Body', mesh: 0 }
];
const rotorNodes = [];
MOTORS.forEach((m, i) => {
  nodes.push({ name: 'Rotor' + i, mesh: m.spin > 0 ? 1 : 2, translation: [m.x, m.propY, m.z] });
  rotorNodes.push(nodes.length - 1);
});

/* rotor spin: one revolution every REV seconds, looped. Counter-rotating
   rotors use the mirrored sampler. */
const REV = 0.2;
const KEYS = 5;
const times = new Float32Array(KEYS);
const quats = [new Float32Array(KEYS * 4), new Float32Array(KEYS * 4)];
for (let i = 0; i < KEYS; i++) {
  times[i] = (i / (KEYS - 1)) * REV;
  for (let s = 0; s < 2; s++) {
    const theta = (i / (KEYS - 1)) * Math.PI * 2 * (s ? -1 : 1);
    quats[s][i * 4 + 1] = Math.sin(theta / 2);
    quats[s][i * 4 + 3] = Math.cos(theta / 2);
  }
}
const tView = pushBuffer(Buffer.from(times.buffer, times.byteOffset, times.byteLength), undefined);
const qViews = quats.map((q) => pushBuffer(Buffer.from(q.buffer, q.byteOffset, q.byteLength), undefined));
const aTime =
  accessors.push({ bufferView: tView, componentType: 5126, count: KEYS, type: 'SCALAR', min: [0], max: [REV] }) - 1;
const aQuats = qViews.map((v) => accessors.push({ bufferView: v, componentType: 5126, count: KEYS, type: 'VEC4' }) - 1);

const animations = [
  {
    name: 'rotors',
    samplers: aQuats.map((q) => ({ input: aTime, output: q, interpolation: 'LINEAR' })),
    channels: rotorNodes.map((n, i) => ({ sampler: MOTORS[i].spin > 0 ? 0 : 1, target: { node: n, path: 'rotation' } }))
  }
];

const gltf = {
  asset: { version: '2.0', generator: 'luavi build-drone-glb' },
  scene: 0,
  scenes: [{ name: 'Scene', nodes: [0] }],
  nodes,
  meshes,
  materials,
  accessors,
  bufferViews: views,
  buffers: [{ byteLength }],
  animations
};

/* ── GLB container ────────────────────────────────────────────────── */
const bin = Buffer.concat(buffers);
const jsonBuf = Buffer.from(JSON.stringify(gltf), 'utf8');
const jsonPad = (4 - (jsonBuf.length % 4)) % 4;
const jsonChunk = Buffer.concat([jsonBuf, Buffer.alloc(jsonPad, 0x20)]);
const binPad = (4 - (bin.length % 4)) % 4;
const binChunk = Buffer.concat([bin, Buffer.alloc(binPad, 0)]);

const header = Buffer.alloc(12);
header.writeUInt32LE(0x46546c67, 0);
header.writeUInt32LE(2, 4);
header.writeUInt32LE(12 + 8 + jsonChunk.length + 8 + binChunk.length, 8);
const jsonHeader = Buffer.alloc(8);
jsonHeader.writeUInt32LE(jsonChunk.length, 0);
jsonHeader.writeUInt32LE(0x4e4f534a, 4);
const binHeader = Buffer.alloc(8);
binHeader.writeUInt32LE(binChunk.length, 0);
binHeader.writeUInt32LE(0x004e4942, 4);

const glb = Buffer.concat([header, jsonHeader, jsonChunk, binHeader, binChunk]);
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, glb);

const triangles = meshes.reduce((n, m) => n + m.primitives.reduce((k, p) => k + accessors[p.indices].count / 3, 0), 0);
console.log('wrote ' + OUT);
console.log('  bytes     : ' + glb.length);
console.log('  nodes     : ' + nodes.length + '  meshes: ' + meshes.length + '  materials: ' + materials.length);
console.log('  triangles : ' + triangles + ' (unique, rotors instanced)');
console.log('  rotors    : ' + rotorNodes.join(', ') + '  ' + (1 / REV).toFixed(1) + ' rev/s');
