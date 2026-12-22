// Pure world functions shared by simulation, streaming workers and renderer.
// Each signed integer address has a stable seed. Distances are metres.
function geography() {
  const sat = (t) => (t < 0 ? 0 : t > 1 ? 1 : t),
    lerp = (a, b, t) => a + (b - a) * t;
  function smooth(a, b, x) {
    let f = sat((x - a) / (b - a));
    return f * f * (3 - 2 * f);
  }
  function hash(x, z, s = 0) {
    let n = Math.imul(x, 1597334677) ^ Math.imul(z, 3812015801) ^ Math.imul(s, 2798796415);
    n = Math.imul(n ^ (n >>> 15), 0x2c1b3c6d);
    n = Math.imul(n ^ (n >>> 12), 0x297a2d39);
    return ((n ^ (n >>> 15)) >>> 0) / 4294967296;
  }
  function noise(x, z, s = 0) {
    const i = Math.floor(x),
      j = Math.floor(z);
    let a = x - i,
      b = z - j;
    a *= a * (3 - 2 * a);
    b *= b * (3 - 2 * b);
    return lerp(
      lerp(hash(i, j, s), hash(i + 1, j, s), a),
      lerp(hash(i, j + 1, s), hash(i + 1, j + 1, s), a),
      b
    );
  }
  function climate(x, z) {
    return (
      smooth(
        0.52,
        0.81,
        noise(x / 34000, z / 34000, 44) * 0.85 + noise(x / 8300, z / 8300, 42) * 0.15
      ) * smooth(8000, 21000, Math.abs(x) + Math.abs(z))
    );
  }
  function ridge(x, z, s) {
    const h = 2 * noise(x, z, s) - 1;
    return 1.005 - Math.sqrt(h * h + 0.005);
  }
  function land(x, z) {
    const dist = Math.max(Math.abs(x), Math.abs(z));
    const home = 1 - smooth(10500, 23500, dist);
    let u = x + 1850 * (noise(x / 4200, z / 4200, 3) - 0.5),
      v = z + 2100 * (noise(x / 5800, z / 5800, 2) - 0.5);
    let continent = lerp(noise(x / 37600, z / 38600, 12), 0.62, home);
    let base = (continent - 0.405) * 672 + (noise(u / 9800, v / 8900, 16) - 0.5) * 413;
    let ranges = smooth(0.4, 0.7, noise(u / 16200, v / 18800, 4)) * smooth(0.28, 0.59, continent);
    // A glacial inlet at the starting airfield cuts through two mountain chains.
    const channel = 3120 + 1260 * Math.sin(z / 2660) + 890 * Math.sin(z / 1220);
    const coast = Math.abs(x - channel + 900 * (noise(x / 1650, z / 1850, 64) - 0.5));
    let along = Math.min(
      coast - 1220 - 490 * Math.sin(z / 2420),
      Math.abs(x) * 0.6 + Math.max(0, Math.abs(z) - 4900)
    );
    if (home) {
      const cut =
        410 * (noise(x / 1630, z / 1720, 756) - 0.5) + 280 * (noise(x / 760, z / 865, 432) - 0.5);
      const banks = Math.max(smooth(-150, 3640, along + cut), smooth(915, 5240, -x + cut) * 0.96);
      ranges = lerp(ranges, banks, home);
      base = lerp(base, Math.min(137, (coast - 1200 - 490 * Math.sin(z / 2420)) * 0.16) + 15, home);
    }
    const river = Math.abs(noise(u / 10200, v / 8900, 8) - 0.51);
    const valley = lerp(1 - smooth(0.002, 0.042, river), 0, home) * (1 - smooth(0.5, 0.95, ranges));
    base = lerp(base, -18, valley);
    const r1 = ridge(u / 5440, v / 5390, 17),
      r2 = ridge((u + v * 0.5) / 2450, (v - u * 0.5) / 2450, 35);
    // Wider primary divides, rounded spurs and sheltered basins. Smaller
    // channels follow the prevailing grain of the range, with decreasing relief.
    const fold = noise((v - u * 0.3) / 7150, (u + 0.3 * v) / 5920, 51);
    const ddx = u + 0.62 * v,
      ddz = v - 0.62 * u;
    const shoulder = smooth(0.12, 0.94, noise(ddx / 3920, ddz / 3340, 91));
    const ridges = lerp(
      0.23 + 0.61 * shoulder,
      (0.15 + 0.85 * r1) * (0.49 + 0.51 * r2),
      0.46 + 0.54 * fold
    );
    const ravine = 1 - smooth(0.0, 0.255, Math.abs(noise(ddx / 1250, ddz / 2120, 62) * 2 - 1));
    const detail =
      (ridge(ddx / 1490, ddz / 2000, 28) - 0.5) * 0.19 -
      ravine * 0.048 +
      (ridge(u / 772, v / 885, 24) - 0.5) * 0.081 +
      (noise(ddx / 438, ddz / 326, 19) - 0.5) * 0.041 +
      (ridge(u / 212, v / 264, 25) - 0.5) * 0.015 +
      (noise(ddx / 89, ddz / 117, 13) - 0.5) * 0.005;
    const mass = ranges * (1 - valley) * (1 - 0.78 * climate(x, z));
    const hills =
      (noise(u / 1580, v / 1610, 37) - 0.46) * 137 + (noise(x / 740, z / 632, 27) - 0.5) * 29;
    const ramp = mass * mass * (1.62 - 0.62 * mass);
    let y =
      base +
      (ridges + detail * Math.sqrt(ridges)) * ramp * (2390 + fold * 723) +
      (hills + detail * 16) * (1 - valley) +
      125 * mass * (1 - mass);
    if (dist < 7600 && x > -4100 && x < 4100) {
      const a = smooth(2660, 7380, Math.abs(z)),
        b =
          x < 0
            ? smooth(885, 3550, -x + 560 * (noise(x / 1800, z / 2330, 878) - 0.5))
            : smooth(1110, 2090, x);
      y = lerp(37 + (noise(x / 1150, z / 1470, 14) - 0.5) * 20 + detail * 4, y, Math.max(a, b));
    }
    // The two approaches at the home strip open into broad river valleys.
    // Their floors join the glacial inlet and rise gently into the distant hills.
    if (Math.abs(z) > 3000 && Math.abs(z) < 24000 && Math.abs(x) < 6200) {
      const run = Math.abs(z),
        center = 270 * Math.sin(z * 0.00095) + 114 * (noise(x / 1200, z / 1300, 811) - 0.5);
      const approach = smooth(3000, 5630, run) * (1 - smooth(13300, 24000, run));
      const slope = smooth(244, 3520, Math.abs(x - center) - Math.min(run / 8, 1350));
      const floor = (noise(u / 1470, v / 1220, 811) - 0.45) * 102 + 31 + hills * 0.35;
      y = lerp(y, Math.min(y, floor + Math.abs(x - center) * 0.047), approach * (1 - slope));
    }
    // A secondary glacial valley links the home inlet to Cedar Sound.
    // Its curved floor leaves room for a shallow, manual runway 18 approach.
    if (z > 4900 && z < 20900 && x > -6800 && x < 1800) {
      const center = -2880 * smooth(3200, 14400, z);
      const flank = Math.abs(x - center + 94 * Math.sin(z / 701));
      const valleyFloor = 51 + 0.0063 * (20200 - z) + 34 * noise(x / 793, z / 1100, 385);
      y = lerp(
        y,
        Math.min(y, valleyFloor + 0.024 * flank),
        smooth(4900, 9100, z) * (1 - smooth(17500, 20900, z)) * (1 - smooth(490, 2900, flank))
      );
    }
    return y;
  }
  const fields = new Map(),
    blocks = new Map(),
    spacing = 24576;
  function airport(i, j) {
    const k = i + ',' + j;
    if (fields.has(k)) return fields.get(k);
    const home = i === 0 && j === 0;
    const x = i * spacing + (home ? 0 : Math.round(((hash(i, j, 12) - 0.5) * 10240) / 64) * 64);
    const z = j * spacing + (home ? 0 : Math.round(((hash(i, j, 42) - 0.5) * 10240) / 64) * 64);
    const y = home ? 42 : Math.max(6, land(x, z)),
      long = home || hash(i, j, 4) > 0.42;
    const len = long ? 3600 : 1650;
    const a = { i, j, x, z, y, len, long, objects: [] };
    function add(x, z, w, d, h, kind) {
      // A terminal and a tower can each consist of several overlapping boxes.
      const key = k + '/' + (kind === 1 ? 'terminal' : kind === 4 ? 'hangar' + z : 'tower');
      a.objects.push({ x: a.x + x, z: a.z + z, y, w, d, h, kind, key });
    }
    add(342, 0, 68, long ? 315 : 132, long ? 14 : 9, 1);
    add(347, 0, 41, long ? 132 : 65, long ? 24 : 14, 1);
    add(294, -len * 0.062, 12, 12, 46, 2);
    add(294, -len * 0.062, 21, 21, 51, 3);
    for (let s of [-1, 1])
      for (let b = 0; b < (long ? 5 : 2); b++) add(314, s * (len * 0.106 + b * 101), 79, 84, 21, 4);
    if (fields.size > 196) fields.clear();
    fields.set(k, a);
    return a;
  }
  const closest = (x, z) => airport(Math.round(x / spacing), Math.round(z / spacing));
  function apron(x, z, a) {
    const dx = Math.abs(x - a.x - 110),
      dz = Math.abs(z - a.z);
    return Math.max(dx - 372, dz - a.len * 0.5 - 135);
  }
  // Long natural clearings west of runways serve as alternate landing areas.
  function meadow(x, z, a) {
    const u = (x - a.x + 679 + 55 * Math.sin((z - a.z) * 0.00194)) / 273;
    const v = (z - a.z) / (a.long ? 2040 : 1130);
    return 1 - smooth(0.76, 1.48, Math.hypot(u, v));
  }
  function height(x, z) {
    const a = closest(x, z),
      d = apron(x, z, a);
    if (d < 0) return a.y;
    const natural = land(x, z);
    const dx = Math.abs(x - a.x),
      dz = Math.abs(z - a.z);
    if (d > 1710 && (dx > 2600 || dz > 7040)) return natural;
    const edge = d > 1710 ? 1 : smooth(0, Math.min(1710, 640 + a.y * 0.86), d);
    let y = lerp(a.y, natural, edge);
    // Protect a gently ascending final approach at both thresholds.
    if (a.long && dz < 7040 && dx < 2600) {
      const blend = (1 - smooth(440, 2600, dx)) * (1 - smooth(5600, 7040, dz));
      y = lerp(y, Math.min(y, a.y + Math.max(dz - 1800, 0) * 0.024), blend);
    }
    if (dx < 1200 && x < a.x && dz < 3100) {
      const w = meadow(x, z, a);
      if (w > 0)
        y = lerp(
          y,
          a.y + 4 * (noise(x / 648, z / 745, 81) - 0.5) + 0.24 * (noise(x / 83, z / 94, 92) - 0.5),
          w
        );
    }
    return y;
  }
  function surface(x, z, y) {
    if (paved(x, z)) return 'pavement';
    if (y < 4.5) return 'sand';
    if (y > 1620) return 'rock';
    const dryness = climate(x, z);
    if (dryness > 0.73) return 'sand';
    if (dryness > 0.36 || noise((x + 0.4 * z) / 513, (z - 0.4 * x) / 513, 221) > 0.72) return 'dirt';
    return 'grass';
  }
  function paved(x, z) {
    const a = closest(x, z);
    const dx = x - a.x,
      dz = Math.abs(z - a.z);
    return (
      dz <= a.len * 0.5 &&
      (Math.abs(dx) < 31 ||
        Math.abs(dx - 151) < 15 ||
        (dx > 148 && dx < 390 && dz < a.len * 0.25) ||
        (dx > 0 &&
          dx < 155 &&
          (dz < 15 || Math.abs(dz - a.len * 0.451) < 16 || Math.abs(dz - a.len * 0.26) < 16)))
    );
  }
  function urban(x, z) {
    const a = closest(x, z),
      r = Math.hypot((x - a.x - 1160) * 1.45, z - a.z + 480);
    const clear = meadow(x, z, a);
    const corridor =
      (1 - smooth(135, 395, Math.abs(x - a.x))) * (1 - smooth(4500, 6500, Math.abs(z - a.z)));
    return (
      (1 - clear) *
      (1 - corridor) *
      Math.max(1 - smooth(200, 1490, r), smooth(0.7, 0.94, noise(x / 4096, z / 4096, 29)) * 0.79)
    );
  }
  function forest(x, z, y, dry) {
    const a = closest(x, z);
    return (
      smooth(2, 38, y) *
      (1 - smooth(1110, 1790, y)) *
      (1 - dry) *
      smooth(8, 267, apron(x, z, a)) *
      (1 - meadow(x, z, a)) *
      Math.max(
        smooth(92, 260, Math.abs(x - a.x)),
        smooth(a.len / 2 + 720, a.len / 2 + 1870, Math.abs(z - a.z))
      ) *
      smooth(
        0.32,
        0.68,
        noise(x / 804, z / 775, 58) * 0.58 +
          noise(x / 212, z / 245, 67) * 0.28 +
          noise((x + z) / 81, (z - x) / 98, 68) * 0.14
      ) *
      (1 - smooth(0.04, 0.32, urban(x, z)))
    );
  }
  // Share the same individual trees with the collision solver at every quality.
  const groves = new Map();
  function grove(i, j) {
    const key = i + ',' + j;
    if (groves.has(key)) return groves.get(key);
    const trees = [];
    const density = 3 + Math.floor(10 * hash(i, j, 816));
    for (let n = 0; n < density; n++) {
      const rand = (k) => hash(i, j, 4900 + n * 11 + k);
      const x = (i + rand(0)) * 64,
        z = (j + rand(1)) * 64,
        y = height(x, z);
      if (y < 3 || y > 1740) continue;
      const dry = climate(x, z),
        cover = forest(x, z, y, dry);
      if (cover < 0.055 || rand(2) > cover) continue;
      const slope =
        Math.hypot(height(x + 5, z) - height(x - 5, z), height(x, z + 5) - height(x, z - 5)) * 0.1;
      if (slope > 0.64 || y < 4 + slope * 15) continue;
      const moist = 0.7 * noise(x / 557, z / 620, 319) + 0.3 * (1 - dry);
      const species = y > 950 || rand(3) > 0.83 * moist ? 0 : rand(4) < 0.4 ? 2 : 1;
      const h =
        (7 + rand(5) * 19) * (1 - 0.46 * slope) * (0.78 + moist * 0.4) * (species === 0 ? 1.1 : 0.86);
      const w = h * ((species === 0 ? 0.32 : species === 1 ? 0.67 : 0.42) + 0.2 * rand(6));
      trees.push({
        x,
        y,
        z,
        h,
        w,
        species,
        tone: rand(7) * 0.62 + 0.38 * moist,
        angle: rand(8) * 6.283,
        rank: rand(9),
      });
    }
    if (groves.size >= 1800) groves.clear();
    groves.set(key, trees);
    return trees;
  }
  function treeHit(x, z, y, pad) {
    if (apron(x, z, closest(x, z)) < 0) return false;
    for (let i = Math.floor((x - 13) / 64); i <= Math.floor((x + 13) / 64); i++)
      for (let j = Math.floor((z - 13) / 64); j <= Math.floor((z + 13) / 64); j++)
        for (const t of grove(i, j)) {
          const f = (y - t.y) / t.h;
          if (f < 0 || f > 1) continue;
          const radius =
            f < 0.16
              ? 0.29
              : t.w *
                (t.species === 0
                  ? 0.52 * (1 - f)
                  : 0.43 * Math.sqrt(Math.max(0, 1 - ((f - 0.57) / 0.47) ** 2)));
          if ((x - t.x) ** 2 + (z - t.z) ** 2 < (radius + pad) ** 2) return true;
        }
    return false;
  }
  // Neighbourhood lots and their foundations are generated from the same data as collisions.
  function block(i, j) {
    const k = i + ',' + j;
    if (blocks.has(k)) return blocks.get(k);
    const x = i * 128 + 64,
      z = j * 128 + 64,
      a = closest(x, z),
      u = urban(x, z),
      lots = [];
    if (u > 0.1 && apron(x, z, a) > 80) {
      const y = height(x, z);
      if (y > 5 && y < 1250) {
        const seed = hash(i, j, 714);
        for (let n = 0; n < 4; n++) {
          const X = x + (n & 1 ? 28 : -28),
            Z = z + (n & 2 ? 28 : -28);
          if (hash(i, j, 51 + n) > u + 0.15) continue;
          let h = height(X, Z),
            w = 13 + hash(i, j, 84 + n) * 26,
            d = 16 + hash(i, j, 88 + n) * 24;
          const a = height(X + w * 0.5, Z + d * 0.5),
            b = height(X - w * 0.5, Z - d * 0.5);
          if (h < 4 || Math.abs(a - h) + Math.abs(b - h) > 4.2) continue;
          lots.push({
            key: 'lot' + X + ',' + Z,
            x: X,
            z: Z,
            w,
            d,
            y: Math.min(h, a, b) - 4,
            h: 10 + hash(i, j, 64 + n) * (10 + Math.pow(u, 4) * 157 * seed),
            kind: 0,
          });
        }
      }
    }
    if (blocks.size >= 4200) blocks.clear();
    blocks.set(k, lots);
    return lots;
  }
  // Build each strip's light positions once. Rendering and cannon contact
  // use the same points, including approach bars beyond the paved surface.
  function airportLights(a) {
    if (a.lights) return a.lights;
    const dots = [],
      end = a.len * 0.5;
    for (const z of [0, -a.len * 0.451, a.len * 0.451, -a.len * 0.26, a.len * 0.26])
      for (const m of [-1, 1])
        for (let x = 42; x < 151; x += 14) dots.push([x, 0.28, z + 13 * m, '5cbcff']);
    for (const s of [-1, 1]) {
      for (const d of [-1, 1])
        for (let x = 1; x <= 30; x += 3)
          dots.push([s * x, 0.3, d * (end - 3), d > 0 ? '69ffe6' : 'ff6d47']);
      for (let z = -end; z <= end; z += 42) dots.push([29.55 * s, 0.28, z, 'ffe3a2']);
      for (let z = -end * 0.9; z <= end * 0.9; z += 38) dots.push([151 + s * 14, 0.29, z, '4799ff']);
      if (!a.long) continue;
      for (let j = 1; j <= 15; j++) {
        const z = s * (end + j * 30),
          hh = Math.max(0, height(a.x, a.z + z) - a.y) + 0.4;
        for (const dx of j % 5 === 0 ? [-15, -10, -5, 0, 5, 10, 15] : [-2, 0, 2])
          dots.push([dx, hh, z, 'ffe3b2']);
      }
      for (let z = 24; z < end - 20; z += 30)
        dots.push([0, 0.174, s * z, z > end - 460 ? 'ff7765' : 'fffcea']);
      for (let j = 0; j < 5; j++) dots.push([272, 16, s * (a.len * 0.106 + 101 * j), 'ffe7b9']);
    }
    if (a.long) dots.push([294, 62, -a.len * 0.062, 'ff4c39']);
    for (let z = -end * 0.9; z < end * 0.9; z += 110) dots.push([231, 20, z, 'ffe3a5']);
    a.lights = dots.sort((left, right) => left[2] - right[2]);
    return a.lights;
  }
  function lampIntact(a, lamp, ruins) {
    if (!ruins?.size || lamp[1] < 10) return true;
    return !a.objects.some(
      (b) =>
        ruins.has(b.key) &&
        Math.abs(b.x - a.x - lamp[0]) <= b.w / 2 + 3 &&
        Math.abs(b.z - a.z - lamp[2]) <= b.d / 2 + 3
    );
  }
  function fixtureHit(x, z, y, pad, ruins) {
    const a = closest(x, z);
    x -= a.x;
    z -= a.z;
    y -= a.y;
    if (x < -32 || x > 385 || y < 0 || y > 64 || Math.abs(z) > a.len * 0.5 + 451) return false;
    if (
      Math.abs(x - 294) < 0.36 + pad &&
      Math.abs(z + a.len * 0.062) < 0.36 + pad &&
      y >= 51 &&
      y <= 62 &&
      !ruins?.has(a.objects[2].key)
    )
      return true;
    if (Math.abs(x - 232) < 0.5 + pad) {
      const offset = z + a.len * 0.45;
      const row = Math.round(offset / 110);
      const dz = Math.abs(offset - row * 110);
      if (
        row >= 0 &&
        row * 110 < a.len * 0.9 &&
        ((dz < 0.35 + pad && y < 20) || (dz < 3 + pad && Math.abs(y - 20) < 0.5 + pad))
      )
        return true;
    }
    const lights = airportLights(a),
      r = 0.16 + pad;
    let lo = 0,
      hi = lights.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (lights[mid][2] < z - r) lo = mid + 1;
      else hi = mid;
    }
    for (let j = lo; j < lights.length && lights[j][2] <= z + r; j++)
      if (
        Math.abs(lights[j][0] - x) < r &&
        Math.abs(lights[j][1] - y) < r &&
        lampIntact(a, lights[j], ruins)
      )
        return true;
    return false;
  }
  function footprint(box) {
    const lot = { ...box };
    if (box.kind) {
      for (const b of closest(box.x, box.z).objects)
        if (b.key === box.key) {
          if (b.w * b.d > lot.w * lot.d) Object.assign(lot, { x: b.x, z: b.z, w: b.w, d: b.d });
          lot.h = Math.max(lot.h, b.h);
        }
    }
    lot.y = height(lot.x, lot.z);
    lot.pile = Math.min(5.2, 1.15 + lot.h * 0.072);
    return lot;
  }
  function buildingAt(x, z, y, pad, ruins) {
    const a = closest(x, z);
    const lots = apron(x, z, a) < 0 ? a.objects : block(Math.floor(x / 128), Math.floor(z / 128));
    for (const b of lots) {
      const dx = Math.abs(x - b.x),
        dz = Math.abs(z - b.z),
        top = b.y + b.h;
      const ruin = ruins?.get(b.key);
      if (ruin) {
        const u = ((Math.abs(x - ruin.x) - pad) * 2) / ruin.w;
        const v = ((Math.abs(z - ruin.z) - pad) * 2) / ruin.d;
        if (u < 1 && v < 1 && y < ruin.y + ruin.pile * (1 - 0.7 * Math.max(0, u, v))) return ruin;
        continue;
      }
      if (b.kind === 3 && dx < 0.36 + pad && dz < 0.36 + pad && y >= top && y <= top + 11) return b;
      if (
        b.kind === 1 &&
        Math.abs(x - (b.x - b.w * 0.51)) < 7.5 + pad &&
        Math.abs(y - b.y - 5) < 2 + pad
      ) {
        const along = z - b.z + b.d / 2 - 12;
        const row = Math.round(along / 30);
        if (row >= 0 && row * 30 < b.d - 12 && Math.abs(along - row * 30) < 2 + pad) return b;
      }
      const extra = b.kind === 4 ? 1.5 : b.kind === 3 ? 1 : 0.27;
      if (dx > b.w * 0.5 + pad + extra || dz > b.d * 0.5 + pad + extra) continue;
      const roof = b.kind === 4 ? 2.5 + 0.092 * Math.abs(dz - b.d * 0.25) : 0.55;
      if (y <= top + roof && (b.kind !== 3 || y > b.y + 44)) return b;
      if (!b.kind && b.h > 22 && dx < b.w * 0.2 + pad && dz < b.d * 0.2 + pad && y < top + 2.1)
        return b;
    }
    return null;
  }
  function hit(x, z, y, pad, ruins) {
    return !!buildingAt(x, z, y, pad, ruins);
  }
  return {
    hash,
    noise,
    land,
    height,
    climate,
    forest,
    grove,
    treeHit,
    fixtureHit,
    buildingAt,
    footprint,
    lampIntact,
    airportLights,
    surface,
    urban,
    closest,
    airport,
    spacing,
    paved,
    hit,
    apron,
    block,
    smooth,
  };
}
const earth = geography();
function buildTile(g, spec) {
  const { x, z, size, n, type } = spec;
  if (type === 'town') {
    const boxes = [],
      trees = [];
    for (let i = x / 128; i < (x + size) / 128; i++)
      for (let j = z / 128; j < (z + size) / 128; j++) boxes.push(...g.block(i, j));
    const traits = [];
    for (let i = x / 64; i < (x + size) / 64; i++)
      for (let j = z / 64; j < (z + size) / 64; j++)
        for (const t of g.grove(i, j)) {
          trees.push(t.x - x, t.y, t.z - z, t.h);
          traits.push(t.w, t.species, t.tone, t.angle);
        }
    return { boxes, trees: new Float32Array(trees), traits: new Float32Array(traits) };
  }
  const stride = n + 1,
    unit = size / n,
    count = stride ** 2 + 4 * stride;
  const positions = new Float32Array(count * 3),
    normals = new Float32Array(count * 3),
    data = new Float32Array(count * 4);
  const indices = new Uint16Array(6 * (n * n + 4 * n)),
    r = n + 3,
    grid = new Float32Array(r * r);
  for (let j = -1; j <= n + 1; j++)
    for (let i = -1; i <= n + 1; i++) grid[(j + 1) * r + i + 1] = g.height(x + i * unit, z + j * unit);
  let it = 0;
  function quad(a, b, c, d) {
    indices[it++] = a;
    indices[it++] = b;
    indices[it++] = c;
    indices[it++] = c;
    indices[it++] = b;
    indices[it++] = d;
  }
  for (let j = 0; j <= n; j++)
    for (let i = 0; i <= n; i++) {
      const m = j * stride + i,
        p = m * 3,
        k = m * 4,
        o = (j + 1) * r + i + 1;
      const y = grid[o],
        X = x + i * unit,
        Z = z + j * unit;
      const dx = (grid[o - 1] - grid[o + 1]) / (unit * 2),
        dz = (grid[o - r] - grid[o + r]) / (unit * 2);
      const inv = 1 / Math.hypot(dx, 1, dz);
      const laplace = (grid[o - 1] + grid[o + 1] + grid[o - r] + grid[o + r] - 4 * y) / unit;
      const occ = Math.min(1.04, Math.max(0.55, 1 - 0.17 * laplace));
      const dry = g.climate(X, Z);
      positions[p] = i * unit;
      positions[p + 1] = Math.max(0, y);
      positions[p + 2] = j * unit;
      normals[p] = dx * inv * occ;
      normals[p + 1] = inv * occ;
      normals[p + 2] = dz * inv * occ;
      data[k] = y;
      data[k + 1] = g.forest(X, Z, y, dry);
      data[k + 2] = Math.max(
        dry,
        0.33 * g.smooth(0.61, 0.83, g.noise((X + 0.4 * Z) / 513, (Z - 0.4 * X) / 513, 221))
      );
      data[k + 3] = g.smooth(30, 145, g.apron(X, Z, g.closest(X, Z))) * g.urban(X, Z);
      if (j < n && i < n) quad(m, m + stride, m + 1, m + stride + 1);
    }
  // Skirts occlude sub-sample gaps along mixed-resolution boundaries.
  let m = stride ** 2;
  for (let e = 0; e < 4; e++)
    for (let i = 0; i <= n; i++, m++) {
      const a = [i, i * stride + n, n * stride + n - i, (n - i) * stride][e];
      const d = [1, stride, -1, -stride][e];
      for (let t = 0; t < 3; t++) {
        positions[3 * m + t] = positions[3 * a + t];
        normals[3 * m + t] = normals[3 * a + t];
      }
      for (let t = 0; t < 4; t++) data[4 * m + t] = data[4 * a + t];
      positions[3 * m + 1] -= Math.min(unit * 2.5, 1350);
      if (i < n) quad(a, a + d, m, m + 1);
    }
  return { positions, normals, data, indices };
}
