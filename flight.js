// SI units. Local right, up and nose are +X, +Y and -Z. Rotations are body rates.
const V = THREE.Vector3,
  Q = THREE.Quaternion;
const clamp = (x, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x));
const mix = (a, b, t) => a + (b - a) * t;
const approach = (a, b, rate, dt) => mix(a, b, 1 - Math.exp(-rate * dt));
const rad = Math.PI / 180;
const STEP = 1 / 120;
const BRAKE_STEPS = Math.round(3 / STEP);
const ROUND_SPEED = 650,
  MAX_ROUNDS = 200;
// Shared by the model, the effect emitters and the trajectory integrator.
const wingGun = { x: 4.24, y: -0.31, z: -0.56, range: 500 };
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
    this.airBrakeSteps = this.brakeSteps = 0;
    this.assisting = false;
    this.canRotate = true;
    this.stall = false;
    this.ended = '';
    this.spring = this.touchdown = this.load = this.vertical = this.braking = 0;
    this.clearance = 0;
    this.accum = 0;
    this.contacts = [];
    this.rounds = [];
    this.detonations = [];
    this.ruins = new Map();
    this.marks = [];
    this.markRevision = 0;
    this.overWater = this.skimming = false;
    this.nextSplash = 0;
    this.entrySpeed = 0;
    this.nextShot = 0;
    this.trigger = this.fired = false;
    this.sample = new V();
    this.rig = makeProbes(index);
    this.waterlineProbe = { kind: 'hull', next: 0 };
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
    if (this.ended) return;
    const { p, pos, vel, air, omega, input, forward, up, right, accel, lift, tmp, world } = this,
      h = STEP;
    this.clock += h;
    this.throttle = this.ground && keys.brake ? 0 : clamp(this.throttle + keys.power * h * 0.43);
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
    // Holding Brake near land helps the pilot settle onto the surface.
    // Over water the same control holds a low pass. Pulling up cancels it.
    const speed = Math.hypot(vel.x, vel.z),
      vy = vel.y;
    const floorHere = !on && this.clearance < 310 ? world.height(pos.x, pos.z) : 0;
    const agl = pos.y - p.gear - floorHere;
    const upright = up.y > 0.3 && vy > -Math.min(24, 7 + speed * 0.37);
    this.assisting = !on && !!keys.brake && floorHere > 0 && agl <= 300 && upright;
    const waterLine = Math.max(this.gear * p.gear, [0.69, 3.14, 0.79][this.id]);
    this.skimming =
      !on &&
      !!keys.brake &&
      floorHere <= 0 &&
      pos.y < 60 &&
      pos.y > 0 &&
      speed > p.rotate * 0.55 &&
      upright &&
      vy > -14 &&
      keys.pitch < 0.25;
    const flare =
      floorHere > 0 && upright && (vy < -0.2 || this.assisting) && keys.pitch < 0.25
        ? clamp(1 - agl / Math.max(9, p.span * 0.45))
        : 0;
    if (this.assisting || (floorHere > 0 && agl < 65 && vy < -0.55)) {
      this.targetGear = 1;
      this.gear = Math.max(this.gear, clamp(1 - agl / 12));
    }
    if (on && keys.pitch < 0.1) this.canRotate = true;
    const rotating = on && this.canRotate && keys.pitch > 0.1 && !keys.brake;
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
      const nose = rotating ? rad * (this.id === 1 ? 10 : 13) * Math.max(0, input.x) * rotation : 0;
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
    if (this.skimming) {
      const pitchTarget = clamp((pos.y - waterLine) * -0.004, -0.09, 0.025);
      omega.z = approach(omega.z, clamp((bank - input.z * 0.14) * 4, -1.9, 1.9), 16, h);
      omega.x = approach(omega.x, clamp((pitchTarget - this.pitch) * 4, -1.2, 1.2), 16, h);
    } else if (this.assisting || flare) {
      if (flare || (this.assisting && agl < 45)) this.measureSurface(floorHere);
      const level = this.assisting ? 1 : flare;
      const bankTarget = mix(input.z * 0.27, -this.cross, flare);
      const pitchTarget = mix(
        clamp(trim + Math.atan2(vy, Math.max(1, speed)), -0.15, 0.16),
        this.tangent + 0.035,
        flare
      );
      omega.z = approach(omega.z, clamp((bank - bankTarget) * 4, -1.8, 1.8), 11 * level, h);
      omega.x = approach(omega.x, clamp((pitchTarget - this.pitch) * 3, -0.9, 0.9), 9 * level, h);
    }
    const w = omega.length();
    if (w > 1e-7)
      this.q
        .multiply(this.dq.setFromAxisAngle(tmp.copy(omega).multiplyScalar(1 / w), w * h))
        .normalize();
    this.axes();
    if (on) {
      this.airBrakeSteps = 0;
      // Ground support removes lift until the pilot explicitly rotates for takeoff.
      if (keys.brake) {
        // A fixed number of physics ticks cancels all rolling and sideways motion,
        // even with residual engine thrust, a tailwind, or a wet downhill surface.
        const left = BRAKE_STEPS - this.brakeSteps;
        if (left > 1) {
          vel.multiplyScalar((left - 1) / left);
          if (yr) vel.applyAxisAngle(tmp.set(0, 1, 0), yr * h);
        } else vel.set(0, 0, 0);
        this.brakeSteps = Math.min(BRAKE_STEPS, this.brakeSteps + 1);
        if (this.brakeSteps === BRAKE_STEPS) this.engine = 0;
      } else {
        this.brakeSteps = 0;
        const mat = materials[this.surface];
        const length = Math.hypot(forward.x, forward.z) || 1;
        const fx = forward.x / length,
          fz = forward.z / length;
        const grip = mat.grip * (1 - env.weather * 0.15);
        const slip = (vel.z * fx - vel.x * fz) * Math.exp(-grip * h);
        const along = vel.x * fx + vel.z * fz + (thrust / p.mass) * h;
        const roll = mat.roll * (1 + this.rough * 0.5) * (1 + 0.24 * env.weather);
        const loss = (roll + (qS * cd) / p.mass) * h;
        const run = along - clamp(along, -loss, loss);
        vel.x = fx * run - fz * slip;
        vel.z = fz * run + fx * slip;
        if (Math.hypot(vel.x, vel.z) < 0.04 && this.engine < 0.02) vel.set(0, 0, 0);
      }
    } else {
      this.brakeSteps = 0;
      vel.addScaledVector(accel, h);
      // The airborne brake sheds excess speed down to approach speed.
      // Its timer is independent of the three-second wheel brake after landing.
      if (keys.brake && upright) {
        const target = p.rotate * 1.06 * Math.sqrt(1.225 / density);
        const left = Math.max(1, BRAKE_STEPS - this.airBrakeSteps);
        this.airBrakeSteps = Math.min(BRAKE_STEPS, this.airBrakeSteps + 1);
        // Restore the small speed loss from spray during a held skim.
        const slowed =
          this.skimming && speed < target
            ? approach(speed, target, 1.3, h)
            : speed - Math.max(0, speed - target) / left;
        const horizontal = Math.hypot(vel.x, vel.z);
        if (
          horizontal > 0.01 &&
          (this.assisting || this.skimming || (speed > target && horizontal > slowed))
        ) {
          vel.x *= slowed / horizontal;
          vel.z *= slowed / horizontal;
        }
      } else this.airBrakeSteps = 0;
      if (this.skimming) {
        const toSurface = waterLine - 0.12 - pos.y;
        const wanted = clamp(1.45 * toSurface, -Math.min(8, 0.17 * speed), 4);
        vel.y = approach(vy, wanted, pos.y < waterLine + 2 ? 18 : 5, h);
      } else if (this.assisting) {
        this.throttle = approach(this.throttle, 0.2, 1.6, h);
        const descent = clamp(1.25 + agl * 0.15, 1.25, Math.min(10, 0.16 * speed + 1.25));
        // Measure descent relative to the slope, especially on a falling hillside.
        const rise =
          agl < 45
            ? clamp(this.dx * vel.x + this.dz * vel.z, -speed * 0.3, speed * 0.2) * clamp(1 - agl / 45)
            : 0;
        vel.y = vy + clamp((rise - descent - vy) * 3, -14, 14) * h;
      } else if (flare) {
        // Absorb a modest descent near the wheels without rescuing a plunge.
        vel.y = mix(vel.y, approach(vy, clamp(vy, -3, -0.8), 3, h), flare);
      }
    }
    pos.addScaledVector(vel, h);
    this.groundSpeed = Math.hypot(vel.x, vel.z);
    const floor = world.height(pos.x, pos.z);
    this.overWater = floor <= 0;
    this.clearance = pos.y - p.gear * (0.48 + 0.52 * this.gear) - Math.max(0, floor);
    this.ground = false;
    this.spray *= Math.exp(-8 * h);
    if (this.clearance < 280 || on) {
      this.probeContacts(h, floor <= 0);
      // Let the undercarriage take up the last few centimetres of travel on a
      // descending slope, rather than missing the ground by a fraction of a wheel.
      const reach = this.assisting && vy < 0 ? p.wheel * 0.58 : 0.005;
      if (!this.ended && floor > 0 && (on || this.clearance < reach)) {
        const takeoff =
          rotating &&
          ratio > 0.93 &&
          this.pitch > this.tangent + 0.025 &&
          (accel.y > 0.05 || (ratio > 1.15 && this.pitch > this.tangent + 0.08));
        this.rollout(floor, on, takeoff, h);
      }
    }
    if (this.ground) this.speed = vel.length();
    if (!this.ground && !this.ended) this.time += h;
    this.vertical = vel.y;
    if (this.route && !this.ended) this.route.track(this, h, on);
    if (this.id === 2 && !this.ended) this.cannon(keys.fire || this.trigger, h);
  }
  // Correct the visual pivot of the jet gear when its wheels carry weight.
  gunOffset() {
    const weight = this.overWater ? 0 : 1 - clamp((this.clearance - 0.01) / 1.29);
    return (
      -this.spring +
      weight *
        weight *
        (3 - 2 * weight) *
        (0.82 * Math.sin(this.pitch) - (this.p.gear - this.p.wheel) * (1 - Math.cos(this.pitch)))
    );
  }
  muzzle(side) {
    const m = new V(side * wingGun.x, wingGun.y, wingGun.z).applyQuaternion(this.q).add(this.pos);
    m.y += this.gunOffset();
    return m;
  }
  cannon(fire, h) {
    this.trigger = false;
    if (
      fire &&
      this.id === 2 &&
      !this.ended &&
      this.clock + 1e-8 >= this.nextShot &&
      this.rounds.length <= MAX_ROUNDS - 2
    ) {
      this.nextShot = this.clock + 0.2;
      this.fired = true;
      // The pair converges on the sight line. Looking around never steers a shot.
      for (const side of [-1, 1]) {
        const p = this.muzzle(side);
        const v = new V(-side * wingGun.x, -wingGun.y, -wingGun.range - wingGun.z)
          .normalize()
          .applyQuaternion(this.q)
          .multiplyScalar(ROUND_SPEED + this.groundSpeed);
        this.rounds.push({ p, v, side, age: 0, clear: 0, kind: 7 });
      }
    }
    for (let i = this.rounds.length - 1; i >= 0; i--) {
      const b = this.rounds[i];
      b.age += h;
      b.v.y -= 9.81 * h;
      if (this.sweepRound(b, h)) {
        if (this.detonations.length >= 32) this.detonations.shift();
        const hit = {
          at: b.p,
          velocity: b.v,
          clock: this.clock,
          surface: b.surface,
          building: b.building,
        };
        this.detonations.push(hit);
        const size =
          b.surface === 'water'
            ? -12
            : b.building
              ? 13
              : b.surface === 'tree'
                ? 5
                : b.surface === 'fixture'
                  ? 3.8
                  : 7;
        if (this.marks.length === 512) this.marks.shift();
        this.marks.push({ at: b.p, size, clock: this.clock });
        this.markRevision++;
        this.rounds.splice(i, 1);
      } else if (b.age >= 20) this.rounds.splice(i, 1);
    }
  }
  sweepRound(b, h) {
    const { world } = this,
      { p, v } = b;
    const length = v.length() * h;
    // Sample the whole path between ticks. Use fine steps near thin trunks
    // and masts, and skip expensive ground queries high above the landscape.
    if (b.clear > length) {
      b.clear -= length;
      p.addScaledVector(v, h);
      return false;
    }
    const agl = p.y - Math.max(0, world.height(p.x, p.z));
    b.clear = Math.max(0, Math.min(50, (agl - 300) * 0.1) - length);
    const n = Math.ceil(length / (agl < 80 ? 0.58 : 3.2));
    for (let k = 0; k < n; k++) {
      p.addScaledVector(v, h / n);
      const { x, y, z } = p;
      if (agl < 60) {
        const floor = Math.max(0, world.height(x, z));
        if (y <= floor) {
          p.y = floor;
          b.surface = floor > 0 ? 'land' : 'water';
          return true;
        }
        if (world.treeHit?.(x, z, y, 0.28)) {
          b.surface = 'tree';
          return true;
        }
      }
      if (agl < 280) {
        const lot = world.buildingAt?.(x, z, y, 0.28, this.ruins);
        if (lot) {
          if (this.ruins.has(lot.key)) b.surface = 'rubble';
          else {
            b.surface = 'building';
            b.building = world.footprint(lot);
            this.ruins.set(lot.key, b.building);
          }
          return true;
        }
        if (!world.buildingAt && world.hit(x, z, y, 0.28)) {
          b.surface = 'structure';
          return true;
        }
      }
      if (agl < 80 && world.fixtureHit?.(x, z, y, 0.28, this.ruins)) {
        b.surface = 'fixture';
        return true;
      }
    }
    return false;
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
    probe.next = this.clock + (kind === 'water' ? 0.045 : 0.064);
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
  probeContacts(h, overWater = true) {
    const { world, pos, vel, groundSpeed: s, sample: t, p } = this;
    let wet = 0,
      actual = 0,
      deepest = 0,
      peak = -Infinity,
      load = 0,
      strength = 0;
    const nearWater = pos.y < Math.max(p.length, p.span) * 0.62 + 5;
    const nearTrees = this.clearance < 55;
    const down = Math.max(0, -vel.y);
    const crest = clamp(0.26 + s * 0.006, 0.26, 0.78);
    let splashX = pos.x,
      splashZ = pos.z,
      tipX = pos.x,
      tipZ = pos.z,
      breaking = false;
    for (const b of this.rig) {
      const wheel = b.kind === 'wheel';
      if (wheel && this.gear < 0.05) continue;
      t.set(b.x, wheel ? b.y * (0.48 + 0.52 * this.gear) : b.y, b.z)
        .applyQuaternion(this.q)
        .add(pos);
      if (world.hit(t.x, t.z, t.y, b.pad, this.ruins)) {
        this.fail('Building collision', t);
        return;
      }
      if (nearTrees && world.treeHit?.(t.x, t.z, t.y, b.pad)) {
        this.fail('Tree collision', t);
        return;
      }
      if (!nearWater) continue;
      if (t.y > peak) {
        peak = t.y;
        tipX = t.x;
        tipZ = t.z;
      }
      // Wave crests catch low tips, pods and tires before the mean water level.
      const margin = wheel || b.kind === 'wing' || b.kind === 'gun' ? crest : crest * 0.55;
      if (t.y > margin || world.height(t.x, t.z) > 0) continue;
      const depth = Math.max(0, -t.y);
      const contact = clamp(1 - t.y / margin, 0.05, 1);
      const sink = Math.max(0, -vel.y - this.omega.z * b.x + this.omega.x * b.z);
      const k = clamp((0.52 + s / 105 + sink * 0.085 + depth * 0.55) * Math.sqrt(contact), 0.18, 2.45);
      wet++;
      if (depth > 0) actual++;
      if (k > strength) {
        strength = k;
        splashX = t.x;
        splashZ = t.z;
      }
      deepest = Math.max(deepest, depth);
      load += contact * (wheel ? 0.35 : 1);
      // Only surface-breaking parts throw fresh spray.
      if (t.y > -1.6) {
        breaking = true;
        this.emit(b, 'water', t, 0, k);
      }
    }
    if (!wet) {
      this.waterTime = this.waterLoad = this.entrySpeed = 0;
      return;
    }
    this.waterTime += h;
    this.spray = Math.max(this.spray, strength);
    this.waterLoad = approach(this.waterLoad, load, 7, h);
    if (actual) this.entrySpeed = Math.max(this.entrySpeed, down);
    if (actual && down > 9 && this.clock >= this.nextSplash) {
      this.nextSplash = this.clock + 1.4;
      this.contacts.push({
        kind: 'plume',
        x: splashX,
        y: 0,
        z: splashZ,
        vx: vel.x,
        vz: vel.z,
        intensity: clamp(0.7 + down / 36 + p.span / 65, 1, 2.5),
        clock: this.clock,
      });
    }
    // No damage clock. Even a long skim remains recoverable until the last
    // extremity, including the vertical stabilizer, goes under.
    if (overWater && peak <= 0) {
      this.ended = 'Fully submerged';
      this.impact = {
        water: true,
        at: new V(pos.x, 0, pos.z),
        velocity: vel.clone(),
        strength: clamp(0.85 + this.entrySpeed / 55 + p.span / 65, 1, 2.3),
      };
      this.vel.set(0, 0, 0);
      this.throttle = this.engine = this.speed = this.groundSpeed = 0;
      this.rounds.length = 0;
      this.skimming = this.trigger = this.fired = false;
      return;
    }
    // The waterline can fall between two samples while the tail or a wing
    // still sticks out. Keep emitting where the last visible section meets the sea.
    if (!breaking && overWater && pos.y < 0 && peak > 0) {
      const u = -pos.y / (peak - pos.y);
      t.set(mix(pos.x, tipX, u), 0, mix(pos.z, tipZ, u));
      this.emit(this.waterlineProbe, 'water', t, 0, clamp(0.5 + down * 0.14, 0.48, 1.75));
    }
    if (!actual) return;
    const immersed = clamp(-pos.y / p.gear);
    const drag = clamp(0.015 * load + deepest * 0.07 + immersed * 2.8, 0, 4);
    const friction = Math.exp(-h * (this.skimming ? Math.min(drag, 0.009) : drag));
    vel.x *= friction;
    vel.z *= friction;
    this.groundSpeed = Math.hypot(vel.x, vel.z);
    // Planing at speed cushions a shallow touch. Let the pilot pull clear
    // or continue down. A deep plunge loses speed and sinks through the spray.
    if (this.skimming) return;
    if (s > p.rotate * 0.48 && down < 12 && this.up.y > 0.46 && this.input.x > -0.53 && pos.y > 0) {
      const liftOut = this.input.x > 0.12 ? 1.4 + this.input.x * 5 : 0;
      const push = clamp((deepest - 0.13) * 2.2, -0.45, 2.5) + liftOut;
      if (vel.y < push) vel.y = approach(vel.y, push, 23, h);
    } else if (pos.y <= 0) {
      this.omega.multiplyScalar(Math.exp(-h * 3));
      const sink = this.input.x > 0.25 && s > p.rotate * 0.55 && this.up.y > 0.52 ? 2.8 : -3.8;
      vel.y = approach(vel.y, sink, 2.4, h);
    }
  }
  measureSurface(y) {
    const { world, pos, forward, right, id } = this;
    const material =
      world.surface?.(pos.x, pos.z, y) || (world.paved(pos.x, pos.z) ? 'pavement' : 'grass');
    const paved = material === 'pavement';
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
    const heading = Math.hypot(forward.x, forward.z) || 1;
    this.tangent = Math.atan((dx * forward.x + dz * forward.z) / heading);
    this.cross = Math.atan((dx * right.x + dz * right.z) / Math.max(0.1, Math.hypot(right.x, right.z)));
    this.surface = material;
    this.dx = dx;
    this.dz = dz;
  }
  rollout(y, on, takeoff, h) {
    this.measureSurface(y);
    const { pos, vel, p, world, dx, dz, surface, sample: t, groundSpeed: speed } = this;
    const flow = dx * vel.x + dz * vel.z;
    if (!on) {
      // Only the closing speed into the local surface matters. Fast travel
      // along a slope is safe, but running head-on into a ridge still hurts.
      const sink = (flow - vel.y) / Math.hypot(dx, dz, 1);
      if (sink > Math.min(17, 7.5 + speed * 0.25)) {
        this.fail('Hard impact', t.set(pos.x, y, pos.z));
        return;
      }
      this.touchdown = clamp(sink * 0.22, 0.2, 1);
      this.spring = 0.14 * this.touchdown;
      this.gear = this.targetGear = 1;
      this.throttle = 0;
      this.assisting = this.stall = this.canRotate = false;
      this.omega.multiplyScalar(0.15);
    }
    pos.y = y + p.gear;
    vel.y = flow;
    this.clearance = 0;
    if (takeoff) {
      pos.y += 0.006;
      vel.y += Math.max(0.1, this.accel.y * h, Math.min(5, speed * Math.hypot(dx, dz) * 0.14));
      return;
    }
    this.ground = true;
    if (surface !== 'pavement' && speed > 2) {
      const intensity = clamp(speed / 35) * materials[surface].dust;
      this.spring += h * (0.18 + this.rough) * intensity * (0.62 + Math.sin(this.clock * 32));
      for (const b of this.rig)
        if (b.kind === 'wheel' && b.x !== 0) {
          t.set(b.x, b.y, b.z).applyQuaternion(this.q).add(pos);
          this.emit(b, surface, t, world.height(t.x, t.z), intensity);
        }
    }
  }
}

const materials = {
  pavement: { roll: 0.15, grip: 12, dust: 0 },
  grass: { roll: 0.64, grip: 6, dust: 0.43 },
  dirt: { roll: 0.46, grip: 8, dust: 0.92 },
  sand: { roll: 0.95, grip: 4, dust: 1 },
  rock: { roll: 0.85, grip: 3, dust: 0.5 },
};
const handling = [
  { base: 2.4, bump: 0.21 },
  { base: 9.4, bump: 0.126 },
  { base: 4.3, bump: 0.151 },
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
    add('gun', wingGun.x, wingGun.y - 0.14, wingGun.z);
    add('gun', wingGun.x, wingGun.y - 0.28, 2.8);
    add('wing', 5.22, -0.13, 4.32);
    add('wing', 3, -0.21, 2.87);
    add('engine', 1.02, -0.79, -1.94);
    add('tail', 2.61, -0.1, 6.47);
  }
  add('nose', 0, [-0.18, -0.42, -0.14][id], [-3.31, -19.12, -7.84][id]);
  add('canopy', 0, [1.22, 2.12, 1.42][id], [0, -7, -2.78][id]);
  add('fin', 0, [1.24, 7.81, 3.28][id], [3.61, 16.9, 5.89][id]);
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
