// All distances are horizontal metres. A dispatch holds references to just
// the two airport records. It never owns scene tiles or controls the aircraft.
const journeyBands = [
  ['Short', 18000, 67000],
  ['Medium', 85000, 145000],
  ['Long', 182000, 278000],
];
function fieldName(g, a) {
  if (!a.i && !a.j) return 'Alder Inlet';
  if (!a.i && a.j === 1) return 'Cedar Sound';
  const first = [
    'Amber',
    'Ash',
    'Bell',
    'Blue',
    'Briar',
    'Brock',
    'Cape',
    'Clover',
    'Crow',
    'Drake',
    'Dusk',
    'East',
    'Emerald',
    'Fair',
    'Fir',
    'Fox',
    'Glen',
    'Grey',
    'Gold',
    'High',
    'Juniper',
    'King',
    'Lake',
    'Larch',
    'Long',
    'Maple',
    'Moss',
    'North',
    'Oak',
    'Pine',
    'Quartz',
    'Rain',
    'Raven',
    'Red',
    'Rose',
    'Silver',
    'South',
    'Spruce',
    'Stone',
    'Summit',
    'Swift',
    'West',
    'White',
    'Willow',
    'Wind',
  ];
  const last = [
    'Bluff',
    'Falls',
    'Heights',
    'Vale',
    'Lake',
    'Point',
    'Harbour',
    'Bay',
    'Crossing',
    'Ridge',
    'Haven',
    'Landing',
    'Bridge',
    'Island',
    'Hollow',
    'River',
    'Field',
    'Hills',
    'View',
    'Pass',
    'Bend',
    'Valley',
    'Park',
    'Plains',
    'Cove',
    'Port',
    'Springs',
    'Heath',
    'Grove',
    'Shore',
    'Creek',
  ];
  const pick = (list, seed) => list[Math.floor(g.hash(a.i, a.j, seed) * list.length)];
  const a1 = pick(first, 494),
    a2 = pick(last, 920);
  return a1 + ' ' + (a1 === a2 ? 'Glen' : a2);
}
function journeyChoices(g, from, recent = []) {
  const used = new Set([fieldName(g, from)]);
  return journeyBands.map(([label, min, max], index) => {
    let choice = null,
      best = Infinity;
    // On sparse stretches of ocean broaden the search until a dry airport
    // is found. Display its actual range and avoid recently visited fields.
    for (let pass = 0; pass < 5 && !choice; pass++) {
      const range = max + pass * 72000;
      const r = Math.ceil(range / g.spacing) + 1;
      for (let i = from.i - r; i <= from.i + r; i++)
        for (let j = from.j - r; j <= from.j + r; j++) {
          if (i === from.i && j === from.j) continue;
          const to = g.airport(i, j);
          if (!to.long || to.y <= 6 || to.y > 1550) continue;
          const dx = to.x - from.x,
            dz = to.z - from.z,
            length = Math.hypot(dx, dz);
          if (length < min || length > range || g.land(to.x, to.z) < 2) continue;
          const name = fieldName(g, to);
          if (used.has(name)) continue;
          let score =
            length / max + 0.29 * g.hash(i, j, 223) + (0.31 * Math.abs(dx)) / length + to.y / 4600;
          const old = recent.lastIndexOf(i + ',' + j);
          if (old >= 0) score += 5 + old;
          if (score >= best) continue;
          best = score;
          choice = {
            from,
            to,
            label,
            length,
            name,
            startDistance: Math.hypot(dx, Math.abs(dz) + 1590),
            departure: fieldName(g, from),
          };
        }
    }
    if (!choice) throw Error('No airport found in this region.');
    used.add(choice.name);
    return choice;
  });
}
class Journey {
  constructor(pair, f) {
    Object.assign(this, pair);
    this.trackLength = this.stopped = this.duration = this.airborne = 0;
    this.done = this.landed = this.departed = false;
    const south = this.to.z > this.from.z;
    f.pos.set(this.from.x, this.from.y + f.p.gear, this.from.z + (south ? -1590 : 1590));
    f.q.setFromAxisAngle(new V(0, 1, 0), south ? Math.PI : 0);
    f.axes();
    f.route = this;
    this.lastX = f.pos.x;
    this.lastZ = f.pos.z;
  }
  remaining(pos) {
    return Math.hypot(this.to.x - pos.x, this.to.z - pos.z);
  }
  onStrip(pos) {
    return Math.abs(pos.x - this.to.x) <= 30 && Math.abs(pos.z - this.to.z) <= this.to.len * 0.5;
  }
  track(f, h, wasGrounded) {
    if (this.done || f.ended) return;
    const { pos } = f;
    this.duration += h;
    this.trackLength += Math.hypot(pos.x - this.lastX, pos.z - this.lastZ);
    this.lastX = pos.x;
    this.lastZ = pos.z;
    if (!f.ground) {
      this.airborne += h;
      if (this.airborne > 0.5 && f.clearance > 2) this.departed = true;
      this.landed = false;
    } else {
      if (!wasGrounded)
        this.landed = this.departed && this.airborne > 0.5 && this.onStrip(pos) && f.gear >= 0.97;
      this.airborne = 0;
      if (!this.onStrip(pos)) this.landed = false;
    }
    this.stopped =
      this.landed && f.groundSpeed < 0.0001 && f.vel.lengthSq() < 1e-8 ? this.stopped + h : 0;
    this.done = this.stopped >= 1;
  }
}
