'use strict';
// The five chapters: geometry, encounters and script. Reading this file spoils the story.
const until = f => f,
  C3 = (r, g, b) => rgb(r, g, b);
// corridor: signed distance to a chain of [x,z,radius] points (negative inside)
const chainSDF = L => (x, z) => {
  let m = 1e9;
  for (const P of L)
    for (let i = 0; i < Math.max(1, P.length - 1); i++) {
      const a = P[i],
        b = P[i + 1] || a,
        dx = b[0] - a[0],
        dz = b[1] - a[1],
        t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)),
        d = hyp(x - a[0] - dx * t, z - a[1] - dz * t) - lerp(a[2], b[2], t);
      if (d < m) m = d;
    }
  return m;
};
// distance along a road given as a chain of [x,z] points: lets a script ask "has the player already gone past this?"
const along = P => {
  const S = [];
  let L = 0;
  for (let i = 0; i < P.length - 1; i++) {
    const l = hyp(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]);
    S.push([P[i][0], P[i][1], P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1], l, L]);
    L += l;
  }
  const f = (x, z) => {
    let m = 1e9,
      v = 0;
    for (const [a, b, dx, dz, l, o] of S) {
      const t = clamp(((x - a) * dx + (z - b) * dz) / (l * l)),
        d = hyp(x - a - dx * t, z - b - dz * t);
      if (d < m) {
        m = d;
        v = o + t * l;
      }
    }
    return v;
  };
  f.at = s => {
    const q = S.find(q => s <= q[5] + q[4]) || S[S.length - 1],
      t = clamp((s - q[5]) / q[4]);
    return [q[0] + q[2] * t, q[1] + q[3] * t];
  };
  return f;
};
// wait until the player is near a point, has gone past it, or o.when() is true
function* goTo(G, x, z, r = 3, o = {}) {
  G.go(x, z, {
    stop: Math.min(1, r * .5),
    ...o
  });
  yield() => G.near(x, z, r * 1.35) || G.passed(x, z) || !!(o.when && o.when(G.p));
}
// wait until something is used; walking up to it is enough unless o.auto is 0
function* useAt(G, u, o = {}) {
  u.auto = o.auto ?? 1.7;
  G.go(u.x, u.z, {
    k: 'use',
    hy: u.y,
    y: u.y + 1,
    ...o
  });
  yield() => u.n > 0 && G.mode === 'play';
}
// a pause that ends early when the group w is beaten
function* lull(G, t, w) {
  const e = G.t + t;
  yield() => G.t > e || G.clear(w);
}

function* shootAll(G, l) {
  for (;;) {
    const s = l.find(q => q.on);
    if (!s) return;
    if (!G.goal || G.goal.tgt !== s) {
      G.go(s.sx ?? s.x, s.sz ?? s.z, {
        k: 'shoot',
        tgt: s,
        hy: s.y,
        stop: 1
      });
    }
    yield() => !s.on;
  }
}
const bars = (W, w, h) => {
  for (let i = 0; i <= Math.round(w / .38); i++) W.box(-w / 2 + i * w / Math.round(w / .38), 0, 0, .07, h, .07, {
    m: 6
  });
  for (let y = .3; y < h; y += .8) W.box(0, y, 0, w, .08, .05, {
    m: 6
  });
};

function portcullis(G, W, x, z, w, h, o = {}) {
  const y = o.y ?? 0,
    P = W.prop(W => bars(W, w, h), x, y, z, 0),
    S = W.solid(x, y, z, w, h, .4, {
      walk: false
    });
  return {
    P,
    S,
    open(t = 2.6) {
      AU.play('gate', {
        x,
        z
      });
      G.anim(t, k => {
        P.y = y + (h - .2) * smooth(0, 1, k);
        P.upd();
      }, () => {
        S.on = false;
        G.nav(x - w, z - 2, x + w, z + 2);
      });
    }
  };
}

function door(G, W, x, z, yaw, w, h, o = {}) {
  const y = o.y ?? 0,
    c = Math.cos(yaw),
    s = Math.sin(yaw),
    P = W.prop(W => {
      W.box(w / 2, 0, 0, w, h, .12, {
        m: 2,
        tile: 1.2,
        c: C3(.72, .58, .46)
      });
      for (const q of [.25, h - .5]) W.box(w / 2, q, 0, w * .96, .12, .17, {
        m: 6
      });
      W.box(w - .18, h * .45, 0, .08, .22, .26, {
        m: 6
      });
    }, x - c * w / 2, y, z + s * w / 2, yaw),
    S = W.at(x, y, z, yaw, () => W.solid(0, 0, 0, w, h, .35, {
      walk: false
    }));
  return {
    P,
    S,
    x,
    z,
    open(d = 1) {
      AU.play('door', {
        x,
        z
      });
      S.on = false;
      G.nav(x - 3, z - 3, x + 3, z + 3);
      const a = P.yaw;
      G.anim(1.6, k => {
        P.yaw = a + d * 1.75 * smooth(0, 1, k);
        P.upd();
      });
    }
  };
}

function deck(W, a, b, w, y) {
  const L = hyp(b[0] - a[0], b[1] - a[1]),
    yaw = Math.atan2(-(b[0] - a[0]), -(b[1] - a[1])),
    n = Math.round(L / .42);
  W.at(a[0], y, a[1], yaw, () => {
    for (let i = 0; i <= n; i++) W.box(W.rnd(-.06, .06), -.1 + W.rnd(-.015, .015), -i * L / n, w + W.rnd(-.15, .15),
      .08, .36, {
        m: 2,
        tile: 1.1,
        solid: false,
        c: C3(W.rnd(.6, .85), W.rnd(.55, .75), W.rnd(.5, .7))
      });
    for (let i = 0; i <= L / 3; i++)
      for (const s of [-1, 1]) {
        W.box(s * w / 2, -2.6, -i * 3, .16, 3.1 + W.rnd(0, .5), .16, {
          m: 2,
          solid: false,
          c: C3(.5, .45, .42)
        });
      }
    W.solid(0, -.3, -L / 2, w + .5, .28, L + 1);
  });
}

function keeper(G, x, z, yaw, o = {}) {
  const a = G.foe('keeper', x, z, {
    yaw,
    k: 1.55,
    st: 'npc',
    safe: true,
    deaf: 1,
    disC: [1, .7, .3],
    ...o
  });
  a.L = null;
  a.vanish = (t = 1.6) => {
    if (a.van) return;
    a.van = 1;
    G.anim(t, k => {
      a.dis = k;
    }, () => {
      a.out = true;
    });
    G.burst(a.x, a.y + 1.6, a.z, 40, [1.4, .8, .3], {
      d: 2.4,
      s: 1
    });
  };
  return a;
}
const lampAt = (G, a) => {
  const p = a.bone(14, .245, 2.1, -.35);
  return {
    x: p[0],
    y: p[1],
    z: p[2],
    c: [1, .62, .28],
    i: 6 * (1 - (a.dis || 0)),
    r: 11,
    fl: 1
  };
};

function rise(G, l) {
  return l.map(([k, x, z]) => {
    const a = G.foe(k, x, z, {
      sink: 1.9,
      st: 'npc',
      safe: true
    });
    G.anim(2.2 + Math.random(), t => {
      a.sink = 1.9 * (1 - smooth(0, 1, t));
    }, () => {
      a.sink = 0;
      a.st = 'idle';
      a.safe = false;
      G.alert(a);
    });
    G.burst(x, a.y + .2, z, 18, [.25, .2, .15], {
      add: 0,
      k: 2,
      z: .5,
      d: 1.8,
      a: .5
    });
    AU.play('groan', a, .6);
    return a;
  });
}
const groan = (G, s) => {
  AU.bell(65, .9, 7, null, .95);
  AU.play('shake');
  G.shake = 1.1;
  if (s) G.say('', s);
};
const NIGHT = {
  ambA: [.030, .042, .070],
  ambB: [.014, .014, .018],
  moonD: v3.norm([-.45, .5, -.62]),
  moonC: [.62, .80, 1.15],
  skyA: [.008, .014, .035],
  skyB: [.022, .036, .062],
  fogC: [.018, .028, .046],
  fog: [.026, -1, .22, 1],
  shaft: 1,
  exp: 1.35,
  far: 95,
  wind: .1,
  storm: 0,
  vig: .75,
  sat: 1,
  tint: [1, 1, 1],
  keyR: 10
};
// forest floor, banks, trees and grass around a corridor
function forest(W, F, box, o = {}) {
  const [x0, z0, x1, z1] = box, hf = (x, z) => {
    const d = F(x, z),
      n = fbm2(x * .045 + 9, z * .045) * 5 - 2.5;
    let h = n * .5 + smooth(-1, 7, d) * 3.2 + smooth(5, 24, d) * 5 + vnoise(x * .4, z * .4) * .16;
    return o.hf ? o.hf(x, z, h, d) : h;
  };
  W.terrain(x0, z0, x1, z1, o.st || 1.6, hf, (x, z, h, n) => {
    const d = F(x, z),
      g = .55 + .5 * vnoise(x * .25, z * .25),
      p = 1 - smooth(-3.2, -.5, d) * .35;
    return o.cf ? o.cf(x, z, h, d, g) : [g * p * 1.05, g * p, g * p * .92, 1];
  }, (x, z) => F(x, z) > (o.edge || 27));
  const free = o.free || (() => true);
  const area = (x1 - x0) * (z1 - z0);
  for (let i = 0; i < area / (o.den || 13); i++) {
    const x = W.rnd(x0 + 2, x1 - 2),
      z = W.rnd(z0 + 2, z1 - 2),
      d = F(x, z);
    if (d < 1.1 || d > 24 || !free(x, z)) continue;
    if (d < 4 && W.r() < .35) continue;
    const l = d < 7 ? 0 : d < 13 ? 1 : 2;
    if (d < 9 && W.r() < (o.dead ?? .2)) W.dead(x, z, W.rnd(5, 10), {
      k: d < 5 ? 3 : 2
    });
    else W.pine(x, z, W.rnd(8, 16), l);
  }
  for (let i = 0; i < area / (o.gr || 5); i++) {
    const x = W.rnd(x0, x1),
      z = W.rnd(z0, z1),
      d = F(x, z);
    if (d < -2.6 && W.r() < .82 || d > 7 || !free(x, z)) continue;
    const g = W.rnd(.55, 1);
    W.grass(x, z, W.rnd(.25, .75), C3(.72 * g, .78 * g, .62 * g));
  }
  for (let i = 0; i < area / 170; i++) {
    const x = W.rnd(x0, x1),
      z = W.rnd(z0, z1),
      d = F(x, z);
    if (d < .3 || d > 9 || !free(x, z)) continue;
    W.rock(x, z, W.rnd(.3, 1.5));
  }
  return hf;
}
const motes = (c = [.5, .6, .8], n = 26) => (R, e, t) => {
  for (let i = 0; i < n; i++) {
    const a = i * 2.4 + t * .06 * (1 + i % 3),
      r = 2 + (i * 1.37) % 9;
    R.part(e[0] + Math.cos(a) * r, e[1] - .8 + ((i * .73 + t * .12 * (1 + i % 2)) % 3.2), e[2] + Math.sin(a) * r,
      .012 + .01 * (i % 3), ...c, .35 + .3 * Math.sin(t + i), 0, 0, 0, 1);
  }
};
const rain = n => (R, e, t) => {
  for (let i = 0; i < n; i++) {
    const a = h2(i, 3) * TAU,
      r = 1 + h2(i, 7) * 11,
      s = 13 + h2(i, 1) * 5,
      y = 7 - ((t * s + h2(i, 9) * 12) % 12);
    R.part(e[0] + Math.cos(a) * r - y * .12, e[1] + y, e[2] + Math.sin(a) * r, .35, .5, .6, .8, .16, 3, .12, 0, 0);
  }
};

