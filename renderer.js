const levels = [
  {
    name: 'Low',
    resolution: 0.71,
    cap: 1120,
    sky: 0.49,
    steps: 9,
    n: 24,
    distance: 29500,
    trees: 430,
    radius: 2400,
    shadows: 0,
    plane: 384,
    water: 0,
    aa: 0,
  },
  {
    name: 'Medium',
    resolution: 0.87,
    cap: 1580,
    sky: 0.6,
    steps: 15,
    n: 32,
    distance: 44000,
    trees: 1100,
    radius: 3400,
    shadows: 1024,
    plane: 768,
    water: 0.32,
    aa: 0,
  },
  {
    name: 'High',
    resolution: 1,
    cap: 2160,
    sky: 0.75,
    steps: 23,
    n: 48,
    distance: 64000,
    trees: 1850,
    radius: 4300,
    shadows: 2048,
    plane: 1024,
    water: 0.43,
    aa: 2,
  },
  {
    name: 'Ultra',
    resolution: 1.25,
    cap: 3240,
    sky: 0.89,
    steps: 34,
    n: 64,
    distance: 94000,
    trees: 3100,
    radius: 5300,
    shadows: 3072,
    plane: 2048,
    water: 0.56,
    aa: 4,
  },
];
let GFX = {},
  gpu,
  streamer;
const vec = (x = 0, y = 0, z = 0) => new V(x, y, z);
const cam = new THREE.PerspectiveCamera(56, 1, 0.05, 96000),
  view = new THREE.PerspectiveCamera();
const worldScene = new THREE.Scene(),
  planeScene = new THREE.Scene(),
  panelScene = new THREE.Scene();
const skyScene = new THREE.Scene(),
  finishScene = new THREE.Scene(),
  screenCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
let uniforms = {},
  U = {},
  origin = vec(),
  level,
  quality,
  frame = 0,
  renderFactor = 1,
  skyRT,
  frameRT,
  brightRT,
  bloomRT,
  scatterPass,
  reflectionRT,
  groundRT,
  buildingRT,
  hullRT,
  clock = 0;
