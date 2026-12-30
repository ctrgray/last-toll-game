'use strict';
// World builder: static geometry in chunks, colliders, ground height, ray casts, navigation grid and scenery prefabs.
const v3 = {
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  add: (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  norm: a => {
    const l = hyp(...a) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  }
};

// Skin a stack of rings into a smooth surface. ring: {c:[x,y,z], rx, rz, a?, b?, col?, bw?, ao?, em?, jag?}
function loft(g, rings, seg, o = {}, X = null) {
  const P = [],
    n = rings.length,
    tile = o.tile || 1;
  let len = 0;
  for (let i = 0; i < n; i++) {
    const r = rings[i],
      a = r.a || [1, 0, 0],
      b = r.b || [0, 0, 1],
      row = [];
    if (i) len += hyp(...v3.sub(r.c, rings[i - 1].c));
    r._v = len;
    for (let j = 0; j <= seg; j++) {
      const t = j / seg * TAU + (o.rot || 0),
        sq = o.sq || 0;
      let c = Math.cos(t),
        s = Math.sin(t);
      if (sq) {
        const k = lerp(1, 1 / Math.max(Math.abs(c), Math.abs(s)), sq);
        c *= k;
        s *= k;
      }
      const jg = r.jag ? (j % 2 ? r.jag : -r.jag * .5) * (.5 + h2(j % seg, i)) : 0;
      const w = 1 + (r.fold ? r.fold * Math.cos(t * (o.folds || 9) + i * .25) : 0) + (o.rough ? (h2(j % seg * 1.7, i *
        3.1) - .5) * o.rough : 0);
      row.push([r.c[0] + a[0] * c * r.rx * w + b[0] * s * r.rz * w, r.c[1] + a[1] * c * r.rx * w + b[1] * s * r.rz * w +
        jg, r.c[2] + a[2] * c * r.rx * w + b[2] * s * r.rz * w
      ]);
    }
    P.push(row);
  }
  const id = [],
    tw = o.uw || Math.max(1, Math.round(TAU * Math.max(...rings.map(r => (r.rx + r.rz) / 2)) / tile));
  for (let i = 0; i < n; i++) {
    const r = rings[i],
      row = [];
    for (let j = 0; j <= seg; j++) {
      const u = v3.sub(P[Math.min(i + 1, n - 1)][j], P[Math.max(i - 1, 0)][j]),
        jp = P[i][(j + 1) % seg],
        jm = P[i][(j - 1 + seg) % seg];
      let nr = v3.norm(v3.cross(u, v3.sub(jp, jm)));
      if (hyp(...nr) < .1) nr = [0, i ? 1 : -1, 0];
      if (o.flip) nr = nr.map(x => -x);
      let p = P[i][j];
      const bw = r.bw ?? o.bw ?? 0,
        col = r.col ?? o.col ?? WHITE;
      if (X) {
        p = X.p(p);
        nr = X.n(nr);
      }
      row.push(g.v(p[0], p[1], p[2], nr[0], nr[1], nr[2], j / seg * tw, r._v / tile, o.m ?? 15, r.ao ?? o.ao ?? 1, r
        .em ?? o.em ?? 0, bw, col));
    }
    id.push(row);
  }
  for (let i = 0; i < n - 1; i++)
    for (let j = 0; j < seg; j++) o.flip ? g.quad(id[i][j], id[i][j + 1], id[i + 1][j + 1], id[i + 1][j]) : g.quad(id[i]
      [j + 1], id[i][j], id[i + 1][j], id[i + 1][j + 1]);
  const cap = (i, s) => {
    const r = rings[i];
    let nr = v3.norm(v3.cross(r.a ? [...r.b || [0, 0, 1]] : [0, 0, 1], r.a || [1, 0, 0])).map(x => x * s),
      c = r.c;
    if (X) {
      c = X.p(c);
      nr = X.n(nr);
    }
    const bw = r.bw ?? o.bw ?? 0,
      col = r.col ?? o.col ?? WHITE,
      k = g.v(c[0], c[1], c[2], ...nr, .5, .5, o.m ?? 15, r.ao ?? o.ao ?? 1, r.em ?? o.em ?? 0, bw, col),
      e = P[i].map((q, j) => {
        const w = X ? X.p(q) : q,
          t = j / seg * TAU;
        return g.v(w[0], w[1], w[2], ...nr, .5 + Math.cos(t) * r.rx / tile, .5 + Math.sin(t) * r.rz / tile, o.m ??
          15, r.ao ?? o.ao ?? 1, r.em ?? o.em ?? 0, bw, col);
      });
    for (let j = 0; j < seg; j++)(s > 0) !== !!o.flip ? g.i.push(k, e[j + 1], e[j]) : g.i.push(k, e[j], e[j + 1]);
  };
  if (o.capB) cap(0, -1);
  if (o.capT) cap(n - 1, 1);
}
// straight tube between two points
function tube(g, p, q, r0, r1, seg, o = {}, X) {
  const d = v3.norm(v3.sub(q, p));
  let a = v3.norm(v3.cross(d, Math.abs(d[1]) > .9 ? [1, 0, 0] : [0, 1, 0]));
  const b = v3.cross(a, d);
  loft(g, [{
    c: p,
    rx: r0,
    rz: r0,
    a,
    b,
    bw: o.bw0
  }, {
    c: q,
    rx: r1,
    rz: r1,
    a,
    b,
    bw: o.bw1
  }], seg, o, X);
}

function ball(g, c, rx, ry, rz, seg, o = {}, X) {
  const R = [],
    n = o.rn || Math.max(4, seg >> 1);
  for (let i = 0; i <= n; i++) {
    const t = -Math.PI / 2 + Math.PI * i / n;
    R.push({
      c: [c[0], c[1] + Math.sin(t) * ry, c[2]],
      rx: Math.max(.001, Math.cos(t) * rx),
      rz: Math.max(.001, Math.cos(t) * rz),
      em: o.em,
      col: o.colf ? o.colf(i / n) : undefined
    });
  }
  loft(g, R, seg, o, X);
}

class World {
  constructor(R, seed = 1) {
    this.R = R;
    this.r = RNG(seed);
    this.cs = 15;
    this.ch = new Map();
    this.T = {
      x: 0,
      y: 0,
      z: 0,
      c: 1,
      s: 0,
      yaw: 0,
      k: 1
    };
    this.lights = [];
    this.flames = [];
    this.sol = [];
    this.grid = new Map();
    this.props = [];
    this.ter = null;
    this.waterY = -1e9;
    this.stamp = 0;
    this.X = {
      p: p => this.p(p[0], p[1], p[2]),
      n: n => this.n(n[0], n[1], n[2])
    };
  }
  p(x, y, z) {
    const T = this.T;
    x *= T.k;
    y *= T.k;
    z *= T.k;
    return [T.x + T.c * x + T.s * z, T.y + y, T.z - T.s * x + T.c * z];
  }
  n(x, y, z) {
    const T = this.T;
    return [T.c * x + T.s * z, y, -T.s * x + T.c * z];
  }
  at(x, y, z, yaw, fn, k = 1) {
    const o = this.T,
      q = this.p(x, y, z),
      w = o.yaw + yaw;
    this.T = {
      x: q[0],
      y: q[1],
      z: q[2],
      yaw: w,
      c: Math.cos(w),
      s: Math.sin(w),
      k: o.k * k
    };
    const r = fn(this);
    this.T = o;
    return r;
  }
  geo(x, z, cut = 0, noSh = 0) {
    if (this.tg) return cut ? this.tgc || this.tg : this.tg;
    const w = this.p(x, 0, z),
      k = Math.floor(w[0] / this.cs) + ',' + Math.floor(w[2] / this.cs) + (noSh ? 'g' : '');
    let c = this.ch.get(k);
    if (!c) this.ch.set(k, c = {
      go: new Geo(2048),
      gc: new Geo(1024),
      noSh
    });
    return cut ? c.gc : c.go;
  }
  rnd(a = 0, b = 1) {
    return a + (b - a) * this.r();
  }
  // rectangle: origin p, edge vectors u,v (normal = u x v)
  face(g, p, u, v, o, tu = 0, tv = 0) {
    const lu = hyp(...u) * this.T.k,
      lv = hyp(...v) * this.T.k,
      t = o.tile || 2,
      n0 = v3.norm(v3.cross(u, v)),
      n = this.n(...n0),
      m = o.m ?? 0,
      c = o.c ?? WHITE,
      em = o.em || 0,
      w = o.w || 0;
    const rows = o.aob && lv > 1.4 ? [0, .45 / lv, 1] : [0, 1];
    let prev;
    rows.forEach((f, i) => {
      const ao = (o.ao ?? 1) * (o.aob && i === 0 ? .5 : 1),
        a = this.p(p[0] + v[0] * f, p[1] + v[1] * f, p[2] + v[2] * f),
        b = this.p(p[0] + u[0] + v[0] * f, p[1] + u[1] + v[1] * f, p[2] + u[2] + v[2] * f);
      const U = o.uv ? 1 : lu / t,
        V = o.uv ? f : lv * f / t;
      const A = g.v(...a, ...n, tu, tv + V, m, ao, em, w, c),
        B = g.v(...b, ...n, tu + U, tv + V, m, ao, em, w, c);
      if (prev) g.quad(prev[0], prev[1], B, A);
      prev = [A, B];
    });
  }
  // box centred on x,z with its base at y. o: m,c,tile,solid(default true),yaw,faces to skip via o.no string of 'tbnsew'
  box(x, y, z, w, h, d, o = {}) {
    if (o.yaw) {
      const yw = o.yaw;
      return this.at(x, y, z, yw, () => this.box(0, 0, 0, w, h, d, {
        ...o,
        yaw: 0
      }));
    }
    const g = this.geo(x, z),
      no = o.no || '',
      a = w / 2,
      b = d / 2,
      T = o.tile || 2,
      W = this.p(x, y, z),
      ox = (W[0] - a) / T,
      oz = (W[2] - b) / T,
      oy = W[1] / T;
    if (!no.includes('s')) this.face(g, [x - a, y, z + b], [w, 0, 0], [0, h, 0], o, ox, oy);
    if (!no.includes('n')) this.face(g, [x + a, y, z - b], [-w, 0, 0], [0, h, 0], o, -ox, oy);
    if (!no.includes('e')) this.face(g, [x + a, y, z + b], [0, 0, -d], [0, h, 0], o, -oz, oy);
    if (!no.includes('w')) this.face(g, [x - a, y, z - b], [0, 0, d], [0, h, 0], o, oz, oy);
    if (!no.includes('t')) this.face(g, [x - a, y + h, z + b], [w, 0, 0], [0, 0, -d], {
      ...o,
      aob: 0,
      m: o.mt ?? o.m
    }, ox, -oz);
    if (!no.includes('b')) this.face(g, [x - a, y, z - b], [w, 0, 0], [0, 0, d], {
      ...o,
      aob: 0
    }, ox, oz);
    if (o.solid !== false && !this.tg) return this.solid(x, y, z, w, h, d, o);
  }
  solid(x, y, z, w, h, d, o = {}) {
    const q = this.p(x, y, z),
      k = this.T.k,
      S = {
        x: q[0],
        z: q[2],
        c: this.T.c,
        s: this.T.s,
        hw: w * k / 2,
        hd: d * k / 2,
        y0: q[1],
        y1: q[1] + h * k,
        walk: o.walk !== false,
        roof: o.roof,
        ramp: o.ramp,
        thin: o.thin
      };
    return this.reg(S);
  }
  cyl(x, y, z, r, h, o = {}) {
    const q = this.p(x, y, z),
      k = this.T.k;
    return this.reg({
      x: q[0],
      z: q[2],
      r: r * k,
      y0: q[1],
      y1: q[1] + h * k,
      walk: o.walk === true,
      thin: o.thin
    });
  }
  reg(S) {
    const R = S.r ?? hyp(S.hw, S.hd);
    S.R = R;
    S.on = true;
    this.sol.push(S);
    for (let i = Math.floor((S.x - R) / 4); i <= Math.floor((S.x + R) / 4); i++)
      for (let j = Math.floor((S.z - R) / 4); j <= Math.floor((S.z + R) / 4); j++) {
        const k = i * 4096 + j;
        let a = this.grid.get(k);
        if (!a) this.grid.set(k, a = []);
        a.push(S);
      }
    return S;
  }
  near(x, z) {
    return this.grid.get(Math.floor(x / 4) * 4096 + Math.floor(z / 4)) || [];
  }
  loc(S, x, z) {
    const dx = x - S.x,
      dz = z - S.z;
    return [S.c * dx - S.s * dz, S.s * dx + S.c * dz];
  }
  top(S, lz) {
    return S.ramp ? lerp(S.ramp[0], S.ramp[1], clamp((lz + S.hd) / (2 * S.hd))) : S.y1;
  }
  ground(x, z, y = 1e9, step = .62) {
    let g = this.ter ? this.ter(x, z) : -1e3;
    for (const S of this.near(x, z)) {
      if (!S.on || !S.walk || (y > 1e8 && S.roof)) continue;
      if (S.r) {
        if (hyp(x - S.x, z - S.z) < S.r && S.y1 <= y + step && S.y1 > g) g = S.y1;
      } else {
        const [a, b] = this.loc(S, x, z);
        if (Math.abs(a) <= S.hw && Math.abs(b) <= S.hd) {
          const t = this.top(S, b);
          if (t <= y + step && t > g) g = t;
        }
      }
    }
    return g;
  }
  collide(p, r, h = 1.7, step = .62) { // pushes p out of solids
    let hit = false;
    for (let it = 0; it < 2; it++) {
      const seen = new Set();
      for (const [ox, oz] of [
          [0, 0],
          [r, r],
          [-r, r],
          [r, -r],
          [-r, -r]
        ])
        for (const S of this.near(p[0] + ox, p[2] + oz)) {
          if (seen.has(S) || !S.on) continue;
          seen.add(S);
          if (S.y0 >= p[1] + h) continue;
          if (S.r) {
            if (S.y1 <= p[1] + step) continue;
            const dx = p[0] - S.x,
              dz = p[2] - S.z,
              d = hyp(dx, dz),
              R = S.r + r;
            if (d < R) {
              const k = d > 1e-4 ? R / d : 1;
              p[0] = S.x + (d > 1e-4 ? dx * k : R);
              p[2] = S.z + dz * k;
              hit = true;
            }
          } else {
            const [a, b] = this.loc(S, p[0], p[2]);
            const qa = clamp(a, -S.hw, S.hw),
              qb = clamp(b, -S.hd, S.hd);
            if (this.top(S, qb) <= p[1] + step) continue;
            let da = a - qa,
              db = b - qb,
              d = hyp(da, db);
            if (d >= r) continue;
            if (d < 1e-4) {
              const ex = S.hw - Math.abs(a),
                ez = S.hd - Math.abs(b);
              if (ex < ez) {
                da = a < 0 ? -1 : 1;
                db = 0;
                d = -ex;
              } else {
                da = 0;
                db = b < 0 ? -1 : 1;
                d = -ez;
              }
            } else {
              da /= d;
              db /= d;
            }
            const m = r - d;
            p[0] += (S.c * da + S.s * db) * m;
            p[2] += (-S.s * da + S.c * db) * m;
            hit = true;
          }
        }
    }
    return hit;
  }
  ray(o, d, max) { // nearest static hit distance
    let best = max;
    const st = ++this.stamp;
    for (let t = 0; t <= best + 2; t += 1.6)
      for (const S of this.near(o[0] + d[0] * t, o[2] + d[2] * t)) {
        if (S.stp === st || !S.on || S.thin) continue;
        S.stp = st;
        if (S.r) {
          const dx = o[0] - S.x,
            dz = o[2] - S.z,
            a = d[0] * d[0] + d[2] * d[2],
            b = dx * d[0] + dz * d[2],
            c = dx * dx + dz * dz - S.r * S.r,
            q = b * b - a * c;
          if (q > 0 && a > 1e-6) {
            const u = (-b - Math.sqrt(q)) / a;
            if (u > 0 && u < best) {
              const y = o[1] + d[1] * u;
              if (y > S.y0 && y < S.y1) best = u;
            }
          }
        } else {
          const [a, b] = this.loc(S, o[0], o[2]), da = S.c * d[0] - S.s * d[2], db = S.s * d[0] + S.c * d[2];
          let t0 = 0,
            t1 = best;
          for (const [p, v, lo, hi] of [
              [a, da, -S.hw, S.hw],
              [b, db, -S.hd, S.hd],
              [o[1], d[1], S.y0, S.y1]
            ]) {
            if (Math.abs(v) < 1e-7) {
              if (p < lo || p > hi) t0 = 1e9;
              continue;
            }
            let u = (lo - p) / v,
              w = (hi - p) / v;
            if (u > w)[u, w] = [w, u];
            t0 = Math.max(t0, u);
            t1 = Math.min(t1, w);
          }
          if (t0 < t1 && t0 > 0) best = t0;
        }
      }
    if (this.ter)
      for (let t = .5; t < best; t += .5)
        if (o[1] + d[1] * t < this.ter(o[0] + d[0] * t, o[2] + d[2] * t)) {
          best = t - .25;
          break;
        }
    return best;
  }
  light(x, y, z, c, i = 6, r = 9, o = {}) {
    const p = this.p(x, y, z),
      L = {
        x: p[0],
        y: p[1],
        z: p[2],
        c,
        i,
        r,
        i0: i,
        ph: this.rnd(0, 99),
        ...o
      };
    if (this.rb) L.b = this.rb;
    this.lights.push(L);
    return L;
  }
  flame(x, y, z, s = .3, c = [1.6, .62, .16], L = null) {
    const p = this.p(x, y, z),
      f = {
        x: p[0],
        y: p[1],
        z: p[2],
        s,
        c,
        sd: this.rnd(),
        on: true,
        L
      };
    this.flames.push(f);
    return f;
  }
  prop(fn, x, y, z, yaw = 0, o = {}) {
    const T = this.T;
    this.T = {
      x: 0,
      y: 0,
      z: 0,
      c: 1,
      s: 0,
      yaw: 0,
      k: 1
    };
    const g = this.tg = new Geo(512);
    fn(this);
    this.tg = null;
    this.T = T;
    const p = this.p(x, y, z),
      P = {
        mesh: this.R.mesh(g),
        x: p[0],
        y: p[1],
        z: p[2],
        yaw: yaw + T.yaw,
        pitch: 0,
        roll: 0,
        k: T.k,
        m: null,
        ...o
      };
    P.upd = () => {
      P.m = M.trs(P.x, P.y, P.z, P.yaw, P.pitch, P.roll, P.k);
    };
    P.upd();
    this.props.push(P);
    return P;
  }
  finish() { // upload chunks
    this.chunks = [];
    for (const c of this.ch.values()) {
      const bb = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
      for (const g of [c.go, c.gc])
        for (let i = 0; i < g.n; i++)
          for (let a = 0; a < 3; a++) {
            const v = g.f[i * STRIDE + a];
            if (v < bb[a]) bb[a] = v;
            if (v > bb[a + 3]) bb[a + 3] = v;
          }
      const C = {
        bb,
        noSh: c.noSh,
        o: c.go.i.length ? this.R.mesh(c.go) : null,
        c: c.gc.i.length ? this.R.mesh(c.gc) : null
      };
      C.lights = this.lights.map(l => {
        const d = hyp(Math.max(bb[0] - l.x, 0, l.x - bb[3]), Math.max(bb[1] - l.y, 0, l.y - bb[4]), Math.max(bb[
          2] - l.z, 0, l.z - bb[5]));
        return [d < l.r ? l.i0 / (d * d + 2) : 0, l];
      }).filter(q => q[0] > 0).sort((a, b) => b[0] - a[0]).slice(0, 8).map(q => q[1]);
      this.chunks.push(C);
    }
    this.ch = null;
  }
  dispose() {
    for (const c of this.chunks) {
      this.R.free(c.o);
      this.R.free(c.c);
    }
    for (const p of this.props) this.R.free(p.mesh);
  }
  // --- navigation
  navInit(x0, z0, x1, z1, inside, s = .8) {
    const N = this.nav = {
      x0,
      z0,
      s,
      w: Math.ceil((x1 - x0) / s),
      h: Math.ceil((z1 - z0) / s),
      inside
    };
    N.g = new Float32Array(N.w * N.h);
    N.ok = new Uint8Array(N.w * N.h);
    this.navUpd(x0, z0, x1, z1);
  }
  navUpd(x0, z0, x1, z1) {
    const N = this.nav;
    for (let j = Math.max(0, Math.floor((z0 - N.z0) / N.s)); j < Math.min(N.h, Math.ceil((z1 - N.z0) / N.s)); j++)
      for (let i = Math.max(0, Math.floor((x0 - N.x0) / N.s)); i < Math.min(N.w, Math.ceil((x1 - N.x0) / N.s)); i++) {
        const x = N.x0 + (i + .5) * N.s,
          z = N.z0 + (j + .5) * N.s,
          k = j * N.w + i,
          g = N.g[k] = this.ground(x, z);
        let ok = g > -500 && g > this.waterY - .25 && (!N.inside || N.inside(x, z));
        if (ok) {
          const p = [x, g, z];
          this.collide(p, .34);
          ok = hyp(p[0] - x, p[2] - z) < .02;
        }
        N.ok[k] = ok ? 1 : 0;
      }
  }
  cell(x, z) {
    const N = this.nav,
      i = Math.floor((x - N.x0) / N.s),
      j = Math.floor((z - N.z0) / N.s);
    return i < 0 || j < 0 || i >= N.w || j >= N.h ? -1 : j * N.w + i;
  }
  flow(x, z, max = 1e9, out, y) { // distance field to a point (y: only start from cells near this height)
    const N = this.nav,
      D = out || new Float32Array(N.w * N.h);
    D.fill(1e9);
    const k = this.cell(x, z);
    if (k < 0) return D;
    const Q = this._q || (this._q = new Int32Array(N.w * N.h * 2)),
      fit = q => N.ok[q] && (y === undefined || (N.g[q] < y + .4 && N.g[q] > y - 1.3));
    let a = 0,
      b = 0;
    if (fit(k)) {
      D[k] = 0;
      Q[b++] = k;
    } else {
      let far = 7;
      for (let r = 1; r <= far; r++)
        for (let j = -r; j <= r; j++)
          for (let i = -r; i <= r; i++) {
            if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
            const q = k + j * N.w + i;
            if (fit(q)) {
              D[q] = hyp(i, j);
              Q[b++] = q;
              if (far > r + 1) far = r + 1;
            }
          }
    }
    const dir = [1, -1, N.w, -N.w, N.w + 1, N.w - 1, -N.w + 1, -N.w - 1];
    while (a < b && b < Q.length - 8) {
      const c = Q[a++],
        d = D[c];
      if (d > max) break;
      for (let i = 0; i < 8; i++) {
        const q = c + dir[i];
        if (q < 0 || q >= N.ok.length || !N.ok[q]) continue;
        if (i > 3) {
          const m = i === 4 ? [1, N.w] : i === 5 ? [-1, N.w] : i === 6 ? [1, -N.w] : [-1, -N.w];
          if (!N.ok[c + m[0]] || !N.ok[c + m[1]]) continue;
        }
        if (Math.abs(N.g[q] - N.g[c]) > .7) continue;
        const nd = d + (i > 3 ? 1.414 : 1);
        if (nd < D[q] - .01) {
          D[q] = nd;
          Q[b++] = q;
        }
      }
    }
    return D;
  }
  steer(D, x, z) {
    const N = this.nav,
      k = this.cell(x, z);
    if (k < 0) return null;
    let b = N.ok[k] ? D[k] : 1e8,
      bx = 0,
      bz = 0;
    for (let j = -2; j <= 2; j++)
      for (let i = -2; i <= 2; i++) {
        const q = k + j * N.w + i;
        if (q < 0 || q >= D.length || !N.ok[q]) continue;
        if (Math.max(Math.abs(i), Math.abs(j)) === 2 && !N.ok[k + Math.sign(j) * N.w + Math.sign(i)]) continue;
        const v = D[q] + hyp(i, j) * .3;
        if (v < b) {
          b = v;
          bx = i;
          bz = j;
        }
      }
    const l = hyp(bx, bz);
    return l ? [bx / l, bz / l, D[k]] : null;
  }

  // --- terrain
  terrain(x0, z0, x1, z1, st, hf, cf, skip) {
    this.ter = hf;
    const nx = Math.round((x1 - x0) / st),
      nz = Math.round((z1 - z0) / st),
      H = (i, j) => hf(x0 + i * st, z0 + j * st),
      map = new Map();
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const cx = x0 + (i + .5) * st,
          cz = z0 + (j + .5) * st;
        if (skip && skip(cx, cz)) continue;
        const g = this.geo(cx, cz);
        let cm = map.get(g);
        if (!cm) map.set(g, cm = new Map());
        const s = [];
        const y = H(i, j),
          steep = Math.abs(H(i + 1, j) - y) + Math.abs(H(i, j + 1) - y),
          mt = steep > st * 1.25 ? 12 : 4;
        for (const [a, b] of [
            [0, 0],
            [1, 0],
            [1, 1],
            [0, 1]
          ]) {
          const k = (i + a) * 8192 + (j + b) + mt * 1e9;
          let v = cm.get(k);
          if (v === undefined) {
            const I = i + a,
              J = j + b,
              h = H(I, J),
              n = v3.norm([H(I - 1, J) - H(I + 1, J), 2 * st, H(I, J - 1) - H(I, J + 1)]),
              X = x0 + I * st,
              Z = z0 + J * st,
              c = cf(X, Z, h, n[1]);
            v = g.v(X, h, Z, ...n, X / 2.6, Z / 2.6, mt, c[3] ?? 1, 0, 0, rgb(c[0], c[1], c[2]));
            cm.set(k, v);
          }
          s.push(v);
        }
        g.quad(s[0], s[3], s[2], s[1]);
      }
  }
  water(x0, z0, x1, z1, y) {
    this.waterY = y;
    for (let x = x0; x < x1; x += 15)
      for (let z = z0; z < z1; z += 15) this.face(this.geo(x + 7, z + 7), [x, y, z + 15], [15, 0, 0], [0, 0, -15], {
        m: 16
      });
  }
  gnd(x, z) {
    const p = this.p(x, 0, z);
    return (this.ter ? this.ter(p[0], p[2]) : 0) - this.T.y;
  }

  // --- vegetation
  pine(x, z, h, lod = 0) {
    const y = this.gnd(x, z) - .2,
      g = this.geo(x, z),
      gc = this.geo(x, z, 1),
      r = h * .021 + .06,
      lx = this.rnd(-.3, .3),
      lz = this.rnd(-.3, .3),
      n = lod ? 5 : 8;
    loft(g, [{
      c: [x, y, z],
      rx: r * 1.5,
      rz: r * 1.5,
      ao: .5
    }, {
      c: [x + lx * .2, y + h * .12, z + lz * .2],
      rx: r,
      rz: r
    }, {
      c: [x + lx, y + h * .97, z + lz],
      rx: .03,
      rz: .03
    }], lod ? 5 : 7, {
      m: 3,
      tile: 1.2
    }, this.X);
    for (let i = 0; i < n; i++) {
      const f = i / n,
        yy = y + h * lerp(lod ? .22 : .26, .93, f),
        L = lerp(h * .25, h * .05, f) * this.rnd(.85, 1.15) + .3,
        k = lod ? 5 : 7,
        a0 = this.rnd(0, 9);
      for (let j = 0; j < k; j++) {
        const a = a0 + j / k * TAU + this.rnd(-.2, .2),
          dx = Math.cos(a),
          dz = Math.sin(a),
          dr = L * this.rnd(.32, .6),
          w = L * .42,
          cx = x + lx * f,
          cz = z + lz * f,
          c = rgb(.62 + this.rnd(0, .35), .7 + this.rnd(0, .3), .65 + this.rnd(0, .3));
        const p = (u, v) => this.p(cx + dx * L * v - dz * w * u, yy - dr * v * v + (lod ? 0 : .12 * (1 - u * u)), cz +
            dz * L * v + dx * w * u),
          nr = this.n(dx * .45, .85, dz * .45);
        const V = (u, v, ao, bw) => {
          const q = p(u, v);
          return g2.v(q[0], q[1], q[2], ...nr, u * .5 + .5, v, 10, ao, 0, bw, c);
        };
        const g2 = gc;
        const A = V(-1, 0, .35, .05),
          B = V(1, 0, .35, .05),
          C = V(1, 1, 1, .5),
          D = V(-1, 1, 1, .5);
        g2.quad(A, B, C, D);
        if (!lod) {
          const E1 = V(0, 0, .3, .05);
        }
      }
    }
    if (lod < 2) this.cyl(x, y, z, r * 1.2, 6);
  }
  dead(x, z, h, o = {}) {
    const y = this.gnd(x, z) - .15,
      g = this.geo(x, z),
      c = o.c ?? rgb(.72, .70, .72),
      br = (p, d, L, r, k) => {
        const q = v3.add(p, d, L),
          p0 = v3.add(p, d, -r * .5),
          mid = v3.add(v3.add(p, d, L * .5), [this.rnd(-.1, .1) * L, this.rnd(-.02, .1) * L, this.rnd(-.1, .1) * L]);
        tube(g, p0, mid, r, r * .8, k > 1 ? 6 : 4, {
          m: 3,
          tile: 1,
          col: c,
          capB: 1
        }, this.X);
        tube(g, v3.add(mid, d, -r * .5), v3.add(q, d, r * .3), r * .8, r * .5, k > 1 ? 6 : 4, {
          m: 3,
          tile: 1,
          col: c
        }, this.X);
        if (k > 0) {
          const n = k > 2 ? 3 : 2;
          for (let i = 0; i < n; i++) {
            const a = this.rnd(0, TAU),
              s = this.rnd(.5, .95);
            br(this.rnd() < .5 && i ? mid : q, v3.norm([d[0] + Math.cos(a) * s, d[1] * .8 + this.rnd(-.15, .35), d[
              2] + Math.sin(a) * s
            ]), L * this.rnd(.6, .82), r * .52, k - 1);
          }
        }
      };
    const r = h * .035 + .05;
    loft(g, [{
      c: [x, y, z],
      rx: r * 2,
      rz: r * 2,
      ao: .5
    }, {
      c: [x, y + h * .07, z],
      rx: r * 1.15,
      rz: r * 1.15
    }], 7, {
      m: 3,
      tile: 1.2,
      col: c,
      rough: .3
    }, this.X);
    br([x, y + h * .06, z], v3.norm([this.rnd(-.18, .18), 1, this.rnd(-.18, .18)]), h * .36, r, o.k ?? 3);
    this.cyl(x, y, z, r * 1.3, 6);
  }
  grass(x, z, s = .6, c) {
    const y = this.gnd(x, z),
      g = this.geo(x, z, 1, 1),
      a = this.rnd(0, 3);
    for (let i = 0; i < 2; i++) {
      const t = a + i * 1.57,
        dx = Math.cos(t) * s * .7,
        dz = Math.sin(t) * s * .7,
        nr = this.n(0, 1, 0),
        q = [
          [-1, 0],
          [1, 0],
          [1, 1],
          [-1, 1]
        ].map(([u, v]) => {
          const p = this.p(x + dx * u, y - .04 + v * s, z + dz * u);
          return g.v(...p, ...nr, u * .5 + .5, v * .96, 13, v ? 1 : .35, 0, v * .45, c);
        });
      g.quad(...q);
    }
  }
  rock(x, z, s, o = {}) {
    const y = o.y ?? this.gnd(x, z),
      g = this.geo(x, z),
      R = [],
      n = 5,
      sx = this.rnd(.8, 1.3),
      sz = this.rnd(.8, 1.3);
    for (let i = 0; i <= n; i++) {
      const t = -.5 + 2.05 * i / n,
        c = Math.max(.02, Math.cos(t));
      R.push({
        c: [x + this.rnd(-.1, .1) * s, y + Math.sin(t) * s * (o.h || .7), z + this.rnd(-.1, .1) * s],
        rx: c * s * sx,
        rz: c * s * sz,
        ao: i < 2 ? .6 : 1
      });
    }
    loft(g, R, 8, {
      m: 12,
      tile: 2,
      rough: .35,
      col: o.c
    }, this.X);
    if (s > .5 && !this.tg) this.cyl(x, y - 1, z, s * .95 * Math.max(sx, sz), 1 + s * (o.h || .7) * .9);
  }

  // --- architecture. wall along local x from x0 to x1 at z, openings: {x,w,h,sill,arch}
  wall(x0, x1, z, h, o = {}, ops = []) {
    const th = o.th || .6,
      y = o.y || 0,
      m = {
        m: 0,
        aob: 1,
        ...o
      };
    let c = x0;
    const seg = (a, b, y0, y1, q = {}) => {
      if (b - a > .01 && y1 - y0 > .01) this.box((a + b) / 2, y + y0, z, b - a, y1 - y0, th, {
        ...m,
        ...q,
        walk: false
      });
    };
    for (const q of ops.slice().sort((a, b) => a.x - b.x)) {
      const a = q.x - q.w / 2,
        b = q.x + q.w / 2,
        top = q.h + (q.sill || 0);
      seg(c, a, 0, h);
      if (q.sill) seg(a, b, 0, q.sill);
      if (q.arch) {
        const n = 8,
          r = q.w / 2,
          rise = q.arch === 2 ? r * 1.35 : r,
          sp = top - rise,
          yf = t => {
            const u = Math.abs(t);
            return q.arch === 2 ? sp + rise * Math.sqrt(Math.max(0, 1 - Math.pow(u, 1.6))) : sp + r * Math.sqrt(Math
              .max(0, 1 - u * u));
          };
        const g = this.geo((a + b) / 2, z);
        for (let i = 0; i < n; i++) {
          const t0 = -1 + 2 * i / n,
            t1 = -1 + 2 * (i + 1) / n,
            xa = q.x + t0 * r,
            xb = q.x + t1 * r,
            ya = y + yf(t0),
            yb = y + yf(t1),
            yt = y + h,
            T = m.tile || 2;
          for (const s of [1, -1]) {
            const zz = z + s * th / 2,
              nr = this.n(0, 0, s),
              P = [
                [xa, ya],
                [xb, yb],
                [xb, yt],
                [xa, yt]
              ].map(([u, v]) => {
                const p = this.p(u, v, zz);
                return g.v(...p, ...nr, u * s / T, v / T, m.m, 1, 0, 0, m.c ?? WHITE);
              });
            s > 0 ? g.quad(P[0], P[1], P[2], P[3]) : g.quad(P[1], P[0], P[3], P[2]);
          }
          const nr = v3.norm([-(yb - ya) * -1, -(xb - xa), 0]),
            nn = this.n(...nr),
            P = [
              [xa, ya, z - th / 2],
              [xb, yb, z - th / 2],
              [xb, yb, z + th / 2],
              [xa, ya, z + th / 2]
            ].map((p, k) => g.v(...this.p(...p), ...nn, i * .2 + (k % 3 ? .2 : 0), (k > 1 ? th : 0) / 2, m.m, .8, 0,
              0, m.c ?? WHITE));
          g.quad(P[0], P[1], P[2], P[3]);
        }
        if (!this.tg) this.solid(q.x, y + top, z, q.w, Math.max(.1, h - top), th, {
          walk: false
        });
      } else seg(a, b, top, h);
      c = b;
    }
    seg(c, x1, 0, h);
  }
  // rectangular room centred on x,z. doors/windows per side: {n:[],s:[],e:[],w:[]}; positions along the wall
  roomBox(x, z, w, d, h, sides = {}, o = {}) {
    this.at(x, o.y || 0, z, 0, () => {
      const th = o.th || .6,
        W = {
          ...o,
          y: 0,
          m: o.m ?? 0,
          th
        };
      if (o.floor !== false) this.box(0, -.3, 0, w + th, .3, d + th, {
        m: o.mf ?? 1,
        tile: o.tf || 2.4,
        no: 'bnsew',
        c: o.cf
      });
      const q = k => sides[k];
      if (q('n') !== null) this.wall(-w / 2 - th / 2, w / 2 + th / 2, -d / 2, h, W, q('n') || []);
      if (q('s') !== null) this.wall(-w / 2 - th / 2, w / 2 + th / 2, d / 2, h, W, q('s') || []);
      if (q('w') !== null) this.at(-w / 2, 0, 0, Math.PI / 2, () => this.wall(-d / 2, d / 2, 0, h, W, (q('w') ||
      []).map(e => ({
        ...e,
        x: -e.x
      }))));
      if (q('e') !== null) this.at(w / 2, 0, 0, Math.PI / 2, () => this.wall(-d / 2, d / 2, 0, h, W, (q('e') ||
      []).map(e => ({
        ...e,
        x: -e.x
      }))));
      if (o.ceil !== false) {
        this.box(0, h, 0, w + th, .4, d + th, {
          m: o.mc ?? 2,
          tile: 2,
          roof: 1,
          walk: false,
          no: o.sky ? '' : 't',
          c: o.cc ?? rgb(.7, .65, .6)
        });
      }
    });
  }
  room(x, z, w, d, fn) {
    const p = this.rb;
    this.rb = [x - w / 2 - .9, z - d / 2 - .9, x + w / 2 + .9, z + d / 2 + .9];
    fn();
    this.rb = p;
  }
  beams(x, z, w, d, h, n, o = {}) {
    for (let i = 0; i < n; i++) {
      const zz = z - d / 2 + d * (i + .5) / n;
      this.box(x, h - .4, zz, w, .4, .35, {
        m: 2,
        solid: false,
        c: rgb(.6, .52, .45)
      });
      if (o.br)
        for (const s of [-1, 1]) {
          const g = this.geo(x, zz);
          tube(g, [x + s * (w / 2 - .1), h - 1.7, zz], [x + s * (w / 2 - 1.5), h - .3, zz], .13, .13, 4, {
            m: 2,
            rot: .785,
            col: rgb(.6, .52, .45)
          }, this.X);
        }
    }
  }
  pillar(x, z, h, r = .45, o = {}) {
    const y = o.y || 0,
      g = this.geo(x, z),
      c = o.c;
    this.box(x, y, z, r * 2.7, .35, r * 2.7, {
      m: 0,
      c,
      solid: false
    });
    loft(g, [{
      c: [x, y + .3, z],
      rx: r * 1.2,
      rz: r * 1.2,
      ao: .6
    }, {
      c: [x, y + .55, z],
      rx: r,
      rz: r
    }, {
      c: [x, y + h - .6, z],
      rx: r * .94,
      rz: r * .94
    }, {
      c: [x, y + h - .3, z],
      rx: r * 1.35,
      rz: r * 1.35
    }], o.seg || 10, {
      m: 0,
      tile: 2,
      col: c
    }, this.X);
    this.box(x, y + h - .3, z, r * 2.9, .3, r * 2.9, {
      m: 0,
      c,
      solid: false
    });
    this.cyl(x, y, z, r * 1.25, h);
  }
  archRib(x0, x1, z, y, rise, o = {}) {
    const g = this.geo((x0 + x1) / 2, z),
      n = 10,
      P = i => {
        const t = i / n;
        const u = Math.abs(t * 2 - 1);
        return [lerp(x0, x1, t), y + rise * Math.sqrt(Math.max(0, 1 - Math.pow(u, 1.7))), z];
      };
    for (let i = 0; i < n; i++) tube(g, P(i), P(i + 1), o.r || .22, o.r || .22, 6, {
      m: 0,
      tile: 2,
      col: o.c
    }, this.X);
  }
  stairs(x, z, w, y0, y1, len, o = {}) {
    const n = Math.max(2, Math.round(Math.abs(y1 - y0) / .22)),
      dz = len / n;
    for (let i = 0; i < n; i++) {
      const t = lerp(y0, y1, (i + 1) / n);
      this.box(x, Math.min(y0, y1) - .4, z - len / 2 + dz * (i + .5), w, t - Math.min(y0, y1) + .4, dz + .02, {
        m: o.m ?? 0,
        mt: 1,
        solid: false,
        no: 'b',
        c: o.c
      });
    }
    this.solid(x, Math.min(y0, y1) - .4, z, w, Math.abs(y1 - y0) + .4, len, {
      ramp: [this.T.y + y0, this.T.y + y1]
    });
  }

  // --- small props
  torch(x, y, z, yaw = 0, o = {}) {
    return this.at(x, y, z, yaw, () => {
      const g = this.geo(0, 0);
      this.box(0, -.12, .04, .12, .26, .08, {
        m: 6,
        solid: false
      });
      tube(g, [0, -.1, .08], [0, .32, .3], .028, .045, 5, {
        m: 2,
        col: rgb(.5, .4, .35)
      }, this.X);
      loft(g, [{
        c: [0, .27, .29],
        rx: .05,
        rz: .05
      }, {
        c: [0, .4, .32],
        rx: .085,
        rz: .085
      }], 7, {
        m: 6,
        capB: 1
      }, this.X);
      const L = this.light(0, .75, .55, o.c || [1, .50, .18], o.i || 7, o.r || 10, {
        fk: 1
      });
      L.F = this.flame(0, .42, .32, .26, o.fc, L);
      return L;
    });
  }
  brazier(x, z, o = {}) {
    const y = o.y ?? 0;
    return this.at(x, y, z, 0, () => {
      const g = this.geo(0, 0);
      for (let i = 0; i < 3; i++) {
        const a = i * TAU / 3;
        tube(g, [Math.cos(a) * .42, 0, Math.sin(a) * .42], [Math.cos(a) * .2, .85, Math.sin(a) * .2], .03, .03,
        5, {
          m: 6
        }, this.X);
      }
      loft(g, [{
        c: [0, .72, 0],
        rx: .12,
        rz: .12
      }, {
        c: [0, .82, 0],
        rx: .34,
        rz: .34
      }, {
        c: [0, 1.02, 0],
        rx: .46,
        rz: .46
      }], 12, {
        m: 6,
        capB: 1
      }, this.X);
      loft(g, [{
        c: [0, .95, 0],
        rx: .42,
        rz: .42,
        col: rgb(.5, .16, .05),
        em: o.off ? 0 : 1.2
      }, {
        c: [0, 1.02, 0],
        rx: .05,
        rz: .05,
        col: rgb(.9, .35, .1),
        em: o.off ? 0 : 1.6
      }], 9, {
        m: 12,
        rough: .3
      }, this.X);
      this.cyl(0, 0, 0, .42, 1.1);
      const L = this.light(0, 1.6, 0, o.c || [1, .48, .16], o.i || 11, o.r || 13, {
        fk: 1
      });
      L.F = this.flame(0, 1.0, 0, o.s || .52, o.fc, L);
      if (o.off) {
        L.i = 0;
        L.F.on = false;
      }
      return L;
    });
  }
  candles(x, y, z, n = 5, o = {}) {
    return this.at(x, y, z, 0, () => {
      const g = this.geo(0, 0);
      for (let i = 0; i < n; i++) {
        const a = i * 2.4,
          r = i ? .06 + .035 * i : 0,
          h = this.rnd(.07, .24),
          cx = Math.cos(a) * r,
          cz = Math.sin(a) * r;
        loft(g, [{
          c: [cx, 0, cz],
          rx: .035,
          rz: .035
        }, {
          c: [cx, h * .8, cz],
          rx: .028,
          rz: .028,
          em: .05
        }, {
          c: [cx, h, cz],
          rx: .026,
          rz: .026,
          em: .5
        }], 6, {
          m: 15,
          col: rgb(.95, .84, .64),
          capT: 1
        }, this.X);
        this.flame(cx, h - .01, cz, .045, o.fc);
      }
      if (o.light !== 0) return this.light(0, .5, 0, o.c || [1, .55, .22], o.i || 2.2, o.r || 5.5, {
        fk: 1
      });
    });
  }
  lantern(x, y, z, o = {}) {
    const g = this.geo(x, z);
    this.box(x, y - .02, z, .2, .04, .2, {
      m: 6,
      solid: false
    });
    this.box(x, y + .28, z, .22, .05, .22, {
      m: 6,
      solid: false
    });
    for (const [a, b] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1]
      ]) this.box(x + a * .085, y, z + b * .085, .02, .3, .02, {
      m: 6,
      solid: false
    });
    this.box(x, y + .03, z, .12, .22, .12, {
      m: 17,
      em: o.em ?? 2.2,
      c: o.cl || rgb(1, .6, .25),
      solid: false
    });
    return this.light(x, y + .15, z, o.c || [1, .55, .22], o.i || 4, o.r || 8, {
      fk: .5
    });
  }
  barrel(x, z, y = 0, k = 1) {
    const g = this.geo(x, z);
    loft(g, [0, .25, .5, .75, 1].map(t => ({
      c: [x, y + t * .95 * k, z],
      rx: (.3 + .09 * Math.sin(t * Math.PI)) * k,
      rz: (.3 + .09 * Math.sin(t * Math.PI)) * k,
      ao: t ? 1 : .5
    })), 12, {
      m: 2,
      tile: .8,
      capT: 1
    }, this.X);
    for (const t of [.18, .8]) loft(g, [{
      c: [x, y + t * .95 * k, z],
      rx: .37 * k,
      rz: .37 * k
    }, {
      c: [x, y + (t + .06) * .95 * k, z],
      rx: .37 * k,
      rz: .37 * k
    }], 12, {
      m: 6
    }, this.X);
    this.cyl(x, y, z, .38 * k, .95 * k);
  }
  crate(x, z, y = 0, s = .8, yaw = 0) {
    this.at(x, y, z, yaw, () => {
      this.box(0, 0, 0, s, s, s, {
        m: 2,
        tile: 1
      });
      for (const a of [-1, 1])
        for (const b of [-1, 1]) this.box(a * s / 2, 0, b * s / 2, .09, s + .03, .09, {
          m: 2,
          tile: .7,
          c: rgb(.7, .6, .5),
          solid: false
        });
    });
  }
  grave(x, z, yaw = 0, t = 0, o = {}) {
    const y = o.y ?? this.gnd(x, z);
    this.at(x, y, z, yaw, () => {
      const c = o.c ?? rgb(.85, .87, .85);
      if (t === 0) {
        this.box(0, -.2, 0, .62, .95, .15, {
          m: 12,
          tile: 1.4,
          c
        });
        const g = this.geo(0, 0);
        tube(g, [0, .73, -.075], [0, .73, .075], .31, .31, 14, {
          m: 12,
          col: c,
          capT: 1,
          capB: 1
        }, this.X);
      } else if (t === 1) {
        this.box(0, -.2, 0, .2, 1.55, .16, {
          m: 12,
          tile: 1.4,
          c
        });
        this.box(0, .78, 0, .78, .2, .15, {
          m: 12,
          tile: 1.4,
          c,
          solid: false
        });
        this.box(0, -.1, 0, .6, .3, .42, {
          m: 12,
          c
        });
      } else {
        this.box(0, -.2, 0, .9, .75, 1.9, {
          m: 12,
          tile: 1.6,
          c
        });
        this.box(0, .55, 0, 1.08, .14, 2.08, {
          m: 12,
          tile: 1.6,
          c
        });
      }
    });
  }
  fence(x0, z0, x1, z1, o = {}) {
    const L = hyp(x1 - x0, z1 - z0),
      n = Math.max(1, Math.round(L / 2)),
      yaw = Math.atan2(-(z1 - z0), x1 - x0);
    for (let i = 0; i <= n; i++) {
      const x = lerp(x0, x1, i / n),
        z = lerp(z0, z1, i / n),
        y = this.gnd(x, z);
      this.box(x, y - .3, z, .13, 1.45 + this.rnd(-.1, .15), .13, {
        m: 2,
        tile: 1,
        yaw: yaw + this.rnd(-.1, .1),
        solid: false
      });
      if (i < n) {
        const X1 = lerp(x0, x1, (i + 1) / n),
          Z1 = lerp(z0, z1, (i + 1) / n),
          y1 = this.gnd(X1, Z1),
          g = this.geo(x, z);
        for (const h of [.45, .9])
          if (this.rnd() > .12) tube(g, [x, y + h + this.rnd(-.06, .06), z], [X1, y1 + h + this.rnd(-.1, .06), Z1],
            .05, .05, 4, {
              m: 2,
              rot: .78
            }, this.X);
      }
    }
    if (!o.ghost) this.solid((x0 + x1) / 2, this.gnd((x0 + x1) / 2, (z0 + z1) / 2) - 1, (z0 + z1) / 2, L, 2.3, .2, {
      walk: false,
      thin: 1
    }) && this.fixYaw(yaw);
  }
  fixYaw(yaw) {
    const S = this.sol[this.sol.length - 1],
      w = this.T.yaw + yaw;
    S.c = Math.cos(w);
    S.s = Math.sin(w);
  }
  // gabled house shell; door on +z side. o: w,d,h,lit,open
  house(x, z, yaw, o = {}) {
    const w = o.w || 6,
      d = o.d || 5,
      h = o.h || 2.8,
      y = o.y ?? this.gnd(x, z),
      rr = o.rr || w * .42;
    return this.at(x, y, z, yaw, () => {
      const tc = rgb(.55, .45, .38),
        wc = o.c ?? rgb(.8, .77, .72);
      if (!o.open) {
        this.box(0, -1.2, 0, w, h + 1.2, d, {
          m: 9,
          aob: 0,
          c: wc,
          no: 'b'
        });
        this.box(o.dx || 0, 0, d / 2 + .02, 1.1, 2.05, .1, {
          m: 2,
          tile: 1,
          c: rgb(.6, .5, .42),
          solid: false
        });
      } else {
        this.at(0, .1, 0, 0, () => this.roomBox(0, 0, w, d, h - .1, {
          s: [{
            x: o.dx || 0,
            w: 1.5,
            h: 2.15
          }],
          ...(o.sides || {})
        }, {
          m: 9,
          mf: 2,
          th: .3,
          c: wc,
          ceil: false,
          tf: 2
        }));
      }
      this.box(0, -1.2, 0, w + .25, 1.25, d + .25, {
        m: 12,
        no: 'b',
        solid: !!o.open
      });
      for (const a of [-1, 1])
        for (const b of [-1, 1]) this.box(a * w / 2, 0, b * d / 2, .28, h, .28, {
          m: 2,
          tile: 1.2,
          c: tc,
          solid: false
        });
      for (const b of [-1, 1]) {
        this.box(0, h - .2, b * d / 2, w + .1, .24, .3, {
          m: 2,
          tile: 1.2,
          c: tc,
          solid: false
        });
        for (const a of [-.27, .27]) {
          if (Math.abs(a * w - (o.dx || 0)) > 1.1 || b < 0) this.box(a * w, 0, b * d / 2, .18, h, .28, {
            m: 2,
            tile: 1.2,
            c: tc,
            solid: false
          });
        }
      }
      for (const a of [-1, 1]) {
        this.box(a * w / 2, h - .2, 0, .3, .24, d, {
          m: 2,
          tile: 1.2,
          c: tc,
          solid: false
        });
        this.box(a * w / 2, h * .48, 0, .3, .18, d, {
          m: 2,
          tile: 1.2,
          c: tc,
          solid: false
        });
      }
      const g = this.geo(0, 0),
        ov = .5,
        k = rr / (w / 2),
        T = 1.8;
      for (const s of [1, -1]) {
        const p = [s * (w / 2 + ov), h - ov * k, s * (d / 2 + ov)],
          u = [0, 0, -s * (d + 2 * ov)],
          v = [-s * (w / 2 + ov), rr + ov * k, 0];
        this.face(g, p, u, v, {
          m: 8,
          tile: T,
          c: o.cr
        });
        this.face(g, [p[0], p[1] - .1, -p[2]], [0, 0, s * (d + 2 * ov)], v, {
          m: 2,
          tile: 2,
          c: rgb(.4, .35, .3),
          ao: .6
        });
        this.at(0, 0, 0, 0, () => {
          const zz = s * d / 2,
            nr = this.n(0, 0, s),
            P = [
              [-w / 2, h],
              [w / 2, h],
              [0, h + rr]
            ].map(([a, b]) => g.v(...this.p(a, b, zz), ...nr, a / 2 * s, b / 2, 9, 1, 0, 0, wc));
          s > 0 ? g.i.push(P[0], P[1], P[2]) : g.i.push(P[1], P[0], P[2]);
          if (o.open) {
            const Q = [
              [-w / 2, h],
              [w / 2, h],
              [0, h + rr]
            ].map(([a, b]) => g.v(...this.p(a, b, zz - s * .1), ...this.n(0, 0, -s), a / 2, b / 2, 9, .6, 0,
              0, wc));
            s > 0 ? g.i.push(Q[1], Q[0], Q[2]) : g.i.push(Q[0], Q[1], Q[2]);
          }
        });
      }
      if (o.chim !== 0) this.box(w * .28, h * .6, -d * .2, .7, rr + h * .75, .7, {
        m: 0,
        tile: 1.6,
        solid: false
      });
      const win = (a, b, yw, lit) => this.at(a, 1.05, b, yw, () => {
        this.box(0, 0, 0, .72, .85, .06, {
          m: 17,
          em: lit ? .8 : 0,
          c: lit ? rgb(1, .56, .2) : rgb(.02, .025, .03),
          solid: false
        });
        this.box(0, 0, .03, .06, .85, .06, {
          m: 2,
          solid: false,
          c: tc
        });
        this.box(0, .4, .03, .72, .06, .06, {
          m: 2,
          solid: false,
          c: tc
        });
        this.box(0, -.08, .05, .9, .09, .16, {
          m: 2,
          solid: false,
          c: tc
        });
        if (lit) this.light(0, .5, .9, [1, .52, .2], 2.4, 6, {
          fk: .6
        });
      });
      if (!o.open) {
        win(-w * .3, d / 2 + .03, 0, o.lit);
        win(w * .3, d / 2 + .03, 0, o.lit === 2);
        win(w / 2 + .03, 0, Math.PI / 2, 0);
        win(-w / 2 - .03, 0, -Math.PI / 2, 0);
      }
      return this.T;
    });
  }
  tower(x, z, r, h, o = {}) {
    const y = o.y ?? this.gnd(x, z) - 1,
      g = this.geo(x, z),
      c = o.c;
    loft(g, [{
      c: [x, y, z],
      rx: r * 1.12,
      rz: r * 1.12
    }, {
      c: [x, y + h * .12, z],
      rx: r,
      rz: r
    }, {
      c: [x, y + h, z],
      rx: r * .97,
      rz: r * .97
    }, {
      c: [x, y + h + .5, z],
      rx: r * 1.12,
      rz: r * 1.12
    }, {
      c: [x, y + h + 1.2, z],
      rx: r * 1.12,
      rz: r * 1.12
    }], o.seg || 16, {
      m: 0,
      tile: 2.6,
      capT: 1,
      col: c
    }, this.X);
    if (o.cone) loft(g, [{
      c: [x, y + h + 1.2, z],
      rx: r * 1.28,
      rz: r * 1.28
    }, {
      c: [x, y + h + 1.2 + o.cone, z],
      rx: .03,
      rz: .03
    }], o.seg || 16, {
      m: 8,
      tile: 2.2,
      capB: 1
    }, this.X);
    else {
      const n = Math.round(r * 3.2);
      for (let i = 0; i < n; i++) {
        const a = i / n * TAU;
        this.box(x + Math.cos(a) * r * 1.02, y + h + 1.2, z + Math.sin(a) * r * 1.02, r * .85 * TAU / n * .6, .7,
        .4, {
          m: 0,
          yaw: -a + Math.PI / 2,
          solid: false,
          c
        });
      }
    }
    for (let i = 0; i < (o.win ?? 3); i++) {
      const a = (o.wa ?? 1) + i * 1.7,
        hy = y + h * (.35 + .2 * i);
      this.at(x + Math.cos(a) * r * 1.0, hy, z + Math.sin(a) * r * 1.0, -a + Math.PI / 2, () => {
        this.box(0, 0, 0, .3, 1.1, .16, {
          m: 17,
          solid: false,
          em: o.lit ? 1.4 : 0,
          c: o.lit ? rgb(1, .5, .2) : rgb(.01, .01, .012)
        });
      });
    }
    this.cyl(x, y, z, r * 1.05, h + 3);
  }
  crenel(x0, x1, z, y, th = .6, c) {
    const n = Math.round((x1 - x0) / 1.5);
    for (let i = 0; i < n; i++) this.box(x0 + (i + .5) * (x1 - x0) / n, y, z, .85, .8, th, {
      m: 0,
      solid: false,
      c
    });
  }
  window(x, y, z, yaw, w, h, o = {}) {
    this.at(x, y, z, yaw, () => {
      const g = this.geo(0, 0),
        n = 8,
        r = w / 2,
        rise = r * 1.35,
        sp = h - rise,
        em = o.em ?? .9,
        c = o.c ?? rgb(.7, .75, 1),
        pts = [
          [-r, 0],
          [r, 0],
          [r, sp]
        ];
      for (let i = 1; i <= n; i++) {
        const t = 1 - 2 * i / n;
        pts.push([t * r, sp + rise * Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(t), 1.6)))]);
      }
      const nr = this.n(0, 0, 1),
        id = pts.map(([a, b]) => g.v(...this.p(a, b, 0), ...nr, a / 2.2, b / 2.2, o.m ?? 14, 1, em, 0, c)),
        k = g.v(...this.p(0, h * .5, 0), ...nr, 0, h * .5 / 2.2, o.m ?? 14, 1, em, 0, c);
      for (let i = 0; i < id.length; i++) g.i.push(k, id[i], id[(i + 1) % id.length]);
      const F = [...pts, pts[0]];
      for (let i = 0; i < F.length - 1; i++) tube(g, [F[i][0], F[i][1], .02], [F[i + 1][0], F[i + 1][1], .02],
        .09, .09, 5, {
          m: 0
        }, this.X);
      for (const a of o.mul || [0]) this.box(a * r, 0, .02, .07, h * .93, .07, {
        m: 6,
        solid: false
      });
      for (let b = 1; b < h - .5; b += 1) this.box(0, b, .02, w, .05, .06, {
        m: 6,
        solid: false
      });
    });
  }
  bookcase(x, z, yaw, w = 2, h = 2.6, y = 0) {
    this.at(x, y, z, yaw, () => {
      this.box(0, 0, -.16, w, h, .08, {
        m: 2,
        c: rgb(.6, .5, .42)
      });
      for (const a of [-1, 1]) this.box(a * w / 2, 0, 0, .08, h + .05, .4, {
        m: 2,
        c: rgb(.6, .5, .42),
        solid: false
      });
      this.solid(0, 0, 0, w, h, .4, {
        walk: false
      });
      for (let b = 0; b <= h; b += h / 5) this.box(0, Math.min(b, h - .02), 0, w, .05, .38, {
        m: 2,
        c: rgb(.62, .52, .44),
        solid: false
      });
      const C = [
        [.35, .10, .08],
        [.12, .20, .15],
        [.25, .18, .10],
        [.12, .13, .26],
        [.32, .27, .18],
        [.16, .10, .14]
      ];
      for (let s = 0; s < 5; s++) {
        let a = -w / 2 + .08;
        while (a < w / 2 - .12) {
          const t = this.rnd(.035, .085),
            bh = this.rnd(.28, .42);
          if (this.rnd() > .12) {
            const c = C[Math.floor(this.rnd(0, 6))],
              k = this.rnd(1.1, 2);
            this.box(a + t / 2, s * h / 5 + .05, .02, t * .94, bh, .24, {
              m: 7,
              tile: .6,
              c: rgb(c[0] * k, c[1] * k, c[2] * k),
              solid: false,
              no: 'bn'
            });
          }
          a += t;
        }
      }
    });
  }
  table(x, z, yaw, w = 3, d = 1.1, y = 0, h = .8) {
    this.at(x, y, z, yaw, () => {
      this.box(0, h - .08, 0, w, .09, d, {
        m: 2,
        solid: false,
        c: rgb(.8, .7, .6)
      });
      for (const a of [-1, 1])
        for (const b of [-1, 1]) this.box(a * (w / 2 - .15), 0, b * (d / 2 - .12), .12, h - .08, .12, {
          m: 2,
          solid: false
        });
      this.solid(0, 0, 0, w, h, d, {
        walk: false
      });
    });
  }
  bench(x, z, yaw, w = 2.4, y = 0) {
    this.at(x, y, z, yaw, () => {
      this.box(0, .4, 0, w, .07, .34, {
        m: 2,
        solid: false,
        c: rgb(.75, .65, .55)
      });
      for (const a of [-1, 1]) this.box(a * (w / 2 - .2), 0, 0, .09, .4, .3, {
        m: 2,
        solid: false
      });
      this.solid(0, 0, 0, w, .45, .34, {
        walk: false
      });
    });
  }
  banner(x, y, z, yaw, w, h, c) {
    this.at(x, y, z, yaw, () => {
      const g = this.geo(0, 0),
        n = 6,
        nr = this.n(0, 0, 1);
      let p;
      for (let i = 0; i <= n; i++) {
        const f = i / n,
          zz = .06 + .05 * Math.sin(f * 5),
          q = [-1, 0, 1].map(s => g.v(...this.p(s * w / 2, -f * h + (i === n && s ? .35 : 0), zz + .02 * s), ...
            nr, s * .4, f * h / 1.2, 7, 1, 0, 0, c));
        if (p)
          for (let k = 0; k < 2; k++) g.quad(q[k], q[k + 1], p[k + 1], p[k]);
        p = q;
      }
      tube(g, [-w / 2 - .12, .03, .06], [w / 2 + .12, .03, .06], .03, .03, 5, {
        m: 6
      }, this.X);
    });
  }
  bellGeo(k = 1, c = rgb(1, .78, .42)) {
    const g = this.tg || this.geo(0, 0),
      P = [
        [.0, .98],
        [.16, .97],
        [.27, .9],
        [.32, .75],
        [.36, .5],
        [.43, .25],
        [.56, .06],
        [.6, 0]
      ].reverse();
    loft(g, P.map(([r, y]) => ({
      c: [0, y * k, 0],
      rx: Math.max(.002, r * k),
      rz: Math.max(.002, r * k)
    })), 20, {
      m: 6,
      tile: Math.max(1, k * 1.7),
      col: c
    }, this.X);
    loft(g, P.map(([r, y]) => ({
      c: [0, y * k * .96, 0],
      rx: Math.max(.002, r * k * .92),
      rz: Math.max(.002, r * k * .92)
    })), 20, {
      m: 6,
      tile: 1,
      col: rgb(.3, .22, .13),
      flip: 1,
      ao: .5
    }, this.X);
    tube(g, [0, .8 * k, 0], [0, .02 * k, 0], .03 * k, .05 * k, 6, {
      m: 6
    }, this.X);
    ball(g, [0, 0, 0], .09 * k, .09 * k, .09 * k, 8, {
      m: 6
    }, this.X);
  }
  chain(p, q, r = .03, o = {}) {
    const g = this.tg || this.geo(p[0], p[2]),
      L = hyp(...v3.sub(q, p)),
      n = Math.max(2, Math.round(L / (r * 5)));
    for (let i = 0; i < n; i++) {
      const a = v3.add(p, v3.sub(q, p), i / n),
        b = v3.add(p, v3.sub(q, p), (i + .9) / n);
      const d = v3.norm(v3.sub(q, p)),
        s = i % 2 ? [r, 0, 0] : [0, 0, r];
      const sd = Math.abs(d[1]) > .6 ? s : i % 2 ? [0, r, 0] : [-d[2] * r, 0, d[0] * r];
      for (const k of [1, -1]) tube(g, v3.add(a, sd, k), v3.add(b, sd, k), r * .38, r * .38, 4, {
        m: 6,
        em: o.em,
        col: o.c
      }, this.X);
    }
  }
}
