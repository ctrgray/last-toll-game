'use strict';
// Procedural characters: skinned meshes built from lofts, posed by code. All models face local -Z.
const BW = (a, b = a, w = 0) => a | b << 5 | Math.round(w * 15) << 10;
const tmpA = new Float32Array(16),
  tmpB = new Float32Array(16);
class Pose {
  constructor(n = 20) {
    this.f = new Float32Array(16 * n);
    this.b = [];
    for (let i = 0; i < n; i++) {
      this.b.push(this.f.subarray(i * 16, i * 16 + 16));
      this.b[i].set(M.id());
    }
  }
  // bone i, parent matrix q, pivot (x,y,z), rotation, offset
  j(i, q, x, y, z, ry = 0, rx = 0, rz = 0, dx = 0, dy = 0, dz = 0, s = 1) {
    M.trs(x + dx, y + dy, z + dz, ry, rx, rz, s, tmpA);
    M.mul(tmpA, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -x, -y, -z, 1], tmpB);
    if (q) M.mul(q, tmpB, this.b[i]);
    else this.b[i].set(tmpB);
    return this.b[i];
  }
}
const MESH = {};

function meshFor(R, key, fn) {
  if (!MESH[key]) {
    const g = new Geo(2048);
    fn(g);
    MESH[key] = R.mesh(g);
  }
  return MESH[key];
}

// limbs shared by the humanoids
function limbs(g, o) {
  const sl = {
      m: o.m ?? 7,
      tile: .8,
      col: o.arm
    },
    sk = {
      m: o.sm ?? SKIN,
      tile: .6,
      col: o.skin
    },
    k = o.k || 1;
  for (const s of [-1, 1]) {
    const A = s < 0 ? 3 : 5,
      F = A + 1,
      L = s < 0 ? 7 : 9,
      S = L + 1,
      x = s * .2,
      e = s * .235;
    const cf = o.cuff || .085;
    loft(g, [{
      c: [x * .90, 1.512, 0],
      rx: .018 * k,
      rz: .02 * k,
      bw: BW(1, A, .5)
    }, {
      c: [x * .93, 1.505, 0],
      rx: .048 * k,
      rz: .052 * k,
      bw: BW(1, A, .5)
    }, {
      c: [x * .97, 1.482, 0],
      rx: .072 * k,
      rz: .078 * k,
      bw: BW(1, A, .6)
    }, {
      c: [x, 1.44, 0],
      rx: .080 * k,
      rz: .088 * k,
      bw: BW(1, A, .8)
    }, {
      c: [x + s * .012, 1.37, 0],
      rx: .075 * k,
      rz: .083 * k,
      bw: BW(A)
    }, {
      c: [x + s * .022, 1.27, 0],
      rx: .064 * k,
      rz: .070 * k,
      bw: BW(A)
    }, {
      c: [e, 1.17, .004],
      rx: .056 * k,
      rz: .060 * k,
      bw: BW(A, F, .4)
    }, {
      c: [e, 1.12, .004],
      rx: .056 * k,
      rz: .060 * k,
      bw: BW(A, F, .7)
    }, {
      c: [e + s * .005, 1.02, -.006],
      rx: lerp(.054, cf, .35) * k,
      rz: lerp(.058, cf, .35) * k,
      bw: BW(F),
      fold: .05
    }, {
      c: [e + s * .008, .9, -.012],
      rx: cf * k,
      rz: (cf + .004) * k,
      bw: BW(F),
      jag: o.jag ? .04 : 0,
      fold: .08
    }, {
      c: [e + s * .008, .903, -.012],
      rx: .012,
      rz: .012,
      bw: BW(F),
      ao: .1
    }].reverse(), o.sg || 12, {
      ...sl,
      folds: 5,
      capT: 1
    });
    if (sk.m === 6) {
      loft(g, [{
        c: [e, .98, 0],
        rx: .035,
        rz: .04
      }, {
        c: [e + s * .008, .86, -.012],
        rx: .038,
        rz: .044
      }, {
        c: [e + s * .005, .80, -.02],
        rx: .034,
        rz: .052
      }, {
        c: [e, .73, -.03],
        rx: .024,
        rz: .045
      }].reverse(), 8, {
        ...sk,
        bw: BW(F),
        capB: 1
      });
      for (let f = 0; f < 4; f++) {
        const z = -.065 + f * .024;
        tube(g, [e, .74, z], [e - s * .012, .69, z - .008], .0135, .012, 6, {
          ...sk,
          bw: BW(F)
        });
        tube(g, [e - s * .012, .69, z - .008], [e - s * .035, .655, z - .008], .012, .008, 6, {
          ...sk,
          bw: BW(F)
        });
      }
      tube(g, [e - s * .015, .8, -.06], [e - s * .045, .72, -.095], .015, .009, 6, {
        ...sk,
        bw: BW(F)
      });
    } else {
      loft(g, [{
        c: [e + s * .002, .98, -.004],
        rx: .034,
        rz: .036
      }, {
        c: [e + s * .006, .845, -.014],
        rx: .0205,
        rz: .0265
      }].reverse(), 10, {
        m: SKIN,
        col: rgb(...o.skin),
        bw: BW(F)
      });
      handDown(g, s, [e + s * .006, .845, -.014], BW(F), {
        skin: o.skin,
        claw: o.claw,
        k: o.hk || 1.06,
        seg: o.sg ? 8 : 6,
        curl: o.curl
      });
    }
    if (!o.noleg) {
      loft(g, [{
        c: [s * .1, .95, 0],
        rx: .095 * k,
        rz: .11 * k,
        bw: BW(0, L, .7)
      }, {
        c: [s * .1, .72, 0],
        rx: .08 * k,
        rz: .09 * k,
        bw: BW(L)
      }, {
        c: [s * .1, .5, 0],
        rx: .06 * k,
        rz: .07 * k,
        bw: BW(L, S, .5)
      }, {
        c: [s * .1, .3, .01],
        rx: .058 * k,
        rz: .07 * k,
        bw: BW(S)
      }, {
        c: [s * .1, .08, .015],
        rx: .045 * k,
        rz: .055 * k,
        bw: BW(S)
      }].reverse(), 8, {
        m: o.lm ?? 7,
        tile: .8,
        col: o.leg
      });
      loft(g, [{
        c: [s * .1, 0, -.05],
        rx: .055,
        rz: .15
      }, {
        c: [s * .1, .06, -.045],
        rx: .055,
        rz: .14
      }, {
        c: [s * .1, .13, .0],
        rx: .05,
        rz: .07
      }], 8, {
        m: o.bm ?? 7,
        col: o.boot || rgb(.2, .15, .12),
        bw: BW(S),
        capB: 1
      });
    }
  }
}

