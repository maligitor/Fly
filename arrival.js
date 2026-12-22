// Everything in the arrival shot is in metres, in the parked Stratus frame.
// The landing physics and the actual position logged on the runway are left alone.
const cabinZ = -13.61,
  sill = 2.86,
  stride = 0.335,
  rise = sill / 16;
const treadX = (n) =>
  n < 4 ? 0.88 + 0.56 * n : 3.12 + stride * (Math.min(20, n) - 4) + 0.59 * Math.max(0, n - 20);
const treadY = (n) => sill - rise * clamp(n - 4, 0, 16);
const litStep = colour('fff4cf', -1),
  crimson = colour('ae112b', 0.15);
function groundService(root, route) {
  const vip = route.tier >= 4;
  const b = new Builder(),
    rubber = '293542',
    rails = 'd2dbe0';
  // Vestibule, rubber seals and a plug door sliding clear of the opening.
  b.box(navy, -0.29, sill + 0.98, 0, 0.1, 2.2, 1.3);
  b.box(steel, -1.21, sill - 0.04, 0, 1.82, 0.08, 1);
  b.box('e5d8bd', -1, sill + 1.96, 0, 1.57, 0.1, 1.08);
  for (const s of [-1, 1]) {
    b.box('c9bca6', -1.13, sill + 0.97, s * 0.514, 1.53, 1.94, 0.06);
    b.box(litStep, -1.61, sill + 0.96, s * 0.477, 0.05, 1.82, 0.018);
    b.box(rubber, -1.93, sill + 0.955, s * 0.51, 0.21, 1.95, 0.058);
    b.box(white, -1.92, sill + 0.96, s * 0.555, 0.23, 1.99, 0.04);
  }
  b.box(rubber, -1.83, sill + 1.94, 0, 0.46, 0.07, 1.05);
  b.box(litStep, -1.88, sill + 1.898, 0, 0.27, 0.022, 0.66);
  const d = new Builder();
  d.box(white, 0, 0, 0, 0.085, 1.917, 0.986);
  d.oval(steel, -0.046, 0.36, 0, 0.018, 0.192, 0.144);
  d.oval(glass, -0.055, 0.36, 0, 0.024, 0.16, 0.118);
  d.box(red, -0.05, 0.094, 0, 0.02, 0.04, 0.24);
  d.box(steel, -0.08, -0.071, 0, 0.068, 0.036, 0.265);
  d.box(teal, -0.046, -0.83, 0, 0.012, 0.09, 0.986);
  const door = d.mesh(root, GFX.metal, -2.07, sill + 0.96, 0);
  // Mobile stairs. The actual mesh and the walk cycle use the same footholds.
  b.box(steel, -2.54, sill - 0.077, 0, 1.505, 0.154, 1.62);
  b.box(white, -2.76, 0.42, 0, 1.83, 0.29, 1.45);
  b.box(navy, -4.46, 0.28, 0, 5.18, 0.18, 1.26);
  for (let n = 4; n < 20; n++) {
    const x = -treadX(n),
      y = treadY(n);
    b.box(rubber, x, y - 0.031, 0, stride + 0.004, 0.06, 1.51);
    b.box('acbcc6', x - stride * 0.45, y - 0.099, 0, 0.034, 0.147, 1.5);
    b.box(gold, x - stride * 0.43, y - 0.001, 0, 0.045, 0.006, 1.48);
    if (vip) {
      b.box(crimson, x, y + 0.005, 0, stride, 0.012, 1.01);
      b.box(crimson, x - stride * 0.5, y - 0.08, 0, 0.016, rise, 1.01);
    }
  }
  for (const s of [-1, 1]) {
    const z = s * 0.785;
    for (const x of [-2.43, -6.24]) {
      b.hoop(tire, x, 0.245, z, 0.169, 0.077);
      b.rod(steel, [x, 0.245, z - 0.069], [x, 0.245, z + 0.069], 0.146, 0.146, 14);
      b.rod(chrome, [x, 0.245, z], [x, 0.245, z + s * 0.09], 0.077);
    }
    b.rod(rails, [-2.27, 0.36, z * 0.8], [-3.05, 2.8, z * 0.8], 0.073);
    b.rod(steel, [-2.27, 0.36, z * 0.8], [-5.38, 1.51, z * 0.8], 0.06);
    b.rod(rails, [-6.4, 0.37, z * 0.8], [-2.96, 2.74, z * 0.8], 0.065);
    b.box(white, -2.6, sill - 0.13, z, 1.26, 0.37, 0.084);
    b.box(teal, -2.6, sill - 0.21, z + s * 0.046, 1.26, 0.091, 0.014);
    for (const [h, w, c] of [
      [0, 0.33, white],
      [-0.092, 0.093, teal],
      [0.124, 0.024, gold],
    ]) {
      b.box(
        c,
        -5.683,
        1.418 + h,
        z,
        5.85,
        w,
        c === white ? 0.085 : 0.094,
        0,
        0,
        Math.atan2(rise, stride)
      );
    }
    for (let n = 4; n <= 20; n += 2) {
      const x = -treadX(n),
        y = treadY(n);
      b.rod(rails, [x, y + 0.016, z], [x, y + 0.962, z], 0.021);
      b.box(litStep, x, y + 0.038, z + s * 0.05, 0.084, 0.034, 0.022);
    }
    b.rod(steel, [-2.05, sill, z], [-2.05, sill + 0.965, z], 0.027);
    for (const h of [0.44, 0.965]) {
      const c = h > 0.5 ? navy : chrome;
      b.rod(c, [-2.05, sill + h, z], [-3.12, sill + h, z], 0.026);
      b.rod(c, [-3.12, sill + h, z], [-8.48, h, z], 0.028);
      b.oval(c, -8.48, h, z, 0.035, 0.035, 0.035, 8);
    }
    b.box(gold, s * 0.134, 0.005, 7.35, 0.077, 0.01, 19.4);
    b.box(enamel, -0.012, 0.074, s * 0.55, 0.8, 0.15, 0.16);
    // A roped carpet greets diplomatic and state delegations.
    if (vip) {
      b.box(gold, -24.36, 0.012, s * 0.968, 32, 0.014, 0.044);
      for (let i = 0; i < 6; i++) {
        let x = -9.1 - i * 2.55;
        b.rod(gold, [x, 0, s * 1.18], [x, 0.063, s * 1.18], 0.15, 0.085);
        b.rod(gold, [x, 0.052, s * 1.18], [x, 0.805, s * 1.18], 0.024);
        b.oval(gold, x, 0.803, s * 1.18, 0.062, 0.062, 0.062, 12);
        if (i < 5)
          for (let j = 0; j < 10; j++) {
            const knot = (k) => [x - k * 0.255, 0.72 - 0.2 * Math.sin((k * Math.PI) / 10), s * 1.18];
            b.rod(crimson, knot(j), knot(j + 1), 0.026);
          }
      }
    }
  }
  if (vip) b.box(crimson, -24.36, 0, 0, 32, 0.017, 2.05);
  for (const [x, z] of [
    [-2.64, -1.63],
    [-7.18, -1.59],
    [-7.18, 1.69],
    [-1.15, -3.79],
    [-9, 6],
    [-17, 8.23],
  ]) {
    b.box(rubber, x, 0.022, z, 0.345, 0.044, 0.345);
    b.rod(enamel, [x, 0.042, z], [x, 0.504, z], 0.129, 0.028);
    b.rod(white, [x, 0.231, z], [x, 0.318, z], 0.09, 0.071);
  }
  // A double-legged airport sign gives the destination a presence on the apron.
  const stand = group(root, -4.43, 0, -1.41);
  stand.rotation.y = Math.PI + 0.63;
  const sign = new Builder();
  for (const x of [-0.76, 0.76]) {
    sign.rod(steel, [x, 0.05, 0], [x, 0.94, 0], 0.041);
    sign.box(rubber, x, 0.042, 0, 0.19, 0.084, 0.56);
  }
  sign.box(navy, 0, 0.93, 0, 2.28, 0.748, 0.135);
  sign.box(gold, 0, 0.579, 0, 2.26, 0.045, 0.148);
  sign.mesh(stand, GFX.metal);
  const [ctx, map] = canvasMap(768, 224);
  ctx.fillStyle = '#102537';
  ctx.fillRect(0, 0, 768, 224);
  ctx.fillStyle = '#ffc359';
  ctx.font = 'bold 39px Inter, sans-serif';
  ctx.fillText('A E R A    /    A R R I V A L S', 44, 69);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 88px Inter, sans-serif';
  ctx.fillText(route.name, 39, 172, 685);
  placard(stand, map, 2.24, 0.66, 0, 0.951, 0.092);
  b.mesh(root, GFX.metal);
  return door;
}

