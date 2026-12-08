// Ashfall Derby — all sounds are synthesized with WebAudio at run time.
// No audio files are shipped; every effect is built from oscillators and
// filtered noise so the game loads nothing over the network.
export function createAudio() {
  let ctx = null;
  let master = null;
  let muted = false;

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return ctx;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);
    } catch {
      ctx = null;
    }
    return ctx;
  }

  function tone(freq, dur, type, vol, slideTo) {
    const c = ensure();
    if (!c || muted) return;
    try {
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(freq, c.currentTime);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, c.currentTime + dur);
      g.gain.setValueAtTime(vol || 0.2, c.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + dur);
      o.connect(g).connect(master);
      o.start();
      o.stop(c.currentTime + dur + 0.02);
    } catch { /* sound is optional */ }
  }

  function noise(dur, vol, filterFreq) {
    const c = ensure();
    if (!c || muted) return;
    try {
      const len = Math.floor(c.sampleRate * dur);
      const buf = c.createBuffer(1, len, c.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = c.createBufferSource();
      src.buffer = buf;
      const f = c.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = filterFreq || 1200;
      f.Q.value = 0.6;
      const g = c.createGain();
      g.gain.setValueAtTime(vol || 0.25, c.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + dur);
      src.connect(f).connect(g).connect(master);
      src.start();
    } catch { /* sound is optional */ }
  }

  return {
    unlock() { ensure(); },
    toggleMute() { muted = !muted; return muted; },
    isMuted() { return muted; },
    kick(power) {
      tone(140, 0.09, 'sine', 0.3 + 0.25 * (power || 0), 55);
      noise(0.05, 0.12, 900);
    },
    pass() { tone(220, 0.07, 'triangle', 0.16, 160); },
    bounce() { tone(95, 0.05, 'sine', 0.12, 60); },
    whistle(long) {
      const d = long ? 0.7 : 0.28;
      tone(2350, d, 'square', 0.1);
      tone(2480, d, 'square', 0.07);
      if (long) setTimeout(() => { tone(2350, 0.5, 'square', 0.1); tone(2480, 0.5, 'square', 0.07); }, 320);
    },
    cheer() {
      noise(1.4, 0.5, 1000);
      noise(1.1, 0.35, 2400);
      tone(660, 0.5, 'triangle', 0.08, 990);
    },
    groan() { noise(0.7, 0.2, 500); },
    click() { tone(880, 0.04, 'square', 0.08); },
  };
}
