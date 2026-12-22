// Continuous Web Audio synthesis. Independent compressor, turbine and exhaust paths
// cross-fade under load, with a separate low pass for the enclosed flight deck.
class SoundStage {
  constructor() {
    this.ctx = null;
    this.nodes = [];
    this.previous = false;
  }
  start() {
    try {
      if (!this.ctx) {
        const c = (this.ctx = new (window.AudioContext || window.webkitAudioContext)());
        this.master = c.createGain();
        this.master.gain.value = 0;
        this.engine = c.createGain();
        this.world = c.createGain();
        this.cabin = c.createBiquadFilter();
        this.cabin.type = 'lowpass';
        this.cabin.Q.value = 0.21;
        const compressor = c.createDynamicsCompressor();
        this.world.connect(this.master);
        this.engine.connect(this.cabin);
        this.cabin.connect(this.master);
        this.master.connect(compressor).connect(c.destination);
        this.buffer = c.createBuffer(1, c.sampleRate * 9, c.sampleRate);
        let r = this.buffer.getChannelData(0);
        for (let i = 0; i < r.length; i++) r[i] = Math.random() * 2 - 1;
      }
      this.ctx.resume().catch(() => {});
    } catch {
      this.ctx = null;
    }
  }
  route(bus, type, freq, filter = 'lowpass', q = 0.62) {
    let c = this.ctx,
      s = type === 'noise' ? c.createBufferSource() : c.createOscillator(),
      vol = c.createGain(),
      eq = c.createBiquadFilter();
    if (type === 'noise') {
      s.buffer = this.buffer;
      s.loop = true;
      s.playbackRate.value = 0.93 + Math.random() * 0.14;
    } else {
      s.type = type;
      s.frequency.value = freq;
    }
    eq.type = filter;
    eq.frequency.value = freq;
    eq.Q.value = q;
    vol.gain.value = 0;
    s.connect(eq).connect(vol).connect(bus);
    if (type === 'noise') s.start(0, Math.random() * 7);
    else s.start();
    let part = { s, vol, eq };
    this.nodes.push(part);
    return part;
  }
  set(id) {
    if (!this.ctx) return;
    this.stop();
    this.id = id;
    let e = this.engine,
      w = this.world;
    this.lastClock = this.joint = this.lastLanding = 0;
    this.thunderPhase = null;
    this.vortex = this.route(w, 'noise', 320, 'bandpass', 0.92);
    this.patter = this.route(w, 'noise', 1780, 'bandpass', 1.83);
    this.stallHorn = this.route(w, 'triangle', 741);
    this.beat = this.route(e, 'sine', 140);
    this.bass = this.route(e, 'noise', 208);
    this.whine = this.route(e, 'noise', 590, 'bandpass', 1.34);
    this.roar = this.route(e, 'noise', 136);
    this.hum = this.route(e, id ? 'sine' : 'sawtooth', 96);
    this.second = this.route(e, id ? 'triangle' : 'sine', 196);
    this.rotor = this.route(e, id ? 'sine' : 'square', 115);
    this.wind = this.route(w, 'noise', 742);
    this.roll = this.route(w, 'noise', 90);
    this.rain = this.route(w, 'noise', 2641, 'highpass');
    this.gear = this.route(w, 'noise', 348, 'bandpass', 4.7);
    this.motor = this.route(w, 'sine', 134);
    this.thump = this.route(w, 'noise', 133);
    this.foam = this.route(w, 'noise', 1270, 'bandpass', 0.75);
    this.soil = this.route(w, 'noise', 240, 'bandpass', 1.21);
    this.previous = false;
  }
  to(param, value, t = 0.078) {
    param.setTargetAtTime(value, this.ctx.currentTime, t);
  }
  adjust(part, amount, cutoff, tone) {
    this.to(part.vol.gain, amount);
    this.to(part.eq.frequency, cutoff);
    if (tone) this.to(part.s.frequency, tone, 0.112);
  }
  tick(f, cfg, inside, wet) {
    if (!this.ctx || !this.nodes.length || !f) return;
    const t = f.engine,
      v = clamp(f.speed / 133),
      turning = f.gear !== f.targetGear;
    this.to(this.master.gain, cfg.mute ? 0 : cfg.volume * 0.64);
    this.to(this.cabin.frequency, inside ? (this.id === 0 ? 2150 : 860) : 15500, 0.18);
    this.to(this.engine.gain, cfg.engine * (inside ? 0.67 : 1));
    this.to(this.world.gain, cfg.environment);
    if (this.id === 0) {
      let rpm = 26 + t * 54 + 1.6 * Math.sin(19 * f.clock) + 0.85 * Math.sin(7 * f.clock);
      this.adjust(this.hum, 0.115 + 0.12 * t, 265 + 114 * t, rpm);
      this.adjust(this.rotor, 0.049 + 0.077 * t, 136 + 200 * t, 1.51 * rpm);
      this.adjust(this.second, 0.039 + 0.048 * t, 363, rpm * 2.27);
      this.adjust(this.bass, 0.296 + t * 0.53, 105 + rpm * 1.59);
      this.adjust(this.whine, 0.06 + 0.046 * t, 579 + 603 * t);
    } else {
      const jet = this.id === 2;
      this.adjust(this.bass, 0.59 + 0.83 * t, 136 + 317 * t);
      this.adjust(this.roar, 0.21 + t * (jet ? 1.27 : 0.65), 268 + t * (jet ? 1340 : 680));
      this.adjust(this.hum, 0.086 + 0.05 * t, 374, 42 + 73 * t);
      this.adjust(this.rotor, 0.014 + 0.06 * t, 1613, (jet ? 217 : 115) + (jet ? 512 : 195) * t);
      this.adjust(this.whine, 0.071 + 0.23 * t, 531 + (jet ? 2683 : 1850) * t);
      this.adjust(this.second, 0.022 + 0.016 * t, 2040, (jet ? 768 : 473) + (jet ? 1011 : 829) * t);
    }
    this.adjust(this.wind, (inside ? 0.26 : 0.53) * v, 293 + 1103 * v);
    this.adjust(this.rain, Math.max(0, wet - 0.39) * 0.19, 2850);
    this.adjust(this.roll, f.ground ? clamp(f.groundSpeed / 38) * 0.56 : 0, 82 + v * 163);
    this.adjust(this.foam, Math.min(0.8, f.spray * 0.64), 970 + f.spray * 1650);
    this.adjust(
      this.soil,
      f.ground && f.surface !== 'pavement'
        ? clamp(f.groundSpeed / 32) *
            (0.16 + materials[f.surface].dust * 0.25 + 0.14 * Math.sin(f.clock * 21) ** 2)
        : 0,
      195 + f.rough * 264
    );
    this.adjust(this.gear, turning ? 0.21 : 0, 536 + 93 * f.gear);
    this.adjust(this.motor, turning ? 0.066 : 0, 300, 149 - 47 * f.gear);
    const thud = Math.max(f.touchdown, this.previous && !turning ? 0.59 : 0);
    this.to(this.thump.vol.gain, thud * 1.24, thud ? 0.014 : 0.13);
    // Detuned twin fans, gear drag and turbulent air moving over the fuselage.
    this.adjust(
      this.beat,
      this.id === 1 ? 0.043 * t : 0.019 * t,
      640,
      this.id === 1 ? 116.8 + 197 * t : this.id === 2 ? 83 + 146 * t : 52 + 108 * t
    );
    const buffet = f.ground ? 0 : clamp((Math.abs(f.load - 1) - 0.5) * 0.48);
    this.adjust(this.vortex, v * (0.12 * f.gear + 0.28 * buffet) * (inside ? 0.78 : 1), 255 + v * 383);
    const patter = 0.58 + 0.27 * Math.sin(19 * f.clock) + 0.15 * Math.sin(41 * f.clock);
    this.adjust(this.patter, wet * patter * (inside ? 0.132 : 0.071), 1700 + v * 1100);
    const alert = inside && f.stall && !f.assisting && !f.waterTime && !f.ground && f.clearance > 9;
    this.adjust(
      this.stallHorn,
      alert && f.clock % 1.62 < 0.66 && f.clock % 0.27 < 0.18 ? 0.047 : 0,
      1250,
      736
    );
    const dt = clamp(f.clock - this.lastClock, 0, 0.16);
    this.lastClock = f.clock;
    if (this.previous && !turning) {
      this.burst('noise', 890, 115, 0.29, 0.19);
      this.burst('sine', 125, 63, 0.115, 0.26, 0.062);
    }
    if (f.ground && f.surface === 'pavement') {
      this.joint += dt * f.groundSpeed;
      if (this.joint > 23) {
        this.joint %= 23;
        this.burst('noise', 211, 63, clamp(f.groundSpeed / 52) * 0.39, 0.134);
      }
      if (f.touchdown > this.lastLanding && f.groundSpeed > 17) {
        this.burst('noise', 2910, 537, 0.33, 0.43);
        this.burst('sine', 1069, 383, 0.085, 0.28);
      }
    }
    this.lastLanding = f.touchdown;
    const phase = stormAt(environmentT);
    if (wet > 0.8 && this.thunderPhase !== null && this.thunderPhase < 2.64 && phase >= 2.64) {
      this.burst('noise', 268, 48, 1.62, 3.59);
      this.burst('noise', 134, 57, 1.87, 4.7, 0.37);
      this.burst('noise', 207, 55, 0.74, 2.7, 1.18);
    }
    this.thunderPhase = phase;
    this.previous = turning;
  }
  burst(kind, start, end, gain, duration, delay = 0) {
    const c = this.ctx,
      t = c.currentTime + delay;
    const o = this.route(this.world, kind, start);
    const p = o.vol.gain;
    p.setValueAtTime(0, t);
    p.linearRampToValueAtTime(gain, t + 0.014);
    p.exponentialRampToValueAtTime(0.0001, t + duration);
    o.eq.frequency.setValueAtTime(start, t);
    o.eq.frequency.exponentialRampToValueAtTime(end, t + duration * 0.77);
    if (kind !== 'noise') {
      o.s.frequency.setValueAtTime(start, t);
      o.s.frequency.exponentialRampToValueAtTime(end, t + duration * 0.48);
    }
    // Repeated jet bursts must release finished sources while the engine runs.
    o.s.onended = () => {
      const i = this.nodes.indexOf(o);
      if (i < 0) return;
      this.nodes.splice(i, 1);
      o.s.disconnect();
      o.vol.disconnect();
      o.eq.disconnect();
    };
    o.s.stop(t + duration + 0.04);
  }
  cannon(f) {
    if (!this.ctx) return;
    if (f.fired) {
      this.burst('noise', 5200, 440, 0.41, 0.105);
      this.burst('sine', 182, 65, 0.28, 0.122);
    }
    if (f.detonations.length) {
      const hit = f.detonations.find((h) => h.building) || f.detonations[f.detonations.length - 1];
      const gain = 1 / (1 + f.pos.distanceTo(hit.at) / 820);
      if (hit.surface === 'water') {
        this.splash(gain * 0.52);
        return;
      }
      if (hit.building) {
        this.burst('noise', 715, 48, 2.25 * gain, 2.6, 0.09);
        this.burst('sine', 94, 28, 0.82 * gain, 1.51, 0.08);
        for (let i = 0; i < 7; i++)
          this.burst(
            'noise',
            3100,
            280,
            gain * (0.32 - 0.026 * i),
            0.31,
            0.16 + i * 0.137 + Math.random() * 0.1
          );
      }
      this.burst('noise', 2200, 144, 0.7 * gain, 0.51);
      this.burst('sine', 122, 39, 0.62 * gain, 0.57);
    }
  }
  splash(strength, cfg) {
    if (!this.ctx) return;
    if (cfg) this.cue(cfg);
    const gain = Math.min(1.38, strength);
    this.burst('noise', 740, 155, gain * 1.31, 0.69);
    this.burst('noise', 5700, 910, gain * 0.65, 1.38, 0.066);
    this.burst('noise', 1700, 470, gain * 0.78, cfg ? 2.86 : 1.26, 0.17);
    if (cfg)
      for (let i = 0; i < 8; i++)
        this.burst(
          'noise',
          4600,
          620,
          gain * 0.14,
          0.14 + Math.random() * 0.29,
          0.39 + Math.random() * 1.95
        );
  }
  cue(cfg) {
    this.stop();
    this.to(this.master.gain, cfg.mute ? 0 : cfg.volume * 0.64, 0.004);
    this.to(this.world.gain, cfg.environment, 0.02);
  }
  explode(s, cfg) {
    if (!this.ctx) return;
    this.cue(cfg);
    this.burst('noise', 6700, 187, 1.07 * s, 0.56);
    this.burst('sine', 126, 31, 1.13 * s, 1.41);
    this.burst('noise', 438, 64, 4.1 * s, 3.8, 0.034);
    this.burst('noise', 1913, 384, 0.68 * s, 4.4, 0.41);
    for (let i = 0; i < 14; i++)
      this.burst(
        'noise',
        2600,
        550,
        0.34 / (1 + i * 0.14),
        0.16 + Math.random() * 0.17,
        0.19 + Math.random() * 3.1
      );
  }
  arrive(cfg) {
    if (!this.ctx) return;
    this.cue(cfg);
    this.burst('noise', 1450, 390, 0.18, 1.5, 0.13);
    this.burst('sine', 659, 659, 0.25, 1.34);
    this.burst('sine', 988, 988, 0.18, 1.63, 0.21);
  }
  promote(cfg) {
    if (!this.ctx) return;
    this.cue(cfg);
    [392, 494, 587, 784, 988, 1175].forEach((note, i) => {
      this.burst('sine', note, note, 0.18, 1.38, i * 0.112);
      this.burst('sine', note * 0.5, note * 0.5, 0.1, 1.18, i * 0.112);
    });
  }
  hush() {
    if (this.ctx) this.to(this.master.gain, 0, 0.048);
  }
  stop() {
    this.hush();
    for (let a of this.nodes) {
      a.s.stop();
      a.s.disconnect();
      a.vol.disconnect();
      a.eq.disconnect();
    }
    this.nodes = [];
  }
}
