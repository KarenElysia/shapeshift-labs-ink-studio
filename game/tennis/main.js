/* Street tennis, a score attack: a court chalked on the street, a rival across the net, things to hit back and forth, seen by one of
   four eyes. Every return scores, more for a well-timed one, a charged one, a dive or a smash; returns in a row build a combo that
   multiplies the score, and a full gauge sets off a fever that doubles it. Three misses and it is over. The rival plays harder as the
   score climbs: fast, curving, lobbed and dropped shots, and bombs that go off on whoever is holding them.
   Expects the toolkit bundle (makeBuilder, KIT), the engine, the town, the kid, the life and makeCourt in scope, and a page with #view,
   #ink, #score, #hour, #hint, #cams, #status, #lives, #lv, #gauge, #combo and #panel. */
(function () {
  const $ = id => document.getElementById(id),
    view = $('view'),
    inkEl = $('ink'),
    ctx = inkEl.getContext('2d'),
    q = new URLSearchParams(location.search);
  const court = makeCourt({ makeBuilder, KIT }),
    { world, me, rival, things, fx, CX, CZ, NET } = court,
    CAM = {
      tall: { eye: [-16.5, 8.2, 0], target: [-0.6, 0.6, 0], fov: 50 },
      wide: { eye: [-13.5, 6.6, 0], target: [0, 0.6, 0], fov: 40 }
    },
    R = makeRenderer(view, world, {
      walls: court.town.walls,
      groups: court.town.groups,
      props: court.props,
      dyn: court.dyn,
      hero: court.hero,
      eye: CAM.tall.eye,
      target: CAM.tall.target
    }),
    VIEWS = ['俯瞰', '背中', '横', '正面'],
    INK = makeInk(ctx),
    rnd = (a, b) => a + (b - a) * Math.random(),
    clamp = (v, a, b) => (v < a ? a : v > b ? b : v),
    thing = name => things.find(t => t.spec.name === name);
  let W = 0,
    H = 0,
    tall = true;
  function fit() {
    const cw = window.innerWidth,
      chh = window.innerHeight,
      dpr = window.devicePixelRatio || 1;
    tall = chh >= cw;
    const px = Math.max(1, Math.round((chh * dpr) / (tall ? 420 : 300)));
    W = Math.ceil((cw * dpr) / px);
    H = Math.ceil((chh * dpr) / px);
    R.resize(W, H);
    inkEl.width = W;
    inkEl.height = H;
    for (const c of [view, inkEl]) {
      c.style.width = (W * px) / dpr + 'px';
      c.style.height = (H * px) / dpr + 'px';
    }
  }
  window.addEventListener('resize', fit);
  fit();

  // ------------------------------------------------------------ state
  const GRAV = 17,
    LIVES = 3,
    FEVER = 8,
    FLASH = { day: [0xff7a66, 0xd9604f], dusk: [0x4a3486, 0x3a2670] },
    BIG = ['POW!', 'BAM!', 'KAPOW!', 'WHAM!', 'BOOM!'],
    SMALL = ['pok', 'tok', 'pon', 'pak'],
    RED = '#e23a4e',
    BEST_KEY = 'street-tennis-best';
  const loadBest = () => {
    try {
      return +localStorage.getItem(BEST_KEY) || 0;
    } catch (e) {
      return 0;
    }
  };
  const G = {
    t: 0,
    mode: 'title', // 'title' (it plays itself behind the panel), 'play', 'over'
    score: 0,
    best: loadBest(),
    lives: LIVES,
    combo: 0,
    maxCombo: 0,
    hits: 0,
    gauge: 0, // 0..1; full sets off a fever
    fever: 0, // seconds of fever left
    lv: 1,
    overIn: 0,
    startLock: 0,
    hour: q.get('hour') === 'dusk' ? 'dusk' : 'day',
    stop: 0,
    flash: 0,
    shake: 0,
    punch: 0,
    lines: 0,
    focus: [0, 0],
    words: [],
    auto: true,
    stick: [0, 0], // forward, right
    keys: {},
    tap: false, // a swing asked for, with the power it was charged to
    tapPower: 0,
    holdFrom: null, // when the press that is charging began (ms), or null
    holdOwner: null,
    charge: 0,
    maxed: false,
    dashReq: null, // [forward, right] of a dash asked for
    dashCool: 0,
    dashAt: -9,
    kind: 0,
    serveIn: 1,
    mark: 0,
    shots: [], // (for looking at what the swing does)
    ball: {
      on: false,
      th: things[0],
      p: [0, 1, 0],
      v: [0, 0, 0],
      spin: 0,
      ax: [0, 0, 1],
      bounces: 0,
      by: null,
      dead: 0,
      big: 1,
      curve: 0,
      winner: false,
      fuse: null,
      gone: false
    },
    cam: { z: 0, tz: 0, tx: 0 },
    view: Math.max(0, Math.min(3, (+q.get('cam') || 1) - 1)), // which of the eyes is chosen (VIEWS)
    eye: null // where the eye is now: { eye, target, fov, near }, on its way to where the chosen one wants it
  };
  window.__game = G;
  const say = (str, p, o) => {
    const s = R.project(p);
    INK.say(G.words, str, [s[0], s[1]], o);
  };
  const playing = () => G.mode === 'play';

  // ------------------------------------------------------------ what is shown over the picture
  const fmt = n => Math.round(n).toLocaleString('en-US');
  function hud() {
    $('score').textContent = fmt(G.score);
    $('lives').innerHTML = Array.from({ length: LIVES }, (_, i) => `<i class="${i < G.lives ? 'on' : ''}">♥</i>`).join('');
    $('lv').textContent = 'LV ' + G.lv;
    $('gauge').firstElementChild.style.width = Math.round((G.fever > 0 ? G.fever / FEVER : G.gauge) * 100) + '%';
    $('gauge').classList.toggle('fever', G.fever > 0);
    $('combo').textContent = G.combo >= 2 ? G.combo + ' COMBO ×' + mult().toFixed(1) : '';
    document.body.classList.toggle('playing', playing());
  }
  function panel(kind) {
    const p = $('panel');
    if (kind === 'title') {
      $('pk').textContent = 'スコアアタック';
      $('ph').textContent = '街角テニス';
      $('pb').innerHTML = `<ul class="how">
  <li><b>ドラッグ</b>移動</li>
  <li><b>タップ</b>打つ。早いと左、遅いと右へ</li>
  <li><b>長押し→離す</b>溜め打ち。高い球はジャンプスマッシュ</li>
  <li><b>素早くはじく</b>ダッシュ。遠い球に飛びつく</li>
</ul>
<p class="keys">PC：矢印キーで移動、スペースで打つ（長押しで溜め）、Shiftでダッシュ</p>
${G.best ? `<p class="best">ベスト <b>${fmt(G.best)}</b></p>` : ''}`;
      $('pg').textContent = 'タップでスタート';
    } else {
      const fresh = G.score > 0 && G.score >= G.best;
      $('pk').textContent = 'GAME OVER';
      $('ph').textContent = fmt(G.score);
      $('pb').innerHTML = `<dl class="res">
  <dt>ベスト</dt><dd>${fmt(G.best)}${fresh ? ' <em>NEW!</em>' : ''}</dd>
  <dt>最大コンボ</dt><dd>${G.maxCombo}</dd>
  <dt>返した数</dt><dd>${G.hits}</dd>
  <dt>レベル</dt><dd>${G.lv}</dd>
</dl>`;
      $('pg').textContent = 'タップでもう一度';
    }
    p.hidden = false;
  }

  // ------------------------------------------------------------ the game's own flow
  function start() {
    G.mode = 'play';
    G.auto = false;
    G.score = 0;
    G.lives = LIVES;
    G.combo = G.maxCombo = G.hits = 0;
    G.gauge = G.fever = 0;
    G.lv = 1;
    G.kind = 0;
    G.overIn = 0;
    const b = G.ball;
    b.on = false;
    b.th.write(b.p, turn(b.ax, 0), false);
    G.serveIn = 1.1;
    me.st.x = -5.2;
    me.st.z = 0;
    $('panel').hidden = true;
    say('READY?', [me.st.x + 1.5, 2.4, 0], { size: 1.1, life: 1, max: 1 });
    hud();
  }
  function gameOver() {
    G.mode = 'over';
    G.auto = true;
    G.startLock = G.t + 1;
    G.fever = 0;
    if (G.score > G.best) {
      G.best = G.score;
      try {
        localStorage.setItem(BEST_KEY, String(G.best));
      } catch (e) {
        /* (the best stays for this visit only) */
      }
    }
    panel('over');
    hud();
  }
  const mult = () => (1 + Math.min(G.combo, 30) * 0.1) * (G.fever > 0 ? 2 : 1);
  function gain(base, at) {
    if (!playing()) return 0;
    const pts = Math.round((base * mult()) / 10) * 10;
    G.score += pts;
    say('+' + fmt(pts), at, { size: 0.6, life: 0.7, max: 0.7, col: '#d83a8c' });
    const lv = Math.min(6, 1 + Math.floor(G.score / 3000));
    if (lv > G.lv) {
      G.lv = lv;
      say('LEVEL UP!', [rival.st.x - 1, 2.8, rival.st.z], { size: 1, life: 1.1, max: 1.1, col: '#146b78' });
    }
    hud();
    return pts;
  }
  function addGauge(v) {
    if (!playing() || G.fever > 0) return;
    G.gauge = Math.min(1, G.gauge + v);
    if (G.gauge >= 1) {
      G.fever = FEVER;
      G.gauge = 0;
      G.punch = 1;
      G.lines = 0.6;
      G.focus = [W / 2, H * 0.45];
      court.life.cheer();
      say('FEVER!!', [me.st.x + 2, 2.6, me.st.z], { size: 1.6, life: 1.2, max: 1.2, col: '#f58a2c' });
    }
    hud();
  }
  /* a rally is over: the loser is 'me' or 'rival' */
  function lost(loser, why, at) {
    if (loser === 'me') {
      if (playing()) {
        G.lives--;
        G.combo = 0;
        G.fever = 0;
        G.gauge *= 0.5;
        G.shake = Math.max(G.shake, 0.9);
        if (G.lives <= 0) G.overIn = 1.4;
      }
      say(why || 'MISS', at, { size: 1.1, life: 0.9, max: 0.9, col: RED });
    } else {
      gain(why === 'BOOM!' ? 800 : 500, [at[0], at[1] + 0.5, at[2]]);
      court.life.cheer();
      say(why || 'WINNER!', at, { size: 1.3, life: 1, max: 1 });
    }
    hud();
  }

  // ------------------------------------------------------------ input: drag to move, tap to swing, hold to charge, flick to dash
  const touch = new Map();
  const beginHold = id => {
    G.holdFrom = performance.now();
    G.holdOwner = id;
    G.maxed = false;
  };
  const release = id => {
    if (G.holdOwner !== id || G.holdFrom === null) return;
    G.tap = true;
    G.tapPower = G.charge;
    G.holdFrom = null;
    G.holdOwner = null;
    G.charge = 0;
  };
  const tryStart = () => {
    if (G.mode !== 'play' && G.t >= G.startLock) start();
  };
  window.addEventListener(
    'pointerdown',
    e => {
      if (e.target && e.target.closest && e.target.closest('button')) return;
      e.preventDefault();
      if (!playing()) {
        tryStart();
        touch.set(e.pointerId, { swallow: true });
        return;
      }
      const lead = ![...touch.values()].some(p => p.lead);
      touch.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: performance.now(), moved: false, lead, hist: [] });
      beginHold(e.pointerId); // (any press charges; the one that moves stops charging)
    },
    { passive: false }
  );
  window.addEventListener('pointermove', e => {
    const p = touch.get(e.pointerId);
    if (!p || p.swallow || !p.lead) return;
    const now = performance.now(),
      dx = e.clientX - p.x,
      dy = e.clientY - p.y,
      reach = Math.max(36, Math.min(window.innerWidth, window.innerHeight) * 0.11);
    if (!p.moved && Math.hypot(e.clientX - p.x0, e.clientY - p.y0) > 10) {
      p.moved = true;
      if (G.holdOwner === e.pointerId) {
        G.holdFrom = null;
        G.holdOwner = null;
        G.charge = 0;
      }
    }
    if (p.moved) {
      const l = Math.hypot(dx, dy),
        k = Math.min(1, l / reach) / (l || 1);
      G.stick = [-dy * k, dx * k];
      // the place the drag is measured from follows the finger, so that turning back is quick
      if (l > reach * 1.6) {
        p.x += (dx / l) * (l - reach * 1.6);
        p.y += (dy / l) * (l - reach * 1.6);
      }
      // a quick flick is a dash that way
      p.hist.push({ x: e.clientX, y: e.clientY, t: now });
      while (p.hist.length > 2 && now - p.hist[0].t > 90) p.hist.shift();
      const h0 = p.hist[0],
        fdt = (now - h0.t) / 1000,
        fx_ = e.clientX - h0.x,
        fy_ = e.clientY - h0.y,
        sp = fdt > 0.015 ? Math.hypot(fx_, fy_) / fdt : 0;
      if (sp > Math.max(900, Math.min(window.innerWidth, window.innerHeight) * 2.6) && G.dashCool <= 0) {
        const l2 = Math.hypot(fx_, fy_);
        G.dashReq = [-fy_ / l2, fx_ / l2];
        p.hist = [];
      }
    }
  });
  const lift = e => {
    const p = touch.get(e.pointerId);
    if (!p) return;
    touch.delete(e.pointerId);
    if (p.swallow) return;
    if (p.lead) G.stick = [0, 0];
    release(e.pointerId);
  };
  window.addEventListener('pointerup', lift);
  window.addEventListener('pointercancel', lift);
  const KEYS = { ArrowUp: 'f', KeyW: 'f', ArrowDown: 'b', KeyS: 'b', ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r' };
  window.addEventListener('keydown', e => {
    if (KEYS[e.code]) {
      G.keys[KEYS[e.code]] = true;
      e.preventDefault();
    } else if (e.code === 'Space' || e.code === 'Enter' || e.code === 'KeyZ') {
      e.preventDefault();
      if (e.repeat) return;
      if (!playing()) tryStart();
      else beginHold('key');
    } else if (e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyX') {
      const k = G.keys,
        f = (k.f ? 1 : 0) - (k.b ? 1 : 0),
        r = (k.r ? 1 : 0) - (k.l ? 1 : 0),
        l = Math.hypot(f, r);
      if (playing()) G.dashReq = l ? [f / l, r / l] : [1, 0];
    }
  });
  window.addEventListener('keyup', e => {
    if (KEYS[e.code]) G.keys[KEYS[e.code]] = false;
    else if (e.code === 'Space' || e.code === 'Enter' || e.code === 'KeyZ') release('key');
  });
  const setHour = () => ($('hour').textContent = G.hour === 'day' ? '夕方にする' : '昼にする');
  $('hour').addEventListener('click', e => {
    G.hour = G.hour === 'day' ? 'dusk' : 'day';
    setHour();
    e.currentTarget.blur(); // (or Space, which swings, would press it again)
  });
  setHour();
  const camButtons = Array.from(document.querySelectorAll('#cams button'));
  const setView = i => {
    G.view = (i + VIEWS.length) % VIEWS.length;
    camButtons.forEach((b, k) => b.setAttribute('aria-pressed', k === G.view ? 'true' : 'false'));
  };
  camButtons.forEach((b, k) =>
    b.addEventListener('click', () => {
      setView(k);
      b.blur();
    })
  );
  window.addEventListener('keydown', e => {
    const n = /^(Digit|Numpad)([1-4])$/.exec(e.code);
    if (n) setView(+n[2] - 1);
    else if (e.code === 'KeyC') setView(G.view + 1);
  });
  setView(G.view);

  // ------------------------------------------------------------ the thing in the air
  /* send it from where it is to land at (tx, tz) after `time` seconds, bending sideways by `curve` (m/s²) on the way; if that would not
     clear the net, lob it higher */
  function send(b, tx, tz, time, curve) {
    const g = GRAV * b.th.spec.heavy,
      r = b.th.r;
    curve = curve || 0;
    for (let k = 0; k < 8; k++) {
      const vx = (tx - b.p[0]) / time,
        vy = (r - b.p[1]) / time + 0.5 * g * time,
        tn = -b.p[0] / vx,
        yn = b.p[1] + vy * tn - 0.5 * g * tn * tn;
      b.v = [vx, vy, (tz - b.p[2]) / time - 0.5 * curve * time];
      if (!(tn > 0 && tn < time) || yn > NET + r + 0.3) break;
      time *= 1.13;
    }
    b.curve = curve;
    b.bounces = 0;
  }
  function serve() {
    const b = G.ball,
      lv = playing() ? G.lv : 3,
      pool = ['ball', 'ball'].concat(lv >= 2 ? ['duck'] : [], lv >= 3 ? ['melon'] : [], lv >= 4 ? ['bomb', 'bomb'] : []);
    b.th.write(b.p, turn(b.ax, 0), false);
    b.th = thing(
      G.next || (G.mode === 'title' ? ['ball', 'duck', 'melon', 'bomb'][G.kind % 4] : pool[Math.floor(Math.random() * pool.length)])
    );
    G.next = null;
    G.kind++;
    b.on = true;
    b.dead = 0;
    b.gone = false;
    b.big = 1;
    b.by = 'rival';
    b.winner = false;
    b.fuse = b.th.spec.name === 'bomb' ? 3.4 : null;
    b.p = [rival.st.x - 0.6, 1.5, rival.st.z];
    b.ax = [0, 0, 1];
    send(b, rnd(-5.6, -3.4), rnd(-1.6, 1.6), 1.1);
    say(b.th.spec.name + '!', [b.p[0], 2.6, b.p[2]], { size: 0.9, life: 0.8, max: 0.8 });
  }
  function end(loser, why) {
    const b = G.ball;
    if (b.dead > 0) return;
    b.dead = 0.7;
    lost(loser, why, [b.p[0], b.p[1] + 0.8, b.p[2]]);
  }
  function explode(b) {
    b.gone = true;
    THINGS.bomb.blink = false;
    fx.flash(b.p[0], b.p[1], b.p[2], 25, 2.6, 0.25);
    fx.sparks(b.p[0], b.p[1], b.p[2], 27, 26, 12);
    fx.sparks(b.p[0], b.p[1], b.p[2], 24, 18, 8);
    fx.ring(b.p[0], 0.08, b.p[2], 25, 0.4, 3.4, 0.45, 26, 0.07);
    G.stop = 0.12;
    G.flash = 1;
    G.shake = 1.4;
    G.punch = 1;
    G.lines = 0.5;
    const s = R.project(b.p);
    G.focus = [s[0], s[1]];
    end(b.p[0] < 0 ? 'me' : 'rival', 'BOOM!');
  }
  function stepBall(dt) {
    const b = G.ball;
    if (!b.on) return;
    const r = b.th.r,
      spec = b.th.spec,
      x0 = b.p[0];
    b.v[1] -= GRAV * spec.heavy * dt;
    if (b.bounces === 0) {
      b.v[2] += b.curve * dt;
      if (spec.name === 'duck') b.v[2] += Math.sin(G.t * 9) * 5 * dt; // (it flaps)
    }
    b.p[0] += b.v[0] * dt;
    b.p[1] += b.v[1] * dt;
    b.p[2] += b.v[2] * dt;
    b.spin += dt * (4 + Math.hypot(b.v[0], b.v[2]) * 1.6 + Math.abs(b.curve) * 1.5);
    if (b.dead <= 0) {
      // the net
      if (x0 * b.p[0] <= 0 && x0 !== b.p[0] && b.p[1] < NET + r * 0.6 && Math.abs(b.p[2]) < CZ + 0.5) {
        b.p[0] = x0;
        b.v[0] *= -0.2;
        b.v[2] *= 0.4;
        fx.sparks(0, b.p[1], b.p[2], 6, 6, 3);
        end(b.by, 'NET');
      }
      // the bomb's fuse
      if (b.fuse !== null && !b.gone) {
        b.fuse -= dt;
        THINGS.bomb.blink = b.fuse < 2.2 && Math.sin(G.t * (12 + (2.2 - b.fuse) * 14)) > 0;
        fx.mote(b.p[0] + 0.03, b.p[1] + r + 0.12, b.p[2], rnd(-1, 1), rnd(0.5, 2), rnd(-1, 1), Math.random() < 0.5 ? 27 : 25, 0.25);
        if (b.fuse <= 0) explode(b);
      }
    }
    // the ground
    if (b.p[1] < r) {
      b.p[1] = r;
      if (b.v[1] < -1.2) {
        b.v[1] = -b.v[1] * spec.bounce;
        b.v[0] *= 0.8;
        b.v[2] *= 0.8;
        b.bounces++;
        fx.ring(b.p[0], 0.08, b.p[2], 6, 0.12, 0.7, 0.3, 14, 0.035);
        if (b.dead <= 0) {
          const side = b.p[0] < 0 ? 'me' : 'rival',
            out = Math.abs(b.p[0]) > CX + 0.3 || Math.abs(b.p[2]) > CZ + 0.3;
          if (b.bounces === 1 && (out || side === b.by)) end(b.by, out ? 'OUT' : 'FAULT');
          else if (b.bounces >= 2) end(side, side === 'rival' ? (b.winner ? 'WINNER!' : 'NICE!') : 'MISS');
        }
      } else {
        b.v[1] = 0;
        b.v[0] *= 1 - 2.5 * dt;
        b.v[2] *= 1 - 2.5 * dt;
        if (Math.hypot(b.v[0], b.v[2]) < 0.6 && b.dead <= 0) end(b.p[0] < 0 ? 'me' : 'rival');
      }
    }
    // the houses on each side throw it back; past either end it is gone
    if (Math.abs(b.p[2]) > 4.9) {
      b.p[2] = Math.sign(b.p[2]) * 4.9;
      b.v[2] *= -0.5;
    }
    if (Math.abs(b.p[0]) > 15 && b.dead <= 0) end(b.p[0] < 0 ? 'me' : 'rival', b.p[0] < 0 ? 'MISS' : 'WINNER!');
    // a fever sets it alight; a curve leaves a thread behind it
    if (!b.gone && b.dead <= 0) {
      if (G.fever > 0 && b.by === 'me')
        for (let i = 0; i < 2; i++)
          fx.mote(b.p[0], b.p[1], b.p[2], rnd(-1.2, 1.2) - b.v[0] * 0.1, rnd(0, 1.5), rnd(-1.2, 1.2), [24, 25, 26, 27][i * 2 + (Math.random() < 0.5 ? 0 : 1)], 0.35);
      else if (b.curve && b.bounces === 0) fx.mote(b.p[0], b.p[1], b.p[2], 0, 0, 0, 34, 0.3);
    }
    if (b.dead > 0) {
      b.dead -= dt;
      if (b.dead <= 0) {
        b.on = false;
        THINGS.bomb.blink = false;
        if (!b.gone) fx.sparks(b.p[0], b.p[1], b.p[2], 27, 10, 5);
        G.serveIn = 0.55;
      }
    }
    b.big += (1 - b.big) * Math.min(1, dt * 5);
    b.th.write(b.p, turn(b.curve ? [0, 1, 0] : b.ax, b.spin), b.on && !b.gone, b.big);
  }
  /* where the thing will be when someone on side s (-1 the player's, 1 the rival's) can best meet it: after its first bounce there,
     as it comes up to hip height; or wherever it is lowest if it never gets there */
  function meet(s) {
    const b = G.ball,
      g = GRAV * b.th.spec.heavy,
      r = b.th.r,
      p = b.p.slice(),
      v = b.v.slice();
    let n = b.bounces,
      best = null;
    for (let t = 0; t < 2.6; t += 1 / 30) {
      v[1] -= g / 30;
      if (n === 0) v[2] += b.curve / 30;
      p[0] += v[0] / 30;
      p[1] += v[1] / 30;
      p[2] += v[2] / 30;
      if (p[1] < r) {
        p[1] = r;
        v[1] = -v[1] * b.th.spec.bounce;
        v[0] *= 0.8;
        v[2] *= 0.8;
        n++;
        if (n >= 2) break;
      }
      if (Math.sign(p[0]) !== s) continue;
      if (n >= 1 && p[1] > 0.75 && p[1] < 1.5) return { p: p.slice(), t };
      if (!best || p[1] < best.p[1]) best = { p: p.slice(), t };
    }
    return best;
  }
  /* where it will first come down, if it is still to */
  function landing() {
    const b = G.ball,
      g = GRAV * b.th.spec.heavy,
      p = b.p.slice(),
      v = b.v.slice();
    for (let t = 0; t < 3; t += 1 / 30) {
      v[1] -= g / 30;
      v[2] += b.curve / 30;
      p[0] += v[0] / 30;
      p[1] += v[1] / 30;
      p[2] += v[2] / 30;
      if (p[1] < b.th.r) return p;
    }
    return null;
  }

  // ------------------------------------------------------------ the two of them
  const SWING = 0.34;
  /* (keep: they can still run and dash while swinging) */
  const who = [
    { ch: me, s: -1, name: 'me', inp: { move: 0, mz: 0, run: true, face: 0, attack: false, keep: true }, swing: -1, home: [-5.2, 0], cool: 0, trig: 1, power: 0, next: 0, dcool: 0 },
    { ch: rival, s: 1, name: 'rival', inp: { move: 0, mz: 0, run: true, face: Math.PI, attack: false, keep: true }, swing: -1, home: [5.2, 0], cool: 0, trig: 1.1, power: 0, next: 0, dcool: 0 }
  ];
  /* where the racket meets things: a little in front of whoever holds it, on their racket side */
  const sweet = w => [w.ch.st.x - w.s * 0.55, w.ch.st.z - w.s * 0.3];
  /* someone playing by themselves: go to where the thing can be met, swing when it is there; throw themselves at it if it is far */
  function think(w) {
    const b = G.ball,
      st = w.ch.st,
      out = { want: false, dive: false, dir: 0 };
    let gx = w.home[0],
      gz = w.home[1];
    if (b.on && b.dead <= 0 && b.by !== w.name && !b.gone) {
      const m = meet(w.s);
      if (m) {
        gx = clamp(m.p[0] + w.s * 0.55, w.s < 0 ? -CX - 0.6 : 1.1, w.s < 0 ? -1.1 : CX + 0.6);
        gz = m.p[2] + w.s * 0.3;
        const sw = sweet(w),
          far = Math.hypot(gx - st.x, gz - st.z);
        out.want = !b.winner && Math.hypot(b.p[0] - sw[0], b.p[2] - sw[1]) < w.trig && b.p[1] < 1.9 && m.t < 0.16;
        // too far to get there running, or beaten outright: a dive
        if ((far > 2.4 && m.t < 0.55) || (b.winner && far > 0.8 && m.t < 0.5)) {
          out.dive = true;
          out.dir = Math.atan2(gz - st.z, gx - st.x);
        }
      }
    }
    const dx = gx - st.x,
      dz = gz - st.z,
      l = Math.hypot(dx, dz);
    w.inp.move = l > 0.12 ? (dx / l) * Math.min(1, l * 2) : 0;
    w.inp.mz = l > 0.12 ? (dz / l) * Math.min(1, l * 2) : 0;
    return out;
  }
  /* the rival's next shot: harder kinds come in as the level rises */
  function rivalShot(b) {
    const lv = playing() ? G.lv : 3,
      base = Math.max(0.7, 1.1 - 0.07 * lv),
      kinds = [
        ['normal', 2],
        ['fast', 0.35 * (lv - 1)],
        ['curve', 0.4 * (lv - 1)],
        ['lob', lv >= 2 ? 0.3 : 0],
        ['drop', lv >= 3 ? 0.3 : 0]
      ];
    let r = Math.random() * kinds.reduce((a, k) => a + k[1], 0),
      kind = 'normal';
    for (const k of kinds) if ((r -= k[1]) < 0) {
      kind = k[0];
      break;
    }
    const at = [rival.st.x - 0.4, 2.5, rival.st.z];
    if (kind === 'fast') {
      send(b, rnd(-6.6, -3.6), rnd(-2.4, 2.4), base * 0.66);
      say('FAST!', at, { size: 0.8, life: 0.7, max: 0.7, col: RED });
    } else if (kind === 'curve') {
      const side = Math.random() < 0.5 ? -1 : 1;
      send(b, rnd(-6, -3.6), side * rnd(0.6, 2.2), base * 1.05, -side * (9 + lv * 1.5));
      say('CURVE!', at, { size: 0.8, life: 0.7, max: 0.7, col: '#146b78' });
    } else if (kind === 'lob') {
      send(b, rnd(-7.1, -6.2), rnd(-2, 2), 1.55);
      say('LOB', at, { size: 0.7, life: 0.7, max: 0.7 });
    } else if (kind === 'drop') {
      send(b, rnd(-2.6, -1.5), rnd(-2, 2), 0.95);
      say('DROP', at, { size: 0.7, life: 0.7, max: 0.7 });
    } else send(b, rnd(-6.3, -3.2), rnd(-2.1, 2.1), rnd(base, base + 0.2));
  }
  function strike(w) {
    const b = G.ball,
      st = w.ch.st,
      sw = sweet(w),
      mine = w.name === 'me',
      power = mine ? w.power : 0,
      diving = st.dash > 0 || G.t - G.dashAt < 0.3,
      reach = (mine && diving ? 2.2 : 1.35) + power * 0.25,
      high = 2.3 + (st.y > 0.25 ? 1.0 : 0) + power * 0.4;
    if (!b.on || b.dead > 0 || b.gone || b.by === w.name || b.p[1] > high) return;
    if (Math.hypot(b.p[0] - sw[0], b.p[2] - sw[1]) > reach) return;
    st.connected = true;
    b.by = w.name;
    b.winner = false;
    let big = false,
      label = '';
    if (mine) {
      /* where it goes is in how it was met. Ahead of you is early: it is pulled across to the left. Beside or behind you is late: it
         slides off to the right. Out wide on either side it comes back across the court. Met just right, it goes deep and fast.
         Charged, it goes faster and lower; met high and charged, it is smashed down */
      const ahead = b.p[0] - st.x, // 0.85 is just right
        wide = b.p[2] - st.z - 0.3,
        early = clamp((ahead - 0.85) / 0.6, -1, 1),
        good = clamp(1 - Math.abs(early) * 0.9 - Math.abs(wide) * 0.45, 0, 1),
        tz = clamp(-early * 1.9 - wide * 1.5 + st.z * 0.25, -CZ + 0.4, CZ - 0.4),
        front = clamp((st.x + 5.5) / 3.5, 0, 1), // up at the net it goes down steeper and sooner
        smash = b.p[1] > 1.55 && power > 0.3,
        hot = G.fever > 0 ? 0.85 : 1;
      if (smash) send(b, 3 + 2.6 * good, tz, Math.max(0.4, 0.55 - 0.12 * power));
      else
        send(b, 2.6 + 3.9 * good - 0.8 * front + power * 0.5, tz, Math.max(0.4, (1.04 - 0.42 * good) * (1 - 0.22 * front) * (1 - 0.4 * power) * hot));
      b.winner = (power >= 0.75 && good >= 0.4) || (smash && power > 0.45) || (G.fever > 0 && good > 0.8);
      big = good > 0.8 || power >= 0.6 || smash;
      label = smash ? 'SMASH!' : diving ? 'DIVE!' : power >= 0.75 ? 'POWER!' : good > 0.8 ? 'NICE!' : '';
      G.combo++;
      G.hits++;
      G.maxCombo = Math.max(G.maxCombo, G.combo);
      gain(100 + (good > 0.8 ? 100 : 0) + (smash ? 250 : power >= 0.75 ? 150 : 0) + (diving ? 150 : 0), [b.p[0], b.p[1] + 0.4, b.p[2]]);
      addGauge(0.09 + (good > 0.8 ? 0.1 : 0) + (smash || power >= 0.75 ? 0.12 : 0) + (diving ? 0.06 : 0));
      if (G.combo > 0 && G.combo % 5 === 0)
        say(G.combo + ' COMBO!', [st.x + 0.5, 2.3, st.z], { size: 0.9, life: 0.9, max: 0.9, col: '#d83a8c' });
      G.shots.push({ early: +early.toFixed(2), wide: +wide.toFixed(2), good: +good.toFixed(2), power: +power.toFixed(2), tz: +tz.toFixed(2), smash, diving });
      if (G.shots.length > 40) G.shots.shift();
    } else rivalShot(b);
    b.ax = [0, 0, -w.s];
    fx.sparks(b.p[0], b.p[1], b.p[2], 27, big ? 16 : 7, big ? 9 : 5, -w.s, 0);
    w.ch.react('spring', { dur: 0.5, k: big ? 0.7 : 0.35 });
    if (big) {
      court.life.cheer();
      b.big = 1.5 + power * 0.3;
      G.stop = 0.09 + power * 0.05;
      G.flash = 1;
      G.shake = 1 + power * 0.4;
      G.punch = 1;
      G.lines = 0.45;
      const s = R.project(b.p);
      G.focus = [s[0], s[1]];
      fx.flash(b.p[0], b.p[1], b.p[2], 6, 0.36 + power * 0.3, 0.1);
      fx.ring(b.p[0], 0.08, b.p[2], 6, 0.3, 2 + power, 0.35, 20, 0.05);
      say(label || BIG[Math.floor(Math.random() * BIG.length)], [b.p[0], b.p[1] + 1.1, b.p[2]], { size: 1.3, life: 0.85, max: 0.85 });
    } else {
      b.big = 1.2;
      G.shake = Math.max(G.shake, 0.35);
      say(label || SMALL[Math.floor(Math.random() * SMALL.length)], [b.p[0], b.p[1] + 0.7, b.p[2]], { size: label ? 0.95 : 0.75, life: 0.5, max: 0.5 });
    }
  }
  function stepWho(w, dt) {
    const ch = w.ch,
      st = ch.st,
      isMe = w.name === 'me',
      mine = isMe && !G.auto,
      b = G.ball;
    let attack = false,
      power = 0;
    w.inp.dash = false;
    w.inp.jump = false;
    w.inp.face = isMe ? 0 : Math.PI;
    w.dcool -= dt;
    if (mine) {
      const k = G.keys,
        f = (k.f ? 1 : 0) - (k.b ? 1 : 0) + G.stick[0],
        r = (k.r ? 1 : 0) - (k.l ? 1 : 0) + G.stick[1],
        slow = G.holdFrom !== null ? 0.5 : 1;
      // (it goes up and down the court more slowly than across it)
      w.inp.move = clamp(f, -1, 1) * 0.62 * slow;
      w.inp.mz = clamp(r, -1, 1) * slow;
      attack = G.tap;
      power = G.tapPower;
      if (G.dashReq && G.dashCool <= 0 && st.dash <= 0) {
        w.inp.face = Math.atan2(G.dashReq[1], G.dashReq[0] * 0.8);
        w.inp.dash = true;
      }
      G.dashReq = null;
    } else {
      const o = think(w);
      attack = o.want && w.cool <= 0;
      power = w.next;
      if (o.dive && w.dcool <= 0 && st.dash <= 0) {
        w.inp.face = o.dir;
        w.inp.dash = true;
        w.dcool = 1.3;
      }
      if (isMe) w.inp.move *= 0.75;
    }
    if (isMe) G.tap = false;
    if (w.inp.dash) {
      st.face = w.inp.face; // (the kid only turns by itself when it is not swinging)
      if (isMe) {
        G.dashCool = 0.55;
        G.dashAt = G.t;
      }
      fx.drops(st.x, 0.1, st.z, 5, 8, 3, 1.5);
      say('zip', [st.x, 1.9, st.z], { size: 0.6, life: 0.4, max: 0.4 });
    }
    w.cool -= dt;
    if (attack) {
      w.cool = 0.5;
      w.trig = rnd(0.55, 1.25); // (sometimes early, sometimes late: the next one goes somewhere else)
      w.power = power;
      w.next = Math.random() < 0.3 ? rnd(0.55, 1) : 0;
      // charged at something high and near: up after it
      if (isMe && power > 0.35 && b.on && b.p[1] > 1.6 && Math.hypot(b.p[0] - st.x, b.p[2] - st.z) < 3) w.inp.jump = true;
    }
    w.inp.attack = attack;
    const was = st.atk;
    // the swing: the whole of them turns once round with the racket out, rising and stretching as it goes
    if (w.swing >= 0) {
      w.swing += dt;
      const u = Math.min(1, w.swing / SWING),
        e = 1 - (1 - u) * (1 - u) * (1 - u),
        bb = Math.sin(Math.PI * u);
      st.act = { spin: -Math.PI * 2 * e, stretch: 1 + (0.14 + w.power * 0.1) * bb, lean: 0.22 * bb, flare: 0.25 * bb };
      if (u >= 1) {
        w.swing = -1;
        st.act = null;
      }
    } else if (mine && G.charge > 0) {
      const c = G.charge,
        wob = c >= 1 ? 0.03 * Math.sin(G.t * 40) : 0;
      st.act = { stretch: 1 - 0.14 * c + wob, lean: -0.12 * c, flare: 0.2 * c };
    } else st.act = null;
    ch.update(dt, w.inp, G.t);
    if (was < 0 && st.atk >= 0) w.swing = 0;
    // each keeps to their own half
    const x0 = w.s < 0 ? -CX - 1.2 : 1.0,
      x1 = w.s < 0 ? -1.0 : CX + 1.2;
    if (st.x < x0 || st.x > x1) {
      st.x = clamp(st.x, x0, x1);
      st.vx = 0;
    }
    if (Math.abs(st.z) > CZ + 0.7) {
      st.z = clamp(st.z, -CZ - 0.7, CZ + 0.7);
      st.vz = 0;
    }
    if (ch.striking()) strike(w);
  }

  // ------------------------------------------------------------ the frame
  let last = 0,
    fpsT = 0,
    fpsN = 0,
    frame = 0,
    lineSeed = 1;
  function step(dt) {
    if (G.stop > 0) {
      G.stop -= dt;
      G.flash = G.stop > 0.03 ? 1 : 0;
      return;
    }
    G.flash = 0;
    G.t += dt;
    G.dashCool -= dt;
    // charging: it builds over most of a second, gathering light as it does
    if (G.holdFrom !== null && playing()) {
      const was = G.charge;
      G.charge = clamp((performance.now() - G.holdFrom - 140) / 700, 0, 1);
      if (G.charge > 0) {
        const st = me.st,
          a = rnd(0, Math.PI * 2),
          r = rnd(0.8, 1.2);
        fx.mote(st.x + Math.cos(a) * r, 0.9 + rnd(-0.5, 0.7), st.z + Math.sin(a) * r, -Math.cos(a) * 3, 0, -Math.sin(a) * 3, G.charge >= 1 ? 6 : 27, 0.3);
      }
      if (was < 1 && G.charge >= 1 && !G.maxed) {
        G.maxed = true;
        fx.ring(me.st.x, 0.08, me.st.z, 27, 0.2, 1.4, 0.3, 18, 0.05);
        say('MAX', [me.st.x, 2.2, me.st.z], { size: 0.7, life: 0.5, max: 0.5, col: '#f58a2c' });
      }
    } else G.charge = 0;
    if (G.fever > 0) {
      G.fever -= dt;
      if (G.fever <= 0) G.fever = 0;
      if (Math.floor((G.fever + dt) * 4) !== Math.floor(G.fever * 4)) hud();
    }
    if (G.overIn > 0) {
      G.overIn -= dt;
      if (G.overIn <= 0) gameOver();
    }
    if (!G.ball.on && G.overIn <= 0) {
      G.serveIn -= dt;
      if (G.serveIn <= 0) serve();
    }
    for (const w of who) stepWho(w, dt);
    stepBall(dt);
    // where an incoming thing will come down, chalked on the road a moment ahead
    const b = G.ball;
    G.mark -= dt;
    if (b.on && b.by === 'rival' && b.bounces === 0 && b.dead <= 0 && !b.gone && G.mark <= 0) {
      G.mark = 0.16;
      const l = landing();
      if (l && l[0] < 0) fx.ring(l[0], 0.08, l[2], 24, 0.18, 0.42, 0.2, 12, 0.03);
    }
    court.life.update(dt, G.t);
    fx.update(dt);
    G.shake = Math.max(0, G.shake - dt * 3.2);
    G.punch = Math.max(0, G.punch - dt * 2.2);
    G.lines = Math.max(0, G.lines - dt);
    for (const wd of G.words) wd.life -= dt;
    G.words = G.words.filter(wd => wd.life > 0);
    // the eye: it leans after the player, and a little after the thing in the air
    const c = G.cam,
      k = Math.min(1, dt * 3.5),
      bz = b.on ? b.p[2] : 0,
      bx = b.on ? b.p[0] : 0;
    c.z += (me.st.z * 0.62 + bz * 0.12 - c.z) * k;
    c.tz += (me.st.z * 0.3 + bz * 0.3 - c.tz) * k;
    c.tx += (bx * 0.1 + (me.st.x + 5.2) * 0.35 - c.tx) * k;
    const want = aim(G.view, b),
      e = G.eye || (G.eye = { eye: want.eye.slice(), target: want.target.slice(), fov: want.fov }),
      ke = 1 - Math.exp(-dt * 4.5);
    for (let i = 0; i < 3; i++) {
      e.eye[i] += (want.eye[i] - e.eye[i]) * ke;
      e.target[i] += (want.target[i] - e.target[i]) * ke;
    }
    e.fov += (want.fov - e.fov) * ke;
    e.near = (e.near || 0.25) + ((want.near || 0.25) - (e.near || 0.25)) * ke;
  }
  /* where each of the eyes wants to be. 0 from high behind, the whole court; 1 just behind the player's back; 2 from the pavement on
     their left, side on; 3 from in front of them, looking back at their face */
  function aim(v, b) {
    const st = me.st,
      bz = b.on ? b.p[2] : st.z,
      c = G.cam;
    if (v === 1)
      return {
        eye: [st.x - 3.5, 2.35, st.z * 0.75 + 0.45],
        target: [st.x + 2.8, 0.95, st.z * 0.5 + bz * 0.2],
        fov: tall ? 60 : 46
      };
    if (v === 2) {
      // (from the edge of the houses: the trees and posts between are left out of the picture, see `near` in draw)
      const ez = Math.max(-5.1, st.z - 4.6),
        d = st.z - ez;
      return {
        eye: [st.x + (tall ? 0.15 : 0.6), 1.5, ez],
        target: [st.x + (tall ? 0.15 : 0.6), 0.9, st.z],
        fov: clamp((2 * Math.atan((tall ? 2.0 : 1.5) / d) * 180) / Math.PI, 40, tall ? 84 : 66),
        near: Math.max(0.25, d - 1.4)
      };
    }
    if (v === 3)
      return {
        eye: [st.x + 4.0, 1.5, st.z + 0.9],
        target: [st.x - 0.1, 0.9, st.z],
        fov: tall ? 52 : 40
      };
    const base = tall ? CAM.tall : CAM.wide;
    return {
      eye: [base.eye[0] + c.tx * 0.6, base.eye[1], base.eye[2] + c.z],
      target: [base.target[0] + c.tx, base.target[1], base.target[2] + c.tz],
      fov: base.fov
    };
  }
  function draw() {
    if (!G.eye) step(0);
    const k = G.punch * G.punch * (3 - 2 * G.punch),
      eye = G.eye.eye.slice(),
      tgt = G.eye.target.slice(),
      b = G.ball;
    // at a great hit it goes in a little toward where it happened
    if (k > 0 && b.on) {
      for (let i = 0; i < 3; i++) {
        eye[i] += (b.p[i] - eye[i]) * 0.14 * k;
        tgt[i] += (b.p[i] - tgt[i]) * 0.3 * k;
      }
    }
    const sk = G.shake * G.shake * 4;
    if (frame % 2 === 0) lineSeed = 1 + Math.floor(Math.random() * 1e6);
    R.draw({
      eye,
      target: tgt,
      fov: G.eye.fov - 5 * k - (G.charge > 0 ? 4 * G.charge : 0),
      near: G.eye.near,
      time: G.t,
      pal: court.themes[G.hour],
      flash: G.flash,
      flashCols: FLASH[G.hour],
      shake: [Math.sin(frame * 2.7) * sk, Math.cos(frame * 3.9) * sk],
      deep: (() => {
        const d = Math.hypot(me.st.x - eye[0], 1 - eye[1], me.st.z - eye[2]);
        return [Math.max(0.3, d - 3), d + 32];
      })()
    });
    ctx.clearRect(0, 0, W, H);
    if (G.lines > 0) INK.lines(W, H, G.focus, Math.min(1, G.lines / 0.3), lineSeed);
    else if (G.fever > 0 && frame % 3 === 0) INK.lines(W, H, [W / 2, H * 0.42], 0.15, lineSeed); // (a fever keeps a faint rush going)
    // the charge: a ring over the player's head that fills
    if (G.charge > 0) {
      const p = R.project([me.st.x, me.st.y + 2.05, me.st.z]),
        r = Math.max(5, H * 0.03),
        full = G.charge >= 1;
      ctx.lineWidth = Math.max(2, r * 0.45);
      ctx.strokeStyle = '#2a4478';
      ctx.beginPath();
      ctx.arc(p[0], p[1], r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = full ? (frame % 6 < 3 ? '#fffaf0' : '#ffd23c') : '#ffd23c';
      ctx.lineWidth = Math.max(1.5, r * 0.3);
      ctx.beginPath();
      ctx.arc(p[0], p[1], r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * G.charge);
      ctx.stroke();
    }
    INK.words(W, H, G.words);
  }
  function tick(now) {
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    last = now;
    frame++;
    step(dt);
    R.upload(court.dyn, world.count - court.dyn);
    R.sort(G.eye && G.eye.eye, G.eye && G.eye.target);
    draw();
    fpsN++;
    if (now - fpsT > 1000) {
      G.fps = Math.round((fpsN * 1000) / (now - fpsT));
      if (q.get('fps')) $('fps').textContent = G.fps + ' fps  ' + W + 'x' + H + '  ' + world.count + ' splats';
      fpsT = now;
      fpsN = 0;
    }
    requestAnimationFrame(tick);
  }
  /* for looking at it without a clock: G.run(seconds) steps the world on at sixty frames a second and draws once */
  G.run = secs => {
    for (let i = 0; i < Math.round(secs * 60); i++) {
      frame++;
      step(1 / 60);
    }
    R.upload(court.dyn, world.count - court.dyn);
    R.sort(G.eye && G.eye.eye, G.eye && G.eye.target);
    draw();
  };
  G.who = who;
  G.life = court.life;
  G.start = start;
  G.test = { serve, rivalShot }; // (for looking at one kind of thing or shot on its own: G.next = 'bomb' serves a bomb next)
  $('hint').hidden = true;
  panel('title');
  hud();
  G.ready = true;
  if (q.get('still')) G.run(0.02);
  else requestAnimationFrame(tick);
})();
