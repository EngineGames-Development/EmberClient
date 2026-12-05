/* Ember sounds: tiny synthesized UI sounds (no audio files). Each theme has its own voice. */
const Sound = (() => {
  let ctx, master, enabled = true, volume = 0.6, theme = 'fire';
  const VOICE = {
    fire:   { wave: 'triangle', base: 330, bright: 1.0 },
    ice:    { wave: 'sine',     base: 660, bright: 1.6 },
    kawaii: { wave: 'square',   base: 520, bright: 0.6 },
  };
  function ac() {
    if (!ctx) {
      ctx = new AudioContext();
      master = ctx.createGain();
      master.gain.value = volume * 0.5;
      master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  function tone(freq, { dur = 0.08, type, gain = 0.25, delay = 0, slide = 0, attack = 0.005 } = {}) {
    if (!enabled || volume <= 0) return;
    const c = ac(), t = c.currentTime + delay;
    const o = c.createOscillator(), g = c.createGain(), f = c.createBiquadFilter();
    o.type = type || VOICE[theme].wave;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq * slide), t + dur);
    f.type = 'lowpass'; f.frequency.value = 2400 * VOICE[theme].bright;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f); f.connect(g); g.connect(master);
    o.start(t); o.stop(t + dur + 0.05);
  }
  function noise(dur = 0.25, gain = 0.08, from = 400, to = 3000) {
    if (!enabled || volume <= 0) return;
    const c = ac(), t = c.currentTime;
    const buf = c.createBuffer(1, c.sampleRate * dur, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    src.buffer = buf; f.type = 'bandpass'; f.Q.value = 1.2;
    f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(master); src.start(t);
  }
  const b = () => VOICE[theme].base;
  let lastHover = 0;
  const api = {
    setTheme(t) { theme = VOICE[t] ? t : 'fire'; },
    setEnabled(v) { enabled = v; },
    setVolume(v) { volume = v; if (master) master.gain.value = v * 0.5; },
    click() { tone(b() * 2, { dur: 0.06, gain: 0.18, slide: 0.7 }); },
    hover() { const n = performance.now(); if (n - lastHover < 70) return; lastHover = n; tone(b() * 3, { dur: 0.03, gain: 0.04, type: 'sine' }); },
    toggle(on) { tone(on ? b() * 1.5 : b() * 1.2, { dur: 0.07, gain: 0.16 }); tone(on ? b() * 2 : b(), { dur: 0.09, gain: 0.14, delay: 0.06 }); },
    nav() { tone(b() * 1.5, { dur: 0.05, gain: 0.12, slide: 1.3, type: 'sine' }); },
    pop() { tone(b() * 2.5, { dur: 0.12, gain: 0.2, slide: 1.6, type: 'sine' }); },
    success() { [1, 1.25, 1.5, 2].forEach((m, i) => tone(b() * m, { dur: 0.22, gain: 0.14, delay: i * 0.07 })); },
    error() { tone(b() * 0.7, { dur: 0.16, gain: 0.18, slide: 0.8 }); tone(b() * 0.5, { dur: 0.22, gain: 0.16, delay: 0.12, slide: 0.8 }); },
    theme(t) {
      api.setTheme(t);
      if (t === 'fire') { noise(0.5, 0.12, 300, 2200); [1, 1.5, 2].forEach((m, i) => tone(b() * m, { dur: 0.3, gain: 0.12, delay: 0.05 + i * 0.08 })); }
      if (t === 'ice') { [2, 3, 2.5, 4].forEach((m, i) => tone(b() * m, { dur: 0.5, gain: 0.08, delay: i * 0.09, type: 'sine' })); }
      if (t === 'kawaii') { [1, 1.33, 1.5, 2, 2.67].forEach((m, i) => tone(b() * m, { dur: 0.12, gain: 0.1, delay: i * 0.06 })); }
    },
    launch() { noise(0.9, 0.1, 200, 4000); [1, 1.25, 1.5, 2, 2.5, 3].forEach((m, i) => tone(b() * m, { dur: 0.35, gain: 0.12, delay: 0.1 + i * 0.08 })); },
    boop() { tone(b() * 1.8, { dur: 0.1, gain: 0.2, slide: 1.8, type: 'sine' }); tone(b() * 2.6, { dur: 0.08, gain: 0.12, delay: 0.08, type: 'sine' }); },
    tick() { tone(b() * 4, { dur: 0.02, gain: 0.03, type: 'sine' }); },
  };
  // Wire up generic interactions once the page is ready.
  addEventListener('DOMContentLoaded', () => {
    document.addEventListener('pointerover', (e) => {
      const el = e.target.closest?.('.btn, .nav, .card, .mod-card, .server, .theme-card, .swatch, .theme-btn button, .shot');
      if (el && !el.contains(e.relatedTarget)) api.hover();
    });
    document.addEventListener('click', (e) => {
      if (e.target.closest('.nav')) api.nav();
      else if (e.target.closest('.btn:not(.primary), .seg button, .theme-btn button, .shot')) api.click();
    });
    document.addEventListener('change', (e) => { if (e.target.matches('.toggle input')) api.toggle(e.target.checked); });
  });
  return api;
})();
