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
// Four distinct departures per distance band. Preserve the original featured
// flight, then favour different bearings so the list covers more of the map.
const perBand = 4;
const airportKey = (a) => a.i + ',' + a.j;
function journeyChoices(g, from, recent = []) {
  const used = new Set([fieldName(g, from)]);
  const offers = [];
  for (const [label, min, max] of journeyBands) {
    const pool = [],
      names = new Set();
    let scanned = 0;
    for (let pass = 0; pass < 6 && names.size < perBand; pass++) {
      const range = max + pass * 72000,
        r = Math.ceil(range / g.spacing) + 1;
      for (let i = from.i - r; i <= from.i + r; i++)
        for (let j = from.j - r; j <= from.j + r; j++) {
          const to = g.airport(i, j);
          if (!to.long || to.y <= 6 || to.y > 1550) continue;
          const dx = to.x - from.x,
            dz = to.z - from.z,
            length = Math.hypot(dx, dz);
          if (length < min || length <= scanned || length > range) continue;
          const name = fieldName(g, to);
          if (used.has(name)) continue;
          names.add(name);
          const old = recent.lastIndexOf(airportKey(to));
          const score =
            length / max +
            0.29 * g.hash(i, j, 223) +
            (0.31 * Math.abs(dx)) / length +
            to.y / 4600 +
            (old < 0 ? 0 : 5 + old);
          pool.push({
            to,
            name,
            length,
            score,
            bearing: Math.atan2(dx, -dz),
            startDistance: Math.hypot(dx, Math.abs(dz) + 1590),
          });
        }
      scanned = range;
    }
    if (names.size < perBand) throw Error('Too few runways in this region.');
    const chosen = [];
    for (let k = 0; k < perBand; k++) {
      const cost = (p) =>
        p.score +
        chosen.reduce((n, a) => n + 0.63 * Math.pow((1 + Math.cos(p.bearing - a.bearing)) * 0.5, 6), 0);
      pool.sort((a, b) => cost(a) - cost(b));
      let candidate = pool.shift();
      while (used.has(candidate.name)) candidate = pool.shift();
      chosen.push(candidate);
      used.add(candidate.name);
    }
    for (const candidate of chosen) {
      const { score, ...fields } = candidate;
      offers.push({ ...fields, from, label, departure: fieldName(g, from) });
    }
  }
  return offers;
}

// The pilot log is independent of settings and is opened only in transport mode.
const ranks = [
  [0, 'Rookie', 'Everyday travellers'],
  [2000, 'First Officer', 'Pro athletes'],
  [5000, 'Captain', 'Touring musicians'],
  [10000, 'Senior Captain', 'Film stars'],
  [18000, 'Chief Pilot', 'Ambassadors'],
  [30000, 'Elite Pilot', 'Prime ministers'],
  [50000, 'Expert Pilot', 'Presidents & royalty'],
];
function rankAt(xp) {
  let tier = 0;
  while (tier + 1 < ranks.length && xp >= ranks[tier + 1][0]) tier++;
  const [min, title, group] = ranks[tier],
    next = ranks[tier + 1];
  return {
    tier,
    level: tier + 1,
    min,
    title,
    group,
    next: next?.[0],
    progress: next ? clamp((xp - min) / (next[0] - min)) : 1,
  };
}
const pilotKey = 'endless.pilot.career.1';
function blankCareer() {
  return { xp: 0, legs: 0, metres: 0, people: 0, visited: [], log: [] };
}
function readPilot(store) {
  const current = JSON.parse(store.getItem(pilotKey));
  if (!current) return blankCareer();
  if (
    ![current.xp, current.legs, current.metres, current.people].every(
      (v) => Number.isSafeInteger(v) && v >= 0
    ) ||
    !Array.isArray(current.visited) ||
    !current.visited.every((key) => typeof key === 'string') ||
    !Array.isArray(current.log) ||
    current.log.length > 12 ||
    !current.log.every(
      (entry) =>
        entry &&
        [entry.from, entry.to, entry.party].every((label) => typeof label === 'string') &&
        [entry.count, entry.distance, entry.earned].every((v) => Number.isSafeInteger(v) && v >= 0)
    )
  )
    throw Error('Invalid log');
  return current;
}
class PilotLog {
  constructor(store) {
    this.data = blankCareer();
    try {
      this.store = store === undefined ? window.localStorage : store;
      this.data = readPilot(this.store);
    } catch {
      this.store = null;
    }
  }
  refresh() {
    if (!this.store) return;
    try {
      const current = readPilot(this.store);
      if (current.legs >= this.data.legs) this.data = current;
    } catch {
      this.store = null;
    }
  }
  contracts(offers) {
    this.refresh();
    const { xp, legs, visited } = this.data;
    const tier = rankAt(xp).tier;
    return offers.map((p, i) => {
      const choice = (i + legs) % 3;
      const kind = [
        'travel',
        'team',
        'band',
        'film',
        'envoy',
        'premier',
        ['president', 'king', 'queen'][choice],
      ][tier];
      const names = {
        travel: ['Holidaymakers', 'Commuters', 'Sightseers'][choice],
        team: ['Basketball team', 'Football team', 'Track team'][choice],
        band: 'Touring band',
        film: 'Film cast',
        envoy: 'Ambassador & staff',
        premier: 'Prime minister & staff',
        president: 'President & staff',
        king: 'King & royal guard',
        queen: 'Queen & royal guard',
      };
      const bonus = visited.includes(airportKey(p.to)) ? 0 : 500;
      return {
        ...p,
        tier,
        kind,
        party: names[kind],
        count: tier < 3 ? 6 + (i % 3) : 5 + (i % 2),
        bonus,
        reward: 1000 + Math.round(p.startDistance / 2000) * 50 + bonus,
        number: 100 + Math.floor(earth.hash(p.to.i, p.to.j, 611) * 900),
      };
    });
  }
  settle(f) {
    const r = f?.route;
    if (!r?.done || f.ended || !r.reward || f.id !== 1 || !f.ground || !r.landed || r.stopped < 1)
      return null;
    if (r.receipt) return r.receipt;
    this.refresh();
    const d = this.data,
      before = rankAt(d.xp),
      key = airportKey(r.to);
    const bonus = d.visited.includes(key) ? 0 : 500;
    const earned = r.reward - r.bonus + bonus,
      distance = Math.round(r.trackLength);
    if (bonus) d.visited.push(key);
    d.xp += earned;
    d.legs++;
    d.metres += distance;
    d.people += r.count;
    d.log.unshift({ from: r.departure, to: r.name, party: r.party, count: r.count, distance, earned });
    d.log.length = Math.min(d.log.length, 12);
    r.receipt = { before, after: rankAt(d.xp), earned, bonus, xp: d.xp };
    if (this.store)
      try {
        this.store.setItem(pilotKey, JSON.stringify(d));
      } catch {
        this.store = null;
      }
    return r.receipt;
  }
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