// Articulated passengers with a common skeleton. Clothes, accessories and the
// lead traveller are chosen from the manifest that was accepted at departure.
class Traveller {
  constructor(parent, i, route) {
    const crew = i < 0,
      id = crew ? 8 : i,
      lead = i === 0,
      kind = route.kind;
    const pick = (list) => list[(id + route.number) % list.length];
    const formal = !crew && route.tier >= 4,
      royal = formal && (kind === 'king' || kind === 'queen'),
      crowned = royal && lead,
      guard = royal && !lead,
      kit = !crew && kind === 'team',
      band = !crew && kind === 'band',
      star = !crew && kind === 'film',
      shades = !crew && !guard && ((formal && !lead) || star || band || i === 2),
      jacket = crew
        ? 'cced3c'
        : guard
          ? 'ad1c31'
          : crowned
            ? '293652'
            : formal
              ? lead
                ? { envoy: '553664', premier: '1c4855', president: '202e50' }[kind]
                : '182433'
              : kit
                ? { 'Basketball team': '1768b2', 'Football team': '108369', 'Track team': 'b43333' }[
                    route.party
                  ] || '1768b2'
                : star
                  ? pick(['741647', '1e2233', 'd9b55c', '1f8884', 'edebd9'])
                  : band
                    ? pick(['342337', '3e3f50', '151a27'])
                    : pick(['d2482c', '1d737c', '657398', 'e59028', '4878be', '4a3e68', 'b64762']),
      pants = crew
        ? '23384a'
        : formal || star
          ? '1c2534'
          : kit
            ? '153668'
            : pick(['263348', '5e7186', 'ac8a65', '243f5c']),
      skin = pick(['ae6846', 'f1bd92', '713e2a', 'd99268', 'f1c398', '955234', 'be805c']),
      hair = crew
        ? '4c2a26'
        : lead && formal
          ? '95847e'
          : pick(['221a1e', '552a1c', '362a28', '321d19', '372524', 'ce9956']),
      longHair = crowned ? kind === 'queen' : !guard && !crew && (!lead || !formal) && id % 3 === 1;
    this.id = id;
    this.vip = formal;
    this.wave = crew || lead;
    this.crew = crew;
    const root = (this.root = group(parent));
    const scale = (this.scale = crowned ? 0.96 : kit ? 1.045 : 0.958 + ((id * 7) % 5) * 0.017);
    root.scale.setScalar(scale);
    root.rotation.y = -Math.PI / 2;
    const body = (this.body = group(root)),
      head = (this.head = group(body, 0, 0.627, 0.017));
    const b = new Builder(),
      h = new Builder();
    // Tailored jacket, collar, shoulder seam and neck.
    b.oval(pants, 0, -0.009, 0, 0.159, 0.091, 0.102, 12);
    b.add(
      ring(
        [
          [-0.045, 0, 0],
          [-0.04, 0.204, 0.154],
          [0.01, 0.204, 0.155],
          [0.13, 0.177, 0.126],
          [0.39, 0.206, 0.14],
          [0.482, 0.219, 0.122],
          [0.538, 0.136, 0.083],
          [0.54, 0, 0],
        ],
        16,
        true
      ),
      jacket,
      0,
      0,
      0,
      -Math.PI / 2
    );
    b.rod(skin, [0, 0.5, 0], [0, 0.629, 0], 0.069, 0.061);
    b.rod(white, [0, 0.504, 0], [0, 0.544, 0], 0.098, 0.082);
    if (formal || star) {
      b.poly(
        [
          [-0.112, 0.516, 0.122],
          [0.112, 0.516, 0.122],
          [0, 0.275, 0.175],
        ],
        white
      );
      const tie = guard || crowned ? gold : lead ? 'da2543' : '4a73ae';
      b.poly(
        [
          [0, 0.525, 0.137],
          [-0.031, 0.403, 0.166],
          [0, 0.284, 0.179],
          [0.031, 0.403, 0.166],
        ],
        tie
      );
      for (const s of [-1, 1])
        b.poly(
          [
            [s * 0.092, 0.522, 0.127],
            [s * 0.147, 0.43, 0.149],
            [0, 0.24, 0.16],
          ],
          '3e4b62'
        );
      for (const y of [0.19, 0.114, 0.041]) b.oval(gold, 0, y, 0.14, 0.011, 0.011, 0.007, 6);
      b.box(gold, -0.123, 0.422, 0.133, 0.056, 0.024, 0.012);
      if (lead && kind === 'president') {
        // A fictional ceremonial sash with gold piping and a rosette.
        b.box(gold, 0.001, 0.269, 0.172, 0.084, 0.557, 0.01, 0, 0, 0.573);
        b.box('3d77bd', 0.001, 0.269, 0.181, 0.061, 0.55, 0.009, 0, 0, 0.573);
        b.oval(gold, -0.101, 0.422, 0.193, 0.045, 0.045, 0.012, 14);
        b.oval('872246', -0.101, 0.422, 0.206, 0.028, 0.028, 0.008, 14);
      }
      if (guard || crowned) {
        b.oval(gold, 0, 0.106, 0, 0.199, 0.046, 0.153, 16);
        for (const s of [-1, 1]) b.oval(gold, s * 0.199, 0.512, 0.009, 0.085, 0.029, 0.113, 10);
        if (crowned) {
          b.add(
            ring(
              [
                [-0.556, 0.265, 0.072, 0],
                [0.448, 0.212, 0.039, 0],
                [0.521, 0.144, 0.013, 0],
              ],
              12
            ),
            crimson,
            0,
            0,
            -0.172,
            -Math.PI / 2
          );
          b.oval(ivory, 0, 0.52, -0.063, 0.258, 0.068, 0.113, 14);
          b.oval(gold, 0, 0.477, 0.157, 0.042, 0.052, 0.018, 10);
        }
      }
    } else if (crew || kit) {
      for (const s of [-1, 1]) {
        b.box(white, s * 0.117, 0.324, 0, 0.036, 0.347, 0.239);
      }
      b.oval(crew ? white : gold, 0, 0.14, 0, 0.194, 0.035, 0.145, 14);
      b.box(navy, 0.081, 0.368, 0.129, 0.087, 0.051, 0.015);
      b.box(white, 0.081, 0.368, 0.139, 0.061, 0.018, 0.008);
    } else {
      const pack = band ? '1f1b22' : pick(['124550', '552935', '3b4359']);
      b.oval(pack, 0, 0.26, -0.165, 0.18, 0.268, 0.112, 12);
      b.box(pack, 0, 0.24, -0.242, 0.244, 0.24, 0.104);
      for (const s of [-1, 1])
        b.rod(pack, [s * 0.143, 0.48, -0.13], [s * 0.139, 0.454, 0.109], 0.026).rod(
          pack,
          [s * 0.139, 0.454, 0.109],
          [s * 0.134, 0.147, 0.089],
          0.023
        );
      b.rod('e2d9c8', [0, 0.104, 0.129], [0, 0.472, 0.141], 0.006);
      if (band) {
        b.oval(tire, 0, 0.11, -0.308, 0.211, 0.241, 0.066, 12);
        b.oval(tire, -0.057, 0.341, -0.308, 0.152, 0.168, 0.068, 12);
        b.box(tire, -0.125, 0.51, -0.308, 0.116, 0.604, 0.102, 0, 0, 0.24);
        b.box(gold, -0.172, 0.72, -0.311, 0.13, 0.027, 0.109, 0, 0, 0.24);
      }
    }
    // Profile, hair, ears and accessories.
    h.oval(skin, 0, 0.062, 0.003, 0.117, 0.153, 0.126, 16);
    h.oval(skin, 0, 0.012, 0.049, 0.093, 0.098, 0.09, 12);
    h.oval(skin, 0, 0.028, 0.135, 0.019, 0.03, 0.017, 8);
    h.oval(hair, 0, 0.145, -0.018, 0.128, 0.099, 0.135, 14);
    h.oval(hair, 0, 0.078, -0.068, 0.126, 0.119, 0.085, 14);
    if (longHair) h.oval(hair, 0, -0.013, -0.102, 0.143, 0.217, 0.082, 14);
    h.oval(hair, 0.039, 0.144, 0.078, 0.081, 0.041, 0.06, 10, 0, 0, -0.23);
    for (const s of [-1, 1]) {
      h.oval(skin, 0.112 * s, 0.036, 0, 0.021, 0.036, 0.021, 8);
      h.oval('261b1c', s * 0.047, 0.066, 0.122, 0.009, 0.012, 0.009, 8);
      h.oval(hair, s * 0.046, 0.093, 0.118, 0.026, 0.006, 0.008, 8);
      if (shades) {
        h.oval(glass, s * 0.052, 0.066, 0.125, 0.052, 0.036, 0.018, 10);
        h.rod(tire, [s * 0.096, 0.074, 0.126], [s * 0.121, 0.068, -0.005], 0.007);
      }
      if (band || crew) h.oval(tire, s * 0.128, 0.046, 0, 0.037, 0.078, 0.067, 12);
    }
    h.rod('873c32', [-0.026, -0.013, 0.134], [0.026, -0.013, 0.134], 0.005);
    if (shades) h.box(tire, 0, 0.072, 0.144, 0.033, 0.011, 0.01);
    if (crew || kit || guard) {
      const cap = kit ? jacket : navy;
      h.rod(cap, [0, 0.155, 0], [0, 0.239, -0.02], 0.14, 0.101);
      h.oval(cap, 0, 0.158, 0.103, 0.123, 0.016, 0.135, 12);
      h.rod(gold, [0, 0.177, 0], [0, 0.188, 0], 0.14, 0.137);
    }
    if (crowned) {
      h.rod(gold, [0, 0.153, 0], [0, 0.217, 0], 0.146, 0.16, 16);
      for (let k = 0; k < 8; k++) {
        const x = 0.137 * Math.sin(k * 0.7854),
          z = 0.137 * Math.cos(k * 0.7854);
        h.rod(gold, [x, 0.209, z], [1.21 * x, 0.322, 1.21 * z], 0.055, 0.006, 6);
        h.oval(gold, x * 1.21, 0.319, z * 1.21, 0.016, 0.016, 0.016, 8);
        h.oval(crimson, 1.14 * x, 0.185, 1.14 * z, 0.019, 0.023, 0.019, 8);
      }
    }
    b.mesh(body, GFX.metal);
    h.mesh(head, GFX.metal);
    this.limbs = [];
    for (const s of [-1, 1]) {
      const upper = group(body, s * 0.215, 0.442, 0),
        wrist = group(upper, 0, -0.301, 0);
      const u = new Builder(),
        l = new Builder();
      u.oval(jacket, 0, 0, 0, 0.078, 0.075, 0.098, 10);
      u.rod(jacket, [0, 0, 0], [0, -0.302, 0], 0.087, 0.063);
      u.rod(kit ? white : guard ? gold : jacket, [0, -0.122, 0], [0, -0.146, 0], 0.081, 0.08);
      l.oval(jacket, 0, 0, 0, 0.064, 0.069, 0.066, 10);
      l.rod(crew ? navy : jacket, [0, 0, 0], [0, -0.266, 0], 0.064, 0.046);
      l.rod(formal ? white : skin, [0, -0.265, 0], [0, -0.297, 0], 0.046, 0.038);
      l.oval(guard ? ivory : skin, 0, -0.343, 0.009, 0.041, 0.081, 0.055, 10);
      if (!crew && s === 1 && ((kind === 'travel' && i % 2 === 0) || (formal && !lead && !guard))) {
        const bag = kind === 'travel' ? '974633' : '493128';
        for (const a of [-1, 1]) l.rod(bag, [0, -0.43, 0.11 * a], [0, -0.35, 0], 0.014);
        l.box(bag, 0, -0.564, 0, 0.152, 0.279, 0.391);
        l.box(gold, 0.079, -0.511, 0, 0.009, 0.034, 0.054);
      }
      u.mesh(upper, GFX.metal);
      l.mesh(wrist, GFX.metal);
      const thigh = group(root, 0.091 * s, 0, 0),
        knee = group(thigh, 0, -0.445, 0),
        shoe = group(knee, 0, -0.445, 0);
      new Builder().rod(pants, [0, -0.008, 0], [0, -0.446, 0], 0.091, 0.074).mesh(thigh, GFX.metal);
      new Builder()
        .oval(pants, 0, 0, 0, 0.075, 0.075, 0.078, 10)
        .rod(pants, [0, 0, 0], [0, -0.418, 0], 0.075, 0.058)
        .mesh(knee, GFX.metal);
      new Builder()
        .oval(formal || crew ? tire : ivory, 0, -0.017, 0.055, 0.07, 0.061, 0.142, 12)
        .box(tire, 0, -0.068, 0.053, 0.131, 0.03, 0.24)
        .mesh(shoe, GFX.metal);
      this.limbs.push({ s, upper, wrist, thigh, knee, shoe });
    }
  }
  pose(t) {
    const crew = this.crew,
      q = crew ? 24 : (t - 1.06 - this.id * 1.49) / 0.405;
    this.root.visible = q >= 0.2;
    if (!this.root.visible) return false;
    const k = Math.floor(q),
      frac = q - k,
      phase = q * Math.PI,
      center = mix(treadX(k), treadX(k + 1), frac) * 0.5 + mix(treadX(k - 1), treadX(k), frac) * 0.5;
    const { scale, root } = this;
    let hip = Infinity;
    // Plant one foot. The other lifts clear of the nosing before dropping.
    for (const limb of this.limbs) {
      const moving = (k % 2 === 0) === (limb.s === 1),
        w = moving ? earth.smooth(0.04, 0.93, frac) : 0;
      const a = moving ? k - 1 : k,
        b = moving ? k + 1 : k;
      const z = (limb.z = crew ? 0 : (mix(treadX(a), treadX(b), w) - center) / scale);
      const y = (limb.y =
        (crew
          ? 0
          : mix(treadY(a), treadY(b), earth.smooth(0.36, 1, frac)) +
            (moving ? 0.116 * Math.sin(frac * Math.PI) : 0)) /
          scale +
        0.084);
      hip = Math.min(hip, y + Math.sqrt(Math.max(0, 0.879 ** 2 - z * z)));
    }
    hip -= crew ? 0.004 : 0.021 * Math.sin(frac * Math.PI);
    root.position.set(
      crew ? -9.7 : -center,
      hip * scale + (this.vip ? 0.01 : 0.001),
      crew ? 1.9 : earth.smooth(20, 25, q) * 0.17 * Math.sin(this.id * 7)
    );
    if (crew) root.rotation.y = 2.67;
    const wave = crew ? 0.9 : this.wave ? earth.smooth(4, 6.4, q) * (1 - earth.smooth(10, 12, q)) : 0;
    this.body.rotation.set(
      crew ? 0 : 0.071,
      0.063 * Math.cos(phase),
      crew ? 0 : 0.028 * Math.sin(phase)
    );
    this.head.rotation.set(
      crew ? 0.1 : 0.145 * (1 - earth.smooth(18, 23, q)),
      0.16 * Math.sin(t * 1.72 + this.id) - wave * 0.43,
      0
    );
    for (const { s, z, y, upper, wrist, thigh, knee, shoe } of this.limbs) {
      const a = Math.atan2(z, hip - y),
        bend = Math.acos(clamp(Math.hypot(hip - y, z) / 0.89));
      thigh.rotation.x = -a - bend;
      knee.rotation.x = 2 * bend;
      shoe.rotation.x = a - bend;
      const greet = s === -1 ? wave : 0;
      upper.rotation.set(
        (crew ? 0 : 0.295 * s * Math.cos(phase)) - 0.24 * greet,
        0,
        s * (0.119 + 1.22 * greet)
      );
      wrist.rotation.set(-0.241 - 0.38 * greet, 0, s * greet * (1.31 + 0.29 * Math.sin(t * 7.8)));
    }
    return !crew && q >= 21;
  }
}

