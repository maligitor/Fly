// A seamless material atlas built once in memory. RGBA stores stone detail,
// fracture ridges, clusters of tree crowns and grit. Distant samples use mipmaps.
function surfaceMap() {
  const n = 512,
    out = new Uint8Array(n * n * 4),
    seed = new Float32Array(n * n);
  for (let i = 0; i < seed.length; i++) seed[i] = earth.hash(i, 879);
  function lattice(x, y, mask) {
    return seed[(x & mask) + n * (y & mask)];
  }
  function octave(x, y, k) {
    const mask = k - 1,
      px = Math.floor(x),
      py = Math.floor(y),
      dx = x - px,
      dy = y - py;
    const u = dx * dx * (3 - 2 * dx),
      v = dy * dy * (3 - 2 * dy);
    return mix(
      mix(lattice(px, py, mask), lattice(px + 1, py, mask), u),
      mix(lattice(px, py + 1, mask), lattice(px + 1, py + 1, mask), u),
      v
    );
  }
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const i = y * n + x,
        u = x / n,
        v = y / n,
        grit = seed[i];
      let amp = 0.43,
        stone = 0,
        crack = 0;
      const a = u + 0.053 * (octave(u * 8, v * 8, 8) - 0.5),
        b = v + 0.047 * (octave(u * 16, v * 16, 16) - 0.5);
      for (let k = 8; k <= 256; k *= 2) {
        const h = octave(a * k, b * k, k);
        stone += (h - 0.5) * amp;
        crack += Math.abs(0.5 - h) * amp;
        amp *= 0.744;
      }
      let crown = 0;
      const sx = Math.floor(x / 8),
        sy = Math.floor(y / 8);
      for (let j = sy - 1; j <= sy + 1; j++)
        for (let k = sx - 1; k <= sx + 1; k++) {
          const X = x / 8 - k - lattice(k, j, 63),
            Y = y / 8 - j - lattice(k + 77, j + 11, 63);
          const r = lattice(k + 35, j, 63);
          crown = Math.max(crown, (1 - (X * X + Y * Y) * 1.65) * (0.32 + 0.68 * r));
        }
      out.set(
        [
          255 * clamp(0.5 + stone * 1.41 + (grit - 0.5) * 0.084),
          255 * clamp(crack * 1.61),
          255 * clamp(crown + 0.18 * (grit - 0.5)),
          255 * grit,
        ],
        i * 4
      );
    }
  const tex = new THREE.DataTexture(out, n, n, THREE.RGBAFormat);
  tex.generateMipmaps = true;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

// A spring-damped head response to longitudinal acceleration and normal load.
// The camera is rebuilt from the aircraft pose before each call. Physics and
// flight guidance always use the unmodified axes.
function airframeMotion(f, inside, dt, init) {
  if (!cfg.motion) {
    f.viewMotion = null;
    return;
  }
  if (!f.viewMotion || init) f.viewMotion = { v: f.groundSpeed, accel: 0, g: 0 };
  const m = f.viewMotion,
    t = f.clock;
  const dv = clamp((f.groundSpeed - m.v) / Math.max(0.008, dt), -17, 12);
  m.v = f.groundSpeed;
  m.accel = approach(m.accel, dv, 6, dt);
  m.g = approach(m.g, f.ground ? 0 : clamp(f.load - 1, -2, 3), 4.1, dt);
  const roll = f.ground
    ? clamp(f.groundSpeed / 39) * (0.27 + f.rough * 0.6 + (f.surface === 'pavement' ? 0 : 0.39))
    : 0;
  const gust = f.ground
    ? 0
    : clamp(
        0.043 * Math.abs(f.wind.y) + 0.28 * Math.max(0, Math.abs(m.g) - 0.62) + (f.stall ? 0.36 : 0)
      );
  const vibration =
    (Math.sin(t * 45.37) + 0.51 * Math.sin(t * 68.86) + 0.26 * Math.sin(t * 98.17)) * (roll + gust);
  const bump = f.touchdown * Math.cos((1 - f.touchdown) * 10);
  if (inside) {
    const idle = (f.id === 0 ? 0.003 : 0.00052) * (0.24 + f.engine) * Math.sin(t * 46.1);
    cam.translateY(-0.012 * m.g + 0.009 * vibration + idle - 0.034 * bump);
    cam.translateZ(0.0023 * m.accel);
    cam.rotateX(-0.00076 * m.accel - 0.0031 * m.g + 0.00194 * vibration - 0.008 * bump);
    cam.rotateZ(0.0018 * gust * Math.cos(t * 14.86));
  } else {
    cam.fov += 3.2 * earth.smooth(50, 331, f.speed);
    cam.rotateX(0.0012 * vibration - 0.0056 * bump - 0.0016 * m.g);
    cam.rotateZ(0.0017 * gust * Math.sin(t * 13.7));
  }
}