function torso(g, o) {
  const c = o.col,
    k = o.k || 1;
  loft(g, [{
    c: [0, .92, 0],
    rx: .17 * k,
    rz: .135 * k,
    bw: BW(0)
  }, {
    c: [0, 1.05, 0],
    rx: .155 * k,
    rz: .125 * k,
    bw: BW(0, 1, .6)
  }, {
    c: [0, 1.22, .005],
    rx: .18 * k,
    rz: .14 * k,
    bw: BW(1)
  }, {
    c: [0, 1.38, .012],
    rx: .2 * k,
    rz: .145 * k,
    bw: BW(1)
  }, {
    c: [0, 1.48, .01],
    rx: .15 * k,
    rz: .11 * k,
    bw: BW(1)
  }, {
    c: [0, 1.54, 0],
    rx: .07,
    rz: .075,
    bw: BW(1, 2, .5)
  }], 12, {
    m: o.m ?? 7,
    tile: .9,
    col: c,
    capT: 1
  });
  if (o.skirt) {
    const y = o.skirt,
      w = o.wide || .27;
    loft(g, [{
      c: [0, y, 0],
      rx: w,
      rz: w * .95,
      bw: BW(11),
      jag: (o.jag ?? .09) * .6,
      ao: .7,
      fold: .10
    }, {
      c: [0, lerp(y, .95, .4), 0],
      rx: w * .88,
      rz: w * .82,
      bw: BW(11, 0, .3),
      fold: .075
    }, {
      c: [0, lerp(y, .95, .8), 0],
      rx: lerp(.178 * k, w * .88, .45),
      rz: lerp(.143 * k, w * .82, .45),
      bw: BW(11, 0, .7),
      fold: .04
    }, {
      c: [0, .97, 0],
      rx: .178 * k,
      rz: .143 * k,
      bw: BW(0)
    }], 40, {
      folds: 10,
      m: o.sm ?? o.m ?? 7,
      tile: .9,
      col: o.scol ?? c
    });
  }
  if (o.belt) loft(g, [{
    c: [0, .95, 0],
    rx: .185 * k,
    rz: .152 * k
  }, {
    c: [0, 1.01, 0],
    rx: .18 * k,
    rz: .148 * k
  }], 12, {
    m: 7,
    col: rgb(.22, .15, .1),
    bw: BW(0)
  });
}
// hollow head: a pale shell with a dark pit where a flame burns
function hollowHead(g, o) {
  head(g, {
    skin: o.skin,
    k: 1.24,
    q: .62,
    hollow: 1,
    gaunt: .009,
    cheek: .008,
    nose: .017,
    blush: 0,
    wide: .98,
    jaw: .92
  });
  if (o.hood) {
    hairCap(g, {
      k: 1.24,
      m: 7,
      nu: 44,
      nv: 16,
      th: .020,
      low: -.121,
      groove: .0004,
      col: [.95, .95, .95].map((v, i) => o.hoodc[i]),
      line: a => .088 - .24 * smooth(.62, 1.15, a)
    });
    loft(g, [{
      c: [0, 1.42, .02],
      rx: .225,
      rz: .18,
      fold: .04,
      jag: .02
    }, {
      c: [0, 1.50, .025],
      rx: .165,
      rz: .15
    }, {
      c: [0, 1.575, .03],
      rx: .118,
      rz: .118
    }, {
      c: [0, 1.60, .035],
      rx: .108,
      rz: .11
    }], 18, {
      m: 7,
      tile: .7,
      col: o.hood,
      bw: BW(1),
      folds: 7
    });
  }
  if (o.hat) {
    loft(g, [{
      c: [0, 1.79, 0],
      rx: .24,
      rz: .24
    }, {
      c: [0, 1.82, 0],
      rx: .13,
      rz: .14
    }, {
      c: [0, 1.93, .01],
      rx: .1,
      rz: .1
    }], 14, {
      m: 7,
      col: o.hat,
      bw: BW(2),
      capT: 1,
      rough: .1
    });
  }
  if (o.hair) hairCap(g, {
    k: 1.24,
    nu: 56,
    nv: 16,
    th: .012,
    col: o.hair,
    line: a => .078 - .22 * smooth(.7, 1.45, a)
  });
}

