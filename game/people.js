'use strict';
// Sculpted people: heads with real features, hair, jointed hands. Used by actors.js when it builds its models.
// Heads are a dense grid bent into a face by smooth bumps, so no texture or asset files are needed.
const EYE_Y = 1.715,
  EYE_X = .0315,
  EYE_Z = -.0615,
  SKIN = 18;
const gs = (x, c, s) => {
  x = (x - c) / s;
  return Math.exp(-.5 * x * x);
};
const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
// smooth curve through [y, value] pairs
const spline = T => y => {
  if (y <= T[0][0]) return T[0][1];
  const n = T.length;
  if (y >= T[n - 1][0]) return T[n - 1][1];
  let i = 0;
  while (T[i + 1][0] < y) i++;
  const t = (y - T[i][0]) / (T[i + 1][0] - T[i][0]),
    v = j => T[clamp(j, 0, n - 1)][1],
    a = v(i - 1),
    b = v(i),
    c = v(i + 1),
    d = v(i + 2);
  return b + .5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
};
const HEAD_W = spline([
  [-.122, .020],
  [-.112, .033],
  [-.098, .044],
  [-.08, .055],
  [-.05, .066],
  [-.02, .073],
  [0, .0755],
  [.03, .077],
  [.06, .074],
  [.09, .060],
  [.112, .037],
  [.127, .003]
]);
const HEAD_F = spline([
  [-.122, .050],
  [-.114, .075],
  [-.1, .086],
  [-.084, .0835],
  [-.064, .087],
  [-.044, .0885],
  [-.02, .087],
  [0, .085],
  [.02, .093],
  [.045, .0945],
  [.075, .085],
  [.1, .064],
  [.118, .034],
  [.127, .003]
]);
const HEAD_B = spline([
  [-.122, .020],
  [-.1, .040],
  [-.05, .072],
  [0, .094],
  [.04, .099],
  [.075, .087],
  [.1, .064],
  [.118, .034],
  [.127, .003]
]);
const mouthY = x => -.0635 + .0002 * Math.pow(Math.min(1.3, Math.abs(x) / .0195), 2);

// forward push of the features at face position (x, y); x is measured from the middle, y from the eye line
function features(x, y, o) {
  const X = Math.abs(x),
    t = X / .0195,
    lip = t < 1 ? Math.sqrt(1 - t * t) : 0,
    my = mouthY(x);
  let b = 0;
  b += o.nose * smooth(.008, -.028, y) * (1 - smooth(-.036, -.0455, y)) * gs(X, 0, lerp(.0062, .0088, smooth(0, -.034,
    y)));
  b += .0062 * gs(X, .0108, .0048) * gs(y, -.0375, .0048);
  b += o.cheek * gs(X, .043, .016) * gs(y, -.024, .016) - (o.gaunt || 0) * gs(X, .046, .013) * gs(y, -.056, .018);
  b += .0035 * gs(X, .027, .019) * gs(y, .0195, .0065) * (o.brow || 1) - .002 * gs(X, 0, .010) * gs(y, .004, .008);
  b += .004 * gs(X, 0, .015) * gs(y, -.102, .010) - .0012 * gs(X, 0, .0022) * gs(y, -.050, .005);
  if (o.hollow) {
    b -= .034 * smooth(1.15, .55, hyp((X - .031) / .021, (y - .001) / .017));
    b -= .036 * smooth(1.12, .5, hyp(x / .021, (y + .074) / .027));
    return b;
  }
  b -= .017 * gs(X, EYE_X, .0145) * gs(y, 0, .0092);
  b += lip * (.0042 * gs(y, my + .0042, .0032) + .0052 * gs(y, my - .0050, .0036)) - .0032 * gs(y, my, .0015) * (t <
    1.15 ? 1 : 0) - .0016 * gs(X, .0212, .003) * gs(y, my, .004);
  if (o.old) {
    b += .0009 * Math.sin(y * 950) * smooth(.03, .036, y) * (1 - smooth(.062, .072, y)) * gs(X, 0, .035);
    b -= .0028 * gs(X, .024 + (-.04 - y) * .35, .0028) * smooth(-.03, -.04, y) * (1 - smooth(-.066, -.08, y));
    b += .0024 * gs(X, EYE_X, .011) * gs(y, -.0165, .0035);
  }
  return b;
}
// point on the bare head for angle a (0 = straight ahead) and height y
function headPt(a, y, o, off = 0) {
  const s = Math.sin(a),
    c = Math.cos(a),
    e = c > 0 ? .9 : 1,
    w = HEAD_W(y) * (o.wide || 1) * (y < -.03 ? lerp(1, o.jaw || 1, smooth(-.03, -.09, y)) : 1),
    d = c > 0 ? HEAD_F(y) : HEAD_B(y);
  let x = Math.sign(s) * Math.pow(Math.abs(s), e) * w,
    z = -Math.sign(c) * Math.pow(Math.abs(c), c > 0 ? .94 : 1) * d;
  if (!off && c > 0) z -= features(x, y, o) * smooth(0, .35, c);
  if (off) {
    const l = hyp(x / w, z / d) || 1,
      k = hyp(s, c);
    x += s / k * off;
    z -= c / k * off;
    y += off * smooth(.06, .12, y);
  }
  return [x, y, z];
}
const place = (p, k) => [p[0] * k, 1.70 + (EYE_Y - 1.70 + p[1]) * k, p[2] * k];

