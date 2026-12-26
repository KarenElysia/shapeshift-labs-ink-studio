/* Small sounds made on the spot with Web Audio: no files. The browser lets sound start only after a tap or a key, so the context is
   made at the first one.
     const SND = makeSound(key)       key: where on/off is remembered in the browser
     SND.play(name, arg)              one of SOUNDS below; arg is a pitch or a count where a sound takes one
     SND.hum(level)                   a rising tone while something charges: 0 stops it
     SND.toggle()  SND.on             sound on or off
     SND.music(mode)                  the tune that goes round: 'play', 'fever' (busier), 'replay' (muffled), 'over' (quiet)
     SND.toggleMusic()  SND.musicOn   the tune on or off, apart from the other sounds */
function makeSound(key) {
  let ac = null,
    out = null,
    noise = null,
    hum = null,
    on = true,
    tune = true,
    mode = 'play',
    band = null, // { gain, filter }: where the tune goes
    next = 0,
    step = 0;
  try {
    on = localStorage.getItem(key) !== 'off';
    tune = localStorage.getItem(key + '-bgm') !== 'off';
  } catch (e) {
    /* (on, if the browser keeps nothing) */
  }
  const wake = () => {
    if (!ac) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ac = new AC();
      out = ac.createGain();
      out.gain.value = on ? 0.55 : 0;
      const squash = ac.createDynamicsCompressor();
      out.connect(squash);
      squash.connect(ac.destination);
      noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const gain = ac.createGain(),
        filter = ac.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 12000;
      gain.gain.value = tune ? 0.5 : 0;
      filter.connect(gain);
      gain.connect(out);
      band = { gain, filter };
      setInterval(play, 40);
      document.addEventListener('visibilitychange', () => (document.hidden ? ac.suspend() : ac.resume()));
    }
    if (ac.state === 'suspended') ac.resume();
  };
  addEventListener('pointerdown', wake, true);
  addEventListener('keydown', wake, true);
  const env = (g, t, vol, att, dur) => {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + att);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  };
  /* a tone: freq, how long; o.to slides to that pitch, o.type the wave, o.vol, o.at how long from now, o.att the attack */
  const tone = (freq, dur, o) => {
    o = o || {};
    const t = ac.currentTime + (o.at || 0),
      osc = ac.createOscillator(),
      g = ac.createGain();
    osc.type = o.type || 'square';
    osc.frequency.setValueAtTime(freq, t);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t + dur);
    env(g, t, o.vol || 0.2, o.att || 0.005, dur);
    osc.connect(g);
    g.connect(o.bus || out);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  };
  /* a hiss through a band: o.f its middle, o.to slides there, o.q how narrow */
  const hiss = (dur, o) => {
    o = o || {};
    const t = ac.currentTime + (o.at || 0),
      src = ac.createBufferSource(),
      f = ac.createBiquadFilter(),
      g = ac.createGain();
    src.buffer = noise;
    src.loop = true;
    f.type = 'bandpass';
    f.Q.value = o.q || 1;
    f.frequency.setValueAtTime(o.f || 1000, t);
    if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, t + dur);
    env(g, t, o.vol || 0.2, o.att || 0.005, dur);
    src.connect(f);
    f.connect(g);
    g.connect(o.bus || out);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.05);
  };
  /* ---------------- the tune: our own, eight bars of swung pop-funk going round. Drums, a bouncing bass, chord stabs and a melody,
     each note booked a little ahead of its time */
  const BPM = 108,
    STEP = 60 / BPM / 4, // a sixteenth
    hz = m => 440 * Math.pow(2, (m - 69) / 12),
    // [bass note, chord] a bar
    BARS = [
      [43, [58, 62, 65, 69]],
      [36, [58, 60, 64, 69]],
      [41, [57, 60, 64, 69]],
      [38, [57, 60, 65, 69]],
      [46, [57, 62, 65, 69]],
      [45, [55, 60, 64, 67]],
      [43, [58, 62, 65, 70]],
      [36, [58, 62, 64, 67]]
    ],
    // the melody: for each bar, [sixteenth, note, how many sixteenths]
    TUNE = [
      [[0, 74, 2], [3, 77, 1], [4, 79, 2], [7, 77, 1], [10, 74, 3]],
      [[0, 72, 2], [2, 74, 1], [4, 76, 3], [10, 79, 2], [13, 76, 2]],
      [[0, 81, 3], [4, 79, 1], [6, 76, 2], [8, 72, 4]],
      [[2, 74, 1], [3, 76, 1], [4, 77, 2], [8, 74, 2], [11, 72, 3]],
      [[0, 74, 2], [3, 77, 1], [4, 81, 2], [7, 82, 1], [10, 81, 3]],
      [[0, 79, 2], [4, 76, 2], [7, 79, 1], [8, 76, 2], [12, 72, 3]],
      [[0, 74, 1], [2, 77, 1], [4, 82, 3], [8, 81, 1], [10, 79, 1], [12, 77, 2]],
      [[0, 76, 2], [3, 74, 1], [6, 72, 2], [10, 70, 1], [12, 69, 1], [14, 72, 2]]
    ];
  function book(n, when) {
    const bar = Math.floor(n / 16) % BARS.length,
      i = n % 16,
      [root, chord] = BARS[bar],
      at = when - ac.currentTime + (i % 2 ? STEP * 0.22 : 0), // (the swing)
      o = x => Object.assign({ at, bus: band.filter }, x),
      hot = mode === 'fever';
    // drums
    if (i === 0 || i === 7 || i === 10 || (hot && i === 4)) tone(130, 0.14, o({ type: 'sine', vol: 0.5, to: 45 }));
    if (i === 4 || i === 12) {
      hiss(0.12, o({ f: 1800, q: 0.7, vol: 0.2 }));
      tone(190, 0.08, o({ type: 'triangle', vol: 0.14, to: 120 }));
    }
    if (i % 2 === 0 || hot) hiss(i === 14 ? 0.14 : 0.03, o({ f: 8000, q: 1.4, vol: i % 4 === 2 ? 0.09 : 0.05 }));
    // bass: root, octave, fifth, seventh, and a step into the next bar
    const low = { 0: 0, 3: 12, 6: 7, 8: 0, 11: 10, 14: -1 }[i];
    if (low !== undefined) {
      const m = i === 14 ? BARS[(bar + 1) % BARS.length][0] - 1 : root + low;
      tone(hz(m), STEP * 1.7, o({ type: 'square', vol: 0.085 }));
      tone(hz(m), STEP * 2.2, o({ type: 'sine', vol: 0.2 }));
    }
    // chords, chopped short off the beat
    if (i === 2 || i === 7 || i === 10) for (const m of chord) tone(hz(m), STEP * (i === 10 ? 1.8 : 1), o({ type: 'triangle', vol: 0.05 }));
    // melody
    for (const [at16, m, len] of TUNE[bar])
      if (at16 === i) {
        tone(hz(m), STEP * len * 0.95, o({ type: 'square', vol: 0.045, att: 0.012 }));
        if (hot) tone(hz(m + 12), STEP * len * 0.8, o({ type: 'triangle', vol: 0.06 }));
      }
  }
  function play() {
    if (!ac || ac.state !== 'running' || !on || !tune) {
      next = 0;
      return;
    }
    // (fallen behind, as after a pause: start again from now instead of playing what was missed all at once)
    if (next < ac.currentTime - 0.1) next = ac.currentTime + 0.05;
    while (next < ac.currentTime + 0.2) {
      book(step, next);
      next += STEP;
      step++;
    }
  }
  const notes = (list, step, o) => list.forEach((n, i) => tone(n, (o && o.dur) || step * 1.6, Object.assign({}, o, { at: i * step })));
  const SOUNDS = {
    hit: p => {
      p = p || 1;
      tone(880 * p, 0.07, { type: 'triangle', vol: 0.32, to: 480 * p });
      hiss(0.04, { f: 3200, q: 0.9, vol: 0.22 });
    },
    big: p => {
      p = p || 1;
      tone(170 * p, 0.2, { type: 'sine', vol: 0.6, to: 55 });
      hiss(0.14, { f: 1900, q: 0.7, vol: 0.38 });
      tone(1250 * p, 0.09, { type: 'square', vol: 0.1, to: 700 });
    },
    smash: () => {
      tone(120, 0.32, { type: 'sine', vol: 0.7, to: 40 });
      hiss(0.25, { f: 2600, to: 600, q: 0.6, vol: 0.45 });
      tone(1800, 0.12, { type: 'sawtooth', vol: 0.09, to: 500 });
    },
    swing: () => hiss(0.14, { f: 700, to: 2800, q: 2.2, vol: 0.14 }),
    bounce: () => tone(230, 0.06, { type: 'sine', vol: 0.22, to: 120 }),
    net: () => {
      hiss(0.12, { f: 420, q: 1, vol: 0.3 });
      tone(110, 0.14, { type: 'sine', vol: 0.3, to: 70 });
    },
    dash: () => hiss(0.24, { f: 450, to: 1900, q: 1.4, vol: 0.22 }),
    max: () => notes([1320, 1760], 0.06, { type: 'square', vol: 0.12, dur: 0.1 }),
    combo: n => notes([660, 880, 1100, 1320].slice(0, 2 + Math.min(2, Math.floor((n || 5) / 10))), 0.055, { type: 'square', vol: 0.12 }),
    fever: () => {
      notes([523, 659, 784, 1047, 1319], 0.07, { type: 'square', vol: 0.14 });
      hiss(0.6, { f: 800, to: 3000, q: 0.8, vol: 0.15, at: 0.1 });
    },
    miss: () => tone(440, 0.38, { type: 'sawtooth', vol: 0.16, to: 170 }),
    point: () => notes([784, 988, 1319], 0.07, { type: 'triangle', vol: 0.22 }),
    winner: () => {
      notes([659, 880, 1109, 1319], 0.065, { type: 'triangle', vol: 0.24 });
      tone(1760, 0.3, { type: 'sine', vol: 0.12, at: 0.26 });
    },
    boom: () => {
      hiss(0.7, { f: 320, to: 70, q: 0.5, vol: 0.75 });
      tone(85, 0.55, { type: 'sine', vol: 0.7, to: 28 });
    },
    fuse: () => hiss(0.025, { f: 5200, q: 3, vol: 0.07 }),
    level: () => notes([523, 784, 1047, 1568], 0.08, { type: 'triangle', vol: 0.2 }),
    cheer: () => {
      hiss(1.1, { f: 1300, q: 0.35, vol: 0.16, att: 0.25 });
      hiss(0.9, { f: 2400, q: 0.5, vol: 0.08, att: 0.2, at: 0.1 });
    },
    serve: () => tone(620, 0.06, { type: 'triangle', vol: 0.18, to: 420 }),
    click: () => tone(1000, 0.035, { type: 'square', vol: 0.08 }),
    start: () => notes([392, 523, 659, 784], 0.08, { type: 'square', vol: 0.13 }),
    over: () => notes([659, 523, 440, 330], 0.13, { type: 'triangle', vol: 0.2, dur: 0.22 })
  };
  return {
    get on() {
      return on;
    },
    play(name, arg) {
      if (!ac || !on || ac.state !== 'running' || !SOUNDS[name]) return;
      try {
        SOUNDS[name](arg);
      } catch (e) {
        /* (a sound that cannot be made is left out) */
      }
    },
    hum(level) {
      if (!ac || !on || level <= 0) {
        if (hum) {
          hum.g.gain.setTargetAtTime(0.0001, ac.currentTime, 0.03);
          hum.osc.stop(ac.currentTime + 0.15);
          hum = null;
        }
        return;
      }
      if (!hum) {
        const osc = ac.createOscillator(),
          f = ac.createBiquadFilter(),
          g = ac.createGain();
        osc.type = 'sawtooth';
        f.type = 'lowpass';
        f.frequency.value = 1400;
        g.gain.value = 0.0001;
        osc.connect(f);
        f.connect(g);
        g.connect(out);
        osc.start();
        hum = { osc, g };
      }
      hum.osc.frequency.setTargetAtTime(160 + 520 * level, ac.currentTime, 0.04);
      hum.g.gain.setTargetAtTime(0.03 + 0.04 * level, ac.currentTime, 0.04);
    },
    get musicOn() {
      return tune;
    },
    music(m) {
      if (m === mode || !band) return;
      mode = m;
      band.filter.frequency.setTargetAtTime(m === 'replay' ? 750 : 12000, ac.currentTime, 0.12);
      if (tune) band.gain.gain.setTargetAtTime(m === 'over' ? 0.22 : 0.5, ac.currentTime, 0.2);
    },
    toggleMusic() {
      tune = !tune;
      try {
        localStorage.setItem(key + '-bgm', tune ? 'on' : 'off');
      } catch (e) {
        /* (it stays as chosen for this visit) */
      }
      if (band) band.gain.gain.value = tune ? 0.5 : 0;
      return tune;
    },
    toggle() {
      on = !on;
      try {
        localStorage.setItem(key, on ? 'on' : 'off');
      } catch (e) {
        /* (it stays as chosen for this visit) */
      }
      if (out) out.gain.value = on ? 0.55 : 0;
      if (!on) this.hum(0);
      return on;
    }
  };
}
if (typeof module !== 'undefined') module.exports = { makeSound };