class Arrivals {
  constructor(f, model) {
    this.time = 0;
    this.model = model;
    const r = f.route,
      a = r.to,
      root = (this.root = group(planeScene));
    root.position.set(a.x + 258 - origin.x, a.y + 0.065, a.z + 65 - origin.z);
    root.rotation.y = Math.PI;
    root.updateMatrixWorld(true);
    model.root.position.copy(root.position);
    model.root.position.y += f.p.gear;
    model.root.quaternion.copy(root.quaternion);
    model.animate(0, null, true);
    // Clip only this aircraft's front port hatch for the duration of the shot.
    this.savedMaterial = model.shell.material;
    model.shell.material = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: metalVert,
      side: THREE.DoubleSide,
      fragmentShader: metalFrag.replace(
        'vec3 n=normalize(N);',
        'if(local.x < -1.39 && abs(local.z+13.61)<.497 && local.y>-.822 && local.y<1.15)discard; vec3 n=normalize(N);'
      ),
    });
    const ramp = group(root, 0, 0, cabinZ);
    this.door = groundService(ramp, r);
    this.crew = new Traveller(ramp, -1, r);
    this.people = Array.from({ length: r.count }, (_, i) => new Traveller(ramp, i, r));
    this.duration = 11.48 + 1.49 * (r.count - 1);
    this.tread = -1;
  }
  draw(dt) {
    this.time += dt;
    const t = this.time,
      mat = this.root.matrixWorld;
    this.door.position.x = -2.07 - 0.129 * earth.smooth(0.1, 0.45, t);
    this.door.position.z = 1.25 * earth.smooth(0.27, 1.52, t);
    this.crew.pose(t);
    let count = 0;
    for (const actor of this.people) if (actor.pose(t)) count++;
    $('#welcome').style.opacity = 1 - earth.smooth(4.7, 6.12, t);
    const progress = count + ' / ' + this.people.length + ' on the ground';
    if ($('#exited').textContent !== progress) $('#exited').textContent = progress;
    const foot = Math.floor((t - 1.06) / 0.405);
    if (foot !== this.tread && dt > 0 && foot >= 3 && count < this.people.length && audio.ctx) {
      audio.burst('noise', foot % 2 ? 1150 : 890, 165, 0.102, 0.118);
      audio.burst('sine', 128, 71, 0.058, 0.108);
    }
    this.tread = foot;
    // Push in to the door, track the first traveller, then reveal the reception.
    const approach = earth.smooth(0, 3.55, t),
      track = earth.smooth(3.8, 10.1, t),
      pull = earth.smooth(10, this.duration, t);
    const subject = vec(
      -3.23 - 4.19 * track,
      2.83 + 0.36 * approach - 1.51 * track + 0.39 * pull,
      cabinZ
    );
    cam.clearViewOffset();
    cam.aspect = innerWidth / innerHeight;
    cam.fov = 38.5 - 7.8 * approach + 6.2 * track + 4.8 * pull;
    const widen = Math.max(1, 1.31 / cam.aspect);
    cam.fov = Math.min(96, (Math.atan(Math.tan(cam.fov * 0.5 * rad) * widen) * 2) / rad);
    cam.position.set(
      -15.91 + 8.46 * approach - 5.16 * track - 1.27 * pull,
      5.7 - 1.93 * approach - 1.72 * track + 1.16 * pull,
      cabinZ - 14.78 + 9.83 * approach - 1.93 * track - 3.41 * pull
    );
    cam.position.applyMatrix4(mat);
    cam.up.set(0, 1, 0);
    cam.lookAt(subject.applyMatrix4(mat));
    environmentT += dt;
    lighting(hours, wet, environmentT, cam.position.y, clouds);
    U.ambient.addScaledVector(vec(0.3, 0.292, 0.286), 1 - 0.72 * U.daylight);
    U.beamPower = 0;
    U.fade = 0.18 + 0.82 * earth.smooth(0, 0.48, t);
    render(this.model.root.position, 32, false, this.model, false, 0.69);
  }
  dispose() {
    this.model.shell.material.dispose();
    this.model.shell.material = this.savedMaterial;
    freeTree(this.root);
  }
}
