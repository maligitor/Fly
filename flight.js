// SI units. Local right, up and nose are +X, +Y and -Z. Rotations are body rates.
const V = THREE.Vector3,
  Q = THREE.Quaternion;
const clamp = (x, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x));
const mix = (a, b, t) => a + (b - a) * t;
const approach = (a, b, rate, dt) => mix(a, b, 1 - Math.exp(-rate * dt));
const rad = Math.PI / 180;
const STEP = 1 / 120;
const planes = [
  {
    name: 'Biplane',
    short: 'Biplane',
    make: 'Lark B-7',
    style: 'Light & agile',
    mass: 840,
    area: 25,
    span: 9.8,
    length: 7.6,
    thrust: 3730,
    powerFall: 33,
    cd: 0.054,
    k: 0.078,
    cl: 0.22,
    slope: 4.45,
    critical: 16,
    rotate: 22,
    roll: 68,
    pitch: 34,
    response: 4.5,
    inertia: [1190, 2050, 1080],
    gear: 1.38,
    wheel: 0.32,
    spool: 3,
    brake: 3.9,
    sink: 4.7,
    steer: 32,
    eye: [0, 0.91, 0.86],
  },
  {
    name: 'Passenger Plane',
    short: 'Passenger',
    make: 'Stratus 220',
    style: 'Heavy & stable',
    mass: 64200,
    area: 128,
    span: 36,
    length: 38,
    thrust: 243000,
    powerFall: 450,
    cd: 0.022,
    k: 0.046,
    cl: 0.29,
    slope: 5.4,
    critical: 15,
    rotate: 70,
    roll: 33,
    pitch: 11,
    response: 1.6,
    inertia: [11800000, 16200000, 4150000],
    gear: 3.65,
    wheel: 0.57,
    spool: 0.62,
    brake: 3.45,
    sink: 3.9,
    steer: 14,
    eye: [-0.54, 0.98, -15.96],
  },
  {
    name: 'Jet',
    short: 'Jet',
    make: 'Kestrel X-9',
    style: 'Fast & precise',
    mass: 8700,
    area: 33,
    span: 10.4,
    length: 15.4,
    thrust: 85800,
    powerFall: 680,
    cd: 0.021,
    k: 0.077,
    cl: 0.126,
    slope: 4.1,
    critical: 21,
    rotate: 58,
    roll: 105,
    pitch: 46,
    response: 5.1,
    inertia: [84000, 104000, 16500],
    gear: 1.88,
    wheel: 0.36,
    spool: 1.47,
    brake: 4.85,
    sink: 5.5,
    steer: 25,
    eye: [0, 1.16, -2.77],
  },
];
function atmosphere(x, y, z, t, weather, turb, out) {
  const f = clamp(y / 1300),
    gust = turb ? 0.12 + weather * 1.46 : 0;
  const u = t + z * 0.013 + x * 0.022;
  return out.set(
    (1.3 + f * 5 + weather * 6) * Math.sin(t * 0.019 + z * 0.00024) + gust * Math.sin(u * 1.2),
    gust *
      (0.63 * Math.sin(u * 1.47) + 0.29 * Math.sin(u * 3.67) + 0.44 * Math.sin(t * 1.93 + x * 0.023)),
    (0.6 + weather * 4 + 2.2 * f) * Math.cos(x * 0.0003 + t * 0.029) + gust * Math.sin(u * 0.7)
  );
}
class Flight {
  constructor(index, world) {
    this.id = index;
    this.p = planes[index];
    this.world = world;
    this.pos = new V(0, world.height(0, 1590) + this.p.gear, 1590);
    this.vel = new V();
    this.q = new Q();
    this.omega = new V();
    this.input = new V();
    this.air = new V();
    this.right = new V();
    this.up = new V();
    this.forward = new V();
    this.wind = new V();
    this.accel = new V();
    this.lift = new V();
    this.tmp = new V();
    this.dq = new Q();
    this.throttle =
      this.engine =
      this.time =
      this.clock =
      this.speed =
      this.groundSpeed =
      this.aoa =
      this.bank =
      this.pitch =
        0;
    this.gear = this.targetGear = 1;
    this.ground = true;
    this.stall = false;
    this.ended = '';
    this.spring = this.touchdown = this.load = this.vertical = this.braking = 0;
    this.clearance = 0;
    this.accum = 0;
    this.contacts = [];
    this.sample = new V();
    this.rig = makeProbes(index);
    this.surface = 'pavement';
    this.tangent = this.cross = this.waterTime = this.spray = this.rough = this.waterLoad = 0;
    this.impact = null;
    this.route = null;
    this.axes();
  }
  toggleGear() {
    if (this.id && !this.ground && !this.ended) this.targetGear = 1 - this.targetGear;
  }
  axes() {
    this.forward.set(0, 0, -1).applyQuaternion(this.q);
    this.up.set(0, 1, 0).applyQuaternion(this.q);
    this.right.set(1, 0, 0).applyQuaternion(this.q);
    this.pitch = Math.asin(clamp(this.forward.y, -1, 1));
    this.bank = Math.atan2(-this.right.y, this.up.y);
  }
  advance(dt, keys, env) {
    this.accum += Math.min(0.5, dt);
    while (this.accum >= STEP - 1e-10 && !this.ended && !this.route?.done) {
      this.step(keys, env);
      this.accum -= STEP;
    }
  }
  step(keys, env) {
    const { p, pos, vel, air, omega, input, forward, up, right, accel, lift, tmp, world } = this,
      h = STEP;
    this.clock += h;
    this.throttle = clamp(this.throttle + keys.power * h * 0.43);
    this.engine = approach(this.engine, this.throttle, p.spool, h);
    this.gear += clamp(this.targetGear - this.gear, -h * 0.37, h * 0.37);
    this.touchdown = Math.max(0, this.touchdown - 2.8 * h);
    this.spring = approach(this.spring, 0, 6, h);
    this.braking = keys.brake ? 1 : 0;
    input.x = approach(input.x, keys.pitch, p.response * 1.8, h);
    input.z = approach(input.z, keys.roll, p.response * 1.9, h);
    this.axes();
    // Wind ramps up clear of the runway. Ground speed and true airspeed differ.
    atmosphere(pos.x, pos.y, pos.z, this.clock, env.weather, env.turb, this.wind);
    this.wind.multiplyScalar(clamp(this.clearance / 28));
    air.copy(vel).sub(this.wind);
    const v = air.length(),
      axial = air.dot(forward);
    const alpha = Math.atan2(-air.dot(up), Math.max(0.1, axial));
    const slip = Math.atan2(air.dot(right), Math.max(1, axial));
    this.aoa = alpha;
    this.speed = v;
    const density = 1.225 * Math.exp(-Math.max(0, pos.y) / 8550);
    const qS = 0.5 * density * v * v * p.area;
    const indicated = v * Math.sqrt(density / 1.225),
      ratio = indicated / p.rotate;
    const critical = p.critical * rad,
      post = clamp((Math.abs(alpha) - critical) / 0.21);
    this.stall = !this.ground && (Math.abs(alpha) > critical || ratio < 0.71);
    const flap = this.id === 1 ? this.gear * 0.2 : 0;
    const cl = mix(
      p.cl + flap + p.slope * clamp(alpha, -critical, critical),
      0.52 * Math.sin(2 * alpha),
      post
    );
    const mach = v / (340 - 47 * clamp(pos.y / 11000));
    const cd =
      p.cd +
      p.k * cl * cl +
      (this.id ? this.gear * 0.02 : 0) +
      post * (0.19 + 0.8 * Math.sin(alpha) ** 2) +
      0.45 * Math.sin(slip) ** 2 +
      clamp((mach - 0.76) / 0.32) ** 2 * (this.id === 1 ? 0.079 : 0.022);
    const thrust =
      (p.thrust * this.engine * (density / 1.225) ** 0.79) / Math.sqrt(1 + (v / p.powerFall) ** 2);
    if (v > 0.01) air.multiplyScalar(1 / v);
    // Lift lies in the plane perpendicular to relative wind, and banks with the wings.
    lift.crossVectors(right, air).normalize();
    this.load = (qS * cl) / (p.mass * 9.81);
    accel
      .set(0, -9.81, 0)
      .addScaledVector(forward, thrust / p.mass)
      .addScaledVector(lift, (qS * cl) / p.mass)
      .addScaledVector(air, (-qS * cd) / p.mass)
      .addScaledVector(right, (-qS * 0.54 * Math.sin(slip)) / p.mass);
    const turnAuthority = clamp(ratio * ratio, 0.025, 1),
      on = this.ground,
      bank = this.bank;
    // Stability augmentation trims toward a sustainable angle of attack. Pilot demand
    // adds pitch rate. Excess incidence and low airspeed cause nose drop.
    const trimCl =
      ((p.mass * 9.81 * Math.cos(this.pitch)) / Math.max(0.52, Math.cos(bank)) -
        thrust * Math.sin(alpha)) /
      Math.max(1, qS);
    const trim = clamp((trimCl - p.cl - flap) / p.slope, -0.09, critical * 0.83);
    const stalledrop = (post * 0.43 + clamp((0.89 - ratio) * 3) * 0.55) * Math.cos(bank);
    let pr = (trim - alpha) * p.response * 0.67 + input.x * p.pitch * rad * turnAuthority - stalledrop;
    let rr = input.z * p.roll * rad * Math.sqrt(turnAuthority);
    let yr = -slip * 3.45 * turnAuthority - (9.81 * Math.sin(bank)) / Math.max(10, v);
    if (on) {
      const rotation = clamp((ratio - 0.68) / 0.35);
      const nose = rad * (this.id === 1 ? 10 : 13) * Math.max(0, input.x) * rotation;
      pr = (nose + this.tangent - this.pitch) * (nose > 0 ? p.response : Math.max(4, p.response));
      rr = (bank + this.cross) * 5;
      yr = (-input.z * p.steer * rad * clamp(v / 7)) / (1 + (v / 16) ** 2);
    } else {
      rr = -rr + Math.sin(bank) * 0.27 * (1 - Math.abs(input.z));
      rr -= Math.sin(this.pitch) * yr * (1 - Math.abs(input.z));
      pr +=
        (((9.81 / Math.max(v, 16)) * Math.sin(bank) ** 2) / Math.max(0.5, Math.cos(bank))) *
        turnAuthority;
      // Maintain heading through a coordinated bank. Smoothly damp residual sideslip.
      yr += clamp(-slip * 0.4, -0.3, 0.3);
    }
    input.y = approach(input.y, clamp(-yr * 2, -1, 1), 5, h);
    // Finite body-axis moments, rate damping and principal inertias.
    const I = p.inertia,
      arm = p.span * 0.5;
    const moment = qS * arm,
      m = on ? 1 : turnAuthority;
    const limit = (axis, c) => (on ? 5 : Math.min(8, 0.12 + (moment * c) / I[axis]));
    const torque = (target, w, i, c) =>
      clamp((target - w) * p.response * (0.55 + 0.45 * m), -limit(i, c), limit(i, c)) * I[i];
    omega.x += (torque(pr, omega.x, 0, 0.15) * h) / I[0];
    omega.y += (torque(yr, omega.y, 1, 0.18) * h) / I[1];
    omega.z += (torque(rr, omega.z, 2, 0.24) * h) / I[2];
    const w = omega.length();
    if (w > 1e-7)
      this.q
        .multiply(this.dq.setFromAxisAngle(tmp.copy(omega).multiplyScalar(1 / w), w * h))
        .normalize();
    vel.addScaledVector(accel, h);
    this.axes();
    if (on) {
      const mat = materials[this.surface];
      const slipLoss = 1 - env.weather * 0.15;
      const longitudinal = vel.dot(forward);
      vel.addScaledVector(right, -vel.dot(right) * mat.grip * slipLoss * h);
      const drag = mat.roll * (1 + this.rough * 2.1) * (1 + 0.34 * env.weather);
      const decel = (drag + this.braking * p.brake * mat.brake * slipLoss) * h;
      vel.addScaledVector(forward, -clamp(longitudinal, -decel, decel));
      if (vel.lengthSq() < 0.012 && this.engine < 0.02) vel.set(0, 0, 0);
    }
    pos.addScaledVector(vel, h);
    this.groundSpeed = Math.hypot(vel.x, vel.z);
    const floor = world.height(pos.x, pos.z);
    this.clearance = pos.y - p.gear * (0.48 + 0.52 * this.gear) - Math.max(0, floor);
    this.ground = false;
    this.spray *= Math.exp(-8 * h);
    if (this.clearance < 280) {
      this.probeContacts(h);
      if (!this.ended && floor > 0 && this.clearance < 0.005) this.rollout(floor, on, axial, h);
    }
    if (!this.ground && !this.ended) this.time += h;
    this.vertical = vel.y;
    if (this.route && !this.ended) this.route.track(this, h, on);
  }
  fail(reason, point) {
    if (this.impact) return;
    this.ended = reason;
    this.impact = {
      at: point.clone(),
      velocity: this.vel.clone(),
      rotation: this.q.clone(),
      strength: clamp(
        0.43 +
          Math.sqrt(this.p.mass / 64200) * 0.28 +
          this.vel.length() / 215 +
          Math.abs(this.vel.y) / 80,
        0.48,
        1.52
      ),
    };
  }
  emit(probe, kind, point, height, intensity) {
    if (this.clock < probe.next) return;
    probe.next = this.clock + (kind === 'water' ? 0.026 : 0.064);
    if (this.contacts.length >= 80) this.contacts.shift();
    this.contacts.push({
      kind,
      part: probe.kind,
      x: point.x,
      y: height,
      z: point.z,
      vx: this.vel.x,
      vz: this.vel.z,
      intensity,
      clock: this.clock,
    });
  }
  probeContacts(h) {
    const { world, pos, vel, groundSpeed: s, sample: t, p } = this;
    let wet = 0,
      strongest = 0,
      drag = 0,
      roll = 0,
      press = 0,
      skip = false,
      lead;
    const nearWater = pos.y < p.span * 0.55 + 5;
    const nearTrees = this.clearance < 55;
    // Collect surface probes first before applying their aggregate load.
    const gearLift = this.id
      ? (1 - clamp((this.clearance - 0.01) / 1.29)) *
        ([0, 2.31, 0.82][this.id] * Math.sin(this.pitch) -
          (p.gear - p.wheel) * (1 - Math.cos(this.pitch)))
      : 0;
    for (const b of this.rig) {
      if (b.kind === 'wheel' && this.gear < 0.05) continue;
      const wheel = b.kind === 'wheel';
      t.set(b.x, wheel ? b.y * (0.48 + 0.52 * this.gear) : b.y, b.z)
        .applyQuaternion(this.q)
        .add(pos);
      if (world.hit(t.x, t.z, t.y, b.pad)) {
        this.fail('Building collision', t);
        return;
      }
      if (nearTrees && world.treeHit?.(t.x, t.z, t.y, b.pad)) {
        this.fail('Tree collision', t);
        return;
      }
      if (!nearWater && this.clearance > p.span + 1) continue;
      const y = world.height(t.x, t.z);
      if (y > 0) {
        // The visual main axle is aft of the reference point on tricycle designs.
        if (!wheel && t.y + gearLift < y - 0.06) {
          this.fail(
            this.gear < 0.97
              ? 'Gear-up landing'
              : b.kind === 'wing'
                ? 'Wing contact'
                : 'Fuselage contact',
            t
          );
          return;
        }
        continue;
      }
      if (t.y > 0) continue;
      // Local vertical velocity includes roll and pitch rates at the extremity.
      const depth = -t.y;
      const sink = Math.max(0, -vel.y - this.omega.z * b.x + this.omega.x * b.z);
      const incidence = Math.abs(this.pitch) * 0.8 + Math.abs(this.bank) * 0.38 + sink / (s + 1);
      const factor = wheel ? 0.52 : b.kind === 'wing' ? 0.93 : 1.72;
      const load = (0.11 + depth * 2.65) * factor * (1 + incidence + 0.57 * this.waterTime);
      const power = clamp((0.19 + s / 96 + sink * 0.07) * Math.sqrt(load) * 1.46, 0.08, 2.2);
      this.emit(b, 'water', t, 0, power);
      wet++;
      drag += load;
      roll += (load * b.x) / (p.span * 0.5);
      press += (load * b.z) / p.length;
      if (load > strongest) {
        strongest = load;
        lead = b;
      }
      this.spray = Math.max(this.spray, power);
      if (
        depth > (wheel ? p.wheel * 1.52 : b.kind === 'wing' ? 0.42 : 0.34) ||
        sink > p.sink * 1.55 ||
        pos.y < 0.05
      )
        skip = true;
    }
    if (!wet) {
      this.waterTime = Math.max(0, this.waterTime - 4 * h);
      this.waterLoad = Math.max(0, this.waterLoad - 2 * h);
      return;
    }
    this.waterTime += h;
    const resistance = Math.min(75, (drag * (1 + s * s * 0.0041)) / Math.sqrt(wet));
    this.waterLoad += (h * resistance) / (5 + s * 0.085);
    if (skip || this.waterTime > 1.1 || this.waterLoad > 1.12 || strongest * s > 212) {
      t.set(lead.x, lead.y, lead.z).applyQuaternion(this.q).add(pos);
      t.y = 0;
      this.fail('Water contact', t);
      return;
    }
    const decel = clamp((resistance * h) / Math.max(0.01, s));
    vel.x *= 1 - decel;
    vel.z *= 1 - decel;
    vel.y += Math.min(6, resistance * 0.29) * h;
    this.omega.z += roll * h * Math.min(1.3, s * 0.014);
    this.omega.x -= press * h * 0.35;
    this.omega.y -= roll * h * 0.45;
  }
  rollout(y, on, axial, h) {
    const { world, pos, vel, p, forward, right, sample: t, id } = this;
    const material =
      world.surface?.(pos.x, pos.z, y) || (world.paved(pos.x, pos.z) ? 'pavement' : 'grass');
    const mat = materials[material],
      paved = material === 'pavement';
    const limits = handling[id];
    const r = limits.base;
    // Fit a tangent plane over the undercarriage. Use the residuals at
    // diagonals and the axle to distinguish a hillside from broken terrain.
    let dx = 0,
      dz = 0,
      rough = 0;
    if (!paved) {
      const sample = (u, v) => world.height(pos.x + u, pos.z + v) - y;
      const n = sample(0, -r),
        s = sample(0, r),
        e = sample(r, 0),
        w = sample(-r, 0);
      dx = (e - w) / (2 * r);
      dz = (s - n) / (2 * r);
      rough = Math.max(
        Math.abs(e + w) * 0.5,
        Math.abs(s + n) * 0.5,
        Math.abs(sample(r, r) - (dx + dz) * r),
        Math.abs(sample(-r, r) + (dx - dz) * r),
        Math.abs(sample(-r, -r) + (dx + dz) * r),
        Math.abs(sample(r, -r) - (dx - dz) * r)
      );
    }
    this.rough = clamp(rough / limits.bump);
    this.tangent = Math.atan(dx * forward.x + dz * forward.z);
    this.cross = Math.atan(dx * right.x + dz * right.z);
    const flow = dx * vel.x + dz * vel.z,
      slope = Math.hypot(dx, dz);
    const sink = (flow - vel.y) / Math.hypot(slope, 1);
    const pitch = this.pitch - this.tangent,
      roll = Math.abs(this.bank + this.cross);
    const speed = this.groundSpeed;
    this.surface = material;
    let cause = '';
    if (this.gear < 0.97) cause = 'Gear-up landing';
    else if (
      (!on && sink > p.sink * mat.sink) ||
      roll > limits.bank ||
      pitch < -0.15 ||
      pitch > limits.pitch ||
      axial < -3 ||
      (!on && Math.abs(vel.dot(right)) > Math.max(5, speed * 0.24))
    )
      cause = 'Hard impact';
    else if (
      slope > limits.slope ||
      rough > limits.bump ||
      (!paved && (speed > limits.speed * mat.speed * (1 - 0.25 * this.rough) || material === 'rock')) ||
      speed > p.rotate * 1.96
    )
      cause = 'Rough terrain';
    if (cause) {
      this.fail(cause, t.set(pos.x, y, pos.z));
      return;
    }
    if (!on && sink > 0.2) {
      this.touchdown = clamp(sink * 0.45, 0.2, 1);
      this.spring = 0.14 * this.touchdown;
      if (sink > 2.45) vel.y = flow + sink * 0.24;
    }
    pos.y = y + p.gear;
    this.clearance = 0;
    if (vel.y <= flow + 0.001 || (on && this.accel.y < 0.05)) {
      vel.y = flow;
      this.ground = true;
      if (!paved && speed > 2) {
        const intensity = clamp(speed / 35) * mat.dust;
        this.spring += h * (0.18 + this.rough) * intensity * (0.62 + Math.sin(this.clock * 32));
        for (const b of this.rig)
          if (b.kind === 'wheel' && b.x !== 0) {
            t.set(b.x, b.y, b.z).applyQuaternion(this.q).add(pos);
            this.emit(b, material, t, world.height(t.x, t.z), intensity);
          }
      }
    } else if (on && this.accel.y > 0) pos.y += 0.006;
  }
}

