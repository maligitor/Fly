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
 }else if(traits.x==11.){
   // A strip spans the distance travelled between consecutive contacts.
   vec2 dir=vec2(cos(traits.z),sin(traits.z));
   vec2 delta=vec2(dir.y,-dir.x)*v.x*center.w+dir*v.y*traits.w;
   q=viewMatrix*vec4(center.xyz+vec3(delta.x,0.,delta.y),1.);
 }else if(traits.x==1.||traits.x==8.){
   vec2 a=vec2(cos(traits.z),sin(traits.z));
   vec2 delta=(v.x*vec2(a.y,-a.x)+v.y*a*(traits.x==8.?1.:1.68))*center.w;
   q=viewMatrix*vec4(center.xyz+vec3(delta.x,0.,delta.y),1.);
 }else{
   float a=traits.z+traits.y*.48;
   vec2 delta=mat2(cos(a),sin(a),-sin(a),cos(a))*(v*center.w*vec2(1.,traits.x==5.?4.8:(traits.x==9.?3.:1.)));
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
 if(kind==11.){
   float n=fbm(v*vec2(6.,9.)+shape.z*23.+t*1.4);
   float edge=abs(v.x)+(n-.5)*.44;
   float density=(1.-smoothstep(.1,.89,edge))*(.27+n*.43)
     +(1.-smoothstep(.02,.29,abs(edge-.64)))*.83;
   float fade=(1.-smoothstep(.28,1.,abs(v.y)))*(1.-t*t);
   vec3 c=mix(vec3(.32,.71,.79),vec3(.98,1.,1.06),smoothstep(.14,.66,n));
   gl_FragColor=vec4(c*(ambient+lightTint*.51),sat(density*fade*(.32+.85*n)));
   return;
 }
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
 if(kind==8.){
   float chop=noise2(v*32.+shape.z+t*1.2);
   float edge=radius-.75+(n-.5)*.21+(chop-.5)*.064;
   float crest=1.-smoothstep(.008,.071,abs(edge));
   float inner=1.-smoothstep(.02,.17,abs(edge+.18));
   a=(crest*(.32+chop)+inner*chop*.71)*(.46+n)*(1.-t*t);
   c=lit*vec3(.76,.93,1.04);
 }
 if(kind==9.||kind==10.){
   float sunlit=smoothstep(.17,.81,n+.08*v.y);
   c=(ambient+lightTint*.46)*mix(vec3(.47,.68,.79),vec3(1.12,1.15,1.16),sunlit);
   if(kind==9.)c*=1.21;
   else c*=.79+.21*smoothstep(.1,5.,altitude);
   a*=kind==9.?1.35:smoothstep(.13,.69,n)*1.24;
   a*=smoothstep(-.27,.22,altitude);
 }
 if(kind==12.){c=lit*vec3(.96,.97,.99);a*=smoothstep(.07,.81,n);}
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
    this.vapour = new Vapour(this.scene);
    // Reserve 192 slots for long foam trails so short-lived spray cannot erase them.
    this.pool = Array.from({ length: 640 + 192 }, () => ({ p: vec(), v: vec(), life: 0 }));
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
    // One instanced batch of tumbling slabs, shared by all active collapses.
    this.chunks = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      shader(
        `
      varying vec3 face, point;
      varying float tone;
      void main(){
        point=(instanceMatrix*vec4(position,1.)).xyz;
        face=normalize(mat3(instanceMatrix)*normal);
        tone=.18+.37*fract(float(gl_InstanceID)*.618);
        gl_Position=projectionMatrix*viewMatrix*vec4(point,1.);
      }`,
        common +
          `
      varying vec3 face, point;
      varying float tone;
      void main(){
        vec3 c=vec3(1.,.91,.79)*tone*(ambient+lightTint*max(0.,dot(face,lightDir))+fireLight(point));
        gl_FragColor=vec4(fogged(c,point-cameraPosition),1.);
      }`
      ),
      104
    );
    this.chunks.frustumCulled = false;
    this.chunks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.fragments = Array.from({ length: 104 }, () => ({
      p: vec(),
      v: vec(),
      size: vec(),
      spin: vec(),
      life: 0,
    }));
    this.chunkPose = new THREE.Object3D();
    this.fires = [];
    this.scene.add(this.chunks, this.sheet);
    this.clear();
  }
  clear() {
    this.vapour.clear();
    this.landingPulse = this.sprayTimer = 0;
    for (const o of this.debris) freeTree(o.mesh);
    this.debris.length = this.live.length = 0;
    this.chunks.count = this.chunkCursor = this.fires.length = 0;
    this.revision = -1;
    this.nextExpiry = Infinity;
    U.scarCount = 0;
    for (const b of this.fragments) b.life = 0;
    this.geo.instanceCount = 0;
    this.sheet.visible = false;
    this.blast = this.lastHit = null;
    U.impactY = -1000;
    this.time = this.cursor = this.foamCursor = this.wake = 0;
    for (const b of this.pool) b.life = 0;
    for (const v of U.waves) v.set(0, 0, 10, 0);
    U.flash.w = 0;
    U.foaming = 0;
  }
  spawn(kind, x, y, z, vx, vy, vz, radius, ttl, alpha = 1, angle = Math.random() * 6.283, age = 0) {
    const slot =
      kind === 11
        ? 640 + (this.foamCursor++ % 192)
        : this.cursor++ % (this.blast?.water ? 640 : [320, 400, 510, 640][quality]);
    const item = this.pool[slot];
    item.p.set(x, y, z);
    item.v.set(vx, vy, vz);
    item.kind = kind;
    item.radius = radius;
    item.ttl = item.life = ttl;
    item.alpha = alpha;
    item.angle = angle;
    if (age > 0) this.move(item, age);
  }
  // Store only the nearby surface stamps relevant to a fragment, and refresh
  // the lookup on impact or origin shifts rather than uploading it every frame.
  updateScars(f) {
    U.scarTime = f.clock + (this.blast ? this.time : 0);
    if (!f.markRevision) {
      U.scarCount = 0;
      return;
    }
    if (
      this.revision === f.markRevision &&
      this.scarX === origin.x &&
      this.scarZ === origin.z &&
      U.scarTime < this.nextExpiry
    )
      return;
    this.nextExpiry = Infinity;
    this.revision = f.markRevision;
    this.scarX = origin.x;
    this.scarZ = origin.z;
    const data = U.scarMap.image.data;
    data.fill(0);
    let count = 0;
    for (let n = f.marks.length - 1; n >= 0; n--) {
      const { at, size, clock } = f.marks[n];
      const x = at.x - origin.x,
        z = at.z - origin.z,
        r = Math.abs(size);
      if (Math.abs(x) > 8600 || Math.abs(z) > 8600 || (size < 0 && U.scarTime - clock >= 9)) continue;
      if (size < 0) this.nextExpiry = Math.min(this.nextExpiry, clock + 9);
      count++;
      for (let u = Math.floor((x - r) / 16); u <= Math.floor((x + r) / 16); u++)
        for (let v = Math.floor((z - r) / 16); v <= Math.floor((z + r) / 16); v++) {
          const row = (((u * 173) ^ (v * 937)) & 4095) * 16;
          for (let j = row; j < row + 16; j += 4) {
            if (data[j + 3] === 0) {
              data[j] = x;
              data[j + 1] = size < 0 ? clock : at.y;
              data[j + 2] = z;
              data[j + 3] = size;
              break;
            }
            if (data[j + 3] === size && Math.abs(data[j] - x) < 0.8 && Math.abs(data[j + 2] - z) < 0.8)
              break;
          }
        }
    }
    U.scarCount = count;
    U.scarMap.needsUpdate = true;
  }
  // A foam collar spreads along the surface while radial fans of spray and
  // individual droplets follow ballistic paths back into the water.
  plume(at, R, large = false) {
    const { x, z } = at;
    const jets = large ? 27 + quality * 4 : 8 + quality;
    this.spawn(8, x, 0.095, z, 0, 0, 0, R * 2.1, large ? 3.65 : 1.7, 1);
    this.spawn(1, x, 0.077, z, 0, 0, 0, R * 0.86, large ? 3.1 : 1.65, 1);
    U.waves[this.wake++ % U.waves.length].set(x, z, 0, 3.5);
    const scale = Math.sqrt(R * 9.81);
    for (let i = 0; i < jets; i++) {
      const a = ((i + Math.random() * 0.7) * 6.283) / jets;
      const c = Math.cos(a),
        s = Math.sin(a);
      const fan = 0.21 + Math.random() * 0.89;
      const rise = (1.88 - fan * 0.64) * (0.58 + Math.random() * 0.79);
      for (let j = 0; j < (large ? 6 : 3); j++) {
        const d = 0.24 + j * (large ? 0.15 : 0.34),
          speed = d * scale;
        this.spawn(
          10,
          x + c * R * 0.08,
          0.3 + R * 0.08 * d,
          z + s * R * 0.08,
          c * speed * fan,
          speed * rise,
          s * speed * fan,
          R * (0.15 + 0.092 * Math.random()) * (1.46 - d * 0.83),
          (large ? 1.74 : 0.82) + 0.95 * Math.random(),
          0.88
        );
      }
      for (let j = 0; j < (large ? 5 : 2); j++) {
        const speed = scale * (0.68 + Math.random() * 0.65);
        this.spawn(
          9,
          x + c * R * 0.085,
          0.19,
          z + s * R * 0.085,
          c * speed * fan,
          speed * rise,
          s * speed * fan,
          R * (0.005 + Math.random() * 0.019),
          large ? 3.4 : 1.85,
          0.97
        );
      }
      if (large)
        this.spawn(
          0,
          x + c * R * 0.5,
          0.36,
          z + s * R * 0.5,
          c * scale,
          scale * 0.75,
          s * scale,
          R * 0.36,
          1.85,
          0.78
        );
    }
  }
  splashdown(f, aircraft) {
    this.blast = f.impact;
    this.time = 0;
    this.lastHit = null;
    U.flash.w = 0;
    f.contacts.length = f.detonations.length = 0;
    this.fires.length = 0;
    // Suppress any last muzzle flashes when entering the water cinematic.
    for (const b of this.pool) if (b.kind >= 2 && b.kind <= 6) b.life = 0;
    aircraft.root.visible = false;
    this.radius = 8 + 7 * f.impact.strength;
    this.angle = Math.atan2(-f.forward.x, -f.forward.z) + 0.97;
    this.plume(f.impact.at, this.radius, true);
  }
  waterView() {
    const { at } = this.blast,
      t = this.time,
      R = this.radius;
    const angle = this.angle + t * 0.145;
    const range = R * (2.45 + 0.83 * (1 - Math.exp(-t * 1.36))) * Math.max(1, 0.9 / cam.aspect);
    const focus = at.clone().sub(origin);
    focus.y = R * (0.23 + 0.36 * Math.sin(clamp(t / 3) * Math.PI));
    cam.position
      .set(Math.sin(angle) * range, R * (0.86 + 0.27 * t), Math.cos(angle) * range)
      .add(focus);
    for (let i = 1; i <= 8; i++) {
      const u = i / 8,
        x = mix(at.x, cam.position.x + origin.x, u),
        z = mix(at.z, cam.position.z + origin.z, u);
      cam.position.y += Math.max(0, (earth.height(x, z) + 1.3 - mix(focus.y, cam.position.y, u)) / u);
    }
    cam.up.set(0, 1, 0);
    cam.fov = 60;
    cam.lookAt(focus);
  }
  collapse(lot, at) {
    const R = clamp(Math.sqrt(lot.w * lot.d) * 0.48, 10, 34);
    const velocity = vec(0, 0, 0);
    for (let k = 0; k < 3; k++) {
      const dx = (Math.random() - 0.5) * lot.w * 0.77,
        dz = (Math.random() - 0.5) * lot.d * 0.77;
      const spot = vec(lot.x + dx, lot.y + R * 0.12, lot.z + dz);
      this.explosion(spot, velocity, R * (0.6 + Math.random() * 0.32), true);
      this.fires.push({ spot, R: R * 0.48, life: 4 + Math.random() * 4, wait: 0 });
    }
    if (this.fires.length > 18) this.fires.splice(0, this.fires.length - 18);
    for (let i = 0; i < 23 + quality * 6; i++) {
      const angle = Math.random() * 6.283,
        factor = (0.4 + Math.random()) * R;
      const ax = Math.cos(angle),
        az = Math.sin(angle);
      const dx = ax * lot.w * 0.36,
        dz = az * lot.d * 0.36;
      this.spawn(
        2,
        lot.x + dx,
        lot.y + 1.6,
        lot.z + dz,
        ax * factor,
        3 + Math.random() * 5,
        az * factor,
        R * (0.31 + Math.random() * 0.45),
        1.8 + Math.random() * 2,
        0.83
      );
      const chunk = this.fragments[this.chunkCursor++ % this.fragments.length];
      const v = 18 + Math.random() * 15;
      chunk.p.set(
        lot.x + dx,
        mix(lot.y + 2, Math.max(at.y, lot.y + lot.h * 0.6), Math.random()),
        lot.z + dz
      );
      chunk.v.set(ax * v, 5 + Math.random() * 17, az * v);
      chunk.size.set(
        0.66 + Math.random() * 2.8,
        0.22 + Math.random() * 0.63,
        0.51 + Math.random() * 1.7
      );
      chunk.spin.set(Math.random() * 6 - 3, Math.random() * 8 - 4, Math.random() * 9 - 4.5);
      chunk.life = 3 + Math.random() * 2;
      chunk.floor = lot.y;
    }
  }
  wreckage(dt) {
    for (let i = this.fires.length - 1; i >= 0; i--) {
      const f = this.fires[i],
        { x, y, z } = f.spot;
      f.life -= dt;
      if (f.life <= 0) {
        this.fires.splice(i, 1);
        continue;
      }
      f.wait -= dt;
      if (f.wait > 0) continue;
      f.wait = 0.124 + Math.random() * 0.073;
      const r = f.R * clamp(f.life * 0.67);
      this.spawn(4, x, y + 1, z, 3, 4 + r * 0.43, 0.36, r * 1.27, 3.4, 0.91);
      if (f.life > 2) this.spawn(3, x, y, z, 1, 3 + r * 0.3, 0, r * 0.73, 0.91);
    }
    let n = 0;
    const matrix = this.chunkPose;
    for (const b of this.fragments) {
      if (b.life <= 0) continue;
      b.life -= dt;
      b.v.y -= dt * 15;
      b.p.addScaledVector(b.v, dt);
      b.v.multiplyScalar(Math.exp(-dt * 0.5));
      if (b.p.y < b.floor) {
        b.p.y = b.floor;
        b.v.y *= -0.25;
        b.v.multiplyScalar(0.7);
        b.life = Math.min(0.53, b.life);
      }
      matrix.position.copy(b.p).sub(origin);
      matrix.rotation.set(b.spin.x * b.life, b.spin.y * b.life, b.spin.z * b.life);
      matrix.scale.copy(b.size).multiplyScalar(clamp(3 * b.life));
      matrix.updateMatrix();
      this.chunks.setMatrixAt(n++, matrix.matrix);
    }
    this.chunks.count = n;
    if (n) this.chunks.instanceMatrix.needsUpdate = true;
  }
  contact(e, age) {
    if (e.kind === 'plume') {
      this.plume(e, e.intensity * 5.8);
      return;
    }
    const { x, y, z, vx, vz, intensity: k, kind } = e;
    const water = kind === 'water',
      grass = kind === 'grass';
    if (water) {
      const speed = Math.hypot(vx, vz);
      if (speed > 7) {
        const span = Math.max(0.7, speed * 0.05);
        this.spawn(
          11,
          x - vx * 0.02,
          0.068,
          z - vz * 0.02,
          0,
          0,
          0,
          0.36 + 0.53 * k,
          1.8,
          span,
          Math.atan2(vz, vx),
          age
        );
      } else this.spawn(1, x, 0.047, z, 0, 0, 0, 0.62 + 1.16 * k, 1.82, 0.94, Math.atan2(vz, vx), age);
      U.waves[this.wake++ % U.waves.length].set(x, z, age, k);
    }
    const count = water ? 3 + Math.ceil((quality * 0.61 + 1.1) * k) : 1 + quality * 0.39;
    for (let i = 0; i < count; i++) {
      // Fan spray to both sides with an occasional bright, fast droplet.
      const scale = (Math.random() - 0.5) * (water ? 0.21 : 0.11);
      const bead = water && i === 1;
      const v = (water ? 0.065 : 0.04) * Math.random();
      this.spawn(
        water ? (bead ? 9 : 0) : grass && i === 0 ? 6 : 2,
        x,
        y + 0.069,
        z,
        vx * v + vz * scale,
        (water ? (bead ? 7.2 : 4.4) : 1.3) * (0.65 + Math.random() * 1.77) * k + 0.6,
        vz * v - vx * scale,
        bead ? 0.085 : (water ? 0.25 : 0.19) + k * (0.22 + Math.random() * 0.36),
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
    if (k === 1 || k === 8 || k === 11) return;
    b.p.addScaledVector(b.v, dt);
    b.v.multiplyScalar(
      Math.exp(-dt * (k === 4 ? 0.37 : k === 3 ? 1.5 : k === 9 || k === 10 ? 0.34 : 0.75))
    );
    b.v.y += dt * (k === 4 ? 2.7 : k === 3 ? 4 : k === 2 ? 0.17 : k === 12 ? 0.47 : -9.81);
    if ((k === 0 || k === 9 || k === 10) && b.p.y < 0) b.life = 0;
  }
  burst(f, aircraft) {
    if (this.blast) return;
    if (f.impact.water) {
      this.splashdown(f, aircraft);
      return;
    }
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
      for (const side of [-1, 1]) {
        const muzzle = f.muzzle(side);
        this.spawn(3, muzzle.x, muzzle.y, muzzle.z, f.vel.x, f.vel.y, f.vel.z, 0.57, 0.082);
        muzzle.addScaledVector(f.forward, 0.56);
        this.spawn(3, muzzle.x, muzzle.y, muzzle.z, f.vel.x, f.vel.y, f.vel.z, 0.32, 0.063);
      }
      f.fired = false;
    }
    for (const hit of f.detonations) {
      const { at, velocity } = hit;
      // Keep the shared jet-sized blast legible at typical firing distances.
      const radius = clamp(8.8 + f.pos.distanceTo(at) * 0.008, 8.8, 17);
      if (hit.surface === 'water') {
        // A round detonates in a short flash under a column of spray.
        this.spawn(3, at.x, 0.62, at.z, 0, 5, 0, 3.1, 0.23);
        this.plume(at, 5.4);
      } else {
        this.explosion(
          at,
          velocity.clone().multiplyScalar(0.026),
          hit.building ? radius * 1.8 : radius,
          true
        );
        if (hit.building) this.collapse(hit.building, at);
      }
      if (
        !this.lastHit ||
        !this.lastHit.building ||
        hit.building ||
        this.lastHit.clock + 0.2 < hit.clock
      )
        this.lastHit = hit;
    }
    f.detonations.length = 0;
    if (this.lastHit) {
      const { at, clock } = this.lastHit,
        age = f.clock - clock;
      U.flash.set(
        at.x - origin.x,
        at.y + 4.2,
        at.z - origin.z,
        (this.lastHit.building ? 95 : this.lastHit.surface === 'water' ? 16 : 47) * Math.exp(-age * 5.4)
      );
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
  tyres(f, dt) {
    this.sprayTimer -= dt;
    const contact = f.touchdown > this.landingPulse;
    this.landingPulse = f.touchdown;
    if (!f.ground || f.gear < 0.64 || f.groundSpeed < 14 || f.surface !== 'pavement') return;
    const wet = U.wetGlass * clamp(f.groundSpeed / 52);
    if (!contact && (this.sprayTimer > 0 || wet < 0.12)) return;
    this.sprayTimer = 0.038;
    const axle = [-1.12, 2.31, 0.82][f.id],
      width = [1, 3.61, 1.126][f.id];
    for (let side = -1; side <= 1; side += 2) {
      const x = f.pos.x + side * f.right.x * width - f.forward.x * axle;
      const z = f.pos.z + side * f.right.z * width - f.forward.z * axle;
      for (let i = 0; i < (contact ? 9 : 2); i++) {
        const drift = Math.random() * 2.4,
          speed = f.groundSpeed * (contact ? 0.21 : 0.12) * Math.random();
        this.spawn(
          12,
          x,
          f.pos.y - f.p.gear + 0.21,
          z,
          side * f.right.x * drift + speed * f.forward.x,
          0.43 + Math.random() * 1.62,
          side * f.right.z * drift + speed * f.forward.z,
          0.82 + Math.random() * 0.98,
          contact ? 1.53 : 0.57,
          contact ? 0.67 : 0.41 * wet
        );
      }
    }
  }
  update(f, dt) {
    this.time += dt;
    this.updateScars(f);
    if (this.chunks.count || this.fires.length) this.wreckage(dt);
    for (const b of this.pool) if (b.life > 0) this.move(b, dt);
    this.vapour.update(f, dt, this.time, this.blast);
    if (!this.blast) this.tyres(f, dt);
    for (const wave of U.waves) wave.z += dt;
    if (!this.blast && f.id === 2) this.rounds(f);
    for (const event of f.contacts) this.contact(event, f.clock - event.clock);
    f.contacts.length = 0;
    U.foaming = U.waves.some((w) => w.z < 1.5) ? 1 : 0;
    U.waves.forEach((w, i) => U.waveView[i].set(w.x - origin.x, w.y - origin.z, w.z, w.w));
    if (this.blast?.water) this.waterView();
    else if (this.blast) this.burn(dt);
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
        b.kind === 11
          ? 0.7 + 3.5 * Math.sqrt(t)
          : b.kind === 8
            ? 0.21 + 0.93 * Math.sqrt(t)
            : b.kind === 10
              ? 0.56 + 1.25 * t
              : b.kind === 1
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
      if (b.kind === 5 || b.kind === 9) {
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
