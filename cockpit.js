function stamp(seconds) {
  const s = Math.floor(seconds);
  return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60]
    .map((k) => String(k).padStart(2, '0'))
    .join(':');
}
function cockpit(id) {
  const root = new THREE.Group(),
    m = new Builder(),
    [ctx, tex] = canvasMap(1536, 512);
  tex.colorSpace = THREE.NoColorSpace;
  let fan = null;
  const arms = [];
  const charcoal = colour('212932', 0.16),
    bezel = colour('111518', 0.15),
    rim = colour('4a5159', 0.44),
    hide = colour('68301d', 0.13);
  const panelWidth = id === 0 ? 1.56 : id === 1 ? 1.87 : 1.61;
  const panelZ = id === 1 ? -0.933 : -0.844;
  let top = id === 1 ? -0.213 : -0.205;
  const [staticCtx, art] = canvasMap(1536, 512);
  const g = staticCtx;
  function rect(x, y, w, h, r, col) {
    g.fillStyle = col;
    g.beginPath();
    g.roundRect(x, y, w, h, r);
    g.fill();
  }
  function circle(x, y, r, col) {
    g.fillStyle = col;
    g.beginPath();
    g.arc(x, y, r, 0, 2 * Math.PI);
    g.fill();
  }
  function screw(x, y) {
    circle(x, y, 7, '#06090f');
    circle(x - 1, y - 1, 5, '#7a8080');
    rect(x - 4, y - 2, 7, 2, 0, '#101921');
  }
  function dial(x, y, r) {
    circle(x, y + 4, r + 5, '#090c11');
    circle(x, y, r + 4, '#818789');
    circle(x, y, r, '#111a1e');
    circle(x, y, r * 0.886, '#242d31');
    circle(x, y, r * 0.85, '#0e1419');
    g.save();
    g.translate(x, y);
    for (let i = 0; i < 54; i++) {
      g.save();
      g.rotate((i * Math.PI) / 27);
      let a = i % 3 ? 1.5 : 3;
      rect(-a, -r * 0.8, 2 * a, a * r * 0.052, 0.8, '#c7d3c9');
      g.restore();
    }
    g.restore();
    circle(x, y, 7, '#a4a094');
  }
  function light(x, y, lit) {
    circle(x, y, 12, '#090f13');
    circle(x, y, 7, lit ? '#f88535' : '#29323a');
  }
  const fill = g.createLinearGradient(0, 0, 0, 512);
  fill.addColorStop(0, id === 0 ? '#673d2b' : '#414b55');
  fill.addColorStop(0.25, id === 0 ? '#492818' : '#232c35');
  fill.addColorStop(1, '#0b1119');
  rect(0, 0, 1536, 512, 8, fill);
  for (let i = 0; i < 32000; i++) {
    g.globalAlpha = 0.045;
    rect(
      earth.hash(i, 306) * 1536,
      earth.hash(i, 307) * 512,
      id === 0 ? 12 : 2,
      1,
      0,
      i % 2 ? '#fff' : '#000'
    );
  }
  g.globalAlpha = 1;
  for (let j = 0; j < 2; j++) {
    let x = j ? 1410 : 126;
    for (let y of [46, 105, 366, 425])
      for (let n = 0; n < 4; n++) {
        let X = x - 84 + n * 55;
        rect(X - 22, y - 21, 44, 42, 6, '#080e14');
        rect(X - 19, y - 19, 38, 32, 4, '#394451');
        rect(X - 16, y - 16, 32, 4, 1, '#616f76');
        rect(X - 8, y + 5, 16, 3, 1, n === (j ? 1 : 2) ? '#ed9d40' : '#ffffff60');
      }
    dial(x, 232, 87);
  }
  for (let i = 0; i < 13; i++) {
    let x = 288 + i * 80;
    rect(x - 35, 361, 70, 106, 6, '#0c1118');
    rect(x - 32, 364, 64, 100, 5, '#283039');
    light(x, 384, i === 7 || i === 4);
    rect(x - 10, 408, 20, 35, 5, '#111');
    rect(x - 13, 413 + (i % 4 === 0 ? 11 : 0), 26, 16, 4, '#9da7a6');
  }
  if (id === 2) {
    rect(272, 8, 992, 326, 23, '#10151b');
    rect(281, 16, 974, 310, 16, '#2c3537');
    rect(292, 22, 952, 296, 12, '#061414');
    for (let j = 0; j < 7; j++) rect(296, 50 + j * 39, 944, 1, 0, '#16302c');
    for (let x of [605, 931]) rect(x, 46, 2, 224, 1, '#327263');
    for (let i = 0; i < 20; i++) {
      rect(328 + i * 45, 296, 35, 3, 0, i % 5 === 0 ? '#f9a534' : '#578f7f');
      rect(328 + i * 45, 43, 35, 3, 0, '#578f7f');
    }
    for (let x of [269, 1267]) for (let y of [24, 310]) screw(x, y);
  }
  const xs = [442, 768, 1094];
  const glow = ['#ffdd91', '#a1f1fe', '#79ffd7'][id];
  for (let i = 0; i < 3; i++) {
    let x = xs[i];
    if (id === 0) {
      circle(x, 174, 165, '#201712');
      circle(x, 172, 161, '#9c8662');
      circle(x, 172, 156, '#0a0d10');
      circle(x, 172, 148, '#4e4e44');
      circle(x, 172, 145, '#191c1a');
    } else if (id === 2) {
      for (let sign of [-1, 1]) {
        rect(x + sign * 122, 124, 3, 91, 1, glow);
        rect(x + sign * 112 - 10, 124, 22, 3, 1, glow);
        rect(x + sign * 112 - 10, 212, 22, 3, 1, glow);
      }
    } else {
      rect(x - 154, 14, 308, 313, 16, '#0b1218');
      rect(x - 150, 19, 300, 299, 13, '#465055');
      rect(x - 146, 23, 292, 297, 11, '#171f25');
      rect(x - 131, 52, 262, 235, 9, id === 1 ? '#081825' : '#021e19');
      for (let n = 0; n < 15; n++) rect(x - 112 + n * 16, 264, 9, 6, 1, n < 7 ? '#6dbf97' : '#284943');
      for (let k of [-124, 124]) {
        screw(x + k, 37);
        screw(x + k, 303);
      }
      rect(x - 102, 109, 204, 2, 0, '#ffffff45');
    }
  }
  for (let x of [19, 253, 1283, 1517]) for (let y of [18, 316, 481]) screw(x, y);
  // Textured shadow under the glare shield and a soft instrument-glass sheen.
  const shade = g.createLinearGradient(0, 0, 0, 105);
  shade.addColorStop(0, '#02050aba');
  shade.addColorStop(1, '#03040500');
  rect(0, 0, 1536, 105, 0, shade);
  for (const x of xs) {
    const gloss = g.createLinearGradient(x - 130, 26, x + 104, 254);
    gloss.addColorStop(0, '#d9f2ff26');
    gloss.addColorStop(0.42, '#bedfff04');
    gloss.addColorStop(0.43, '#ffffff0a');
    gloss.addColorStop(0.82, '#f7fbff00');
    if (id === 0) circle(x, 172, 143, gloss);
    else rect(x - 129, 52, 258, 232, 8, gloss);
  }
  const board = placard(root, tex, panelWidth, panelWidth / 3, 0, top - panelWidth / 6, panelZ);
  board.material.depthWrite = true;
  const px = panelWidth / 1536;
  for (const x of xs) {
    const cx = (x - 768) * px,
      cy = top - 171 * px;
    if (id === 0) {
      m.hoop(colour('a18253', 0.65), cx, cy, panelZ + 0.012, 157 * px, 0.007);
      m.hoop(bezel, cx, cy, panelZ + 0.011, 149 * px, 0.004);
    } else if (id === 1) {
      for (const s of [-1, 1]) {
        m.box(bezel, cx + s * 144 * px, cy, panelZ + 0.011, 11 * px, 277 * px, 0.028);
        m.rod(
          rim,
          [cx + s * 139 * px, cy - 135 * px, panelZ + 0.018],
          [cx + s * 139 * px, cy + 135 * px, panelZ + 0.018],
          0.003
        );
        m.box(charcoal, cx, cy + s * 143 * px, panelZ + 0.01, 293 * px, 13 * px, 0.025);
      }
    } else
      for (const s of [-1, 1])
        m.box(bezel, cx, cy + s * 155 * px, panelZ + 0.01, 326 * px, 14 * px, 0.023);
    for (const k of [-1, 1]) {
      const xx = cx + k * 0.078;
      m.rod(steel, [xx, top - 441 * px, panelZ], [xx, top - 425 * px, panelZ + 0.045], 0.008, 0.006);
      m.oval(k === 1 ? bezel : rim, xx, top - 425 * px, panelZ + 0.045, 0.018, 0.011, 0.012, 10);
    }
  }
  for (let j = -11; j <= 11; j++) {
    const x = j * 0.068;
    if (!id)
      m.rod(
        colour('d49c66', 0.14),
        [x - 0.012, top + 0.005, panelZ + 0.032],
        [x + 0.012, top + 0.005, panelZ + 0.032],
        0.0018,
        0.0018,
        4
      );
    else m.box(bezel, x, top + 0.004, panelZ - 0.113, 0.047, 0.014, 0.069);
  }
  // A clear laminated pane picks up light only at grazing view angles.
  const pane = new THREE.Mesh(
    new THREE.PlaneGeometry(id === 0 ? 0.817 : 1.49, id === 0 ? 0.467 : 0.77),
    shader(
      `varying vec2 v;varying vec3 ray;
      void main(){v=uv;vec4 p=modelMatrix*vec4(position,1.);ray=p.xyz-cameraPosition;gl_Position=projectionMatrix*viewMatrix*p;}`,
      `varying vec2 v;varying vec3 ray;uniform vec3 lightDir,skyTop;uniform float daylight;
      void main(){float edge=pow(abs(2.*v.x-1.),4.);
      float streak=1.-smoothstep(.001,.037,abs(v.x-.63*v.y-.34));
      float glint=pow(max(0.,dot(normalize(ray),lightDir)),12.);
      gl_FragColor=vec4(mix(vec3(.64,.79,.87),skyTop,.4),(.015+edge*.052+glint*streak*.076)*(.36+.64*daylight));}`,
      { transparent: true, side: THREE.DoubleSide, depthWrite: false, forceSinglePass: true }
    )
  );
  pane.material.userData.shared = false;
  pane.position.set(0, id === 0 ? 0.035 : 0.165, id === 1 ? -1.152 : -1.089);
  pane.rotation.x = 0.21;
  root.add(pane);
  m.box(charcoal, 0, -0.585, panelZ - 0.121, 3.64, 0.75, 0.23);
  m.box(bezel, 0, top - 0.011, panelZ - 0.083, panelWidth + 0.052, 0.032, 0.215);
  m.rod(
    id === 0 ? hide : rim,
    [-panelWidth / 2, top, panelZ + 0.012],
    [panelWidth / 2, top, panelZ + 0.012],
    0.021
  );
  for (let s of [-1, 1]) {
    m.box(charcoal, s * (panelWidth * 0.5 + 0.28), -0.46, panelZ, 0.52, 0.5, 0.09);
    for (let j = 0; j < 5; j++) {
      let x = s * (panelWidth / 2 + 0.059 + j * 0.081);
      m.rod(steel, [x, -0.316, panelZ + 0.039], [x, -0.316, panelZ + 0.074], 0.026, 0.022, 16);
      m.box(j === 3 ? gold : bezel, x, -0.415, panelZ + 0.057, 0.046, 0.074, 0.02);
    }
    if (id === 0) {
      m.rod(hide, [s * 0.445, -0.218, 0.483], [s * 0.553, -0.207, -0.89], 0.059);
      m.foil(
        enamel,
        [
          [0.38, -0.81, -2.05, 1.716, 0.195],
          [4.61, -0.736, -1.86, 1.56, 0.12],
        ],
        s
      );
      m.foil(
        enamel,
        [
          [0, 0.798, -2.566, 1.431, 0.21],
          [4.89, 0.766, -2.393, 1.359, 0.152],
        ],
        s
      );
      m.rod(navy, [s * 0.64, -0.745, -1.786], [s * 0.952, 0.798, -2.185], 0.033);
      m.rod(navy, [s * 3.42, -0.76, -1.09], [s * 3.61, 0.77, -1.41], 0.039);
      m.rod(chrome, [s * 0.559, -0.451, -1.122], [s * 3.626, 0.769, -1.404], 0.008);
      m.rod(chrome, [s * 0.468, -0.192, -0.96], [s * 0.366, 0.236, -1.115], 0.011);
      m.rod(chrome, [s * 0.366, 0.236, -1.115], [0, 0.309, -1.176], 0.012);
    } else if (id === 1) {
      m.rod(charcoal, [s * 0.814, -0.268, -1.295], [s * 0.704, 0.648, -0.949], 0.054, 0.071);
      m.rod(rim, [s * 0.826, -0.25, -1.322], [s * 0.72, 0.64, -0.982], 0.018);
      m.rod(charcoal, [s * 0.74, 0.595, -0.984], [s * 1.67, 0.572, 0.23], 0.102);
      m.rod(charcoal, [s * 0.761, -0.199, -1.33], [s * 1.43, -0.168, 0.28], 0.079);
      // Pivot at the outside lower edge of each front pane.
      const pivot = group(root, s * 0.687, -0.178, -1.285);
      pivot.rotation.x = 0.338;
      const arm = group(pivot);
      new Builder()
        .rod(bezel, [0, 0, 0], [-s * 0.405, 0.026, 0], 0.009, 0.006)
        .rod(charcoal, [-s * 0.18, 0.009, 0], [-s * 0.585, 0.041, 0], 0.011, 0.009)
        .rod(rim, [0, 0, 0], [0, 0, 0.038], 0.021, 0.016)
        .mesh(arm, GFX.metal);
      arms.push({ arm, s });
      m.rod(steel, [s * 0.706, 0.408, -1.032], [s * 0.688, 0.093, -1.166], 0.016);
      // Windshield seals, side handles and defroster ports.
      m.rod(bezel, [s * 0.772, -0.197, -1.27], [s * 0.668, 0.627, -0.942], 0.014, 0.018);
      for (let j = 0; j < 6; j++) {
        const t = j / 6;
        m.oval(
          rim,
          s * (0.809 - 0.109 * t),
          -0.16 + t * 0.79,
          -1.19 + 0.3 * t,
          0.012,
          0.012,
          0.009,
          10
        );
      }
      m.rod(rim, [s * 0.968, -0.112, -0.96], [s * 0.963, 0.203, -0.873], 0.022);
      m.rod(steel, [s * 0.958, -0.121, -0.962], [s * 1.012, -0.132, -1.016], 0.014);
      m.rod(steel, [s * 0.963, 0.203, -0.873], [s * 1.015, 0.224, -0.896], 0.014);
      m.rod(charcoal, [s * 1.014, -0.189, -1.038], [s * 1.067, 0.541, -0.715], 0.042, 0.039, 12);
      m.box(charcoal, s * 1.29, -0.496, -0.35, 0.557, 0.631, 1.44);
    } else {
      m.rod(colour('20262d', 0.23), [s * 0.422, -0.168, 0.228], [s * 0.57, -0.222, -1.536], 0.068);
      const hoop = new THREE.CatmullRomCurve3([
        new V(s * 0.529, -0.193, -1.14),
        new V(s * 0.523, 0.091, -1.043),
        new V(s * 0.407, 0.347, -0.971),
        new V(s * 0.226, 0.463, -0.924),
        new V(0, 0.508, -0.905),
      ]);
      m.add(new THREE.TubeGeometry(hoop, 25, 0.028, 12, false), charcoal);
      for (let a of [0.19, 0.29, 0.44, 0.57, 0.63, 0.71, 0.83, 0.96]) {
        const v = hoop.getPoint(a);
        m.oval(rim, v.x, v.y, v.z + 0.026, 0.005, 0.005, 0.005, 8);
      }
      m.add(
        new THREE.TubeGeometry(hoop, 28, 0.012, 10, false).translate(-s * 0.019, -0.018, -0.002),
        rim
      );
      m.rod(bezel, [s * 0.423, -0.219, -1.001], [s * 0.31, -0.122, -1.141], 0.027);
      m.box(steel, s * 0.724, -0.415, -0.325, 0.28, 0.34, 1.55);
    }
  }

  if (id === 0) {
    m.oval(enamel, 0, -0.783, -2.137, 0.584, 0.617, 1.02, 40);
    m.hoop(navy, 0, -0.812, -2.738, 0.595, 0.068);
    m.rod(steel, [0, -0.626, -0.48], [0, -0.362, -0.442], 0.028);
    const [brush, disc] = canvasMap(384, 384);
    for (let j = 0; j < 5; j++) {
      brush.fillStyle = 'rgba(34,23,18,.105)';
      brush.beginPath();
      brush.ellipse(192, 192, 18, 188, j * 0.43, 0, Math.PI * 2);
      brush.fill();
    }
    fan = placard(root, disc, 2.56, 2.56, 0, -0.895, -3.918);
  } else if (id === 1) {
    m.box(charcoal, 0, 0.638, -0.455, 3.5, 0.174, 1.66);
    m.box(bezel, 0, 0.528, -0.52, 1.066, 0.091, 0.89);
    for (let i = 0; i < 12; i++)
      m.box(i === 3 ? gold : rim, -0.462 + i * 0.083, 0.477, -0.793, 0.042, 0.029, 0.081);
    m.box(charcoal, 0, -0.511, -0.55, 0.412, 0.124, 0.096);
    m.rod(charcoal, [0, -0.72, -0.71], [0, -0.52, -0.57], 0.064);
  } else {
    m.oval('344354', 0, -0.736, -2.501, 0.727, 0.547, 1.382);
    m.rod(rim, [0, -0.674, -0.483], [0, -0.366, -0.444], 0.031, 0.04);
  }
  // Floor, footwells, coaming and side consoles remain visible when looking down.
  m.box(bezel, 0, -0.951, -0.11, 3.84, 0.091, 2.11);
  m.box(charcoal, 0, -0.777, panelZ - 0.066, 3.6, 0.54, 0.11);
  for (const s of [-1, 1]) {
    const width = id === 1 ? 1.21 : 0.705;
    m.box(id === 0 ? hide : charcoal, s * width, -0.624, -0.141, 0.212, 0.693, 1.97);
    m.box(bezel, s * (width - 0.035), -0.282, -0.228, 0.239, 0.033, 1.53);
    m.box(rim, s * 0.203, -0.826, -0.683, 0.256, 0.042, 0.19, 0.61);
    for (let j = 0; j < 8; j++) {
      const z = -0.739 + j * 0.129;
      m.box(rim, s * width, -0.257, z, 0.18, 0.02, 0.098);
      m.box(j === 2 ? gold : bezel, s * width, -0.237, z, 0.04, 0.038, 0.041);
    }
  }
  // Separate yoke or stick follows the pilot's inputs below the screens.
  const pilot = new Builder();
  if (id === 1) {
    for (const s of [-1, 1]) {
      pilot.rod(charcoal, [0, 0, 0], [s * 0.191, 0.011, 0.026], 0.025, 0.024, 16);
      pilot.rod(bezel, [s * 0.191, 0.011, 0.026], [s * 0.211, 0.092, 0.027], 0.025, 0.024, 16);
      pilot.oval(rim, s * 0.205, 0.092, 0.027, 0.035, 0.024, 0.035, 16);
      pilot.oval(s === 1 ? red : gold, s * 0.19, 0.094, 0.057, 0.009, 0.01, 0.006, 10);
    }
  } else {
    pilot.rod(id ? bezel : hide, [0, 0, 0], [0, 0.105, 0.023], 0.037, 0.029, 16);
    pilot.oval(id ? charcoal : hide, 0, 0.103, 0.024, 0.043, 0.038, 0.038, 16);
    pilot.oval(red, 0.017, 0.122, 0.047, 0.012, 0.009, 0.011, 10);
  }
  const yoke = pilot.mesh(root, GFX.metal, 0, id === 1 ? -0.537 : -0.451, id === 1 ? -0.615 : -0.485);
  m.mesh(root, GFX.metal);
  // Independent flight instruments. Cache the static panel and upload changes at
  // avionics refresh rates instead of rebuilding a large texture on every frame.
  let last = '',
    sampleTime = -1;
  const c = ctx,
    green = '#79ffc2',
    cyan = '#82e6ff',
    cream = '#ffe6a7',
    amber = '#ffb34c';
  function textAt(str, x, y, size, ink = '#f5fbff', width = 260, weight = 640) {
    c.fillStyle = ink;
    c.font = weight + ' ' + size + 'px Inter, sans-serif';
    c.fillText(str, x, y, width);
  }
  function block(x, y, w, h, ink) {
    c.fillStyle = ink;
    c.fillRect(x, y, w, h);
  }
  function line(x, y, u, v, ink, width = 2) {
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(u, v);
    c.lineWidth = width;
    c.strokeStyle = ink;
    c.stroke();
  }
  function face(x, y, r) {
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
  }
  function boxed(txt, x, y, w, h, col, bright) {
    block(x - w / 2, y - h / 2, w, h, '#020b12');
    c.lineWidth = 2;
    c.strokeStyle = col;
    c.strokeRect(x - w / 2, y - h / 2, w, h);
    textAt(txt, x, y + 1, h * 0.68, bright, w - 7);
  }
  function horizon(f, hdg) {
    c.save();
    c.translate(768, 172);
    if (id === 0) face(0, 0, 142);
    else {
      c.beginPath();
      c.roundRect(-132, -124, 264, 248, 7);
    }
    c.clip();
    c.save();
    c.rotate(-f.bank);
    c.translate(0, clamp(f.pitch / rad, -72, 72) * 4.9);
    const sky = c.createLinearGradient(0, -173, 0, 0);
    sky.addColorStop(0, id === 2 ? '#0b383f' : '#0b528c');
    sky.addColorStop(1, id === 2 ? '#206c73' : '#49a6da');
    block(-360, -708, 720, 708, sky);
    block(-360, 0, 720, 708, id === 2 ? '#17352c' : '#784623');
    line(-214, 0, 214, 0, '#edfafa', 3);
    for (let j = -16; j <= 16; j++) {
      if (!j) continue;
      const y = -j * 24.5,
        w = j % 2 ? 17 : 35;
      line(-w, y, w, y, '#fff', j % 2 ? 1.7 : 2.2);
      if (!(j % 2)) for (const s of [-1, 1]) textAt(Math.abs(j) * 5, 52 * s, y, 15, '#fff', 30);
    }
    c.restore();
    // Bank scale and fixed aircraft reference. Pitch marks move with the horizon.
    for (let a of [-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60]) {
      c.save();
      c.rotate(a * rad);
      block(-1.7, -103, 3.4, a % 30 === 0 ? 14 : 7, '#fff');
      c.restore();
    }
    c.save();
    c.rotate(-f.bank);
    c.fillStyle = '#ffcf49';
    c.beginPath();
    c.moveTo(0, -92);
    c.lineTo(-8, -76);
    c.lineTo(8, -76);
    c.fill();
    c.restore();
    for (const s of [-1, 1]) {
      line(s * 91, 0, s * 39, 0, '#201a09', 11);
      line(s * 39, -4, s * 39, 12, '#201a09', 10);
      line(s * 90, 0, s * 39, 0, '#ffce4a', 6);
      line(s * 39, -3, s * 39, 10, '#ffce4a', 5);
    }
    block(-6, -6, 12, 12, '#311910');
    block(-4, -4, 8, 8, '#ffe140');
    boxed(hdg + '°', 0, -100, 94, 33, cyan, '#ffffff');
    block(-134, 77, 268, 70, '#040e18ed');
    textAt(stamp(f.time), 0, 101, 34, id ? cyan : cream, 194);
    if (f.stall && !f.waterTime && f.clearance > 9 && !f.assisting)
      boxed('STALL', 0, 47, 121, 37, '#ff7061', '#ff7563');
    else if (f.assisting || f.skimming)
      boxed(f.skimming ? 'SKIM' : 'LAND', 0, 52, 93, 32, green, green);
    c.restore();
  }
  function instrument(x, speed, f) {
    const value = speed ? f.speed * 3.6 : f.pos.y;
    const accent = id === 1 ? cyan : id === 2 ? green : cream;
    c.save();
    c.translate(x, 172);
    if (!id) {
      face(0, 0, 141);
      c.clip();
      block(-143, -143, 286, 286, '#141a1b');
      const stop = speed ? 320 : 1000;
      for (let j = 0; j < 60; j++) {
        c.save();
        c.rotate(speed ? (j / 60 - 0.5) * 5.25 : (j / 60) * 2 * Math.PI);
        block(-1.4, -135, 2.8, j % 5 ? 7 : 16, cream);
        c.restore();
      }
      const angle = speed ? (clamp(value / stop) - 0.5) * 5.25 : (value / 1000) * Math.PI * 2;
      c.save();
      c.rotate(angle);
      line(0, -87, 0, -132, amber, 6);
      c.restore();
      textAt(speed ? 'AIRSPEED' : 'ALTITUDE', 0, -66, 22, cream);
      boxed(Math.round(value).toLocaleString('en-US'), 0, 2, 213, 73, '#81643d', cream);
      textAt(speed ? 'km/h' : 'metres', 0, 70, 24, cream);
    } else {
      c.beginPath();
      c.roundRect(-131, -124, 262, 248, 6);
      c.clip();
      block(-131, -124, 262, 248, id === 1 ? '#071720' : '#021918');
      const s = speed ? -1 : 1;
      const pitch = speed ? 10 : 20;
      const x = 104 * s;
      block(x - 26, -124, 52, 248, '#243845');
      for (let i = -6; i <= 6; i++) {
        const n = Math.floor(value / pitch) + i,
          y = (value / pitch - n) * 30;
        if (speed && n < 0) continue;
        block(x - s * 20, y, (n % 2 ? 8 : 13) * s, 2, '#cdd8db');
        if (n % 2 === 0) textAt(n * pitch, x + 6 * s, y, 15, '#e9f0ef', 34, 530);
      }
      const a = -24 * s;
      textAt(speed ? 'AIRSPEED' : 'ALTITUDE', a, -89, 21, accent, 170);
      line(a - 73, -66, a + 73, -66, '#314c60');
      c.fillStyle = accent;
      c.beginPath();
      c.moveTo(104 * s, -3);
      c.lineTo(77 * s, -16);
      c.lineTo(77 * s, 10);
      c.fill();
      boxed(Math.round(value).toLocaleString('en-US'), a, -15, 200, 83, accent, '#f6fbff');
      textAt(speed ? 'km/h' : 'm   MSL', a, 49, 22, accent);
      const sub = speed
        ? 'GS   ' + Math.round(f.groundSpeed * 3.6)
        : 'AGL   ' + Math.max(0, Math.round(f.clearance));
      textAt(sub, a, 92, 24, speed ? green : amber, 170);
    }
    c.restore();
  }
  function aux(f, heading) {
    c.save();
    c.translate(126, 232);
    face(0, 0, 81);
    c.fillStyle = '#0b1015';
    c.fill();
    for (let j = 0; j <= 20; j++) {
      c.save();
      c.rotate(-2.27 + (4.54 * j) / 20);
      block(-1.7, -74, 3.4, j % 4 ? 7 : 13, j >= 19 ? amber : '#c3d0d5');
      c.restore();
    }
    textAt(id ? 'N1' : 'RPM', 0, -30, 18, cream);
    const ratio = 0.16 + 0.84 * f.engine;
    c.save();
    c.rotate(-2.27 + 4.54 * ratio);
    line(0, 9, 0, -62, amber, 5);
    c.restore();
    face(0, 0, 7);
    c.fillStyle = '#cbcac7';
    c.fill();
    textAt(id ? Math.round(ratio * 100) + '%' : Math.round(ratio * 2450), 0, 43, 22, green);
    c.restore();
    c.save();
    c.translate(1410, 232);
    face(0, 0, 82);
    c.fillStyle = '#07151b';
    c.fill();
    for (let i = 0; i < 36; i++) {
      c.save();
      c.rotate((i * Math.PI) / 18 - heading);
      block(-1.5, -76, 3, 8, '#b3d0d6');
      if (i % 9 === 0) textAt('NESW'[i / 9], 0, -53, 23, cream);
      c.restore();
    }
    if (f.route) {
      const a = f.route.to;
      const bearing = Math.atan2(a.x - f.pos.x, f.pos.z - a.z) - heading;
      c.save();
      c.rotate(bearing);
      line(0, 57, 0, -60, '#ff77da', 4);
      line(-9, -42, 0, -63, '#ff77da', 5);
      line(9, -42, 0, -63, '#ff77da', 5);
      c.restore();
    }
    line(0, -22, 0, 20, '#fff', 5);
    line(-18, -2, 18, -2, '#fff', 4);
    line(-7, 17, 7, 17, '#fff', 3);
    block(-3, -80, 6, 13, amber);
    c.restore();
  }
  function update(f) {
    const heading = Math.atan2(f.forward.x, -f.forward.z);
    const hdg = String(Math.round(heading / rad + 360) % 360 || 360).padStart(3, '0');
    const name = [
      Math.round(f.speed * 3.6),
      Math.round(f.groundSpeed * 3.6),
      Math.round(f.pos.y),
      Math.floor(f.time),
      hdg,
      Math.round(f.bank * 185),
      Math.round(f.pitch * 230),
      Math.round(f.engine * 100),
      Math.round(f.clearance),
      f.assisting,
      f.stall,
      f.skimming,
      Math.round(f.vertical * 5),
    ].join('/');
    if (
      last === name ||
      (f.clock > sampleTime && f.clock - sampleTime < (quality === 0 ? 0.068 : 0.041))
    )
      return;
    last = name;
    sampleTime = f.clock;
    c.drawImage(art.image, 0, 0);
    c.save();
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    instrument(xs[0], true, f);
    instrument(xs[2], false, f);
    horizon(f, hdg);
    aux(f, heading);
    if (id === 1) {
      // A vertical trend indicator beside the altitude tape.
      const vs = clamp(f.vertical / 24, -1, 1);
      block(1088, 300, 124, 15, '#111e23');
      block(1150, 300, vs * 61, 15, vs < -0.41 ? amber : green);
      block(1149, 300, 2, 15, 'white');
    }
    c.restore();
    tex.needsUpdate = true;
  }
  function animate(dt, f) {
    yoke.rotation.z = -f.input.z * (id === 1 ? 0.38 : 0.47);
    yoke.rotation.x = f.input.x * 0.32;
    const strength =
      cfg.weather === 4
        ? 0
        : earth.smooth(0.05, 0.48, clamp((wet - 0.41) * 2.3) * (1 - earth.smooth(2200, 3180, f.pos.y)));
    for (const { arm, s } of arms)
      arm.rotation.z = -s * (1 - Math.cos(environmentT * 4.4)) * 0.666 * strength;
    const dim = 0.86 + 0.14 * U.daylight;
    board.material.color.setRGB(dim, dim, dim);
    if (fan) {
      fan.rotation.z -= dt * (21 + f.engine * 43);
      fan.material.opacity = 0.39 - 0.28 * f.engine;
    }
  }
  return { root, board, update, animate };
}