// grid of points -> smooth shaded surface; at(i, j) gives {p, col, em, bw, ao}
function sheet(g, nu, nv, at, m, wrap, flip) {
  const P = [];
  for (let j = 0; j <= nv; j++) {
    const r = [];
    for (let i = 0; i <= nu; i++) r.push(at(i / nu, j / nv, i, j));
    P.push(r);
  }
  const id = [];
  for (let j = 0; j <= nv; j++) {
    const r = [];
    for (let i = 0; i <= nu; i++) {
      const L = P[j][i ? i - 1 : wrap ? nu - 1 : 0].p,
        R = P[j][i < nu ? i + 1 : wrap ? 1 : nu].p,
        D = P[j ? j - 1 : 0][i].p,
        U = P[j < nv ? j + 1 : nv][i].p,
        q = P[j][i];
      let n = v3.norm(v3.cross(v3.sub(R, L), v3.sub(U, D)));
      if (hyp(...n) < .1) n = [0, 1, 0];
      if (flip) n = n.map(x => -x);
      r.push(g.v(...q.p, ...n, i / nu * (q.tu || 1), j / nv * (q.tv || 1), m, q.ao ?? 1, q.em || 0, q.bw, q.col));
    }
    id.push(r);
  }
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++)
      if (!(P[j][i].h && P[j][i + 1].h && P[j + 1][i].h && P[j + 1][i + 1].h)) flip ? g.quad(id[j][i + 1], id[j][i], id[
        j + 1][i], id[j + 1][i + 1]) : g.quad(id[j][i], id[j][i + 1], id[j + 1][i + 1], id[j + 1][i]);
}
const faceA = u => {
  const t = u * 2 - 1;
  return -Math.PI * (.36 * t + .64 * t * t * t);
}; // more columns at the front
const faceY = spline([
  [0, -.112],
  [.03, -.121],
  [.12, -.09],
  [.55, -.036],
  [.68, -.012],
  [.82, .024],
  [1, .127]
]); // more rows at the mouth

