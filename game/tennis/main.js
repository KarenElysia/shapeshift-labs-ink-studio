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
  /* (to look for what slows a phone down: the gathering crowd and the turning day are off unless ?crowd=1 and ?clock=1) */
  const OPT = { crowd: q.get('crowd') === '1', clock: q.get('clock') === '1' };
  const court = makeCourt({ makeBuilder, KIT }, { crowd: OPT.crowd ? 34 : 0 }),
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
      aa: q.get('aa') !== '0', // (?aa=0: without smoothed edges, for a slow phone)
      eye: CAM.tall.eye,
      target: CAM.tall.target
    }),
    VIEWS = ['全体', '背中', '鑑賞'],
    /* the two players are drawn as meshes (game/assets/kid.py), each in their own colours, moved by the same bones as their splats */
    ACT = makeActors(R.gl, KID_MESH),
    DRESS = [
      ACT.colors({ skin: 0xf6bd92, blush: 0xee8f86, hair: 0x4e2c63, hoodie: 0xffc83a, trim: 0xfff3d8, shorts: 0x1f9d9f, shortsTrim: 0x6fdcc8, shoe: 0xe23a4e, white: 0xfffaf0, cap: 0xe23a4e, capTrim: 0xa81f3f, eyeWhite: 0xffffff, iris: 0x8a4a28, ink: 0x2a1c40, mouth: 0xb03644, pack: 0x22a6a6, packDark: 0x157585, frame: 0xe23a4e, grip: 0x34345a, string: 0xfffdf5, stripe: 0xe23a4e, sole: 0x565680 }),
      ACT.colors({ skin: 0xd9996c, blush: 0xd4766a, hair: 0xe0622c, hoodie: 0xf26fa6, trim: 0xfff3f8, shorts: 0x37599f, shortsTrim: 0x8fb4f0, shoe: 0x22a6a6, white: 0xfffaf0, cap: 0x22a6a6, capTrim: 0x156b78, eyeWhite: 0xffffff, iris: 0x1f7a72, ink: 0x2a1c40, mouth: 0xa03040, pack: 0x7a52c4, packDark: 0x533592, frame: 0x22a6a6, grip: 0x34345a, string: 0xfffdf5, stripe: 0x22a6a6, sole: 0x565680 })
    ],
    SKIP = [court.meAt, court.meAt + court.me.rig, court.rivalAt, court.rivalAt + court.rival.rig],
    INK = makeInk(ctx),
    SND = makeSound('street-tennis-sound'),
    rnd = (a, b) => a + (b - a) * Math.random(),
    clamp = (v, a, b) => (v < a ? a : v > b ? b : v),
    thing = name => things.find(t => t.spec.name === name);
  /* the looks the picture can take: the button (or V) goes through them, and the choice stays in the browser */
  const LOOKS = [
      { key: 'cel', name: 'セル', style: 1 },
      { key: 'poster', name: 'ポスター', style: 2 },
      { key: 'pixel', name: 'ドット', style: 3, coarse: 2.2 },
      { key: 'brush', name: '筆塗り', style: 0 }
    ],
    LOOK_KEY = 'street-tennis-look';
  let look = 0;
  try {
    const want = q.get('look') || localStorage.getItem(LOOK_KEY);
    look = Math.max(0, LOOKS.findIndex(l => l.key === want));
  } catch (e) {
    /* (the first look, if the browser keeps nothing) */
  }
  let W = 0,
    H = 0,
    inkScale = 1, // (the words and lines are drawn at the screen's own resolution, in art pixels scaled up)
    inkUsed = true,
    tall = true;
  function fit() {
    const cw = window.innerWidth,
      chh = window.innerHeight,
      dpr = window.devicePixelRatio || 1;
    tall = chh >= cw;
    const px = Math.max(1, Math.round((chh * dpr * (LOOKS[look].coarse || 1)) / (tall ? 420 : 300)));
    W = Math.ceil((cw * dpr) / px);
    H = Math.ceil((chh * dpr) / px);
    const fine = Math.min(px, 3);
    R.resize(W, H, fine);
    view.style.imageRendering = fine === px ? 'pixelated' : 'auto';
    inkEl.width = Math.round((W * px) / dpr * Math.min(dpr, 2));
    inkEl.height = Math.round((H * px) / dpr * Math.min(dpr, 2));
    inkScale = inkEl.width / W;
    inkUsed = true;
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
    clock: 0, // seconds into the day's round (?hour=dusk or night starts there; see PERIODS)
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
    tapDir: null,
    replay: null, // the point being shown again
    replayDue: null,
    hitAt: 0,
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
    view: Math.max(0, Math.min(2, (+q.get('cam') || 1) - 1)), // which of the eyes is chosen (VIEWS)
    director: { shot: 'crane', since: 9, cut: true }, // the watching eye: which of its shots it is on, and for how long
    bigAt: -9,
    eye: null // where the eye is now: { eye, target, fov, near }, on its way to where the chosen one wants it
  };
  window.__game = G;
  const say = (str, p, o) => {
    const s = R.project(p);
    INK.say(G.words, str, [s[0], s[1]], o);
  };
  const playing = () => G.mode === 'play';
  /* sounds play in a game, and while the watching eye is chosen; behind the panel the town stays quiet */
  const sfx = (name, arg, always) => {
    if (always || playing() || G.view === 2) SND.play(name, arg);
  };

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
  /* the panel stands over the court between games, except while the watching eye is chosen: then the play is the point, and only a
     small line says how to start */
  function showPanel() {
    const between = !playing() && G.panelKind;
    $('panel').hidden = !between || G.view === 2;
    $('watch').hidden = !between || G.view !== 2;
    $('watch').textContent = G.mode === 'over' ? 'GAME OVER ' + fmt(G.score) + '　タップでもう一度' : 'タップでプレイ開始';
  }
  function panel(kind) {
    const p = $('panel');
    if (kind === 'title') {
      $('pk').textContent = 'スコアアタック';
      $('ph').textContent = '街角テニス';
      $('pb').innerHTML = `<ul class="how">
  <li><b>左半分をドラッグ</b>移動。素早くはじくとダッシュ</li>
  <li><b>右半分をタップ</b>打つ。早いと左、遅いと右へ</li>
  <li><b>フリック↑</b>ドライブ。速く低い。返球が甘くなる</li>
  <li><b>フリック↓</b>ロブ。相手が前なら決まる。返されても浮き球</li>
  <li><b>フリック←</b>スライス。左へ曲がり滑る。返球が遅れる</li>
  <li><b>フリック→</b>トップスピン。右へ曲がり跳ねる。コンボ+2</li>
  <li><b>長押し→離す</b>溜め打ち。高い球はスマッシュ</li>
  <li><b>長押し→フリック</b>溜めた分だけ強い技になる</li>
</ul>
<p class="keys">打つ操作はすべて画面の右半分です。フリックは弾いた瞬間に打ちます。PC：矢印キーで移動、スペースで打つ（長押しで溜め）、I・K・J・Lで↑↓←→の打ち方、Shiftでダッシュ</p>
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
    G.panelKind = kind;
    showPanel();
  }

  // ------------------------------------------------------------ the game's own flow
  function start() {
    G.mode = 'play';
    G.auto = false;
    G.score = 0;
    G.lives = LIVES;
    G.combo = G.maxCombo = G.hits = 0;
    court.life.crowd(0);
    G.gauge = G.fever = 0;
    G.lv = 1;
    G.kind = 0;
    G.overIn = 0;
    G.queued = null;
    forget();
    const b = G.ball;
    b.on = false;
    b.th.write(b.p, turn(b.ax, 0), false);
    G.serveIn = 1.1;
    me.st.x = -5.2;
    me.st.z = 0;
    showPanel();
    sfx('start', null, true);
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
    sfx('over', null, true);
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
      sfx('level');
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
      court.life.crowd(G.combo * 1.3 + 8);
      G.gauge = 0;
      G.punch = 1;
      G.lines = 0.6;
      G.focus = [W / 2, H * 0.45];
      court.life.cheer();
      sfx('fever');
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
        court.life.crowd(0);
        G.fever = 0;
        G.gauge *= 0.5;
        G.shake = Math.max(G.shake, 0.9);
        if (G.lives <= 0) G.overIn = 1.4;
      }
      sfx(why === 'BOOM!' ? 'boom' : why === 'NET' ? 'net' : 'miss');
      if (why === 'BOOM!' || why === 'NET') setTimeout(() => sfx('miss'), 160);
      say(why || 'MISS', at, { size: 1.1, life: 0.9, max: 0.9, col: RED });
    } else {
      gain(why === 'BOOM!' ? 800 : 500, [at[0], at[1] + 0.5, at[2]]);
      if (playing()) G.replayDue = { at: G.t + 0.6, point: G.t, hit: G.hitAt };
      court.life.cheer();
      sfx(why === 'BOOM!' ? 'boom' : 'winner');
      sfx('cheer');
      say(why || 'WINNER!', at, { size: 1.3, life: 1, max: 1 });
    }
    hud();
  }

  // ------------------------------------------------------------ input
  /* The screen is in two halves, so that moving is never taken for a swing. The left half moves: drag to move, and a sudden burst while
     dragging is a dash; it never swings. The right half swings: tap, or hold and let go to charge, or flick for a shot at once: up a
     drive, down a lob, left a slice, right a topspin. Held a while and then flicked, the shot is a stronger one. */
  const touch = new Map(),
    minDim = () => Math.min(window.innerWidth, window.innerHeight),
    flickDir = (dx, dy) => (Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy < 0 ? 'up' : 'down');
  const beginHold = id => {
    G.holdFrom = performance.now();
    G.holdOwner = id;
    G.maxed = false;
  };
  const dropHold = id => {
    if (G.holdOwner !== id) return;
    G.holdFrom = null;
    G.holdOwner = null;
    G.charge = 0;
  };
  /* a flicked shot: at once. Flicked straight away it is uncharged; held first and then flicked, it carries the charge */
  const flick = (id, dir) => {
    const own = id === 'key' ? 'key:plain' : id,
      power = G.holdOwner === own && G.charge > 0.3 ? G.charge : 0;
    dropHold(own);
    G.tap = true;
    G.tapPower = power;
    G.tapDir = dir;
  };
  /* the swing asked for when a press ends: its power is the charge it built */
  const release = id => {
    const held = G.holdOwner === id && G.holdFrom !== null;
    G.tap = true;
    G.tapPower = held ? G.charge : 0;
    G.tapDir = null;
    dropHold(id);
  };
  const tryStart = () => {
    if (G.mode !== 'play' && G.t >= G.startLock) start();
  };
  window.addEventListener(
    'pointerdown',
    e => {
      if (e.target && e.target.closest && e.target.closest('button')) return;
      e.preventDefault();
      if (G.replay) {
        skipReplay();
        touch.set(e.pointerId, { swallow: true });
        return;
      }
      if (!playing()) {
        tryStart();
        touch.set(e.pointerId, { swallow: true });
        return;
      }
      // (the first finger down means no other is: forget any whose lifting was never heard)
      if (e.isPrimary) {
        touch.clear();
        G.stick = [0, 0];
      }
      const moves = e.clientX < window.innerWidth / 2;
      // a new thumb on the moving side takes over from one still there
      if (moves) for (const [id, p] of touch) if (p.moves) touch.delete(id);
      touch.set(e.pointerId, {
        moves,
        x0: e.clientX,
        y0: e.clientY,
        x: e.clientX,
        y: e.clientY,
        hist0: e.timeStamp,
        done: false,
        hist: [{ x: e.clientX, y: e.clientY, t: e.timeStamp }]
      });
      if (moves) G.stick = [0, 0];
      else beginHold(e.pointerId);
    },
    { passive: false }
  );
  /* the samples of a finger, with the times they were taken: a busy page hands over moves in batches, so the ones it held back are
     read too, and speeds come from their own times, not from when they arrived */
  const sample = (p, e) => {
    const list = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
    for (const q of list.length ? list : [e]) p.hist.push({ x: q.clientX, y: q.clientY, t: q.timeStamp || e.timeStamp });
    const last = p.hist[p.hist.length - 1];
    while (p.hist.length > 2 && last.t - p.hist[0].t > 250) p.hist.shift();
    return last;
  };
  /* a flick on the swinging side, as of the samples so far: far enough, and fast enough over its last moment. After a finger has
     rested, its first move is taken to have started just before it was seen */
  const flickOf = p => {
    const h = p.hist,
      last = h[h.length - 1];
    let ref = h.find(q => last.t - q.t <= 110);
    if (ref === last) ref = h[h.length - 2];
    if (!ref) return null;
    const rested = h.length === 2 && last.t - ref.t > 300,
      dt = Math.max(8, rested ? Math.min(last.t - ref.t, 40) : last.t - ref.t),
      dx = last.x - ref.x,
      dy = last.y - ref.y,
      dist = Math.hypot(dx, dy),
      need = Math.max(30, minDim() * 0.075);
    return dist >= need && dist / dt >= need / 100 ? flickDir(dx, dy) : null;
  };
  window.addEventListener('pointermove', e => {
    const p = touch.get(e.pointerId);
    if (!p || p.swallow) return;
    const last = sample(p, e),
      cx = last.x,
      cy = last.y;
    if (!p.moves) {
      // the swinging side: a flick swings at once; a slow slide is nothing, and lets go as a plain swing
      const dir = p.done ? null : flickOf(p);
      if (dir) {
        p.done = true;
        flick(e.pointerId, dir);
      }
      return;
    }
    const dx = cx - p.x,
      dy = cy - p.y,
      reach = Math.max(36, minDim() * 0.11),
      l = Math.hypot(dx, dy),
      k = l < 8 ? 0 : Math.min(1, l / reach) / l;
    G.stick = [-dy * k, dx * k];
    // the place the drag is measured from follows the finger, so that turning back is quick
    if (l > reach * 1.6) {
      p.x += (dx / l) * (l - reach * 1.6);
      p.y += (dy / l) * (l - reach * 1.6);
    }
    // a sudden burst mid-drag is a dash that way
    const h0 = p.hist.find(h => last.t - h.t <= 90) || p.hist[0],
      fdt = (last.t - h0.t) / 1000,
      fx_ = cx - h0.x,
      fy_ = cy - h0.y,
      sp = fdt > 0.015 ? Math.hypot(fx_, fy_) / fdt : 0;
    if (last.t - p.hist0 > 260 && sp > Math.max(900, minDim() * 2.6) && G.dashCool <= 0) {
      const l2 = Math.hypot(fx_, fy_);
      G.dashReq = [-fy_ / l2, fx_ / l2];
      p.hist = [last];
    }
  });
  const lift = e => {
    const p = touch.get(e.pointerId);
    if (!p) return;
    touch.delete(e.pointerId);
    if (p.swallow) return;
    if (p.moves) {
      G.stick = [0, 0];
      return;
    }
    if (p.done) return;
    // a flick so quick that no move was seen before the finger left; otherwise a plain swing, as strong as the charge it built
    sample(p, e);
    const dir = flickOf(p);
    if (dir) flick(e.pointerId, dir);
    else release(e.pointerId);
  };
  window.addEventListener('pointerup', lift);
  window.addEventListener('pointercancel', lift);
  const KEYS = { ArrowUp: 'f', KeyW: 'f', ArrowDown: 'b', KeyS: 'b', ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r' },
    SHOT_KEYS = { Space: 'plain', Enter: 'plain', KeyZ: 'plain', KeyI: 'up', KeyK: 'down', KeyJ: 'left', KeyL: 'right' };
  window.addEventListener('keydown', e => {
    if (G.replay && /^(Space|Enter|Escape|Key[ZIJKLX]|Shift(Left|Right))$/.test(e.code)) {
      e.preventDefault();
      if (!e.repeat) skipReplay();
      return;
    }
    if (KEYS[e.code]) {
      G.keys[KEYS[e.code]] = true;
      e.preventDefault();
    } else if (SHOT_KEYS[e.code]) {
      e.preventDefault();
      if (e.repeat) return;
      if (!playing()) tryStart();
      else if (SHOT_KEYS[e.code] === 'plain') beginHold('key:plain');
      else flick('key', SHOT_KEYS[e.code]);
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
    else if (SHOT_KEYS[e.code] === 'plain' && G.holdOwner === 'key:plain') release('key:plain');
  });
  /* the time of day goes round by itself: day, dusk, night, each fading into the next; the button shows which, and moves it on */
  const PERIODS = [
      { name: '昼', pal: court.themes.day, flash: [0xff7a66, 0xd9604f], dur: 75 },
      { name: '夕方', pal: court.themes.dusk, flash: [0x4a3486, 0x3a2670], dur: 55 },
      { name: '夜', pal: court.themes.night, flash: [0x1d5f8a, 0x164a6c], dur: 45 }
    ],
    CYCLE = PERIODS.reduce((a, p) => a + p.dur, 0),
    FADE = 9,
    mixed = new Map();
  const mixHex = (a, b, u) => {
    const c = k => Math.round(((a >> k) & 255) * (1 - u) + ((b >> k) & 255) * u);
    return (c(16) << 16) | (c(8) << 8) | c(0);
  };
  const periodAt = clock => {
    let t = ((clock % CYCLE) + CYCLE) % CYCLE,
      i = 0;
    while (t >= PERIODS[i].dur) t -= PERIODS[i++].dur;
    const u = t > PERIODS[i].dur - FADE ? (t - (PERIODS[i].dur - FADE)) / FADE : 0;
    return { i, u: u * u * (3 - 2 * u) };
  };
  /* the palette and the flash of this moment (kept by steps, so that a fade does not make a new palette every frame) */
  const sky = () => {
    const { i, u } = periodAt(G.clock),
      j = (i + 1) % PERIODS.length,
      k = Math.round(u * 48),
      key = i + ':' + k;
    if (!mixed.has(key)) {
      const A = PERIODS[i],
        B = PERIODS[j];
      mixed.set(key, {
        pal: A.pal.map((h, n) => mixHex(h, B.pal[n], k / 48)),
        flash: A.flash.map((h, n) => mixHex(h, B.flash[n], k / 48))
      });
    }
    return mixed.get(key);
  };
  G.clock = { dusk: 1, night: 2 }[q.get('hour')] ? PERIODS.slice(0, { dusk: 1, night: 2 }[q.get('hour')]).reduce((a, p) => a + p.dur, 0) : 0;
  let shownPeriod = -1;
  const setHour = () => {
    const { i } = periodAt(G.clock);
    if (i === shownPeriod) return;
    shownPeriod = i;
    $('hour').textContent = PERIODS[i].name;
    $('hour').title = OPT.clock ? '時間は自動で進みます。押すと次の時間帯へ' : '押すと次の時間帯へ';
  };
  $('hour').addEventListener('click', e => {
    const { i } = periodAt(G.clock);
    let start = 0;
    for (let n = 0; n <= i; n++) start += PERIODS[n].dur;
    G.clock = start + Math.floor(G.clock / CYCLE) * CYCLE;
    setHour();
    sfx('click', null, true);
    e.currentTarget.blur(); // (or Space, which swings, would press it again)
  });
  setHour();
  const camButtons = Array.from(document.querySelectorAll('#cams button[data-cam]'));
  const setLook = i => {
    look = (i + LOOKS.length) % LOOKS.length;
    $('look').textContent = '画風 ' + LOOKS[look].name;
    try {
      localStorage.setItem(LOOK_KEY, LOOKS[look].key);
    } catch (e) {
      /* (it stays as chosen for this visit) */
    }
    fit();
  };
  $('look').addEventListener('click', e => {
    setLook(look + 1);
    sfx('click', null, true);
    e.currentTarget.blur();
  });
  window.addEventListener('keydown', e => {
    if (e.code === 'KeyV') setLook(look + 1);
  });
  setLook(look);
  const setSound = () => {
    $('sound').textContent = SND.on ? '音 ON' : '音 OFF';
    $('sound').setAttribute('aria-pressed', SND.on ? 'true' : 'false');
  };
  $('sound').addEventListener('click', e => {
    SND.toggle();
    setSound();
    sfx('click', null, true);
    e.currentTarget.blur();
  });
  setSound();
  const setMusic = () => {
    $('bgm').textContent = SND.musicOn ? 'BGM ON' : 'BGM OFF';
    $('bgm').setAttribute('aria-pressed', SND.musicOn ? 'true' : 'false');
  };
  $('bgm').addEventListener('click', e => {
    SND.toggleMusic();
    setMusic();
    sfx('click', null, true);
    e.currentTarget.blur();
  });
  setMusic();
  const setView = i => {
    G.view = (i + VIEWS.length) % VIEWS.length;
    camButtons.forEach((b, k) => b.setAttribute('aria-pressed', k === G.view ? 'true' : 'false'));
    if (G.panelKind) showPanel();
  };
  camButtons.forEach((b, k) =>
    b.addEventListener('click', () => {
      setView(k);
      sfx('click', null, true);
      b.blur();
    })
  );
  window.addEventListener('keydown', e => {
    const n = /^(Digit|Numpad)([1-3])$/.exec(e.code);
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
    b.shot = null;
    b.bounceK = 1;
    b.chance = false;
    b.fuse = b.th.spec.name === 'bomb' ? 3.4 : null;
    b.p = [rival.st.x - 0.6, 1.5, rival.st.z];
    b.ax = [0, 0, 1];
    send(b, rnd(-5.6, -3.4), rnd(-1.6, 1.6), 1.1);
    say(b.th.spec.name + '!', [b.p[0], 2.6, b.p[2]], { size: 0.9, life: 0.8, max: 0.8 });
    sfx('serve');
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
        if (b.by === 'rival') sfx('net');
        end(b.by, 'NET');
      }
      // the bomb's fuse
      if (b.fuse !== null && !b.gone) {
        if (Math.floor(b.fuse * (b.fuse < 1.5 ? 16 : 8)) !== Math.floor((b.fuse - dt) * (b.fuse < 1.5 ? 16 : 8))) sfx('fuse');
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
        b.v[1] = -b.v[1] * spec.bounce * (b.bounces === 0 ? b.bounceK || 1 : 1);
        b.v[0] *= 0.8;
        b.v[2] *= 0.8;
        b.bounces++;
        fx.ring(b.p[0], 0.08, b.p[2], 6, 0.12, 0.7, 0.3, 14, 0.035);
        sfx('bounce');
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
        v[1] = -v[1] * b.th.spec.bounce * (n === 0 ? b.bounceK || 1 : 1);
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
  const SWING = 0.34,
    SHOTS = { up: 'DRIVE', down: 'LOB', left: 'SLICE', right: 'TOPSPIN' };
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
      prev = b.shot,
      at = [rival.st.x - 0.4, 2.5, rival.st.z],
      late = prev === 'left' ? 0.25 : 0, // (a slice leaves them late: their reply comes slower)
      base = Math.max(0.7, 1.1 - 0.07 * lv) + late,
      kinds = [
        ['normal', 2],
        ['fast', 0.35 * (lv - 1)],
        ['curve', 0.4 * (lv - 1)],
        ['lob', lv >= 2 ? 0.3 : 0],
        ['drop', lv >= 3 ? 0.3 : 0]
      ];
    b.shot = 'rival';
    b.bounceK = 1;
    b.chance = false;
    // a lob they got back is a floater, there to be smashed; a drive mostly gets a weak, short reply
    if (prev === 'down') {
      send(b, rnd(-4.8, -3.2), rnd(-1.4, 1.4), 1.75);
      b.chance = true;
      say('CHANCE!', at, { size: 0.9, life: 0.8, max: 0.8, col: '#f58a2c' });
      return;
    }
    if (prev === 'up' && Math.random() < 0.7) {
      send(b, rnd(-3.4, -2.2), rnd(-1.8, 1.8), base + 0.3);
      say('weak', at, { size: 0.7, life: 0.6, max: 0.6 });
      return;
    }
    let r = Math.random() * kinds.reduce((a, k) => a + k[1], 0),
      kind = 'normal';
    for (const k of kinds) if ((r -= k[1]) < 0) {
      kind = k[0];
      break;
    }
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
        smash = b.p[1] > 1.55 && power > 0.3 && !w.dir,
        hot = G.fever > 0 ? 0.85 : 1,
        time = Math.max(0.4, (1.04 - 0.42 * good) * (1 - 0.22 * front) * (1 - 0.4 * power) * hot),
        dir = smash ? null : w.dir;
      /* a flick as it is hit picks the shot: up a drive (fast and low), down a lob (high and deep), left a slice (bends left and skids),
         right a topspin (bends right and kicks up) */
      b.bounceK = 1;
      if (smash) send(b, 3 + 2.6 * good, tz, Math.max(0.4, 0.55 - 0.12 * power));
      else if (dir === 'up') send(b, 5.4 + 1.2 * good + 0.3 * power, tz * 0.6, Math.max(0.34 - 0.08 * power, time * 0.68));
      else if (dir === 'down') send(b, 6.5 + 0.6 * good + 0.3 * power, tz * (0.7 + 0.5 * power), 1.45 + 0.15 * good + 0.25 * power);
      else if (dir === 'left' || dir === 'right') {
        const sd = dir === 'left' ? -1 : 1;
        send(b, 4.2 + 2 * good, sd * (1.3 + 1.1 * good + 0.3 * power), time * 1.1, sd * (7 + 9 * power));
        b.bounceK = sd < 0 ? 0.42 - 0.2 * power : 1.32 + 0.28 * power;
      } else send(b, 2.6 + 3.9 * good - 0.8 * front + power * 0.5, tz, time);
      b.shot = smash ? 'smash' : dir || 'flat';
      b.chance = false;
      b.winner =
        (power >= 0.75 && good >= 0.4) || (smash && power > 0.45) || (G.fever > 0 && good > 0.8) || (dir === 'down' && rival.st.x < 4.3 && good > 0.3);
      big = good > 0.8 || power >= 0.6 || smash || (dir === 'up' && good > 0.6);
      label = smash ? 'SMASH!' : dir ? (power > 0 ? 'POWER ' : '') + SHOTS[dir] + '!' : diving ? 'DIVE!' : power >= 0.75 ? 'POWER!' : good > 0.8 ? 'NICE!' : '';
      if (diving && dir) label = 'DIVE ' + label;
      G.combo += dir === 'right' ? 2 : 1;
      // the longer it goes, the more of the town comes to watch
      court.life.crowd(G.combo * 1.3 + (G.fever > 0 ? 8 : 0));
      court.life.hop();
      if (OPT.crowd && G.combo >= 12 && G.combo - (dir === 'right' ? 2 : 1) < 12)
        say('人が集まってきた!', [st.x + 1, 2.8, st.z], { size: 0.8, life: 1.2, max: 1.2, col: '#146b78' });
      G.hits++;
      G.hitAt = G.t;
      G.maxCombo = Math.max(G.maxCombo, G.combo);
      if (big) G.bigAt = G.t;
      gain(
        100 + (good > 0.8 ? 100 : 0) + (smash ? 250 : power >= 0.75 ? 150 : 0) + (diving ? 150 : 0) + (dir === 'up' ? 150 : 0),
        [b.p[0], b.p[1] + 0.4, b.p[2]]
      );
      addGauge(0.09 + (good > 0.8 ? 0.1 : 0) + (smash || power >= 0.75 ? 0.12 : 0) + (diving ? 0.06 : 0) + (dir === 'left' ? 0.12 : 0));
      if (G.combo >= 5 && Math.floor(G.combo / 5) > Math.floor((G.combo - (dir === 'right' ? 2 : 1)) / 5)) sfx('combo', G.combo);
      if (G.combo > 0 && G.combo % 5 === 0)
        say(G.combo + ' COMBO!', [st.x + 0.5, 2.3, st.z], { size: 0.9, life: 0.9, max: 0.9, col: '#d83a8c' });
      G.shots.push({ early: +early.toFixed(2), good: +good.toFixed(2), power: +power.toFixed(2), dir: b.shot, winner: b.winner, vz: +b.v[2].toFixed(2), curve: b.curve });
      if (G.shots.length > 40) G.shots.shift();
    } else {
      rivalShot(b);
      w.home[0] = rnd(3.0, 6.2); // (where they wait next: up close, a lob goes over them)
    }
    b.ax = [0, 0, -w.s];
    fx.sparks(b.p[0], b.p[1], b.p[2], 27, big ? 16 : 7, big ? 9 : 5, -w.s, 0);
    w.ch.react('spring', { dur: 0.5, k: big ? 0.7 : 0.35 });
    // the sound of it: a crack for a great one, a pok for the rest, a little higher for a drive and lower for a lob
    const pitch = { up: 1.25, down: 0.8, left: 0.95, right: 1.1 }[mine ? w.dir : ''] || (mine ? 1 : 0.85);
    if (!mine) sfx('hit', pitch);
    else if (b.shot === 'smash') sfx('smash');
    else sfx(big ? 'big' : 'hit', pitch);
    if (big) {
      court.life.cheer();
      sfx('cheer');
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
      /* a swing asked for while the last one is still going is kept for a moment and made the instant the racket is free, so that
         an early tap or flick is not lost */
      if (G.tap) G.queued = { power: G.tapPower, dir: G.tapDir, until: G.t + 0.3 };
      if (G.queued && G.t > G.queued.until) G.queued = null;
      if (G.queued && st.atk < 0 && st.cast < 0) {
        attack = true;
        power = G.queued.power;
        w.dir = G.queued.dir;
        G.queued = null;
      }
      if (G.dashReq && G.dashCool <= 0 && st.dash <= 0) {
        w.inp.face = Math.atan2(G.dashReq[1], G.dashReq[0] * 0.8);
        w.inp.dash = true;
      }
      G.dashReq = null;
    } else {
      const o = think(w);
      attack = o.want && w.cool <= 0;
      power = w.next;
      if (attack && isMe) w.dir = [null, null, 'up', 'down', 'left', 'right'][Math.floor(Math.random() * 6)]; // (the demo shows them all)
      if (w.dir && Math.random() < 0.5) power = 0;
      if (o.dive && w.dcool <= 0 && st.dash <= 0) {
        w.inp.face = o.dir;
        w.inp.dash = true;
        w.dcool = 1.3;
      }
      if (isMe) w.inp.move *= 0.75;
    }
    if (isMe) G.tap = false;
    if (w.inp.dash) {
      if (isMe) sfx('dash');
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
    if (was < 0 && st.atk >= 0) {
      w.swing = 0;
      if (isMe) sfx('swing');
    }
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

  // ------------------------------------------------------------ the replay
  /* While a game goes on, the players, what is in the air and the sparks are noted 24 times a second (the last few seconds are kept).
     When a point is won, the three seconds before it are shown again: slow at the winning stroke, from low and close eyes, with the
     town moving on behind. A tap goes straight back to the game. */
  const RATE = 24,
    KEEP = 90, // frames held: a little under four seconds
    FIRST = court.hero * 16,
    SIZE = world.count * 16 - FIRST,
    tape = [];
  let taped = 0,
    tapedAt = -1;
  function record() {
    if (G.t - tapedAt < 1 / RATE && G.t >= tapedAt) return;
    tapedAt = G.t;
    const f = tape[taped % KEEP] || (tape[taped % KEEP] = { data: new Float32Array(SIZE) });
    f.data.set(world.data.subarray(FIRST));
    f.bones = pose();
    f.t = G.t;
    f.ball = G.ball.p.slice();
    f.me = [me.st.x, me.st.z];
    f.rival = [rival.st.x, rival.st.z];
    taped++;
  }
  const forget = () => {
    taped = 0;
    G.replayDue = null;
  };
  function startReplay() {
    const due = G.replayDue,
      frames = [];
    G.replayDue = null;
    for (let i = Math.max(0, taped - KEEP); i < taped; i++) {
      const f = tape[i % KEEP];
      if (f.t >= due.point - 3 && f.t <= G.t) frames.push(f);
    }
    if (frames.length < RATE) return;
    G.replay = {
      frames,
      t: frames[0].t,
      end: frames[frames.length - 1].t,
      hit: Math.max(frames[0].t + 0.3, due.hit),
      point: due.point,
      real: 0,
      i: 0,
      flash: 0,
      me: frames[0].me,
      live: world.data.slice(FIRST) // (put back afterwards)
    };
    G.words = [];
    G.lines = G.shake = G.punch = G.flash = 0;
    G.stick = [0, 0];
    G.holdFrom = G.holdOwner = null;
    G.charge = 0;
    G.tap = false;
    G.queued = G.dashReq = null;
    SND.hum(0);
    sfx('dash');
    document.body.classList.add('replaying');
  }
  function endReplay() {
    world.data.set(G.replay.live, FIRST);
    G.replay = null;
    G.eye = null;
    G.director.cut = true;
    G.lines = G.flash = 0;
    forget();
    document.body.classList.remove('replaying');
  }
  const skipReplay = () => {
    if (G.replay && G.replay.real > 0.45) endReplay();
  };
  function stepReplay(dt) {
    const P = G.replay,
      was = P.t,
      speed = Math.abs(P.t - P.hit) < 0.14 ? 0.28 : P.t > P.point - 0.25 ? 0.55 : 1.05;
    P.real += dt;
    P.t += dt * speed;
    SND.music('replay');
    if (was < P.hit && P.t >= P.hit) {
      sfx('big', 0.8);
      P.flash = 0.09;
      G.lines = 0.7;
      G.focus = [W / 2, H * 0.48];
    }
    if (was < P.point && P.t >= P.point) {
      sfx('winner');
      sfx('cheer');
      G.lines = 0.5;
      G.focus = [W / 2, H * 0.48];
    }
    P.flash = Math.max(0, P.flash - dt);
    G.flash = P.flash > 0 ? 1 : 0;
    G.lines = Math.max(0, G.lines - dt);
    // the moment between two notes of the tape
    const F = P.frames;
    while (P.i < F.length - 2 && F[P.i + 1].t <= P.t) P.i++;
    const a = F[P.i],
      b = F[P.i + 1] || a,
      u = b.t > a.t ? clamp((P.t - a.t) / (b.t - a.t), 0, 1) : 0,
      out = world.data;
    out.set(a.data, FIRST);
    for (let k = 0; k < SIZE; k += 16)
      if (a.data[k + 1] > -30 && b.data[k + 1] > -30)
        for (let c = 0; c < 3; c++) {
          const d = b.data[k + c] - a.data[k + c];
          if (d < 0.8 && d > -0.8) out[FIRST + k + c] = a.data[k + c] + d * u;
        }
    court.life.update(dt * speed, G.t + (P.t - P.end));
    const mix = (p, q) => p.map((v, n) => v + (q[n] - v) * u);
    P.me = mix(a.me, b.me);
    P.bones = a.bones.map((p, n) => mix(p, b.bones[n]));
    G.eye = replayEye(P, mix(a.ball, b.ball), P.me);
    if (P.t >= P.end + 0.1) endReplay();
  }
  /* four eyes, one after another: low and circling the player as they wind up; close at their feet for the stroke; behind the thing as
     it flies; and down on the ground where it lands, looking back */
  function replayEye(P, ball, m) {
    const since = P.t - P.hit;
    if (since < -0.5) {
      const a = 2.5 + (since + 1.6) * 0.55;
      return {
        eye: [m[0] + Math.cos(a) * 3.6, 0.7, m[1] + Math.sin(a) * 3.6],
        target: [m[0] + 0.6, 1.0, m[1]],
        fov: tall ? 54 : 42,
        near: 0.6
      };
    }
    if (since < 0.14) {
      const k = clamp((since + 0.5) / 0.64, 0, 1);
      return {
        eye: [m[0] + 2.9 - 0.7 * k, 0.4, m[1] + 1.9 - 0.4 * k],
        target: [m[0] + 0.2, 1.05, m[1] + 0.1],
        fov: (tall ? 52 : 40) - 8 * k,
        near: 0.5
      };
    }
    if (P.t < P.point - 0.3)
      return {
        eye: [ball[0] - 2.6, Math.max(0.7, ball[1] + 0.7), ball[2] + 0.5],
        target: [ball[0] + 2.2, Math.max(0.3, ball[1] - 0.2), ball[2]],
        fov: tall ? 64 : 50,
        near: 0.6
      };
    const k = clamp((P.t - P.point + 0.3) / 0.9, 0, 1);
    return {
      eye: [clamp(ball[0] + 2.8, -CX, CX + 1.2), 0.45 + 1.4 * k, clamp(ball[2] - 2.2, -4.2, 4.2)],
      target: [ball[0] - 0.6, 0.6, ball[2] + 0.2],
      fov: tall ? 56 : 44,
      near: 0.6
    };
  }

  // ------------------------------------------------------------ the players' bones, as the mesh takes them
  const pose = () =>
    [me, rival].map(ch => {
      const { M, T } = ch.bones(),
        a = new Float32Array(120);
      for (let b = 0; b < 10; b++)
        for (let r = 0; r < 3; r++) a.set([M[b][r * 3], M[b][r * 3 + 1], M[b][r * 3 + 2], T[b][r]], b * 12 + r * 4);
      return a;
    });

  // ------------------------------------------------------------ the frame
  let last = 0,
    fpsT = 0,
    fpsN = 0,
    frame = 0,
    lineSeed = 1;
  function step(dt) {
    if (G.replay) return stepReplay(dt);
    SND.music(G.mode === 'over' ? 'over' : G.fever > 0 ? 'fever' : 'play');
    if (G.stop > 0) {
      G.stop -= dt;
      G.flash = G.stop > 0.03 ? 1 : 0;
      return;
    }
    G.flash = 0;
    G.t += dt;
    if (OPT.clock) G.clock += dt;
    setHour();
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
        sfx('max');
        fx.ring(me.st.x, 0.08, me.st.z, 27, 0.2, 1.4, 0.3, 18, 0.05);
        say('MAX', [me.st.x, 2.2, me.st.z], { size: 0.7, life: 0.5, max: 0.5, col: '#f58a2c' });
      }
    } else G.charge = 0;
    SND.hum(playing() ? G.charge : 0);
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
      if (l && l[0] < 0) fx.ring(l[0], 0.08, l[2], b.chance ? 26 : 24, 0.18, b.chance ? 0.8 : 0.42, 0.2, b.chance ? 18 : 12, 0.03);
    }
    court.life.update(dt, G.t);
    fx.update(dt);
    if (playing()) {
      record();
      if (G.replayDue && G.t >= G.replayDue.at) startReplay();
    }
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
    if (G.view === 2) direct(dt);
    const want = aim(G.view, b),
      cut = G.view === 2 && G.director.cut,
      e = G.eye && !cut ? G.eye : (G.eye = { eye: want.eye.slice(), target: want.target.slice(), fov: want.fov, near: want.near }),
      ke = 1 - Math.exp(-dt * (G.view === 2 ? want.follow || 6 : 4.5));
    G.director.cut = false;
    for (let i = 0; i < 3; i++) {
      e.eye[i] += (want.eye[i] - e.eye[i]) * ke;
      e.target[i] += (want.target[i] - e.target[i]) * ke;
    }
    e.fov += (want.fov - e.fov) * ke;
    e.near = (e.near || 0.25) + ((want.near || 0.25) - (e.near || 0.25)) * ke;
  }
  /* The watching eye cuts between five shots as the play goes, like a broadcast: high over the court and slowly circling between
     points; over the rival's shoulder as they hit; low in front of the player looking up as the thing comes to them; chasing a great shot
     close behind it; and low from the pavement, side on to the player, in a long rally. A cut waits a moment after the last one, unless
     something big happens. */
  function direct(dt) {
    const D = G.director,
      b = G.ball;
    D.since += dt;
    let want = D.shot,
      now = false;
    if (!b.on || b.dead > 0 || b.gone) want = 'crane';
    else if (b.by === 'me' && G.t - G.bigAt < 0.12) {
      want = 'chase';
      now = true;
    } else if (b.by === 'rival') {
      const m = meet(-1);
      want = m && m.t < 0.6 ? 'hero' : 'rival';
    } else if (b.by === 'me') want = D.shot === 'chase' && D.since < 0.9 ? 'chase' : G.combo >= 4 ? 'net' : 'rival';
    if (want !== D.shot && (now || D.since > 0.9)) {
      D.shot = want;
      D.since = 0;
      D.cut = true;
    }
  }
  /* where each of the eyes wants to be: 0 from high behind, the whole court; 1 just behind the player's back; 2 the watching eye */
  function aim(v, b) {
    const st = me.st,
      rs = rival.st,
      bp = b.on ? b.p : [st.x + 3, 1, st.z],
      bz = b.on ? b.p[2] : st.z,
      c = G.cam;
    if (v === 1)
      return {
        eye: [st.x - 3.5, 2.35, st.z * 0.75 + 0.45],
        target: [st.x + 2.8, 0.95, st.z * 0.5 + bz * 0.2],
        fov: tall ? 60 : 46
      };
    if (v === 2) {
      const shot = G.director.shot;
      if (shot === 'rival')
        return {
          // (kept in front of the crowd that gathers behind the far end)
          eye: [Math.min(rs.x + 2.2, CX + 1.0), 2.5, rs.z + 0.9],
          target: [(st.x + bp[0]) / 2, 0.9, (st.z + bp[2]) / 2],
          fov: tall ? 56 : 44,
          near: 0.6
        };
      if (shot === 'hero')
        return {
          eye: [st.x + 3.4, 0.45, st.z + 2.1],
          target: [st.x - 0.3, 1.15, st.z],
          fov: tall ? 56 : 44,
          near: 0.6,
          follow: 8
        };
      if (shot === 'chase' && b.on) {
        const l = Math.hypot(b.v[0], b.v[2]) || 1,
          fx_ = b.v[0] / l,
          fz = b.v[2] / l;
        return {
          eye: [bp[0] - fx_ * 2.8, Math.max(0.45, bp[1] + 0.65), bp[2] - fz * 2.8],
          target: [bp[0] + fx_ * 3, Math.max(0.3, bp[1] - 0.2), bp[2] + fz * 3],
          fov: tall ? 66 : 52,
          near: 0.6,
          follow: 14
        };
      }
      if (shot === 'net') {
        // (low from the pavement, level with the play, the trees and posts between left out)
        const mx = st.x + (tall ? 0.25 : 0.9);
        return {
          eye: [mx, 0.65, -(CZ + 1.6)],
          target: [mx, 1.0, st.z * 0.6],
          fov: tall ? 60 : 50,
          near: 1.3,
          follow: 5
        };
      }
      const a = G.t * 0.12;
      return {
        eye: [-1.5 + Math.cos(a) * 8.5, 9, Math.sin(a) * 4.3],
        target: [0, 0.4, 0],
        fov: tall ? 56 : 44,
        follow: 3
      };
    }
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
    const bones = (G.replay && G.replay.bones) || pose(),
      pal = sky().pal,
      white = [(pal[6] >> 16) & 255, (pal[6] >> 8) & 255, pal[6] & 255].map((v, i) => v / [255, 250, 240][i]);
    R.draw({
      skip: SKIP,
      over: c => {
        c.sun = court.sun;
        // the hour's light on them: the colour white has become
        c.tint = white.map(v => Math.min(1.02, 0.25 + 0.75 * v));
        ACT.draw(c, [
          { colors: DRESS[0], bones: bones[0] },
          { colors: DRESS[1], bones: bones[1] }
        ]);
      },
      eye,
      target: tgt,
      fov: G.eye.fov - 5 * k - (G.charge > 0 ? 4 * G.charge : 0),
      near: G.eye.near,
      time: G.t,
      pal: sky().pal,
      style: LOOKS[look].style,
      flash: G.flash,
      flashCols: sky().flash,
      shake: [Math.sin(frame * 2.7) * sk, Math.cos(frame * 3.9) * sk],
      deep: (() => {
        const at = G.replay ? G.replay.me : [me.st.x, me.st.z],
          d = Math.hypot(at[0] - eye[0], 1 - eye[1], at[1] - eye[2]);
        return [Math.max(0.3, d - 3), d + 32];
      })()
    });
    // the layer over the picture is drawn only while it has something on it (it is drawn large, for smooth words, and costs a phone)
    const busy = !!G.replay || G.lines > 0 || G.fever > 0 || G.charge > 0 || G.words.length > 0;
    if (!busy && !inkUsed) return;
    inkUsed = busy;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, inkEl.width, inkEl.height);
    if (!busy) return;
    ctx.setTransform(inkScale, 0, 0, inkScale, 0, 0);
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
    if (G.replay) frameReplay();
  }
  /* the replay's frame: bars above and below, its name, and how to leave */
  function frameReplay() {
    const bar = Math.round(H * 0.085 * clamp(G.replay.real * 5, 0, 1)),
      font = px => `900 ${Math.round(px)}px "M PLUS Rounded 1c", "Hiragino Maru Gothic ProN", sans-serif`;
    ctx.fillStyle = '#14204a';
    ctx.fillRect(0, 0, W, bar);
    ctx.fillRect(0, H - bar, W, bar);
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.font = font(H * 0.032);
    ctx.fillStyle = frame % 40 < 28 ? '#ff4d67' : '#14204a';
    ctx.beginPath();
    ctx.arc(W * 0.07, bar * 0.6, H * 0.008, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fffaf0';
    ctx.fillText('REPLAY', W * 0.11, bar * 0.6);
    ctx.textAlign = 'center';
    ctx.font = font(H * 0.019);
    ctx.fillText('タップでスキップ', W / 2, H - bar / 2);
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
  G.snd = SND;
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