const LEVELS = [
  // ------------------------------------------------------------------ I. The Weald Road
  (G, W) => {
    const PATH = [
        [0, 14, 5],
        [0, -20, 4.5],
        [14, -48, 5],
        [22, -72, 10],
        [8, -100, 4.5],
        [-16, -118, 5],
        [-30, -140, 12],
        [-26, -166, 4.5],
        [-6, -186, 5],
        [0, -206, 13],
        [0, -222, 4.2],
        [0, -246, 17],
        [10, -272, 6],
        [24, -292, 9],
        [24, -312, 3.2],
        [24, -326, 6],
        [24, -338, 8]
      ],
      F = chainSDF([PATH]);
    const flat = (x, z, h, X, Z, r, y) => lerp(y, h, smooth(r, r + 6, hyp(x - X, z - Z)));
    const hf = forest(W, F, [-62, -372, 72, 34], {
        free: (x, z) => z > -352 && hyp(x - 24, z + 312) > 9 && hyp(x + 41, z + 146) > 6 && hyp(x + 12, z + 208) >
          8 && hyp(x + 15, z + 236) > 5.5,
        hf: (x, z, h, d) => {
          h = flat(x, z, h, -41, -146, 5, .4);
          h = flat(x, z, h, -12, -208, 7, .3);
          h = flat(x, z, h, -15, -236, 4.5, .4);
          h = flat(x, z, h, 24, -310, 6, .2);
          h = flat(x, z, h, 0, -222, 5, .1);
          return z < -342 ? lerp(h, -26, smooth(-342, -356, z)) : h;
        }
      }),
      y = (x, z) => hf(x, z);
    // the far shore: castle over the mere
    W.at(24, -20, -440, 0, () => {
      for (const [x, z, r, h, c] of [
          [0, -14, 6, 52, 15],
          [-17, 0, 5, 25, 9],
          [17, 0, 5, 27, 9],
          [-30, -10, 4.5, 20, 8],
          [32, -8, 4.5, 21, 8],
          [9, -8, 3, 38, 9]
        ]) W.tower(x, z, r, h, {
        y: 0,
        cone: c,
        lit: 1,
        win: 3,
        wa: .6
      });
      W.box(0, 0, 0, 66, 15, 3, {
        m: 0,
        solid: false
      });
      W.crenel(-33, 33, 1, 15, 2);
      W.box(0, 0, -10, 24, 24, 14, {
        m: 0,
        solid: false
      });
      W.rock(0, -4, 44, {
        y: -14,
        h: .38
      });
    });
    for (let x = -90; x < 150; x += 15)
      for (let z = -470; z < -335; z += 15) W.face(W.geo(x + 7, z + 7), [x, -20, z + 15], [15, 0, 0], [0, 0, -15], {
        m: 16
      });
    // shrine clearing
    W.at(26, y(26, -76), -76, -.5, () => {
      W.box(0, 0, 0, 2.6, .3, 2, {
        m: 0
      });
      W.box(0, .3, -.3, 1.9, .9, 1.1, {
        m: 12
      });
      for (const s of [-1, 1]) W.box(s * .95, 1.2, -.5, .3, 1.9, .5, {
        m: 12
      });
      W.box(0, 3.1, -.5, 2.6, .3, 1.1, {
        m: 12
      });
      W.window(0, 1.3, -.72, 0, 1.3, 1.7, {
        em: .35,
        c: C3(.5, .65, 1)
      });
      W.box(0, 1.2, -.78, 1.7, 1.9, .1, {
        m: 12
      });
      W.candles(-.6, 1.2, .02, 5);
      W.candles(.65, 1.2, .1, 4, {
        light: 0
      });
      W.candles(1, .3, .75, 5, {
        light: 0
      });
    });
    W.at(14, y(14, -66), -66, .7, () => {
      W.at(0, .2, 0, 0, () => {
        W.box(0, .55, 0, 1.7, .1, 3, {
          m: 2
        });
        for (const s of [-1, 1]) W.box(s * .85, .6, 0, .08, .55, 3, {
          m: 2,
          solid: false
        });
      });
      W.barrel(.2, .6, .85, .8);
      W.barrel(-.4, -.4, .85, .8);
      W.barrel(1.9, 1.6, 0);
      const g = W.geo(0, 0);
      for (const s of [-1, 1]) tube(g, [s * 1.0, .5, .9], [s * 1.12, .5, .9], .52, .52, 12, {
        m: 2,
        capT: 1,
        capB: 1
      }, W.X);
      tube(g, [1.6, .06, -1.2], [1.7, .16, -1.2], .5, .5, 12, {
        m: 2,
        capT: 1,
        capB: 1
      }, W.X);
      W.lantern(0, 1.25, 1.6, {});
    });
    // woodcutter's yard
    W.house(-41, -146, .85, {
      lit: 2,
      w: 7,
      d: 5.5
    });
    W.torch(-37.5, y(-37.5, -139) + 1.5, -139, 0);
    W.box(-37.5, y(-37.5, -139) - .2, -139.08, .16, 2.3, .16, {
      m: 2
    });
    W.fence(-20, -132, -19, -146);
    W.fence(-40, -130, -33, -128.5);
    for (const [x, z] of [
        [-34, -147],
        [-33.2, -146.4],
        [-34.2, -145.6]
      ]) W.at(x, y(x, z), z, x, () => {
      const g = W.geo(0, 0);
      tube(g, [-.9, .2, 0], [.9, .2, 0], .19, .19, 8, {
        m: 3,
        capT: 1,
        capB: 1
      }, W.X);
    });
    W.barrel(-36.8, -142.6, y(-36.8, -142.6));
    W.crate(-26, -148, y(-26, -148), .8, .4);
    // ruined chapel and ward gate
    W.at(-12, y(-12, -208), -208, .35, () => {
      const c = C3(.86, .9, .86);
      W.box(0, -.6, 0, 9, .7, 12, {
        m: 1
      });
      W.wall(-4.5, 4.5, -6, 6.5, {
        m: 0,
        c
      }, [{
        x: 0,
        w: 2.2,
        h: 4,
        sill: 1.2,
        arch: 2
      }]);
      W.at(-4.5, 0, 0, Math.PI / 2, () => {
        W.wall(-6, 1, 0, 4.2, {
          c
        }, [{
          x: -3,
          w: 1.1,
          h: 2.4,
          sill: 1.1,
          arch: 2
        }]);
        W.wall(1, 5, 0, 1.8, {
          c
        });
      });
      W.at(4.5, 0, 0, Math.PI / 2, () => {
        W.wall(2, 6, 0, 5, {
          c
        }, [{
          x: 4,
          w: 1.1,
          h: 2.4,
          sill: 1.1,
          arch: 2
        }]);
        W.wall(-3, 0, 0, 1.2, {
          c
        });
      });
      W.box(0, .1, -4.6, 2, 1, .9, {
        m: 12
      });
      W.candles(-.4, 1.1, -4.6, 6);
      W.bench(-1.8, -1, 0, 2);
      W.bench(1.6, 1, .3, 2);
      W.grave(2.8, -4.4, .2, 1, {
        y: 0
      });
    });
    const wc = C3(.8, .84, .8);
    W.at(0, y(0, -222) - .6, -222, 0, () => {
      W.wall(-15, 15, 0, 3.4, {
        m: 0,
        c: wc,
        th: .7
      }, [{
        x: 0,
        w: 3.4,
        h: 3.5
      }]);
      for (const s of [-1, 1]) {
        W.box(s * 2.2, 0, 0, 1, 4.6, 1, {
          m: 0,
          c: wc
        });
        W.box(s * 2.2, 4.6, 0, 1.25, .25, 1.25, {
          m: 0,
          solid: false
        });
        ball(W.geo(0, 0), [s * 2.2, 5.15, 0], .36, .36, .36, 10, {
          m: 12
        }, W.X);
      }
    });
    const gate = portcullis(G, W, 0, -222, 3.4, 3, {
        y: y(0, -222)
      }),
      lamps = [
        [-7.5, -214, 4.6],
        [7.8, -211.5, 5.2],
        [3.8, -221.2, 6.4]
      ].map(([x, z, h], i) => {
        const Y = y(x, z);
        if (i < 2) W.dead(x + (i ? 1.5 : -1.5), z - .4, 7.5);
        else W.box(x, Y, -222, .2, 7, .2, {
          m: 2,
          solid: false
        });
        const yy = Y + h,
          P = W.prop(W => {
            W.chain([0, .3, 0], [0, 1.6, 0], .035);
            W.lanternM();
          }, x, yy, z),
          L = W.light(x, yy, z, [.35, .75, 1], 6, 11, {
            fk: .5
          });
        W.box(x + (i === 1 ? .7 : i ? 0 : -.7), yy + 1.55, i < 2 ? z : -221.6, i < 2 ? 1.7 : .12, .12, i < 2 ? .12 :
          .9, {
            m: 2,
            solid: false
          });
        return {
          x,
          y: yy,
          z,
          P,
          L
        };
      });
    // graveyard
    W.house(-15, -236, 1.35, {
      w: 5,
      d: 4.4,
      h: 2.5,
      lit: 1
    });
    for (let i = 0; i < 46; i++) {
      const x = -13 + (i % 8) * 3.9 + W.rnd(-.7, .7),
        z = -230 - Math.floor(i / 8) * 5.2 + W.rnd(-.8, .8);
      if (Math.abs(x - 2) < 2 || F(x, z) > -.8 || hyp(x + 15, z + 236) < 5) continue;
      W.grave(x, z, W.rnd(-.18, .18), W.rnd() < .16 ? 2 : W.rnd() < .4 ? 1 : 0);
      if (W.rnd() < .12) W.candles(x + .1, y(x, z + .8), z + .8, 3);
    }
    W.dead(9, -243, 9);
    W.dead(-6, -252, 10);
    // gatehouse
    const gy = y(24, -312);
    W.at(24, gy, -312, 0, () => {
      for (const s of [-1, 1]) W.tower(s * 6.4, 0, 3.2, 11, {
        y: -1.5,
        lit: 1,
        win: 2,
        wa: 1.2
      });
      W.wall(-4.4, 4.4, 0, 8, {
        th: 3,
        m: 0
      }, [{
        x: 0,
        w: 4,
        h: 4.8,
        arch: 1
      }]);
      W.crenel(-3.6, 3.6, 1.2, 8, .5);
      W.torch(-2.9, 2.6, 1.55, 0);
      W.torch(2.9, 2.6, 1.55, 0);
    });
    const pc = portcullis(G, W, 24, -312, 4, 4.6, {
      y: gy
    });
    const wx = 28.3,
      wz = -304,
      wy = y(wx, wz);
    W.at(wx, wy, wz, -.3, () => {
      for (const s of [-1, 1]) W.box(s * .55, 0, 0, .16, 1.3, .4, {
        m: 2
      });
      tube(W.geo(0, 0), [-.6, 1, 0], [.6, 1, 0], .2, .2, 10, {
        m: 2
      }, W.X);
    });
    W.brazier(20, -302, {
      y: y(20, -302)
    });
    W.brazier(17.5, -80, {
      y: y(17.5, -80),
      off: 1
    });
    G.note(12.7, y(14, -66) + 1.1, -67.2, 'cart');
    G.note(24.4, y(26, -76) + 1.1, -73.6, 'shrine');
    G.note(-36.2, y(-36, -143) + 1.1, -143.2, 'wood');
    W.box(-36.2, y(-36, -143) - .2, -143.2, .5, 1.1, .5, {
      m: 2
    });
    G.note(-11.7, y(-11.7, -231.9) + 1, -231.9, 'sexton');
    W.box(-11.7, y(-11.7, -231.9) - .3, -231.9, .7, 1.2, .5, {
      m: 12
    });
    const bowP = W.prop(W => {
      W.box(0, 0, 0, .09, .07, .85, {
        m: 2
      });
      for (const s of [-1, 1]) tube(W.tg, [0, .03, -.3], [s * .36, .03, -.16], .02, .01, 6, {
        m: 6
      });
      W.box(.3, -.02, .25, .16, .14, .5, {
        m: 7,
        c: C3(.4, .26, .16)
      });
    }, 26, y(26, -76) + 1.32, -75.7, .3);
    return {
      env: NIGHT,
      amb: 'forest',
      mood: 'calm',
      sdf: F,
      prog: along(PATH),
      nav: [-46, -348, 42, 22],
      inside: (x, z) => F(x, z) < .15,
      start: {
        x: 0,
        z: 10,
        yaw: 0,
        armed: false
      },
      title: t => ({
        eye: [Math.sin(t * .1) * .7 + 21, y(20, -62) + 2.0 + Math.sin(t * .13) * .15, -60],
        dir: [.28 + Math.sin(t * .07) * .12, .06, -1]
      }),
      envAt: (x, z) => z < -322 ? {
        ...NIGHT,
        fog: [.0045, -22, .05, 1],
        far: 235,
        fogC: [.03, .046, .075],
        skyB: [.05, .075, .12],
        shaft: .5,
        exp: 1.6
      } : z < -224 && z > -262 ? {
        ...NIGHT,
        fog: [.040, -1, .3, 1],
        fogC: [.016, .030, .044]
      } : NIGHT,
      * script(G) {
        G.weather = motes();
        G.obj('', '');
        yield 1.2;
        G.read(null);
        yield() => G.mode === 'play';
        G.obj('Follow the road', 'Find your sister, Linnet');
        G.tip(isTouch ? 'Left stick to walk, right stick to look. Push the left one all the way to run.' :
          'WASD to walk, mouse to look, Shift to run');
        G.go(0, -18, {
          stop: 1
        });
        yield 2;
        G.chat([
          ['Rowan', 'Nine days since she wrote. I should have left the hour it came.'],
          ['Rowan', 'I’m coming, Linnet.']
        ]);
        yield* goTo(G, 0, -18, 5);
        yield* goTo(G, 14, -50, 10);
        AU.play('raven', {
          x: 20,
          z: -70
        });
        G.chat([
          ['Rowan', 'No birds. No crickets. The castle bell used to carry this far.']
        ]);
        yield* goTo(G, 20, -70, 7);
        G.obj('Look around the shrine');
        G.cp();
        const b = G.use(26, y(26, -76) + 1.4, -75.7, 'Take the crossbow', () => {
          bowP.hide = 1;
          G.p.armed = true;
          AU.play('take');
          AU.play('latch');
          G.burst(26, y(26, -76) + 1.5, -75.7, 40, [.5, .8, 1.5], {
            d: 2
          });
        }, {
          glow: 1,
          r: 2.8
        });
        G.run((function*() {
          yield() => b.n > 0 || G.L.prog(G.p.x, G.p.z) > G.L.prog(12, -92);
          if (!b.n) G.say('Rowan', 'Something caught the light, back at that shrine. I should look.');
        })());
        G.say('Rowan', 'A crossbow. Left out in the rain, and not a speck of rust.');
        yield* useAt(G, b, {
          auto: 2.4
        });
        b.on = false;
        G.obj('Follow the road past the shrine');
        G.chat([
          ['', 'The quiver is full. You draw a bolt, and it is still full.']
        ]);
        G.tip(isTouch ? 'Big button to fire. Drag it for fine aim. The ring above the stick is for aiming closer.' :
          'Click to fire. Right-click to aim closer.');
        groan(G, 'Far off, a great bell strains, and does not ring.');
        const c = G.foe('husk', 11, -86, {
          v: 1,
          wake: 60,
          fast: .62
        });
        G.alert(c);
        G.go(11, -86, {
          quiet: 1
        });
        yield() => G.near(c.x, c.z, 13) || G.passed(11, -86) || c.st === 'down';
        G.chat([
          ['Rowan', 'Hello? Is that your cart? Sir?'],
          ['Rowan', 'His eyes. There’s a candle where his eyes should be.']
        ]);
        G.go(c.x, c.z);
        {
          const C = [c];
          yield() => G.clear(C);
        }
        G.chat([
          ['Rowan', 'He just knelt down. Like someone very tired.'],
          ['Rowan', 'He’s breathing. He’s asleep.']
        ]);
        G.cp();
        G.obj('Follow the road past the shrine');
        let w = G.wave([
          ['husk', 6, -106, {
            v: 0
          }],
          ['husk', 0, -110, {
            v: 2
          }]
        ], false);
        yield* goTo(G, -4, -110, 5);
        yield() => G.clear(w);
        G.obj('Someone has a fire lit ahead');
        w = G.wave([
          ['husk', -36, -138, {
            v: 3
          }],
          ['husk', -30, -150, {
            v: 1
          }],
          ['husk', -24, -139, {
            v: 0
          }]
        ], false);
        yield* goTo(G, -19, -122, 5);
        G.say('Rowan', 'The woodcutter’s place. The lamps are lit, at least.');
        yield* goTo(G, -30, -137, 8);
        w.forEach(a => G.alert(a));
        yield* lull(G, 6, w);
        w = w.concat(G.wave([
          ['hound', -27, -158],
          ['hound', -25, -162]
        ]));
        G.say('Rowan', 'Not wolves. Wolves don’t burn.');
        yield() => G.clear(w);
        G.cp();
        G.say('Rowan', 'Whoever lived here, they left in the middle of supper.');
        G.obj('Go on through the wood');
        yield* goTo(G, -26, -164, 5);
        w = G.wave([
          ['hound', -10, -186],
          ['hound', -2, -188],
          ['husk', -4, -192, {
            v: 2
          }]
        ]);
        yield() => G.clear(w);
        yield* goTo(G, -4, -190, 6);
        G.say('Rowan', 'The old chapel. The road goes through the graveyard behind it.');
        yield* goTo(G, 0, -211, 5);
        G.cp();
        G.obj('The gate is held by three blue lamps. Shoot them down');
        G.say('Rowan', 'Ward-lamps. Whoever hung those wanted the gate kept shut.');
        const T = lamps.map(l => G.shoot(l.x, l.y, l.z, .7, s => {
          s.on = false;
          l.L.i = 0;
          const Y0 = l.P.y,
            Y1 = y(l.x, l.z) + .1;
          G.anim(.7, k => {
            l.P.y = lerp(Y0, Y1, k * k);
            l.P.upd();
          }, () => {
            l.P.hide = 1;
            AU.play('break', l, .4);
          });
          G.burst(l.x, l.y, l.z, 40, [.4, .9, 1.6]);
        }, {
          glow: 1,
          c: [.3, .7, 1.4],
          sx: 0,
          sz: -210
        }));
        G.run(shootAll(G, T));
        yield() => T.filter(s => !s.on).length >= 1;
        w = G.wave([
          ['husk', -8, -196, {
            v: 1
          }],
          ['husk', 7, -196, {
            v: 3
          }]
        ]);
        yield() => T.every(s => !s.on);
        yield .4;
        gate.open();
        G.obj('They are coming through');
        yield 1.2;
        w = w.concat(G.wave([
          ['husk', -1, -228, {
            v: 0
          }],
          ['husk', 1.6, -230, {
            v: 2
          }],
          ['husk', 0, -234, {
            v: 4
          }]
        ]));
        yield 1.5;
        G.go(0, -236);
        yield() => G.clear(w);
        G.cp();
        G.obj('Cross the graveyard');
        const K = keeper(G, 8, -266, Math.PI + .3);
        const kl = W.light(0, 0, 0, [1, .62, .28], 6, 12);
        K.ai = () => Object.assign(kl, lampAt(G, K), {
          i0: 6,
          b: undefined
        });
        yield* goTo(G, 0, -232, 5);
        G.hush();
        G.go(4, -250, {});
        yield 1;
        AU.play('keeper', K);
        yield* G.talk([
          ['Rowan', 'Who is that? On the rise?'],
          ['Rowan', 'What is wrong with his head?']
        ]);
        G.anim(1.4, k => {
          K.nod = -Math.sin(k * Math.PI) * .8;
        });
        yield 1.5;
        yield* G.talk([
          ['', 'It bows to you, as a shopkeeper bows to a customer.']
        ]);
        K.vanish();
        kl.i = 0;
        K.ai = () => {
          kl.i = 0;
        };
        yield 1.5;
        w = rise(G, [
          ['husk', -5, -243],
          ['husk', 6, -240],
          ['husk', 1, -252]
        ]);
        yield* lull(G, 5, w);
        w = w.concat(rise(G, [
          ['husk', -8, -250],
          ['husk', 9, -250]
        ]));
        yield() => G.clear(w);
        w = G.wave([
          ['hound', 8, -270],
          ['hound', 12, -272],
          ['hound', 3, -262]
        ]);
        yield() => G.clear(w);
        G.cp();
        G.chat([
          ['Rowan', 'I can’t remember if I locked my door. Funny thing to think of.']
        ]);
        G.obj('Reach the gatehouse');
        yield* goTo(G, 23, -296, 6);
        G.cp();
        G.obj('Turn the winch to raise the gate');
        const u = G.use(wx, wy + 1.1, wz, 'Turn the winch', () => {});
        yield* useAt(G, u);
        AU.play('chain');
        G.obj('Hold on while the gate rises');
        G.go(24, -300, {
          quiet: 1
        });
        let up = 0,
          open = 0;
        G.anim(30, () => {
          up = Math.min(1, up + (G.t - (u.t ?? G.t)) / 20);
          u.t = G.t;
          pc.P.y = gy + 4.3 * up;
          pc.P.upd();
          if (up > .5 && !open) {
            open = 1;
            pc.S.on = false;
            G.nav(20, -316, 28, -308);
            AU.play('gate', {
              x: 24,
              z: -312
            });
          }
        });
        G.run((function*() {
          while (up < 1) {
            AU.play('chain', {
              x: wx,
              z: wz
            }, .6);
            yield 2;
          }
        })());
        w = G.wave([
          ['husk', 10, -276],
          ['husk', 13, -282]
        ]);
        yield* lull(G, 6, w);
        let v = G.wave([
          ['hound', 9, -274],
          ['hound', 12, -276],
          ['husk', 14, -284]
        ]);
        w = w.concat(v);
        yield* lull(G, 7, v);
        v = G.wave([
          ['husk', 11, -274],
          ['hound', 13, -278]
        ]);
        w = w.concat(v);
        yield() => open;
        G.obj('The gate is up. Go through');
        G.go(24, -330);
        yield() => G.clear(w) || G.passed(24, -318);
        G.rest(w);
        G.cp();
        G.obj('Go through the gate');
        yield* goTo(G, 24, -335, 4);
        G.hush();
        AU.mood = 'hope';
        G.goal = null;
        G.obj('');
        yield* G.talk([
          ['Rowan', 'There. Castle Morrow, across the water.'],
          ['Rowan', 'And one light, at the very top.']
        ]);
        groan(G);
        yield 2.4;
        yield* G.talk([
          ['Rowan', 'Hold on. I’m nearly there.']
        ]);
        G.fadeTo = 1;
        yield 1.8;
        G.chapter(1);
      }
    };
  },

  // ------------------------------------------------------------------ II. The Drowned Mere
  (G, W) => {
    const LAND = [
        [
          [0, 14, 9],
          [0, -6, 8]
        ],
        [
          [-4, -70, 21]
        ],
        [
          [31, -79, 10]
        ],
        [
          [-35, -85, 11]
        ],
        [
          [0, -248, 9],
          [0, -264, 11]
        ]
      ],
      PL = [
        [
          [0, -10, 1.3],
          [6, -34, 1.3],
          [-4, -53, 1.3]
        ],
        [
          [14, -73, 1.3],
          [24, -77, 1.3]
        ],
        [
          [-22, -76, 1.3],
          [-27, -80, 1.3]
        ],
        [
          [0, -88, 1.3],
          [0, -108, 1.6]
        ],
        [
          [0, -274, 1.9],
          [0, -292, 1.9]
        ],
        [
          [0, -288, 3],
          [0, -298, 2.4]
        ]
      ],
      FL = chainSDF(LAND),
      F = chainSDF([...LAND, ...PL]);
    const hf = (x, z) => {
      const d = FL(x, z);
      if (z < -286) return .1;
      return lerp(.35 + fbm2(x * .1, z * .1) * .5, -3.4, smooth(-1.2, 4.5, d));
    };
    W.terrain(-62, -302, 58, 40, 1.7, hf, (x, z) => {
      const g = .55 + .45 * vnoise(x * .3, z * .3),
        d = smooth(-3, 0, FL(x, z));
      return [g * lerp(1, .55, d), g * lerp(1, .6, d), g * lerp(.9, .55, d), 1];
    }, (x, z) => FL(x, z) > 6.5 && z > -286);
    W.water(-120, -330, 120, 60, -.35);
    for (const P of PL.slice(0, 4))
      for (let i = 0; i < P.length - 1; i++) deck(W, P[i], P[i + 1], 2.2, .42);
    const Y = (x, z) => W.ground(x, z, 1e9);
    // banks of reeds and dead trees around everything
    for (let i = 0; i < 1500; i++) {
      const x = W.rnd(-58, 54),
        z = W.rnd(-280, 34),
        d = FL(x, z);
      if (d < -4 && W.r() < .9 || d > 1.6) continue;
      W.grass(x, z, W.rnd(.4, 1.1), C3(.72, .74, .55));
    }
    for (let i = 0; i < 60; i++) {
      const x = W.rnd(-70, 66),
        z = W.rnd(-290, 40),
        d = F(x, z),
        rd = Math.abs(x) < 24 && z < -106 && z > -240 ? 0 : 1;
      if (d < 3 || !rd && Math.abs(x - Math.sin(z * .05) * 8) < 9) continue;
      const o = W.ter;
      W.ter = () => -1.4;
      W.dead(x, z, W.rnd(5, 9), {
        k: 3
      });
      W.ter = o;
    }
    for (let i = 0; i < 34; i++) {
      const s = i % 2 ? 1 : -1,
        z = 30 - i * 10;
      W.pine(s * W.rnd(48, 60), z, W.rnd(10, 16), 2);
    }
    // village
    for (const [x, z, yw, o] of [
        [-16, -60, 1.2, {
          lit: 1
        }],
        [9, -60, -.9, {
          lit: 0
        }],
        [-18, -77, 1.7, {
          lit: 0
        }],
        [6, -82, -2.4, {
          lit: 2
        }]
      ]) W.house(x, z, yw, {
      y: Y(x, z) - .1,
      ...o
    });
    W.at(-3, Y(-3, -70), -70, 0, () => {
      loft(W.geo(0, 0), [{
        c: [0, -.2, 0],
        rx: 1.1,
        rz: 1.1
      }, {
        c: [0, .85, 0],
        rx: 1.05,
        rz: 1.05
      }, {
        c: [0, .86, 0],
        rx: .75,
        rz: .75
      }, {
        c: [0, .3, 0],
        rx: .72,
        rz: .72,
        ao: .1
      }], 14, {
        m: 0
      }, W.X);
      W.cyl(0, 0, 0, 1.1, .9);
      for (const s of [-1, 1]) W.box(s, 0, 0, .14, 2.4, .14, {
        m: 2,
        solid: false
      });
      W.box(0, 2.3, 0, 2.3, .14, .14, {
        m: 2,
        solid: false
      });
      W.lantern(0, 1.9, 0);
    });
    W.crate(-9, -63, Y(-9, -63), .9, .3);
    W.barrel(-10.2, -63.5, Y(-10, -63));
    W.fence(-8, -84, -14, -82);
    W.torch(1.3, 2, -52.2, 0);
    W.box(1.3, -.5, -52.3, .16, 2.7, .16, {
      m: 2
    });
    // mill and church
    W.house(35, -85, -.7, {
      y: Y(35, -84) - .1,
      w: 6,
      d: 6,
      h: 5,
      lit: 1
    });
    W.at(30.8, 4.6, -80.6, -.7, () => {
      const g = W.geo(0, 0);
      for (let i = 0; i < 4; i++) {
        const a = i * TAU / 4 + .4,
          c = Math.cos(a),
          s = Math.sin(a);
        tube(g, [0, 0, .5], [c * 5, s * 5, .5], .09, .06, 4, {
          m: 2
        }, W.X);
        for (let k = 1; k < 10; k++) tube(g, [c * k * .5 - s * .0, s * k * .5, .5], [c * k * .5 - s * .9, s * k *
          .5 + c * .9, .5
        ], .025, .025, 3, {
          m: 2
        }, W.X);
      }
    });
    W.at(-40, Y(-38, -88) - .1, -91, .7, () => {
      W.wall(-4, 4, 0, 6, {
        m: 0
      }, [{
        x: 0,
        w: 1.8,
        h: 3.2,
        arch: 2
      }]);
      W.wall(-4, 4, -9, 5, {
        m: 0
      });
      for (const s of [-1, 1]) W.at(s * 4, 0, -4.5, Math.PI / 2, () => W.wall(-4.5, 4.5, 0, s > 0 ? 5 : 3, {
        m: 0
      }, [{
        x: 0,
        w: 1.2,
        h: 2.6,
        sill: 1.3,
        arch: 2
      }]));
      W.box(0, 0, -.2, 2.6, 9, 2.6, {
        m: 0,
        solid: false,
        no: 'ns'
      });
      W.box(0, 9, -.2, 3, .3, 3, {
        m: 0,
        solid: false
      });
    });
    const B1 = W.brazier(29, -76, {
        y: Y(29, -76),
        off: 1,
        i: 16,
        r: 20
      }),
      B2 = W.brazier(-33, -82, {
        y: Y(-33, -82),
        off: 1,
        i: 16,
        r: 20
      });
    W.torch(-.9, 1.9, -106.4, 0);
    W.box(-1.1, -1, -106.5, .16, 3.2, .16, {
      m: 2,
      solid: false
    });
    // drowned roofs along the crossing
    for (const [x, z, yw, dy] of [
        [16, -132, .5, -2.6],
        [-10, -146, 1.2, -3.0],
        [-24, -168, .2, -2.4],
        [8, -186, 2, -2.8],
        [17, -210, .9, -2.5],
        [-15, -214, 1.7, -2.9]
      ]) W.house(x, z, yw, {
      y: dy,
      lit: 0
    });
    W.at(20, -3, -168, .3, () => {
      W.box(0, 0, 0, 4, 9, 4, {
        m: 0
      });
      loft(W.geo(0, 0), [{
        c: [0, 9, 0],
        rx: 3.1,
        rz: 3.1
      }, {
        c: [0, 17, 0],
        rx: .05,
        rz: .05
      }], 4, {
        m: 8,
        rot: Math.PI / 4
      }, W.X);
      W.lantern(0, 6.4, 2.2, {
        c: [.4, .9, .8],
        cl: C3(.4, 1, .85)
      });
    });
    // the raft
    const raft = W.prop(W => {
        for (let i = -6; i <= 6; i++) W.box(i * .36, -.18, 0, .33, .2, 5, {
          m: 2,
          tile: 1.3,
          c: C3(.8 - (i & 1) * .12, .7, .6)
        });
        for (const z of [-1.9, 1.9]) W.box(0, .02, z, 4.7, .1, .28, {
          m: 2
        });
        W.box(-2.2, 0, -2.2, .12, 2, .12, {
          m: 2
        });
        W.box(-2.2, 1.7, -2.05, .2, .26, .2, {
          m: 17,
          em: 2,
          c: C3(1, .6, .25)
        });
      }, 0, .06, -140, 0),
      rl = W.light(0, 2, -140, [1, .55, .22], 5, 11, {
        fk: .5
      });
    raft.hide = 1;
    rl.i = 0;
    // far bank, bridge, gate
    W.house(-7.5, -262, 1.4, {
      y: Y(-7, -262) - .1,
      w: 4.6,
      d: 4,
      lit: 1
    });
    W.brazier(5.5, -258, {
      y: Y(5.5, -258)
    });
    W.brazier(-4.5, -272, {
      y: Y(-4.5, -271)
    });
    W.at(0, 0, -293, 0, () => {
      W.wall(-30, 30, 0, 15, {
        th: 3,
        m: 0,
        y: -4
      }, [{
        x: 0,
        w: 4.2,
        h: 9,
        arch: 1
      }]);
      W.crenel(-30, 30, 1, 11, .8);
      for (const s of [-1, 1]) {
        W.tower(s * 6.5, .8, 3.4, 15, {
          y: -4,
          cone: 6,
          lit: 1,
          wa: 1.4
        });
        W.tower(s * 27, 0, 4.5, 17, {
          y: -4,
          cone: 8,
          lit: 1,
          wa: 1.2
        });
        W.torch(s * 2.8, 3, 1.55, 0);
      }
    });
    W.tower(3, -328, 6, 48, {
      y: -4,
      cone: 14,
      lit: 1
    });
    const br = W.prop(W => {
      for (let i = 0; i < 29; i++) W.box(0, -.12, .3 + i * .56, 3.7, .18, .52, {
        m: 2,
        tile: 1.2
      });
      for (const s of [-1, 1]) W.box(s * 1.6, .06, 8.1, .2, .16, 16.2, {
        m: 6
      });
    }, 0, .55, -291, 0);
    br.pitch = -1.5;
    br.upd();
    const bs = W.solid(0, -.2, -282.8, 3.9, .75, 17.2);
    bs.on = false;
    const wallS = W.solid(0, 0, -276.4, 6, 3, .4, {
      walk: false
    });
    const ch = [-1, 1].map(s => W.prop(W => W.chain([0, 0, 0], [0, -5.2, 0], .07, {
      em: .02
    }), s * 2.2, 9.4, -290.6));
    G.note(3.6, Y(3.6, -2) + 1, -2, 'ferry');
    W.box(3.6, Y(3.6, -2) - .4, -2.1, .7, 1.4, .1, {
      m: 2
    });
    G.note(2.8, Y(2.8, -78) + 1, -78, 'miller');
    W.crate(2.8, -78.1, Y(2.8, -78), .85, .2);
    G.note(5.2, Y(5.2, -268) + 1.2, -268, 'toll');
    W.box(5.2, Y(5.2, -268) - .3, -268.15, 1.1, 1.8, .1, {
      m: 2
    });
    const E = {
      ...NIGHT,
      ambA: [.030, .050, .062],
      ambB: [.012, .018, .020],
      moonD: v3.norm([.35, .42, -.75]),
      moonC: [.50, .74, .92],
      skyA: [.010, .020, .036],
      skyB: [.028, .046, .060],
      fogC: [.022, .038, .046],
      fog: [.040, 0, .20, 1.2],
      exp: 1.4
    };
    const ROUTE = [
      [0, -112],
      [9, -140],
      [-8, -172],
      [4, -205],
      [0, -238]
    ];
    return {
      env: E,
      amb: 'mere',
      mood: 'dread',
      sdf: F,
      prog: along([
        [0, 14],
        [0, -10],
        [6, -34],
        [-4, -53],
        [-4, -80],
        [0, -88],
        [0, -108],
        [0, -241],
        [0, -264],
        [0, -296]
      ]),
      nav: [-48, -300, 44, 24],
      inside: (x, z) => F(x, z) < .1,
      start: {
        x: 0,
        z: 12,
        yaw: 0
      },
      stepAt: (x, z) => FL(x, z) > -1 ? 'wood' : 'step',
      envAt: (x, z) => z < -246 ? {
        ...E,
        fog: [.022, 0, .2, 1]
      } : E,
      * script(G) {
        G.weather = motes([.45, .7, .65], 22);
        G.obj('Cross the water to the castle', 'Find your sister');
        G.go(0, -8);
        yield 1;
        G.chat([
          ['Rowan', 'The mere’s come up over the fields. There was a village here.'],
          ['Rowan', 'There’s a causeway, of sorts.']
        ]);
        let w = G.wave([
          ['husk', 5, -36, {
            v: 2
          }]
        ], false);
        yield* goTo(G, 6, -33, 5);
        yield() => G.clear(w);
        w = G.wave([
          ['wraith', -16, -40],
          ['wraith', 16, -48]
        ]);
        G.chat([
          ['Rowan', 'Something’s walking on the water.']
        ]);
        G.tip('Shoot their lights out of the air, or step aside');
        yield() => G.clear(w);
        G.cp();
        yield* goTo(G, -4, -56, 5);
        G.obj('Search the village for a way across');
        w = G.wave([
          ['husk', -10, -70, {
            v: 1
          }],
          ['husk', 4, -72, {
            v: 3
          }],
          ['husk', -8, -80, {
            v: 4
          }],
          ['husk', 2, -64, {
            v: 0
          }]
        ], false);
        yield* goTo(G, -4, -66, 4);
        w.forEach(a => G.alert(a));
        yield() => G.clear(w);
        G.cp();
        G.chat([
          ['Rowan', 'The ferry landing’s empty. They used to call it with fires.'],
          ['Rowan', 'One by the mill, one by the church.']
        ]);
        const lit = (B, u) => {
          B.i = B.i0;
          B.off = 0;
          B.F.on = true;
          AU.play('light', B);
          AU.play('light', B);
          G.burst(B.x, B.y, B.z, 60, [1.6, .7, .2], {
            up: 2
          });
        };
        // two beacons, in whichever order the player likes
        G.obj('Light the two beacons, by the mill and by the church');
        const BC = [
          [29, -76, B1, [
            ['hound', 32, -74],
            ['hound', 27, -84]
          ], () => G.wave([
            ['wraith', 44, -70],
            ['wraith', 20, -92],
            ['husk', 26, -83, {
              v: 2
            }]
          ])],
          [-33, -82, B2, [
            ['husk', -14, -70],
            ['hound', -20, -73]
          ], () => {
            AU.bell(196, .4, 5, {
              x: -40,
              z: -91
            });
            return G.wave([
              ['wraith', -48, -78],
              ['wraith', -30, -100]
            ]).concat(rise(G, [
              ['husk', -31, -88],
              ['husk', -40, -82]
            ]));
          }]
        ].map(([x, z, B, g, wave]) => ({
          x,
          z,
          B,
          wave,
          w: G.wave(g, false),
          u: G.use(x, Y(x, z) + 1, z, 'Light the beacon', () => lit(B))
        }));
        w = [];
        for (let n = 0; n < 2; n++) {
          const L = BC.filter(b => !b.u.n);
          if (n) G.obj(L[0].x > 0 ? 'Light the beacon by the mill' : 'Light the beacon by the church');
          BC.forEach(b => b.u.auto = 1.9);
          G.go(L[0].x, L[0].z, {
            k: 'use',
            hy: L[0].u.y,
            y: L[0].u.y + 1
          });
          yield() => L.some(b => b.u.n);
          const b = L.find(b => b.u.n);
          G.say('Rowan', n ? 'That’s both of them lit.' : b.x > 0 ? 'One. Now the church.' : 'One. Now the mill.');
          G.cp();
          w = w.concat(b.w, b.wave());
        }
        G.obj('Someone is answering. Go down to the landing');
        G.go(0, -96);
        yield() => G.clear(w);
        G.cp();
        // the ferryman
        G.obj('Go down to the landing');
        raft.hide = 0;
        rl.i = 5;
        raft.x = 6;
        raft.z = -146;
        raft.upd();
        const K = keeper(G, 6, -146, Math.PI, {
            yaw: Math.PI,
            k: 1.4
          }),
          kl = W.light(0, 0, 0, [1, .62, .28], 6, 12),
          follow = () => {
            rl.x = raft.x - 2.2;
            rl.z = raft.z - 2.05;
            rl.y = raft.y + 1.8;
            K.x = raft.x + 1.2;
            K.z = raft.z - 1.75;
            K.y = raft.y;
            K.yaw = Math.PI;
            if (!K.out) Object.assign(kl, lampAt(G, K));
            raft.upd();
          };
        K.ai = follow;
        G.anim(9, k => {
          const s = smooth(0, 1, k);
          raft.x = lerp(6, 0, s);
          raft.z = lerp(-146, -111.6, s);
          raft.y = .1 + Math.sin(G.t * 1.2) * .03;
        });
        yield* goTo(G, 0, -98, 4);
        AU.play('keeper', K);
        G.chat([
          ['Rowan', 'It’s him. The one from the graveyard.'],
          ['Keeper', 'You lit the fires. I am always glad to be sent for.']
        ]);
        G.chat([
          ['Keeper', 'Come aboard. Your fare is already paid.']
        ]);
        G.obj('Step onto the raft');
        yield() => raft.z > -112.2;
        let u = G.use(0, 1.5, -109, 'Step onto the raft', () => {}, {
          r: 4
        });
        yield* useAt(G, u, {
          auto: 2.6
        });
        G.hush();
        G.goal = null;
        G.obj('Cross the mere');
        const p = G.p;
        G.ride = {
          x: raft.x,
          z: raft.z,
          y: .12,
          r: 1.5
        };
        p.rx = 0;
        p.rz = .8;
        G.L.sdf = null;
        const N = ROUTE.length - 1,
          RT = 74;
        let k0 = 0;
        G.anim(RT, k => {
          const s = k * N,
            i = Math.min(N - 1, Math.floor(s)),
            f = s - i,
            q = j => ROUTE[clamp(j, 0, N)],
            cr = a => {
              const A = q(i - 1)[a],
                B = q(i)[a],
                C = q(i + 1)[a],
                D = q(i + 2)[a];
              return .5 * (2 * B + (C - A) * f + (2 * A - 5 * B + 4 * C - D) * f * f + (3 * B - A - 3 * C + D) *
                f * f * f);
            };
          raft.x = cr(0);
          raft.z = cr(1);
          raft.y = .1 + Math.sin(G.t * 1.2) * .04;
          raft.roll = Math.sin(G.t * .9) * .015;
          G.ride.x = raft.x;
          G.ride.z = raft.z;
          G.ride.y = raft.y + .02;
          k0 = k;
          follow();
        });
        const near = (dx, dz) => [raft.x + dx, raft.z + dz],
          W2 = l => G.wave(l.map(([dx, dz]) => ['wraith', ...near(dx, dz), {
            ghost: 1
          }]));
        w = [];
        yield 3;
        w = W2([
          [-14, -16],
          [13, -18]
        ]);
        yield 6;
        yield* G.talk([
          ['Keeper', 'You shoot well. It is a good bow. I made it for someone like you.'],
          ['Rowan', 'What are you?'],
          ['Keeper', 'I keep the tolls. Only that.']
        ]);
        w = w.concat(W2([
          [-15, -12],
          [15, -12],
          [2, -22]
        ]));
        yield 5;
        yield* G.talk([
          ['Keeper', 'Tell me. What did your mother sing, when she kneaded the bread?']
        ]);
        yield 1;
        yield* G.talk([
          ['Rowan', 'She sang… It was the one about…'],
          ['Rowan', 'I had it a moment ago.'],
          ['Keeper', 'Yes. Thank you.']
        ]);
        w = w.concat(W2([
          [-13, -16],
          [14, -14],
          [-4, -22],
          [6, 14]
        ]));
        yield() => k0 > .8;
        yield* G.talk([
          ['Keeper', 'She is very stubborn, the girl. She will not let go of my rope.'],
          ['Rowan', 'If you’ve touched her…'],
          ['Keeper', 'I touch nobody. They are all given to me.']
        ]);
        yield() => k0 >= 1;
        for (const a of w)
          if (!a.out && a.st !== 'down') {
            a.hp = 0;
            a.st = 'down';
            a.dt = 0;
          } K.vanish();
        K.ai = null;
        kl.i = 0;
        G.ride = null;
        G.L.sdf = F;
        p.x = 0;
        p.z = -241;
        p.y = Y(0, -241);
        G.cp();
        AU.play('wood');
        G.obj('Reach the drawbridge');
        yield* goTo(G, 0, -258, 5);
        G.cp();
        G.say('Rowan', 'Bridge is up. Two chains, two old padlocks.');
        G.obj('Shoot the padlocks to drop the bridge');
        const lk = [-1, 1].map((s, i) => G.shoot(s * 2.2, 6.4, -290.4, .75, q => {
          if (--q.hp > 0) return;
          q.on = false;
          AU.play('chain', q);
          ch[i].hide = 1;
          G.burst(q.x, q.y, q.z, 50, [1.6, .8, .3]);
        }, {
          hp: 2,
          glow: 1,
          sx: 0,
          sz: -270
        }));
        w = G.wave([
          ['husk', -7, -256],
          ['husk', 7, -254]
        ]);
        const more = (function*() {
          yield 7;
          w.push(...G.wave([
            ['wraith', -14, -274],
            ['wraith', 14, -272]
          ]));
          yield 9;
          if (lk.some(q => q.on)) w.push(...G.wave([
            ['hound', -6, -250],
            ['hound', 6, -250]
          ]));
        })();
        G.run(more);
        G.run(shootAll(G, lk));
        yield() => lk.some(q => !q.on);
        w.push(...rise(G, [
          ['husk', -5, -262],
          ['husk', 6, -262],
          ['husk', 0, -256]
        ]));
        yield() => lk.every(q => !q.on);
        AU.play('chain');
        G.anim(1.5, k => {
          br.pitch = lerp(-1.5, 0, k * k);
          br.upd();
        }, () => {
          G.shake = 1.4;
          AU.play('gate');
          AU.play('break', null, .5);
          bs.on = true;
          wallS.on = false;
          G.nav(-6, -299, 6, -270);
          G.burst(0, .5, -278, 60, [.4, .35, .3], {
            add: 0,
            k: 2,
            z: .7,
            a: .5
          });
        });
        yield 1.7;
        G.obj('Enter the castle');
        G.go(0, -291);
        yield() => G.clear(w) || G.passed(0, -284);
        G.rest(w);
        yield* goTo(G, 0, -291, 3);
        G.hush();
        G.goal = null;
        G.obj('');
        groan(G, 'The bell strains again. Closer now. Somebody is holding it.');
        yield 2;
        yield* G.talk([
          ['Rowan', 'I’m here. I’m here to…'],
          ['Rowan', 'To bring her home. Yes.']
        ]);
        G.fadeTo = 1;
        yield 1.8;
        G.chapter(2);
      }
    };
  },

  // ------------------------------------------------------------------ III. Castle Morrow
  (G, W) => {
    const wd = C3(.7, .58, .48),
      st = C3(.92, .88, .82);
    W.box(0, -.4, 0, 42, .4, 42, {
      m: 1,
      tile: 2.6,
      no: 'b'
    });
    for (const [x, z, y, w] of [
        [-20.5, 0, Math.PI / 2, 42],
        [20.5, 0, -Math.PI / 2, 42],
        [0, 20.5, Math.PI, 42]
      ]) W.at(x, 0, z, y, () => {
      W.wall(-w / 2, w / 2, 0, 9, {
        th: 1.4,
        m: 0
      }, x ? [] : [{
        x: 0,
        w: 4,
        h: 5,
        arch: 1
      }]);
      W.crenel(-w / 2, w / 2, .3, 9, .6);
    });
    W.at(0, 0, -20.6, 0, () => {
      W.wall(-21, 21, 0, 15, {
        th: 1,
        m: 0
      }, [{
        x: 0,
        w: 3.4,
        h: 5,
        arch: 2
      }]);
      for (const x of [-15, -10, -5.5, 5.5, 10, 15]) W.window(x, 5.6, .55, 0, 1.7, 5.4, {
        em: .5,
        c: C3(1, .66, .34)
      });
      W.crenel(-21, 21, 0, 15, .8);
    });
    for (const [x, z] of [
        [-20, -20],
        [20, -20],
        [-20, 20],
        [20, 20]
      ]) W.tower(x, z, 3.6, 15, {
      y: -1,
      cone: 6,
      lit: 1
    });
    W.tower(9, -96, 7, 58, {
      y: -1,
      cone: 15,
      lit: 1
    });
    W.portS = portcullis(G, W, 0, 20.5, 4, 5);
    W.torch(-2.6, 2.8, -20, 0);
    W.torch(2.6, 2.8, -20, 0);
    W.brazier(-9, 6);
    W.brazier(9, -6);
    W.at(7, 0, 8, 0, () => {
      loft(W.geo(0, 0), [{
        c: [0, 0, 0],
        rx: 1.5,
        rz: 1.5
      }, {
        c: [0, .9, 0],
        rx: 1.45,
        rz: 1.45
      }, {
        c: [0, .91, 0],
        rx: 1.1,
        rz: 1.1
      }, {
        c: [0, .4, 0],
        rx: 1.1,
        rz: 1.1,
        ao: .1
      }], 16, {
        m: 0
      }, W.X);
      W.cyl(0, 0, 0, 1.5, 1);
    });
    W.house(-14.5, 12, 1.57, {
      y: 0,
      w: 8,
      d: 6,
      lit: 1
    });
    W.house(14.6, 14, -1.57, {
      y: 0,
      w: 6,
      d: 5.5,
      lit: 0
    });
    for (const [x, z] of [
        [-9, 13],
        [-8, 14.2],
        [12, 2],
        [13, 3]
      ]) W.barrel(x, z);
    W.crate(13.5, -9, 0, 1, .2);
    W.crate(14.6, -8.2, 0, .8, .7);
    W.at(12.7, 0, -15, .3, () => {
      W.box(0, .5, 0, 1.7, .1, 3, {
        m: 2
      });
      for (const s of [-1, 1]) tube(W.geo(0, 0), [s * .95, .5, .6], [s * 1.07, .5, .6], .5, .5, 12, {
        m: 2,
        capT: 1,
        capB: 1
      }, W.X);
    });
    // great hall
    W.room(0, -41, 18, 40, () => {
      W.roomBox(0, -41, 18, 40, 11, {
        s: null,
        n: [{
          x: 0,
          w: 2.6,
          h: 3.6,
          arch: 2
        }],
        w: [{
          x: 9,
          w: 2.4,
          h: 3.2,
          arch: 2
        }],
        e: [{
          x: 1,
          w: 2.6,
          h: 3.6,
          arch: 2
        }]
      }, {
        m: 0,
        mf: 1,
        c: st,
        mc: 2
      });
      W.beams(0, -41, 18, 40, 11, 8, {
        br: 1
      });
      for (const s of [-1, 1]) {
        for (let i = 0; i < 5; i++) {
          const z = -26 - i * 7.6;
          if (!(s < 0 && i === 1) && !(s > 0 && i === 2)) W.banner(s * 8.66, 6.6, z, -s * Math.PI / 2, 1.5, 3.4, [
            C3(.45, .08, .08), C3(.1, .13, .32)
          ][i % 2]);
          if (i % 2 === 0) W.torch(s * 8.65, 3, z + 3.6, -s * Math.PI / 2, {
            i: 8,
            r: 12
          });
        }
        W.table(s * 3.9, -40, Math.PI / 2, 21, 1.3);
        W.bench(s * 2.75, -40, Math.PI / 2, 20);
        W.bench(s * 5.05, -40, Math.PI / 2, 20);
        for (let i = 0; i < 5; i++) W.candles(s * 3.9, .82, -31.5 - i * 4.3, 5, {
          light: i % 2 ? 0 : 1,
          i: 2.6,
          r: 6.5
        });
        for (let i = 0; i < 16; i++) {
          const z = -30.6 - i * 1.25;
          loft(W.geo(s * 4, z), [{
            c: [s * 3.9 + (i % 2 ? .4 : -.4), .82, z],
            rx: .06,
            rz: .06
          }, {
            c: [s * 3.9 + (i % 2 ? .4 : -.4), .85, z],
            rx: .17,
            rz: .17
          }], 10, {
            m: 6,
            capT: 1
          }, W.X);
        }
      }
      W.box(0, 0, -57.2, 13, .35, 5, {
        m: 1
      });
      W.table(0, -57.4, 0, 8, 1.3, .35);
      W.candles(-2, 1.17, -57.4, 7, {
        i: 3
      });
      W.candles(2.4, 1.17, -57.4, 6, {
        light: 0
      });
      W.box(0, .35, -59, 1.1, 1, .9, {
        m: 2,
        c: wd
      });
      W.box(0, .35, -59.4, 1.2, 2.6, .15, {
        m: 2,
        c: wd
      });
      W.window(-5.4, 4, -60.65, 0, 2, 5, {
        em: .8
      });
      W.window(5.4, 4, -60.65, 0, 2, 5, {
        em: .8
      });
    });
    // kitchen
    W.room(-16.6, -32, 15, 14, () => {
      W.roomBox(-16.6, -32, 15, 14, 5, {
        e: null
      }, {
        m: 9,
        mf: 1,
        c: C3(.8, .72, .62)
      });
      W.beams(-16.6, -32, 15, 14, 5, 4);
      W.table(-16, -32, 0, 5, 1.6);
      W.box(-23, 0, -32, 1.6, 2, 4.4, {
        m: 0
      });
      W.box(-23.2, 2, -32, 1.3, 3, 3.6, {
        m: 0,
        solid: false
      });
      W.box(-22.15, .5, -32, .1, 1, 3, {
        m: 17,
        em: .3,
        c: C3(.6, .18, .05),
        solid: false
      });
      const L = W.light(-21, 1.2, -32, [1, .45, .15], 12, 12, {
        fk: 1
      });
      L.F = W.flame(-22, .55, -32.3, .5, undefined, L);
      W.flame(-22, .5, -31.4, .4);
      W.candles(-15, .82, -32.2, 4, {
        i: 2.5
      });
      for (const [x, z] of [
          [-11, -37.8],
          [-12.1, -38],
          [-22.8, -26.3]
        ]) W.barrel(x, z);
      W.crate(-14, -38, 0, .9);
      W.bookcase(-18, -38.4, 0, 3, 2.4);
      for (let i = 0; i < 6; i++) W.box(-18 + i * .8, 3.2, -32, .04, .8, .04, {
        m: 6,
        solid: false
      });
    });
    const kd = door(G, W, -9, -32, Math.PI / 2, 2.4, 3.2);
    kd.P.yaw += 1.75;
    kd.P.upd();
    kd.S.on = false;
    // chapel
    W.room(20.1, -40, 22, 12, () => {
      W.roomBox(20.1, -40, 22, 12, 9, {
        w: null
      }, {
        m: 0,
        mf: 1,
        c: st,
        mc: 0
      });
      for (const x of [13, 18, 23, 28]) W.archRib(x, x, -40, 5.6, 3);
      for (let i = 0; i < 4; i++)
        for (const s of [-1, 1]) {
          W.window(12.6 + i * 5, 2.8, -40 + s * 5.65, s > 0 ? Math.PI : 0, 1.7, 4.2, {
            em: .8,
            c: [C3(.6, .7, 1), C3(1, .6, .6)][i % 2]
          });
          if (i < 2) W.bench(13.5 + i * 2.6, -40 + s * 3, Math.PI / 2, 3.4);
        }
      W.box(28.8, 0, -40, 1.4, 1.1, 3, {
        m: 12
      });
      W.light(24.9, 2.3, -38.6, [1, .62, .32], 3.2, 6);
      W.candles(28.8, 1.1, -41, 7, {
        i: 5,
        r: 10
      });
      W.candles(28.7, 1.1, -39, 6, {
        light: 0
      });
      W.candles(22.6, 0, -44.6, 6, {
        i: 3
      });
      W.candles(22.6, 0, -35.4, 6, {
        i: 3
      });
      W.window(30.75, 3.4, -40, -Math.PI / 2, 3, 5, {
        em: 1.1,
        c: C3(.8, .8, 1)
      });
    });
    W.at(24.4, 0, -40, Math.PI / 2, () => {
      for (let i = 0; i <= 28; i++) W.box(-5.7 + i * .407, 0, 0, .05, 4.4, .05, {
        m: 6,
        solid: false
      });
      for (const y of [.2, 2.2, 4.3]) W.box(0, y, 0, 11.4, .08, .07, {
        m: 6,
        solid: false
      });
      W.solid(0, 0, 0, 12, 4.4, .3, {
        walk: false,
        thin: 1
      });
    });
    const cd = door(G, W, 9, -40, Math.PI / 2, 2.6, 3.6);
    // passage, armoury, solar, stair
    W.room(0, -63, 4, 4.4, () => W.roomBox(0, -63, 4, 3.4, 4.4, {
      n: null,
      s: null
    }, {
      m: 0
    }));
    const ad = door(G, W, 0, -61, 0, 2.6, 3.6);
    W.room(0, -75, 20, 20, () => {
      W.roomBox(0, -75, 20, 20, 8, {
        s: [{
          x: 0,
          w: 2.6,
          h: 3.6,
          arch: 2
        }],
        w: [{
          x: 0,
          w: 2,
          h: 3,
          arch: 2
        }],
        e: [{
          x: 0,
          w: 2.2,
          h: 3.2,
          arch: 2
        }]
      }, {
        m: 0,
        mf: 1,
        c: st
      });
      for (const x of [-5, 5])
        for (const z of [-70, -80]) W.pillar(x, z, 8, .5);
      for (const s of [-1, 1]) {
        W.torch(s * 9.65, 3, -69, -s * Math.PI / 2);
        W.torch(s * 9.65, 3, -81, -s * Math.PI / 2);
      }
      W.brazier(0, -82.6, {
        i: 9
      });
      for (let i = 0; i < 7; i++) {
        W.box(-7.5 + i * 2.5, 0, -84.4, .08, 2.6, .08, {
          m: 2,
          solid: false
        });
        W.box(-7.5 + i * 2.5, 2.6, -84.4, .06, .4, .02, {
          m: 6,
          solid: false
        });
      }
      W.banner(-4, 6.4, -84.65, 0, 1.8, 3.4, C3(.45, .08, .08));
      W.banner(4, 6.4, -84.65, 0, 1.8, 3.4, C3(.45, .08, .08));
    });
    const sd = door(G, W, -10, -75, Math.PI / 2, 2, 3),
      ud = door(G, W, 10, -75, Math.PI / 2, 2.2, 3.2);
    W.room(-17.1, -75, 14, 12, () => {
      W.roomBox(-17.1, -75, 14, 12, 4.6, {
        e: null
      }, {
        m: 9,
        mf: 2,
        c: C3(.62, .5, .42)
      });
      W.beams(-17.1, -75, 14, 12, 4.6, 4);
      W.bookcase(-21, -80.5, 0, 3.4, 3);
      W.bookcase(-16, -80.5, 0, 3.4, 3);
      W.table(-20.6, -74, Math.PI / 2, 2.6, 1.2);
      W.candles(-20.6, .82, -73.4, 7, {
        i: 4,
        r: 9
      });
      W.box(-13.4, 0, -79.6, 2.4, .6, 2, {
        m: 7,
        c: C3(.35, .08, .1)
      });
      W.at(-23.75, 1.5, -77.5, Math.PI / 2, () => {
        W.box(0, 0, 0, 1.8, 2.4, .08, {
          m: 2,
          solid: false,
          c: C3(1, .8, .4)
        });
        W.box(0, .12, .05, 1.55, 2.15, .04, {
          m: 7,
          solid: false,
          c: C3(.2, .16, .16)
        });
        const g = W.geo(0, 0);
        ball(g, [0, 1.45, .08], .22, .3, .03, 12, {
          m: 17,
          col: C3(.7, .64, .58)
        }, W.X);
        ball(g, [0, .7, .07], .5, .55, .03, 12, {
          m: 7,
          col: C3(.3, .1, .16)
        }, W.X);
      });
      W.lantern(-23.2, 2.8, -72, {});
      W.window(-17, 1.4, -69.35, Math.PI, 1.4, 2.4, {
        em: .6
      });
    });
    W.room(17.1, -75, 14, 5, () => {
      W.roomBox(17.1, -75, 14, 5, 4.4, {
        w: null,
        e: null
      }, {
        m: 0,
        floor: false
      });
      W.box(12, -.3, -75, 4, .3, 5.6, {
        m: 1
      });
      W.at(18.5, 0, -75, -Math.PI / 2, () => W.stairs(0, 0, 5, -4.5, 0, 9));
      W.torch(13, 2.6, -77.3, 0, {
        i: 5
      });
      W.box(24.5, -5, -75, 1, 10, 6, {
        m: 17,
        c: C3(0, 0, 0)
      });
    });
    G.note(-1, 1.35, -57, 'steward');
    G.note(-14.2, .95, -31.8, 'cook');
    G.note(22.6, 1.2, -42.6, 'aldous');
    W.box(22.6, 0, -42.6, .5, 1.1, .5, {
      m: 2
    });
    G.note(-20.4, .95, -74.6, 'lady');
    const seat = [];
    for (const s of [-1, 1])
      for (const q of [-1, 1])
        for (let i = 0; i < 6; i++)
          if ((i + q + s) % 3) {
            const x = s * 3.9 + q * 1.15,
              z = -31.6 - i * 3.3,
              a = G.foe('noble', x, z, {
                yaw: q > 0 ? Math.PI / 2 : -Math.PI / 2,
                v: seat.length % 4,
                st: 'npc',
                safe: true,
                sit: 1,
                deaf: 1
              });
            a.y = .02;
            seat.push(a);
          }
    const monk = G.foe('monk', 26.2, -39.78, {
        st: 'npc',
        safe: true,
        yaw: Math.PI / 2
      }),
      lord = G.foe('noble', -21.7, -74, {
        st: 'npc',
        safe: true,
        sit: 1,
        v: 1,
        yaw: -Math.PI / 2
      });
    W.box(-21.8, 0, -74, .7, .45, .7, {
      m: 2,
      solid: false
    });
    W.box(-22.2, 0, -74, .1, 1.7, .8, {
      m: 2,
      solid: false
    });
    const suits = [
      [-8, -72],
      [-8, -78],
      [8, -72],
      [8, -78],
      [-3.4, -84],
      [3.4, -84]
    ].map(([x, z], i) => G.foe('knight', x, z, {
      st: 'npc',
      safe: true,
      v: i === 4 ? 1 : 0,
      yaw: x < -4 ? -Math.PI / 2 : x > 4 ? Math.PI / 2 : Math.PI,
      ai: a => {
        a.sp = 0;
        a.t = 3;
      }
    }));
    const OUT = {
        ...NIGHT,
        fog: [.020, 0, .15, 1],
        moonD: v3.norm([-.4, .62, .55]),
        indoor: 0,
        exp: 1.12
      },
      IN = {
        ...NIGHT,
        indoor: 1,
        ambA: [.034, .030, .034],
        ambB: [.022, .016, .013],
        fogC: [.030, .021, .015],
        fog: [.017, 0, .04, .8],
        shaft: 0,
        far: 70,
        exp: 1.5,
        keyR: 13
      };
    return {
      env: OUT,
      amb: 'castle',
      mood: 'dread',
      nav: [-27, -90, 32, 22],
      start: {
        x: 0,
        z: 17,
        yaw: 0
      },
      stepS: 'stone',
      envAt: (x, z) => z < -20.4 ? IN : OUT,
      * script(G) {
        G.weather = motes([.7, .55, .35], 20);
        G.obj('Find a way in', 'Find the girl in the tower');
        G.go(0, 6);
        yield 1;
        G.chat([
          ['Rowan', 'Every window’s lit. And not one voice.']
        ]);
        let w = G.wave([
          ['husk', -6, -2, {
            v: 0
          }],
          ['husk', 6, -8, {
            v: 2
          }],
          ['husk', 0, -14, {
            v: 3
          }]
        ], false);
        yield* goTo(G, 0, 5, 5, {
          when: p => p.z < 6
        });
        w.forEach(a => G.alert(a));
        yield* lull(G, 5, w);
        w = w.concat(G.wave([
          ['hound', -15, -12],
          ['hound', 15, -4],
          ['wraith', 0, -16]
        ]));
        G.go(0, -24);
        yield() => G.clear(w) || G.p.z < -22;
        G.rest(w);
        G.cp();
        G.obj('Enter the great hall');
        yield* goTo(G, 0, -24, 3, {
          when: p => p.z < -23
        });
        G.cp();
        G.chat([
          ['Rowan', 'They’re at supper.'],
          ['', 'Two dozen people sit at the tables. Nobody has touched the food in a very long time.']
        ]);
        G.obj('Walk quietly to the high table');
        yield* goTo(G, 0, -53, 5, {
          when: p => p.z < -50 || p.x < -8
        });
        G.chat([
          ['Rowan', 'The way on is locked. Somebody here must have had keys.'],
          ['Rowan', 'I can hear a fire, back in the kitchens.']
        ]);
        G.obj('Look for keys in the kitchen');
        const cook = G.wave([
          ['husk', -19, -35, {
            v: 4
          }],
          ['husk', -14, -28.4, {
            v: 1
          }],
          ['husk', -20, -28, {
            v: 2
          }]
        ], false);
        yield* goTo(G, -11.5, -32, 2.5, {
          when: p => p.x < -9.6
        });
        cook.forEach(a => G.alert(a));
        G.cp();
        const kp = W.keyA,
          u1 = G.use(-17, 1, -32, 'Take the chapel key', () => {
            AU.play('take');
          }, {
            glow: 1,
            r: 2.6
          });
        G.say('Rowan', 'She labelled everything for them. Spoon. Bread. Marguerite.');
        yield* useAt(G, u1);
        u1.on = false;
        seat.forEach((a, i) => {
          if (i % 3 === 0) a.nod = -.2;
          a.ai = () => {
            a.look = clamp(angDiff(Math.atan2(a.x - G.p.x, a.z - G.p.z), a.yaw), -1.3, 1.3);
          };
        });
        G.obj('Open the chapel');
        yield* goTo(G, -5, -32, 4, {
          when: p => p.x > -8.6
        });
        G.rest(cook);
        G.say('', 'Every head at the table has turned toward you.');
        const u2 = G.use(8.6, 1.4, -40, 'Unlock the chapel', () => cd.open(-1));
        yield* useAt(G, u2);
        yield* goTo(G, 21, -40, 3.4, {
          when: p => p.x > 17
        });
        G.cp();
        AU.mood = 'calm';
        monk.ai = a => {
          a.look = clamp(angDiff(Math.atan2(a.x - G.p.x, a.z - G.p.z), a.yaw), -.9, .9);
        };
        G.goal = null;
        G.obj('Speak with the chaplain');
        yield* G.talk([
          ['Aldous', 'Stay there, please. Behind the grille. Say something only a person would say.'],
          ['Rowan', 'My boots are wet and I hate this place.'],
          ['Aldous', 'Oh, thank God.'],
          ['Aldous',
            'I am Brother Aldous. I sang hymns all through the tolling, as loud as I could. It’s how I kept my wits.'
          ],
          ['Rowan', 'I’m looking for the bell-ringer. My sister.'],
          ['Aldous',
            'The girl! She holds the rope, up there. Nine days without rest, so that it cannot ring the last.'
          ],
          ['Aldous', 'What’s her name? I ought to know her name.']
        ], () => G.p.x < 14);
        yield 1.2;
        yield* G.talk([
          ['Rowan', 'It’s…'],
          ['Rowan', 'It’s in the letter. I have a letter.'],
          ['Aldous', 'My child. How long have you carried that bow?'],
          ['Aldous', 'No. Never mind. You must hurry. The tower stair is down through the undercroft.'],
          ['Aldous',
            'The captain has that key, in the armoury. Take mine. And if they stand up, forgive them. They only sleep.'
          ]
        ], () => G.p.x < 14);
        AU.play('take');
        AU.mood = 'dread';
        G.obj('Go back through the hall to the armoury');
        G.go(5, -41, {
          stop: 1
        });
        yield() => G.p.x < 8.4 && G.p.z > -61 && G.p.z < -21;
        groan(G, 'The bell shudders. In the hall, the benches scrape.');
        seat.forEach((a, i) => {
          a.ai = null;
          if (i < 9) G.anim(1.6, k => {
            a.sit = 1 - k;
          }, () => {
            a.st = 'idle';
            a.deaf = 0;
            a.safe = false;
            a.sx = a.x;
            a.sz = a.z;
            a.ghost = 0;
            if (i < 4) G.alert(a);
          });
        });
        for (const a of seat.slice(0, 9)) {
          const side = a.x > 0 ? 1 : -1,
            inn = Math.abs(a.x) < 3.9;
          a.x = inn ? side * 1.7 : side * 6.6;
          a.sx = a.x;
        }
        G.go(0, -44, {
          quiet: 1
        });
        // the sleepers come in three small groups. The armoury door can be opened at any point: running for it is a fair answer
        const u3 = G.use(0, 1.4, -60.6, 'Unlock the armoury', () => ad.open(1), {
            auto: 1.7
          }),
          S9 = seat.slice(0, 9);
        G.run((function*() {
          yield* lull(G, 9, seat.slice(0, 4));
          seat.slice(4, 7).forEach(a => G.alert(a));
          yield* lull(G, 9, seat.slice(4, 7));
          seat.slice(7, 9).forEach(a => G.alert(a));
        })());
        G.go(0, -60.6, {
          k: 'use',
          hy: 1.4,
          y: 2.4
        });
        {
          const L = S9.slice();
          yield() => G.clear(L) || u3.n > 0;
        }
        if (!u3.n) {
          G.cp();
          G.obj('Unlock the armoury at the far end of the hall');
          G.chat([
            ['Rowan', 'Sleep. Just sleep.'],
            ['Rowan', 'I’m sorry, I don’t know any of your names.']
          ]);
          G.go(0, -60.6, {
            k: 'use',
            hy: 1.4,
            y: 2.4
          });
        }
        yield() => u3.n > 0;
        yield* goTo(G, 0, -69, 3, {
          when: p => p.z < -66
        });
        G.rest(S9);
        G.cp();
        G.chat([
          ['Rowan', 'Empty armour. Good.']
        ]);
        yield* goTo(G, 0, -75, 3, {
          when: p => p.z < -71
        });
        AU.play('clang', suits[4]);
        const boss = a => {
          a.ai = null;
          a.st = 'idle';
          a.safe = false;
          a.deaf = 0;
          G.alert(a);
        };
        G.say('Rowan', 'Not empty.');
        G.obj('Defeat the captain');
        G.tip('Armour is thick. Aim for the light in the visor');
        boss(suits[4]);
        suits[4].hp = 8;
        {
          const C = [suits[4]],
            e = G.t + 25;
          C.must = 1;
          yield() => suits[4].hp < 5 || G.t > e;
          boss(suits[0]);
          boss(suits[3]);
          yield() => G.clear(C);
        }
        G.cp();
        const cx = clamp(suits[4].x, -8, 8),
          cz = clamp(suits[4].z, -83, -67),
          u4 = G.use(cx, 1.1, cz, 'Take the captain’s keys', () => AU.play('take'), {
            glow: 1,
            r: 2.8
          });
        G.obj('Take the captain’s keys');
        yield* useAt(G, u4);
        u4.on = false;
        // the lord's chamber is a side visit; the stair is open to the player straight away
        G.obj('Someone is in the lord’s chamber. The stair down is on the other side');
        const u6 = G.use(9.4, 1.4, -75, 'Unlock the undercroft', () => ud.open(1), {
            auto: 1.6
          }),
          u5 = G.use(-9.4, 1.4, -75, 'Open the lord’s chamber', () => sd.open(1), {
            auto: 1.6
          });
        G.go(u5.x, u5.z, {
          k: 'use',
          hy: 1.4,
          y: 2.4
        });
        yield() => u5.n > 0 || u6.n > 0;
        if (!u6.n) {
          yield* goTo(G, -17.4, -75, 2.6, {
            when: p => p.x < -13 || u6.n > 0
          });
          if (!u6.n) {
            lord.look = -.5;
            G.chat([
              ['', 'An old man in a crown sits in front of a painting with no face.'],
              ['Lord Morrow', 'Is it over? Has she stopped being dead?'],
              ['Rowan', 'My lord. How do I get up the tower?'],
              ['Lord Morrow', 'Down. Down, then up. Are you the one he sent for?'],
              ['Lord Morrow', 'He said somebody would come and bring the last of it. A little at a time.'],
              ['Rowan', 'Nobody sent me. I came for…'],
              ['Rowan', 'I came.']
            ]);
            G.go(-17.4, -75, {
              quiet: 1
            });
            const e = G.t + 9;
            yield() => G.t > e || G.p.x > -10;
          }
        }
        G.obj('Take the stair to the undercroft');
        G.go(9.4, -75, {
          k: 'use',
          hy: 1.4,
          y: 2.4
        });
        w = G.wave([
          ['noble', 0, -66],
          ['noble', 5, -83],
          ['wraith', -4, -84]
        ]);
        yield() => u6.n > 0;
        yield* goTo(G, 17.5, -75, 2.4, {
          when: p => p.x > 14
        });
        G.rest(w);
        G.goal = null;
        G.obj('');
        G.fadeTo = 1;
        yield 1.8;
        G.chapter(3);
      }
    };
  },

  // ------------------------------------------------------------------ IV. The Undercroft
  (G, W) => {
    const st = C3(.78, .82, .86),
      dk = C3(.6, .62, .68);
    W.room(0, -2, 8, 12, () => {
      W.roomBox(0, -2, 8, 12, 5, {
        n: [{
          x: 0,
          w: 3,
          h: 3.6,
          arch: 1
        }]
      }, {
        c: st,
        mc: 0
      });
      W.torch(-3.65, 2.4, -3, Math.PI / 2);
      W.barrel(3, 2.6);
      W.barrel(2.2, 3.1);
      W.crate(-3, 3, 0, .8);
    });
    W.room(0, -14, 4, 12, () => {
      W.roomBox(0, -14, 4, 11.4, 8.5, {
        n: null,
        s: null
      }, {
        y: -4,
        floor: false,
        c: st,
        mc: 0
      });
      W.stairs(0, -14, 4.2, -4, 0, 12);
      W.candles(-1.6, -1.9, -14, 5);
    });
    W.at(0, -4, 0, 0, () => {
      W.room(0, -36, 22, 32, () => {
        W.roomBox(0, -36, 22, 32, 6, {
          s: [{
            x: 0,
            w: 3,
            h: 3.8,
            arch: 1
          }],
          e: [{
            x: -8,
            w: 2.6,
            h: 3.4,
            arch: 2
          }]
        }, {
          c: st,
          mc: 0
        });
        for (const x of [-5.5, 5.5])
          for (const z of [-25, -32, -39, -46]) {
            W.pillar(x, z, 6, .5, {
              c: st
            });
            W.archRib(x < 0 ? -11 : 5.5, x < 0 ? -5.5 : 11, z, 4, 1.8);
            if (x < 0) W.archRib(-5.5, 5.5, z, 4, 1.9);
          }
        for (const s of [-1, 1])
          for (const z of [-28.5, -35.5, -42.5]) {
            if (s > 0 && z < -41) continue;
            W.grave(s * 8.6, z, Math.PI / 2, 2, {
              y: 0,
              c: st
            });
            W.candles(s * 8.6, .69, z, 5, {
              light: z === -35.5 ? 0 : 1,
              i: 2.6,
              r: 7,
              c: [.45, .8, 1],
              fc: [.4, .9, 1.6]
            });
          }
        W.grave(0, -49, 0, 2, {
          y: 0,
          c: st
        });
        W.window(0, 1.6, -51.65, 0, 2, 3.4, {
          em: .25,
          c: C3(.5, .8, .9)
        });
      });
    });
    // flooded cistern
    W.at(0, -4, 0, 0, () => {
      W.room(27.1, -44, 32, 26, () => {
        W.roomBox(27.1, -44, 32, 26, 8, {
          w: null,
          n: [{
            x: 6.9,
            w: 3,
            h: 3.8,
            arch: 1
          }]
        }, {
          c: dk,
          mc: 0,
          floor: false
        });
        W.box(27.1, -.5, -44, 32.6, .3, 26.6, {
          m: 1,
          tile: 2.4,
          c: dk
        });
        for (const x of [17, 24, 31, 38])
          for (const z of [-37, -44, -51]) {
            W.pillar(x, z, 8, .55, {
              c: dk,
              y: -.2
            });
            if (z > -50) W.at(x, 0, z - 3.5, Math.PI / 2, () => W.archRib(-3.5, 3.5, 0, 5.4, 2.2));
          }
        for (const [x, z] of [
            [14, -54],
            [28, -33],
            [40, -40],
            [35.6, -54.5]
          ]) {
          W.box(x, -.3, z, 1, .8, 1, {
            m: 12
          });
          W.candles(x, .5, z, 6, {
            i: 4,
            r: 9,
            c: [.4, .85, .8],
            fc: [.4, 1.2, 1]
          });
        }
      });
    });
    W.face(W.geo(27, -44), [11.1, -4.02, -31], [32, 0, 0], [0, 0, -26], {
      m: 16
    });
    W.room(34, -64, 4, 14, () => {
      W.roomBox(34, -64, 4, 13.4, 8.5, {
        n: null,
        s: null
      }, {
        y: -8,
        floor: false,
        c: st,
        mc: 0
      });
      W.stairs(34, -64, 4.2, -8, -4.2, 14);
      W.candles(32.4, -5.4, -64, 5);
    });
    // library
    const wd = C3(.66, .54, .44);
    let shelf;
    W.at(0, -8, 0, 0, () => {
      W.room(34, -88, 30, 34, () => {
        W.roomBox(34, -88, 30, 34, 10, {
          s: [{
            x: 0,
            w: 3,
            h: 3.8,
            arch: 1
          }],
          n: [{
            x: 0,
            w: 3,
            h: 3.4
          }],
          w: [{
            x: 0,
            w: 3,
            h: 3.6,
            arch: 2
          }]
        }, {
          m: 0,
          mf: 1,
          c: C3(.86, .78, .7)
        });
        W.beams(34, -88, 30, 34, 10, 7, {
          br: 1
        });
        for (const s of [-1, 1]) {
          for (let i = 0; i < 4; i++) {
            const z = -77 - i * 6.2;
            W.bookcase(34 + s * 8.6, z, 0, 7, 3.6);
            W.bookcase(34 + s * 8.6, z - .45, Math.PI, 7, 3.6);
          }
          for (let i = 0; i < 6; i++) {
            const z = -74.5 - i * 5.4;
            if (s < 0 && Math.abs(z + 88) < 3) continue;
            W.bookcase(34 + s * 14.5, z, -s * Math.PI / 2, 4.6, 5);
          }
          for (let i = 0; i < 3; i++) W.lantern(34 + s * 4.4, 4.2, -78 - i * 7, {
            i: 6,
            r: 10
          });
          W.bookcase(34 + s * 5.4, -104.5, 0, 7, 6);
          W.bookcase(34 + s * 12, -104.5, 0, 5, 6);
          for (let i = 0; i < 3; i++) W.box(34 + s * 4.4, 4.5, -78 - i * 7, .05, 5.5, .05, {
            m: 6,
            solid: false
          });
        }
        W.table(34, -82, 0, 3.4, 1.4);
        W.candles(33, .82, -82, 6, {
          i: 3
        });
        W.table(34, -90, 0, 3.4, 1.4);
        W.candles(35, .82, -90, 5, {
          i: 3
        });
        W.box(34, 7.2, -99.6, 16, .3, .3, {
          m: 2,
          solid: false
        });
        W.at(48.6, 0, -88, -Math.PI / 2, () => {
          W.box(0, 1.1, 0, 2.6, 1.7, .08, {
            m: 9,
            solid: false
          });
        });
      });
    });
    W.box(34, -8.3, -105.3, 3.6, .3, 1.2, {
      m: 1
    });
    shelf = W.prop(W => {
      W.box(0, 0, 0, 3.2, 3.7, .5, {
        m: 2,
        c: wd
      });
      for (let s = 0; s < 5; s++)
        for (let i = 0; i < 22; i++) W.box(-1.45 + i * .138, .12 + s * .7, .2, .11, .42 + h2(i, s) * .14, .2, {
          m: 7,
          c: C3(.25 + h2(i, s + 9) * .4, .16 + h2(s, i) * .2, .16)
        });
    }, 34, -8, -104.6, 0);
    const shS = W.solid(34, -8, -104.8, 3.2, 3.7, .8, {
      walk: false
    });
    W.light(30, -2.6, -97.4, [1, .6, .28], 9, 11);
    W.light(38, -2.6, -97.4, [1, .6, .28], 9, 11);
    const BX = [
        [28.5, .95, 220],
        [31.8, .62, 293.66],
        [35.6, .72, 261.63],
        [39.4, .5, 329.63]
      ],
      bells = BX.map(([x, k, f]) => {
        const y = -8 + 5.9 - k * .5;
        const P = W.prop(W => {
          W.bellGeo(k);
          W.chain([0, 1.4 + k * .5, 0], [0, k, 0], .035);
        }, x, y, -99.6);
        return {
          x,
          z: -99.6,
          k,
          f,
          P,
          y
        };
      });
    W.room(34, -111.2, 10, 11, () => {
      W.roomBox(34, -111.2, 10, 11, 4.4, {
        s: null
      }, {
        y: -8,
        m: 0,
        c: C3(.9, .8, .7)
      });
      W.at(0, -8, 0, 0, () => {
        W.box(34, 0, -112.4, .8, 1.05, .6, {
          m: 2
        });
        W.candles(31, 0, -114, 9, {
          i: 5,
          r: 9
        });
        W.candles(37, 0, -114, 9, {
          light: 0
        });
        W.candles(30.4, 0, -109, 6, {
          light: 0
        });
        W.bookcase(34, -116.3, 0, 5, 3);
        W.box(34, 1.05, -112.4, .7, .1, .5, {
          m: 10 === 9 ? 0 : 7,
          c: C3(.9, .85, .7),
          solid: false
        });
      });
    });
    const gt = W.prop(W => bars(W, 3, 3.6), 19, -8, -88, Math.PI / 2),
      gS = W.at(19, -8, -88, Math.PI / 2, () => W.solid(0, 0, 0, 3.2, 3.6, .4, {
        walk: false
      }));
    W.room(9, -88, 20, 5, () => {
      W.roomBox(9, -88, 19.4, 5, 12, {
        e: null
      }, {
        y: -8,
        c: st,
        mc: 0,
        floor: false
      });
      W.at(9, -8, -88, Math.PI / 2, () => W.stairs(0, 0, 5.2, 7, 0, 19.6));
      W.torch(16, -5, -90.2, 0, {
        i: 5
      });
      W.torch(8, -1, -90.2, 0, {
        i: 5
      });
    });
    G.note(48.3, -6.1, -88, 'rhyme');
    G.note(35.2, -7.05, -81.8, 'rope');
    const IN = {
        ...NIGHT,
        indoor: 1,
        ambA: [.026, .032, .040],
        ambB: [.014, .017, .021],
        fogC: [.016, .024, .030],
        fog: [.026, -4, .10, 1],
        shaft: 0,
        far: 60,
        exp: 1.6,
        keyR: 13
      },
      LB = {
        ...IN,
        ambA: [.036, .030, .028],
        ambB: [.022, .017, .013],
        fogC: [.030, .022, .014],
        fog: [.016, -8, .08, .8]
      };
    return {
      env: IN,
      prog: along([
        [0, 1],
        [0, -44],
        [13, -44],
        [27, -46],
        [34, -52],
        [34, -118]
      ]),
      amb: 'crypt',
      mood: 'dread',
      nav: [-12, -118, 52, 6],
      start: {
        x: 0,
        z: 1,
        yaw: 0
      },
      stepS: 'stone',
      stepAt: (x, z) => x > 11.4 && z > -57 && z < -31 ? 'splash' : 'stone',
      envAt: (x, z) => z < -72 ? LB : IN,
      * script(G) {
        G.weather = motes([.5, .6, .6], 18);
        G.obj('Go down', 'Find the girl in the tower');
        G.go(0, -7);
        yield 1;
        G.chat([
          ['', 'You check the letter for the name again. Linnet. Linnet. Linnet.']
        ]);
        yield* goTo(G, 0, -21, 4);
        let w = G.wave([
          ['wraith', -8, -30],
          ['wraith', 8, -40],
          ['wraith', 0, -47]
        ], false);
        G.obj('Cross the crypt');
        yield* goTo(G, 0, -30, 4);
        G.cp();
        w.forEach(a => G.alert(a));
        yield() => G.clear(w);
        AU.play('whisper');
        w = rise(G, [
          ['noble', -3, -40],
          ['noble', 3, -36],
          ['husk', 0, -44],
          ['husk', -8, -33]
        ]);
        G.go(13, -44);
        yield() => G.clear(w);
        G.cp();
        G.chat([
          ['', 'Lords of Morrow, four hundred years of them. Somebody has scratched the names off.']
        ]);
        yield* goTo(G, 13, -44, 2.6);
        G.obj('Wade through the cistern');
        const K = keeper(G, 37, -47.5, 1.2),
          kl = W.light(0, 0, 0, [1, .62, .28], 6, 12);
        K.ai = () => Object.assign(kl, lampAt(G, K));
        w = G.wave([
          ['hound', 26, -38],
          ['hound', 28, -49]
        ]);
        yield* goTo(G, 27, -47, 4);
        G.hush();
        AU.play('keeper', K);
        yield* G.talk([
          ['Keeper', 'Almost there. You have been most generous.']
        ]);
        K.vanish();
        K.ai = () => {
          kl.i = 0;
        };
        yield .6;
        w = w.concat(G.wave([
          ['wraith', 38, -36],
          ['wraith', 20, -54],
          ['husk', 36, -50],
          ['husk', 18, -40],
          ['knight', 34, -44, {
            hp: 4
          }]
        ]));
        G.go(34, -58);
        yield() => G.clear(w);
        G.cp();
        yield* goTo(G, 34, -58, 2.6);
        AU.hum(1, .1);
        yield* goTo(G, 34, -73, 3);
        G.cp();
        G.obj('Search the library');
        G.chat([
          ['',
            'Someone is humming, high up in the stones. You know that tune. You are almost sure you know that tune.'
          ]
        ]);
        w = G.wave([
          ['noble', 28, -86],
          ['noble', 40, -86],
          ['husk', 34, -95]
        ], false);
        yield* goTo(G, 34, -79, 3);
        w.forEach(a => G.alert(a));
        yield* lull(G, 5, w);
        w = w.concat(G.wave([
          ['wraith', 24, -100],
          ['wraith', 44, -100],
          ['noble', 34, -101]
        ]));
        yield() => G.clear(w);
        G.cp();
        G.obj('The bells answer the humming. Shoot them in the right order');
        G.chat([
          ['Rowan', 'Four bells, and a draught behind that bookcase.'],
          ['Rowan', 'There’s a rhyme on the east wall.']
        ]);
        const order = [0, 3, 1, 2];
        let at = 0,
          done = false,
          miss = 0;
        const B = bells.map((b, i) => G.shoot(b.x, b.y + b.k * .5, -99.6, b.k * .8, s => {
          AU.bell(b.f, .5, 5, b);
          G.anim(3, k => {
            b.P.pitch = Math.sin(k * 22) * .35 * (1 - k);
            b.P.upd();
          });
          if (done) return;
          if (order[at] === i) {
            G.burst(s.x, s.y, s.z, 30, [1.5, 1, .4]);
            if (++at === 4) done = true;
            else G.tip(['', 'One for the cellar.', 'One for the star.', 'Step down.'][at], 3);
            B.forEach((q, k) => q.glow = done ? 0 : k === order[at] && miss > 1);
          } else if (!order.slice(0, at).includes(i)) {
            AU.play('no');
            if (++miss > 1) B[order[at]].glow = 1;
            G.tip(miss > 1 ? 'Listen: the bell that glows comes next.' : at ?
              'Not that one next. What you have rung still counts.' :
              'Begin with the deepest, the biggest bell.', 5);
          }
        }, {
          snd: 'none',
          sx: 34,
          sz: -92
        }));
        Object.defineProperty(G.go(34, -92, {
          k: 'shoot'
        }), 'tgt', {
          get: () => B[order[at]] || B[0]
        });
        let ht = 0;
        G.run((function*() {
          while (!done) {
            AU.hum(1, .09);
            yield 11;
            if (++ht === 2 && !done) G.tip(
              'The biggest bell is the lowest. Lowest, highest, then down the scale.', 9);
            if (ht === 4 && !done) {
              miss = 9;
              B[order[at]].glow = 1;
              G.tip('The bell that glows comes next.', 6);
            }
          }
        })());
        yield() => done;
        B.forEach(b => b.on = false);
        yield 1.4;
        G.shake = .8;
        AU.play('door', {
          x: 34,
          z: -104
        });
        G.anim(2.4, k => {
          shelf.x = 34 + 3.3 * smooth(0, 1, k);
          shelf.z = -104.6 + .55;
          shelf.upd();
        }, () => {
          shS.on = false;
          G.nav(30, -108, 38, -102);
        });
        yield 2.6;
        G.hush();
        G.obj('Go into the hidden room');
        const bk = G.use(34, -6.8, -112.2, 'Open the Book of Names', () => G.read('names'), {
          r: 3
        });
        yield* useAt(G, bk, {
          auto: 0
        });
        G.obj('');
        G.goal = null;
        yield 1;
        yield* G.talk([
          ['', 'Rowan Ash.'],
          ['', 'That is your name. You read it three times before you are sure.'],
          ['Rowan', 'She wrote about me. She knows me. And I don’t…']
        ]);
        const K2 = keeper(G, 34, -100, Math.PI, {
            k: 1.45,
            yaw: Math.PI
          }),
          k2 = W.light(0, 0, 0, [1, .62, .28], 7, 13);
        K2.ai = () => Object.assign(k2, lampAt(G, K2));
        G.go(34, -109, {
          quiet: 1
        });
        AU.play('keeper', K2);
        G.shake = .6;
        yield 1;
        yield* G.talk([
          ['Keeper', 'And you don’t remember her. No.'],
          ['Keeper', 'Did you think the quiver filled itself?'],
          ['Keeper', 'One bolt, one memory. Small ones first. You never even looked down.'],
          ['Rowan', 'The shrine said I would be asked for nothing I would miss.'],
          ['Keeper', 'And did you miss them?']
        ]);
        yield 1;
        yield* G.talk([
          ['Keeper',
            'The girl will not give me the ninth toll. So I had you carry it up to me, a bolt at a time.'],
          ['Keeper', 'You are very nearly enough. Do come up.']
        ]);
        K2.vanish(2);
        K2.ai = () => {
          k2.i = 0;
        };
        yield 2;
        G.onShot = () => G.lose();
        $('#ammo small').textContent = 'memories';
        AU.mood = 'dread';
        AU.play('gate', {
          x: 19,
          z: -88
        });
        G.anim(2.5, k => {
          gt.y = -8 + 3.4 * k;
          gt.upd();
        }, () => {
          gS.on = false;
          G.nav(16, -91, 22, -85);
        });
        yield* G.talk([
          ['Rowan', 'Every bolt. Every single one.'],
          ['Rowan', 'Then I choose where the rest go.']
        ]);
        w = [
          ['noble', 27, -92, .5],
          ['noble', 41, -92, 2],
          ['husk', 30, -79.5, 1],
          ['husk', 38, -88, 3],
          ['knight', 24.6, -84, -1.5],
          ['wraith', 34, -76]
        ].map(([k, x, z, yaw]) => G.foe(k, x, z, {
          yaw: yaw || 0,
          wake: 4.6
        }));
        G.obj('Leave by the west stair', 'Climb to the bell');
        G.tip('They have not seen you. You could walk softly past them.', 9);
        G.L.prog = null;
        yield* goTo(G, 17, -88, 2.4, {
          when: p => p.x < 19 && p.z < -80
        });
        G.cp();
        AU.hum(1, .14);
        yield* goTo(G, 5, -88, 2.4, {
          when: p => p.x < 7 && p.z < -80
        });
        G.goal = null;
        G.obj('');
        yield* G.talk([
          ['Rowan', 'I don’t know who you are. I’m still coming.']
        ]);
        G.fadeTo = 1;
        yield 1.8;
        G.chapter(4);
      }
    };
  },

  // ------------------------------------------------------------------ V. The Ninth Bell
  (G, W) => {
    const R0 = 54,
      R1 = 23,
      N = 1.75,
      H = 30,
      WD = 4,
      PR = 15.5,
      sp = u => {
        const r = lerp(R0, R1, u / N),
          a = u * TAU;
        return [Math.sin(a) * r, Math.cos(a) * r];
      },
      hy = u => H * clamp(u / N),
      A1 = N * TAU,
      end = [Math.sin(A1), Math.cos(A1)],
      pts = [];
    for (let i = 0; i <= 84; i++) {
      const u = i / 84 * N;
      pts.push([...sp(u), WD + .8 * Math.sin(i * .7)]);
    }
    const prog = (x, z) => {
      const r = hyp(x, z),
        f = (Math.atan2(x, z) / TAU + 1) % 1;
      if (r < 14) return 1e4;
      const e = u => Math.abs(lerp(R0, R1, u / N) - r);
      return (e(f) < e(f + 1) || f + 1 > N + .1 ? f : f + 1) * 200;
    };
    prog.at = s => s > N * 200 ? [end[0] * 9.6, end[1] * 9.6] : sp(s / 200);
    const F = chainSDF([pts, [
        [end[0] * R1, end[1] * R1, WD],
        [end[0] * 12, end[1] * 12, WD]
      ],
      [
        [0, 0, PR - 1.6]
      ]
    ]);
    const hf = (x, z) => {
      const r = hyp(x, z);
      let a = Math.atan2(x, z) / TAU;
      if (a < 0) a++;
      const nz = fbm2(x * .13, z * .13) - .5,
        near = Math.abs(angDiff(a * TAU, A1)) * r;
      let L = [
        [PR, H]
      ];
      for (let k = 1; k >= 0; k--) {
        const u = a + k;
        if (u <= N + .02) L.push([lerp(R0, R1, u / N), hy(u)]);
      }
      if (r <= PR) return H;
      let prev = L[0],
        pr = PR;
      for (let i = 1; i < L.length; i++) {
        const [rr, h] = L[i];
        if (r < rr - WD - .6) {
          const t = clamp((r - pr) / (rr - WD - .6 - pr));
          if (i === 1 && near < WD + 1) return H;
          return lerp(prev[1], h, smooth(.12, .85, t + nz * .3 * Math.sin(t * Math.PI))) + nz * 2.6 * Math.sin(t *
            Math.PI);
        }
        if (r <= rr + WD + .6) return h + nz * .25;
        prev = L[i];
        pr = rr + WD + .6;
      }
      const t = clamp((r - pr) / 16);
      return lerp(prev[1], -24, smooth(.02, .8, t)) + nz * 5 * Math.sin(Math.min(1, t * 1.5) * Math.PI);
    };
    W.terrain(-76, -76, 76, 76, 1.25, hf, (x, z, h, n) => {
      const g = .6 + .4 * vnoise(x * .3, z * .3),
        k = n > .8 ? 1 : .8;
      return [g * k, g * k * 1.02, g * k * 1.08, 1];
    });
    const Y = (x, z) => W.ter(x, z),
      P = (u, s = 0) => {
        const p = sp(u),
          r = hyp(...p);
        return [p[0] * (r + s) / r, p[1] * (r + s) / r];
      };
    for (let i = 0; i < 1100; i++) {
      const u = W.rnd(0, N),
        [x, z] = P(u, W.rnd(-5.5, 5.5));
      if (hyp(x, z) > PR + 1) W.grass(x, z, W.rnd(.2, .6), C3(.6, .62, .55));
    }
    for (let i = 0; i < 44; i++) {
      const u = W.rnd(.02, N - .06),
        s = W.r() < .5 ? -1 : 1,
        [x, z] = P(u, s * W.rnd(5, 6.5));
      if (hyp(x, z) > PR + 3) i % 3 ? W.rock(x, z, W.rnd(.5, 1.7)) : W.dead(x, z, W.rnd(4, 7), {
        k: 3
      });
    }
    for (let i = 0; i < 150; i++) {
      const [x, z] = P(W.rnd(0, N - .08), -W.rnd(4.5, 6));
      if (hyp(x, z) > PR + 2.5) W.rock(x, z, W.rnd(.45, 1.5), {
        h: W.rnd(.6, 1.1)
      });
    }
    for (let i = 0; i < 9; i++) {
      const u = .1 + i * .185,
        [x, z] = P(u, 3.6),
        y = Y(x, z);
      W.box(x, y - .3, z, .16, 3, .16, {
        m: 2,
        solid: false
      });
      W.lantern(x, y + 2.75, z, {
        i: 6,
        r: 10
      });
    }
    for (const u of [.02, .62, 1.2, 1.7]) {
      const [x, z] = P(u, -2.8);
      W.brazier(x, z, {
        y: Y(x, z)
      });
    }
    for (const [u, s] of [
        [.33, 0],
        [.95, 0],
        [1.45, 0]
      ]) {
      const [x, z] = P(u);
      W.at(x, Y(x, z), z, u * TAU + Math.PI / 2 + Math.PI / 2 * 0, () => {
        W.wall(-5, 5, 0, 5.4, {
          th: 1,
          m: 0,
          y: -.6
        }, [{
          x: 0,
          w: 4,
          h: 4.9,
          arch: 2
        }]);
        W.box(-3.6, 4.8, 0, 1.4, 1.2, 1, {
          m: 0,
          solid: false
        });
        W.torch(2.8, 2.4, .55, 0);
      });
    }
    W.at(0, -34, -118, 0, () => {
      for (const [x, z, r, h, c] of [
          [-30, 0, 5, 34, 9],
          [28, 6, 5, 30, 9],
          [-8, 4, 4, 26, 8],
          [12, -6, 6, 38, 10]
        ]) W.tower(x, z, r, h, {
        y: 0,
        cone: c,
        lit: 1,
        win: 3,
        wa: .3
      });
      W.box(0, 0, 0, 60, 20, 6, {
        m: 0,
        solid: false
      });
    });
    // belfry
    loft(W.geo(0, 0), [{
      c: [0, H - .4, 0],
      rx: 13.5,
      rz: 13.5
    }, {
      c: [0, H + .12, 0],
      rx: 13.4,
      rz: 13.4
    }], 28, {
      m: 1,
      tile: 2.6,
      capT: 1
    }, W.X);
    W.cyl(0, H - .6, 0, 13.4, .72, {
      walk: true
    });
    const BY = H + .12,
      PO = 7.2,
      wd = C3(.62, .52, .45);
    for (const a of [-1, 1])
      for (const b of [-1, 1]) {
        W.pillar(a * PO, b * PO, 9, .7, {
          y: BY
        });
        W.candles(a * PO + 1.4 * a, BY, b * PO, 5, {
          i: 2.4
        });
      }
    for (const a of [-1, 1]) {
      W.box(a * PO, BY + 9, 0, .7, .7, 16.4, {
        m: 2,
        c: wd,
        solid: false
      });
      W.box(0, BY + 9, a * PO, 16.4, .7, .7, {
        m: 2,
        c: wd,
        solid: false
      });
    }
    for (const a of [-.8, .8]) W.box(a, BY + 9.7, 0, .5, .6, 15.4, {
      m: 2,
      c: wd,
      solid: false
    });
    for (let i = 0; i < 20; i++) {
      const a = i / 20 * TAU;
      if (Math.abs(angDiff(a, A1)) < .35) continue;
      const c = Math.sin(a) * 13.1,
        s = Math.cos(a) * 13.1;
      W.box(c, BY, s, 3.1, i % 3 === 0 ? 2.4 : 1.1, .6, {
        m: 0,
        yaw: a,
        walk: false
      });
    }
    const bell = W.prop(W => {
        W.bellGeo(3.1);
        W.box(0, 2.95, 0, .5, .9, .5, {
          m: 6,
          c: C3(1, .78, .42)
        });
      }, 0, BY + 5.4, 0),
      chains = [],
      locks = [];
    for (const [a, b] of [
        [-1, -1],
        [1, 1],
        [1, -1],
        [-1, 1]
      ]) {
      chains.push(W.prop(W => W.chain([a * .5, BY + 8.4, b * .5], [a * (PO - .7), BY + 4.4, b * (PO - .7)], .09), 0,
        0, 0));
      locks.push(W.prop(W => {
        W.box(0, -.35, 0, .7, .7, .7, {
          m: 6,
          c: C3(1, .75, .4)
        });
        W.box(0, -.12, 0, .74, .22, .74, {
          m: 17,
          c: C3(1, .6, .2),
          em: 1.4
        });
      }, a * (PO - .8), BY + 4.4, b * (PO - .8), Math.PI / 4));
    }
    const gd = [-end[0] * 10.4, -end[1] * 10.4],
      girl = G.foe('girl', gd[0], gd[1], {
        st: 'npc',
        safe: true,
        k: .88,
        yaw: Math.atan2(end[0] * -1, end[1] * -1)
      });
    girl.y = BY;
    girl.reach = .9;
    girl.upd(0);
    const hd = girl.bone(4, -.262, .735, -.018),
      rope = W.prop(W => {
        const o = {
          m: 7,
          tile: .12,
          col: C3(.8, .7, .5)
        };
        tube(W.tg, [0, 0, 0], [-hd[0] * .97, BY + 7.9 - hd[1], -hd[2] * .97], .019, .019, 8, o);
        tube(W.tg, [0, 0, 0], [end[0] * .05, -.55, end[1] * .05], .019, .017, 8, o);
        ball(W.tg, [end[0] * .05, -.56, end[1] * .05], .034, .04, .034, 8, o);
      }, ...hd);
    G.note(...(() => {
      const [x, z] = P(1.64, 3), y = Y(x, z);
      W.box(x, y - .3, z, 1, 1.4, .6, {
        m: 12
      });
      return [x, y + 1.2, z];
    })(), 'rope');
    const E = {
        ...NIGHT,
        ambA: [.034, .044, .066],
        ambB: [.014, .016, .020],
        moonD: v3.norm([.5, .55, .4]),
        moonC: [.40, .52, .74],
        skyA: [.010, .014, .024],
        skyB: [.026, .034, .050],
        fogC: [.020, .028, .042],
        fog: [.018, 0, .05, 1.4],
        storm: 1,
        wet: .8,
        wind: .35,
        far: 130,
        exp: 1.6,
        shaft: .5
      },
      DAWN = {
        ...E,
        moonD: v3.norm([.75, .16, -.6]),
        moonC: [2.2, 1.25, .62],
        ambA: [.16, .15, .19],
        ambB: [.07, .055, .05],
        skyA: [.10, .15, .30],
        skyB: [.80, .42, .24],
        fogC: [.22, .14, .11],
        fog: [.006, 0, .05, 1],
        storm: 0,
        wet: .5,
        wind: .08,
        far: 200,
        exp: 1.15,
        shaft: 1.2
      };
    let dawn = 0,
      lt = 6;
    return {
      env: E,
      prog,
      amb: 'storm',
      mood: 'dread',
      sdf: F,
      nav: [-62, -62, 62, 62],
      inside: (x, z) => F(x, z) < .15,
      start: {
        x: sp(.015)[0],
        z: sp(.015)[1],
        yaw: -Math.PI / 2
      },
      stepAt: (x, z) => hyp(x, z) < 13.4 ? 'stone' : 'step',
      envAt: () => dawn === 1 ? DAWN : dawn === 2 ? {
        ...E,
        storm: .2,
        fog: [.012, 0, .05, 1],
        moonC: [.8, 1, 1.35],
        exp: 1.8
      } : E,
      tick(dt) {
        if (dawn || G.mode !== 'play') return;
        if ((lt -= dt) < 0) {
          lt = 7 + Math.random() * 12;
          G.lightning = 1;
          setTimeout(() => AU.play('thunder', null, .8), 500 + Math.random() * 900);
        }
      },
      * script(G) {
        G.weather = rain(isTouch ? 150 : 260);
        G.onShot = () => G.lose();
        $('#ammo small').textContent = 'memories';
        G.obj('', 'Climb.');
        const top = () => G.p.y > BY - 1 && hyp(G.p.x, G.p.z) < 13.5,
          at = (u, r = 4.5) => goTo(G, ...P(u), r, {
            when: top
          }),
          F2 = l => G.wave(l.map(([k, u, s, o]) => [k, ...P(u, s || 0), o]), false),
          fight = function*(w) {
            w.forEach(a => G.alert(a));
            G.go(...inn0);
            yield() => G.clear(w) || top();
            if (top()) G.rest(w);
            G.cp();
          };
        const inn0 = [end[0] * 9.6, end[1] * 9.6];
        G.go(...P(.12));
        yield 1;
        G.chat([
          ['', 'There is a letter in your coat. It says: Please come.'],
          ['', 'That is enough to go on.']
        ]);
        let w = F2([
          ['husk', .2, -1],
          ['husk', .23, 1.5],
          ['noble', .27, 0]
        ]);
        yield* at(.13);
        yield* fight(w);
        w = F2([
          ['hound', .42, -1],
          ['hound', .45, 1],
          ['wraith', .47, 5]
        ]);
        yield* at(.35);
        yield* fight(w);
        G.say('Keeper', 'You are spending them so freely now.');
        w = F2([
          ['knight', .63, 0],
          ['husk', .66, 1.6],
          ['husk', .68, -1.6]
        ]);
        yield* at(.53);
        yield* fight(w);
        AU.hum(1, .1);
        G.chat([
          ['', 'The humming is louder here. Low, then high, then two steps down.']
        ]);
        w = F2([
          ['wraith', .86, 5],
          ['wraith', .9, -5],
          ['noble', .87, 0],
          ['noble', .92, 1]
        ]);
        yield* at(.77);
        yield* fight(w);
        yield* at(1.0);
        G.chat([
          ['Keeper', 'What will you say to her, when you do not know her?'],
          ['Rowan', 'I’ll ask her name.']
        ]);
        w = F2([
          ['hound', 1.13, -1],
          ['hound', 1.15, 1],
          ['hound', 1.18, 0],
          ['husk', 1.2, 0]
        ]);
        yield* at(1.06);
        yield* fight(w);
        w = F2([
          ['knight', 1.36, 1],
          ['wraith', 1.38, -5],
          ['noble', 1.4, -1]
        ]);
        yield* at(1.27);
        yield* fight(w);
        G.say('Linnet', 'Is somebody there? Please. I can’t hold it much longer.');
        yield* at(1.5);
        w = F2([
          ['husk', 1.6, 0],
          ['husk', 1.62, 1.5],
          ['noble', 1.64, -1.5],
          ['noble', 1.66, 0]
        ]);
        yield* fight(w);
        yield* at(1.7);
        // the belfry
        const inn = [end[0] * 9.6, end[1] * 9.6];
        yield* goTo(G, ...inn, 3, {
          when: p => p.y > BY - .6 && hyp(p.x, p.z) < 11.5
        });
        G.hush();
        G.cp();
        G.goal = null;
        G.obj('', '');
        girl.ai = a => {
          a.look = clamp(angDiff(Math.atan2(a.x - G.p.x, a.z - G.p.z), a.yaw), -.8, .8);
        };
        G.frozen = G.hold = true;
        {
          const t0 = G.t,
            l = hyp(...inn),
            ux = inn[0] / l,
            uz = inn[1] / l;
          G.cam = () => {
            const h = girl.bone(2, 0, 1.66, 0),
              d = lerp(1.55, 1.15, smooth(0, 9, G.t - t0)),
              e = [h[0] + ux * d - uz * .28, h[1] + .04, h[2] + uz * d + ux * .28];
            return {
              eye: e,
              dir: v3.sub([h[0], h[1] - .05, h[2]], e)
            };
          };
        }
        yield* G.talk([
          ['Linnet', 'Rowan! I knew it. I knew you’d come!']
        ]);
        yield .8;
        yield* G.talk([
          ['Rowan', 'You’re the girl from the letter.'],
          ['Linnet', 'Rowan? It’s me.'],
          ['Linnet', 'Oh no. Oh, you used the bow. Behind you!']
        ]);
        G.cam = null;
        G.frozen = G.hold = false;
        const K = keeper(G, 0, 0, Math.atan2(-inn[0], -inn[1]), {
          k: 1.75
        });
        K.y = BY;
        K.dis = 1;
        const kl = W.light(0, 0, 0, [1, .62, .28], 9, 16);
        let dn = 0,
          last = null,
          tgt = [0, 0],
          fed = 0,
          cast = 2,
          active = true,
          live = -1;
        AU.play('keeper', K);
        G.shake = 1;
        G.anim(1.6, k => {
          K.dis = 1 - k;
        });
        K.ai = (a, dt) => {
          Object.assign(kl, lampAt(G, a));
          if (!active) {
            a.sp = 0;
            return;
          }
          if (live >= 0) {
            const q = L[live],
              b = Math.atan2(q.x, q.z) + 1.7 * Math.sin(G.t * .3);
            tgt = [Math.sin(b) * 4.2, Math.cos(b) * 4.2];
          }
          const p = G.p,
            dx = p.x - a.x,
            dz = p.z - a.z,
            d = hyp(dx, dz);
          a.yaw += clamp(angDiff(Math.atan2(-dx, -dz), a.yaw), -dt * 1.6, dt * 1.6);
          const mx = tgt[0] - a.x,
            mz = tgt[1] - a.z,
            m = hyp(mx, mz);
          if (m > .4 && !a.atk && !a.van2) {
            a.x += mx / m * dt * 1.2;
            a.z += mz / m * dt * 1.2;
            a.sp = .6;
          } else a.sp = 0;
          a.y = BY;
          a.stag = damp(a.stag, 0, 2, dt);
          if ((cast -= dt) < 0 && !a.van2) {
            a.atk = Math.min(1, a.atk + dt / 1.9);
            if (a.atk >= .55 && !a.cst) {
              a.cst = 1;
              const n = dn < 1 ? 1 : dn < 3 ? 2 : 3;
              for (let i = 0; i < n; i++) {
                G.orb(a, {
                  sp: 5.6
                });
                const o = G.orbs[G.orbs.length - 1],
                  q = (i - (n - 1) / 2) * .5,
                  c = Math.cos(q),
                  s = Math.sin(q);
                o.d = [o.d[0] * c + o.d[2] * s, o.d[1], -o.d[0] * s + o.d[2] * c];
              }
              AU.play('cast', a);
            }
            if (a.atk >= 1) {
              a.atk = 0;
              a.cst = 0;
              cast = 3.4 + Math.random() * 1.5;
            }
          }
        };
        K.safe = false;
        K.noAim = true;
        K.onHit = () => {
          G.burst(...K.bone(1, 0, 1.3, 0), 20, [1.6, 1, .4]);
          AU.bell(147, .25, 3, K);
          K.flash = [.45, .27, .09];
          if (++fed === 1) {
            G.say('Keeper', 'Thank you. Another.');
            G.say('Linnet', 'Not him! He eats them! Shoot the chains!');
          } else if (fed % 5 === 0) G.say('Linnet', 'The chains! The glowing lock!');
          return false;
        };
        G.boss = 1;
        G.bossBar('The Tollkeeper', 1);
        yield* G.talk([
          ['Keeper', 'Good evening. You have come to settle up.'],
          ['Linnet', 'The bell! It’s all in the bell! Break the locks that hold it!']
        ]);
        G.obj('Shoot the four glowing locks, in any order', 'Free the bell-ringer');
        const L = locks.map((l, i) => G.shoot(l.x, l.y, l.z, .95, q => {
            q.hp--;
            last = q;
            l.roll = .3 * (Math.random() - .5);
            l.upd();
            G.shake = .4;
            if (q.hp <= 0) {
              q.on = false;
            }
          }, {
            hp: 3,
            glow: 1,
            sx: l.x * .25 + inn[0] * .5,
            sz: l.z * .25 + inn[1] * .5
          })),
          WV = [
            [
              ['husk', 1],
              ['husk', 2.4]
            ],
            [
              ['hound', 1],
              ['hound', 3],
              ['wraith', 4.6]
            ],
            [
              ['noble', 1],
              ['noble', 2.5],
              ['husk', 4]
            ],
            [
              ['knight', 1.2],
              ['wraith', 3.2],
              ['hound', 5]
            ]
          ],
          TK = [
            ['Keeper', 'Careful. That is very old.'],
            ['Keeper', 'You will not even remember why you did this.'],
            ['Linnet', 'One more! Rowan, one more!']
          ];
        let all = [];
        for (let n = 0; n < 4; n++) {
          const left = L.filter(q => q.on),
            near = () => left.reduce((a, b) => hyp(a.x - G.p.x, a.z - G.p.z) < hyp(b.x - G.p.x, b.z - G.p.z) ? a : b);
          let q = last && last.on ? last : near();
          live = L.indexOf(q);
          tgt = [q.x * .45, q.z * .45];
          G.go(q.sx, q.sz, {
            k: 'shoot',
            tgt: q,
            hy: q.y,
            quiet: 1
          });
          G.run((function*() {
            yield n ? 1.5 : 6;
            all.push(...G.wave(WV[n].map(([k, a]) => [k, Math.sin(a + A1) * 10.6, Math.cos(a + A1) * 10.6])));
          })());
          yield() => {
            if (last && last.on && L[live] !== last) {
              live = L.indexOf(last);
              G.go(last.sx, last.sz, {
                k: 'shoot',
                tgt: last,
                hy: last.y,
                quiet: 1
              });
            }
            return left.some(q => !q.on);
          };
          q = left.find(q => !q.on);
          const i = L.indexOf(q);
          dn++;
          AU.play('break', q);
          AU.play('chain', q);
          locks[i].hide = 1;
          chains[i].hide = 1;
          G.burst(q.x, q.y, q.z, 80, [1.7, .8, .3], {
            s: 4
          });
          G.shake = 1.4;
          K.stag = 1.5;
          K.atk = 0;
          cast = 4;
          bell.y -= .22;
          bell.roll = (n % 2 ? -1 : 1) * .05 * (n + 1);
          bell.upd();
          G.bossBar('The Tollkeeper', 1 - (n + 1) / 4);
          if (TK[n]) G.say(...TK[n]);
          if (n < 3) yield .8;
        }
        // the fall
        active = false;
        G.goal = null;
        G.boss = null;
        G.hush();
        G.bossBar(null);
        G.obj('', '');
        G.frozen = G.hold = true;
        G.p.hp = TUNE.hp;
        tgt = [0, 0];
        const kx = K.x,
          kz = K.z,
          fy = bell.y;
        G.anim(1.1, k => {
          K.x = lerp(kx, 0, k);
          K.z = lerp(kz, 0, k);
        });
        yield 1;
        G.say('Keeper', 'No. No, that is mine. That is all of it, that is…');
        yield 1.6;
        G.anim(.62, k => {
          bell.y = lerp(fy, BY - .3, k * k);
          bell.roll = .16 * k;
          bell.upd();
        }, () => {
          G.shake = 3;
          G.lightning = 1;
          AU.toll();
          AU.play('break');
          AU.play('gate');
          G.burst(0, BY + .5, 0, 220, [1.6, 1, .45], {
            s: 7,
            d: 2.6
          });
          G.burst(0, BY + .3, 0, 60, [.35, .3, .28], {
            add: 0,
            k: 2,
            z: 1.2,
            a: .6,
            s: 4
          });
          K.x = end[0] * 4.6;
          K.z = end[1] * 4.6;
        });
        rope.hide = 1;
        girl.reach = 0;
        yield 1.4;
        K.kneel = 1;
        K.stag = 0;
        K.yaw = Math.atan2(-end[0], -end[1]);
        K.ai = a => {
          Object.assign(kl, lampAt(G, a));
          kl.i *= .5;
          a.kneel = 1;
          a.y = BY;
          a.nod = .25;
          const h = a.bone(2, 0, 1.7, -.2);
          kl.x = h[0];
          kl.y = h[1];
          kl.z = h[2];
        };
        let heart = true;
        G.L.tick = (dt, t, R) => {
          if (!heart) return;
          const h = K.bone(2, 0, 1.68, -.28),
            s = .5 + .5 * Math.pow(Math.max(0, Math.sin(t * 3.4)), 6);
          R.part(h[0], h[1], h[2], .5 + .25 * s, 1.8, 1.1, .5, .9, 0, 0, 0, 1);
          R.part(h[0], h[1], h[2], .16, 2, 2, 1.8, 1, 0, 0, 0, 1);
        };
        const [px, pz] = [G.p.x, G.p.z];
        G.anim(1.6, k => {
          const s = smooth(0, 1, k);
          G.p.x = lerp(px, end[0] * 9.2, s);
          G.p.z = lerp(pz, end[1] * 9.2, s);
          G.p.yaw += angDiff(Math.atan2(G.p.x - K.x, G.p.z - K.z), G.p.yaw) * .1;
          G.p.pit = lerp(G.p.pit, -.05, .1);
        }, () => {
          const y = Math.atan2(G.p.x - K.x, G.p.z - K.z),
            y0 = G.p.yaw,
            dy = angDiff(y, y0);
          G.anim(.5, k => {
            G.p.yaw = y0 + dy * smooth(0, 1, k);
          });
        });
        G.p.y = BY;
        yield 2;
        AU.ambience('');
        AU.mood = 'calm';
        $('#ammo b').textContent = '1';
        $('#ammo small').textContent = 'memory';
        AU.play('heart');
        yield* G.talk([
          ['', 'The bell is broken. Behind the crack in his head, something small and bright is beating.'],
          ['', 'You reach for the quiver. For the first time, there is only one bolt in it.'],
          ['Linnet', 'That’s everyone. Everything he took. If you hit it, they’ll all wake up.'],
          ['Keeper', 'It costs one memory. You have only one left worth the having.'],
          ['Keeper', 'You have just made it. A girl on a tower, who knew you would come.'],
          ['Linnet', 'Rowan…'],
          ['Linnet', 'You choose. I’ll be all right. I’ll know you, whichever it is.']
        ]);
        const pick = G.choose(['Loose the last bolt', 'Lower the bow']);
        yield pick;
        const fire = G.picked === 0;
        G.hold = true;
        if (fire) {
          G.p.yaw = Math.atan2(G.p.x - K.x, G.p.z - K.z);
          G.onShot = null;
          const h = K.bone(2, 0, 1.68, -.28);
          yield .8;
          AU.play('shoot');
          G.p.kick = 1;
          G.p.rl = .99;
          G.shots++;
          $('#ammo b').textContent = '0';
          G.burst(...h, 120, [1.8, 1.3, .7], {
            s: 5,
            d: 3
          });
          heart = false;
          AU.toll();
          AU.play('quiet');
          G.shake = 1.5;
          K.vanish(3.5);
          K.ai = () => {
            kl.i = 6 * (1 - K.dis);
          };
          G.fadeC = [1, .93, .8];
          G.fadeTo = .85;
          yield 1.6;
          dawn = 1;
          G.weather = (R, e, t) => {
            for (let i = 0; i < 90; i++) {
              const a = h2(i, 2) * TAU,
                r = 3 + h2(i, 5) * 26,
                y = ((t * (.5 + h2(i, 8)) + h2(i, 4) * 20) % 20);
              R.part(Math.cos(a + t * .05) * r, BY - 3 + y, Math.sin(a + t * .05) * r, .07, 1.6, 1.1, .5, .8, 0, 0,
                0, 1);
            }
          };
          G.env.storm = 0;
          AU.mood = 'hope';
          G.fadeTo = 0;
          G.noBow = true;
          $('#ammo b').textContent = '';
          $('#ammo small').textContent = '';
          yield 3.5;
          AU.bell(392, .2, 4, null, .9);
          yield* G.talk([
            ['', 'Nine hundred small lights go down over the walls, looking for their owners.'],
            ['', 'Far below, somebody laughs. Then a great many people are talking at once.']
          ]);
          const gx = girl.x,
            gz = girl.z,
            tx = end[0] * 7.3 + end[1] * 1.0,
            tz = end[1] * 7.3 - end[0] * 1.0,
            via = [-end[1] * -5, end[0] * -5];
          girl.ai = a => {
            a.y = BY;
            a.look = 0;
          };
          G.anim(7, k => {
            const q = k < .5 ? [lerp(gx, via[0], k * 2), lerp(gz, via[1], k * 2)] : [lerp(via[0], tx, k * 2 - 1),
              lerp(via[1], tz, k * 2 - 1)
            ];
            const dx = q[0] - girl.x,
              dz = q[1] - girl.z;
            if (hyp(dx, dz) > .001) girl.yaw += clamp(angDiff(Math.atan2(-dx, -dz), girl.yaw), -.1, .1);
            girl.x = q[0];
            girl.z = q[1];
            girl.sp = k < 1 ? .85 : 0;
            G.p.yaw += angDiff(Math.atan2(G.p.x - girl.x, G.p.z - girl.z), G.p.yaw) * .05;
            G.p.pit = lerp(G.p.pit, -.03, .05);
          }, () => {
            girl.sp = 0;
            girl.yaw = Math.atan2(girl.x - G.p.x, girl.z - G.p.z);
          });
          yield 7.6;
          yield* G.talk([
            ['',
              'A girl with red hair is standing in front of you. She has rope burns on both wrists. She has been crying.'
            ],
            ['Rowan', 'Are you hurt? I’m sorry. Do I know you?']
          ]);
          yield 1.6;
          yield* G.talk([
            ['Linnet', 'Not yet.'],
            ['Linnet', 'My name’s Linnet. I ring the bells here. Well. I did.'],
            ['Rowan', 'I think I’m meant to take somebody home.'],
            ['Linnet', 'You are. It’s a long walk. I’ll tell you about her on the way.'],
            ['Rowan', 'I don’t seem to know what I’m called.'],
            ['Linnet', 'It’s Rowan.'],
            ['Linnet', 'I’ve written it down.']
          ]);
          AU.hum(1, .2);
          yield 4;
          G.fadeC = [0, 0, 0];
          G.fadeTo = 1;
          yield 2.5;
          G.frozen = false;
          G.ending('The Bolt', [
            'Castle Morrow woke before breakfast. Marguerite sang in the kitchen. Pim found his dog. In the spring they melted down the bell, and nobody could agree what to make of it, so they made spoons.',
            'Two people walked home through the Weald. One of them talked the whole way. By the first milestone the other had learned to whistle, again.'
          ], 'The things you gave, so that they could wake:');
        } else {
          G.noBow = true;
          AU.play('latch');
          yield 1;
          yield* G.talk([
            ['Rowan', 'No. This one’s mine.']
          ]);
          yield .8;
          yield* G.talk([
            ['Keeper', 'Ah.'],
            ['Keeper', 'Then the account stays open. I can wait. I have very good manners.']
          ]);
          heart = false;
          K.vanish(3);
          K.ai = () => {
            kl.i = 4 * (1 - K.dis);
          };
          dawn = 2;
          G.weather = motes([.5, .6, .9], 30);
          AU.mood = 'hope';
          yield 3.4;
          const gx = girl.x,
            gz = girl.z,
            tx = end[0] * 7.4,
            tz = end[1] * 7.4,
            via = [end[1] * 5, -end[0] * 5];
          girl.ai = a => {
            a.y = BY;
            a.look = 0;
          };
          G.anim(4.6, k => {
            const q = k < .5 ? [lerp(gx, via[0], k * 2), lerp(gz, via[1], k * 2)] : [lerp(via[0], tx, k * 2 - 1),
              lerp(via[1], tz, k * 2 - 1)
            ];
            const dx = q[0] - girl.x,
              dz = q[1] - girl.z;
            if (hyp(dx, dz) > .001) girl.yaw += clamp(angDiff(Math.atan2(-dx, -dz), girl.yaw), -.15, .15);
            girl.x = q[0];
            girl.z = q[1];
            girl.sp = k < 1 ? 1 : 0;
            G.p.yaw += angDiff(Math.atan2(G.p.x - girl.x, G.p.z - girl.z), G.p.yaw) * .05;
          }, () => {
            girl.sp = 0;
            girl.reach = .5;
            girl.yaw = Math.atan2(girl.x - G.p.x, girl.z - G.p.z);
          });
          yield 5;
          yield* G.talk([
            ['Linnet', 'You kept me.'],
            ['Rowan', 'I don’t have much else. I hope you’re a good one.'],
            ['Linnet', 'I’m the best one. I’m your sister.'],
            ['Rowan', 'Linnet. It says so in the letter.'],
            ['Linnet', 'What about all of them?']
          ]);
          yield 1.2;
          yield* G.talk([
            ['', 'Below, in the hall, two hundred candles burn in two hundred quiet faces.'],
            ['Rowan', 'We’ll come back. We’ll find another way.'],
            ['Linnet', 'You always come.']
          ]);
          AU.hum(1, .2);
          yield 4;
          G.fadeTo = 1;
          yield 2.5;
          G.frozen = false;
          G.ending('The Bow Lowered', [
            'Two people walked home through the Weald, and one of them told the other everything she could remember, starting with the honey bread.',
            'Nobody woke at Castle Morrow. On still nights a tall figure waits by a shrine on the road, polishing a crossbow, in no hurry at all.'
          ], 'The things you gave, and will be told about:');
        }
        $('#ammo b').textContent = '∞';
        $('#ammo small').textContent = 'bolts';
      }
    };
  }
];
World.prototype.lanternM = function() {
  this.box(0, -.02, 0, .24, .05, .24, {
    m: 6
  });
  this.box(0, .32, 0, .26, .06, .26, {
    m: 6
  });
  this.box(0, .03, 0, .17, .3, .17, {
    m: 17,
    em: 2.4,
    c: C3(.35, .75, 1)
  });
};
addEventListener('load', () => G.init());
