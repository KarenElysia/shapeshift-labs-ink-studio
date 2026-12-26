/* Small sounds made on the spot with Web Audio: no files. The browser lets sound start only after a tap or a key, so the context is
   made at the first one.
     const SND = makeSound(key)       key: where on/off is remembered in the browser
     SND.play(name, arg)              one of SOUNDS below; arg is a pitch or a count where a sound takes one
     SND.hum(level)                   a rising tone while something charges: 0 stops it
     SND.toggle()  SND.on             sound on or off */
function makeSound(key) {
  let ac = null,
    out = null,
    noise = null,
    hum = null,
    on = true;
  try {
    on = localStorage.getItem(key) !== 'off';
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
    g.connect(out);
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
    g.connect(out);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.05);
  };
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