const BUILD = {
  husk(g, v) {
    const P = [
        [.50, .36, .26],
        [.34, .40, .32],
        [.46, .24, .20],
        [.36, .34, .46],
        [.55, .48, .34]
      ][v % 5],
      c = rgb(P[0], P[1], P[2]),
      d = rgb(P[0] * .6, P[1] * .6, P[2] * .6),
      sk = [.44, .37, .31];
    torso(g, {
      col: c,
      skirt: v % 2 ? .22 : .5,
      wide: v % 2 ? .32 : .25,
      belt: 1
    });
    limbs(g, {
      arm: c,
      leg: d,
      skin: sk,
      jag: 1,
      cuff: .095,
      claw: 1,
      curl: .3
    });
    hollowHead(g, {
      skin: sk,
      hood: v % 3 === 0 ? d : 0,
      hoodc: [P[0] * .6, P[1] * .6, P[2] * .6],
      hat: v % 3 === 1 ? rgb(.45, .38, .24) : 0,
      hair: v % 3 !== 0 ? [.16, .11, .07] : 0
    });
  },
  noble(g, v) {
    const P = [
        [.42, .10, .12],
        [.14, .16, .36],
        [.12, .28, .18],
        [.36, .24, .08]
      ][v % 4],
      c = rgb(...P),
      d = rgb(P[0] * .6, P[1] * .6, P[2] * .6),
      sk = [.47, .41, .36];
    torso(g, {
      col: c,
      skirt: .08,
      wide: .36,
      belt: 1,
      jag: .05
    });
    limbs(g, {
      arm: c,
      leg: d,
      skin: sk,
      jag: 1,
      cuff: .12,
      claw: 1,
      curl: .3
    });
    hollowHead(g, {
      skin: sk,
      hair: [
        [.20, .14, .09],
        [.34, .32, .30],
        [.10, .07, .05],
        [.26, .15, .07]
      ][v % 4]
    });
    loft(g, [{
      c: [0, 1.46, 0],
      rx: .23,
      rz: .17
    }, {
      c: [0, 1.53, 0],
      rx: .16,
      rz: .14
    }], 14, {
      m: 7,
      col: rgb(.8, .75, .66),
      bw: BW(1),
      jag: .02
    });
    if (v % 2) loft(g, [{
      c: [0, 1.8, 0],
      rx: .118,
      rz: .13
    }, {
      c: [0, 1.87, 0],
      rx: .125,
      rz: .138,
      jag: .05
    }], 12, {
      m: 6,
      col: rgb(1, .8, .35),
      bw: BW(2)
    });
  },
  hound(g) {
    const bk = {
        m: 3,
        tile: .5,
        col: rgb(.62, .54, .52)
      },
      a = [1, 0, 0],
      b = [0, 1, 0];
    const R = (x, y, z, rx, ry, bw, em) => ({
      c: [x, y, z],
      rx,
      rz: ry,
      a,
      b,
      bw,
      em,
      col: em ? rgb(1, .4, .1) : undefined
    });
    loft(g, [R(0, .78, -.42, .1, .13, BW(1)), R(0, .74, -.28, .17, .22, BW(1)), R(0, .74, 0, .15, .19, BW(0, 1, .5)),
      R(0, .8, .3, .12, .14, BW(0)), R(0, .8, .45, .06, .07, BW(0))
    ].reverse(), 10, {
      ...bk,
      rough: .25,
      capB: 1,
      flip: 1
    });
    for (let i = 0; i < 9; i++) tube(g, [(i % 2 ? .08 : -.08), .9, -.35 + i * .09], [(i % 2 ? .13 : -.13), 1.08 + h2(
      i, 2) * .14, -.25 + i * .1], .02, .003, 4, {
      ...bk,
      bw: BW(i < 5 ? 1 : 0)
    });
    for (const s of [-1, 1])
      for (let i = 0; i < 4; i++) tube(g, [s * .155, .9, -.26 + i * .13], [s * .13, .6, -.23 + i * .13], .014, .01,
      4, {
        m: 17,
        col: rgb(1, .42, .1),
        em: .9,
        bw: BW(i < 3 ? 1 : 0)
      });
    loft(g, [R(0, .82, -.36, .1, .13, BW(1, 2, .3)), R(0, .92, -.52, .085, .105, BW(2)), R(0, .98, -.64, .09, .1, BW(
      2)), R(0, .95, -.76, .06, .06, BW(2)), R(0, .92, -.92, .035, .035, BW(2))].reverse(), 8, {
      ...bk,
      capB: 1,
      rough: .15,
      flip: 1
    });
    tube(g, [0, .88, -.66], [0, .85, -.88], .045, .02, 6, {
      ...bk,
      bw: BW(12)
    });
    for (const s of [-1, 1]) {
      tube(g, [s * .05, 1.05, -.6], [s * .09, 1.22, -.55], .035, .004, 5, {
        ...bk,
        bw: BW(2)
      });
      ball(g, [s * .055, 1.0, -.725], .016, .014, .016, 6, {
        m: 17,
        col: rgb(1, .55, .15),
        em: 3,
        bw: BW(2)
      });
    }
    for (const [i, x, z] of [
        [3, -.1, -.3],
        [5, .1, -.3],
        [7, -.09, .32],
        [9, .09, .32]
      ]) {
      tube(g, [x, .72, z], [x, .4, z + (z > 0 ? .08 : .02)], .055, .035, 6, {
        ...bk,
        bw0: BW(i),
        bw1: BW(i, i + 1, .5)
      });
      tube(g, [x, .4, z + (z > 0 ? .08 : .02)], [x, .02, z - .02], .034, .022, 6, {
        ...bk,
        bw0: BW(i, i + 1, .5),
        bw1: BW(i + 1)
      });
      tube(g, [x, .03, z], [x, .02, z - .12], .035, .02, 5, {
        ...bk,
        bw: BW(i + 1)
      });
    }
    tube(g, [0, .84, .42], [0, .7, .85], .04, .006, 5, {
      ...bk,
      bw: BW(11)
    });
  },
  wraith(g, v) {
    const c = rgb(.40, .48, .52),
      d = rgb(.22, .28, .32);
    loft(g, [{
      c: [0, .1, .25],
      rx: .05,
      rz: .05,
      bw: BW(13),
      jag: .25
    }, {
      c: [0, .4, .16],
      rx: .19,
      rz: .17,
      bw: BW(12),
      jag: .14
    }, {
      c: [0, .8, .05],
      rx: .22,
      rz: .18,
      bw: BW(11)
    }, {
      c: [0, 1.1, 0],
      rx: .18,
      rz: .14,
      bw: BW(0)
    }, {
      c: [0, 1.38, 0],
      rx: .22,
      rz: .15,
      bw: BW(1)
    }, {
      c: [0, 1.52, 0],
      rx: .1,
      rz: .1,
      bw: BW(1)
    }], 16, {
      m: 7,
      tile: .8,
      col: c
    });
    limbs(g, {
      arm: c,
      skin: [.30, .42, .43],
      claw: 1,
      curl: .35,
      noleg: 1,
      jag: 1,
      cuff: .15
    });
    loft(g, [{
      c: [0, 1.46, .02],
      rx: .2,
      rz: .16,
      bw: BW(1)
    }, {
      c: [0, 1.56, .02],
      rx: .13,
      rz: .14,
      bw: BW(2)
    }, {
      c: [0, 1.7, 0],
      rx: .15,
      rz: .16,
      bw: BW(2)
    }, {
      c: [0, 1.84, .02],
      rx: .13,
      rz: .15,
      bw: BW(2)
    }, {
      c: [0, 1.96, .08],
      rx: .05,
      rz: .06,
      bw: BW(2)
    }, {
      c: [0, 2.0, .16],
      rx: .01,
      rz: .01,
      bw: BW(2)
    }], 14, {
      m: 7,
      tile: .8,
      col: d
    });
    ball(g, [0, 1.7, -.1], .095, .13, .075, 12, {
      m: 17,
      col: rgb(.01, .015, .02),
      bw: BW(2)
    });
    for (const s of [-1, 1]) ball(g, [s * .036, 1.72, -.17], .015, .011, .012, 6, {
      m: 17,
      col: rgb(.5, 1, .9),
      em: 3.2,
      bw: BW(2)
    });
  },
  knight(g, v) {
    const st = rgb(.95, .97, 1),
      dk = rgb(.55, .56, .6),
      cl = v ? rgb(.42, .10, .10) : rgb(.16, .18, .30);
    torso(g, {
      m: 6,
      col: st,
      k: 1.16,
      skirt: .48,
      wide: .29,
      sm: 7,
      scol: cl,
      jag: .06,
      belt: 1
    });
    loft(g, [{
      c: [0, .86, 0],
      rx: .235,
      rz: .2,
      bw: BW(0)
    }, {
      c: [0, 1.0, 0],
      rx: .2,
      rz: .17,
      bw: BW(0)
    }], 14, {
      m: 6,
      col: dk
    });
    limbs(g, {
      m: 6,
      lm: 6,
      bm: 6,
      sm: 6,
      arm: st,
      leg: st,
      skin: dk,
      boot: dk,
      k: 1.18,
      cuff: .088
    });
    for (const s of [-1, 1]) {
      ball(g, [s * .235, 1.49, 0], .125, .095, .125, 10, {
        m: 6,
        col: st,
        bw: BW(s < 0 ? 3 : 5, 1, .3)
      });
      ball(g, [s * .235, 1.14, .01], .082, .06, .085, 8, {
        m: 6,
        col: dk,
        bw: BW(s < 0 ? 4 : 6)
      });
      ball(g, [s * .1, .51, -.03], .082, .07, .085, 8, {
        m: 6,
        col: dk,
        bw: BW(s < 0 ? 8 : 10)
      });
    }
    loft(g, [{
      c: [0, 1.5, 0],
      rx: .12,
      rz: .13
    }, {
      c: [0, 1.62, -.012],
      rx: .125,
      rz: .15
    }, {
      c: [0, 1.76, 0],
      rx: .128,
      rz: .145
    }, {
      c: [0, 1.88, .01],
      rx: .09,
      rz: .1
    }, {
      c: [0, 1.95, .015],
      rx: .012,
      rz: .015
    }], 14, {
      m: 6,
      col: st,
      bw: BW(2),
      capT: 1
    });
    for (const s of [-1, 1]) g.quad(...[
      [.014, 1.715],
      [.095, 1.73],
      [.095, 1.75],
      [.014, 1.74]
    ].map(([x, y]) => g.v(s * x, y, -.16 + x * x * 4.6, 0, 0, -1, 0, 0, 17, 1, 2.6, BW(2), rgb(1, .5, .16))).sort(
      (a, b) => s > 0 ? b - a : a - b));
    for (let i = 0; i < 5; i++) tube(g, [-.05 + i * .025, 1.58, -.166], [-.05 + i * .025, 1.65, -.17], .005, .005,
    4, {
      m: 17,
      col: rgb(1, .45, .1),
      em: 1.2,
      bw: BW(2)
    });
    tube(g, [.245, .74, -.05], [.245, .74, -1.12], .032, .008, 4, {
      m: 6,
      col: st,
      bw: BW(6)
    });
    tube(g, [.12, .74, -.09], [.37, .74, -.09], .022, .022, 6, {
      m: 6,
      col: rgb(.9, .7, .35),
      bw: BW(6)
    });
    tube(g, [.245, .74, .1], [.245, .74, -.05], .02, .02, 6, {
      m: 7,
      col: rgb(.25, .15, .1),
      bw: BW(6)
    });
    if (v) loft(g, [{
      c: [0, 1.93, .02],
      rx: .02,
      rz: .1
    }, {
      c: [0, 2.1, .07],
      rx: .025,
      rz: .16
    }, {
      c: [0, 2.16, .16],
      rx: .01,
      rz: .1
    }], 8, {
      m: 7,
      col: cl,
      bw: BW(2)
    });
  },
  keeper(g) {
    const c = rgb(.20, .17, .20),
      d = rgb(.12, .10, .13),
      br = rgb(1, .74, .36);
    loft(g, [{
      c: [0, .02, .1],
      rx: .55,
      rz: .6,
      bw: BW(12),
      jag: .1
    }, {
      c: [0, .5, .05],
      rx: .42,
      rz: .42,
      bw: BW(11)
    }, {
      c: [0, .95, 0],
      rx: .26,
      rz: .22,
      bw: BW(0)
    }, {
      c: [0, 1.25, 0],
      rx: .24,
      rz: .19,
      bw: BW(1)
    }, {
      c: [0, 1.45, .02],
      rx: .29,
      rz: .2,
      bw: BW(1)
    }, {
      c: [0, 1.56, .02],
      rx: .12,
      rz: .12,
      bw: BW(1)
    }], 18, {
      m: 7,
      tile: .9,
      col: c
    });
    limbs(g, {
      arm: c,
      skin: [.27, .21, .165],
      claw: 1,
      curl: .3,
      sg: 14,
      noleg: 1,
      jag: 1,
      cuff: .17
    });
    loft(g, [{
      c: [0, 1.32, .02],
      rx: .36,
      rz: .26,
      jag: .08
    }, {
      c: [0, 1.5, .02],
      rx: .26,
      rz: .2
    }, {
      c: [0, 1.58, .02],
      rx: .1,
      rz: .11
    }], 16, {
      m: 7,
      tile: .7,
      col: d,
      bw: BW(1)
    });
    const P = [
      [.27, 0],
      [.25, .04],
      [.2, .13],
      [.165, .26],
      [.145, .38],
      [.11, .45],
      [.03, .49]
    ];
    loft(g, P.map(([r, y]) => ({
      c: [0, 1.52 + y, -.02],
      rx: r,
      rz: r
    })), 20, {
      m: 6,
      tile: .8,
      col: br,
      bw: BW(2),
      capT: 1
    });
    loft(g, P.map(([r, y]) => ({
      c: [0, 1.52 + y * .95, -.02],
      rx: r * .92,
      rz: r * .92,
      em: y > .1 ? .7 : .15
    })), 20, {
      m: 17,
      col: rgb(1, .55, .2),
      bw: BW(2),
      flip: 1
    });
    tube(g, [0, 1.99, -.02], [0, 2.08, -.02], .03, .03, 8, {
      m: 6,
      col: br,
      bw: BW(2)
    });
    const cr = [
        [.02, 1.53],
        [.07, 1.61],
        [.03, 1.68],
        [.08, 1.76],
        [.05, 1.84]
      ],
      zr = (x, y) => {
        const t = (y - 1.52);
        let r = .27;
        for (let i = 0; i < P.length - 1; i++)
          if (t >= P[i][1] && t <= P[i + 1][1]) r = lerp(P[i][0], P[i + 1][0], (t - P[i][1]) / (P[i + 1][1] - P[i][
            1]));
        return -.024 - Math.sqrt(Math.max(0, r * r - x * x));
      };
    for (let i = 0; i < 4; i++) tube(g, [cr[i][0], cr[i][1], zr(...cr[i])], [cr[i + 1][0], cr[i + 1][1], zr(...cr[i +
      1])], .0095 - .0015 * i, .008 - .0015 * i, 4, {
      m: 17,
      col: rgb(1, .72, .3),
      em: 3,
      bw: BW(2)
    });
    for (let i = 0; i < 9; i++) {
      const a = -1.9 + i * .33;
      tube(g, [Math.sin(a) * .26, .98, -Math.cos(a) * .22], [Math.sin(a) * .27, .78 - (i % 3) * .05, -Math.cos(a) *
        .24
      ], .006, .012, 4, {
        m: 6,
        col: br,
        bw: BW(0, 11, .5)
      });
    }
    tube(g, [.245, -.05, -.05], [.245, 2.25, -.05], .02, .024, 7, {
      m: 2,
      col: rgb(.4, .32, .28),
      bw: BW(14)
    });
    tube(g, [.245, 2.22, -.05], [.245, 2.3, -.35], .02, .015, 6, {
      m: 6,
      bw: BW(14)
    });
    for (const [y, r] of [
        [2.0, .07],
        [2.2, .07]
      ]) tube(g, [.245, y, -.35], [.245, y + .02, -.35], r, r, 6, {
      m: 6,
      bw: BW(14),
      capT: 1,
      capB: 1
    });
    tube(g, [.245, 2.03, -.35], [.245, 2.19, -.35], .045, .045, 6, {
      m: 17,
      col: rgb(1, .7, .3),
      em: 3,
      bw: BW(14)
    });
  },
  girl(g) {
    const c = rgb(.30, .40, .62),
      sk = [.60, .385, .285],
      hr = [.40, .135, .045],
      K = 1.2;
    torso(g, {
      col: c,
      k: .92,
      skirt: .12,
      wide: .3,
      belt: 1,
      jag: .01
    });
    limbs(g, {
      arm: rgb(.88, .85, .78),
      leg: rgb(.4, .3, .25),
      skin: sk,
      k: .84,
      cuff: .062,
      sg: 16,
      hk: .94
    });
    loft(g, [{
      c: [0, 1.405, .004],
      rx: .195,
      rz: .145,
      fold: .025
    }, {
      c: [0, 1.47, .006],
      rx: .155,
      rz: .118
    }, {
      c: [0, 1.512, .008],
      rx: .075,
      rz: .074
    }, {
      c: [0, 1.528, .008],
      rx: .066,
      rz: .066
    }, {
      c: [0, 1.50, .008],
      rx: .058,
      rz: .058,
      ao: .3
    }], 28, {
      m: 7,
      tile: .5,
      col: rgb(.85, .82, .74),
      bw: BW(1),
      folds: 12
    });
    head(g, {
      skin: sk,
      k: K,
      lip: [.50, .175, .15],
      nose: .0165,
      cheek: .0055,
      wide: .985,
      jaw: .92,
      eye: [.07, .20, .13],
      brows: [.26, .10, .04],
      freckles: 1,
      tired: .45,
      open: .86,
      neck: .86
    });
    hairCap(g, {
      k: K,
      col: hr,
      part: 1,
      th: .0135,
      line: a => .083 - .022 * smooth(0, .55, a) + .007 * vnoise(a * 9, 3) - .19 * smooth(.66, 1.5, a)
    });
    // side locks that frame the face, then a braid over one shoulder
    for (const s of [-1, 1])
      for (let i = 0; i < 11; i++) {
        const r = h2(i, s + 5),
          q = h2(i, s + 9),
          f = i / 10,
          P = (x, y, z) => place([s * x, y, z], K);
        strand(g, [P(.046, .092 - .012 * f, -.050 + f * .070), P(.074, .050, -.048 + f * .072), P(.0815 + .003 * q, -
          .010, -.034 + f * .064), P(.077 + .006 * r, -.070, -.030 + f * .064), P(.066 + .012 * q, -.122 -
          .012 * r, -.030 + f * .068), P(.058 + .016 * r, -.165 - .03 * q, -.034 + f * .072)], t => [lerp(.0085,
          .0135, Math.sin(t * 2.9)) * (1 - .8 * smooth(.62, 1, t)) * K, lerp(.003, .0065, Math.sin(t * 3)) * (
          1 - .7 * smooth(.6, 1, t)) * K], 8, {
          m: SKIN,
          side: [0, 0, 1],
          bwf: t => t > .7 ? BW(2, 1, .6 * smooth(.7, 1, t)) : BW(2),
          colf: t => {
            const k = .62 + .5 * r + .2 * Math.sin(t * 11 + i * 2);
            return rgb(hr[0] * k, hr[1] * k, hr[2] * k);
          }
        }, 16);
      }
    const br = t => [lerp(.030, .098, smooth(0, .5, t)), lerp(1.60, 1.24, t), lerp(.105, -.098, smooth(.05, .62, t))];
    for (let i = 0; i < 26; i++) {
      const t = i / 25,
        p = br(t),
        s = i % 2 ? 1 : -1,
        w = .0205 * (1 - .4 * t),
        k = .72 + .5 * h2(i, 3);
      ball(g, [p[0] + s * w * .52, p[1], p[2]], w, .017, w * .82, 9, {
        m: SKIN,
        col: rgb(hr[0] * k, hr[1] * k, hr[2] * k),
        bw: i < 4 ? BW(1, 2, .5) : BW(1)
      });
    }
    const e = br(1);
    tube(g, [e[0], e[1] - .004, e[2]], [e[0], e[1] - .026, e[2]], .0125, .0125, 9, {
      m: 7,
      tile: .2,
      col: rgb(.30, .40, .62),
      bw: BW(1)
    });
    tube(g, [e[0], e[1] - .02, e[2]], [e[0] + .004, e[1] - .085, e[2] + .004], .012, .002, 8, {
      m: SKIN,
      col: rgb(...hr),
      bw: BW(1)
    });
  },
  monk(g) {
    const c = rgb(.42, .32, .24),
      sk = [.52, .33, .25],
      wh = [.50, .48, .45],
      K = 1.22;
    torso(g, {
      col: c,
      skirt: .05,
      wide: .33,
      belt: 1,
      jag: .01,
      k: 1.06
    });
    limbs(g, {
      arm: c,
      leg: c,
      skin: sk,
      cuff: .12,
      sg: 16
    });
    head(g, {
      skin: sk,
      k: K,
      lip: [.42, .19, .16],
      nose: .0245,
      cheek: .006,
      gaunt: .004,
      wide: 1.03,
      eye: [.10, .17, .24],
      brows: wh,
      old: 1,
      ears: 1,
      tired: .8,
      open: .8,
      lash: 0
    });
    hairCap(g, {
      k: K,
      col: wh,
      th: .009,
      curl: .003,
      line: a => .05 - .15 * smooth(1.0, 1.7, a) + .25 * smooth(1.0, .75, a)
    });
    sheet(g, 60, 26, (u, v) => {
      const a = -(u * 2 - 1) * 1.5,
        X = Math.abs(Math.sin(a) * .08),
        top = -.0485 + .030 * smooth(.030, .07, X),
        y = lerp(-.165, top, v),
        my = mouthY(X),
        gap = X < .021 && y < my + .003 && y > my - .0085 ? 1 : 0,
        l = smooth(top, top - .012, y) * (1 - gap),
        Y = Math.max(y, -.112),
        st = Math.sin(a * 60 + y * 90 + vnoise(a * 8 + 20, y * 60 + 20) * 6),
        p = headPt(a, Y, {
          wide: 1.03
        }, lerp(-.012, .010 + .010 * smooth(-.07, -.11, y), l) + l * .0013 * st);
      const w = smooth(-.112, -.165, y);
      p[1] = y;
      p[0] *= 1 - .75 * w;
      p[2] = lerp(p[2], -.078, w);
      const k = .8 + .22 * st + .15 * vnoise(a * 20 + 20, y * 50 + 20);
      return {
        p: place(p, K),
        col: rgb(wh[0] * k, wh[1] * k, wh[2] * k),
        bw: BW(2, 18, y < my ? .75 * (1 - smooth(.03, .075, X)) : 0),
        ao: lerp(.5, 1, l)
      };
    }, SKIN);
    for (const s of [-1, 1])
      for (let i = 0; i < 5; i++) strand(g, [place([s * .001, -.047 - i * .0012, -.098], K), place([s * .014, -.050 -
        i * .002, -.101
      ], K), place([s * .030, -.062 - i * .003, -.086], K)], t => [.0036 * (1 - .7 * t), .0028 * (1 - .7 * t)],
      5, {
        m: SKIN,
        side: [0, 1, 0],
        col: rgb(...wh.map(q => q * (.8 + .08 * i))),
        bw: BW(2)
      }, 8);
    loft(g, [{
      c: [0, 1.40, .02],
      rx: .25,
      rz: .20,
      fold: .04
    }, {
      c: [0, 1.50, .03],
      rx: .19,
      rz: .165,
      fold: .02
    }, {
      c: [0, 1.555, .045],
      rx: .13,
      rz: .125
    }, {
      c: [0, 1.575, .05],
      rx: .105,
      rz: .105
    }, {
      c: [0, 1.53, .04],
      rx: .08,
      rz: .08,
      ao: .2
    }], 26, {
      m: 7,
      col: rgb(.36, .27, .2),
      bw: BW(1),
      folds: 8
    });
  },
  bow(g) { // first-person crossbow and gloves. bones: 0 stock, 1 string nut, 2 loaded bolt, 3 left hand, 4 right hand
    const wd = {
        m: 2,
        tile: .45,
        col: rgb(.62, .46, .36)
      },
      dk = {
        m: 6,
        tile: 1.5,
        col: rgb(.62, .62, .68)
      },
      br = {
        m: 6,
        tile: .4,
        col: rgb(1, .74, .36)
      },
      a = [1, 0, 0],
      b = [0, 1, 0],
      S = (z, y, rx, ry) => ({
        c: [0, y, z],
        rx,
        rz: ry,
        a,
        b
      });
    loft(g, [S(-.36, 0, .017, .015), S(-.30, -.002, .021, .021), S(-.1, -.006, .022, .025), S(.05, -.012, .023, .031),
      S(.14, -.02, .02, .026), S(.24, -.038, .021, .034), S(.36, -.055, .024, .05), S(.4, -.058, .02, .046)
    ], 12, {
      ...wd,
      sq: .55,
      capT: 1,
      capB: 1,
      flip: 1
    });
    loft(g, [S(-.375, 0, .021, .02), S(-.34, 0, .023, .022)], 10, {
      ...br,
      capB: 1,
      capT: 1,
      flip: 1
    });
    for (const z of [-.2, .03]) loft(g, [S(z, -.004, .025, .028), S(z + .022, -.005, .025, .029)], 10, {
      ...br,
      sq: .5,
      flip: 1
    });
    for (const s of [-1, 1]) {
      const n = 7,
        P = [];
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        P.push([s * (.012 + .29 * t), .004 + .012 * t * t, -.33 + .13 * t * t]);
      }
      for (let i = 0; i < n; i++) tube(g, P[i], P[i + 1], lerp(.0165, .008, i / n), lerp(.0165, .008, (i + 1) / n),
      7, {
        ...dk,
        bw: 0
      });
      ball(g, P[n], .011, .011, .011, 6, br);
      tube(g, [P[n][0], P[n][1], P[n][2]], [s * .004, .026, .015], .0028, .0028, 5, {
        m: 17,
        col: rgb(.45, .40, .32),
        bw0: BW(0),
        bw1: BW(1)
      });
      for (let i = 0; i < 4; i++) tube(g, [s * .016, .012 - i * .006, -.335 + i * .012], [-s * .016, -.012 + i * .004,
        -.33 + i * .012
      ], .004, .004, 4, {
        m: 7,
        col: rgb(.35, .22, .14)
      });
    }
    loft(g, [S(.0, .021, .014, .012), S(.035, .021, .014, .012)], 10, {
      ...br,
      flip: 1,
      capB: 1,
      capT: 1
    });
    tube(g, [0, -.03, .06], [0, -.075, .13], .006, .005, 5, br);
    tube(g, [0, -.075, .13], [0, -.07, .2], .005, .004, 5, br);
    tube(g, [0, .029, .012], [0, .029, -.36], .0048, .0048, 6, {
      m: 2,
      tile: .2,
      col: rgb(.9, .85, .8),
      em: .06,
      bw: BW(2)
    });
    loft(g, [{
      c: [0, .029, -.355],
      rx: .0085,
      rz: .0085,
      a,
      b,
      em: .8
    }, {
      c: [0, .029, -.415],
      rx: .001,
      rz: .001,
      a,
      b,
      em: 2.2
    }], 5, {
      m: 17,
      col: rgb(.55, .75, 1),
      bw: BW(2),
      flip: 0
    });
    loft(g, [{
      c: [0, .029, -.415],
      rx: .001,
      rz: .001,
      a,
      b,
      em: 2.2
    }, {
      c: [0, .029, -.355],
      rx: .0085,
      rz: .0085,
      a,
      b,
      em: .8
    }], 5, {
      m: 17,
      col: rgb(.55, .75, 1),
      bw: BW(2),
      flip: 1
    });
    for (let i = 0; i < 3; i++) {
      const t = i / 3 * TAU + .5,
        x = Math.cos(t) * .018,
        y = Math.sin(t) * .018;
      for (const f of [0, 1]) {
        const id = [
          [0, 0, -.045],
          [x * .7, y * .7, -.03],
          [x * .7, y * .7, .0],
          [0, 0, .003]
        ].map(p => g.v(p[0], .029 + p[1], p[2], 0, 1, 0, 0, 0, 7, 1, .0, BW(2), rgb(.6, .62, .68)));
        f ? g.quad(...id) : g.quad(...id.reverse());
      }
    }
    const lea = rgb(.30, .17, .10),
      sl = {
        m: 7,
        tile: .5,
        col: rgb(.24, .30, .20)
      },
      R = (x, y, z, rx, ry) => ({
        c: [x, y, z],
        rx,
        rz: ry,
        a,
        b
      });
    // left hand cradles the stock from below: fingers up the far side, thumb along the near side
    gloved(g, 3, [0, 1, 2, 3].map(i => [
      [.017, -.052 + (i === 3 ? .003 : 0), -.203 + i * .0215],
      [.78, .62, -.08 + i * .05],
      [-.62, .78, 0],
      [
        [.027, .021, .017],
        [.029, .023, .018],
        [.027, .021, .017],
        [.022, .017, .014]
      ][i],
      [.10 + i * .03, .62, .52], .0098 - (i === 3 ? .0012 : 0)
    ]).concat([
      [
        [-.018, -.048, -.135],
        [-.50, .52, -.68],
        [.62, .62, -.35],
        [.030, .026, .021],
        [0, .42, .28], .0118
      ]
    ]), [R(-.030, -.074, -.085, .024, .021), R(-.016, -.066, -.108, .029, .021), R(-.004, -.058, -.135, .035,
      .0195), R(.001, -.054, -.170, .036, .0175), R(.001, -.052, -.200, .033, .0155), R(.001, -.050, -.215,
      .026, .011)], {
      leather: lea,
      flip: 1
    });
    // right hand grips behind the trigger: index finger forward, thumb over the top
    gloved(g, 4, [
        [
          [.030, -.040, .128],
          [-.10, -.42, -.90],
          [-1, -.1, .1],
          [.032, .024, .019],
          [.10, .45, .35], .0100
        ], ...[0, 1, 2].map(i => [
          [.030, -.064 - i * .003, .150 + i * .0215],
          [-.35, -.92, -.10],
          [-.94, .34, 0],
          [.028 - i * .002, .023 - i * .002, .018 - i * .002],
          [.35, .95, .75], .0102 - i * .0006
        ]), [
          [.024, -.012, .186],
          [-.55, .62, -.56],
          [-.62, -.66, -.42],
          [.030, .026, .021],
          [.05, .55, .35], .0120
        ]
      ], [R(.062, -.074, .262, .023, .026), R(.050, -.060, .236, .023, .031), R(.040, -.047, .205, .021, .038), R(
        .034, -.044, .172, .0185, .038), R(.030, -.044, .142, .0165, .033), R(.028, -.044, .124, .012, .022)]
      .reverse(), {
        leather: lea
      });
    const cuff = (bn, p, q, r0, r1) => {
      const d = v3.sub(q, p),
        P = t => v3.add(p, d, t);
      tube(g, p, P(.45), r0, lerp(r0, r1, .55), 16, {
        m: 7,
        tile: .22,
        col: lea,
        bw: BW(bn)
      });
      for (const t of [.02, .40]) tube(g, P(t), P(t + .05), lerp(r0, r1, t * 1.2) * 1.08, lerp(r0, r1, t * 1.2) *
        1.09, 16, {
          m: 7,
          tile: .2,
          col: rgb(.46, .30, .19),
          bw: BW(bn)
        });
      tube(g, P(.36), P(1), lerp(r0, r1, .3), r1, 16, {
        ...sl,
        bw: BW(bn)
      });
    };
    cuff(3, [-.026, -.071, -.095], [-.215, -.335, .36], .0255, .085);
    cuff(4, [.058, -.070, .250], [.150, -.27, .62], .0275, .085);
  }
};

