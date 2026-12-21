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
function buildings(root, boxes, x, y, z, b) {
  for (let a of boxes) {
    const X = a.x - x,
      Z = a.z - z,
      Y = a.y - y;
    const color = ['9c998d', 'b9b5a3', '929fa4', '687983', 'b6b39c'][
      Math.floor(earth.hash(a.x, a.z, 1) * 5)
    ];
    const wall = colour(
      a.kind === 1 ? '9cb0bb' : a.kind === 4 ? 'a5a7a3' : color,
      a.kind === 4 ? 0 : 1
    );
    const top = Y + a.h;
    if (a.kind === 3) {
      b.box('344657', X, top - 3, Z, a.w, 6, a.d).box('c7c2ac', X, top, Z, a.w + 2, 1, a.d + 2);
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
      for (let j = -a.d / 2 + 12; j < a.d / 2; j += 30)
        b.box('dadcd8', X - a.w * 0.51, Y + 5, Z + j, 15, 4, 4);
    } else if (a.h > 22) b.box('69777f', X, top + 1.1, Z, a.w * 0.4, 2, a.d * 0.4);
  }
}
function airportModel(a) {
  const r = new THREE.Group(),
    b = new Builder(),
    dots = [],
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
    for (let m = -1; m <= 1; m += 2)
      for (let x = 42; x < 151; x += 14) dots.push([x, 0.28, z + 13 * m, '5cbcff']);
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
      for (let x = 1; x <= 30; x += 3)
        dots.push([s * x, 0.3, d * (end - 3), d > 0 ? '69ffe6' : 'ff6d47']);
    }
    for (let z = -end; z <= end; z += 42) dots.push([29.55 * s, 0.28, z, 'ffe3a2']);
    for (let z = -end * 0.9; z < end * 0.9; z += 38) dots.push([151 + s * 14, 0.29, z, '4799ff']);
  }
  // Approach bars and centreline lights on the long strips.
  if (a.long)
    for (const s of [-1, 1]) {
      for (let j = 1; j <= 15; j++) {
        const z = s * (end + j * 30);
        const hh = Math.max(0, earth.height(a.x, a.z + z) - a.y) + 0.4;
        for (let dx of j % 5 === 0 ? [-15, -10, -5, 0, 5, 10, 15] : [-2, 0, 2])
          dots.push([dx, hh, z, 'ffe3b2']);
      }
      for (let z = 24; z < end - 20; z += 30)
        dots.push([0, 0.174, s * z, z > end - 460 ? 'ff7765' : 'fffcea']);
      dots.push([294, 62, -a.len * 0.062, 'ff4c39']);
      for (let j = 0; j < 5; j++) dots.push([272, 16, s * (a.len * 0.106 + 101 * j), 'ffe7b9']);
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
    dots.push([231, 20, z, 'ffe3a5']);
  }
  stripe(ground, 427, 0, 12, a.len * 0.77);
  buildings(r, a.objects, a.x, a.y, a.z, b);
  b.mesh(r, GFX.city);
  lightDots(r, dots);
  return r;
}
