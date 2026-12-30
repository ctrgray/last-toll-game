'use strict';
// All sound is synthesized with WebAudio: effects, ambience and a slow generative score.
const AU = {
  on: false,
  vol: 1,
  muted: false,
  timers: [],
  listener: {
    x: 0,
    z: 0,
    yaw: 0
  },
  tension: 0,
  mood: 'none',
  init() {
    if (this.on) {
      this.c.resume();
      return;
    }
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return;
    const c = this.c = new C();
    this.on = true;
    try {
      if (navigator.audioSession) navigator.audioSession.type = 'playback';
    } catch (e) {} // play even when an iPad or iPhone is on silent
    const cp = c.createDynamicsCompressor();
    cp.threshold.value = -16;
    cp.ratio.value = 5;
    this.master = c.createGain();
    this.master.gain.value = this.muted ? 0 : this.vol;
    this.master.connect(cp);
    cp.connect(c.destination);
    const n = c.sampleRate * 2,
      b = this.nb = c.createBuffer(1, n, c.sampleRate),
      d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    const L = c.sampleRate * 3.2 | 0,
      ir = c.createBuffer(2, L, c.sampleRate);
    for (let k = 0; k < 2; k++) {
      const q = ir.getChannelData(k);
      let lp = 0;
      for (let i = 0; i < L; i++) {
        const t = i / L;
        lp += ((Math.random() * 2 - 1) - lp) * (.55 - .45 * t);
        q[i] = lp * Math.pow(1 - t, 2.6) * (i < 900 ? i / 900 : 1);
      }
    }
    this.rev = c.createConvolver();
    this.rev.buffer = ir;
    const rg = this.rg = c.createGain();
    rg.gain.value = .5;
    this.rev.connect(rg);
    rg.connect(this.master);
    this.sfx = c.createGain();
    this.sfx.connect(this.master);
    this.amb = c.createGain();
    this.amb.gain.value = 1.15;
    this.amb.connect(this.master);
    this.mus = c.createGain();
    this.mus.gain.value = .95;
    this.mus.connect(this.master);
    this.mus.connect(this.rev);
    this.music();
    if (this.wantAmb) this.ambience(this.wantAmb);
  },
  setVol(v, m) {
    this.vol = v;
    this.muted = m;
    if (this.on) this.master.gain.setTargetAtTime(m ? 0 : v, this.c.currentTime, .05);
  },
  // output node with distance and pan
  out(g = 1, pos, wet = .3) {
    const c = this.c,
      a = c.createGain();
    let v = g,
      p = 0;
    if (pos && isFinite(pos.x) && isFinite(pos.z)) {
      const dx = pos.x - this.listener.x,
        dz = pos.z - this.listener.z,
        d = hyp(dx, dz);
      v *= 1 / (1 + d * d * .018);
      const y = this.listener.yaw;
      p = d > .5 ? clamp((dx * Math.cos(y) - dz * Math.sin(y)) / d, -1, 1) * .8 : 0;
      wet = Math.min(.9, wet + d * .012);
    }
    a.gain.value = v;
    let o = a;
    if (c.createStereoPanner) {
      o = c.createStereoPanner();
      o.pan.value = p;
      a.connect(o);
    }
    o.connect(this.sfx);
    const w = c.createGain();
    w.gain.value = wet;
    o.connect(w);
    w.connect(this.rev);
    return a;
  },
  tone(o, f, t, dur, g, type = 'sine', f2, at = .005) {
    const c = this.c,
      s = c.createOscillator(),
      a = c.createGain();
    s.type = type;
    s.frequency.setValueAtTime(f, t);
    if (f2) s.frequency.exponentialRampToValueAtTime(Math.max(10, f2), t + dur);
    a.gain.setValueAtTime(0, t);
    a.gain.linearRampToValueAtTime(g, t + at);
    a.gain.exponentialRampToValueAtTime(.0001, t + dur);
    s.connect(a);
    a.connect(o);
    s.start(t);
    s.stop(t + dur + .05);
    return s;
  },
  noise(o, t, dur, g, type, f, q = 1, f2, at = .003) {
    const c = this.c,
      s = c.createBufferSource(),
      a = c.createGain(),
      b = c.createBiquadFilter();
    s.buffer = this.nb;
    s.loop = true;
    b.type = type;
    b.frequency.setValueAtTime(f, t);
    if (f2) b.frequency.exponentialRampToValueAtTime(f2, t + dur);
    b.Q.value = q;
    a.gain.setValueAtTime(0, t);
    a.gain.linearRampToValueAtTime(g, t + at);
    a.gain.exponentialRampToValueAtTime(.0001, t + dur);
    s.connect(b);
    b.connect(a);
    a.connect(o);
    s.start(t, Math.random() * 1.5);
    s.stop(t + dur + .05);
  },
  bell(f, g = .3, dur = 4, pos, wet = .6) {
    if (!this.on) return;
    const o = this.out(1, pos, wet),
      t = this.c.currentTime;
    [
      [.5, .5, 1.3],
      [1, .8, 1],
      [1.19, .5, .8],
      [1.5, .3, .6],
      [2, .55, .5],
      [2.52, .25, .35],
      [3.01, .2, .25],
      [4.1, .12, .15]
    ].forEach(([m, a, d]) => this.tone(o, f * m * (1 + (Math.random() - .5) * .002), t, dur * d, g * a * .4, 'sine'));
    this.noise(o, t, .06, g * .4, 'bandpass', f * 5, 2);
  },
  toll() {
    this.bell(98, 1.5, 11, null, .9);
    if (this.on) {
      const t = this.c.currentTime;
      this.tone(this.out(.6), 49, t, 7, .7, 'sine', 47, .02);
    }
  },
  play(n, pos, k = 1) {
    if (!this.on || this.muted) return;
    const t = this.c.currentTime,
      r = (a, b) => a + Math.random() * (b - a),
      o = this.out(k, pos, n === 'step' ? .08 : .28),
      T = this.tone.bind(this, o),
      N = this.noise.bind(this, o);
    switch (n) {
      case 'shoot': // string crack, a deep thump from the stock, the wood knocking, the bolt cutting the air
        N(t, .016, 1.25, 'highpass', 3000, 1, null, .0008);
        N(t, .055, 1.15, 'bandpass', 1500, .8, 700, .001);
        T(172, t, .20, 1.5, 'sine', 41, .0015);
        T(330, t, .065, .75, 'triangle', 115, .001);
        T(610, t + .003, .045, .3, 'square', 250, .001);
        N(t + .042, .022, .42, 'bandpass', 2300, 5, null, .001);
        T(205, t + .01, .24, .10, 'sawtooth', 158);
        N(t + .015, .24, .30, 'bandpass', 2700, 1.1, 520, .012);
        if (this.mus) {
          const g = this.mus.gain;
          g.cancelScheduledValues(t);
          g.setTargetAtTime(.5, t, .008);
          g.setTargetAtTime(.95, t + .10, .16);
        }
        break;
      case 'crank':
        N(t, .03, .16, 'bandpass', r(1500, 2100), 6);
        T(r(260, 320), t, .05, .06, 'square');
        break;
      case 'latch':
        N(t, .04, .3, 'bandpass', 1200, 4);
        T(170, t, .08, .22, 'triangle', 110);
        break;
      case 'hit':
        N(t, .09, .5, 'lowpass', 900);
        T(120, t, .16, .5, 'sine', 55);
        N(t + .03, .7, .18, 'bandpass', r(500, 800), 3, 240, .1);
        break;
      case 'crit':
        N(t, .06, .5, 'bandpass', 2400, 2);
        T(980, t, .5, .16, 'sine', 930);
        T(1470, t, .4, .1);
        T(110, t, .2, .5, 'sine', 50);
        break;
      case 'clang':
        [523, 1210, 1790, 2630].forEach((f, i) => T(f * r(.97, 1.03), t, .5 - i * .08, .13, 'triangle'));
        N(t, .05, .4, 'highpass', 3000);
        break;
      case 'thunk':
        N(t, .06, .4, 'lowpass', 1400);
        T(r(150, 200), t, .1, .35, 'triangle', 80);
        break;
      case 'quiet':
        N(t, 1.7, .16, 'bandpass', 900, 2.5, 260, .3);
        [440, 554, 659].forEach((f, i) => T(f * .75, t + .15 + i * .12, 1.5, .05, 'sine', null, .2));
        break;
      case 'step':
        N(t, r(.07, .11), .1, 'lowpass', r(420, 700), 1);
        N(t + .02, .06, .035, 'highpass', 2600);
        break;
      case 'stone':
        N(t, .05, .12, 'lowpass', r(900, 1300));
        T(r(85, 110), t, .06, .1, 'sine', 60);
        break;
      case 'wood':
        N(t, .05, .08, 'lowpass', 800);
        T(r(120, 160), t, .1, .16, 'triangle', 75);
        break;
      case 'groan': {
        const f = r(80, 125),
          s = T(f, t, 1.5, .16, 'sawtooth', f * .72, .25);
        N(t, 1.4, .13, 'bandpass', r(380, 620), 5, 280, .3);
        break;
      }
      case 'snarl':
        T(r(105, 140), t, .45, .22, 'sawtooth', 62, .04);
        N(t, .5, .28, 'bandpass', 750, 2, 380, .05);
        break;
      case 'whisper':
        for (let i = 0; i < 5; i++) N(t + i * r(.1, .16), r(.08, .2), .12, 'bandpass', r(1500, 4200), 5, r(1200,
          3600), .03);
        break;
      case 'swing':
        N(t, .28, .3, 'bandpass', 500, 1.5, 1700, .1);
        break;
      case 'hurt':
        T(150, t, .3, .5, 'sine', 48);
        N(t, .16, .4, 'lowpass', 700);
        break;
      case 'cast':
        T(300, t, .8, .12, 'sine', 900, .3);
        T(303, t, .8, .1, 'triangle', 880, .3);
        N(t, .8, .1, 'bandpass', 1500, 4, 4000, .3);
        break;
      case 'pop':
        T(900, t, .4, .16, 'sine', 300);
        N(t, .3, .16, 'highpass', 2500);
        break;
      case 'page':
        for (let i = 0; i < 3; i++) N(t + i * .07, .12, .12, 'bandpass', r(2500, 4500), 1, null, .03);
        break;
      case 'take':
        [523, 784, 1046].forEach((f, i) => T(f, t + i * .07, .9, .09, 'sine'));
        break;
      case 'door':
        for (let i = 0; i < 9; i++) T(r(70, 100) + i * 3, t + i * .13 + r(0, .05), .16, .12, 'sawtooth', r(55, 80));
        N(t, 1.6, .12, 'lowpass', 320, 1, null, .4);
        T(55, t + 1.45, .4, .5, 'sine', 38);
        break;
      case 'gate':
        for (let i = 0; i < 14; i++) N(t + i * .13, .06, .2, 'bandpass', r(800, 1600), 5);
        T(48, t + 1.8, .7, .8, 'sine', 32);
        N(t + 1.8, .4, .5, 'lowpass', 260);
        break;
      case 'chain':
        for (let i = 0; i < 7; i++) N(t + i * r(.04, .08), .05, .28, 'bandpass', r(2500, 5200), 9);
        T(1400, t, .25, .1, 'triangle', 900);
        break;
      case 'splash':
        N(t, .7, .4, 'lowpass', 1200, 1, 300, .02);
        break;
      case 'light':
        N(t, .6, .3, 'bandpass', 400, 1, 1400, .08);
        break;
      case 'thunder':
        N(t, 3.8, 1.0, 'lowpass', 240, 1, 55, .06);
        N(t, .5, .35, 'lowpass', 1500, 1, 200);
        break;
      case 'shake':
        T(36, t, 1.6, .9, 'sine', 24, .1);
        N(t, 1.5, .5, 'lowpass', 150, 1, 60, .1);
        break;
      case 'heart':
        T(56, t, .16, .55, 'sine', 40);
        T(50, t + .24, .18, .4, 'sine', 36);
        break;
      case 'moth':
        for (let i = 0; i < 5; i++) N(t + i * .045, .03, .02, 'bandpass', 3000, 2);
        break;
      case 'no':
        T(180, t, .2, .16, 'triangle', 140);
        T(135, t + .14, .3, .16, 'triangle', 110);
        break;
      case 'owl':
        [
          [0, .35],
          [.5, .14],
          [.7, .5]
        ].forEach(([d, l]) => T(392, t + d, l, .07, 'sine', 360, .05));
        break;
      case 'raven':
        for (let i = 0; i < 3; i++) {
          T(r(420, 480), t + i * .3, .2, .06, 'sawtooth', 330, .02);
          N(t + i * .3, .2, .1, 'bandpass', 1400, 4, 1000, .02);
        }
        break;
      case 'drip':
        T(r(1100, 1900), t, .09, .06, 'sine', r(2200, 2800));
        break;
      case 'creak':
        for (let i = 0; i < 6; i++) T(r(180, 260), t + i * .07, .08, .025, 'sawtooth', r(150, 200));
        break;
      case 'keeper':
        T(62, t, 2.4, .35, 'sawtooth', 52, .3);
        T(93, t, 2.2, .16, 'triangle', 78, .3);
        this.bell(131, .35, 4, pos, .9);
        break;
      case 'break':
        T(70, t, 1.2, .8, 'sine', 30);
        N(t, .9, .7, 'lowpass', 2200, 1, 120);
        [311, 466, 739].forEach(f => T(f, t, 1.6, .18, 'triangle', f * .9));
        break;
    }
  },
  speak(who) {
    if (!this.on || this.muted) return;
    const t = this.c.currentTime,
      V = {
        Keeper: [62, 'sawtooth', .10, 3],
        Linnet: [330, 'triangle', .045, 1],
        Aldous: [118, 'sawtooth', .035, 1]
      } [who];
    if (!V) return;
    const o = this.out(1, null, who === 'Keeper' ? .9 : .4),
      n = 4 + Math.random() * 3 | 0;
    for (let i = 0; i < n; i++) {
      const f = V[0] * (1 + (Math.random() - .5) * .22),
        d = .1 * V[3] * (.7 + Math.random() * .5);
      this.noise(o, t + i * d * 1.25, d, V[2] * 1.5, 'bandpass', 600 + Math.random() * 1200, 5, null, d * .3);
      this.tone(o, f, t + i * d * 1.25, d, V[2], V[1], f * .93, d * .25);
    }
  },
  // the lullaby: a low note, the highest, then two steps down
  TUNE: [220, 329.63, 293.66, 261.63],
  hum(rep = 1, g = .12) {
    if (!this.on) return;
    const o = this.out(1, null, .9),
      t0 = this.c.currentTime + .1;
    for (let r = 0; r < rep; r++)[...this.TUNE, 246.94, 261.63, 220].forEach((f, i) => {
      const t = t0 + r * 6 + i * .75 + (i > 3 ? .4 : 0),
        s = this.tone(o, f * 2, t, i === 6 ? 2 : 1, g, 'sine', null, .14),
        v = this.c.createOscillator(),
        vg = this.c.createGain();
      v.frequency.value = 5.2;
      vg.gain.value = 5;
      v.connect(vg);
      vg.connect(s.frequency);
      v.start(t);
      v.stop(t + 2.2);
      this.tone(o, f * 4, t, .9, g * .14, 'sine', null, .15);
    });
  },
  ambience(kind) {
    this.wantAmb = kind;
    if (!this.on) return;
    for (const s of this.ambN || []) try {
      s.g.gain.setTargetAtTime(0, this.c.currentTime, .8);
      s.s.stop(this.c.currentTime + 4);
    } catch (e) {}
    this.timers.forEach(clearTimeout);
    this.timers = [];
    this.ambN = [];
    const c = this.c,
      A = {
        forest: [
          [260, .5, .16, .07],
          [900, .8, .035, .13]
        ],
        mere: [
          [190, .6, .16, .05],
          [600, 2, .04, .2]
        ],
        castle: [
          [150, .7, .18, .04]
        ],
        crypt: [
          [95, .8, .26, .03]
        ],
        storm: [
          [380, .5, .30, .11],
          [2600, .4, .09, .3]
        ]
      } [kind] || [];
    for (const [f, q, g, lf] of A) {
      const s = c.createBufferSource(),
        b = c.createBiquadFilter(),
        a = c.createGain(),
        l = c.createOscillator(),
        lg = c.createGain();
      s.buffer = this.nb;
      s.loop = true;
      b.type = 'bandpass';
      b.frequency.value = f;
      b.Q.value = q;
      a.gain.setValueAtTime(0, c.currentTime);
      a.gain.linearRampToValueAtTime(g, c.currentTime + 3);
      l.frequency.value = lf;
      lg.gain.value = f * .45;
      l.connect(lg);
      lg.connect(b.frequency);
      s.connect(b);
      b.connect(a);
      a.connect(this.amb);
      s.start();
      l.start();
      this.ambN.push({
        s,
        g: a
      });
    }
    const E = {
      forest: ['owl', 'creak', 'owl', 'raven', 'whisper'],
      mere: ['drip', 'creak', 'splash', 'raven', 'whisper'],
      castle: ['creak', 'drip', 'whisper'],
      crypt: ['drip', 'drip', 'drip', 'whisper'],
      storm: ['thunder']
    } [kind];
    const go = () => {
      if (E && !document.hidden) {
        const a = Math.random() * TAU,
          d = 8 + Math.random() * 16,
          n = E[Math.random() * E.length | 0];
        this.play(n, n === 'thunder' ? null : {
          x: this.listener.x + Math.cos(a) * d,
          z: this.listener.z + Math.sin(a) * d
        }, n === 'splash' ? .25 : n === 'thunder' ? .4 : .8);
      }
      this.timers.push(setTimeout(go, 4500 + Math.random() * 9000));
    };
    if (E) this.timers.push(setTimeout(go, 5000));
  },
  music() { // slow chords, sparse plucks, and a drum that grows with tension
    const c = this.c,
      CH = {
        calm: [
          [110, 164.8, 220, 261.6],
          [87.3, 130.8, 174.6, 261.6],
          [98, 146.8, 196, 246.9],
          [82.4, 123.5, 164.8, 246.9]
        ],
        dread: [
          [73.4, 110, 146.8, 155.6],
          [69.3, 103.8, 138.6, 164.8],
          [73.4, 110, 174.6, 220],
          [65.4, 98, 130.8, 155.6]
        ],
        hope: [
          [110, 164.8, 220, 277.2],
          [146.8, 220, 293.7, 370],
          [130.8, 196, 261.6, 329.6],
          [98, 146.8, 196, 293.7]
        ]
      };
    let bar = 0,
      next = c.currentTime + .5,
      beat = c.currentTime + .5,
      bi = 0;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 520;
    f.connect(this.mus);
    setInterval(() => {
      if (document.hidden || c.state !== 'running') {
        next = beat = Math.max(next, c.currentTime + .2);
        return;
      }
      const M = CH[this.mood];
      while (next < c.currentTime + .6) {
        if (M) {
          const ch = M[bar % 4];
          f.frequency.setTargetAtTime(this.mood === 'hope' ? 900 : 380 + this.tension * 500, next, 2);
          ch.forEach((h, i) => {
            for (const dt of [-3, 4]) {
              const o = c.createOscillator(),
                g = c.createGain();
              o.type = i < 2 ? 'sawtooth' : 'triangle';
              o.frequency.value = h;
              o.detune.value = dt * 1.6;
              g.gain.setValueAtTime(0, next);
              g.gain.linearRampToValueAtTime(.05, next + 2.8);
              g.gain.linearRampToValueAtTime(0, next + 8.6);
              o.connect(g);
              g.connect(f);
              o.start(next);
              o.stop(next + 8.8);
            }
          });
          if (Math.random() < .75) {
            const T = [...this.TUNE, 246.94, 261.63, 220],
              n = 2 + Math.random() * 4 | 0,
              s = Math.random() < .4 ? 0 : Math.random() * 3 | 0;
            for (let i = 0; i < n; i++) {
              const t = next + 1 + i * .82;
              this.tone(this.mus, T[(s + i) % 7] * (this.mood === 'dread' ? .945 : 1), t, 2.2, .11, 'triangle',
                null, .004);
              this.tone(this.mus, T[(s + i) % 7] * 2, t, 1.1, .03, 'sine');
            }
          }
        }
        bar++;
        next += 7;
      }
      while (beat < c.currentTime + .3) {
        const k = this.tension;
        if (k > .25) {
          const a = [1, 0, .4, 0, .7, .3, 0, .5][bi % 8] * k;
          if (a) {
            this.tone(this.mus, 74, beat, .34, a * .95, 'sine', 38, .004);
            this.noise(this.mus, beat, .06, a * .22, 'lowpass', 500);
          }
          if (k > .6 && bi % 4 === 2) this.noise(this.mus, beat, .05, .07, 'highpass', 5000);
        }
        bi++;
        beat += .29;
      }
    }, 120);
  }
};