const POSE = {
  human(p, a) { // a: t phase, sp speed 0..1, atk 0..1, stag, kneel 0..1, sit, look
    const t = a.ph,
      w = a.sp,
      k = a.kneel || 0,
      sit = a.sit || 0,
      br = Math.sin(a.t * 1.7) * .02,
      sh = a.kind === 'knight' ? .6 : 1,
      s = Math.sin(t),
      c = Math.cos(t),
      at = a.atk || 0,
      wd = smooth(0, .45, at) * (1 - smooth(.45, .6, at)),
      hit = smooth(.45, .58, at) * (1 - smooth(.7, 1, at)),
      st = a.stag || 0;
    const r = p.j(0, null, 0, .95, 0, 0, -.06 * w + st * .15, s * .05 * w, 0, Math.abs(c) * .035 * w - k * .47 - sit *
      .42, 0);
    const sp = p.j(1, r, 0, 1.0, 0, s * .12 * w - wd * .3 + hit * .35, -.14 * sh * (1 - sit) - .1 * w + st * .5 - k *
      .35 + wd * .22 - hit * .45 + br, Math.sin(a.t * .9) * .04 * sh, 0, 0, 0);
    p.j(2, sp, 0, 1.52, 0, (a.look || 0) + Math.sin(a.t * .6 + a.sd * 9) * .12 * (1 - w), -.1 * sh + st * .3 - k *
      .6 + (a.nod || 0), Math.sin(a.t * .8 + a.sd * 5) * .16 * sh);
    const rch = a.reach || 0,
      up = a.kind === 'knight' ? .35 : 0;
    const L = p.j(3, sp, -.2, 1.45, 0, 0, s * .45 * w + .1 + rch * 1.15 + wd * .5 + hit * .5 - st * .4 + sit * .5, -
      .12 - .1 * st);
    p.j(4, L, -.235, 1.15, 0, 0, .3 + rch * .15 + sit * .7 + wd * .5);
    const Q = p.j(5, sp, .2, 1.45, 0, 0, -s * .45 * w + .1 + rch * .95 + up + wd * 2.1 + hit * .55 - st * .4 + sit *
      .5, .12 + .1 * st);
    p.j(6, Q, .235, 1.15, 0, 0, .3 + rch * .2 + sit * .7 + up + wd * .5 - hit * .2);
    const l = p.j(7, r, -.1, .93, 0, 0, -s * .55 * w + sit * 1.5 + k * .25, 0);
    p.j(8, l, -.1, .5, 0, 0, -Math.max(0, c) * .8 * w - .06 - sit * 1.5 - k * 1.7);
    const m = p.j(9, r, .1, .93, 0, 0, s * .55 * w + sit * 1.5 + k * 1.1, 0);
    p.j(10, m, .1, .5, 0, 0, -Math.max(0, -c) * .8 * w - .06 - sit * 1.5 - k * 1.35);
    p.j(11, r, 0, .95, 0, 0, Math.sin(t * 2) * .07 * w + sit * .6 + k * .3, s * .08 * w);
    for (const i of [12, 13, 14]) p.b[i].set(r);
    if (a.K.face) {
      const H = p.b[2],
        K = a.K.face,
        Y = 1.70 + (EYE_Y - 1.70) * K,
        Z = EYE_Z * K,
        bl = a.blink || 0,
        gx = a.gaze || 0,
        gy = a.gazeY || 0;
      p.j(15, H, 0, Y, Z, 0, -bl * .72 + gy * .6);
      for (const [i, s] of [
          [16, -1],
          [17, 1]
        ]) p.j(i, H, s * EYE_X * K, Y, Z, gx, gy);
      p.j(18, H, 0, Y - .025 * K, .012, 0, -(a.jaw || 0) * .15);
    } else
      for (const i of [15, 16, 17, 18]) p.b[i].set(p.b[2]);
  },
  hound(p, a) {
    const t = a.ph,
      w = a.sp,
      s = Math.sin(t),
      c = Math.cos(t),
      at = a.atk || 0,
      wd = smooth(0, .4, at) * (1 - smooth(.4, .55, at)),
      hit = smooth(.4, .55, at) * (1 - smooth(.7, 1, at)),
      k = a.kneel || 0;
    const r = p.j(0, null, 0, .75, .3, 0, s * .1 * w + hit * .35 - wd * .15, (a.stag || 0) * .3, 0, Math.abs(c) *
      .06 * w - k * .45, wd * .15);
    const f = p.j(1, r, 0, .76, 0, 0, -s * .12 * w, 0);
    p.j(2, f, 0, .85, -.38, Math.sin(a.t * 1.1) * .12 * (1 - w), -.25 * w + .1 * Math.sin(a.t * 2) * (1 - w) + wd *
      .4 - k * .5);
    p.j(12, p.b[2], 0, .92, -.62, 0, -.15 - .5 * (wd + hit) - .08 * Math.sin(a.t * 6));
    p.j(11, r, 0, .84, .42, Math.sin(a.t * 3) * .3, .3 * w);
    for (const [i, ph, q, z] of [
        [3, 0, f, -.3],
        [5, .5, f, -.3],
        [7, 2.6, r, .32],
        [9, 3.1, r, .32]
      ]) {
      const u = Math.sin(t + ph),
        v = Math.cos(t + ph),
        L = p.j(i, q, i === 3 || i === 7 ? -.1 : .1, .72, z, 0, -u * .75 * w + wd * .3 + hit * .7 + k * .9 * (z < 0 ?
          1 : -1));
      p.j(i + 1, L, i === 3 || i === 7 ? -.1 : .1, .4, z + .03, 0, Math.max(0, v) * .9 * w * (z > 0 ? 1 : -1) - k *
        1.4 * (z < 0 ? 1 : -1));
    }
  },
  wraith(p, a) {
    const w = a.sp,
      t = a.t,
      at = a.atk || 0,
      wd = smooth(0, .5, at) * (1 - smooth(.55, .7, at)),
      k = a.kneel || 0;
    const r = p.j(0, null, 0, 1.1, 0, 0, -.18 * w + (a.stag || 0) * .5, Math.sin(t * 1.1 + a.sd) * .06, 0, .25 + Math
      .sin(t * 1.5 + a.sd * 7) * .12 - k * .7, 0);
    const s = p.j(1, r, 0, 1.15, 0, 0, -.08 - k * .5, 0);
    p.j(2, s, 0, 1.52, 0, Math.sin(t * .7) * .2, -.05 - k * .5, Math.sin(t * .9) * .1);
    for (const [i, x] of [
        [3, -.2],
        [5, .2]
      ]) {
      const L = p.j(i, s, x, 1.45, 0, 0, .35 + wd * 1.8 + Math.sin(t * 1.3 + i) * .15, x * (1.2 + wd));
      p.j(i + 1, L, x * 1.17, 1.15, 0, 0, .5 + wd * .2);
    }
    const q = p.j(11, r, 0, 1.05, 0, 0, .15 + w * .35 + Math.sin(t * 2.1) * .08);
    const u = p.j(12, q, 0, .7, .05, 0, .12 + w * .3 + Math.sin(t * 2.1 - 1) * .16, Math.sin(t * 1.7) * .1);
    p.j(13, u, 0, .35, .15, 0, .2 + Math.sin(t * 2.1 - 2) * .28, Math.sin(t * 1.7 - 1) * .2);
  },
  keeper(p, a) {
    const w = a.sp,
      t = a.t,
      at = a.atk || 0,
      wd = smooth(0, .5, at) * (1 - smooth(.6, .85, at)),
      k = a.kneel || 0,
      st = a.stag || 0;
    const r = p.j(0, null, 0, .95, 0, 0, -.04 * w + st * .2, Math.sin(a.ph) * .03 * w, 0, Math.sin(t * .9) * .015 -
      k * .5, 0);
    const s = p.j(1, r, 0, 1.05, 0, Math.sin(t * .4) * .06, -.1 + st * .4 - k * .4 - wd * .1, Math.sin(t * .6) * .03);
    p.j(2, s, 0, 1.55, 0, (a.look || 0) + Math.sin(t * .5) * .15, -.08 - k * .4 + (a.nod || 0), Math.sin(t * 1.3) * (
      .07 + .25 * st) + (a.ring || 0) * Math.sin(t * 9) * .3);
    const L = p.j(3, s, -.2, 1.45, 0, 0, .2 + wd * 1.9 + (a.palm || 0) * 1.3, -.2 - wd * .3);
    p.j(4, L, -.235, 1.15, 0, 0, .5 - (a.palm || 0) * .3);
    const R = p.j(5, s, .2, 1.45, 0, 0, .75 + wd * .35, .12);
    p.j(6, R, .235, 1.15, 0, 0, .65);
    p.j(11, r, 0, .95, 0, 0, Math.sin(a.ph * 2) * .04 * w, Math.sin(a.ph) * .04 * w);
    p.j(12, p.b[11], 0, .5, 0, 0, Math.sin(a.ph * 2 - 1) * .06 * w);
    p.b[14].set(M.trs(.06, .0 + wd * .25, -.42, 0, 0, .02 + Math.sin(t * .8) * .01));
  }
};
const KIND = {
  husk: {
    hp: 2,
    sp: 1.55,
    pose: 'human',
    r: .34,
    h: 1.85,
    head: 1.7,
    dmg: 11,
    rng: 1.35,
    atkT: 1.35,
    pace: 5.2
  },
  noble: {
    hp: 2,
    sp: 1.9,
    pose: 'human',
    r: .34,
    h: 1.85,
    head: 1.7,
    dmg: 11,
    rng: 1.35,
    atkT: 1.25,
    pace: 5
  },
  hound: {
    hp: 1,
    sp: 3.65,
    pose: 'hound',
    r: .4,
    h: 1.15,
    head: .95,
    dmg: 8,
    rng: 1.5,
    atkT: .95,
    pace: 3.4
  },
  wraith: {
    hp: 1,
    sp: 1.9,
    pose: 'wraith',
    r: .36,
    h: 2.1,
    head: 1.95,
    dmg: 10,
    rng: 13,
    atkT: 1.7,
    pace: 3,
    fly: 1
  },
  knight: {
    hp: 5,
    sp: 1.7,
    pose: 'human',
    r: .42,
    h: 1.98,
    head: 1.76,
    dmg: 17,
    rng: 1.9,
    atkT: 1.6,
    pace: 4.2
  },
  keeper: {
    hp: 999,
    sp: 1.3,
    pose: 'keeper',
    r: .7,
    h: 2.2,
    head: 1.75,
    dmg: 15,
    rng: 16,
    atkT: 2.2,
    pace: 3
  },
  girl: {
    face: 1.2,
    hp: 999,
    sp: 1.4,
    pace: 5.6,
    pose: 'human',
    r: .3,
    h: 1.8,
    head: 1.7
  },
  monk: {
    face: 1.22,
    hp: 999,
    sp: 1,
    pace: 5,
    pose: 'human',
    r: .3,
    h: 1.85,
    head: 1.7
  }
};
class Actor {
  constructor(R, kind, x, y, z, yaw = 0, o = {}) {
    const K = KIND[kind];
    Object.assign(this, {
      kind,
      K,
      x,
      y,
      z,
      yaw,
      hp: K.hp,
      sp: 0,
      ph: Math.random() * 6,
      t: Math.random() * 20,
      sd: Math.random(),
      v: 0,
      k: 1,
      st: 'idle',
      atk: 0,
      stag: 0,
      kneel: 0,
      reach: 0,
      dis: 0,
      flash: [0, 0, 0],
      cd: 0,
      sit: 0
    }, o);
    this.mesh = meshFor(R, kind + this.v, g => BUILD[kind](g, this.v));
    this.pose = new Pose(20);
    this.bones = this.pose.f;
    this.m = M.id();
    this.bb = [0, 0, 0, 0, 0, 0];
    this.upd(0);
  }
  upd(dt) {
    this.t += dt;
    this.ph += dt * this.K.pace * (this.sp > .02 ? 1 : 0) * (.4 + this.sp);
    if (this.K.face) this.life(dt);
    POSE[this.K.pose](this.pose, this);
    M.trs(this.x, this.y - (this.sink || 0), this.z, this.yaw, 0, 0, this.k, this.m);
    const r = 1.6 * this.k,
      b = this.bb;
    b[0] = this.x - r;
    b[1] = this.y - .8;
    b[2] = this.z - r;
    b[3] = this.x + r;
    b[4] = this.y + 2.7 * this.k;
    b[5] = this.z + r;
    for (let i = 0; i < 3; i++) this.flash[i] *= Math.exp(-dt * 7);
  }
  // blinking, small eye movements and a moving mouth while speaking
  life(dt) {
    if ((this.bT = (this.bT ?? 2) - dt) < 0) {
      this.bT = Math.random() < .2 ? .28 : 2.2 + Math.random() * 3.2;
      this.bA = .17;
    }
    this.bA = Math.max(0, (this.bA || 0) - dt);
    this.blink = Math.max(this.shut || 0, Math.sin(clamp(this.bA / .17) * Math.PI));
    if ((this.gT = (this.gT ?? 1) - dt) < 0) {
      this.gT = .5 + Math.random() * 1.8;
      this.gA = (Math.random() - .5) * .16;
      this.gB = (Math.random() - .5) * .08;
    }
    this.gaze = damp(this.gaze || 0, clamp((this.eyeX || 0) + (this.gA || 0), -.5, .5), 22, dt);
    this.gazeY = damp(this.gazeY || 0, clamp((this.eyeY || 0) + (this.gB || 0), -.3, .3), 22, dt);
    this.jaw = damp(this.jaw || 0, this.talking ? .25 + .75 * Math.abs(Math.sin(this.t * 11) * Math.sin(this.t * 6.3 +
      1)) : 0, 20, dt);
  }
  bone(i, x, y, z) {
    return M.pt(this.m, ...M.pt(this.pose.b[i], x, y, z));
  }
}