let failedShader = false;
function shader(vertexShader, fragmentShader, options = {}) {
  let mat = new THREE.ShaderMaterial({ uniforms, vertexShader, fragmentShader, ...options });
  mat.userData.shared = true;
  return mat;
}
function target(depth = false) {
  const t = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: depth, stencilBuffer: false });
  if (depth) t.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
  return t;
}
function initGL(canvas) {
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: false,
  });
  if (!gl) throw Error('Enable WebGL 2 and hardware acceleration, then reload.');
  gpu = new THREE.WebGLRenderer({ canvas, context: gl, alpha: false });
  gpu.debug.onShaderError = (gl, pr, vs, fs) => {
    failedShader = true;
    console.error(gl.getShaderInfoLog(vs), gl.getShaderInfoLog(fs), gl.getProgramInfoLog(pr));
  };
  gpu.autoClear = false;
  gpu.info.autoReset = false;
  gpu.outputColorSpace = THREE.LinearSRGBColorSpace;
  const n = new Uint8Array(256 * 256),
    v = new Uint8Array(64 ** 3);
  for (let i = 0; i < v.length; i++) {
    const t = Math.floor(earth.hash(i, 73, 386) * 256);
    if (i < n.length) n[i] = t;
    v[i] = t;
  }
  const grain = new THREE.DataTexture(n, 256, 256, THREE.RedFormat),
    vapor = new THREE.Data3DTexture(v, 64, 64, 64);
  for (let tex of [grain, vapor]) {
    tex.format = THREE.RedFormat;
    tex.wrapS = tex.wrapT = tex.wrapR = THREE.RepeatWrapping;
    tex.magFilter = tex.minFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
  }
  grain.generateMipmaps = true;
  grain.minFilter = THREE.LinearMipmapLinearFilter;
  skyRT = target();
  frameRT = target(true);
  brightRT = target();
  bloomRT = target();
  scatterPass = new THREE.Scene();
  const blur = new THREE.ShaderMaterial({
    vertexShader: quadVert,
    fragmentShader: diffuseLight,
    uniforms: { source: { value: null }, direction: { value: new THREE.Vector2() }, cut: { value: 0 } },
    depthTest: false,
    depthWrite: false,
  });
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), blur);
  screen.frustumCulled = false;
  scatterPass.add(screen);
  groundRT = target(true);
  buildingRT = target(true);
  hullRT = target(true);
  reflectionRT = target(true);
  const params = {
    headlamp: vec(),
    beam: vec(),
    beamPower: 0,
    impactY: 0,
    scarMap: new THREE.DataTexture(
      new Float32Array(256 * 64 * 4),
      256,
      64,
      THREE.RGBAFormat,
      THREE.FloatType
    ),
    scarCount: 0,
    scarTime: 0,
    flash: new THREE.Vector4(0, 0, 0, 0),
    waves: Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, 10, 0)),
    waveView: Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, 10, 0)),
    foaming: 0,
    groveRange: 4000,
    sun: vec(),
    lightDir: vec(),
    lightTint: vec(),
    skyTop: vec(),
    haze: vec(),
    ambient: vec(),
    screenSize: new THREE.Vector2(),
    offset: new THREE.Vector2(),
    cloudOffset: new THREE.Vector2(),
    daylight: 1,
    dusk: 0,
    rain: 0,
    cover: 0.43,
    clockTime: 0,
    farLimit: 48000,
    detail: 0,
    eyeY: 0,
    underCloud: 1,
    grainMap: grain,
    vapor,
    skyMap: skyRT.texture,
    frameMap: frameRT.texture,
    bloomMap: bloomRT.texture,
    viewCentre: new THREE.Vector2(),
    solarSpot: vec(),
    throughGlass: new THREE.Matrix3(),
    windowState: new THREE.Vector4(),
    wetGlass: 0,
    wiper: 0,
    flashSky: 0,
    aircraftType: 0,
    airframeSurface: 0,
    topography: surfaceMap(),
    stripInfo: vec(),
    airSpeed: 0,
    groundDepth: groundRT.depthTexture,
    buildingDepth: buildingRT.depthTexture,
    buildingMatrix: new THREE.Matrix4(),
    buildingPixel: -1,
    hullDepth: hullRT.depthTexture,
    groundMatrix: new THREE.Matrix4(),
    hullMatrix: new THREE.Matrix4(),
    texel: new THREE.Vector2(-1, -1),
    reflectionMap: reflectionRT.texture,
    reflected: new THREE.Matrix4(),
    reflection: 0,
    viewAxes: new THREE.Matrix3(),
    viewScale: new THREE.Vector2(),
    eye: vec(),
    steps: 20,
    fade: 1,
  };
  for (let key in params) {
    const entry = (uniforms[key] = { value: params[key] });
    Object.defineProperty(U, key, { get: () => entry.value, set: (v) => (entry.value = v) });
  }
  U.scarMap.needsUpdate = true;
  GFX.ground = shader(groundVert, groundFrag);
  GFX.city = shader(urbanVert, urbanFrag, {
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  GFX.metal = shader(metalVert, metalFrag, { side: THREE.DoubleSide });
  GFX.tree = shader(treeVert, treeFrag, { side: THREE.DoubleSide });
  GFX.lamps = shader(
    `attribute vec3 color;varying vec3 glow;uniform float daylight,rain,eyeY;
 void main(){vec4 a=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*a;
 float range=length(a.xyz);
 glow=color*exp(-range*(.000124+rain*.00049))*(1.-smoothstep(2500.,5000.,eyeY)*smoothstep(36.,650.,range));
 gl_PointSize=clamp(4.+92./max(1.,-a.z),4.,19.)*(1.25-daylight*.67);}`,
    `varying vec3 glow;uniform float daylight;
 void main(){float r=length(gl_PointCoord-.5);float k=1.-smoothstep(0.,.49,r);
 gl_FragColor=vec4(glow*(1.22-daylight*.46),k*k+step(r,.15)*.52);}`,
    { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexColors: false }
  );
  for (let [scene, frag] of [
    [skyScene, skyFrag],
    [finishScene, finishFrag],
  ]) {
    let q = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      shader(quadVert, frag, { depthWrite: false, depthTest: false })
    );
    q.frustumCulled = false;
    scene.add(q);
  }
  worldScene.background = skyRT.texture;
  streamer = new Streamer();
}
function resize() {
  const w = innerWidth,
    h = innerHeight;
  const scale = Math.min(devicePixelRatio, 1.48) * level.resolution * renderFactor;
  const ratio = Math.min(level.cap / Math.max(w, h), scale);
  const width = Math.max(64, Math.round(w * ratio)),
    height = Math.max(64, Math.round(h * ratio));
  gpu.setSize(width, height, false);
  gpu.domElement.style.cssText = 'width:100%;height:100%';
  U.screenSize.set(width, height);
  frameRT.setSize(width, height);
  for (const rt of [brightRT, bloomRT]) rt.setSize(Math.max(2, width >> 2), Math.max(2, height >> 2));
  skyRT.setSize(Math.ceil(width * level.sky), Math.ceil(height * level.sky));
  reflectionRT.setSize(
    Math.max(4, Math.ceil(width * level.water)),
    Math.max(4, Math.ceil(height * level.water))
  );
  cam.aspect = w / h;
  cam.updateProjectionMatrix();
  frame = 0;
}
function preset(q) {
  quality = q;
  level = levels[q];
  renderFactor = 1;
  U.steps = level.steps;
  U.groveRange = level.radius;
  U.detail = q / 3;
  groundRT.setSize(Math.max(4, level.shadows), Math.max(4, level.shadows));
  const local = [4, 768, 1536, 2048][q];
  buildingRT.setSize(local, local);
  hullRT.setSize(level.plane, level.plane);
  frameRT.dispose();
  frameRT.samples = Math.min(level.aa, gpu.capabilities.maxSamples || 0);
  resize();
}
// A distant storm illuminates the cloud base. The sound arrives later.
function stormAt(t) {
  const cycle = Math.floor(t / 23);
  return (t % 23) - (5 + earth.hash(cycle, 89) * 9);
}
function lighting(hours, weather, time, y, clouds) {
  const a = ((hours - 6) * Math.PI) / 12;
  U.sun.set(-Math.cos(a) * 0.21, Math.sin(a), -0.93 - 0.13 * Math.cos(a)).normalize();
  const alt = U.sun.y,
    light = (U.daylight = earth.smooth(-0.175, 0.245, alt));
  const dusk = (U.dusk = Math.exp(-((alt - 0.049) ** 2) / 0.029) * (0.96 - weather * 0.54));
  U.cover = clouds;
  U.rain = weather;
  const fog = cfg.weather === 4;
  U.wetGlass = fog ? 0 : clamp((weather - 0.41) * 2.3);
  U.flashSky =
    cfg.motion && weather > 0.84 && !fog
      ? Math.exp(-((stormAt(time) / 0.42) ** 2)) * 0.54 * clamp((weather - 0.84) * 9)
      : 0;
  U.clockTime = time;
  U.underCloud = 1 - earth.smooth(2200, 3180, y);
  U.eyeY = y;
  let high = clamp(y / 21600);
  U.skyTop
    .set(0.016, 0.038, 0.097)
    .lerp(vec(0.078, 0.369, 0.676), light)
    .lerp(vec(0.134, 0.183, 0.36), dusk * 0.56)
    .lerp(vec(0.34, 0.41, 0.49).multiplyScalar(0.23 + 0.77 * light), weather * 0.86)
    .multiplyScalar(1 - high * 0.91);
  U.haze
    .set(0.071, 0.115, 0.189)
    .lerp(vec(0.781, 0.866, 0.927), light)
    .lerp(vec(1.01, 0.699, 0.496), dusk * 0.87)
    .lerp(vec(0.616, 0.661, 0.711).multiplyScalar(0.18 + 0.82 * light), weather * 0.87)
    .multiplyScalar(1 - high * 0.47);
  U.lightDir.copy(U.sun).multiplyScalar(alt < -0.096 ? -1 : 1);
  U.lightDir.y = Math.max(0.114, U.lightDir.y);
  U.lightDir.normalize();
  U.lightTint
    .set(0.19, 0.24, 0.38)
    .lerp(vec(1.006, 0.939, 0.813), light)
    .lerp(vec(1.41, 0.741, 0.31), dusk * 0.88)
    .multiplyScalar(
      (1 - weather * 0.68) *
        (0.82 + 0.18 * light) *
        (0.18 + 0.82 * earth.smooth(0, 0.104, Math.abs(alt + 0.096)))
    );
  U.ambient
    .set(0.13, 0.169, 0.245)
    .lerp(vec(0.454, 0.509, 0.599), light)
    .lerp(vec(0.441, 0.395, 0.441), dusk * 0.6);
  U.ambient.multiplyScalar(1 - 0.116 * light - 0.23 * weather);
  U.ambient.addScaledVector(lightScatter, U.flashSky);
  U.lightTint.multiplyScalar(1 - 0.078 * light);
  U.lightTint.x *= 1 + 0.085 * dusk;
  U.lightTint.z *= 1 - 0.09 * dusk;
  U.skyTop.multiplyScalar(1 - 0.14 * light);
  U.farLimit = level.distance * (1 + clamp(y / 10700) * 0.82);
}
const lightScatter = vec(0.51, 0.653, 0.86);
const glassRotation = new Q(),
  glassAxes = new THREE.Matrix4();
