'use strict';
// Game loop, input, player, enemies, script system, HUD and menus. Levels live in levels.js.
const TUNE = {
  walk: 3.5,
  run: 4.8,
  reload: .85,
  boltSpeed: 62, // player
  hp: 100,
  regenWait: 3.5,
  regen: 16,
  enemyDamage: .8, // survival (raise enemyDamage for a harder game)
  enemySpeed: 1,
  lunge: 4.4, // a hound's speed as it springs. Keep it below run, so running away works
  attackers: 2, // enemies: speed multiplier, how many may strike at once
  patience: 35, // seconds after which the story moves on even mid-fight
  straggler: 8, // seconds before enemies who cannot reach you give up
  assistTouch: .085,
  assistMouse: .03, // aim help, radians
  look: .0023,
  lookTouch: .004, // look sensitivity
  stickYaw: 2.3,
  stickPitch: 1.2, // aiming stick at full tilt, radians a second
  stickCurve: 2.2 // higher = slower aim near the middle of the stick
};
const $ = s => document.querySelector(s),
  SAVE = 'lasttoll',
  isTouch = matchMedia('(pointer:coarse)').matches || 'ontouchstart' in window && !matchMedia('(pointer:fine)').matches;
const CALM = matchMedia('(prefers-reduced-motion: reduce)').matches ? .3 : 1; // softer shaking and lightning if the device asks for less motion
const segD = (p, q, a, b) => { // closest distance between segments pq and ab; returns [dist, s on pq]
  const d1 = v3.sub(q, p),
    d2 = v3.sub(b, a),
    r = v3.sub(p, a),
    A = v3.dot(d1, d1),
    E = v3.dot(d2, d2) || 1e-9,
    F = v3.dot(d2, r),
    C = v3.dot(d1, r),
    B = v3.dot(d1, d2),
    D = A * E - B * B;
  let s = D > 1e-9 ? clamp((B * F - C * E) / D) : 0,
    t = (B * s + F) / E;
  if (t < 0) {
    t = 0;
    s = clamp(-C / A);
  } else if (t > 1) {
    t = 1;
    s = clamp((B - C) / A);
  }
  return [hyp(...v3.sub(v3.add(p, d1, s), v3.add(a, d2, t))), s];
};
const G = {
  mode: 'title',
  t: 0,
  ch: 0,
  actors: [],
  bolts: [],
  orbs: [],
  fx: [],
  co: [],
  uses: [],
  shoots: [],
  anims: [],
  notes: [],
  subs: [],
  goal: null,
  shots: 0,
  set: {
    sens: 1,
    vol: .8,
    mute: false,
    q: 2,
    inv: false,
    bright: 1.1,
    tap: true,
    left: false,
    swipe: false, // touch: drag to look, with no aiming stick
    guide: true
  },
  save: {
    ch: 0,
    shots: 0,
    max: 0,
    notes: []
  },
  keys: {},
  mv: [0, 0],
  look: [0, 0],
  lk: [0, 0], // aiming stick
  fire: false,
  zoom: false,
  zk: 0,
  p: {
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    pit: 0,
    vx: 0,
    vz: 0,
    hp: 100,
    hurtT: 9,
    bob: 0,
    armed: false,
    rl: 1,
    kick: 0,
    cp: null
  },

  // ---------- setup
  // Saved data may be blocked by the browser, damaged, or from an older version: keep only values that make sense.
  // Returns the raw saved text, or null when there is none.
  loadSave() {
    let text = null, data = {};
    try {
      text = localStorage.getItem(SAVE);
      data = JSON.parse(text) || {};
    } catch (e) {}
    const set = data.set || {}, save = data.save || {}, last = STORY.cards.length - 1;
    const num = (v, lo, hi, or) => Number.isFinite(v) ? clamp(v, lo, hi) : or;
    for (const k of ['mute', 'inv', 'tap', 'left', 'swipe', 'guide'])
      if (typeof set[k] === 'boolean') this.set[k] = set[k];
    this.set.sens = num(set.sens, .4, 2.2, this.set.sens);
    this.set.vol = num(set.vol, 0, 1, this.set.vol);
    this.set.bright = num(set.bright, .7, 1.8, this.set.bright);
    this.set.q = Math.round(num(set.q, 0, 2, this.set.q));
    this.save = {
      ch: Math.round(num(save.ch, 0, last, 0)),
      max: Math.round(num(save.max, 0, last, 0)),
      shots: num(save.shots, 0, 1e9, 0),
      notes: Array.isArray(save.notes) ? save.notes.filter(k => Object.hasOwn(STORY.notes, k)) : [],
      done: save.done ? 1 : 0
    };
    return text;
  },
  // Phones can take the graphics away from a page in the background. Progress is saved per chapter, so offer a reload.
  contextLost(e) {
    e.preventDefault();
    this.manual = this.noContext = true;
    this.unlock();
    if (AU.on) AU.c.suspend();
    const box = $('#err');
    box.classList.remove('hide');
    box.textContent = 'The browser took the graphics away. Your progress is saved from the start of this chapter.';
    this.btn(box, 'Reload', () => location.reload(), 'b');
  },
  init() {
    const saved = this.loadSave();
    if (isTouch) document.body.classList.add('touch');
    document.body.classList.toggle('left', this.set.left);
    document.body.classList.toggle('swipe', !!this.set.swipe);
    const tab = () => document.body.classList.toggle('tablet', Math.min(innerWidth, innerHeight) >= 600);
    tab();
    addEventListener('resize', tab);
    if (isTouch && saved === null) this.set.q = 1;
    try {
      this.R = new Renderer($('#c'));
      this.R.setQuality(this.set.q);
    } catch (e) {
      console.error(e);
      $('#err').classList.remove('hide');
      $('#err').textContent = 'This game needs WebGL 2, which this browser did not provide. ' + e.message;
      return;
    }
    $('#c').addEventListener('webglcontextlost', e => this.contextLost(e));
    AU.vol = this.set.vol;
    AU.muted = this.set.mute;
    this.bow = meshFor(this.R, 'bow', g => BUILD.bow(g));
    this.bowP = new Pose(20);
    this.boltM = this.R.mesh((() => {
      const g = new Geo(64);
      tube(g, [0, 0, .3], [0, 0, -.3], .012, .012, 5, {
        m: 2,
        em: .2
      });
      tube(g, [0, 0, -.3], [0, 0, -.4], .02, .002, 5, {
        m: 17,
        em: 2,
        col: rgb(.6, .8, 1)
      });
      return g;
    })());
    this.input();
    this.titleScreen();
    addEventListener('resize', () => this.R.resize());
    let last = performance.now();
    this.ft = 16;
    const loop = n => {
      requestAnimationFrame(loop);
      const raw = n - last;
      last = n;
      if (this.manual) return;
      const dt = Math.min(.05, raw / 1000);
      if (raw < 200) this.adapt(raw);
      this.frame(dt);
    };
    requestAnimationFrame(loop);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        if (this.mode === 'play') this.pause();
        AU.on && AU.c.suspend();
      } else if (AU.on && !this.noContext) AU.c.resume();
    });
  },
  store() {
    this.save.notes = this.notes;
    try {
      localStorage.setItem(SAVE, JSON.stringify({
        set: this.set,
        save: this.save
      }));
    } catch (e) {}
  },
  adapt(ms) { // lower the render scale when frames are slow; undo it if that did not help (e.g. a 50 Hz screen)
    this.ft = lerp(this.ft, ms, .04);
    this.adT = (this.adT || 0) + ms;
    if (this.adT < 1600 || this.mode === 'card') return;
    const R = this.R,
      set = s => {
        R.scale = s;
        R.resize();
        this.adT = 0;
      },
      now = performance.now();
    if (this.adWas) {
      const w = this.adWas;
      this.adWas = null;
      if (this.ft > w.ft * .95) {
        this.adHold = now + 45000;
        this.adOK = w.ft * 1.08;
        set(w.s);
        return;
      }
    }
    if (this.ft > Math.max(19.5, this.adOK || 0) && R.scale > .5) {
      this.adWas = {
        ft: this.ft,
        s: R.scale
      };
      this.adCap = R.scale - .04;
      set(Math.max(.5, R.scale - .12));
    } else if (this.ft < 17.4 && R.scale < Math.min(1, this.adCap || 1) && this.adT > 9000) set(Math.min(1, R.scale +
      .05));
  },

  // ---------- input
  input() {
    const c = $('#hud'),
      cv = $('#c'),
      P = {};
    let stick = null,
      aimer = null;
    const st = $('#stick'),
      nub = st.firstChild,
      fb = $('#bFire'),
      as = $('#aimStick'),
      asNub = as.firstChild;
    const side = x => (this.set.left ? innerWidth - x : x) < innerWidth * .45,
      rad = () => document.body.classList.contains('tablet') ? 62 : 48;
    const down = e => {
      if (this.mode !== 'play') return;
      if (e.pointerType === 'mouse') {
        if (document.pointerLockElement !== cv && cv.requestPointerLock) {
          try {
            const r = cv.requestPointerLock();
            r && r.catch && r.catch(() => {});
          } catch (x) {}
          if (!this.lockTried) {
            this.lockTried = true;
            return;
          }
        }
        if (e.button === 2) this.zoom = true;
        else this.fire = true;
        P[e.pointerId] = {
          x: e.clientX,
          y: e.clientY,
          k: 'm'
        };
        return;
      }
      e.preventDefault();
      if (side(e.clientX) && stick === null) {
        stick = e.pointerId;
        const r = st.offsetWidth / 2 || 60;
        st.classList.add('on');
        P[e.pointerId] = {
          x: e.clientX,
          y: e.clientY,
          k: 's',
          x0: e.clientX,
          y0: e.clientY,
          t: performance.now()
        };
        st.style.left = e.clientX - r + 'px';
        st.style.right = 'auto';
        st.style.bottom = innerHeight - e.clientY - r + 'px';
      } else {
        const q = P[e.pointerId] = {
          x: e.clientX,
          y: e.clientY,
          k: 'l',
          x0: e.clientX,
          y0: e.clientY,
          t: performance.now(),
          d: 0
        };
        if (!this.set.swipe && !side(e.clientX) && aimer === null) {
          // the aiming stick, like the moving one, sits wherever the thumb lands
          aimer = e.pointerId;
          q.k = 'a';
          const r = as.offsetWidth / 2 || 60;
          as.classList.add('on');
          as.style.left = e.clientX - r + 'px';
          as.style.right = 'auto';
          as.style.bottom = innerHeight - e.clientY - r + 'px';
        }
      }
    };
    const move = e => {
      if (e.pointerType === 'mouse') {
        if (document.pointerLockElement === cv) {
          this.look[0] += e.movementX * TUNE.look;
          this.look[1] += e.movementY * TUNE.look;
        } else if (P[e.pointerId]) {
          const q = P[e.pointerId];
          this.look[0] += (e.clientX - q.x) * TUNE.look * 1.6;
          this.look[1] += (e.clientY - q.y) * TUNE.look * 1.6;
          q.x = e.clientX;
          q.y = e.clientY;
        }
        return;
      }
      const q = P[e.pointerId];
      if (!q) return;
      const dx = e.clientX - q.x,
        dy = e.clientY - q.y;
      if (q.k === 's') {
        const l = hyp(dx, dy),
          m = rad(),
          k = l > m ? m / l : 1;
        if (l > m * 1.25) {
          q.x += dx * (1 - m * 1.25 / l);
          q.y += dy * (1 - m * 1.25 / l);
          const r = st.offsetWidth / 2;
          st.style.left = q.x - r + 'px';
          st.style.bottom = innerHeight - q.y - r + 'px';
        }
        const u = clamp((Math.min(l, m) / m - .12) / .80);
        this.mv = l ? [dx / l * u, dy / l * u] : [0, 0];
        nub.style.transform = `translate(${dx * k}px,${dy * k}px)`;
      } else if (q.k === 'a') {
        const l = hyp(dx, dy),
          m = rad(),
          k = l > m ? m / l : 1,
          u = clamp((Math.min(l, m) / m - .1) / .9) ** TUNE.stickCurve; // gentle near the middle for fine aim
        this.lk = l ? [dx / l * u, dy / l * u] : [0, 0];
        asNub.style.transform = `translate(${dx * k}px,${dy * k}px)`;
      } else {
        const n = performance.now(),
          v = hyp(dx, dy) / Math.max(4, n - (q.lt || n - 16)),
          g = TUNE.lookTouch * (.8 + Math.min(1.1, v * .75));
        q.lt = n;
        this.look[0] += dx * g;
        this.look[1] += dy * g * .8;
        q.x = e.clientX;
        q.y = e.clientY;
        q.d += hyp(dx, dy);
      }
    };
    const up = e => {
      const q = P[e.pointerId];
      if (e.pointerType === 'mouse') {
        if (e.button === 2) this.zoom = false;
        else this.fire = false;
      }
      delete P[e.pointerId];
      if (!q) return;
      const quick = e.type === 'pointerup' && this.mode === 'play' && q.x0 !== undefined && performance.now() - q
        .t < 220 && hyp(e.clientX - q.x0, e.clientY - q.y0) < 10,
        r = quick && this.cur && $('#sub').getBoundingClientRect();
      if (r && e.clientX > r.left && e.clientX < r.right && e.clientY > r.top - 10 && e.clientY < r.bottom + 10)
        this.skipLine();
      else if (quick && (q.k === 'l' || q.k === 'a') && !q.f && this.set.tap) {
        if (this.cu) this.doUse();
        else this.tapFire = .25;
      }
      if (q.k === 's') {
        stick = null;
        st.classList.remove('on');
        this.mv = [0, 0];
        nub.style.transform = '';
        st.style.left = st.style.right = st.style.bottom = '';
      }
      if (q.k === 'a') {
        aimer = null;
        as.classList.remove('on');
        this.lk = [0, 0];
        asNub.style.transform = '';
        as.style.left = as.style.right = as.style.bottom = '';
      }
      if (q.f) {
        this.fire = false;
        fb.classList.remove('dn');
      }
    };
    cv.addEventListener('pointerdown', down);
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
    fb.addEventListener('pointerdown', e => {
      e.preventDefault();
      this.fire = true;
      fb.classList.add('dn');
      P[e.pointerId] = {
        x: e.clientX,
        y: e.clientY,
        k: 'l',
        f: 1,
        d: 9
      };
      if (fb.setPointerCapture) try {
        fb.releasePointerCapture(e.pointerId);
      } catch (x) {}
    });
    $('#bAim').addEventListener('pointerdown', e => {
      e.preventDefault();
      this.zoom = !this.zoom;
      e.currentTarget.classList.toggle('dn', this.zoom);
      P[e.pointerId] = {
        x: e.clientX,
        y: e.clientY,
        k: 'l',
        d: 99
      };
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch (x) {}
    });
    for (const n of ['gesturestart', 'gesturechange', 'dblclick']) document.addEventListener(n, e => e
    .preventDefault(), {
      passive: false
    });
    cv.addEventListener('touchstart', e => e.preventDefault(), {
      passive: false
    });
    $('#hud').addEventListener('touchstart', e => {
      if (!e.target.closest('#bPause')) e.preventDefault();
    }, {
      passive: false
    }); // no zoom, magnifier or text selection in Safari
    addEventListener('contextmenu', e => e.preventDefault());
    document.addEventListener('touchmove', e => {
      if (!e.target.closest('.paper,.pn,#end,#title')) e.preventDefault();
    }, {
      passive: false
    });
    addEventListener('keydown', e => {
      this.keys[e.code] = true;
      if (e.repeat) return;
      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (this.mode === 'play') this.pause();
        else if (this.mode === 'pause') this.resume();
        else if (this.mode === 'read') this.closeRead();
      } else if (this.mode === 'read' && ['KeyE', 'Space', 'Enter'].includes(e.code)) this.closeRead();
      else if (this.mode === 'play' && (e.code === 'KeyE' || e.code === 'KeyF')) {
        if (this.cu) this.doUse();
        else this.skipLine();
      } else if (this.mode === 'play' && e.code === 'Enter') this.skipLine();
      else if (this.mode === 'play' && e.code === 'KeyJ') {
        this.pause();
        this.menuNotes();
      } else if (this.mode === 'play' && e.code === 'KeyM') {
        this.set.mute = !this.set.mute;
        AU.setVol(this.set.vol, this.set.mute);
        this.store();
      }
      if (e.code === 'Space') {
        if (this.mode === 'play') this.fire = true;
        if (e.target === document.body) e.preventDefault();
      }
    });
    addEventListener('keyup', e => {
      this.keys[e.code] = false;
      if (e.code === 'Space') this.fire = false;
    });
    addEventListener('blur', () => {
      this.keys = {};
      this.fire = false;
    });
    document.addEventListener('pointerlockchange', () => {
      if (!document.pointerLockElement && this.mode === 'play' && !isTouch && !this.unlockOK) this.pause();
    });
    $('#bUse').addEventListener('pointerdown', e => {
      e.preventDefault();
      e.stopPropagation();
      this.doUse();
    });
    $('#bPause').addEventListener('click', () => this.pause());
    $('#read').addEventListener('click', () => this.closeRead());
  },
  lock() {
    if (!isTouch && !this.bot) {
      this.lockTried = true;
      try {
        const r = $('#c').requestPointerLock();
        r && r.catch && r.catch(() => {});
      } catch (e) {}
    }
  },
  unlock() {
    this.fire = false;
    this.zoom = false;
    this.tapFire = 0;
    $('#bAim').classList.remove('dn');
    this.keys = {};
    if (document.pointerLockElement) {
      this.unlockOK = true;
      document.exitPointerLock();
      setTimeout(() => this.unlockOK = false, 300);
    }
  },

  // ---------- screens
  show(id) {
    for (const s of ['title', 'ack', 'read', 'card', 'menu', 'choice', 'end']) $('#' + s).classList.toggle('hide', s !== id);
    $('#hud').classList.toggle('hide', !['choice', null].includes(id));
    $('#hud').classList.toggle('pick', id === 'choice');
  },
  btn(par, txt, fn, cls) {
    const b = document.createElement('button');
    b.textContent = txt;
    if (cls) b.className = cls;
    b.addEventListener('click', () => {
      AU.init();
      fn();
    });
    par.appendChild(b);
    return b;
  },
  titleScreen() {
    this.mode = 'title';
    this.notes = this.save.notes.slice();
    this.unlock();
    this.build(0);
    this.show('title');
    AU.mood = 'calm';
    const b = $('#tBtns');
    b.textContent = '';
    if (this.save.ch > 0 && !this.save.done) this.btn(b, 'Continue: ' + STORY.cards[this.save.ch].t, () => {
      this.shots = this.save.shots;
      this.notes = this.save.notes || [];
      this.chapter(this.save.ch);
    }, 'p');
    this.btn(b, this.save.ch > 0 ? 'New game' : 'Begin', () => {
      this.save = {
        ch: 0,
        shots: 0,
        max: this.save.max,
        notes: [],
        done: 0
      };
      this.shots = 0;
      this.notes = [];
      this.chapter(0);
    }, this.save.ch > 0 && !this.save.done ? '' : 'p');
    if (this.save.max > 0) this.btn(b, 'Chapters', () => {
      b.textContent = '';
      STORY.cards.slice(0, this.save.max + 1).forEach((c, i) => this.btn(b, c.n + '. ' + c.t, () => {
        this.shots = Math.max(this.save.shots, i * 60);
        this.notes = this.save.notes.slice(); // replaying a chapter keeps the journal
        this.save.done = 0;
        this.chapter(i);
      }));
      this.btn(b, 'Back', () => this.titleScreen());
    });
    this.btn(b, 'Settings', () => this.titleSettings());
    this.btn(b, 'Acknowledgements', () => this.show('ack'));
    $('#ack .b').onclick = () => this.show('title');
    $('#tHelp').textContent = isTouch ?
      'Left stick moves, right stick aims. Tap the right side or the big button to shoot.' :
      'WASD to move, mouse to look, click to fire. E to use or skip a line, Shift to run, right-click to aim.';
  },
  titleSettings() { // the pause menu's settings panel, opened from the title screen
    this.show('menu');
    $('#menu h2').textContent = 'Settings';
    const b = $('#mBtns');
    b.textContent = '';
    this.btn(b, 'Back', () => this.show('title'));
    this.menuSet();
  },
  chapter(n) {
    const C = STORY.cards[n],
      el = $('#card'),
      k = el.querySelector('.k'),
      b = el.querySelector('.b'),
      prev = n ? STORY.cards[n - 1].k : [];
    this.mode = 'card';
    this.unlock();
    this.show('card');
    AU.ambience('');
    AU.mood = 'none';
    AU.tension = 0;
    el.querySelector('.n').textContent = 'Chapter ' + C.n;
    el.querySelector('h1').textContent = C.t;
    k.textContent = '';
    b.classList.remove('on');
    b.textContent = n ? 'Go on' : 'Begin';
    const T = [],
      at = (t, f) => T.push(setTimeout(f, t));
    let t = 500;
    const rows = Math.max(C.k.length, prev.length);
    for (let i = 0; i < rows; i++) {
      const d = document.createElement('div'),
        a = prev[i],
        w = C.k[i] || '';
      d.textContent = (a ?? w) || ' ';
      k.appendChild(d);
      at(t, () => d.classList.add('on'));
      t += n ? 260 : 900;
      if (a !== undefined && a !== w) {
        const tt = 2600 + rows * 260 + i * 750;
        at(tt, () => d.classList.add('go'));
        at(tt + 1400, () => {
          d.textContent = w || ' ';
          d.classList.remove('go');
        });
        t = Math.max(t, tt + 1900);
      }
      if (n && a !== undefined && a !== w) this.lostLines = 1;
    }
    const T0 = Math.min(t + 300, 9000);
    setTimeout(() => {
      this.build(n);
      this.ready = true;
    }, 60);
    at(T0, () => b.classList.add('on'));
    at(900, () => {
      b.classList.add('on');
    });
    b.onclick = () => {
      if (!this.ready) return;
      AU.init();
      T.forEach(clearTimeout);
      this.start(n);
    };
  },
  start(n) {
    this.ch = n;
    this.ready = false;
    this.save.ch = n;
    this.save.max = Math.max(this.save.max || 0, n);
    this.save.shots = this.shots;
    this.store();
    this.mode = 'play';
    this.show(null);
    this.fade = 1;
    this.fadeTo = 0;
    this.lock();
    AU.ambience(this.L.amb);
    AU.mood = this.L.mood || 'calm';
    this.run(this.L.script(this, this.W));
  },
  pause() {
    this.mode = 'pause';
    $('#menu h2').textContent = 'Paused';
    this.unlock();
    this.show('menu');
    $('#mBody').textContent = '';
    const b = $('#mBtns');
    b.textContent = '';
    this.btn(b, 'Resume', () => this.resume(), 'p');
    this.btn(b, 'Journal', () => this.menuNotes());
    this.btn(b, 'Settings', () => this.menuSet());
    this.btn(b, 'Stuck? Go back to checkpoint', () => {
      const p = this.p;
      if (!this.ride) {
        [p.x, p.z, p.yaw] = p.cp;
        p.y = this.W.ground(p.x, p.z, 1e9);
      }
      this.resume();
    });
    if (this.ch < 4) this.btn(b, 'Skip to next chapter', () => this.chapter(this.ch + 1));
    this.btn(b, 'Quit to title', () => {
      this.store();
      AU.ambience('');
      this.titleScreen();
    });
  },
  resume() {
    this.mode = 'play';
    this.show(null);
    this.lock();
  },
  menuNotes() {
    const m = $('#mBody');
    m.textContent = '';
    const add = (t, f) => {
      const b = this.btn(m, t, f, 'nt');
      return b;
    };
    add('Linnet’s letter'.slice(0, this.ch < 3 ? 99 : 0) || 'The letter in your coat', () => this.read(null,
    'pause'));
    if (!this.notes.length) {
      const p = document.createElement('p');
      p.textContent = 'Notes you find are kept here.';
      m.appendChild(p);
    }
    this.notes.forEach(k => add(STORY.notes[k][0], () => this.read(k, 'pause')));
  },
  menuSet() {
    const m = $('#mBody'),
      S = this.set;
    m.innerHTML =
      `<label>Look speed<input id=s1 type=range min=.4 max=2.2 step=.1 value=${S.sens}></label><label>Volume<input id=s2 type=range min=0 max=1 step=.05 value=${S.vol}></label><label>Mute<input id=s3 type=checkbox ${S.mute ? 'checked' : ''}></label><label>Brightness<input id=s6 type=range min=.7 max=1.8 step=.05 value=${S.bright}></label><label>Invert up and down<input id=s4 type=checkbox ${S.inv ? 'checked' : ''}></label>${isTouch ? `<label>Tap right side to shoot<input id=s7 type=checkbox ${S.tap ? 'checked' : ''}></label><label>Aim by swiping instead of a stick<input id=s10 type=checkbox ${S.swipe ? 'checked' : ''}></label><label>Left-handed layout<input id=s8 type=checkbox ${S.left ? 'checked' : ''}></label>` : ''}<label>Guide arrow<input id=s9 type=checkbox ${S.guide ? 'checked' : ''}></label><label>Graphics<select id=s5><option value=0>Low</option><option value=1>Medium</option><option value=2>High</option></select></label>`;
    $('#s5').value = S.q;
    m.oninput = () => {
      S.sens = +$('#s1').value;
      S.vol = +$('#s2').value;
      S.mute = $('#s3').checked;
      S.inv = $('#s4').checked;
      S.bright = +$('#s6').value;
      S.guide = $('#s9').checked;
      if (isTouch) {
        S.tap = $('#s7').checked;
        S.left = $('#s8').checked;
        S.swipe = $('#s10').checked;
        document.body.classList.toggle('swipe', S.swipe);
        document.body.classList.toggle('left', S.left);
      }
      if (+$('#s5').value !== S.q) {
        S.q = +$('#s5').value;
        this.R.scale = 1;
        this.adCap = 1;
        this.R.setQuality(S.q);
      }
      AU.setVol(S.vol, S.mute);
      this.store();
    };
  },
  read(k, back = 'play') {
    const N = k ? STORY.notes[k] : ['A letter, folded small', STORY.letter[this.ch]];
    if (k && !this.notes.includes(k)) this.notes.push(k);
    this.back = back;
    this.mode = 'read';
    this.unlock();
    this.show('read');
    $('#read h2').textContent = N[0];
    const p = $('#read p');
    p.textContent = '';
    N[1].split(/(~+(?: ~+)*)/).forEach(s => {
      if (s[0] === '~') {
        const e = document.createElement('s');
        e.textContent = s.replace(/~/g, 'n');
        p.appendChild(e);
      } else p.appendChild(document.createTextNode(s));
    });
    const pa = $('#read .paper');
    pa.scrollTop = 0;
    $('#read small').textContent = (pa.scrollHeight > pa.clientHeight + 6 ? 'Scroll to read on. ' : '') + (isTouch ?
      'Tap to close' : 'Click or press E to close');
    AU.play('page');
    this.words = (this.words || 0) + N[1].split(/\s+/).length;
    this.readT = performance.now();
  },
  closeRead() {
    if (!this.bot && performance.now() - this.readT < 350) return;
    AU.play('page');
    if (this.back === 'pause') {
      this.pause();
      this.menuNotes();
    } else {
      this.mode = 'play';
      this.show(null);
      this.lock();
    }
  },
  choose(opts) {
    this.mode = 'choice';
    this.picked = -1;
    this.unlock();
    this.show('choice');
    const c = $('#choice');
    c.textContent = '';
    opts.forEach((o, i) => this.btn(c, o, () => {
      this.picked = i;
      this.mode = 'play';
      this.show(null);
      this.lock();
    }, 'b'));
    return () => this.picked >= 0;
  },
  ending(title, paras, lost) {
    this.mode = 'end';
    this.save.done = 1;
    this.store();
    this.unlock();
    this.show('end');
    AU.tension = 0;
    const e = $('#end');
    e.textContent = '';
    const add = (t, x, c) => {
      const d = document.createElement(t);
      d.textContent = x;
      if (c) d.className = c;
      e.appendChild(d);
    };
    add('h1', title);
    paras.forEach(p => add('p', p));
    add('p',
      `You loosed ${this.shots} bolts. You found ${this.notes.length} of ${Object.keys(STORY.notes).length} writings.`
      );
    if (lost) {
      add('p', lost);
      add('p', STORY.lost.slice(0, clamp(Math.floor(this.shots / 12), 3, 15)).join(' · '), 'l');
    }
    this.btn(e, 'The end', () => this.titleScreen(), 'b');
  },

  // ---------- level lifecycle
  build(n) {
    if (this.W) this.W.dispose();
    for (const k of ['actors', 'bolts', 'orbs', 'fx', 'co', 'uses', 'shoots', 'anims', 'subs']) this[k] = [];
    this.goal = null;
    this.ride = null;
    this.hintD = null;
    this.boss = null;
    this.foes = null;
    this.lastObj = '';
    this.sprint = false;
    this.ch = n;
    this.lightning = 0;
    this.shake = 0;
    this.weather = null;
    this.rot = null;
    this.cam = null;
    $('#boss').classList.remove('on');
    this.hold = this.frozen = this.noBow = this.dying = false;
    this.onShot = null;
    this.fadeC = [0, 0, 0];
    this.fight = false;
    $('#ammo b').textContent = '∞';
    $('#ammo small').textContent = 'bolts';
    $('#obj').firstChild.textContent = $('#obj').lastChild.textContent = '';
    this.subs = [];
    this.zoom = false;
    this.p.v = 0;
    this.sub(null);
    this.tip('');
    const W = this.W = new World(this.R, 11 + n * 7),
      L = this.L = LEVELS[n](this, W);
    Object.assign(this.p, {
      hp: TUNE.hp,
      vx: 0,
      vz: 0,
      pit: 0,
      armed: n > 0,
      rl: 1,
      kick: 0,
      hurtT: 9
    }, L.start);
    W.finish();
    W.navInit(...L.nav, L.inside);
    this.p.y = W.ground(this.p.x, this.p.z, 1e9);
    this.cp();
    this.env = JSON.parse(JSON.stringify(L.env));
    this.moth = {
      x: this.p.x,
      y: this.p.y + 2,
      z: this.p.z,
      a: 0
    };
    this.pf = new Float32Array(W.nav.w * W.nav.h).fill(1e9);
    this.pfT = 0;
    this.fade = 0;
    this.fadeTo = 0;
  },
  cp() {
    const p = this.p;
    p.cp = [p.x, p.z, p.yaw];
  },

  // ---------- script helpers (used by levels.js)
  run(gen) {
    this.co.push({
      g: gen,
      w: null
    });
  },
  * talk(lines, left) {
    this.chat(lines);
    yield() => !this.subs.length && !this.cur || !!(left && left());
  },
  chat(lines) {
    for (const [w, s] of lines) this.say(w, s);
  },
  skipLine() {
    if (this.cur) {
      this.sub(null);
      this.subGap = .06;
    }
  },
  say(who, txt) {
    this.subs.push([who, txt]);
    this.words = (this.words || 0);
  },
  sub(q) {
    const e = $('#sub');
    this.cur = q;
    if (!q) {
      e.classList.remove('on');
      return;
    }
    e.textContent = '';
    if (q[0]) {
      const b = document.createElement('b');
      b.textContent = q[0] + ':';
      e.appendChild(b);
      AU.speak(q[0]);
    }
    e.appendChild(document.createTextNode(q[1]));
    e.classList.add('on');
    this.subT = (1.4 + q[1].length * .050) * (this.subs.length > 3 ? .75 : 1);
  },
  tip(s, t = 7) {
    const e = $('#tip');
    this.tipT = s ? t : 0;
    if (s) e.textContent = s;
    e.classList.toggle('on', !!s);
  },
  obj(s, big) {
    if (s) this.lastObj = s;
    this.idle = 0;
    this.bestD = 1e9;
    const e = $('#obj');
    if (big !== undefined) e.firstChild.textContent = big;
    e.lastChild.textContent = s;
    if (s) AU.play('moth');
  },
  goalY() {
    const g = this.goal;
    return g.k === 'use' ? g.hy - 1.1 : g.k === 'shoot' ? undefined : g.y;
  },
  go(x, z, o = {}) {
    this.goal = {
      x,
      z,
      y: this.W.ground(x, z, o.y ?? 1e9),
      k: 'go',
      ...o
    };
    this.idle = 0;
    this.bestD = 1e9;
    this.hintD = this.W.flow(x, z, 1e9, null, this.goalY());
    return this.goal;
  },
  near(x, z, r = 3) {
    return hyp(this.p.x - x, this.p.z - z) < r;
  },
  passed(x, z) {
    const f = this.L.prog;
    return !!f && f(this.p.x, this.p.z) >= f(x, z);
  },
  use(x, y, z, label, fn, o = {}) {
    const u = {
      x,
      y,
      z,
      r: 2.3,
      label,
      fn,
      on: true,
      ...o
    };
    this.uses.push(u);
    return u;
  },
  note(x, y, z, k) {
    const u = this.use(x, y, z, 'Read', () => {
      this.read(k);
    }, {
      glow: 1,
      r: 2.1
    });
    return u;
  },
  shoot(x, y, z, r, fn, o = {}) {
    const s = {
      x,
      y,
      z,
      r,
      hit: fn,
      on: true,
      ...o
    };
    this.shoots.push(s);
    return s;
  },
  foe(kind, x, z, o = {}) {
    const y = this.W.ground(x, z, 1e9),
      a = new Actor(this.R, kind, x, y, z, o.yaw ?? Math.atan2(x - this.p.x, z - this.p.z), {
        sx: x,
        sz: z,
        wake: 15,
        ...o
      });
    this.actors.push(a);
    return a;
  },
  wave(l, awake = true) {
    return l.map(([k, x, z, o]) => {
      const a = this.foe(k, x, z, o);
      if (awake) this.alert(a);
      return a;
    });
  },
  hush() {
    this.rest(this.actors.filter(a => a.st !== 'npc'));
    this.orbs = [];
    this.foes = null;
  },
  /* nobody follows you into a story scene */ rest(l) {
    for (const a of l)
      if (!a.out && a.st !== 'down') {
        a.hp = 0;
        a.st = 'down';
        a.dt = 0;
      }
  },
  // Is this group dealt with? Also true when the player has run past them, or nobody has been near for a while, so the story never waits on a straggler.
  clear(l) {
    const L = l.filter(a => !a.out && a.st !== 'down'),
      p = this.p,
      pr = this.L.prog;
    if (!L.length) return true;
    if (!l.on) {
      l.on = 1;
      l.t0 = this.t;
      L.forEach(a => this.alert(a));
      l.end = pr ? Math.max(...l.map(a => pr(a.sx, a.sz))) + 5 : 0;
    }
    this.foes = L;
    this.foesT = this.t;
    const dt = Math.min(.2, this.t - (l.last ?? this.t));
    l.last = this.t;
    l.q = L.some(a => {
      const d = hyp(a.x - p.x, a.z - p.z);
      return d < 7 || d < 17 && a.los;
    }) ? 0 : (l.q || 0) + dt;
    const at = pr ? pr(p.x, p.z) : 0;
    if (pr && pr.at && this.goal && this.goal.k === 'go' && this.near(this.goal.x, this.goal.z, 6)) {
      let s = Math.max(at, l.end) + 14;
      const ok = () => {
        const c = this.W.cell(...pr.at(s));
        return c >= 0 && this.pf[c] < 1e8;
      };
      while (s > at + 3 && !ok()) s -= 2;
      if (s > at + 3) this.go(...pr.at(s));
    } // meanwhile, point onward
    if (pr && at > l.end + 12 || !l.must && this.t - l.t0 > TUNE.patience) return true;
    if (l.q > TUNE.straggler || pr && pr(p.x, p.z) > l.end && L.every(a => hyp(a.x - p.x, a.z - p.z) > 8)) {
      this.rest(L);
      return true;
    }
    return false;
  },
  alert(a) {
    if (a.st === 'idle') {
      a.st = 'chase';
      a.sit = 0;
      a.cd = 1;
      AU.play(a.kind === 'hound' ? 'snarl' : a.kind === 'wraith' ? 'whisper' : 'groan', a, .8);
    }
  },
  anim(d, f, done) {
    this.anims.push({
      t: 0,
      d,
      f,
      done
    });
    f(0);
  },
  nav(x0, z0, x1, z1) {
    this.W.navUpd(x0, z0, x1, z1);
    if (this.goal) this.hintD = this.W.flow(this.goal.x, this.goal.z, 1e9, null, this.goalY());
    this.pfT = 0;
  },
  burst(x, y, z, n, c, o = {}) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU,
        u = Math.random() * 2 - 1,
        s = (o.s || 2) * Math.random();
      this.fx.push({
        x,
        y,
        z,
        vx: Math.cos(a) * s,
        vy: u * s + (o.up || .6),
        vz: Math.sin(a) * s,
        t: 0,
        d: (o.d || 1.2) * (.5 + Math.random()),
        sz: (o.z || .05) * (.5 + Math.random()),
        c,
        k: o.k || 0,
        g: o.g ?? -.4,
        a: o.a ?? 1,
        add: o.add ?? 1
      });
    }
  },
  lose() {
    const e = $('#lost');
    e.textContent = 'You forget ' + STORY.lost[(this.lostI = (this.lostI ?? -1) + 1) % STORY.lost.length] + '.';
    e.classList.remove('on');
    void e.offsetWidth;
    e.classList.add('on');
  },
  bossBar(name, v) {
    const e = $('#boss');
    e.classList.toggle('on', name !== null);
    if (name !== null) {
      e.firstChild.textContent = name;
      e.querySelector('b').style.width = v * 100 + '%';
    }
  },

  // ---------- simulation
  step(dt) {
    this.t += dt;
    const p = this.p,
      W = this.W;
    for (let i = this.anims.length - 1; i >= 0; i--) {
      const a = this.anims[i];
      a.t += dt;
      a.f(clamp(a.t / a.d));
      if (a.t >= a.d) {
        this.anims.splice(i, 1);
        a.done && a.done();
      }
    }
    for (let i = this.co.length - 1; i >= 0; i--) {
      const c = this.co[i];
      if (typeof c.w === 'number') {
        c.w -= dt;
        if (c.w > 0) continue;
      } else if (typeof c.w === 'function' && !c.w()) continue;
      const r = c.g.next();
      if (r.done) this.co.splice(this.co.indexOf(c), 1);
      else {
        if (this.bot && this.t - (c.t0 ?? this.t) > 15)(this.waits = this.waits || []).push([Math.round(this.t - c
          .t0), this.lastObj, String(c.w).slice(0, 70)
        ]);
        c.t0 = this.t;
        c.w = r.value ?? 0;
      }
      if (this.mode !== 'play') break;
    }
    if (this.cur) {
      this.subT -= dt;
      if (this.subT <= 0) {
        this.sub(null);
        this.subGap = .25;
      }
    } else if (this.subs.length && (this.subGap = (this.subGap || 0) - dt) <= 0) this.sub(this.subs.shift());
    if (this.tipT > 0 && (this.tipT -= dt) <= 0) this.tip('');
    this.player(dt);
    this.pfT -= dt;
    if (this.pfT <= 0) {
      W.flow(p.x, p.z, 75, this.pf);
      this.pfT = .3;
    }
    this.strikers = this.actors.filter(a => a.st === 'atk').length;
    let near = 0;
    for (const a of this.actors) {
      if (a.out) continue;
      this.think(a, dt);
      if (a.st !== 'idle' && a.st !== 'npc' && a.st !== 'down') near = Math.max(near, 1 - clamp((hyp(a.x - p.x, a.z -
        p.z) - 4) / 26));
    }
    this.fight = near > .1;
    AU.tension = damp(AU.tension, this.boss ? Math.max(.75, near) : near, .8, dt);
    for (const a of this.actors)
      if (a.K.face) {
        const w = Math.atan2(a.x - p.x, a.z - p.z);
        a.eyeX = clamp(angDiff(w, a.yaw) - (a.look || 0), -.45, .45);
        a.talking = !!this.cur && this.cur[0] === (a.kind === 'girl' ? 'Linnet' : 'Aldous');
      } this.guide(dt);
    this.shots_(dt);
    this.fxs(dt);
    this.actors = this.actors.filter(a => !a.out || a.keep);
  },
  player(dt) {
    const p = this.p,
      K = this.keys,
      W = this.W;
    let sx = this.mv[0],
      sz = this.mv[1];
    if (K.KeyW || K.ArrowUp) sz -= 1;
    if (K.KeyS || K.ArrowDown) sz += 1;
    if (K.KeyA || K.ArrowLeft) sx -= 1;
    if (K.KeyD || K.ArrowRight) sx += 1;
    let l = hyp(sx, sz);
    if (l > 1) {
      sx /= l;
      sz /= l;
      l = 1;
    }
    if (this.frozen) sx = sz = l = 0;
    this.look[0] += this.lk[0] * TUNE.stickYaw * dt;
    this.look[1] += this.lk[1] * TUNE.stickPitch * dt;
    const s = this.set.sens * (this.zk > .5 ? .55 : 1) * (this.onT && isTouch ? .6 : 1);
    if (isTouch && p.armed && this.pull && (l || this.look[0] || this.look[1])) {
      const d = v3.sub(this.pull, this.eye()),
        ey = angDiff(Math.atan2(-d[0], -d[2]), p.yaw),
        ep = Math.atan2(d[1], hyp(d[0], d[2])) - p.pit;
      if (Math.abs(ey) < .16 && Math.abs(ep) < .16) {
        p.yaw += clamp(ey * 2.6, -.5, .5) * dt;
        p.pit += clamp(ep * 2.6, -.4, .4) * dt;
      }
    }
    p.yaw -= this.look[0] * s;
    p.pit = clamp(p.pit - this.look[1] * s * (this.set.inv ? -1 : 1), -1.35, 1.35);
    this.look = [0, 0];
    const run = K.ShiftLeft || K.ShiftRight || (isTouch && l > .75 && this.zk < .5),
      // ease between walking and running. A thumb stick blends the two over its last quarter
      want = run && sz < .3 ? isTouch && !K.ShiftLeft && !K.ShiftRight ? clamp((l - .75) / .25) : 1 : 0,
      gait = this.gait = damp(this.gait || 0, want, 5, dt),
      sp = TUNE.walk * (this.zk > .5 ? .6 : 1) * (1 - gait) + TUNE.run * gait,
      c = Math.cos(p.yaw),
      n = Math.sin(p.yaw),
      tx = (sx * c + sz * n) * sp,
      tz = (-sx * n + sz * c) * sp;
    p.vx = damp(p.vx, tx, 11, dt);
    p.vz = damp(p.vz, tz, 11, dt);
    if (this.ride) {
      const r = this.ride;
      p.rx = clamp((p.rx || 0) + p.vx * dt, -r.r, r.r);
      p.rz = clamp((p.rz || 0) + p.vz * dt, -r.r, r.r);
      p.x = r.x + p.rx;
      p.z = r.z + p.rz;
      p.y = r.y;
    } else {
      const q = [p.x + p.vx * dt, p.y, p.z + p.vz * dt];
      W.collide(q, .36);
      const F = this.L.sdf;
      if (F) {
        const d = F(q[0], q[2]);
        if (d > 0) {
          const e = .3,
            gx = F(q[0] + e, q[2]) - F(q[0] - e, q[2]),
            gz = F(q[0], q[2] + e) - F(q[0], q[2] - e),
            g = hyp(gx, gz) || 1;
          q[0] -= gx / g * d;
          q[2] -= gz / g * d;
        }
      }
      let g = W.ground(q[0], q[2], p.y + .05);
      const bad = h => h < p.y - 2.5 || h > p.y + 1.1 || h < W.waterY - .35;
      if (bad(g)) {
        const x = q[0],
          z = q[2];
        if (!bad(g = W.ground(x, p.z, p.y + .05))) q[2] = p.z;
        else if (!bad(g = W.ground(p.x, z, p.y + .05))) q[0] = p.x;
        else {
          q[0] = p.x;
          q[2] = p.z;
          g = W.ground(p.x, p.z, p.y + .05);
          if (g < W.waterY - .35) {
            [p.x, p.z] = p.cp;
            q[0] = p.x;
            q[2] = p.z;
            g = p.y = W.ground(p.x, p.z, 1e9);
          }
        }
      }
      p.x = q[0];
      p.z = q[2];
      p.y = Math.abs(g - p.y) < .001 ? g : damp(p.y, g, 14, dt);
    }
    const v = hyp(p.vx, p.vz);
    p.v = v;
    const b0 = Math.floor(p.bob / Math.PI);
    p.bob += v * dt * 1.9;
    if (Math.floor(p.bob / Math.PI) !== b0 && v > .7) AU.play(this.ride ? 'wood' : this.L.stepAt ? this.L.stepAt(p.x,
      p.z) : this.L.stepS || 'step', null, gait > .5 ? 1.1 : .75);
    p.hurtT += dt;
    if (p.hurtT > TUNE.regenWait && p.hp > 0) p.hp = Math.min(TUNE.hp, p.hp + TUNE.regen * dt);
    if (p.hp < 32 && p.hp > 0 && (this.hb = (this.hb || 0) - dt) < 0) {
      AU.play('heart');
      this.hb = 1;
    }
    this.zk = damp(this.zk, this.zoom && p.armed ? 1 : 0, 12, dt);
    p.kick = damp(p.kick, 0, 9, dt);
    if (p.armed && p.rl < 1) {
      const o = p.rl;
      p.rl = Math.min(1, p.rl + dt / TUNE.reload);
      if (o < .35 && p.rl >= .35) AU.play('crank');
      if (o < .6 && p.rl >= .6) AU.play('crank');
      if (o < .88 && p.rl >= .88) AU.play('latch');
    }
    this.tapFire = Math.max(0, (this.tapFire || 0) - dt);
    if ((this.fire || this.tapFire) && p.armed && p.rl >= 1 && !this.hold && p.hp > 0) this.loose();
    if (p.hp <= 0 && !this.dying) this.die();
    // contextual use
    let best = null,
      bd = 9;
    const f = this.fwd();
    for (const u of this.uses)
      if (u.on) {
        const dx = u.x - p.x,
          dy = u.y - p.y - 1.6,
          dz = u.z - p.z,
          d = hyp(dx, dz),
          w = d + (u.glow && u.n ? 3 : 0);
        if (d < u.r && (d < Math.max(1.3, u.auto || 0) || (dx * f[0] + dz * f[2]) / d > .1) && Math.abs(dy) < 3 && w <
          bd) {
          bd = w;
          best = u;
        }
      } if (best && best.auto && bd < best.auto && this.mode === 'play' && !this.dying) {
      this.cu = best;
      this.doUse();
      best = null;
    }
    if (best !== this.cu) {
      this.cu = best;
      const b = $('#bUse');
      b.classList.toggle('on', !!best);
      if (best) {
        b.textContent = '';
        if (!isTouch) {
          const k = document.createElement('kbd');
          k.textContent = 'E';
          b.appendChild(k);
        }
        b.appendChild(document.createTextNode(best.label));
      }
    }
  },
  doUse() {
    const u = this.cu;
    if (!u || !u.on) return;
    if (!u.keep) {
      u.on = !!u.glow;
    }
    this.used = u;
    u.n = (u.n || 0) + 1;
    u.fn(u);
  },
  fwd() {
    const p = this.p,
      c = Math.cos(p.pit);
    return [-Math.sin(p.yaw) * c, Math.sin(p.pit), -Math.cos(p.yaw) * c];
  },
  eye() {
    const p = this.p;
    return [p.x, p.y + 1.62 + Math.abs(Math.sin(p.bob)) * .035 * Math.min(1, p.v / 3) - (this.dying ? 1 - clamp(this
      .dying) : 0), p.z];
  },
  die() {
    this.dying = 1;
    const p = this.p;
    AU.play('hurt');
    this.say('', 'The dark is gentle. It lets you go.');
    this.run((function*(G) {
      G.fadeTo = 1;
      yield 2.2;
      [p.x, p.z, p.yaw] = p.cp;
      p.y = G.W.ground(p.x, p.z, 1e9);
      p.hp = TUNE.hp;
      p.pit = 0;
      p.vx = p.vz = 0;
      const s = G.goal && G.W.steer(G.hintD, p.x, p.z);
      if (s) p.yaw = Math.atan2(-s[0], -s[1]);
      G.orbs = [];
      G.dying = 0;
      for (const a of G.actors)
        if (a.st !== 'npc' && a.st !== 'down') {
          a.x = a.sx;
          a.z = a.sz;
          a.y = G.W.ground(a.x, a.z, 1e9);
          a.st = 'chase';
          a.cd = 3;
          a.wait = 2.5;
        } G.fadeTo = 0;
      if (G.L.onDie) G.L.onDie();
    })(this));
  },
  hurt(d, from) {
    const p = this.p;
    if (p.hurtT < .45 || p.hp <= 0 || this.dying || this.god) return;
    p.hp -= d * TUNE.enemyDamage;
    p.hurtT = 0;
    this.hurtK = 1;
    this.shake = Math.max(this.shake, .35);
    this.dmg = (this.dmg || 0) + d;
    AU.play('hurt');
    if (navigator.vibrate && isTouch) try {
      navigator.vibrate(40);
    } catch (e) {}
  },
  targets() {
    const T = [];
    for (const a of this.actors)
      if (!a.out && !a.hide && a.st !== 'down' && !a.safe && !(a.dis > .3)) {
        const k = a.k * (a.kind === 'girl' ? .88 : 1);
        const h = a.bone(a.K.pose === 'hound' ? 2 : 2, 0, a.K.head, a.K.pose === 'hound' ? -.7 : 0);
        T.push({
          a,
          h,
          b0: [a.x, a.y + .25, a.z],
          b1: [a.x, a.y + a.K.h * .72 * k, a.z],
          r: a.K.r * k + .06,
          rh: .19 * k
        });
      } return T;
  },
  aim(o, f, cone) { // best target near the crosshair
    let best = null,
      bs = cone;
    const test = (c, w, ob) => {
      const d = v3.sub(c, o),
        l = hyp(...d);
      if (l < .6 || l > 60) return;
      const a = Math.acos(clamp(v3.dot(d, f) / l, -1, 1)) - w / l;
      if (a < bs && this.W.ray(o, v3.norm(d), l) > l - .5) {
        bs = a;
        best = [c, ob];
      }
    };
    for (const t of this.targets()) {
      if (t.a.noAim) continue;
      test(t.h, t.rh, t);
      const m = v3.add(t.b0, v3.sub(t.b1, t.b0), .75);
      test(m, t.r, t);
    }
    for (const s of this.shoots)
      if (s.on) test([s.x, s.y, s.z], s.r, s);
    for (const b of this.orbs) test([b.x, b.y, b.z], .35, b);
    return best && {
      c: best[0],
      o: best[1],
      a: bs
    };
  },
  loose() {
    const p = this.p,
      o = this.eye(),
      f = this.fwd();
    p.rl = 0;
    p.kick = 1;
    this.tapFire = 0;
    this.shots++;
    p.pit = Math.min(1.35, p.pit + .006);
    if (isTouch && navigator.vibrate) try {
      navigator.vibrate(18);
    } catch (e) {}
    let d = f;
    const A = this.aim(o, f, (isTouch ? TUNE.assistTouch : TUNE.assistMouse) * (this.zk > .5 ? .6 : 1));
    if (A && A.a > -.004) d = v3.norm(v3.sub(A.c, o));
    AU.play('shoot');
    this.shake = Math.max(this.shake, .22);
    this.fovK = .045;
    const c = Math.cos(p.yaw),
      n = Math.sin(p.yaw),
      s = [o[0] + c * .1 + d[0] * .6, o[1] - .1 + d[1] * .6, o[2] - n * .1 + d[2] * .6];
    this.bolts.push({
      o: s.slice(),
      h: o,
      p: s,
      d,
      t: 0,
      len: 0,
      max: this.W.ray(o, d, 90),
      at: 0
    });
    if (this.onShot) this.onShot();
    this.fx.push({
      x: o[0] + d[0] * .7 - c * .15,
      y: o[1] + .1,
      z: o[2] + d[2] * .7 + n * .15,
      vx: d[0] * .8 + (Math.random() - .5) * .3,
      vy: .55,
      vz: d[2] * .8,
      t: 0,
      d: 2.6,
      sz: .035,
      c: [1.6, 1.1, .5],
      k: 0,
      g: -.25,
      a: .8,
      add: 1
    }); // something small and golden drifts away
  },
  shots_(dt) {
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i];
      b.t += dt;
      if (b.stuck) {
        if (b.t > 14) this.bolts.splice(i, 1);
        continue;
      }
      const L = TUNE.boltSpeed * dt,
        a = v3.add(b.h, b.d, b.at),
        nx = Math.min(b.max, b.at + L),
        e = v3.add(b.h, b.d, nx);
      let bs = 2,
        hit = null,
        head = 0;
      for (const t of this.targets()) {
        const [dh, sh] = segD(a, e, t.h, v3.add(t.h, [0, .06, 0]));
        if (dh < t.rh + .05 && sh < bs) {
          bs = sh;
          hit = t.a;
          head = 1;
        }
        const [db, sb] = segD(a, e, t.b0, t.b1);
        if (db < t.r && sb < bs - .15 && !(head && hit === t.a)) {
          bs = sb;
          hit = t.a;
          head = 0;
        }
      }
      for (const s of this.shoots)
        if (s.on) {
          const c = [s.x, s.y, s.z],
            [d, u] = segD(a, e, c, v3.add(c, [0, .001, 0]));
          if (d < s.r && u < bs) {
            bs = u;
            hit = s;
            head = 0;
          }
        } for (const o of this.orbs) {
        const c = [o.x, o.y, o.z],
          [d, u] = segD(a, e, c, v3.add(c, [0, .001, 0]));
        if (d < .5 && u < bs) {
          bs = u;
          hit = o;
        }
      }
      if (hit) {
        const q = v3.add(a, v3.sub(e, a), bs);
        this.bolts.splice(i, 1);
        this.mark(head);
        if (hit.K) this.struck(hit, head, q, b.d);
        else if (hit.orb) {
          hit.dead = 1;
          AU.play('pop', hit);
          this.burst(hit.x, hit.y, hit.z, 24, [.4, 1.4, 1.2]);
        } else {
          AU.play(hit.snd || 'clang', hit);
          this.burst(q[0], q[1], q[2], 14, [1.6, .9, .4], {
            g: 5
          });
          hit.hit(hit, q);
        }
        continue;
      }
      b.at = nx;
      b.p = v3.add(b.o, v3.sub(v3.add(b.h, b.d, nx), b.o), clamp(nx / 8));
      if (nx >= b.max) {
        if (b.max > 88) {
          this.bolts.splice(i, 1);
          continue;
        }
        b.stuck = 1;
        b.t = 0;
        b.p = v3.add(b.h, b.d, b.max - .2);
        AU.play('thunk', {
          x: b.p[0],
          z: b.p[2]
        }, .7);
        this.burst(b.p[0], b.p[1], b.p[2], 7, [.5, .45, .4], {
          g: 6,
          z: .03
        });
      }
    }
    const p = this.p;
    for (let i = this.orbs.length - 1; i >= 0; i--) {
      const o = this.orbs[i];
      o.t += dt;
      const d = v3.norm([p.x - o.x, p.y + 1.2 - o.y, p.z - o.z]),
        h = o.t < 2.2 ? 1.1 * dt : 0;
      o.d = v3.norm(v3.add(o.d, d, h));
      const m = o.sp * dt;
      if (this.W.ray([o.x, o.y, o.z], o.d, m + .2) < m + .1) o.dead = 1;
      o.x += o.d[0] * m;
      o.y += o.d[1] * m;
      o.z += o.d[2] * m;
      if (Math.random() < dt * 40) this.fx.push({
        x: o.x,
        y: o.y,
        z: o.z,
        vx: 0,
        vy: .2,
        vz: 0,
        t: 0,
        d: .7,
        sz: .1,
        c: o.c,
        k: 0,
        g: 0,
        a: .5,
        add: 1
      });
      if (hyp(p.x - o.x, p.y + 1.2 - o.y, p.z - o.z) < .6) {
        this.hurt(o.dm);
        o.dead = 1;
      }
      if (o.dead || o.t > 9) {
        if (o.dead) this.burst(o.x, o.y, o.z, 10, o.c);
        this.orbs.splice(i, 1);
      }
    }
  },
  mark(c) {
    const u = $('#cross u');
    u.className = '';
    void u.offsetWidth;
    u.className = c ? 'c' : 'h';
  },
  struck(a, head, q, d) {
    if (a.onHit && a.onHit(head, q) === false) return;
    const arm = a.kind === 'knight';
    a.hp -= head ? 2.5 : 1;
    a.flash = head ? [1.6, .9, .4] : [.7, .5, .35];
    a.stag = 1;
    if (a.st === 'idle') this.alert(a);
    a.cd = Math.max(a.cd, .5);
    if (a.st === 'atk') {
      a.st = 'chase';
      a.atk = 0;
    }
    a.hold = arm ? .28 : .5;
    if (a.st !== 'npc') {
      a.kx = d[0] * (arm ? .8 : 2.4);
      a.kz = d[2] * (arm ? .8 : 2.4);
    }
    this.burst(q[0], q[1], q[2], head ? 26 : 14, a.kind === 'wraith' ? [.5, 1.4, 1.2] : [1.6, .75, .22], {
      g: 1.5
    });
    AU.play(head ? 'crit' : 'hit', a);
    if (arm && !head) AU.play('clang', a, .6);
    for (const o of this.actors)
      if (o.st === 'idle' && !o.deaf && hyp(o.x - a.x, o.z - a.z) < 9) this.alert(o);
    if (a.hp <= 0) {
      a.st = 'down';
      a.dt = 0;
      AU.play('quiet', a);
      if (a.onDown) a.onDown(a);
    }
  },
  think(a, dt) {
    const p = this.p,
      W = this.W,
      K = a.K;
    a.stag = damp(a.stag, 0, 6, dt);
    if (a.st === 'npc') {
      if (a.ai) a.ai(a, dt);
      a.upd(dt);
      return;
    }
    if (a.st === 'down') {
      a.dt += dt;
      a.sp = 0;
      a.atk = 0;
      a.reach = damp(a.reach, 0, 5, dt);
      a.sit = damp(a.sit, 0, 4, dt);
      a.kneel = smooth(0, .8, a.dt);
      a.nod = -a.kneel * .3;
      a.dis = clamp((a.dt - 1.15) / 1.5);
      if (a.dt > 1.1 && Math.random() < dt * 34) this.fx.push({
        x: a.x + (Math.random() - .5) * .6,
        y: a.y + Math.random() * 1.2,
        z: a.z + (Math.random() - .5) * .6,
        vx: 0,
        vy: .5 + Math.random() * .7,
        vz: 0,
        t: 0,
        d: 1.8,
        sz: .045,
        c: a.kind === 'wraith' ? [.5, 1.3, 1.1] : [1.5, .8, .3],
        k: 0,
        g: -.3,
        a: 1,
        add: 1
      });
      if (a.dis >= 1) a.out = true;
      a.upd(dt);
      return;
    }
    const dx = p.x - a.x,
      dz = p.z - a.z,
      d = hyp(dx, dz) || .01;
    a.see = (a.see || 0) - dt;
    if (a.see <= 0) {
      a.see = .25 + Math.random() * .15;
      a.los = d < 34 && W.ray([a.x, a.y + 1.5, a.z], v3.norm([dx, p.y + 1.5 - a.y - 1.5, dz]), d) >= d - .3;
    }
    if (a.st === 'idle') {
      a.sp = 0;
      if (d < a.wake && a.los && !a.deaf) this.alert(a);
      a.upd(dt);
      return;
    }
    a.cd -= dt;
    a.hold = (a.hold || 0) - dt;
    a.wait = (a.wait || 0) - dt;
    let mx = 0,
      mz = 0,
      sp = K.sp * TUNE.enemySpeed * (a.fast || 1);
    const want = Math.atan2(-dx, -dz);
    if (a.st === 'atk') {
      const o = a.atk;
      a.atk += dt / K.atkT;
      a.yaw += clamp(angDiff(want, a.yaw), -dt * 2.4, dt * 2.4);
      if (o < .5 && a.atk >= .5) {
        if (K.rng > 6) this.orb(a);
        else {
          AU.play('swing', a);
          if (d < K.rng + .45 && Math.abs(p.y - a.y) < 1.8 && Math.abs(angDiff(want, a.yaw)) < 1) this.hurt(K.dmg);
        }
      }
      if (a.kind === 'hound' && a.atk > .35 && a.atk < .6) {
        mx = dx / d;
        mz = dz / d;
        sp = TUNE.lunge;
      }
      if (a.atk >= 1) {
        a.atk = 0;
        a.st = 'chase';
        a.cd = K.rng > 6 ? 2.2 + Math.random() * 1.8 : .9 + Math.random() * 1.1;
      }
    } else if (a.hold <= 0 && a.wait <= 0) {
      const far = K.rng > 6;
      let s = null;
      if (!a.los || (d > 3 && !K.fly)) s = W.steer(this.pf, a.x, a.z);
      if (!s) s = [dx / d, dz / d];
      if (far && a.los) {
        const w = d < 5.5 ? -1 : d > 10 ? 1 : 0,
          o = Math.sin(a.t * .5 + a.sd * 9) > 0 ? 1 : -1;
        mx = dx / d * w - dz / d * o * .55;
        mz = dz / d * w + dx / d * o * .55;
      } else if (d > K.rng * .82 || !a.los) {
        mx = s[0];
        mz = s[1];
      }
      if (d < K.rng && a.cd <= 0 && a.los && this.strikers < TUNE.attackers && !this.dying) {
        a.st = 'atk';
        a.atk = 0;
        this.strikers++;
        if (far) AU.play('cast', a, .7);
        else if (Math.random() < .5) AU.play(a.kind === 'hound' ? 'snarl' : 'groan', a, .6);
      }
      a.yaw += clamp(angDiff(d > 6 && !far && (mx || mz) ? Math.atan2(-mx, -mz) : want, a.yaw), -dt * 4.5, dt * 4.5);
    }
    for (const o of this.actors)
      if (o !== a && !o.out && o.st !== 'idle' && o.st !== 'down') {
        const ex = a.x - o.x,
          ez = a.z - o.z,
          e = hyp(ex, ez),
          m = a.K.r + o.K.r + .25;
        if (e < m && e > .001) {
          mx += ex / e * (m - e) * 2;
          mz += ez / e * (m - e) * 2;
        }
      }
    a.vx = damp(a.vx || 0, mx * sp, 6, dt);
    a.vz = damp(a.vz || 0, mz * sp, 6, dt);
    a.kx = damp(a.kx || 0, 0, 6, dt);
    a.kz = damp(a.kz || 0, 0, 6, dt);
    const v = hyp(a.vx, a.vz),
      q = [a.x + (a.vx + a.kx) * dt, a.y, a.z + (a.vz + a.kz) * dt];
    if (!a.ghost) {
      W.collide(q, K.r * .9, 1.6, .7);
      const F = this.L.sdf;
      if (F && !K.fly) {
        const u = F(q[0], q[2]);
        if (u > .4) {
          const k = W.steer(this.pf, a.x, a.z);
          if (k) {
            q[0] = a.x + k[0] * dt * sp;
            q[2] = a.z + k[1] * dt * sp;
          }
        }
      }
    }
    const g = W.ground(q[0], q[2], a.y + .4);
    if (Math.abs(g - a.y) < 1.3 || K.fly) {
      a.x = q[0];
      a.z = q[2];
    }
    a.y = damp(a.y, K.fly ? Math.max(g, W.waterY, p.y - 1) : W.ground(a.x, a.z, a.y + .4), 9, dt);
    a.sp = damp(a.sp, clamp(v / K.sp), 7, dt);
    a.reach = damp(a.reach, d < 7 && K.rng < 6 && a.kind !== 'knight' && a.kind !== 'hound' ? .8 : 0, 3, dt);
    a.look = clamp(angDiff(want, a.yaw), -.6, .6);
    a.stk = v < .3 && d > K.rng + 1 && a.wait <= 0 && K.rng < 6 ? (a.stk || 0) + dt : 0;
    if (a.stk > 3) {
      a.stk = 0;
      const s = W.steer(this.pf, a.x, a.z);
      if (s) {
        a.x += s[0] * 1.2;
        a.z += s[1] * 1.2;
      } else {
        a.x = a.sx;
        a.z = a.sz;
      }
      a.y = W.ground(a.x, a.z, 1e9);
    }
    a.upd(dt);
  },
  orb(a, o = {}) {
    const p = this.p,
      h = a.bone(1, 0, 1.5, -.5);
    this.orbs.push({
      orb: 1,
      x: h[0],
      y: h[1],
      z: h[2],
      d: v3.norm([p.x - h[0], p.y + 1.2 - h[1], p.z - h[2]]),
      sp: 6.2,
      t: 0,
      dm: a.K.dmg,
      c: a.kind === 'keeper' ? [1.6, .9, .3] : [.35, 1.3, 1.1],
      ...o
    });
  },
  fxs(dt) {
    for (let i = this.fx.length - 1; i >= 0; i--) {
      const f = this.fx[i];
      f.t += dt;
      if (f.t >= f.d) {
        this.fx[i] = this.fx[this.fx.length - 1];
        this.fx.pop();
        continue;
      }
      f.vy -= f.g * dt;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.z += f.vz * dt;
    }
    if (this.fx.length > 500) this.fx.splice(0, this.fx.length - 500);
  },

  // ---------- frame
  frame(dt) {
    if (this.mode === 'play') {
      if (this.bot) this.botInput(dt);
      this.step(dt);
    } else {
      this.t += dt;
      if (this.mode !== 'pause' && this.mode !== 'read')
        for (const a of this.actors)
          if (!a.out) a.upd(dt);
      if (this.mode === 'title') this.fxs(dt);
    }
    if (!this.noDraw) this.draw(dt);
  },
  mixEnv(T, dt) {
    const E = this.env,
      k = 1 - Math.exp(-dt * 2.2);
    for (const a in T) {
      const v = T[a];
      if (typeof v === 'number') E[a] = lerp(E[a] ?? v, v, k);
      else if (Array.isArray(v)) {
        if (!E[a]) E[a] = v.slice();
        for (let i = 0; i < v.length; i++) E[a][i] = lerp(E[a][i], v[i], k);
      } else E[a] = v;
    }
    if (T.moonD) E.moonD = v3.norm(E.moonD);
    return E;
  },
  draw(dt) {
    const p = this.p,
      R = this.R,
      W = this.W,
      t = this.t;
    if (!W || this.mode === 'card' || this.mode === 'end') return;
    let eye = this.eye(),
      f = this.fwd(),
      yaw = p.yaw;
    if (this.mode === 'title' && this.L.title) {
      const c = this.L.title(t);
      eye = c.eye;
      f = v3.norm(c.dir);
      yaw = Math.atan2(-f[0], -f[2]);
    }
    if (this.cam) {
      const c = this.cam(t);
      eye = c.eye;
      f = v3.norm(c.dir);
    }
    this.fade = damp(this.fade, this.fadeTo, 2.6, dt);
    if (Math.abs(this.fade - this.fadeTo) < .004) this.fade = this.fadeTo;
    this.hurtK = damp(this.hurtK || 0, 0, 2.5, dt);
    this.shake = damp(this.shake, 0, 4, dt);
    this.lightning = damp(this.lightning, 0, 5, dt);
    if (this.dying) this.dying = Math.max(.01, this.dying - dt * .8);
    if (this.shake > .01) {
      const s = this.shake * .03 * CALM;
      f = v3.norm([f[0] + Math.sin(t * 71) * s, f[1] + Math.sin(t * 57) * s, f[2] + Math.cos(t * 63) * s]);
    }
    AU.listener.x = eye[0];
    AU.listener.z = eye[2];
    AU.listener.yaw = yaw;
    const E = this.mixEnv(this.L.envAt ? this.L.envAt(eye[0], eye[2]) : this.L.env, dt);
    const L = W.lights.filter(l => {
        l.d = hyp(l.x - eye[0], l.z - eye[2]);
        if (l.F && l.off) return false;
        if (l.d < 48) {
          l.fl = l.fk ? 1 - l.fk * (.13 + .13 * Math.sin(t * 11 + l.ph) * Math.sin(t * 7.3 + l.ph * 2) + .1 * Math
            .sin(t * 23 + l.ph)) : 1;
          return l.i > .01;
        }
      }).sort((a, b) => a.d - b.d),
      pick = (x, y, z, n) => {
        const A = [];
        for (const l of L) {
          const q = hyp(l.x - x, l.y - y, l.z - z);
          if (q < l.r + 1) A.push([l.i / (q * q + 2), l]);
        }
        A.sort((a, b) => b[0] - a[0]);
        if (A.length > n) A.length = n;
        return A.map(q => q[1]);
      };
    for (const q of W.flames)
      if (q.on && !(q.L && q.L.i < .1) && hyp(q.x - eye[0], q.z - eye[2]) < 42) {
        R.part(q.x, q.y, q.z, q.s, ...q.c, 1, 1, 0, q.sd, 1);
        if (q.s > .4 && Math.random() < dt * 5) this.fx.push({
          x: q.x,
          y: q.y + .4,
          z: q.z,
          vx: (Math.random() - .5) * .5,
          vy: 1.2,
          vz: (Math.random() - .5) * .5,
          t: 0,
          d: 1.6,
          sz: .02,
          c: [1.6, .7, .2],
          k: 0,
          g: -.2,
          a: 1,
          add: 1
        });
      }
    for (const q of this.fx) {
      const k = 1 - q.t / q.d;
      R.part(q.x, q.y, q.z, q.sz * (q.k === 2 ? 2 - k : 1), ...q.c, q.a * Math.min(1, k * 2), q.k, 0, .5, q.add);
    }
    for (const o of this.orbs) {
      R.part(o.x, o.y, o.z, .5 + Math.sin(t * 14) * .05, ...o.c, .9, 0, 0, 0, 1);
      R.part(o.x, o.y, o.z, .16, 1.6, 1.6, 1.6, 1, 0, 0, 0, 1);
    }
    for (const u of this.uses)
      if (u.on && u.glow && !(u.n > 0) && hyp(u.x - eye[0], u.z - eye[2]) < 22) R.part(u.x, u.y + .12, u.z, .17 +
        .05 * Math.sin(t * 3), 1.1, .85, .45, .55, 0, 0, 0, 1);
    for (const s of this.shoots)
      if (s.on && s.glow) R.part(s.x, s.y, s.z, s.r * (1.5 + .3 * Math.sin(t * 4)), ...(s.c || [1.4, .7, .25]), .5, 0,
        0, 0, 1);
    this.mothGo(dt, R, t);
    if (this.weather) this.weather(R, eye, t, dt, f);
    if (this.L.tick) this.L.tick(dt, t, R, eye);
    const props = W.props.slice();
    for (const b of this.bolts)
      if (b.at > .8 || b.stuck) {
        const y = Math.atan2(-b.d[0], -b.d[2]);
        props.push({
          mesh: this.boltM,
          noSh: 1,
          m: M.trs(b.p[0], b.p[1], b.p[2], y, Math.asin(clamp(b.d[1], -1, 1)), 0, 1)
        });
        if (!b.stuck) R.part(b.p[0], b.p[1], b.p[2], .13, .5, .7, 1.2, .5, 0, 0, 0, 1);
      }
    const asp = innerWidth / innerHeight,
      fov = lerp(asp < 1 ? 1.35 : 1.13, asp < 1 ? .85 : .66, this.zk) + (this.fovK || 0),
      view = M.view(eye, f),
      vm = [];
    if (p.armed && this.mode !== 'title' && !this.cam && !this.noBow) vm.push(this.bowPose(view, asp, t));
    const dyn = this.orbs.slice(0, 2).map(o => ({
      x: o.x,
      y: o.y,
      z: o.z,
      c: o.c,
      i: 2.5,
      r: 7,
      fl: 1
    }));
    if (this.moth.a > .05 && dyn.length < 3) dyn.push({
      x: this.moth.x,
      y: this.moth.y,
      z: this.moth.z,
      c: [.7, .85, 1],
      i: .6 * this.moth.a,
      r: 5,
      fl: 1
    });
    const fl = .94 + .06 * Math.sin(t * 9) * Math.sin(t * 5.3),
      side = v3.norm(v3.cross(f, [0, 1, 0])),
      kp = v3.add(v3.add(eye, side, -.32), [0, -.28, 0]);
    R.render({
      t,
      eye,
      fwd: f,
      view,
      fov,
      env: E,
      key: {
        p: kp,
        c: (this.L.key || [1.7, 1.0, .5]).map(x => x * fl * (this.keyK ?? 1)),
        r: E.keyR || 10
      },
      chunks: W.chunks,
      props,
      actors: this.actors.filter(a => !a.out),
      dyn,
      near: L,
      pick,
      vm,
      hurt: Math.max(this.hurtK, p.hp < 40 && this.mode !== 'title' ? (40 - p.hp) / 60 : 0),
      fade: this.fade,
      fadeC: this.fadeC,
      lightning: this.lightning * CALM,
      bright: this.set.bright
    });
    if ((this.aimT = (this.aimT || 0) - dt) < 0 && this.mode === 'play') {
      this.aimT = .09;
      const A = p.armed && this.aim(eye, f, isTouch ? TUNE.assistTouch : TUNE.assistMouse);
      this.onT = !!A;
      this.pull = A ? A.c : null;
      $('#cross').classList.toggle('t', this.onT);
      $('#cross').style.opacity = p.armed && !this.frozen ? 1 : .0;
      $('#ammo').style.opacity = p.armed ? 1 : 0;
      $('#bFire').classList.toggle('on', p.armed);
      $('#bAim').classList.toggle('on', p.armed);
    }
    this.fovK = damp(this.fovK || 0, 0, 14, dt);
  },
  // arrow that turns up when the way on is out of view, or you have made no headway for a while
  guide(dt) {
    const e = $('#guide'),
      p = this.p,
      g = this.goal,
      m = this.moth;
    let T = null,
      foe = 0;
    const F = this.foes && this.t - this.foesT < .3 ? this.foes.filter(a => !a.out && a.st !== 'down') : [];
    if (F.length) {
      let b = 1e9;
      for (const a of F) {
        const d = hyp(a.x - p.x, a.z - p.z);
        if (d < b) {
          b = d;
          T = [a.x, a.y + 1.2, a.z];
        }
      }
      foe = 1;
    } else if (g && g.k === 'shoot' && g.tgt && this.near(g.x, g.z, 14)) T = [g.tgt.x, g.tgt.y, g.tgt.z];
    else if (g && !g.quiet && m.tx !== undefined && !(this.near(g.x, g.z, 1.5) && g.k !== 'use')) T = [m.tx, 0, m.tz];
    if (g && !foe) {
      const c = this.W.cell(p.x, p.z),
        D = this.hintD && c >= 0 ? this.hintD[c] : 1e9;
      if (D < this.bestD - 1.5) {
        this.bestD = D;
        this.idle = 0;
      } else this.idle = (this.idle || 0) + dt;
    }
    let on = false;
    if (T && this.set.guide && !this.frozen && !this.dying) {
      const o = this.eye(),
        d = v3.sub(T, o),
        r = angDiff(Math.atan2(-d[0], -d[2]), p.yaw),
        q = T[1] ? Math.atan2(d[1], hyp(d[0], d[2])) - p.pit : 0,
        out = Math.abs(r) > .62 || Math.abs(q) > .5;
      this.outT = out ? (this.outT || 0) + dt : 0;
      on = this.outT > (foe ? 1.2 : 1.8) || (!foe && this.idle > 14 && hyp(r, q) > .12);
      if (on) e.style.transform = `rotate(${Math.atan2(-r, Math.abs(r) > 1.6 ? 0 : q || .35)}rad)`;
    } else this.outT = 0;
    e.classList.toggle('on', on);
    e.classList.toggle('foe', !!foe);
    if (!foe && g && !g.quiet && this.idle > 30) {
      this.idle = 12;
      if (this.lastObj && !this.tipT) this.tip(this.lastObj, 5);
    }
  },
  bowPose(view, asp, t) {
    const p = this.p,
      P = this.bowP,
      r = p.rl,
      z = this.zk,
      w = Math.min(1, p.v / 4) * (1 - z * .8),
      pull = smooth(.12, .82, r),
      tilt = smooth(0, .16, r) * (1 - smooth(.78, 1, r)),
      k = p.kick;
    const I = P.j(0, null, 0, 0, 0);
    P.j(1, I, 0, .026, .015, 0, 0, 0, 0, -.012 * (1 - pull), -.2 * (1 - pull));
    P.j(2, I, 0, .029, -.2, 0, 0, 0, 0, lerp(.05, 0, smooth(.8, .97, r)), 0, r > .8 ? 1 : .001);
    const lh = smooth(.05, .16, r) * (1 - smooth(.84, 1, r));
    P.j(3, I, 0, -.05, -.16, 0, 0, 0, lh * .055, lh * .085, lh * (.02 + .17 * smooth(.16, .82, r)));
    P.j(4, I, 0, -.06, .17);
    const S = asp < 1 ? .1 : .17,
      sw = Math.sin(p.bob) * .009 * w,
      sh = Math.abs(Math.cos(p.bob)) * .009 * w;
    return {
      mesh: this.bow,
      bones: P.f,
      m: M.mul(M.inv(view), M.trs(lerp(S, 0, z) + sw, lerp(-.175, -.085, z) - sh + Math.sin(t * 1.5) * .002 - tilt *
        .035, lerp(-.43, -.36, z) + k * .07, lerp(.06, 0, z) + tilt * .16, lerp(.02, .015, z) + k * .1 - tilt *
        .3, tilt * -.12))
    };
  },
  mothGo(dt, R, t) { // the pale moth leads the way
    const m = this.moth,
      p = this.p,
      g = this.goal,
      W = this.W;
    let vis = g && this.mode === 'play' && !this.fight && !g.quiet;
    if (g && this.hintD) {
      let x = p.x,
        z = p.z,
        y = p.y;
      const dg = hyp(g.x - x, g.z - z);
      if (dg < 4.5) {
        x = g.x;
        z = g.z;
        y = (g.hy ?? g.y + 1.2) - 1.5;
      } else {
        for (let i = 0; i < 7; i++) {
          const s = W.steer(this.hintD, x, z);
          if (!s) break;
          x += s[0] * .8;
          z += s[1] * .8;
        }
        y = W.ground(x, z, 1e9);
        if (y > p.y + 3 || y < p.y - 4) y = p.y;
      }
      m.tx = x;
      m.ty = y + 1.7;
      m.tz = z;
      if (hyp(m.x - p.x, m.z - p.z) > 16) {
        m.x = lerp(p.x, x, .5);
        m.z = lerp(p.z, z, .5);
        m.y = p.y + 2;
      }
      m.x = damp(m.x, x + Math.sin(t * 2.1) * .4, 1.7, dt);
      m.z = damp(m.z, z + Math.cos(t * 1.7) * .4, 1.7, dt);
      m.y = damp(m.y, m.ty + Math.sin(t * 3.3) * .2, 2, dt);
    }
    m.a = damp(m.a, vis ? 1 : 0, 1.5, dt);
    if (m.a > .02) {
      R.part(m.x, m.y, m.z, .095, .5, .56, .74, m.a, 4, 0, .37, .1);
      R.part(m.x, m.y, m.z, .24, .16, .2, .3, m.a * .4, 0, 0, 0, 1);
      if (Math.random() < dt * 7 && this.mode === 'play') this.fx.push({
        x: m.x,
        y: m.y,
        z: m.z,
        vx: 0,
        vy: -.1,
        vz: 0,
        t: 0,
        d: 1.4,
        sz: .018,
        c: [.7, .85, 1.2],
        k: 0,
        g: .05,
        a: m.a,
        add: 1
      });
    }
  },
  // ---------- test bot: plays by itself (used for checking that chapters can be finished)
  botInput(dt) {
    const p = this.p,
      B = this.B || (this.B = {}),
      o = this.eye();
    this.fire = false;
    this.mv = [0, 0];
    let T = null,
      bd = 1e9;
    const st = this.lastObj.startsWith('Defeat') ? 'fight' : this.botStyle || 'fight';
    if (st !== 'fight') this.god = true;
    if (p.armed && st === 'fight')
      for (const t of this.targets()) {
        const a = t.a;
        if (a.st === 'idle' || a.st === 'npc' && !a.foe) continue;
        const d = hyp(a.x - p.x, a.z - p.z);
        if (d < bd && d < 26 && a.los !== false) {
          bd = d;
          T = t.h && a.kind === 'knight' ? t.h : v3.add(t.b0, v3.sub(t.b1, t.b0), .75);
        }
      }
    for (const b of this.orbs)
      if (hyp(b.x - p.x, b.z - p.z) < 5) {
        T = [b.x, b.y, b.z];
        bd = 5;
      } const g = this.goal;
    if (!T && g && g.k === 'shoot' && g.tgt && g.tgt.on) {
      const s = g.tgt,
        c = [s.x, s.y, s.z],
        d = v3.sub(c, o),
        l = hyp(...d);
      if (l < 34 && this.W.ray(o, v3.norm(d), l) > l - .5) {
        T = c;
        bd = l;
        this.mv = [Math.sin(this.t * .5), 0];
      }
    }
    let y = null,
      pt = 0;
    if (T) {
      const d = v3.sub(T, o);
      y = Math.atan2(-d[0], -d[2]);
      pt = Math.atan2(d[1], hyp(d[0], d[2]));
      if (bd < 3.4) this.mv = [Math.sin(this.t) * .5, 1];
    } else if (g && !this.frozen) {
      const d = hyp(g.x - p.x, g.z - p.z),
        s = d > 1.5 ? this.W.steer(this.hintD, p.x, p.z) : [g.x - p.x, g.z - p.z];
      if (s && (s[0] || s[1])) {
        y = Math.atan2(-s[0], -s[1]);
        if (d > (g.stop ?? 1)) this.mv = [0, -1];
      }
      if (g.k === 'use' && this.cu && (B.ut = (B.ut || 0) - dt) < 0 && !(this.cu.glow && this.cu.n)) {
        B.ut = .6;
        this.doUse();
      }
      if (d < 2.4 && g.k === 'use') y = Math.atan2(-(g.x - p.x), -(g.z - p.z));
    }
    if (y !== null) {
      const e = angDiff(y, p.yaw),
        q = 5.5 * dt;
      p.yaw += clamp(e, -q, q);
      p.pit += clamp(pt - p.pit, -q, q);
      if (Math.abs(e) > .9) this.mv = [0, this.mv[1] * .2];
      if (st === 'drift' && !T && !(g && g.k !== 'go' && hyp(g.x - p.x, g.z - p.z) < 5)) this.mv[0] = Math.sin(this
        .t * .55) * .95;
      if (T && Math.abs(e) < .05 && Math.abs(pt - p.pit) < .06) this.fire = (B.ft = (B.ft || 0) - dt) < 0;
      if (this.fire && p.rl >= 1) B.ft = .5 + Math.random() * .5;
    }
  }
};