// o: skin, lip, k size, q detail, nose, cheek, gaunt, hollow, old, eye (iris colour), hair (brow colour)
function head(g, o) {
  o = {
    k: 1.18,
    q: 1,
    nose: .020,
    cheek: .005,
    lip: [.50, .17, .14],
    ...o
  };
  const K = o.k,
    sk = o.skin,
    B = BW(2),
    nu = Math.round(76 * o.q),
    nv = Math.round(84 * o.q);
  sheet(g, nu, nv, (u, v) => {
    const a = faceA(u),
      y = faceY(v),
      f = Math.cos(a) > 0,
      p = headPt(a, y, o);
    if (v < .02) {
      p[0] *= .45;
      p[2] *= .45;
    }
    const x = p[0],
      X = Math.abs(x),
      my = mouthY(x);
    let c = sk,
      em = 0,
      ao = 1,
      bw = B;
    if (f) {
      c = mix3(c, [sk[0] * 1.02, sk[1] * .72, sk[2] * .66], .55 * (o.blush ?? 1) * gs(X, .040, .015) * gs(y, -.026,
        .013) + .5 * (o.blush ?? 1) * gs(X, 0, .009) * gs(y, -.034, .009));
      ao = 1 - .3 * gs(X, 0, .02) * gs(y, -.088, .006) - .55 * gs(X, .0062, .0026) * gs(y, -.0445, .0022) - .25 *
        gs(X, .016, .003) * gs(y, -.037, .006);
      if (o.hollow) {
        const e = hyp((X - .031) / .021, (y - .001) / .017),
          h = hyp(x / .021, (y + .074) / .027),
          q = Math.min(e, h);
        c = mix3([.10, .035, .02], c, smooth(.85, 1.5, q));
        if (q < .8) {
          c = mix3([1, .52, .14], [.6, .16, .03], smooth(.1, .8, q));
          em = 1.9 * smooth(.9, .2, q) * (e < h ? 1 : .6);
        }
      } else {
        c = mix3(c, [sk[0] * .66, sk[1] * .46, sk[2] * .44], (o.tired ?? .4) * gs(X, EYE_X, .016) * gs(y, -.004,
          .010));
        const t = X / .0195,
          l = t < 1 ? Math.pow(1 - t * t, .7) : 0,
          top = my + .0082 * l * (1 - .2 * gs(X, 0, .004)),
          bot = my - .0098 * l;
        if (t < 1) c = mix3(c, o.lip, .85 * smooth(top + .0009, top - .0009, y) * smooth(bot - .0012, bot + .0012,
          y));
        c = mix3(c, [.11, .02, .02], .9 * gs(y, my, .0011) * smooth(1.1, .9, t));
        if (y < my) bw = BW(2, 18, .93 * (1 - smooth(.026, .066, X)) * smooth(0, -.0015, y - my) * (1 - .6 * smooth(
          -.112, -.121, y)));
      }
    }
    const n = 1 + (vnoise(x * 260 + 40, y * 260 + 40) - .5) * .10;
    return {
      p: place(p, K),
      col: rgb(c[0] * n, c[1] * n, c[2] * n),
      em,
      ao,
      bw
    };
  }, SKIN, true);
  loft(g, [{
    c: [0, 1.45, .02],
    rx: .062,
    rz: .058,
    bw: BW(1)
  }, {
    c: [0, 1.52, .012],
    rx: .047 * (o.neck || 1),
    rz: .05,
    bw: BW(1, 2, .5)
  }, {
    c: [0, EYE_Y - .10 * K, .008],
    rx: .045 * (o.neck || 1),
    rz: .052,
    bw: B,
    ao: .55
  }, {
    c: [0, EYE_Y - .06 * K, .012],
    rx: .042,
    rz: .05,
    bw: B,
    ao: .4
  }], 14, {
    m: SKIN,
    col: rgb(...sk)
  });
  if (o.hollow) return;
  const ic = o.eye || [.10, .20, .12];
  for (const s of [-1, 1]) {
    const C = [s * EYE_X, 0, EYE_Z],
      sph = (r, ph, ps) => place([C[0] + r * Math.sin(ph) * Math.cos(ps), r * Math.sin(ps), C[2] - r * Math.cos(ph) *
        Math.cos(ps)
      ], K);
    // eyeball: rings around the line of sight, so pupil and iris are crisp circles
    const E = [
      [0, [.005, .005, .006]],
      [.13, [.005, .005, .006]],
      [.15, ic.map(v => v * 1.5)],
      [.27, ic],
      [.37, ic.map(v => v * .35)],
      [.41, [.55, .50, .46]],
      [.75, [.60, .54, .50]],
      [1.5, [.42, .28, .25]]
    ];
    sheet(g, 20, E.length - 1, (u, v, i, j) => {
      const [r, c] = E[j], q = u * TAU, R = .0165;
      return {
        p: place([C[0] + R * Math.sin(r) * Math.cos(q), R * Math.sin(r) * Math.sin(q), C[2] - R * Math.cos(r)], K),
        col: rgb(...c),
        bw: BW(s < 0 ? 16 : 17),
        ao: 1 - .35 * smooth(.35, 1.2, r)
      };
    }, SKIN, true);
    ball(g, place([C[0] - .0024, .0032, C[2] - .0163], K), .0013 * K, .0013 * K, .0008 * K, 6, {
      m: 17,
      col: rgb(1, .95, .85),
      em: .9,
      bw: B
    });
    const open = o.open ?? 1,
      up = a => (.02 + .37 * open * Math.pow(Math.max(0, 1 - a * a), .55)) - .05 * a * s,
      lo = a => -.02 - .27 * Math.pow(Math.max(0, 1 - a * a), .7),
      lid = [sk[0] * .92, sk[1] * .74, sk[2] * .70];
    sheet(g, 16, 8, (u, v) => {
      const a = u * 2 - 1,
        ps = lerp(up(a), 1.9, v * v),
        rim = v < .01;
      return {
        p: sph(rim ? .0168 : .0174, a * 1.12, ps),
        col: rgb(...(rim ? lid.map(q => q * .55) : lid)),
        bw: BW(15),
        ao: .85
      };
    }, SKIN, false, true);
    sheet(g, 16, 5, (u, v) => {
      const a = u * 2 - 1,
        ps = lerp(lo(a), -1.35, v * v),
        rim = v < .01;
      return {
        p: sph(rim ? .0168 : .0173, a * 1.12, ps),
        col: rgb(...(rim ? [sk[0] * .9, sk[1] * .5, sk[2] * .45] : lid)),
        bw: B,
        ao: .9
      };
    }, SKIN);
    if (o.lash !== 0)
      for (const fl of [false, true]) sheet(g, 16, 1, (u, v) => {
        const a = u * 2 - 1;
        return {
          p: sph(.0172 + v * .0034 * (1 - .5 * a * a), a * 1.12, up(a) + .012 + v * .10),
          col: rgb(.05, .025, .015),
          bw: BW(15)
        };
      }, SKIN, false, fl);
    const bc = o.brows || [.2, .09, .04];
    {
      const q = X => {
          const a = Math.asin(clamp(X / .078, -1, 1));
          return a;
        },
        P = (X, Y, l) => {
          let z = -HEAD_F(Y) * Math.pow(Math.max(.05, Math.cos(q(X))), .94) - features(X, Y, o);
          return place([X, Y, z - l], K);
        };
      for (let r = 0; r < 3; r++) {
        const pt = t => {
          const X = s * lerp(.0120, .0500, t),
            Y = .0190 + r * .0013 * (1 - t) + .0070 * Math.sin(t * 2.25) - .0030 * t;
          return P(X, Y, .0004 + .0004 * r);
        };
        strand(g, [0, .25, .5, .75, 1].map(pt), t => [(o.old ? .0024 : .00135) * K * (.55 + .8 * t * (1 - t) * 2) * (1 -
          .55 * t), (o.old ? .0022 : .0010) * K * (1 - .5 * t)], 6, {
          m: SKIN,
          side: [0, 1, 0],
          bw: B,
          colf: t => rgb(...bc.map(v => v * (.8 + .25 * r + .15 * Math.sin(t * 40 + r * 2))))
        }, 14);
      }
    }
  }
  if (o.ears)
    for (const s of [-1, 1]) {
      const at = (x, y, z) => place([s * x, y, z], K);
      ball(g, at(.080, -.010, .004), .0085 * K, .027 * K, .016 * K, 12, {
        m: SKIN,
        col: rgb(sk[0], sk[1] * .82, sk[2] * .78),
        bw: B
      });
      ball(g, at(.0865, -.007, .000), .0035 * K, .017 * K, .009 * K, 10, {
        m: SKIN,
        col: rgb(sk[0] * .5, sk[1] * .35, sk[2] * .3),
        bw: B
      });
    }
  if (o.freckles)
    for (let i = 0; i < 46; i++) {
      const x = (h2(i, 1) - .5) * .096,
        y = -.022 + (h2(i, 2) - .5) * .026 - Math.abs(x) * .05;
      if (Math.abs(x) < .009 && y < -.02) continue;
      const a = Math.asin(clamp(x / .078, -1, 1)),
        r = .0006 + .0006 * h2(i, 3),
        z = -HEAD_F(y) * Math.pow(Math.cos(a), .94) - features(x, y, o) - .0006,
        k = g.v(...place([x, y, z], K), Math.sin(a), 0, -Math.cos(a), 0, 0, SKIN, 1, 0, B, rgb(sk[0] * .62, sk[1] * .42,
          sk[2] * .34)),
        id = [];
      for (let j = 0; j < 5; j++) {
        const q = j / 5 * TAU;
        id.push(g.v(...place([x + Math.cos(q) * r * Math.cos(a), y + Math.sin(q) * r, z + Math.cos(q) * r * Math.sin(
          a)], K), Math.sin(a), 0, -Math.cos(a), 0, 0, SKIN, 1, 0, B, rgb(sk[0] * .72, sk[1] * .52, sk[2] * .44)));
      }
      for (let j = 0; j < 5; j++) g.i.push(k, id[(j + 1) % 5], id[j]);
    }
}
// shell of hair over the skull. line(a) is the lowest hair height at angle a; col base colour
function hairCap(g, o) {
  const K = o.k || 1.18,
    th = o.th || .012,
    B = BW(2);
  sheet(g, o.nu || 96, o.nv || 26, (u, v) => {
    const a = -(u * 2 - 1) * Math.PI,
      y = lerp(o.low ?? -.115, .1268, 1 - Math.pow(1 - v, 1.35)),
      h = o.line(Math.abs(a)),
      e = smooth(h - .006, h + .012, y),
      st = Math.sin(a * 47 + y * 60 + vnoise(a * 9 + 20, y * 40 + 9) * 5),
      pt = o.part ? 1 - .75 * gs(Math.abs(Math.sin(a)) * HEAD_W(y), 0, .004) * (Math.cos(a) > -.3 ? 1 : 0) : 1;
    const p = headPt(a, y, o, lerp(-.006, th * (.75 + .25 * pt), e) + e * (o.groove ?? .0016) * st + (o.curl || 0) *
        e * vnoise(a * 11 + 30, y * 130 + 30)),
      k = (.72 + .22 * st + .25 * vnoise(a * 24 + 50, y * 14 + 7)) * lerp(.55, 1, pt);
    return {
      p: place(p, K),
      col: rgb(o.col[0] * k, o.col[1] * k, o.col[2] * k),
      bw: B,
      ao: lerp(.5, 1, e),
      h: e <= 0,
      tu: 6,
      tv: 3
    };
  }, o.m ?? SKIN, true);
}
// tube or ribbon along a smooth path; r(t) gives [width, thickness]
function strand(g, pts, r, seg, o, n = 14) {
  const C = [0, 1, 2].map(k => spline(pts.map((p, i) => [i / (pts.length - 1), p[k]]))),
    at = t => C.map(f => f(t)),
    R = [];
  let a = o.side || [1, 0, 0];
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      d = v3.norm(v3.sub(at(Math.min(1, t + .02)), at(Math.max(0, t - .02)))),
      k = v3.dot(a, d);
    a = v3.norm(v3.sub(a, d.map(x => x * k)));
    const b = v3.cross(a, d),
      [w, h] = r(t);
    R.push({
      c: at(t),
      rx: w,
      rz: h,
      a,
      b,
      bw: o.bwf ? o.bwf(t) : undefined,
      col: o.colf ? o.colf(t) : undefined
    });
  }
  loft(g, R, seg, {
    ...o,
    flip: v3.dot(v3.cross(R[0].a, R[0].b), v3.sub(R[1].c, R[0].c)) > 0
  });
}
// one finger or thumb: starts at p along d and curls towards n. L phalanx lengths, A bend at each joint
function finger(g, p, d, n, L, A, r, o) {
  const ax = v3.norm(v3.cross(d, n)),
    R = [];
  let a = 0,
    q = p;
  const dir = () => v3.norm(v3.add(d.map(x => x * Math.cos(a)), n, Math.sin(a))),
    put = (c, k, dd) => R.push({
      c,
      rx: r * k,
      rz: r * k * .94,
      a: ax,
      b: v3.cross(ax, dd)
    });
  const tp = [1, .93, .82, .70];
  L.forEach((l, i) => {
    const a0 = a;
    a += A[i];
    const e = dir();
    a = (a0 + a) / 2;
    const m = dir();
    a = a0 + A[i];
    put(q, tp[i] * (i ? 1.07 : 1), m);
    put(v3.add(q, e, l * .5), lerp(tp[i], tp[i + 1], .5) * .95, e);
    q = v3.add(q, e, l);
    if (i === L.length - 1) {
      const c = v3.add(q, e, -r * .35);
      R.push({
        c,
        rx: r * tp[i + 1] * .98,
        rz: r * tp[i + 1] * .9,
        a: ax,
        b: v3.cross(ax, e)
      }, {
        c: v3.add(q, e, r * .18),
        rx: r * tp[i + 1] * .72,
        rz: r * tp[i + 1] * .66,
        a: ax,
        b: v3.cross(ax, e)
      }, {
        c: v3.add(q, e, r * .42),
        rx: r * .12,
        rz: r * .1,
        a: ax,
        b: v3.cross(ax, e)
      });
      if (o.nail) {
        const up = v3.cross(ax, e),
          s = v3.dot(up, n) > 0 ? -1 : 1,
          U = up.map(x => x * s),
          nc = v3.add(v3.add(q, e, -r * .35), U, r * tp[i + 1] * .80);
        loft(g, [
          [-.62, .30],
          [-.45, .56],
          [.1, .62],
          [.55, .5],
          [.72, .2]
        ].map(([z, w]) => ({
          c: v3.add(nc, e, r * z),
          rx: r * w * .95,
          rz: r * .16,
          a: ax,
          b: U
        })), 7, {
          m: SKIN,
          col: rgb(...o.nail),
          bw: o.bw,
          capT: 1,
          capB: 1,
          flip: v3.dot(v3.cross(ax, U), e) > 0
        });
      }
    }
  });
  const f = v3.dot(v3.cross(R[0].a, R[0].b), v3.sub(R[1].c, R[0].c)) > 0;
  loft(g, R, o.seg || 7, {
    m: SKIN,
    col: o.col,
    bw: o.bw,
    flip: f
  });
}
// a relaxed hand hanging from a sleeve; s is the side, w the wrist position
function handDown(g, s, w, bw, o) {
  const k = o.k || 1,
    c = o.skin,
    col = rgb(...c),
    kn = rgb(c[0], c[1] * .84, c[2] * .8),
    nail = o.claw ? [c[0] * .45, c[1] * .4, c[2] * .35] : [Math.min(1, c[0] * 1.12), c[1] * 1.02, c[2] * 1.02],
    P = (x, y, z) => [w[0] + s * x * k, w[1] + y * k, w[2] + z * k],
    seg = o.seg || 8,
    op = {
      bw,
      seg,
      col,
      nail
    };
  loft(g, [{
    c: P(0, .06, 0),
    rx: .019 * k,
    rz: .025 * k
  }, {
    c: P(0, 0, 0),
    rx: .016 * k,
    rz: .024 * k
  }, {
    c: P(.001, -.022, -.002),
    rx: .0165 * k,
    rz: .033 * k
  }, {
    c: P(.002, -.055, -.004),
    rx: .0155 * k,
    rz: .040 * k
  }, {
    c: P(0, -.080, -.004),
    rx: .0125 * k,
    rz: .039 * k
  }, {
    c: P(-.002, -.090, -.004),
    rx: .007 * k,
    rz: .034 * k
  }].reverse(), 12, {
    m: SKIN,
    col,
    bw,
    capB: 1
  });
  const long = o.claw ? 1.22 : 1;
  [
    [-.033, .036, .8],
    [-.012, .041, 1],
    [.010, .038, .95],
    [.030, .030, .72]
  ].forEach(([z, l, m], i) => {
    const q = o.curl ?? .22,
      L = [l * long, l * .66 * long, l * .5 * long].map(v => v * k);
    finger(g, P(0, -.080 + Math.abs(i - 1.3) * .004, z - .002), v3.norm([-s * .10, -1, z * 1.6]), [-s, 0, 0], L, [
      q * (.8 + i * .16), q * 1.35, q * .9
    ], .0091 * k * (i === 3 ? .86 : 1), op);
    ball(g, P(.010, -.078, z - .002), .0065 * k, .0085 * k, .0085 * k, 6, {
      m: SKIN,
      col: kn,
      bw
    });
  });
  finger(g, P(-.004, -.026, -.026), v3.norm([-s * .35, -.72, -.62]), v3.norm([-s * .6, -.4, .55]), [.036 * k, .030 * k,
    .024 * k
  ], [0, .30, .22], .0112 * k, op);
}
// first-person hand in a fingerless leather glove
function gloved(g, bn, F, palm, o) {
  const bw = BW(bn),
    sk = [.52, .33, .235],
    lt = rgb(.17, .10, .065),
    ed = rgb(.30, .19, .12),
    nail = [.62, .43, .34];
  loft(g, palm.map(q => ({
    ...q,
    bw
  })), 14, {
    m: 7,
    tile: .22,
    col: o.leather,
    capT: 1,
    capB: 1,
    flip: o.flip
  });
  for (const [p, d, n, L, A, r] of F) {
    finger(g, p, v3.norm(d), v3.norm(n), L, A, r, {
      seg: 9,
      col: rgb(...sk),
      bw,
      nail
    }); // glove sleeve over the first joint
    const e = v3.norm(v3.add(v3.norm(d).map(x => x * Math.cos(A[0])), v3.norm(n), Math.sin(A[0]))),
      ax = v3.norm(v3.cross(d, n)),
      b = v3.cross(ax, e),
      R = [
        [-.35, 1.22],
        [.45, 1.17],
        [.72, 1.15],
        [.75, 1.27],
        [.86, 1.25],
        [.88, 1.0]
      ].map(([t, w], i) => ({
        c: v3.add(p, e, L[0] * t),
        rx: r * w,
        rz: r * w,
        a: ax,
        b,
        col: i > 2 ? ed : undefined
      }));
    loft(g, R, 9, {
      m: 7,
      tile: .22,
      col: o.leather,
      bw,
      flip: v3.dot(v3.cross(ax, b), e) > 0
    });
  }
}
