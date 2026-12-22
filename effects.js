// A single instanced draw for lit spray, foam, soil, smoke, flame and sparks.
// World-space histories survive render-origin rebasing. No per-frame GPU buffers.
const particleVertex = `
attribute vec4 center,traits;
varying vec2 v;
varying vec4 shape;varying float altitude;
void main(){
 v=uv*2.-1.;shape=traits;
 vec4 q=viewMatrix*vec4(center.xyz,1.);
 if(traits.x==7.){
   // Stretch each tracer along its projected path, even in a bank or free look.
   vec3 dir=mat3(viewMatrix)*normalize(traits.yzw);
   vec2 line=dir.xy+q.xy*dir.z/max(-q.z,.1);
   vec2 axis=length(line)>.0001?normalize(line):vec2(0.,1.);
   q.xyz-=dir*(1.-v.y)*5.;
   q.xy+=(vec2(axis.y,-axis.x)*v.x+axis*v.y)*center.w;
 }else if(traits.x==1.){
   vec2 a=vec2(cos(traits.z),sin(traits.z));
   vec2 delta=(v.x*vec2(a.y,-a.x)+v.y*a*1.68)*center.w;
   q=viewMatrix*vec4(center.xyz+vec3(delta.x,0.,delta.y),1.);
 }else{
   float a=traits.z+traits.y*.48;
   vec2 delta=mat2(cos(a),sin(a),-sin(a),cos(a))*(v*center.w*vec2(1.,traits.x==5.?4.8:1.));
   q.xy+=delta;
 }
 altitude=(vec4(q.xyz,0.)*viewMatrix).y+cameraPosition.y;
 gl_Position=projectionMatrix*q;
}`;
const particleFragment =
  common +
  `
uniform float impactY;
varying vec2 v;
varying vec4 shape;varying float altitude;
void main(){
 float kind=floor(shape.x+.5),t=shape.y;
 float radius=length(v);
 if(radius>1.)discard;
 if(kind==7.){
   float glow=1.-smoothstep(.12,.97,radius);
   gl_FragColor=vec4(mix(vec3(1.,.32,.035),vec3(1.8,1.3,.61),glow),glow);
   return;
 }
 float n=fbm(v*3.1+shape.z*21.+vec2(0.,1.4*t));
 float rough=radius+(n-.5)*.67;
 float a=sat((1.-rough)*1.87)*(1.-smoothstep(.43,1.,t));
 vec3 lit=ambient*1.16+lightTint*.48;
 vec3 c=lit*vec3(.78,.91,1.);
 if(kind==0.){a*=.62+n*.5;}
 if(kind==1.){
   float l=abs(radius-.71+.29*(n-.5));
   a=((1.-smoothstep(.02,.17,l))*.46+(1.-radius)*n*.98)*(1.-t)*(.43+.72*n);
   c=lit*vec3(.76,.92,.99);
 }
 if(kind==2.){c=lit*vec3(.79,.646,.439);a*=.48;}
 if(kind==6.){c=lit*vec3(.39,.46,.166);a*=.83;}
 if(kind==3.){
   float heat=sat(1.32-rough*.81-t*.8+(n-.5)*1.27);
   c=mix(vec3(.23,.065,.027),vec3(1.38,.33,.038),smoothstep(.06,.44,heat));
   c=mix(c,vec3(1.69,1.32,.57),smoothstep(.44,.91,heat));
   a*=smoothstep(.04,.36,heat);
 }
 if(kind==3.||kind==4.)a*=smoothstep(-.05,.67,altitude-impactY);
 if(kind==4.){
   float contour=(.6+.23*v.y+.34*n);
   c=lit*mix(vec3(.085,.088,.092),vec3(.37,.36,.35),t)*contour;
   c+=vec3(.52,.14,.023)*max(0.,1.-t*3.8)*n;
   a*=.87*sat(.23+t*9.);
 }
 if(kind==5.){c=vec3(1.72,.82,.22);a=sat(1.-radius*radius)*(1.-t*t);}
 gl_FragColor=vec4(c,sat(a*shape.w)*(1.-smoothstep(.73,1.,radius)));
}`;
class Effects {
  constructor() {
    this.scene = new THREE.Scene();
    this.pool = Array.from({ length: 640 }, () => ({ p: vec(), v: vec(), life: 0 }));
    this.live = [];
    this.debris = [];
    this.cursor = 0;
    this.wake = 0;
    this.geo = new THREE.InstancedBufferGeometry();
    const g = new THREE.PlaneGeometry(2, 2);
    this.geo.setIndex(g.index);
    this.geo.setAttribute('position', g.attributes.position);
    this.geo.setAttribute('uv', g.attributes.uv);
    for (const k of ['center', 'traits'])
      this.geo.setAttribute(
        k,
        new THREE.InstancedBufferAttribute(
          new Float32Array((this.pool.length + MAX_ROUNDS) * 4),
          4
        ).setUsage(THREE.DynamicDrawUsage)
      );
    this.sheet = new THREE.Mesh(
      this.geo,
      shader(particleVertex, particleFragment, {
        depthWrite: false,
        transparent: true,
        side: THREE.DoubleSide,
        forceSinglePass: true,
      })
    );
    this.sheet.frustumCulled = false;
    this.scene.add(this.sheet);
    this.clear();
  }
  clear() {
    for (const o of this.debris) freeTree(o.mesh);
    this.debris.length = this.live.length = 0;
    this.geo.instanceCount = 0;
    this.sheet.visible = false;
    this.blast = this.lastHit = null;
    U.impactY = -1000;
    this.time = this.cursor = this.wake = 0;
    for (const b of this.pool) b.life = 0;
    for (const v of U.waves) v.set(0, 0, 10, 0);
    U.flash.w = 0;
    U.foaming = 0;
  }
  spawn(kind, x, y, z, vx, vy, vz, radius, ttl, alpha = 1, angle = Math.random() * 6.283, age = 0) {
    const item = this.pool[this.cursor++ % [248, 370, 510, 640][quality]];
    item.p.set(x, y, z);
    item.v.set(vx, vy, vz);
    item.kind = kind;
    item.radius = radius;
    item.ttl = item.life = ttl;
    item.alpha = alpha;
    item.angle = angle;
    if (age > 0) this.move(item, age);
  }
  contact(e, age) {
    const { x, y, z, vx, vz, intensity: k, kind } = e;
    const water = kind === 'water',
      grass = kind === 'grass';
    if (water) {
      this.spawn(1, x, 0.047, z, 0, 0, 0, 0.62 + 1.16 * k, 1.82, 0.94, Math.atan2(vz, vx), age);
      U.waves[this.wake++ % U.waves.length].set(x, z, age, k);
    }
    const count = water ? 3 + Math.ceil((quality * 0.95 + 1.7) * k) : 1 + quality * 0.39;
    for (let i = 0; i < count; i++) {
      const scale = (Math.random() - 0.5) * 0.11;
      const v = (water ? 0.065 : 0.04) * Math.random();
      this.spawn(
        water ? 0 : grass && i === 0 ? 6 : 2,
        x,
        y + 0.069,
        z,
        vx * v + vz * scale,
        (water ? 3.6 : 1.3) * (0.65 + Math.random() * 1.77) * k + 0.6,
        vz * v - vx * scale,
        (water ? 0.095 : 0.19) + k * (0.21 + Math.random() * 0.37),
        water ? 0.68 + Math.random() * 0.3 : 0.57 + Math.random() * 0.56,
        water ? 0.9 : k * 0.83,
        Math.random() * 6,
        age
      );
    }
  }
  move(b, dt) {
    b.life -= dt;
    if (b.life <= 0) return;
    const k = b.kind;
    if (k === 1) return;
    b.p.addScaledVector(b.v, dt);
    b.v.multiplyScalar(Math.exp(-dt * (k === 4 ? 0.37 : k === 3 ? 1.5 : 0.75)));
    b.v.y += dt * (k === 4 ? 2.7 : k === 3 ? 4 : k === 2 ? 0.17 : -9.81);
    if (k === 0 && b.p.y < 0) b.life = 0;
  }
  burst(f, aircraft) {
    if (this.blast) return;
    this.blast = f.impact;
    U.impactY = f.impact.at.y;
    this.time = 0;
    this.startView = cam.position.clone();
    this.startRot = cam.quaternion.clone();
    this.startFov = cam.fov;
    this.radius = [6.4, 13, 9.6][f.id] * (0.75 + 0.37 * f.impact.strength);
    this.angle = Math.atan2(-f.forward.x, -f.forward.z) + 1.04;
    this.cloud = 0;
    const { at, velocity: v } = this.blast,
      R = this.radius;
    const random = () => Math.random() - 0.5;
    // Split indexed hull triangles by span and fuselage stations. The pieces
    // are independent meshes with their own inertial motion and angular rates.
    const geom = aircraft.shell.geometry,
      ind = geom.index.array;
    const chunks = Array.from({ length: 10 }, () => []);
    const attr = geom.attributes.position;
    for (let i = 0; i < ind.length; i += 3) {
      const ix = ind[i];
      const x = attr.getX(ix) / f.p.span,
        z = attr.getZ(ix) / f.p.length;
      const part =
        Math.abs(x) > 0.115
          ? (x > 0 ? 0 : 2) + (Math.abs(x) > 0.29 ? 1 : 0)
          : 4 + clamp(Math.floor((z + 0.5) * 6), 0, 5);
      chunks[part].push(ix, ind[i + 1], ind[i + 2]);
    }
    for (const rows of chunks) {
      if (!rows.length) continue;
      const g = new THREE.BufferGeometry();
      const map = new Map(),
        ids = [];
      g.setIndex(
        rows.map((i) => {
          if (!map.has(i)) {
            map.set(i, ids.length);
            ids.push(i);
          }
          return map.get(i);
        })
      );
      for (const [name, attribute] of Object.entries(geom.attributes)) {
        const n = attribute.itemSize,
          data = new Float32Array(ids.length * n);
        for (let i = 0; i < ids.length; i++)
          for (let k = 0; k < n; k++)
            data[i * n + k] = attribute.array[ids[i] * n + k] * (name === 'paint' && k < 3 ? 0.44 : 1);
        g.setAttribute(name, new THREE.BufferAttribute(data, n));
      }
      g.computeBoundingBox();
      const center = g.boundingBox.getCenter(vec());
      g.translate(-center.x, -center.y, -center.z);
      const o = new THREE.Mesh(g, GFX.metal);
      o.quaternion.copy(f.q);
      const delta = center.applyQuaternion(f.q);
      o.position.copy(f.pos).add(delta).sub(origin);
      this.scene.add(o);
      const launch = vec(random() * R * 2, R * (0.6 + Math.random()), random() * R * 2).addScaledVector(
        delta,
        0.69
      );
      launch.addScaledVector(v, Math.min(0.49, 39 / Math.max(1, v.length())));
      launch.y = Math.max(R * 0.48, launch.y);
      this.debris.push({
        mesh: o,
        v: launch,
        spin: vec(random() * 6, random() * 5, random() * 4),
        pad: Math.min(1.4, 0.26 + R * 0.041),
      });
    }
    aircraft.root.visible = false;
    this.explosion(at, v, R, false);
    this.update(f, 0);
  }
  // Share the crash fireball and sparks without triggering the crash camera,
  // control lock, or airframe breakup for a jet round.
  explosion(at, v, R, small) {
    const { x, y, z } = at;
    const random = () => Math.random() - 0.5;
    for (let i = 0; i < (small ? 6 + quality : 11 + quality * 5); i++) {
      const a = random() * R,
        b = random() * R;
      this.spawn(
        3,
        x + a * 0.35,
        y + R * 0.18,
        z + b * 0.35,
        a * 3 + v.x * 0.078,
        (1.2 + random()) * R,
        b * 3 + v.z * 0.078,
        R * (0.66 + Math.random() * 0.74),
        0.78 + Math.random() * 0.72
      );
    }
    for (let i = 0; i < (small ? 13 + quality * 4 : 68 + quality * 35); i++) {
      this.spawn(
        5,
        x + random() * R,
        y + 0.4,
        z + random() * R,
        random() * R * 7 + v.x * 0.22,
        Math.random() * R * 3.4,
        random() * R * 7 + v.z * 0.22,
        R * (0.006 + Math.random() * 0.008),
        0.52 + Math.random() * 1.55
      );
    }
    if (small) {
      for (let i = 0; i < 5 + quality; i++) {
        this.spawn(
          4,
          x + random() * R,
          y + 0.3 * R,
          z + random() * R,
          1 + random() * R,
          R * (1.1 + Math.random()),
          random() * R,
          R * (0.72 + Math.random() * 0.44),
          1.15 + Math.random() * 1.1,
          0.88
        );
      }
    }
  }
  rounds(f) {
    if (f.fired) {
      const muzzle = f.pos.clone().addScaledVector(f.forward, 8.15);
      this.spawn(3, muzzle.x, muzzle.y, muzzle.z, f.vel.x, f.vel.y, f.vel.z, 0.37, 0.072);
      f.fired = false;
    }
    for (const hit of f.detonations) {
      const { at, velocity } = hit;
      // Keep the shared jet-sized blast legible at typical firing distances.
      const radius = clamp(8.8 + f.pos.distanceTo(at) * 0.008, 8.8, 17);
      this.explosion(at, velocity.multiplyScalar(0.026), radius, true);
      if (at.y === 0)
        this.contact({ ...at, kind: 'water', intensity: 2, vx: velocity.x, vz: velocity.z }, 0);
      this.lastHit = hit;
    }
    f.detonations.length = 0;
    if (this.lastHit) {
      const { at, clock } = this.lastHit,
        age = f.clock - clock;
      U.flash.set(at.x - origin.x, at.y + 4.2, at.z - origin.z, 47 * Math.exp(-age * 5.4));
      if (age > 1.4) {
        this.lastHit = null;
        U.flash.w = 0;
      }
    }
  }
  burn(dt) {
    const { at, velocity } = this.blast,
      R = this.radius,
      t = this.time;
    const random = () => Math.random() - 0.5;
    U.flash.set(
      at.x - origin.x,
      at.y + R * 0.53,
      at.z - origin.z + velocity.z * 0.013,
      R * (3.3 * Math.exp(-t * 3.1) + 1.1 * clamp(1.7 - t * 0.32) * (0.97 + 0.11 * Math.sin(t * 38)))
    );
    this.cloud += dt;
    const gap = 0.046 - quality * 0.006;
    while (this.cloud >= gap) {
      this.cloud -= gap;
      const w = 0.64 + 0.5 * Math.exp(-t);
      const x = at.x + random() * R * 1.08,
        z = at.z + random() * R * 1.09;
      this.spawn(
        4,
        x,
        at.y + R * 0.62,
        z,
        2.9 + random() * R * 0.8,
        R * (0.7 + Math.random() * 0.76),
        random() * R * 0.48,
        R * (0.82 + Math.random() * 0.7),
        2.84 + Math.random() * 2.3,
        0.92
      );
      if (t < 3.97)
        this.spawn(
          3,
          x,
          at.y + 0.22,
          z,
          random() * R * 0.72,
          R * (0.61 + Math.random() * 0.66),
          random() * R * 0.78,
          R * w * (0.52 + Math.random() * 0.42),
          0.45 + Math.random() * 0.54
        );
    }
    const steps = Math.max(1, Math.ceil(dt * 60)),
      h = dt / steps;
    for (const o of this.debris) {
      const pos = o.mesh.position;
      for (let i = 0; i < steps; i++) {
        o.v.y -= 9.81 * h;
        o.v.multiplyScalar(Math.exp(-h * 0.47));
        pos.addScaledVector(o.v, h);
        const y = earth.height(pos.x + origin.x, pos.z + origin.z);
        if (y > 0 && pos.y < y + o.pad) {
          pos.y = y + o.pad;
          o.v.y = Math.abs(o.v.y) * 0.28;
          o.v.x *= 0.77;
          o.v.z *= 0.77;
          o.spin.multiplyScalar(0.68);
        }
        o.mesh.rotateX(o.spin.x * h);
        o.mesh.rotateY(o.spin.y * h);
        o.mesh.rotateZ(o.spin.z * h);
      }
      if (o.mesh.position.y < -2) o.mesh.visible = false;
    }
    // Pull out of the live camera, then drift around the impact point.
    const a = this.angle + Math.min(4, t) * 0.084;
    const look = at.clone().sub(origin);
    look.y += R * (0.44 + t * 0.132);
    const radius = R * (4.17 + Math.min(1, t / 3) * 1.1) * Math.max(1, 0.86 / cam.aspect);
    const dest = vec(Math.sin(a) * radius, R * (0.97 + 0.49 * t), Math.cos(a) * radius).add(look);
    for (let i = 1; i <= 9; i++) {
      const k = i / 9,
        v = look.clone().lerp(dest, k);
      const height = earth.height(v.x + origin.x, v.z + origin.z);
      dest.y += Math.max(0, (height + 1 - v.y) / k);
    }
    const fade = 1 - Math.exp(-t * 5.2);
    cam.up.set(0, 1, 0);
    cam.position.copy(this.startView).lerp(dest, fade);
    cam.position.y = Math.max(
      cam.position.y,
      1.4,
      earth.height(cam.position.x + origin.x, cam.position.z + origin.z) + 1.2
    );
    cam.fov = mix(this.startFov, 57, fade);
    cam.lookAt(look);
    cam.quaternion.slerp(this.startRot, 1 - fade);
  }
  update(f, dt) {
    this.time += dt;
    for (const b of this.pool) if (b.life > 0) this.move(b, dt);
    for (const wave of U.waves) wave.z += dt;
    if (!this.blast && f.id === 2) this.rounds(f);
    for (const event of f.contacts) this.contact(event, f.clock - event.clock);
    f.contacts.length = 0;
    U.foaming = U.waves.some((w) => w.z < 1.5) ? 1 : 0;
    U.waves.forEach((w, i) => U.waveView[i].set(w.x - origin.x, w.y - origin.z, w.z, w.w));
    if (this.blast) this.burn(dt);
    const list = this.live;
    list.length = 0;
    const c = cam.position;
    for (const b of this.pool)
      if (b.life > 0) {
        b.depth = (b.p.x - origin.x - c.x) ** 2 + (b.p.y - c.y) ** 2 + (b.p.z - origin.z - c.z) ** 2;
        list.push(b);
      }
    if (!this.blast)
      for (const b of f.rounds) {
        b.depth = (b.p.x - origin.x - c.x) ** 2 + (b.p.y - c.y) ** 2 + (b.p.z - origin.z - c.z) ** 2;
        list.push(b);
      }
    list.sort((a, b) => b.depth - a.depth);
    const { center, traits } = this.geo.attributes;
    list.forEach((b, i) => {
      if (b.kind === 7) {
        const size = clamp(Math.sqrt(b.depth) * 0.005, 0.125, 7);
        center.setXYZW(i, b.p.x - origin.x, b.p.y, b.p.z - origin.z, size);
        traits.setXYZW(i, 7, b.v.x, b.v.y, b.v.z);
        return;
      }
      const t = 1 - b.life / b.ttl;
      const scale =
        b.kind === 1
          ? 0.24 + t * 1.37
          : b.kind === 5
            ? 1
            : b.kind === 4
              ? 0.27 + t * 1.66
              : b.kind === 3
                ? 0.68 + 0.64 * Math.sin(t * 2.93)
                : 0.5 + t * 1.23;
      center.setXYZW(i, b.p.x - origin.x, b.p.y, b.p.z - origin.z, b.radius * scale);
      let angle = b.angle;
      if (b.kind === 5) {
        const m = cam.matrixWorldInverse.elements,
          v = b.v;
        angle =
          Math.atan2(-(m[0] * v.x + m[4] * v.y + m[8] * v.z), m[1] * v.x + m[5] * v.y + m[9] * v.z) -
          t * 0.48;
      }
      traits.setXYZW(i, b.kind, t, angle, b.alpha);
    });
    center.needsUpdate = traits.needsUpdate = true;
    this.geo.instanceCount = list.length;
    this.sheet.visible = !!list.length;
  }
}