const materials = {
  pavement: { roll: 0.15, grip: 12, brake: 1, sink: 1, speed: 1, dust: 0 },
  grass: { roll: 0.64, grip: 6, brake: 0.66, sink: 0.9, speed: 1, dust: 0.43 },
  dirt: { roll: 0.46, grip: 8, brake: 0.77, sink: 0.94, speed: 1.06, dust: 0.92 },
  sand: { roll: 1.15, grip: 4, brake: 0.48, sink: 0.75, speed: 0.83, dust: 1 },
  rock: { roll: 2, grip: 3, brake: 0.38, sink: 0.38, speed: 0.42, dust: 0.5 },
};
const handling = [
  { base: 2.4, slope: 0.192, bump: 0.21, bank: 0.3, pitch: 0.32, speed: 41 },
  { base: 9.4, slope: 0.05, bump: 0.126, bank: 0.139, pitch: 0.198, speed: 86 },
  { base: 4.3, slope: 0.087, bump: 0.151, bank: 0.215, pitch: 0.255, speed: 76 },
];
function makeProbes(id) {
  const out = [];
  function add(kind, x, y, z, pad = 0.34) {
    for (const sign of x ? [1, -1] : [1]) out.push({ kind, x: x * sign, y, z, pad, next: 0 });
  }
  const p = planes[id];
  if (id === 1) {
    for (let x of [3.391, 3.829]) for (let z of [1.835, 3.083]) add('wheel', x, -p.gear, z, 0.26);
  } else add('wheel', [0.86, 0, 1.126][id], -p.gear, [-1.12, 0, 0.816][id], p.wheel * 0.56);
  add('wheel', 0, [-0.558, -3.65, -1.88][id], [3.5, -13.229, -3.903][id], 0.17);
  if (id === 0) {
    add('wing', 4.68, -0.378, -0.28);
    add('wing', 4.51, -0.424, -0.59);
    add('wing', 2.5, -0.39, -0.27);
    add('wing', 4.86, 1.16, -1.0);
    add('engine', 0, -0.69, -2.42);
    add('tail', 1.53, 0.09, 3.12);
  } else if (id === 1) {
    add('engine', 5.74, -3.14, -4.16, 1.02);
    add('engine', 5.74, -3.05, -2.35, 1.01);
    add('wing', 18.12, 2.62, 6.04);
    add('wing', 17.56, 0.82, 5.31);
    add('wing', 13.5, 0.13, 3.82);
    add('wing', 9, -0.67, 2.1);
    add('wing', 4, -1.17, 0.5);
    add('tail', 6.2, 1.24, 16.56);
  } else {
    add('wing', 5.22, -0.13, 4.32);
    add('wing', 3, -0.21, 2.87);
    add('engine', 1.02, -0.79, -1.94);
    add('tail', 2.61, -0.1, 6.47);
  }
  add('nose', 0, [-0.18, -0.42, -0.14][id], [-3.31, -19.12, -7.84][id]);
  add('fin', 0, [1.2, 6.68, 3.26][id], [3.61, 16.9, 5.89][id]);
  for (let j = -2; j <= 2; j++)
    add(
      'hull',
      0,
      -[0.5, 1.94, 0.84][id] * (j === 2 ? [0.43, 0.0, 0.12][id] : j === -2 ? 0.6 : 1),
      p.length * j * 0.205,
      [0.46, 1.4, 0.77][id]
    );
  return out;
}