const shadowCam = new THREE.OrthographicCamera(),
  depthMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, colorWrite: false });
function projectDepth(scene, t, m, at, r, dist) {
  const c = shadowCam;
  c.left = c.bottom = -r;
  c.right = c.top = r;
  c.near = 1;
  c.far = dist * 2.4;
  c.updateProjectionMatrix();
  c.position.copy(at).addScaledVector(U.lightDir, dist);
  c.lookAt(at);
  c.updateMatrixWorld();
  m.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
  let bg = scene.background;
  scene.background = null;
  scene.overrideMaterial = depthMat;
  gpu.setRenderTarget(t);
  gpu.clear();
  gpu.render(scene, c);
  scene.overrideMaterial = null;
  scene.background = bg;
}
let lastDistrict = vec(1e8),
  lastAngle = vec(1e8),
  localDirty = true;
let lastGround = vec(1e8),
  lastSun = vec(1e8);
const menuShadow = new THREE.Matrix4(),
  inversePose = new THREE.Matrix4();
const mirror = new THREE.PerspectiveCamera(),
  tmpCam = vec(),
  tempUp = vec();
function render(focus, size, inside, model, menu = false, near = 0.028) {
  frame++;
  gpu.info.reset();
  const agl = menu ? 600 : flight?.clearance || 0;
  cam.near = clamp(agl * 0.023, 0.47, 20);
  cam.far = U.farLimit * 1.42;
  cam.updateMatrixWorld();
  cam.updateProjectionMatrix();
  U.eye.copy(cam.position);
  U.viewAxes.setFromMatrix4(cam.matrixWorld);
  let tangent = Math.tan(cam.fov * rad * 0.5);
  U.viewScale.set(cam.aspect * tangent, tangent);
  U.viewCentre.set(
    cam.view?.enabled ? cam.view.offsetX / cam.view.fullWidth : 0,
    cam.view?.enabled ? cam.view.offsetY / cam.view.fullHeight : 0
  );
  U.viewCentre.y *= -1;
  const spot = U.solarSpot.copy(U.sun).multiplyScalar(6000).add(cam.position).project(cam);
  const fadeSun =
    earth.smooth(-0.04, 0.02, U.sun.y) *
    (1 - U.rain) *
    clamp((1 - Math.max(Math.abs(spot.x), Math.abs(spot.y))) * 7);
  spot.set(spot.x * 0.5 + 0.5, spot.y * 0.5 + 0.5, spot.z > 1 ? 0 : fadeSun);
  const f = menu ? null : flight;
  const strip = earth.closest(cam.position.x + origin.x, cam.position.z + origin.z);
  for (const airport of streamer.strips.values()) updateAirfield(airport, cam.position);
  U.stripInfo.set(strip.x - origin.x, strip.z - origin.z, strip.len * 0.5);
  U.windowState.set(
    f ? clamp(f.speed / 160) : 0,
    inside && f ? f.id + 1 : 0,
    f ? Math.sin(f.bank) : 0,
    0
  );
  if (inside && f) {
    glassRotation.copy(f.q).invert().multiply(cam.quaternion);
    U.throughGlass.setFromMatrix4(glassAxes.makeRotationFromQuaternion(glassRotation));
  }
  U.wiper = inside && f?.id === 1 ? earth.smooth(0.05, 0.48, U.wetGlass * U.underCloud) : 0;
  U.aircraftType = selected;
  U.airSpeed = f ? f.speed : 0;
  U.airframeSurface = 0;
  U.offset.set(origin.x % 4194304, origin.z % 4194304);
  U.cloudOffset.set(origin.x % (64 / 0.00039), origin.z % (64 / 0.00039));
  gpu.setRenderTarget(skyRT);
  gpu.clear();
  gpu.render(skyScene, screenCam);
  if (
    level.shadows &&
    (frame === 1 ||
      lastGround.distanceToSquared(focus) > 260 ** 2 ||
      lastSun.distanceToSquared(U.lightDir) > 0.00033)
  ) {
    for (let a of streamer.objs.values()) a.visible = false;
    projectDepth(worldScene, groundRT, U.groundMatrix, focus, 7168, 14500);
    for (let a of streamer.objs.values()) a.visible = true;
    lastGround.copy(focus);
    lastSun.copy(U.lightDir);
  }
  // The wide mountain map has metre-scale texels. Render a second cached
  // map just for nearby buildings, without tree billboards or point lights.
  U.buildingPixel = -1;
  if (level.shadows && !menu && focus.y < 2720 && U.daylight > 0.09) {
    if (
      frame === 1 ||
      localDirty ||
      lastDistrict.distanceToSquared(focus) > 168 ** 2 ||
      lastAngle.distanceToSquared(U.lightDir) > 0.00019
    ) {
      shadowCam.layers.set(6);
      projectDepth(worldScene, buildingRT, U.buildingMatrix, focus, 1312, 3260);
      shadowCam.layers.set(0);
      lastDistrict.copy(focus);
      lastAngle.copy(U.lightDir);
      localDirty = false;
    }
    U.buildingPixel = 1 / buildingRT.width;
  }
  U.texel.set(level.shadows ? 1 / level.shadows : -1, -1);
  if (!inside && model.root.visible) {
    // The menu airframe moves gradually. Reuse its depth for two frames on Low.
    if (!menu || quality !== 0 || frame < 3 || frame % 3 === 0) {
      for (let m of model.root.children) if (m.isPoints || m.material?.transparent) m.visible = false;
      projectDepth(planeScene, hullRT, U.hullMatrix, focus, size * 0.82, size * 2.24);
      for (let m of model.root.children) if (m.isPoints || m.material?.transparent) m.visible = true;
      if (menu && quality === 0) menuShadow.copy(U.hullMatrix).multiply(model.root.matrixWorld);
    } else {
      // Keep the cached projection attached to the moving preview.
      model.root.updateMatrixWorld();
      U.hullMatrix.copy(menuShadow).multiply(inversePose.copy(model.root.matrixWorld).invert());
    }
    U.texel.y = 1 / level.plane;
  }
  U.reflection = 0;
  if (
    level.water > 0 &&
    cam.position.y > 0 &&
    cam.position.y < 8800 &&
    (menu ||
      cam.position.y > 95 ||
      earth.height(cam.position.x + origin.x, cam.position.z + origin.z) < 10)
  ) {
    if (frame % 2 === 1 || quality === 3 || !menu || frame < 3) {
      mirror.copy(cam);
      mirror.position.y *= -1;
      mirror.up.copy(tempUp.set(0, 1, 0).applyQuaternion(cam.quaternion));
      mirror.up.y *= -1;
      tmpCam.set(0, 0, -1).applyQuaternion(cam.quaternion);
      tmpCam.y *= -1;
      mirror.lookAt(tmpCam.add(mirror.position));
      mirror.updateMatrixWorld();
      U.reflected.multiplyMatrices(mirror.projectionMatrix, mirror.matrixWorldInverse);
      U.screenSize.set(reflectionRT.width, reflectionRT.height);
      // A different, valid texture must be bound during the reflection pass.
      U.reflectionMap = skyRT.texture;
      U.reflection = -1;
      gpu.setRenderTarget(reflectionRT);
      gpu.clear();
      for (let a of streamer.objs.values()) a.visible = false;
      gpu.render(worldScene, mirror);
      for (let a of streamer.objs.values()) a.visible = true;
      U.screenSize.set(frameRT.width, frameRT.height);
      U.reflectionMap = reflectionRT.texture;
    }
    U.reflection = 1;
  }
  gpu.setRenderTarget(frameRT);
  gpu.clear();
  gpu.render(worldScene, cam);
  // In a skim, share the sea depth buffer. Submerged wheels and wings must
  // disappear behind the surface, with the spray able to pass in front.
  const waterPass = !menu && !inside && flight?.overWater && flight.pos.y < 36;
  if (waterPass) {
    U.airframeSurface = 1;
    gpu.render(planeScene, cam);
  }
  if (
    !menu &&
    effects &&
    (effects.live.length || effects.debris.length || effects.chunks.count || effects.vapour.active)
  )
    gpu.render(effects.scene, cam);
  view.copy(cam);
  // The apron camera sits farther back. Its larger near distance keeps thin trim distinct.
  view.near = inside ? near : Math.max(0.38, near);
  view.far = 210;
  view.updateProjectionMatrix();
  gpu.clearDepth();
  U.airframeSurface = inside || arrivalScene ? 0 : 1;
  if (!waterPass) gpu.render(inside ? panelScene : planeScene, view);
  if (quality > 0) {
    const shader = scatterPass.children[0].material.uniforms;
    shader.source.value = frameRT.texture;
    shader.direction.value.set(1 / brightRT.width, 0);
    shader.cut.value = 1;
    gpu.setRenderTarget(brightRT);
    gpu.render(scatterPass, screenCam);
    shader.source.value = brightRT.texture;
    shader.direction.value.set(0, 1 / bloomRT.height);
    shader.cut.value = 0;
    gpu.setRenderTarget(bloomRT);
    gpu.render(scatterPass, screenCam);
  }
  gpu.setRenderTarget(null);
  gpu.clear();
  gpu.render(finishScene, screenCam);
  if (failedShader) throw Error('A graphics shader failed. Update the browser or graphics driver.');
}
function makeTile(spec, data) {
  let m;
  if (spec.type === 'town') {
    m = new THREE.Group();
    buildingBatch(m, data.boxes, spec.x, 0, spec.z);
    plantLots(data, spec);
    if (data.trees.length) {
      const g = new THREE.InstancedBufferGeometry(),
        square = new THREE.PlaneGeometry(1, 1);
      g.setIndex(square.index);
      g.attributes.position = square.attributes.position;
      g.attributes.uv = square.attributes.uv;
      g.setAttribute('grove', new THREE.InstancedBufferAttribute(data.trees, 4));
      g.setAttribute('botany', new THREE.InstancedBufferAttribute(data.traits, 4));
      g.instanceCount = data.trees.length / 4;
      const tree = new THREE.Mesh(g, GFX.tree);
      // Close canopies reuse the very same instance attributes. Limit their
      // extra vertex work to the nearest tiles and Medium or better.
      if (quality > 0) {
        const crown = new THREE.InstancedBufferGeometry();
        crown.setIndex([0, 2, 1, 2, 3, 1, 4, 6, 5, 6, 7, 5]);
        crown.setAttribute(
          'position',
          new THREE.Float32BufferAttribute(
            [1, 2].flatMap((z) => [-0.5, 0.5, z, 0.5, 0.5, z, -0.5, -0.5, z, 0.5, -0.5, z]),
            3
          )
        );
        crown.setAttribute(
          'uv',
          new THREE.Float32BufferAttribute(
            [1, 2].flatMap(() => [0, 1, 1, 1, 0, 0, 1, 0]),
            2
          )
        );
        for (const k of ['grove', 'botany']) crown.setAttribute(k, g.attributes[k]);
        crown.instanceCount = g.instanceCount;
        crown.boundingSphere = new THREE.Sphere(vec(512, 895, 512), 1250);
        const canopy = new THREE.Mesh(crown, GFX.tree);
        m.userData.canopy = canopy;
        m.add(canopy);
        canopy.visible = spec.d < 3100;
      }
      m.add(tree);
      g.boundingSphere = new THREE.Sphere(vec(512, 895, 512), 1250);
      tree.frustumCulled = true;
    }
  } else {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(data.normals, 3));
    g.setAttribute('biome', new THREE.BufferAttribute(data.data, 4));
    g.setIndex(new THREE.BufferAttribute(data.indices, 1));
    m = new THREE.Mesh(g, GFX.ground);
  }
  m.position.set(spec.x - origin.x, 0, spec.z - origin.z);
  m.userData.at = [spec.x, spec.z];
  worldScene.add(m);
  return m;
}
// Conform the outer row of a fine tile to the neighbouring coarse edge.
// Cache the original odd vertices so that a later subdivision restores the
// full height, biome blend, occlusion and normals without rebuilding the tile.
function stitchEdges(pool, desired) {
  for (const [key, tile] of pool) {
    const spec = desired.get(key);
    if (!spec) continue;
    const { n, x, z, size } = spec;
    const stride = n + 1;
    const arrays = tile.geometry.attributes;
    const cache = (tile.userData.edges ??= []);
    for (let side = 0; side < 4; side++) {
      const px = x + [0.5, 1.01, 0.5, -0.01][side] * size;
      const pz = z + [-0.01, 0.5, 1.01, 0.5][side] * size;
      let coarse = 1;
      for (let step = 2; step * size <= 32768; step *= 2) {
        const len = size * step;
        if (pool.has([Math.floor(px / len) * len, Math.floor(pz / len) * len, len, n].join('/'))) {
          coarse = step;
          break;
        }
      }
      const before = cache[side];
      if ((before?.factor ?? 1) === coarse) continue;
      const begin = [0, n, n * stride + n, n * stride][side],
        step = [1, stride, -1, -stride][side];
      if (before) {
        for (const [name, idx, old] of before.original) {
          arrays[name].array[idx] = old;
          arrays[name].needsUpdate = true;
        }
        cache[side] = null;
      }
      if (coarse === 1) continue;
      const original = [];
      for (let j = 1; j < n; j++) {
        if (j % coarse === 0) continue;
        const u = j % coarse,
          idx = begin + j * step;
        for (const [name, attr] of Object.entries(arrays)) {
          const data = attr.array,
            m = attr.itemSize;
          for (let k = 0; k < m; k++) {
            if (name === 'position' && k !== 1) continue;
            const loc = idx * m + k;
            original.push([name, loc, data[loc]]);
            data[loc] = mix(data[loc - u * step * m], data[loc + (coarse - u) * step * m], u / coarse);
          }
          attr.needsUpdate = true;
        }
      }
      cache[side] = { factor: coarse, original };
    }
  }
}
class Streamer {
  constructor() {
    this.ruins = null;
    this.ruinCount = 0;
    this.tiles = new Map();
    this.objs = new Map();
    this.strips = new Map();
    this.queue = [];
    this.pending = new Set();
    this.workers = [];
    this.ready = [];
    this.generation = 0;
    this.last = vec(1e9);
    this.desired = new Map();
    const src =
      geography.toString() +
      '\n' +
      buildTile.toString() +
      '\nconst g=geography();onmessage=({data:s})=>{const d=buildTile(g,s);postMessage({s,d},Object.values(d).filter(a=>a.buffer).map(a=>a.buffer))}';
    try {
      const u = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
      for (let i = 0; i < Math.min(3, Math.max(1, (navigator.hardwareConcurrency || 4) - 2)); i++) {
        const w = new Worker(u);
        w.onmessage = ({ data }) => {
          w.busy = false;
          this.pending.delete(data.s.k);
          this.ready.push(data);
          this.feed();
        };
        w.onerror = () => this.fallback();
        this.workers.push(w);
      }
      URL.revokeObjectURL(u);
    } catch {
      this.fallback();
    }
  }
  fallback() {
    for (let w of this.workers) w.terminate();
    this.workers = [];
    this.pending.clear();
    this.last.set(1e9, 0, 0);
  }
  feed() {
    for (let w of this.workers) {
      if (w.busy || !this.queue.length) continue;
      let s = this.queue.shift();
      w.busy = true;
      this.pending.add(s.k);
      w.postMessage(s);
    }
  }
  pump(loading = false) {
    const end = performance.now() + (loading ? 17 : 3);
    do {
      if (!this.workers.length && this.queue.length) {
        let s = this.queue.shift();
        this.ready.push({ s, d: buildTile(earth, s) });
      }
      if (!this.ready.length) break;
      const { s, d } = this.ready.shift();
      if (!this.desired.has(s.k)) continue;
      const pool = s.type === 'town' ? this.objs : this.tiles;
      if (!pool.has(s.k)) {
        pool.set(s.k, makeTile(s, d));
        if (s.type === 'land') this.stitch = true;
      }
    } while (performance.now() < end);
    if (this.retiring?.length) {
      this.retiring = this.retiring.filter(([k, m]) => {
        if (this.desired.has(k)) return false;
        if (this.missing > 0) return true;
        freeTree(m);
        this.tiles.delete(k);
        return false;
      });
    }
    if (this.stitch && !this.missing) {
      this.stitch = false;
      stitchEdges(this.tiles, this.desired);
    }
  }
  get missing() {
    return this.queue.length + this.pending.size + this.ready.length;
  }
  syncRuins(ruins) {
    if (this.ruins === ruins && this.ruinCount === (ruins?.size || 0)) return;
    const refresh = this.ruinCount || ruins?.size;
    this.ruins = ruins;
    this.ruinCount = ruins?.size || 0;
    if (!refresh) return;
    // New worker results pass through buildingBatch too, so a delayed or
    // regenerated tile cannot bring a destroyed building back into the flight.
    for (const pool of [this.strips, this.objs])
      for (const root of pool.values()) rebuildLots(root, ruins);
    frame = 0;
  }
  relocate(x, z) {
    const dx = Math.round(x / 4096) * 4096,
      dz = Math.round(z / 4096) * 4096;
    if (dx === origin.x && dz === origin.z) return;
    origin.set(dx, 0, dz);
    frame = 0;
    for (let pool of [this.tiles, this.strips, this.objs])
      for (let m of pool.values()) {
        const [X, Z] = m.userData.at;
        m.position.x = X - dx;
        m.position.z = Z - dz;
      }
  }
  plan(pos, force = false) {
    if (!force && this.last.distanceToSquared(pos) < 235 ** 2) return;
    this.last.copy(pos);
    const x = pos.x,
      z = pos.z;
    this.relocate(x, z);
    const R = level.distance * (1 + clamp(pos.y / 10700) * 0.82),
      need = new Map();
    const distance = (a, b, s) => Math.hypot(a + s / 2 - x, b + s / 2 - z);
    const divide = (X, Z, s) => {
      let d = distance(X, Z, s);
      if (d > R + s * 0.72) return;
      if (s > 1024 && d < 1.65 * s && pos.y < s * 3.8) {
        let a = s / 2;
        for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) divide(X + a * i, Z + a * j, a);
        return;
      }
      const n = level.n;
      const k = [X, Z, s, n].join('/');
      need.set(k, { x: X, z: Z, n, size: s, k, d, type: 'land' });
    };
    const around = (s, r, fn) => {
      for (let i = Math.floor((x - r) / s); i <= Math.floor((x + r) / s); i++)
        for (let j = Math.floor((z - r) / s); j <= Math.floor((z + r) / s); j++) fn(i, j);
    };
    around(32768, R, (i, j) => divide(i * 32768, j * 32768, 32768));
    around(1024, level.radius + 768, (i, j) => {
      let d = distance(i * 1024, j * 1024, 1024);
      if (d > level.radius + 720 || pos.y > 6200) return;
      const k = 'b' + [i, j, level.trees].join('/');
      need.set(k, {
        x: i * 1024,
        z: j * 1024,
        n: level.trees,
        size: 1024,
        k,
        d: d + 1600,
        type: 'town',
      });
    });
    const aps = new Set();
    around(earth.spacing, 33000, (i, j) => {
      let a = earth.airport(i, j),
        k = i + ',' + j;
      if (
        Math.hypot(a.x - x, a.z - z) >
        (flight?.route?.to.i === i && flight.route.to.j === j ? 24200 : 17000)
      )
        return;
      aps.add(k);
      if (!this.strips.has(k)) {
        const m = airportModel(a);
        m.userData.at = [a.x, a.z];
        m.position.set(a.x - origin.x, a.y, a.z - origin.z);
        worldScene.add(m);
        this.strips.set(k, m);
      }
    });
    this.desired = need;
    this.stitch = true;
    for (const [key, m] of this.objs)
      if (m.userData.canopy)
        m.userData.canopy.visible = (need.get(key)?.d ?? Infinity) < 3250 && pos.y < 2620;
    for (let [k, m] of this.strips)
      if (!aps.has(k)) {
        freeTree(m);
        this.strips.delete(k);
      }
    for (let [k, m] of this.objs)
      if (!need.has(k)) {
        freeTree(m);
        this.objs.delete(k);
      }
    this.retiring = [];
    for (let [k, m] of this.tiles)
      if (!need.has(k)) {
        if (force || this.tiles.size > need.size * 2.1) {
          freeTree(m);
          this.tiles.delete(k);
        } else this.retiring.push([k, m]);
      }
    const readyKeys = new Set(this.ready.map((item) => item.s.k));
    this.queue = Array.from(need.values())
      .filter(
        (s) =>
          !this.tiles.has(s.k) && !this.objs.has(s.k) && !this.pending.has(s.k) && !readyKeys.has(s.k)
      )
      .sort((a, b) => a.d - b.d);
    this.feed();
  }
  async load(pos, progress) {
    this.plan(pos, true);
    let total = Math.max(1, this.missing);
    while (this.missing) {
      this.pump(true);
      progress(1 - this.missing / total);
      await new Promise((r) => setTimeout(r, 10));
    }
    this.pump();
    progress(1);
  }
}
