// Aircraft are modelled at full scale, with independent hinges, undercarriages,
// nacelles and propulsors. All meshes are authored here, including the liveries.
const enamel = colour('fb4a13', 0.67),
  red = colour('b52a13', 0.54),
  ivory = colour('fff1ce', 0.54),
  navy = colour('102939', 0.63),
  chrome = colour('c1c9cd', 0.88),
  steel = colour('596374', 0.67),
  tire = colour('16191d', 0.09),
  glass = colour('173348', 0.79),
  white = colour('f1f4f6', 0.54),
  teal = colour('008996', 0.6),
  gold = colour('ffaf30', 0.47);
function aircraft(id) {
  const p = planes[id],
    root = new THREE.Group(),
    b = new Builder(),
    moving = [],
    props = [],
    trucks = [],
    doors = [],
    wheels = [],
    lights = [];
  let disk;
  const flaps = [];
  function hinge(x, y, z, axis, kind, scale, fn) {
    const g = group(root, x, y, z),
      m = new Builder();
    fn(m);
    m.mesh(g, GFX.metal);
    moving.push({ g, axis, kind, scale });
    return g;
  }
  function tireSet(parent, x, y, z, r, num) {
    const w = new Builder();
    for (let i = 0; i < num; i++) {
      let u = (i - (num - 1) * 0.5) * r * 0.77;
      w.hoop(tire, u, 0, 0, r * 0.7, r * 0.3, 0, Math.PI / 2);
      for (const k of [-0.11, 0.11])
        w.hoop(colour('080b0e', 0.08), u + k * r, 0, 0, r * 0.974, r * 0.014, 0, Math.PI / 2);
      w.rod(steel, [u - r * 0.25, 0, 0], [u + r * 0.25, 0, 0], r * 0.51, r * 0.51, 24);
      for (let s of [-1, 1]) {
        w.rod(chrome, [u + s * r * 0.24, 0, 0], [u + s * r * 0.31, 0, 0], r * 0.34, r * 0.34, 20);
        w.rod(navy, [u + s * r * 0.31, 0, 0], [u + s * r * 0.315, 0, 0], r * 0.18, r * 0.18);
        for (let i = 0; i < 7; i++) {
          let a = i * 0.8976;
          w.oval(
            tire,
            u + s * r * 0.316,
            r * 0.255 * Math.cos(a),
            r * 0.255 * Math.sin(a),
            r * 0.016,
            r * 0.046,
            r * 0.046,
            6
          );
        }
      }
    }
    let wheel = w.mesh(parent, GFX.metal, x, y, z);
    wheels.push({ wheel, r, y, spin: 0 });
  }
  function retract(x, z, top, r, dual = false) {
    const a = group(root, x, top, z),
      m = new Builder(),
      len = p.gear + top - r,
      sign = Math.sign(x);
    m.rod(steel, [0, 0, 0], [0, -len * 0.69, 0], r * 0.29, r * 0.24, 14)
      .rod(chrome, [0, -len * 0.64, 0], [0, -len, 0], r * 0.18)
      .rod(white, [0, -len * 0.74, 0], [0, -len * 0.12, r * 1.2], r * 0.11)
      .rod(steel, [0, -len * 0.78, 0], [0, -len, r * 0.39], r * 0.12);
    m.box(white, r * 0.22, -len * 0.35, 0, r * 0.12, len * 0.69, r * 1.3);
    m.rod(tire, [r * 0.14, -len * 0.19, 0], [r * 0.16, -len * 0.88, r * 0.23], r * 0.034, r * 0.046, 7);
    for (const dz of [0.15, 0.59, 0.7])
      m.rod(chrome, [0, -len * dz, 0], [0, -len * (dz + 0.033), 0], 0.32 * r, 0.318 * r, 16);
    if (dual && sign) m.rod(steel, [0, -len, 0], [0, -len, r * 2.19], r * 0.24, r * 0.24, 12);
    m.mesh(a, GFX.metal);
    tireSet(a, 0, -len, 0, r, dual ? 2 : 1);
    if (dual && sign) tireSet(a, 0, -len, r * 2.19, r, 2);
    trucks.push({ g: a, sign, top, len });
    for (let s of [-1, 1]) {
      const h = group(root, x + s * r * 0.87, top, z);
      new Builder()
        .box(white, -s * r * 0.436, 0, 0, r * 0.88, 0.065, r * (dual ? 3.2 : 2))
        .mesh(h, GFX.metal);
      doors.push({ h, s });
    }
    b.box(tire, x, top + 0.03, z, r * 1.72, 0.052, r * (dual ? 3 : 1.96));
  }
  function lamp(x, y, z, col, r = 0.047) {
    b.oval(colour(col, -1), x, y, z, r, r, r, 9);
    lights.push([x, y, z, col]);
  }
  function decal(text, x, y, z, w, h, c = '#fff') {
    let [ctx, map] = canvasMap(512, 128);
    ctx.fillStyle = c;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'italic 900 100px Arial';
    ctx.fillText(text, 256, 68, 488);
    const f = placard(root, map, w, h, x, y, z, 0, (Math.sign(x) * Math.PI) / 2);
    return f;
  }
  function blade(side, x, z, y, span, w, col) {
    hinge(side * x, y, z, 'x', 'z', -0.36 * side, (m) =>
      m.foil(
        col,
        [
          [0, 0, 0, w, 0.069],
          [span, 0, 0.01, w * 0.82, 0.045],
        ],
        side
      )
    );
  }
  if (id === 0) {
    // Streamlined fabric fuselage, fluted cowling and a nine cylinder radial.
    b.add(
      ring([
        [-2.53, 0.63, 0.65, 0],
        [-2.43, 0.63, 0.63],
        [-2.045, 0.672, 0.674],
        [-1.95, 0.706, 0.703],
        [-1.2, 0.65, 0.654],
        [-0.6, 0.616, 0.613],
        [0.35, 0.54, 0.57],
        [1.15, 0.435, 0.473, 0.015],
        [2.2, 0.292, 0.34, 0.09],
        [3.57, 0.124, 0.172, 0.17],
        [3.95, 0.045, 0.075, 0.2],
        [4, 0.004, 0.004, 0.19],
      ]),
      enamel
    );
    b.add(
      ring([
        [-2.76, 0.58, 0.58],
        [-2.72, 0.65, 0.65],
        [-2.58, 0.717, 0.717],
        [-2.25, 0.73, 0.73],
        [-2.03, 0.717, 0.717],
      ]),
      navy
    );
    b.hoop(chrome, 0, 0, -2.719, 0.62, 0.047);
    for (let j = 0; j < 22; j++) {
      const angle = (j * Math.PI) / 11;
      const x = Math.cos(angle),
        y = Math.sin(angle);
      b.oval(chrome, 0.727 * x, 0.727 * y, -2.23, 0.012, 0.012, 0.012, 6);
      if (j % 2 === 0)
        b.rod(steel, [0.694 * x, 0.694 * y, -2.614], [0.718 * x, 0.718 * y, -2.063], 0.007, 0.006, 5);
    }
    b.hoop(ivory, 0, 0, -2.055, 0.718, 0.04);
    b.hoop(navy, 0, 0, -1.87, 0.704, 0.023);
    b.rod(tire, [0, 0, -2.46], [0, 0, -2.67], 0.631, 0.614, 40);
    for (let i = 0; i < 9; i++) {
      const a = (i * 2 * Math.PI) / 9,
        x = Math.cos(a),
        y = Math.sin(a);
      b.rod(steel, [x * 0.21, y * 0.21, -2.72], [x * 0.56, y * 0.56, -2.72], 0.103, 0.134, 12);
      for (let k = 0.32; k < 0.556; k += 0.04)
        b.rod(chrome, [x * k, y * k, -2.72], [x * (k + 0.014), y * (k + 0.014), -2.72], 0.139);
      b.rod(chrome, [x * 0.15, y * 0.15, -2.838], [x * 0.49, y * 0.49, -2.838], 0.018);
    }
    b.rod(chrome, [0, 0, -2.72], [0, 0, -3.05], 0.24, 0.174, 32);
    b.oval(enamel, 0, 0, -3.058, 0.219, 0.219, 0.291);
    lamp(-0.483, -0.408, -2.815, 'fff8ca', 0.066);
    const prop = new Builder();
    for (let s of [-1, 1]) {
      prop.oval('42291e', 0, 0.65 * s, 0, 0.106, 0.64, 0.039, 20, 0, s * 0.46);
      prop.oval(gold, 0, 1.19 * s, 0, 0.06, 0.124, 0.036, 16, 0, s * 0.46);
    }
    props.push(prop.mesh(root, GFX.metal, 0, 0, -3.025));
    const [ctx, map] = canvasMap(512, 512);
    for (let i = 0; i < 950; i++) {
      ctx.strokeStyle = i % 11 === 0 ? '#ffe5a6' : '#282634';
      ctx.globalAlpha = 0.035 + 0.062 * earth.hash(i, 12);
      ctx.lineWidth = 5.9;
      ctx.beginPath();
      let a = earth.hash(61, i) * 6.28;
      ctx.arc(256, 256, 41 + earth.hash(i, 4) * 207, a, a + 1.12);
      ctx.stroke();
    }
    disk = placard(root, map, 2.61, 2.61, 0, 0, -3.053);
    for (let side of [-1, 1]) {
      // Painted taper along both sides and matching streamlined tail.
      const ribbon = [
        [-1.88, 0.697, -0.03],
        [-1.2, 0.652, 0],
        [-0.6, 0.618, 0.023],
        [0.35, 0.545, 0.054],
        [1.15, 0.437, 0.083],
        [2.2, 0.296, 0.135],
        [3.57, 0.13, 0.184],
      ];
      for (let j = 1; j < ribbon.length; j++) {
        let pts = [];
        for (let [idx, k] of [
          [j - 1, 1],
          [j, 1],
          [j, -1],
          [j - 1, -1],
        ]) {
          let [z, x, y] = ribbon[idx];
          pts.push([(x + 0.007) * side, y + k * (0.11 - 0.012 * idx), z]);
        }
        b.poly(pts, ivory);
        b.poly(
          pts.map(([x, y, z], i) => [x + 0.004 * side, y + (i < 2 ? 0.111 : 0.136), z]),
          navy
        );
      }
      for (let layer of [0, 1]) {
        let span = layer ? 4.9 : 4.68,
          y = layer ? 1.16 : -0.37,
          z = layer ? -1.68 : -1.19;
        const wing = (c, a, e, th, t2) =>
          b.foil(
            c,
            [
              [a, y, z + a * 0.029, 1.51, th],
              [e, y, z + e * 0.029, 1.51, t2],
            ],
            side
          );
        wing(enamel, 0, span - 1.29, 0.212, 0.177);
        wing(ivory, span - 1.29, span - 1.16, 0.177, 0.175);
        wing(navy, span - 1.16, span - 0.79, 0.175, 0.171);
        wing(ivory, span - 0.79, span - 0.68, 0.171, 0.166);
        b.foil(
          enamel,
          [
            [span - 0.68, y, z + 0.122, 1.51, 0.166],
            [span - 0.31, y, z + 0.16, 1.46, 0.145],
            [span - 0.09, y, z + 0.292, 1.13, 0.1],
            [span, y, z + 0.49, 0.72, 0.038],
          ],
          side
        );
        for (let x = 0.31; x < span - 0.33; x += 0.255) {
          const marks = [
            [0, 0],
            [0.12, 0.061],
            [0.36, 0.092],
            [0.68, 0.091],
            [1.05, 0.069],
            [1.46, 0.011],
          ];
          for (let j = 1; j < marks.length; j++) {
            const pos = (k) => [
              x * side,
              y + marks[k][1] * (1.04 - 0.043 * x) + 0.009,
              z + x * 0.029 + marks[k][0],
            ];
            b.rod(colour('d1592e', 0.33), pos(j - 1), pos(j), 0.004, 0.004, 4);
          }
        }
        blade(side, 1.73, z + 1.565, y, 2.67, 0.235, enamel);
        b.rod(navy, [side * 1.73, y, z + 1.56], [side * (span - 0.43), y, z + 1.63], 0.011);
        if (layer) lamp(side * span, y, z + 0.93, side < 0 ? 'ff3228' : '4aff9d');
      }
      const post = (a, e, r = 0.038, c = navy) =>
        b.rod(c, [a[0] * side, ...a.slice(1)], [e[0] * side, ...e.slice(1)], r, r * 0.84);
      // Landing-wire terminals, cuffs, exhaust stubs and aileron linkage.
      post([3.321, -0.36, 0.14], [3.352, -0.19, 0.084], 0.054, steel);
      post([3.567, 1.157, -1.315], [3.544, 1.014, -1.276], 0.058, steel);
      post([3.75, -0.36, 0.51], [3.75, 1.16, 0.012], 0.011, chrome);
      post([0.485, -0.48, -2.025], [0.561, -0.525, -1.734], 0.062, steel);
      post([0.561, -0.525, -1.734], [0.563, -0.526, -1.719], 0.049, tire);
      for (let k = 0; k < 6; k++)
        post([0.556, -0.1 - 0.043 * k, -1.747], [0.64, -0.104 - 0.037 * k, -1.72], 0.015, tire);
      post([3.32, -0.36, -0.92], [3.57, 1.16, -1.32]);
      post([3.32, -0.36, 0.14], [3.57, 1.16, -0.31]);
      post([3.32, -0.36, 0.14], [3.57, 1.16, -1.32], 0.025);
      for (let z of [-0.98, 0.045]) {
        post([0.44, 0.34, z], [0.86, 1.16, z - 0.32], 0.036);
        post([0.58, -0.28, z], [3.55, 1.15, z - 0.32], 0.009, chrome);
        post([0.86, 1.16, z - 0.32], [3.31, -0.36, z], 0.009, chrome);
      }
      post([0.38, -0.37, -1.55], [0.86, -1.06, -1.12], 0.063);
      post([0.38, -0.42, 0.26], [0.86, -1.06, -1.12], 0.055);
      post([0, -1.065, -1.12], [0.86, -1.065, -1.12], 0.055, chrome);
      tireSet(root, 0.86 * side, -1.06, -1.12, 0.32, 1);
      b.foil(
        enamel,
        [
          [0, 0.164, 2.45, 1.04, 0.132],
          [1.1, 0.188, 2.72, 0.77, 0.082],
          [1.56, 0.201, 3.03, 0.46, 0.075],
          [1.68, 0.21, 3.25, 0.24, 0.026],
        ],
        side
      );
      hinge(0.1 * side, 0.17, 3.49, 'x', 'x', -0.44, (m) =>
        m.foil(
          ivory,
          [
            [0, 0, 0, 0.383, 0.094],
            [1.16, 0.033, 0, 0.304, 0.055],
            [1.52, 0.04, 0, 0.075, 0.02],
          ],
          side
        )
      );
      post([1.11, 0.2, 3.2], [0.03, 0.988, 3.38], 0.008, steel);
      post([1.11, 0.2, 3.23], [0.04, -0.076, 3.42], 0.012, steel);
    }
    b.foil(
      enamel,
      [
        [0.24, 0, 2.55, 1.14, 0.174],
        [0.66, 0, 2.98, 0.71, 0.142],
        [1.13, 0, 3.32, 0.39, 0.113],
        [1.24, 0, 3.53, 0.18, 0.088],
      ],
      1,
      true
    );
    hinge(0, 0.18, 3.72, 'y', 'y', -0.45, (m) =>
      m.foil(
        navy,
        [
          [-0.12, 0, 0, 0.41, 0.078],
          [0.55, 0, 0, 0.54, 0.112],
          [0.94, 0, 0, 0.35, 0.08],
          [1.06, 0, 0, 0.038, 0.031],
        ],
        1,
        true
      )
    );
    for (let s of [-1, 1])
      b.poly(
        [
          [s * 0.061, 0.52, 3.732],
          [s * 0.061, 0.68, 3.732],
          [s * 0.061, 0.68, 4.259],
          [s * 0.061, 0.52, 4.215],
        ],
        ivory
      );
    b.rod(steel, [0, -0.03, 3.29], [0, -0.3, 3.52], 0.043);
    tireSet(root, 0, -0.414, 3.5, 0.144, 1);
    b.oval('412216', 0, 0.473, 0.75, 0.406, 0.186, 0.67);
    b.oval(tire, 0, 0.538, 0.74, 0.371, 0.149, 0.578);
    b.oval(glass, 0, 0.674, 0.22, 0.329, 0.32, 0.19, 32);
    for (let s of [-1, 1]) {
      b.rod(chrome, [s * 0.331, 0.61, 0.24], [s * 0.213, 0.914, 0.217], 0.014);
      b.rod(chrome, [s * 0.213, 0.914, 0.217], [0, 0.998, 0.22], 0.013);
      for (let i = 0; i < 10; i++)
        b.oval(ivory, s * (0.592 - i * 0.018), 0.235, 0.068 + 0.119 * i, 0.009, 0.009, 0.009, 6);
    }
    b.oval('613723', 0, 0.69, 0.927, 0.268, 0.296, 0.23);
    b.oval('302018', 0, 0.887, 0.838, 0.18, 0.206, 0.177);
    b.oval(glass, 0, 0.912, 0.721, 0.182, 0.082, 0.103);
    b.oval(red, 0, 0.715, 0.896, 0.179, 0.082, 0.18);
    lamp(0, 1.221, 3.609, 'ff3932');
  } else if (id === 1) {
    const stations = [
      [-19.15, 0.02, 0.02, -0.415],
      [-18.96, 0.53, 0.523, -0.418],
      [-18.41, 0.971, 0.873, -0.367],
      [-17.365, 1.41, 1.258, -0.256],
      [-15.61, 1.763, 1.785, -0.048],
      [-13.75, 1.927, 1.97],
      [-11, 1.966, 2.038],
      [9.61, 1.966, 2.038],
      [12, 1.816, 1.858, 0.16],
      [14.2, 1.411, 1.391, 0.53],
      [16.625, 0.788, 0.774, 0.948],
      [18.56, 0.31, 0.326, 1.165],
      [19, 0.17, 0.18, 1.213],
    ];
    const sections = fair(stations, 4);
    b.add(ring(sections, 64, true), white);
    // Use one interpolated hull profile for the paint, glazing and door seals.
    const shellX = (z, h) => {
      const j = sections.findIndex((row) => row[0] >= z);
      const a = sections[j - 1],
        b = sections[j],
        u = (z - a[0]) / (b[0] - a[0]);
      return (
        mix(a[1], b[1], u) *
        Math.sqrt(Math.max(0, 1 - ((h - mix(a[3] || 0, b[3] || 0, u)) / mix(a[2], b[2], u)) ** 2))
      );
    };
    for (let z of [-12, -9, -1.8, 3.5, 8.6, 11.25]) {
      let j = sections.findIndex((row) => row[0] >= z);
      let a = sections[j - 1],
        d = sections[j],
        u = (z - a[0]) / (d[0] - a[0]);
      const r = mix(a[1], d[1], u),
        h = mix(a[2], d[2], u);
      b.add(
        new THREE.TorusGeometry(r + 0.002, 0.008, 5, 54).scale(1, h / r, 1),
        colour('a8bac0', 0.42),
        0,
        mix(a[3] || 0, d[3] || 0, u),
        z
      );
    }
    b.foil(
      white,
      [
        [1.961, 0, -5.6, 0.34, 0.082],
        [2.46, 0, -5.29, 0.12, 0.036],
      ],
      1,
      true
    );
    for (let z of [-7, 4.3]) b.oval(white, 0, 2.032, z, 0.23, 0.123, 0.51, 16);
    lamp(0, 2.116, 0, 'ff4221', 0.088);
    b.rod(steel, [0, 1.21, 18.92], [0, 1.21, 19.16], 0.174);
    for (let s of [-1, 1]) {
      // Cabin band, doors, glazing and a segmented wraparound windscreen.
      for (let i = 16; i < sections.length - 1; i++) {
        const strip = (k, theta) => {
          let [z, w, h, y = 0] = sections[k];
          return [(w + 0.017) * Math.cos(theta) * s, (h + 0.017) * Math.sin(theta) + y, z];
        };
        for (let j = 0; j < 9; j++) {
          const a = -0.1 - j * 0.16;
          b.poly(
            [strip(i, a), strip(i + 1, a), strip(i + 1, a - 0.16), strip(i, a - 0.16)],
            j === 0 ? teal : navy
          );
        }
      }
      for (let i = 0; i < 40; i++) {
        const z = -12.72 + i * 0.603;
        if (Math.abs(z + 2.21) < 0.62 || z > 11.06) continue;
        const x = shellX(z, 0.356);
        b.oval(steel, (x + 0.014) * s, 0.356, z, 0.044, 0.213, 0.161, 12);
        b.oval(glass, (x + 0.038) * s, 0.356, z, 0.042, 0.176, 0.134, 14);
        b.rod(
          colour('94bdcb', 0.77),
          [(x + 0.067) * s, 0.442, z - 0.08],
          [(x + 0.067) * s, 0.442, z + 0.08],
          0.011
        );
      }
      for (let z of [-13.61, -2.21, 11.72]) {
        const point = (dy, dz, r = 0.047) => [(shellX(z + dz, dy) + r) * s, dy, z + dz];
        let path = [];
        for (let [h, k] of [
          [0.982, 0.344],
          [0.982, -0.344],
          [-0.667, -0.344],
          [-0.667, 0.344],
        ]) {
          const a = Math.atan2(Math.sign(h), Math.sign(k));
          for (let i = -2; i <= 2; i++)
            path.push(
              point(h + 0.126 * Math.sin(a + i * 0.3927), k + 0.126 * Math.cos(a + i * 0.3927))
            );
        }
        for (let i = 0; i < path.length; i++) {
          b.rod(steel, path[i], path[(i + 1) % path.length], 0.019, 0.019, 6);
        }
        for (let i = 0; i < 9; i++) {
          const h = -0.79 + 0.21 * i;
          b.poly(
            [
              point(h, -0.448, 0.031),
              point(h, 0.448, 0.031),
              point(h + 0.21, 0.448, 0.031),
              point(h + 0.21, -0.448, 0.031),
            ],
            white
          );
        }
        b.oval(navy, ...point(0.45, 0, 0.079), 0.028, 0.152, 0.12, 14);
        b.rod(red, point(0.065, -0.159, 0.086), point(0.065, 0.159, 0.086), 0.022);
        b.rod(chrome, point(-0.051, -0.28, 0.076), point(-0.051, -0.094, 0.076), 0.028);
      }
      const windowRows = [
        [0.029, -17.81, 0.551, 0.99],
        [0.88, -17.565, 0.518, 1.09],
        [1.352, -16.841, 0.479, 1.14],
        [1.627, -15.835, 0.48, 1.025],
      ];
      for (let i = 1; i < 4; i++) {
        let w = windowRows,
          pts = [];
        for (let [j, k] of [
          [i - 1, 2],
          [i, 2],
          [i, 3],
          [i - 1, 3],
        ]) {
          let [x, z] = w[j];
          pts.push([(x - (k === 3 ? x * 0.109 : 0)) * s, w[j][k], z + (k === 3 ? 0.611 : 0)]);
        }
        b.poly(pts, glass);
        b.rod(white, pts[1], pts[2], 0.045);
        b.rod(navy, pts[0], pts[1], 0.026);
        b.rod(navy, pts[2], pts[3], 0.028);
        if (i === 1) b.rod(white, pts[0], pts[3], 0.04);
      }
      decal('A E R A', 1.871 * s, 0.836, -8.9, 5.58, 0.78, '#103a52');
      b.foil(
        white,
        [
          [0.96, -0.832, -4.723, 9.68, 1.17],
          [4.26, -0.725, -2.687, 7.04, 0.834],
          [10.7, -0.182, 0.66, 5.28, 0.476],
          [17.24, 0.752, 4.27, 1.777, 0.163],
          [17.63, 0.995, 4.614, 1.432, 0.114],
        ],
        s
      );
      b.foil(
        teal,
        [
          [17.626, 0.986, 4.61, 1.442, 0.12],
          [17.88, 1.433, 4.93, 1.17, 0.111],
          [18.14, 2.674, 5.884, 0.49, 0.069],
        ],
        s
      );
      lamp(18.14 * s, 2.67, 6.04, s < 0 ? 'ff2525' : '42ff90', 0.1);
      for (let i = 0; i < 4; i++) {
        let x = 4 + i * 2.51;
        b.oval('bbc5cb', s * x, -1.003 + i * 0.249, 3.323 + i * 0.358, 0.151, 0.199, 1.55, 14, -0.06);
      }
      for (const d of [0, 0.78]) {
        b.rod(
          colour('8195a7', 0.34),
          [s * 4.24, -0.55 + d * 0.12, 2.85 - 5.0 * d],
          [s * 10.7, -0.085 + d * 0.097, 4.85 - 3.8 * d],
          0.019,
          0.012,
          6
        );
        b.rod(
          colour('96abb1', 0.34),
          [s * 10.7, -0.085 + d * 0.097, 4.85 - 3.8 * d],
          [s * 17.24, 0.788 + d * 0.029, 5.705 - 1.226 * d],
          0.014,
          0.007,
          6
        );
      }
      b.oval(white, s * 1.66, -0.911, 0.33, 0.72, 0.776, 5.59, 32);
      b.rod(steel, [4.32 * s, -0.701, 4.3], [10.67 * s, -0.17, 5.9], 0.027);
      // The hinge line follows both sweep and dihedral of the tapered outer panel.
      hinge(10.52 * s, -0.197, 5.831, 'x', 'z', -0.329 * s, (m) =>
        m.foil(
          colour('d4dade', 0.53),
          [
            [0, 0, 0, 0.584, 0.071],
            [3.5, 0.487, 0.043, 0.438, 0.055],
            [6.64, 0.938, 0.11, 0.185, 0.031],
          ],
          s
        )
      );
      moving[moving.length - 1].hingeAxis = vec(6.64, s * 0.938, s * 0.11).normalize();
      const flap = group(root, s * 4.21, -0.732, 4.284);
      new Builder()
        .foil(
          colour('dce1e5', 0.54),
          [
            [0, 0, 0, 1.11, 0.119],
            [3.28, 0.26, 0.776, 0.955, 0.103],
            [6.25, 0.541, 1.518, 0.596, 0.073],
          ],
          s
        )
        .mesh(flap, GFX.metal);
      flaps.push({ flap, axis: vec(6.25, s * 0.541, s * 1.518).normalize(), angle: 0 });
      for (let j = 0; j < 4; j++) {
        const frac = j / 4;
        b.rod(
          steel,
          [s * (4.21 + 6.25 * frac), -0.75 + 0.54 * frac, 4.12 + 1.52 * frac],
          [s * (4.21 + 6.25 * frac), -0.75 + 0.54 * frac, 4.46 + 1.52 * frac],
          0.048
        );
      }
      // High bypass fans, diffuser lips, pylons, spinner and exhaust cones.
      const x = 5.74 * s,
        y = -1.831,
        z = -3.402;

      b.box('a7b0b5', x, -0.943, -2.34, 0.47, 1.232, 3.39, -0.13);
      b.add(
        ring([
          [-1.97, 1.11, 1.11],
          [-1.69, 1.285, 1.278],
          [-0.96, 1.348, 1.33],
          [0.7, 1.29, 1.26],
          [1.465, 1.15, 1.14],
        ]),
        teal,
        x,
        y,
        z
      );
      b.hoop(chrome, x, y, z - 1.846, 1.154, 0.12);
      b.hoop(steel, x, y, z - 1.819, 1.082, 0.044);
      for (let k of [-0.96, 0.7]) b.hoop(navy, x, y, z + k, k < 0 ? 1.338 : 1.283, 0.018);
      b.oval(white, x, -0.917, z + 0.11, 0.367, 0.572, 2.024, 20);
      for (let j = 0; j < 14; j++) {
        const u = (j * Math.PI) / 7;
        b.rod(
          steel,
          [x + Math.sin(u) * 1.013, y + Math.cos(u) * 1.013, z + 1.39],
          [x + Math.sin(u) * 0.758, y + Math.cos(u) * 0.758, z + 2.087],
          0.022
        );
      }
      b.rod(tire, [x, y, z - 1.79], [x, y, z - 1.51], 1.095, 1.08, 40);
      b.rod(steel, [x, y, z + 1.32], [x, y, z + 2.067], 1.01, 0.764, 36);
      b.rod(tire, [x, y, z + 2.064], [x, y, z + 2.125], 0.74, 0.699, 28);
      b.rod(chrome, [x, y, z + 2.13], [x, y, z + 2.66], 0.42, 0.174, 24);
      let fan = new Builder();
      for (let j = 0; j < 22; j++) {
        let a = (j * 2 * Math.PI) / 22;
        fan.box(
          steel,
          0.63 * Math.sin(a),
          0.63 * Math.cos(a),
          0,
          0.125,
          0.834,
          0.084,
          0,
          0.42,
          -a - 0.14
        );
      }
      for (let k = 0; k < 17; k++) {
        const a = k * 0.36,
          r = 0.011 + 0.006 * k;
        fan.rod(
          white,
          [Math.cos(a) * r, Math.sin(a) * r, -0.364 + r * r * 1.86],
          [
            Math.cos(a + 0.36) * (r + 0.006),
            Math.sin(a + 0.36) * (r + 0.006),
            -0.365 + (r + 0.006) ** 2 * 1.86,
          ],
          0.013
        );
      }
      fan.oval(chrome, 0, 0, -0.064, 0.276, 0.276, 0.296);
      props.push(fan.mesh(root, GFX.metal, x, y, z - 1.81));
      retract(s * 3.61, 1.835, -1.111, 0.57, true);
      b.foil(
        white,
        [
          [0, 1.059, 12.64, 4.612, 0.57],
          [6.504, 2.022, 16.385, 1.235, 0.143],
        ],
        s
      );
      hinge(0.42 * s, 1.16, 17.25, 'x', 'x', -0.51, (m) =>
        m.foil(
          teal,
          [
            [0, 0, -0.24, 1.19, 0.21],
            [5.84, 0.87, 0.34, 0.432, 0.13],
          ],
          s
        )
      );
      lamp(s * 2.19, -0.812, -3.61, 'fff0ce', 0.16);
    }
    b.foil(
      navy,
      [
        [0.914, 0, 8.311, 8.71, 0.878],
        [2.872, 0, 11.74, 5.29, 0.746],
        [7.586, 0, 15.142, 2.844, 0.36],
        [7.805, 0, 15.511, 2.546, 0.219],
      ],
      1,
      true
    );
    for (let s of [-1, 1])
      b.poly(
        [
          [0.39 * s, 2.324, 11.058],
          [0.201 * s, 7.62, 15.31],
          [0.138 * s, 7.66, 17.61],
          [0.365 * s, 3.143, 14.026],
        ],
        teal
      );
    hinge(0, 1.6, 17.05, 'y', 'y', -0.53, (m) =>
      m.foil(
        teal,
        [
          [0, 0, 0, 1.583, 0.386],
          [6.19, 0, 0.961, 0.69, 0.189],
        ],
        1,
        true
      )
    );
    retract(0, -13.229, -1.769, 0.384, true);
    lamp(0, 2.07, -0.61, 'ff2222', 0.144);
  } else {
    // A single engine delta-wing sport jet with dorsal spine and low side inlets.
    const pearl = colour('c5d3e3', 0.626),
      carbon = colour('24303e', 0.48);
    b.add(
      ring([
        [-7.8, 0.01, 0.01, -0.151],
        [-7.02, 0.274, 0.239, -0.09],
        [-5.6, 0.48, 0.449],
        [-4.42, 0.601, 0.536],
        [-2.8, 0.736, 0.731],
        [-1.07, 0.797, 0.827],
        [1.26, 0.897, 0.822],
        [4.52, 0.819, 0.769],
        [5.74, 0.684, 0.676],
        [6.46, 0.598, 0.594],
      ]),
      pearl
    );
    b.add(
      ring([
        [-7.878, 0.001, 0.001, -0.152],
        [-7, 0.291, 0.247, -0.09],
        [-6.22, 0.413, 0.37, -0.032],
      ]),
      carbon
    );
    b.oval(carbon, 0, 0.532, -2.72, 0.659, 0.731, 2.276, 32);
    b.oval(glass, 0, 0.722, -2.758, 0.581, 0.694, 1.922, 52);
    for (let z of [-3.92, -1.84]) {
      const f = Math.sqrt(1 - ((z + 2.758) / 1.922) ** 2);
      b.add(new THREE.TorusGeometry(0.587 * f, 0.029, 8, 44).scale(1, 1.19, 1), carbon, 0, 0.722, z);
    }
    for (let [z, r] of [
      [-6.19, 0.423],
      [-2.792, 0.735],
      [1.26, 0.897],
      [4.52, 0.819],
    ]) {
      b.add(
        new THREE.TorusGeometry(r, 0.008, 6, 48).scale(1, z > 0 ? 0.923 : 0.975, 1),
        steel,
        0,
        0,
        z
      );
    }
    b.hoop(steel, 0, 0.73, -3.18, 0.579, 0.035, 0.11);
    b.oval(pearl, 0, 0.723, 1.478, 0.493, 0.356, 4.112);
    for (let s of [-1, 1]) {
      b.foil(
        pearl,
        [
          [0.512, 0.064, -3.654, 8.386, 0.296],
          [1.51, 0.017, -0.977, 5.652, 0.217],
          [4.86, -0.122, 3.473, 1.242, 0.139],
          [5.26, -0.099, 4.036, 0.584, 0.072],
        ],
        s
      );
      b.foil(
        carbon,
        [
          [4.598, -0.104, 3.069, 1.672, 0.153],
          [5.24, -0.091, 4.017, 0.73, 0.098],
        ],
        s
      );
      // Wing-mounted cannon. Its stepped barrel ends exactly at the shared
      // muzzle point used by the shot and flash in both camera views.
      const gx = s * wingGun.x,
        gy = wingGun.y,
        tip = wingGun.z;
      const gunmetal = colour('222a35', 0.82);
      const band = (from, to, r0, r1, finish) =>
        b.rod(finish, [gx, gy, from], [gx, gy, to], r0, r1, 20);
      // Swept mounting shoes, fairing, rear exhaust and the exposed breech.
      b.box(carbon, gx, -0.147, 3.64, 0.47, 0.245, 1.48);
      for (const side of [-1, 1])
        b.box(steel, gx + side * 0.209, -0.17, 3.63, 0.054, 0.27, 1.36, 0, 0, -side * 0.13);
      b.add(
        ring(
          [
            [1.25, 0.16, 0.16],
            [1.68, 0.286, 0.263],
            [2.61, 0.296, 0.29],
            [3.95, 0.288, 0.285],
            [4.62, 0.253, 0.25],
            [5.12, 0.17, 0.17],
            [5.28, 0.118, 0.118],
          ],
          24
        ),
        carbon,
        gx,
        gy,
        0
      );
      b.box(pearl, gx, gy + 0.191, 2.38, 0.33, 0.17, 1.18, -0.02);
      b.box(steel, gx, gy + 0.23, 4.44, 0.29, 0.1, 0.72, 0.045);
      band(1.36, 1.49, 0.224, 0.251, gold);
      band(4.62, 4.76, 0.261, 0.247, gold);
      band(5.19, 5.32, 0.159, 0.143, steel);
      band(5.32, 5.34, 0.113, 0.113, tire);
      for (let i = 0; i < 6; i++) {
        b.box(tire, gx + 0.281 * s, gy, 2.21 + i * 0.19, 0.032, 0.168, 0.095, -0.34);
        b.box(tire, gx, gy + 0.281, 2.02 + i * 0.132, 0.246, 0.017, 0.058);
      }
      band(tip + 0.19, 1.38, 0.094, 0.143, gunmetal);
      band(0.47, 1.37, 0.162, 0.185, steel);
      for (let i = 0; i < 5; i++) band(0.55 + i * 0.155, 0.61 + i * 0.155, 0.18, 0.18, gunmetal);
      band(0.37, 0.48, 0.138, 0.17, gold);
      band(tip, tip + 0.31, 0.161, 0.143, gunmetal);
      band(tip, tip + 0.048, 0.168, 0.168, chrome);
      band(tip - 0.003, tip, 0.12, 0.12, tire);
      for (let i = 0; i < 3; i++)
        b.box(tire, gx, gy + 0.14, tip + 0.093 + i * 0.081, 0.115, 0.026, 0.04);
      b.rod(gold, [s * 1.43, 0.097, -1.051], [s * 4.92, -0.041, 3.574], 0.042);
      b.rod(steel, [s * 1.766, 0.108, 0.49], [s * 4.49, -0.064, 4.584], 0.012);
      b.rod(steel, [s * 1.362, 0.164, 4.131], [s * 4.655, -0.017, 4.13], 0.009);
      blade(s, 1.43, 4.653, 0.002, 3.31, 0.598, carbon);
      b.add(
        ring([
          [-2.346, 0.347, 0.383],
          [-1.13, 0.473, 0.527],
          [2.127, 0.406, 0.457],
          [4.92, 0.084, 0.18],
        ]),
        carbon,
        s * 0.746,
        -0.289,
        0
      );
      b.oval(tire, s * 0.755, -0.294, -2.349, 0.328, 0.367, 0.039, 28);
      b.add(
        new THREE.TorusGeometry(0.342, 0.031, 8, 36).scale(1, 1.118, 1),
        steel,
        s * 0.746,
        -0.292,
        -2.352
      );
      for (let k = -2; k <= 2; k++)
        b.rod(
          carbon,
          [s * 0.49, -0.294 + k * 0.096, -2.38],
          [s * (1.061 - 0.023 * Math.abs(k)), -0.294 + k * 0.096, -2.38],
          0.011
        );
      b.rod(carbon, [s * 0.565, 0.661, -3.46], [s * 0.562, 0.634, -1.896], 0.044);
      for (let k = 0; k < 5; k++)
        b.rod(steel, [s * 1.153, 0.017, 0.43 + k * 0.2], [s * 1.178, 0.013, 0.475 + k * 0.2], 0.026);
      for (let k = 0; k < 4; k++)
        b.rod(
          steel,
          [s * (1.56 + k * 0.75), 0.091 - k * 0.029, -0.66 + 1.041 * k],
          [s * (1.56 + k * 0.75), 0.04 - k * 0.024, 4.49],
          0.008,
          0.007,
          5
        );
      b.rod(gold, [s * 0.59, -0.321, -4.449], [s * 0.729, -0.357, -2.21], 0.027);
      retract(s * 1.126, 0.816, -0.474, 0.36);
      hinge(s * 0.62, 0.048, 5.718, 'x', 'x', -0.49, (m) =>
        m.foil(
          pearl,
          [
            [0, 0, -1.04, 2.252, 0.154],
            [2.43, -0.31, 0.643, 1.112, 0.097],
            [2.68, -0.31, 0.968, 0.761, 0.06],
          ],
          s
        )
      );
      lamp(s * 5.226, -0.055, 4.19, s < 0 ? 'ff2833' : '30ff99', 0.066);
      lamp(s * 0.518, -0.318, -4.455, 'ffefcd', 0.069);
    }
    b.foil(
      carbon,
      [
        [0.594, 0, 1.2, 4.87, 0.366],
        [1.253, 0, 3.05, 2.921, 0.243],
        [3.279, 0, 4.717, 1.59, 0.104],
      ],
      1,
      true
    );
    hinge(0, 0.811, 5.831, 'y', 'y', -0.47, (m) =>
      m.foil(
        pearl,
        [
          [0, 0, 0, 1.101, 0.154],
          [2.461, 0, 0.427, 0.5, 0.094],
        ],
        1,
        true
      )
    );
    for (let s of [-1, 1]) {
      b.poly(
        [
          [0.132 * s, 1.373, 3.092],
          [0.064 * s, 3.24, 4.63],
          [0.063 * s, 3.24, 5.123],
          [0.131 * s, 1.347, 3.65],
        ],
        gold
      );
      decal('09', s * 0.134, 2.25, 5.24, 1, 0.626);
    }
    b.add(
      ring([
        [6, 0.677, 0.674],
        [6.62, 0.665, 0.665],
        [7.08, 0.552, 0.551],
      ]),
      steel
    );
    for (let k = 0; k < 18; k++) {
      let a = (k * Math.PI) / 9;
      const point = (r, z) => [r * Math.cos(a), r * Math.sin(a), z];
      b.rod(chrome, point(0.666, 6.589), point(0.55, 7.079), 0.025);
    }
    b.rod(tire, [0, 0, 7.073], [0, 0, 7.094], 0.526);
    b.hoop('ba5626', 0, 0, 7.101, 0.38, 0.041);
    retract(0, -3.903, -0.516, 0.264);
    lamp(0, 3.27, 6.051, 'ff3321', 0.067);
  }
  const shell = b.mesh(root, GFX.metal);
  const flares = lightDots(root, lights);
  const jetGlow = id === 2 ? turbineGlow(root) : null;
  const bulbs = flares.geometry.attributes.color,
    tint = bulbs.array.slice();
  const parts = { root, shell, moving, props, trucks, doors, wheels, lights: flares };
  parts.animate = function (dt, f, preview = false) {
    for (const { g, axis, kind, scale, hingeAxis } of moving) {
      const angle = scale * (f ? f.input[kind] : 0);
      if (hingeAxis) g.quaternion.setFromAxisAngle(hingeAxis, angle);
      else g.rotation[axis] = angle;
    }
    const engine = f ? f.engine : 0.44,
      gear = f ? f.gear : 1;
    for (const control of flaps) {
      const wanted = f ? f.gear * (f.ground ? 0.193 : 0.394) : 0;
      control.angle = !f || dt === 0 ? wanted : approach(control.angle, wanted, 2.93, dt);
      control.flap.quaternion.setFromAxisAngle(control.axis, control.angle);
    }
    const t = f?.clock || 0;
    if (jetGlow) jetGlow(t, preview ? 0.42 : engine);
    const pulse = cfg.motion && f ? Math.max(0, Math.cos(t * 4.7)) ** 12 : 0.33;
    const strobe = cfg.motion && f ? Math.max(0, Math.cos(t * 4.7 + 2.14)) ** 32 : 0;
    for (let i = 0; i < lights.length; i++) {
      const x = Math.abs(lights[i][0]);
      const power = x < 0.18 ? 0.18 + 3.5 * pulse : x > 4 ? 1.37 : 0.15 + 0.94 * gear;
      const w = x > 4 ? 2.42 * strobe : 0;
      bulbs.setXYZ(
        i,
        tint[3 * i] * power + w,
        tint[3 * i + 1] * power + w,
        tint[3 * i + 2] * power + w
      );
    }
    bulbs.needsUpdate = true;
    for (let m of props)
      m.rotation.z = (m.rotation.z - dt * (id ? 32 + engine * 235 : 53 + engine * 124)) % 6.283185;
    if (disk) {
      disk.material.opacity = 0.39 + 0.51 * engine;
      props[0].visible = engine < 0.19 || preview;
    }
    for (let { g, sign, top, len } of trucks) {
      g.rotation.z = sign ? -sign * (1 - gear) * Math.PI * 0.495 : 0;
      g.rotation.x = sign ? 0 : (1 - gear) * Math.PI * 0.49;
      g.position.y = top + (1 - gear) * (0.68 * len + 0.146) + (f ? f.spring : 0);
      g.scale.y = 0.38 + 0.62 * gear;
      g.visible = gear > 0.12;
    }
    for (let { h, s } of doors) h.rotation.z = s * Math.min(1, gear * 5) * 1.36;
    for (const w of wheels) {
      w.spin = f?.ground ? f.groundSpeed / w.r : w.spin * Math.exp(-dt * 1.29);
      w.wheel.rotation.x = (w.wheel.rotation.x - w.spin * dt) % 6.283185;
      if (!id) w.wheel.position.y = w.y + (f?.spring || 0) * 0.86;
    }
  };
  parts.animate(0, null);
  return parts;
}
