// Small mesh authoring tools. Static parts are batched by material into a single draw.
const group = (parent, x = 0, y = 0, z = 0) => {
  let g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
};
function colour(hex, g = 0.4) {
  if (Array.isArray(hex)) return hex;
  let a = parseInt(hex, 16);
  return [(a >> 16) / 255, ((a >> 8) & 255) / 255, (a & 255) / 255, g];
}
function loft(rows, flip = false) {
  const n = rows[0].length,
    pos = [],
    idx = [],
    geo = new THREE.BufferGeometry();
  for (let i = 0; i < rows.length; i++)
    for (let j = 0; j < n; j++) {
      pos.push(...rows[i][j]);
      if (i) {
        let a = (i - 1) * n + j,
          b = (i - 1) * n + ((j + 1) % n);
        if (flip) idx.push(a, a + n, b, b, a + n, b + n);
        else idx.push(a, b, a + n, b, b + n, a + n);
      }
    }
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}
// Piecewise cubic interpolation with monotonic tangents keeps cross sections
// smooth without letting a radius overshoot an authored station or wing root.
function fair(rows, subdivisions = 3) {
  if (rows.length < 3) return rows;
  const out = [];
  for (let i = 0; i < rows.length - 1; i++) {
    const a = rows[i],
      b = rows[i + 1],
      p = rows[Math.max(0, i - 1)],
      c = rows[Math.min(rows.length - 1, i + 2)];
    const span = b[0] - a[0];
    out.push(a);
    if (span < 0.001) continue;
    for (let j = 1; j < subdivisions; j++) {
      const t = j / subdivisions;
      const value = [mix(a[0], b[0], t)];
      for (let k = 1; k < 5; k++) {
        const x = a[k] || 0,
          y = b[k] || 0;
        const m = (y - x) / span;
        const tangent = (s, u) => (s * u <= 0 ? 0 : (2 * s * u) / (s + u));
        const left = i ? tangent(m, (x - (p[k] || 0)) / Math.max(0.001, a[0] - p[0])) : m;
        const right =
          i + 2 < rows.length ? tangent(m, ((c[k] || 0) - y) / Math.max(0.001, c[0] - b[0])) : m;
        value.push(mix(x, y, t * t * (3 - 2 * t)) + span * t * (1 - t) * ((1 - t) * left - t * right));
      }
      out.push(value);
    }
  }
  out.push(rows.at(-1));
  return out;
}
function ring(rows, n = 48, dense = false) {
  if (!dense) rows = fair(rows);
  return loft(
    rows.map(([z, w, h, y = 0, c = 0]) =>
      Array.from({ length: n }, (_, i) => {
        let a = (i * 2 * Math.PI) / n;
        return [Math.cos(a) * w + c, Math.sin(a) * h + y, z];
      })
    )
  );
}
class Builder {
  constructor() {
    this.v = [];
    this.n = [];
    this.c = [];
    this.i = [];
  }
  add(geom, paint, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    if (rx || ry || rz)
      geom.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)));
    const { position, normal } = geom.attributes,
      o = this.v.length / 3,
      cc = colour(paint);
    for (let i = 0; i < position.count; i++) {
      this.v.push(position.getX(i) + x, position.getY(i) + y, position.getZ(i) + z);
      this.n.push(normal.getX(i), normal.getY(i), normal.getZ(i));
      this.c.push(...cc);
    }
    if (geom.index) for (let i of geom.index.array) this.i.push(i + o);
    else for (let i = 0; i < position.count; i++) this.i.push(i + o);
    geom.dispose();
    return this;
  }
  poly(points, col) {
    let a = [],
      g = new THREE.BufferGeometry();
    for (let i = 2; i < points.length; i++) a.push(...points[0], ...points[i - 1], ...points[i]);
    g.setAttribute('position', new THREE.Float32BufferAttribute(a, 3));
    g.computeVertexNormals();
    return this.add(g, col);
  }
  box(c, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) {
    return this.add(new THREE.BoxGeometry(w, h, d), c, x, y, z, rx, ry, rz);
  }
  oval(c, x, y, z, w, h, d, n = 20, rx = 0, ry = 0, rz = 0) {
    return this.add(
      new THREE.SphereGeometry(1, n, Math.ceil(n * 0.6)).scale(w, h, d),
      c,
      x,
      y,
      z,
      rx,
      ry,
      rz
    );
  }
  rod(c, a, b, r, r2 = r, n = 10) {
    let u = new V(...a),
      v = new V(...b),
      q = new Q().setFromUnitVectors(new V(0, 1, 0), v.clone().sub(u).normalize());
    let g = new THREE.CylinderGeometry(r2, r, v.distanceTo(u), n).applyQuaternion(q);
    u.lerp(v, 0.5);
    return this.add(g, c, u.x, u.y, u.z);
  }
  hoop(c, x, y, z, r, t, rx = 0, ry = 0, rz = 0) {
    return this.add(new THREE.TorusGeometry(r, t, 8, 40), c, x, y, z, rx, ry, rz);
  }
  mesh(parent, mat, x = 0, y = 0, z = 0) {
    if (!this.v.length) return;
    let g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.v, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('paint', new THREE.Float32BufferAttribute(this.c, 4));
    g.setIndex(this.i);
    const m = new THREE.Mesh(g, mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  }
  // Cambered sections with a rounded leading edge and tapering trailing edge
  foil(c, sections, side = 1, fin = false) {
    // Roll the final centimetres of exposed tips into a rounded cap.
    const tail = sections.at(-1);
    const cap = sections.length > 2 && tail[3] < sections[0][3] * 0.82;
    let ribs = fair(sections, 3);
    if (cap) {
      const [x, y, z, c, h] = tail;
      const r = Math.min(0.078, h * 0.43, (x - sections.at(-2)[0]) * 0.24);
      ribs.pop();
      for (const a of [0, 0.56, 1.07, 1.48]) {
        const taper = 1 - 0.32 * (1 - Math.cos(a));
        ribs.push([
          x - r * (1 - Math.sin(a)),
          y,
          z + c * (1 - taper) * 0.5,
          c * taper,
          h * Math.cos(a),
        ]);
      }
    }
    const rows = ribs.map(([x, y, z, chord, thick]) =>
      Array.from({ length: 34 }, (_, k) => {
        const a = (k * Math.PI) / 17,
          u = (1 - Math.cos(a)) * 0.5;
        const v = (Math.sin(a) * (0.74 - 0.59 * u) + Math.sin(Math.PI * u) * 0.105) * thick;
        return fin ? [y + v, x, z + chord * u] : [x * side, y + v, z + chord * u];
      })
    );
    this.add(loft(rows, (side < 0 && !fin) || fin), c);
    this.poly(rows[0].slice().reverse(), c);
    this.poly(rows.at(-1), c);
    return this;
  }
}
function canvasMap(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return [canvas.getContext('2d'), tex];
}
function placard(parent, map, w, h, x, y, z, rx = 0, ry = 0, rz = 0) {
  const mat = new THREE.MeshBasicMaterial({
    map,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}
function lightDots(parent, dots) {
  const g = new THREE.BufferGeometry(),
    pos = [],
    colors = [];
  for (let [x, y, z, c] of dots) {
    pos.push(x, y, z);
    colors.push(...colour(c).slice(0, 3));
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  let m = new THREE.Points(g, GFX.lamps);
  parent.add(m);
  return m;
}
function freeTree(obj) {
  obj.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material && !o.material.userData.shared) {
      if (o.material.map) o.material.map.dispose();
      o.material.dispose();
    }
  });
  obj.removeFromParent();
}
// Local, deterministic piles survive tile unloads without saving individual
// debris meshes. Fractured concrete, torn cladding and exposed beams are batched.
function rubble(b, lot, x, y, z) {
  const { w, d, pile } = lot,
    X = lot.x - x,
    Z = lot.z - z,
    Y = lot.y - y;
  let step = 0;
  const roll = () => earth.hash(Math.round(lot.x), Math.round(lot.z), 910 + step++);
  const concrete = ['504e4a', '726b63', '9b9383', '383a3a', '656462', '83807b', 'ac9d88'].map((c) =>
    colour(c, -3)
  );
  const soot = colour('302e2b', -3),
    iron = colour('3b3631', -3);
  const pick = () => concrete[Math.floor(roll() * concrete.length)];
  // A burnt foundation and several interrupted bays of broken wall.
  b.box(soot, X, Y - 1.86, Z, w, 4.1, d);
  const nx = Math.max(3, Math.ceil(w / 7)),
    nz = Math.max(3, Math.ceil(d / 7));
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < nz; j++) {
      const u = (i + 0.2 + 0.6 * roll()) / nx - 0.5,
        v = (j + 0.2 + 0.6 * roll()) / nz - 0.5;
      const px = X + u * w,
        pz = Z + v * d;
      const h = pile * (1 - 1.37 * Math.max(Math.abs(u), Math.abs(v))) * (0.67 + 0.58 * roll());
      const width = w / nx,
        depth = d / nz;
      b.box(
        pick(),
        px,
        Y + h * 0.37,
        pz,
        width,
        0.96 * h,
        depth,
        roll() * 0.44 - 0.22,
        roll() * 2,
        roll() * 0.48 - 0.24
      );
      // Sheared layers of floor plates, smaller fragments and occasional steel.
      for (let k = 0; k < 3; k++) {
        const dx = (roll() - 0.5) * width,
          dz = (roll() - 0.5) * depth;
        b.box(
          pick(),
          px + dx,
          Y + h * (0.63 + 0.3 * roll()),
          pz + dz,
          width * (0.21 + roll() * 0.61),
          0.25 + roll() * 0.65,
          depth * (0.15 + roll() * 0.45),
          (roll() - 0.5) * 1.38,
          roll() * 3.14,
          (roll() - 0.5) * 1.18
        );
      }
      if (roll() < 0.33) {
        const a = roll() * 3.14,
          pitch = roll() * 1.12;
        b.box(iron, px, Y + h, pz, 0.29, 0.31, depth * 1.5, pitch, a);
        b.box(iron, px, Y + h + 0.13, pz, 0.47, 0.08, depth * 1.5, pitch, a);
      }
      if ((i === 0 || i === nx - 1 || j === 0 || j === nz - 1) && roll() < 0.41) {
        const yaw = i === 0 || i === nx - 1 ? Math.PI / 2 : 0;
        const wall = 1.18 + h * (0.45 + roll());
        b.box(
          pick(),
          px,
          Y + wall * 0.45,
          pz,
          width * 0.78,
          wall,
          0.48,
          (roll() - 0.5) * 0.54,
          yaw,
          (roll() - 0.5) * 0.6
        );
        for (let k = 0; k < 3; k++) {
          const xx = px + Math.cos(yaw) * k * 0.31,
            zz = pz - Math.sin(yaw) * k * 0.31;
          b.rod(iron, [xx, Y, zz], [xx + roll() * 0.48, Y + wall + roll(), zz - 0.2], 0.053, 0.042, 5);
        }
      }
    }
}
function buildingBatch(root, boxes, x, y, z, airport = null) {
  if (!boxes.length) return;
  const data = root.userData;
  data.lots = { boxes, x, y, z, airport };
  rebuildLots(root, streamer.ruins);
}
function rebuildLots(root, ruins) {
  const data = root.userData;
  if (!data.lots) return;
  const { boxes, x, y, z, airport } = data.lots;
  const changed = boxes.filter((a) => ruins?.has(a.key));
  if (data.damageCount === changed.length && (!changed.length || data.damageMap === ruins)) return;
  if (data.structures) freeTree(data.structures);
  data.damageMap = changed.length ? ruins : null;
  data.damageCount = changed.length;
  const b = new Builder(),
    seen = new Set();
  for (const a of boxes) {
    const ruin = ruins?.get(a.key);
    if (ruin) {
      if (!seen.has(a.key)) rubble(b, ruin, x, y, z);
      seen.add(a.key);
      continue;
    }
    const X = a.x - x,
      Z = a.z - z,
      Y = a.y - y;
    const color = ['9c998d', 'b9b5a3', '929fa4', '687983', 'b6b39c'][
      Math.floor(earth.hash(a.x, a.z, 1) * 5)
    ];
    const wall = colour(
      a.kind === 1 ? '9cb0bb' : a.kind === 4 ? 'a5a7a3' : color,
      a.kind === 4 ? 0 : a.kind === 1 ? 2 : a.h > 43 ? 3 : 1
    );
    const top = Y + a.h;
    if (a.kind === 3) {
      b.box(colour('405464', 3), X, top - 3, Z, a.w, 6, a.d).box(
        'c7c2ac',
        X,
        top,
        Z,
        a.w + 2,
        1,
        a.d + 2
      );
      b.box('e3ddca', X, top - 5.9, Z, a.w + 2, 0.25, a.d + 2);
      for (let s of [-1, 1]) {
        b.rod('a9aa9d', [X + 7 * s, top, Z - 3], [X + 7 * s, top + 6, Z - 3], 0.11, 0.064, 6);
        b.box('344958', X + 7 * s, top + 4.35, Z - 3, 2.64, 0.68, 0.47);
      }
      b.rod('d3d0bf', [X, top, Z], [X, top + 11, Z], 0.36);
      continue;
    }
    b.box(wall, X, Y + a.h * 0.5, Z, a.w, a.h, a.d);
    b.box('787f83', X, top + 0.24, Z, a.w + 0.54, 0.6, a.d + 0.54);
    if (a.kind === 4) {
      b.box('445260', X - a.w / 2, Y + 8, Z, 1, 16, a.d - 10);
      for (let i = -3; i <= 3; i++) b.box('818d96', X - a.w / 2 - 0.6, Y + 8, Z + i * 10, 0.5, 16, 0.3);
      for (let s of [-1, 1])
        b.box('9da9ae', X, top + 2, Z + s * a.d * 0.25, a.w + 3, 1, a.d * 0.51, s * 0.092);
    } else if (a.kind === 1) {
      if (a.w > 50)
        for (let j = -a.d / 2 + 17; j < a.d / 2; j += 42) {
          const gate = X - a.w / 2;
          b.box(colour('dadcd8', 2), gate - 9, Y + 5.35, Z + j, 18, 3.5, 3.44);
          b.box('6e7d85', gate - 9, Y + 7.13, Z + j, 18, 0.32, 3.6);
          b.box('34414b', gate - 18, Y + 5.32, Z + j, 1.26, 3.88, 3.9);
          b.rod('747e82', [gate - 15, Y, Z + j], [gate - 15, Y + 3.6, Z + j], 0.41, 0.41, 7);
        }
    } else if (a.kind === 0) {
      const style = earth.hash(a.x, a.z, 133);
      if (a.h > 22) {
        b.box('69777f', X, top + 1.1, Z, a.w * 0.4, 2, a.d * 0.4);
        if (a.h > 58) {
          b.box('a4a59e', X, top + 2.64, Z, a.w * 0.24, 1.44, a.d * 0.22);
          if (style > 0.58) b.box('98a0a4', X, top + 6.92, Z, 0.35, 8, 0.34);
        }
      } else if (style > 0.42) {
        const roof = ['915542', '6c6463', '535762', '7d4332', '565764'][
          Math.floor(earth.hash(a.x, a.z, 32) * 5)
        ];
        for (let s of [-1, 1])
          b.box(
            roof,
            X,
            top + 0.61 + a.d * 0.031,
            Z + s * a.d * 0.25,
            a.w + 1.05,
            0.29,
            a.d * 0.527,
            s * 0.129
          );
      }
    }
  }
  data.structures = b.mesh(root, GFX.city);
  if (data.structures) {
    data.structures.layers.enable(6);
    localDirty = true;
  }
  if (airport) {
    if (data.lamps) freeTree(data.lamps);
    data.lamps = lightDots(
      root,
      earth.airportLights(airport).filter((l) => earth.lampIntact(airport, l, ruins))
    );
  }
}
function airportModel(a) {
  const r = new THREE.Group(),
    b = new Builder(),
    end = a.len * 0.5;
  const ground = colour('47494b', -1),
    tarmac = colour('686c6b', -1),
    white = colour('eeeade', -2),
    yellow = colour('e8ae3b', -2);
  function stripe(c, x, z, w, d, y = 0.095) {
    b.box(c, x, y, z, w, 0.02, d);
  }
  stripe(ground, 0, 0, 60, a.len, 0.036);
  stripe(ground, 151, 0, 29, a.len * 0.92, 0.038);
  stripe(tarmac, 270, 0, 234, a.len * 0.5, 0.047);
  stripe(yellow, 151, 0, 0.38, a.len * 0.9);
  for (let z of [0, -a.len * 0.451, a.len * 0.451, -a.len * 0.26, a.len * 0.26]) {
    stripe(ground, 89, z, 144, 28, 0.05);
    stripe(yellow, 94, z, 0.001 + 114, 0.35);
  }
  for (let z = -end + 145; z < end - 130; z += 60) stripe(white, 0, z, 0.97, 31);
  for (let s of [-1, 1]) {
    stripe(white, 28 * s, 0, 0.7, a.len - 12);
    for (let d of [-1, 1]) {
      for (let i = 0; i < 7; i++) stripe(white, (3 + i * 3.45) * s, d * (end - 34), 1.9, 42);
      stripe(white, 14 * s, d * (end - 312), 6, 49);
      for (let n of [165, 474, 620, 775])
        for (let i = 0; i < (n > 474 ? 2 : 3); i++)
          stripe(white, s * (10 + i * 3.2), d * (end - n), 1.82, 24);
    }
  }
  const [c, map] = canvasMap(256, 512);
  c.font = '900 300px Arial';
  c.textAlign = 'center';
  c.fillStyle = '#f5f1df';
  c.scale(0.66, 1.43);
  c.fillText('36', 195, 280);
  placard(r, map, 24, 45, 0, 0.13, end - 94, -Math.PI / 2);
  const [ctx, other] = canvasMap(256, 512);
  ctx.font = '900 300px Arial';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f5f1df';
  ctx.scale(0.66, 1.43);
  ctx.fillText('18', 195, 280);
  placard(r, other, 24, 45, 0, 0.13, -end + 94, -Math.PI / 2, 0, Math.PI);
  for (let z = -end * 0.45; z < end * 0.45; z += 110) {
    b.rod('666769', [232, 0, z], [232, 20, z], 0.35, 0.18);
    b.box('dddace', 232, 20, z, 1, 1, 6);
  }
  stripe(ground, 427, 0, 12, a.len * 0.77);
  dressAirfield(r, b, a, stripe);
  b.mesh(r, GFX.city);
  buildingBatch(r, a.objects, a.x, a.y, a.z, a);
  return r;
}