// The jet's hot core and the translucent gas volume have independent falloffs.
// Kept in the same depth pass as the tail so the fuselage occludes the plume.
function turbineGlow(root) {
  const throttle = { value: 0 },
    clock = { value: 0 };
  const mat = new THREE.ShaderMaterial({
    uniforms: { heat: throttle, time: clock },
    vertexShader: `
    varying vec3 local;
    uniform float heat;
    void main(){
     local=position;
     vec3 p=position;
     p.z*=.19+heat*3.32;
     gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
    }`,
    fragmentShader: `
    varying vec3 local;
    uniform float heat,time;
    void main(){
      float z=local.z;
      float core=1.-smoothstep(.29,.53,length(local.xy));
      float ripple=.83+.17*cos(21.*z-15.*time+cos(time*39.));
      vec3 fire=mix(vec3(1.5,.31,.053),vec3(.38,.57,1.04),smoothstep(.07,.74,z));
      float gas=pow(max(0.,1.-z),1.82)*ripple;
      float flame=heat*gas*(.29+.11*cos(18.*z))+.64*core*(1.-smoothstep(.0,.1,z));
      gl_FragColor=vec4(fire+vec3(.29,.44,.45)*core*heat,flame*(heat+.126));
    }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  const tube = new THREE.CylinderGeometry(0.176, 0.512, 1, 32, 8)
    .rotateX(Math.PI / 2)
    .translate(0, 0, 0.5);
  const object = new THREE.Mesh(tube, mat);
  object.position.z = 7.106;
  object.frustumCulled = false;
  root.add(object);
  return (t, power) => {
    throttle.value = earth.smooth(0.72, 1, power) * (0.954 + 0.046 * Math.sin(t * 29.1));
    clock.value = t;
  };
}

// A history of positions in world space leaves vapour behind in the air even
// as the aircraft turns or the terrain streamer changes its local origin.
class Vapour {
  constructor(scene) {
    this.n = 136;
    this.paths = Array.from({ length: 2 }, () =>
      Array.from({ length: this.n }, () => ({ p: vec(), wind: vec(), born: 0, life: 0, w: 0, a: 0 }))
    );
    this.delta = vec();
    this.toEye = vec();
    this.axis = vec();
    this.source = vec();
    const geo = (this.geo = new THREE.BufferGeometry()),
      index = [];
    for (let lane = 0; lane < 2; lane++)
      for (let i = 0; i < this.n - 1; i++) {
        const j = (lane * this.n + i) * 2;
        index.push(j, j + 1, j + 2, j + 2, j + 1, j + 3);
      }
    geo.setIndex(index);
    for (const k of ['position', 'vapor'])
      geo.setAttribute(
        k,
        new THREE.BufferAttribute(new Float32Array(this.n * 12), 3).setUsage(THREE.DynamicDrawUsage)
      );
    this.mesh = new THREE.Mesh(
      geo,
      shader(
        `
      attribute vec3 vapor;
      varying vec3 flow;
      void main(){
        flow=vapor;
        gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
      }`,
        `
      varying vec3 flow;
      uniform vec3 ambient,lightTint;
      void main(){
        float x=flow.x+.06*sin(flow.z*19.)+.034*cos(flow.z*71.+flow.x*5.);
        float d=1.-smoothstep(.02,.95,abs(x));
        gl_FragColor=vec4((ambient+lightTint*.77)*vec3(.91,.976,1.05),flow.y*d*d);
      }`,
        { transparent: true, side: THREE.DoubleSide, depthWrite: false }
      )
    );
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
    this.clear();
  }
  clear() {
    this.count = this.last = this.mode = 0;
    this.active = this.mesh.visible = false;
  }
  update(f, dt, t, blast) {
    const high = earth.smooth(6800, 8960, f.pos.y);
    const turning = earth.smooth(1.24, 2.58, Math.abs(f.load) + 0.37 * U.wetGlass);
    const density =
      f.id && !f.ground && !blast && !f.waterTime
        ? earth.smooth(51, 101, f.speed) * Math.max(high, turning)
        : 0;
    const mode = density > 0.024 ? (high > 0 ? 2 : 1) : 0;
    if (!this.count && !mode) return;
    if (mode && this.mode && this.mode !== mode) this.clear();
    const changing = mode !== this.mode;
    const sample = changing || !this.count || t - this.last >= (mode === 1 ? 0.028 : 0.055);
    const keep = Math.min(this.n, this.count + (sample ? 1 : 0));
    const { position, vapor } = this.geo.attributes;
    const span = mode === 2 ? (f.id === 1 ? 5.74 : 0.07) : f.id === 1 ? 17.48 : 5.2;
    const y = mode === 2 ? (f.id === 1 ? -1.55 : 0) : f.id === 1 ? 0.883 : -0.055;
    const z = mode === 2 ? (f.id === 1 ? -0.44 : 7.15) : f.id === 1 ? 5.96 : 4.19;
    let alive = 0;
    for (let lane = 0; lane < 2; lane++) {
      const pts = this.paths[lane];
      if (sample) pts.unshift(pts.pop());
      const head = pts[0];
      if (mode) {
        const point = this.source
          .set((lane ? 1 : -1) * span, y, z)
          .applyQuaternion(f.q)
          .add(f.pos);
        head.p.copy(point);
        head.wind.copy(f.wind);
        head.born = t;
        head.life = mode === 2 ? 6.83 : 1.51;
        head.w = mode === 2 ? 0.82 : 0.204;
        head.a = (changing ? 0 : density) * (mode === 2 ? (f.id === 1 ? 0.74 : 0.39) : 0.74);
      } else if (sample) {
        head.p.copy(pts[1].p);
        head.born = t;
        head.life = 1;
        head.a = 0;
        head.w = 0.15;
      }
      for (let i = 0; i < keep; i++) {
        const pt = pts[i],
          age = t - pt.born,
          r = clamp(age / pt.life);
        if (i > 0 || !mode) pt.p.addScaledVector(pt.wind, dt);
        if (r < 1 && pt.a > 0.001) alive++;
        const tangent = this.delta.subVectors(
          pts[Math.max(0, i - 1)].p,
          pts[Math.min(keep - 1, i + 1)].p
        );
        this.toEye.copy(cam.position).add(origin).sub(pt.p);
        const width = pt.w * (0.59 + 3.65 * r + 0.11 * Math.sin(15 * pt.born));
        this.axis.crossVectors(tangent, this.toEye).normalize().multiplyScalar(width);
        const a =
          i === keep - 1 ? 0 : pt.a * (1 - r) ** 1.61 * earth.smooth(0, pt.w > 0.5 ? 0.24 : 0.079, age);
        for (let side = 0; side < 2; side++) {
          const k = (this.n * lane + i) * 2 + side,
            dir = side * 2 - 1;
          position.setXYZ(
            k,
            pt.p.x - origin.x + dir * this.axis.x,
            pt.p.y + dir * this.axis.y - age * 0.34,
            pt.p.z - origin.z + dir * this.axis.z
          );
          vapor.setXYZ(k, dir, a, pt.born);
        }
      }
      // Collapse unused tail triangles to one point.
      for (let i = keep * 2; i < this.n * 2; i++) {
        const k = this.n * 2 * lane + i;
        position.copyAt(k, position, k - 1);
        vapor.setXYZ(k, 0, 0, 0);
      }
    }
    this.mode = mode;
    this.count = keep;
    if (sample) this.last = t;
    position.needsUpdate = vapor.needsUpdate = true;
    this.active = this.mesh.visible = alive > 0;
    if (!mode && !alive) this.clear();
  }
}

// Airfield equipment in airport-local metres. Both runway directions have
// their own four-light approach bar. The colour depends on the pilot's eye.
function dressAirfield(root, b, a, stripe) {
  const end = a.len * 0.5;
  const goldLine = colour('f5c448', -2),
    edgeLine = colour('eeeada', -2);
  for (const z of [0, -a.len * 0.451, a.len * 0.451, -a.len * 0.26, a.len * 0.26]) {
    for (const x of [63, 64, 65, 66]) {
      if (x > 64) stripe(goldLine, x, z, 0.32, 26, 0.123);
      else for (let i = -12; i <= 12; i += 2) stripe(goldLine, x, z + i, 0.32, 1.13, 0.123);
    }
    // Curved lead-in from the parallel taxiway.
    for (const s of [-1, 1]) {
      if (s * z > a.len * 0.44) continue;
      for (let i = 0; i < 10; i++) {
        const arc = ((i + 0.5) * Math.PI) / 20;
        b.box(
          goldLine,
          138 + 13 * Math.sin(arc),
          0.119,
          z + s * 13 * (1 - Math.cos(arc)),
          2.13,
          0.02,
          0.31,
          0,
          -s * arc
        );
      }
    }
  }
  for (let i = -2; i <= 2; i++) {
    const z = 65 + i * 59;
    if (Math.abs(z) > a.len * 0.226) continue;
    stripe(goldLine, 227, z, 109, 0.38, 0.124);
    for (let j = 0; j < 3; j++) stripe(goldLine, 272 + j * 4, z, 0.32, 5, 0.125);
    for (let j = -1; j <= 1; j += 2) {
      stripe(edgeLine, 258, z + j * 23, 58, 0.21, 0.122);
      stripe(edgeLine, 287, z + j * 14, 0.21, 18, 0.122);
    }
  }
  stripe(edgeLine, 182, 0, 0.22, a.len * 0.47);
  stripe(edgeLine, 208, 0, 0.22, a.len * 0.47);
  for (let z = -a.len * 0.23; z < a.len * 0.23; z += 14) stripe(edgeLine, 195, z, 0.26, 6.5, 0.112);
  // Approach lights remain distinct in daylight. Fade on the back side.
  const lamps = [];
  for (let s of [1, -1]) {
    for (let j = 0; j < 4; j++) {
      const x = -s * (45 + 8 * j),
        z = s * (end - 292);
      b.box('e2e1d5', x, 0.76, z, 1.27, 0.39, 0.86);
      b.box('3c4651', x, 0.79, z + 0.432 * s, 1.12, 0.22, 0.04);
      b.box('888583', x, 0.32, z, 0.27, 0.64, 0.27);
      lamps.push([x, 0.8, z + 0.48 * s, 'ffffff']);
    }
  }
  const approach = lightDots(root, lamps);
  if (!GFX.papi)
    GFX.papi = shader(
      `
    attribute vec3 color;
    varying vec3 bulb;
    uniform float rain;
    void main(){
      vec4 q=modelViewMatrix*vec4(position,1.);
      float d=length(q.xyz);
      bulb=color*exp(-d*(.000136+rain*.00056));
      gl_PointSize=clamp(3.+2800./max(1.,d),3.,16.);
      gl_Position=projectionMatrix*q;
    }`,
      `varying vec3 bulb;
    void main(){
      float r=length(gl_PointCoord-.5);
      float strength=(1.-smoothstep(.06,.46,r))*.46+1.-smoothstep(.13,.26,r);
      gl_FragColor=vec4(bulb,strength);
    }`,
      { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }
    );
  approach.material = GFX.papi;
  const detail = group(root),
    socks = [],
    traffic = [];
  for (const s of [-1, 1]) {
    const x = -s * 81,
      z = s * (end - 148);
    const sock = group(detail, x, 8, z);
    const fabric = new Builder();
    for (let i = 0; i < 6; i++) {
      b.rod(
        i % 2 ? 'f96432' : 'efede8',
        [x, (8 * i) / 6, z],
        [x, (8 * (i + 1)) / 6, z],
        0.105,
        0.094,
        7
      );
      fabric.rod(
        i % 2 ? 'f65a21' : 'fcf8de',
        [0, 0, 0.48 + i * 0.76],
        [0, 0, 1.24 + i * 0.76],
        0.59 - i * 0.064,
        0.59 - (i + 1) * 0.064,
        12
      );
    }
    for (const u of [-1, 1]) fabric.rod('888a81', [0, 0, 0], [0.51 * u, 0, 0.5], 0.025);
    fabric.mesh(sock, GFX.city);
    socks.push({ sock, wind: vec() });
    // A fuel truck and a luggage tug on opposite sides of the apron loop.
    const car = group(detail),
      body = new Builder();
    const c = s < 0 ? 'e3972a' : 'edf1ed';
    const tires = (z, w) => {
      for (let k of [-1, 1])
        body.rod('1c2225', [k * (w - 0.35), 0.45, z], [k * w, 0.45, z], 0.435, 0.435, 9);
    };
    body.box('263138', 0, 0.72, 0, 2.23, 0.36, 3.9);
    body.box(c, 0, 1.23, 0.67, 2.37, 0.91, 2.48);
    body.box('384954', 0, 2.05, 0.86, 2.23, 1.02, 1.89);
    body.box(c, 0, 2.61, 0.86, 2.38, 0.19, 2.12);
    body.box(colour('ffae12', -1), 0, 2.83, 0.86, 0.56, 0.25, 0.41);
    tires(1.22, 1.19);
    tires(-1.23, 1.19);
    if (s < 0)
      for (let j = 0; j < 3; j++) {
        const dz = -4.14 - j * 4.14;
        body.box('626d76', 0, 0.56, dz + 1.9, 0.21, 0.16, 1.63);
        body.box('c8c9bd', 0, 0.84, dz, 2.28, 0.31, 3.36);
        body.box('5c6976', 0, 1.54, dz, 2.16, 1.18, 3.18);
        body.box('dbcba9', 0, 2.19, dz, 2.28, 0.14, 3.29);
        tires(dz + 1.12, 1.16);
        tires(dz - 1.12, 1.16);
      }
    else {
      body.box('454c51', 0, 0.77, -3.56, 2.44, 0.4, 7.2);
      body.rod('e4e3db', [0, 2, -0.39], [0, 2, -6.79], 1.09, 1.09, 16);
      body.rod('117b8e', [0, 2, -4.1], [0, 2, -5.34], 1.11, 1.11, 16);
      tires(-5.9, 1.3);
      tires(-4.81, 1.3);
    }
    body.mesh(car, GFX.city);
    lightDots(car, [
      [-0.83, 1.31, 1.945, 'ffeeba'],
      [0.83, 1.31, 1.945, 'ffeeba'],
      [0, 2.983, 0.86, 'ffae30'],
    ]);
    traffic.push(car);
  }
  root.userData.service = { a, detail, socks, traffic, approach };
}
function updateAirfield(root, eye) {
  const { a, detail, socks, traffic, approach } = root.userData.service;
  const x = eye.x - root.position.x,
    z = eye.z - root.position.z;
  const h = eye.y - root.position.y;
  const dist = Math.hypot(x, z, h);
  detail.visible = dist < a.len * 0.5 + 2100;
  approach.visible = dist < 9600;
  if (approach.visible) {
    const colors = approach.geometry.attributes.color;
    for (let i = 0; i < 8; i++) {
      const d = (i < 4 ? z : -z) - (a.len * 0.5 - 292);
      const angle = (Math.atan2(h - 0.8, Math.max(1, d)) * 180) / Math.PI;
      const white = earth.smooth(3.47 - 0.333 * (i % 4), 3.53 - 0.333 * (i % 4), angle);
      const k = earth.smooth(0, 62, d) * (1 - earth.smooth(0.34, 0.67, Math.abs(x) / Math.max(130, d)));
      colors.setXYZ(i, 1.32 * k, (0.022 + 1.19 * white) * k, (0.012 + 1.031 * white) * k);
    }
    colors.needsUpdate = true;
  }
  if (!detail.visible) return;
  const t = U.clockTime;
  for (const { sock, wind } of socks) {
    atmosphere(
      a.x + sock.position.x,
      a.y + 8,
      a.z + sock.position.z,
      flight?.clock ?? t,
      U.rain,
      cfg.turb,
      wind
    );
    sock.rotation.order = 'YXZ';
    sock.rotation.y = Math.atan2(wind.x, wind.z) + 0.037 * Math.sin(t * 4.36);
    sock.rotation.x =
      1.294 - 1.23 * earth.smooth(0.1, 6.73, Math.hypot(wind.x, wind.z)) + 0.068 * Math.sin(7.31 * t);
  }
  const length = 0.397 * a.len,
    r = 8,
    bend = Math.PI * r,
    period = 2 * (length + bend);
  traffic.forEach((v, i) => {
    const d = (t * 8.63 + i * period * 0.5 + length * 0.44) % period;
    const u = d % (length + bend),
      s = d < length + bend ? 1 : -1;
    const turn = clamp((u - length) / r, 0, Math.PI);
    v.position.set(
      195 + s * r * Math.cos(turn),
      0.08,
      s * (Math.min(length, u) - length * 0.5 + r * Math.sin(turn))
    );
    v.rotation.y = (s > 0 ? 0 : Math.PI) - turn;
  });
}

// Decorative street plantings stay beside the lots and use the existing
// foliage buffers, leaving runway clearings and the road surface open.
function plantLots(data, spec) {
  const n = data.boxes.length;
  if (!n || quality === 0) return;
  const old = data.trees.length;
  const trees = new Float32Array(old + 8 * n),
    traits = new Float32Array(old + 8 * n);
  trees.set(data.trees);
  traits.set(data.traits);
  let j = old;
  for (const box of data.boxes) {
    const f = earth.hash(box.x, box.z, 41);
    const curb = Math.round(box.x / 128) * 128;
    const x = curb + Math.sign(box.x - curb) * (8.8 + 1.52 * f);
    for (let i = 0; i < 2; i++) {
      const z = box.z + 14.6 * (i * 2 - 1),
        r = earth.hash(x, z, 16);
      const h = earth.height(x, z);
      trees.set([x - spec.x, h - 0.2, z - spec.z, 5.36 + 4.28 * r], j);
      traits.set([4.12 + 2.61 * f, 1, 0.3 + 0.66 * r, f * 6.28 + r], j);
      j += 4;
    }
  }
  data.trees = trees;
  data.traits = traits;
}
