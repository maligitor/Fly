'use strict';
const $ = (q) => document.querySelector(q),
  all = (q) => document.querySelectorAll(q);
const icon = (id, cls = '') => '<svg class="' + cls + '"><use href="#' + id + '"/></svg>';
const isTouch = () => navigator.maxTouchPoints > 0 || matchMedia('(pointer:coarse)').matches;
const storageKey = 'endless.pilot.settings.1';
const cfg = {
  quality: -1,
  sensitivity: 0.82,
  camera: 1,
  invert: false,
  invertCam: false,
  touch: 0,
  volume: 0.69,
  engine: 0.86,
  environment: 0.84,
  mute: false,
  hour: 15.5,
  cycle: 1,
  weather: 0,
  turb: true,
  motion: !matchMedia('(prefers-reduced-motion: reduce)').matches,
};
try {
  let saved = JSON.parse(localStorage.getItem(storageKey));
  if (saved) for (const k of Object.keys(cfg)) if (typeof saved[k] === typeof cfg[k]) cfg[k] = saved[k];
} catch {}
function persist() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(cfg));
  } catch {}
  $('#soundIcon').setAttribute('href', cfg.mute ? '#muted' : '#vol');
  $('[data-action=mute]').setAttribute('aria-label', cfg.mute ? 'Enable audio' : 'Mute audio');
}
const audio = new SoundStage(),
  menuAt = vec(3690, 1640, 4180),
  canvas = $('#world'),
  keys = new Set();
let state = 'loading',
  base = 'home',
  tab = 0,
  selected = 0,
  airframe = null,
  deck = null,
  flight = null,
  hours = cfg.hour,
  wet = 0.04,
  clouds = 0.32;
let dispatch = null,
  options = [],
  recent = [],
  effects = null,
  crashStart = 0;
let stickX = 0,
  stickY = 0,
  brake = false,
  firing = false,
  drag = null,
  inside = true,
  viewChange = 0,
  desiredView = true;
let orbit = 0,
  tilt = 0,
  freeX = 0,
  freeY = 0,
  lastLook = 0,
  still = 0,
  elapsed = 0,
  loading = false,
  sceneReady = false;
let last = 0,
  sampleTime = 0,
  samples = 0,
  environmentT = 0,
  lost = false;
const controls = { pitch: 0, roll: 0, power: 0, brake: false, fire: false },
  env = { weather: 0, turb: true };
const direction = vec(),
  aim = vec(),
  anchor = vec(),
  adjust = vec(),
  lagQuat = new Q(),
  followQuat = new Q(),
  lookQuat = new Q();
const euler = new THREE.Euler(0, 0, 0, 'YXZ');

function progress(x, title) {
  const percent = Math.round(clamp(x) * 100);
  $('#rail i').style.width = percent + '%';
  $('#percent').textContent = percent + '%';
  $('#stage').textContent = title;
}
window.addEventListener('error', (e) => {
  if (!lost && loading) failure(e.error || Error('Unable to load a game file. Extract the ZIP first.'));
});
function failure(e) {
  console.error(e);
  state = 'error';
  audio.hush();
  lost = true;
  $('#load').hidden = false;
  $('#load').classList.remove('out');
  $('#stage').textContent = e.message || 'Unable to load the flight.';
  $('#percent').textContent = '';
  $('#retry').hidden = false;
}
const delay = (t) => new Promise((r) => setTimeout(r, t));
function release() {
  keys.clear();
  stickX = stickY = 0;
  brake = firing = false;
  if (flight) flight.trigger = false;
  $('#fire').classList.remove('active');
  drag = null;
  $('#stick i').style.transform = 'none';
  $('#brake').classList.remove('active');
}
function display(name) {
  state = name;
  release();
  $('#modes').hidden = name !== 'modes';
  $('#routes').hidden = name !== 'routes' && name !== 'log';
  $('#routes').inert = name === 'log';
  $('#unloading').hidden = name !== 'unloading';
  $('#nav').hidden = name !== 'flight' || !flight?.route;
  $('#homeScreen').hidden = name !== 'home';
  $('#hangar').hidden = name !== 'hangar';
  $('#instruments').hidden = name !== 'flight';
  $('#overlay').hidden = !['pause', 'ended', 'complete', 'settings', 'controls', 'log'].includes(name);
  canvas.style.cursor = name === 'hangar' ? 'grab' : name === 'flight' ? 'crosshair' : 'default';
  if (name !== 'flight') {
    if (!['crash', 'complete', 'unloading'].includes(name)) audio.hush();
  } else {
    $('#touch').hidden = cfg.touch === 2 || (cfg.touch === 0 && !isTouch());
    $('#fire').hidden = selected !== 2;
    $('#landing').disabled = selected === 0;
    $('#landing').textContent = selected === 0 ? 'Fixed' : 'Gear';
  }
  if (name === 'pause' || name === 'ended') menuDialog(name);
  if (name === 'complete') arrival();
  if (name === 'home' || name === 'hangar' || name === 'flight') base = name;
  if (['unloading', 'routes', 'complete', 'home', 'hangar', 'flight'].includes(name))
    document.activeElement?.blur();
  last = performance.now();
}
function choose(i) {
  selected = i;
  frame = 0;
  if (airframe) freeTree(airframe.root);
  airframe = aircraft(i);
  planeScene.add(airframe.root);
  if (deck) {
    freeTree(deck.root);
    deck = null;
  }
  orbit = 0;
  tilt = 0;
  still = 0;
  all('.card').forEach((b, k) => b.setAttribute('aria-pressed', i === k));
}
function hangar() {
  display('hangar');
  choose(selected);
}
function pause() {
  if (state === 'flight') {
    base = 'pause';
    display('pause');
  }
}
function button(action, label, image, primary = false) {
  return `<button data-action="${action}" class="${primary ? 'hot' : ''}">${icon(image)}${label}${icon(primary ? 'arrow' : 'next')}</button>`;
}
function menuDialog(mode) {
  const crashed = mode === 'ended';
  let dlg = $('#dialog');
  dlg.className = 'dialog compact';
  dlg.innerHTML = `<h2>${crashed ? 'Flight ended' : 'Paused'}</h2>
 <p>${crashed ? flight.ended : planes[selected].name} &nbsp; · &nbsp; ${stamp(flight.time)} airborne</p>
 ${flight.route ? '<p class="legHint">' + flight.route.name + ' · ' + flight.route.party + '<br>Delivery reward +' + formatXP(flight.route.reward) + '</p>' : ''}
 <div class="buttons">${
   crashed
     ? flight.route
       ? button('fly', 'Retry journey', 'return', true)
       : button('fly', 'Restart flight', 'return', true) + button('select', 'Select aircraft', 'plane')
     : button('resume', 'Resume', 'plane', true) +
       button('settings', 'Settings', 'gear') +
       button('controls', 'Controls', 'pad') +
       button('fly', 'Restart flight', 'return')
 }
 ${button('home', 'Main menu', 'home')}</div>`;
}
const weatherList = ['Changing', 'Clear', 'Partly cloudy', 'Overcast', 'Fog', 'Rain', 'Storm'];
const weatherData = [
  [0.025, 0.26],
  [0, 0.028],
  [0.034, 0.41],
  [0.375, 0.819],
  [0.995, 0.672],
  [0.684, 0.857],
  [0.949, 1],
];
const sections = ['Graphics', 'Controls', 'World', 'Audio'];
function timeLabel(v) {
  const n = Math.round(v * 60);
  return String(Math.floor(n / 60) % 24).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0');
}
function label(k, v) {
  return k === 'hour' ? timeLabel(v) : Math.round(v * 100) + '%';
}
function field(k, name, options = false, min = 0, max = 1, step = 0.01) {
  let v = k === 'hour' && flight ? hours : cfg[k];
  let c = options
    ? '<select data-pref="' +
      k +
      '">' +
      options
        .map(
          (opt, i) =>
            '<option ' + (v === i ? 'selected' : '') + ' value="' + i + '">' + opt + '</option>'
        )
        .join('') +
      '</select>'
    : typeof v === 'boolean'
      ? '<input type="checkbox" data-pref="' + k + '" ' + (v ? 'checked' : '') + '>'
      : `<div class="setting"><input type="range" data-pref="${k}" min="${min}" max="${max}" value="${v}" step="${step}"><output>${label(k, v)}</output></div>`;
  return '<label>' + name + c + '</label>';
}
function settingsPage(i) {
  tab = i;
  all('.tabs button').forEach((b, n) => b.setAttribute('aria-pressed', n === i));
  const content = [
    () =>
      field(
        'quality',
        'Graphics quality',
        levels.map((l) => l.name)
      ) +
      '<p>Quality changes resolution, viewing distance, terrain, trees, clouds, water reflections, shadows and edge smoothing. Try Low for slower devices.</p>',
    () =>
      field('sensitivity', 'Flight sensitivity', false, 0.35, 1.4) +
      field('camera', 'Look sensitivity', false, 0.25, 2) +
      field('motion', 'Camera motion and lightning') +
      field('invert', 'Invert pitch') +
      field('invertCam', 'Invert vertical look') +
      field('touch', 'Touch controls', ['Automatic', 'Always on', 'Off']),
    () =>
      field('hour', 'Time of day', false, 0, 23.99, 0.05) +
      field('cycle', 'Day and night', ['Frozen', '36 min', '12 min', '2 hours']) +
      field('weather', 'Weather', weatherList) +
      field('turb', 'Turbulence') +
      '<p>Choose Clear and switch off turbulence for calm air. Weather changes gradually during flight.</p>',
    () =>
      field('volume', 'Master volume') +
      field('engine', 'Engine volume') +
      field('environment', 'Environment') +
      field('mute', 'Mute all sounds'),
  ];
  $('.fields').innerHTML = content[i]();
}
function page(which) {
  const settings = which === 'settings';
  display(which);
  const dlg = $('#dialog');
  dlg.className = 'dialog';
  dlg.innerHTML = `<header><button class="icon" data-action="back" aria-label="Back">${icon('arrow', 'back')}</button><h2>${settings ? 'Settings' : 'Controls'}</h2></header>`;
  if (settings) {
    dlg.innerHTML +=
      '<div class="tabs">' +
      sections.map((v, i) => '<button data-tab="' + i + '">' + v + '</button>').join('') +
      '</div><div class="fields"></div>';
    settingsPage(0);
  } else {
    const rows = [
      ['Nose down / up', 'W S ↑ ↓'],
      ['Bank or steer', 'A D ← →'],
      ['Throttle up / down', 'Shift Ctrl'],
      ['Landing gear', 'G'],
      ['Land / skim / brake', 'B'],
      ['Fire wing guns', 'Space'],
      ['Cockpit / chase', '1 2'],
      ['Look around', 'Drag'],
      ['Pause', 'Esc'],
    ];
    if (flight?.route)
      dlg.innerHTML +=
        '<div class="guide"><b>Passenger Transport</b> &nbsp; Fly toward the diamond. The arrow points toward the airport from your current view. On approach, the marker shows the runway and its elevation. Touch down on the marked runway and brake to a complete stop for one second to earn XP. Two red and two white approach lights indicate the target slope. The logbook in Departures shows your promotions.</div>';
    dlg.innerHTML +=
      '<div class="keys">' +
      rows
        .map(
          ([name, labels]) =>
            '<div>' +
            name +
            '<span>' +
            labels
              .split(' ')
              .map((k) => '<kbd>' + k + '</kbd>')
              .join('') +
            '</span></div>'
        )
        .join('') +
      '</div><div class="guide"><b>Takeoff</b> &nbsp; Raise the throttle to 100%. Pull back gently near 80 km/h in the biplane, 250 in the passenger plane or 210 in the jet. Ease off as the nose rises.<br><br><b>Landing</b> &nbsp; Aim for open ground. Hold B or Brake below 300 m above land to slow down, level the wings and descend. Keep holding for three seconds after touchdown to stop. Gear extends automatically.<br><br><b>Water</b> &nbsp; Fly low over open water with wings level. Hold Brake below 60 m for SKIM. Release it, add power and pull up to climb away. Full submersion ends your flight.<br><br><b>Jet</b> &nbsp; Aim with the ring. Tap or hold Space, Fire or gamepad X to fire both wing guns. Hits scorch surfaces and collapse buildings. Restart to restore the scenery.<br><br><b>Touch</b> &nbsp; Pull the left stick down to climb. Slide the orange lever for power. Drag the scenery to look around.<br><br><b>Gamepad</b> &nbsp; Steer with the left stick and look with the right. Use the triggers for power, A for brakes, B for gear, Y for camera and Start to pause.</div>';
  }
  dlg.scrollTop = 0;
}
function back() {
  if (state === 'controls' || state === 'settings') {
    if (cfg.quality !== quality) {
      reset(base, true);
      return;
    }
    display(base);
  } else if (state === 'unloading') finishArrival();
  else if (state === 'log') display('routes');
  else if (state === 'modes') display('home');
  else if (state === 'routes' || state === 'hangar') {
    dispatch = null;
    choose(0);
    display('modes');
  } else if (state === 'complete' || state === 'ended') reset('home');
  else if (state === 'pause') display('flight');
  else if (state === 'flight') pause();
}
function cameraToggle(first) {
  desiredView = first;
  viewChange = desiredView === inside ? 0 : 1;
  freeX = freeY = 0;
}
async function action(a) {
  if (a === 'retry') {
    location.reload();
    return;
  }
  if (loading || state === 'crash') return;
  switch (a) {
    case 'home':
      reset('home');
      break;
    case 'modes':
      display('modes');
      break;
    case 'transport':
      recent = [];
      showRoutes(earth.airport(0, 0));
      break;
    case 'continue': {
      const r = flight.route;
      recent.push(r.from.i + ',' + r.from.j);
      recent = recent.slice(-8);
      showRoutes(r.to, true);
      break;
    }
    case 'short':
    case 'medium':
    case 'long':
      showBand(['short', 'medium', 'long'].indexOf(a));
      break;
    case 'log':
    case 'history':
      openLog(a === 'history');
      break;
    case 'skip':
      finishArrival();
      break;
    case 'replay':
      beginArrival();
      break;
    case 'launch':
      if (state !== 'routes') return;
      dispatch = options[routeIndex];
      audio.start();
      reset('flight');
      break;
    case 'select':
      dispatch = null;
      if (flight) reset('hangar');
      else hangar();
      break;
    case 'fly':
      audio.start();
      reset('flight');
      break;
    case 'resume':
      audio.start();
      display('flight');
      break;
    case 'controls':
    case 'settings':
      page(a);
      break;
    case 'pause':
      pause();
      break;
    case 'camera':
      cameraToggle(!desiredView);
      break;
    case 'gear-toggle':
      flight?.toggleGear();
      break;
    case 'back':
      back();
      break;
    case 'mute':
      cfg.mute = !cfg.mute;
      persist();
      break;
    case 'full':
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else await document.documentElement.requestFullscreen();
      } catch {}
      break;
  }
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || b.disabled) return;
  if (b.hasAttribute('data-action')) action(b.dataset.action);
  if (b.hasAttribute('data-trip') && !loading) selectRoute(+b.dataset.trip);
  if (b.hasAttribute('data-choose')) choose(+b.dataset.choose);
  if (b.hasAttribute('data-tab')) settingsPage(+b.dataset.tab);
});
document.addEventListener('input', (e) => {
  let a = e.target,
    k = a.dataset.pref;
  if (!k) return;
  cfg[k] = a.type === 'checkbox' ? a.checked : Number(a.value);
  if (k === 'hour') hours = cfg.hour;
  if (a.type === 'range') a.nextElementSibling.textContent = label(k, cfg[k]);
  persist();
});
const boundCodes =
  'KeyW KeyS KeyA KeyD KeyG KeyB Space ShiftLeft ShiftRight ControlLeft ControlRight ArrowUp ArrowDown ArrowLeft ArrowRight Digit1 Digit2 Numpad1 Numpad2 Escape'.split(
    ' '
  );
window.addEventListener('keydown', (e) => {
  if (loading || !boundCodes.includes(e.code) || e.metaKey) return;
  if (e.code === 'Escape') {
    e.preventDefault();
    if (!e.repeat) back();
    return;
  }
  if (state === 'routes' && e.code.startsWith('Arrow')) {
    e.preventDefault();
    const band = Math.floor(routeIndex / perBand);
    if (e.code === 'ArrowLeft' || e.code === 'ArrowRight')
      showBand((band + (e.code === 'ArrowLeft' ? 2 : 1)) % 3);
    else
      selectRoute(band * perBand + ((routeIndex + (e.code === 'ArrowUp' ? perBand - 1 : 1)) % perBand));
    $('[data-action=launch]').focus({ preventScroll: true });
    return;
  }
  if (state === 'unloading' && e.code === 'Space') {
    e.preventDefault();
    if (!e.repeat) finishArrival();
    return;
  }
  if (state === 'hangar' && e.code.startsWith('Arrow')) {
    e.preventDefault();
    choose((selected + (e.code === 'ArrowLeft' ? 2 : 1)) % 3);
    return;
  }
  if (state !== 'flight') return;
  e.preventDefault();
  keys.add(e.code);
  if (e.repeat) return;
  if (e.code === 'Space' && flight.id === 2) flight.trigger = true;
  if (e.code === 'KeyG') flight.toggleGear();
  if (e.code === 'Digit1' || e.code === 'Numpad1') cameraToggle(true);
  if (e.code === 'Digit2' || e.code === 'Numpad2') cameraToggle(false);
});
window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
  if (state === 'flight' && boundCodes.includes(e.code)) e.preventDefault();
});
window.addEventListener('blur', () => {
  release();
  pause();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pause();
  else if (state === 'crash') crashStart = performance.now() - effects.time * 1000;
  last = performance.now();
});
document.addEventListener('contextmenu', (e) => {
  if (['hangar', 'flight'].includes(state)) e.preventDefault();
});
function held(node, begin, move, end) {
  let ptr = null;
  node.addEventListener('pointerdown', (e) => {
    if (ptr !== null || e.button !== 0) return;
    e.preventDefault();
    node.setPointerCapture(e.pointerId);
    ptr = e.pointerId;
    begin(e);
  });
  node.addEventListener('pointermove', (e) => {
    if (ptr === e.pointerId) move(e);
  });
  const up = (e) => {
    if (ptr === e.pointerId) {
      ptr = null;
      end(e);
    }
  };
  for (let evt of ['pointerup', 'pointercancel', 'lostpointercapture']) node.addEventListener(evt, up);
}
function stick(e) {
  let r = $('#stick').getBoundingClientRect(),
    x = (e.clientX - r.left - r.width / 2) / (0.37 * r.width),
    y = (e.clientY - r.top - r.height / 2) / (0.37 * r.height);
  const a = Math.max(1, Math.hypot(x, y));
  stickX = x / a;
  stickY = y / a;
  $('#stick i').style.transform = 'translate(' + stickX * 89 + '%,' + stickY * 89 + '%)';
}
held($('#stick'), stick, stick, () => {
  stickX = stickY = 0;
  $('#stick i').style.transform = 'none';
});
function lever(e) {
  if (!flight) return;
  const r = $('#thrust').getBoundingClientRect();
  flight.throttle = clamp((r.bottom - e.clientY - 7) / (r.height - 14));
}
held($('#thrust'), lever, lever, () => {});
held(
  $('#fire'),
  () => {
    if (state !== 'flight' || flight.id !== 2) return;
    firing = flight.trigger = true;
    $('#fire').classList.add('active');
  },
  () => {},
  () => {
    firing = false;
    $('#fire').classList.remove('active');
  }
);
held(
  $('#brake'),
  () => {
    brake = true;
    $('#brake').classList.add('active');
  },
  () => {},
  () => {
    brake = false;
    $('#brake').classList.remove('active');
  }
);
held(
  canvas,
  (e) => {
    if (state !== 'flight' && state !== 'hangar') return;
    drag = { x: e.clientX, y: e.clientY };
    canvas.style.cursor = 'grabbing';
  },
  (e) => {
    if (!drag) return;
    let dx = (e.clientX - drag.x) * cfg.camera * 0.006,
      dy = (e.clientY - drag.y) * cfg.camera * 0.006 * (cfg.invertCam ? -1 : 1);
    drag.x = e.clientX;
    drag.y = e.clientY;
    if (state === 'hangar') {
      orbit += dx;
      tilt = clamp(tilt + dy, -1.25, 1.18);
      still = 0;
    } else if (state === 'flight') {
      freeX -= dx;
      freeY -= dy;
      lastLook = elapsed;
    }
  },
  () => {
    drag = null;
    lastLook = elapsed;
    canvas.style.cursor = state === 'hangar' ? 'grab' : 'crosshair';
  }
);
function gamepad() {
  try {
    return Array.from(navigator.getGamepads?.() || []).find(Boolean);
  } catch {
    return null;
  }
}
let previousButtons = [];
function getControls(dt) {
  const key = (a, b) => Number(keys.has(a) || keys.has(b));
  let pitch = key('ArrowDown', 'KeyS') - key('ArrowUp', 'KeyW') + stickY;
  let roll = key('ArrowRight', 'KeyD') - key('ArrowLeft', 'KeyA') + stickX;
  let power = key('ShiftLeft', 'ShiftRight') - key('ControlLeft', 'ControlRight'),
    shooting = keys.has('Space') || firing,
    braking = keys.has('KeyB') || brake;
  const pad = gamepad();
  if (pad) {
    const axis = (i) => {
      let v = pad.axes[i] || 0;
      return Math.sign(v) * clamp((Math.abs(v) - 0.12) / 0.88);
    };
    const down = (i) => pad.buttons[i]?.pressed;
    pitch += axis(1);
    roll += axis(0);
    braking ||= down(0);
    shooting ||= down(2);
    power += (pad.buttons[7]?.value || 0) - (pad.buttons[6]?.value || 0);
    if (down(1) && !previousButtons[1]) flight.toggleGear();
    if (down(3) && !previousButtons[3]) cameraToggle(!desiredView);
    if (down(9) && !previousButtons[9]) pause();
    previousButtons = pad.buttons.map((b) => b.pressed);
    if (pad.mapping === 'standard' && (axis(2) || axis(3))) {
      freeX -= axis(2) * dt * cfg.camera * 2;
      freeY -= axis(3) * dt * cfg.camera * 2 * (cfg.invertCam ? -1 : 1);
      lastLook = elapsed;
    }
  }
  controls.pitch = clamp(pitch * cfg.sensitivity, -1, 1) * (cfg.invert ? -1 : 1);
  controls.roll = clamp(roll * cfg.sensitivity, -1, 1);
  controls.power = clamp(power, -1, 1);
  controls.brake = !!braking;
  controls.fire = flight.id === 2 && !!shooting;
  return controls;
}
function wx(initial, dt) {
  const t = environmentT;
  const track = [2, 2, 1, 2, 3, 5, 3, 4, 1, 1, 2, 6, 2];
  const a = t / 134;
  let arr = weatherData[cfg.weather || track[Math.floor(a) % track.length]],
    next = cfg.weather ? arr : weatherData[track[(Math.floor(a) + 1) % track.length]];
  const f = earth.smooth(0.33, 1, a % 1);
  let w = mix(arr[0], next[0], f),
    c = mix(arr[1], next[1], f);
  wet = initial ? w : approach(wet, w, 0.188, dt);
  clouds = initial ? c : approach(clouds, c, 0.184, dt);
  env.weather = wet;
  env.turb = cfg.turb;
  const precipitation = cfg.weather === 4 ? 0 : clamp((wet - 0.395) * 1.93);
  return precipitation;
}
function readouts() {
  const f = flight;
  $('#external').hidden = inside;
  if (!inside) {
    $('#airspeed').textContent = Math.round(f.speed * 3.6).toLocaleString('en-US');
    $('#altitude').textContent = Math.round(f.pos.y).toLocaleString('en-US');
    $('#duration').textContent = stamp(f.time);
  }
  if (f.route) navigation(f);
  const percent = Math.round(f.throttle * 100) + '%';
  $('#power i').style.width = percent;
  $('#pct').textContent = percent;
  $('#gearState').textContent =
    selected === 0
      ? 'FIXED'
      : f.gear === 1
        ? 'DOWN'
        : f.gear === 0
          ? 'UP'
          : f.targetGear
            ? 'EXT'
            : 'RET';
  $('#gearState').style.color = f.gear === 1 ? '#a5fac3' : '#ffd195';
  $('#brakeState').hidden = !f.braking;
  if (f.braking) $('#brakeState').textContent = f.skimming ? 'SKIM' : f.assisting ? 'LAND' : 'BRK';
  // Project the wing guns’ convergence point into either camera. Free look never steers the jet cannon.
  const sight = $('#sight');
  if (f.id === 2) {
    const range = wingGun.range;
    aim.copy(anchor).addScaledVector(f.forward, range);
    aim.y +=
      f.spring + f.gunOffset() - 4.905 * ((range + wingGun.z) / (ROUND_SPEED + f.groundSpeed)) ** 2;
    aim.project(cam);
    sight.toggleAttribute(
      'hidden',
      aim.z > 1 || aim.z < 0 || Math.abs(aim.x) > 0.97 || Math.abs(aim.y) > 0.94
    );
    sight.style.left = 50 + 50 * aim.x + '%';
    sight.style.top = 50 - 50 * aim.y + '%';
    sight.classList.toggle('hot', f.nextShot - f.clock > 0.1);
  } else sight.setAttribute('hidden', '');
  if (!$('#touch').hidden) {
    $('#thrust i').style.height = percent;
    $('#thrust b').style.bottom = 'calc(' + percent + ' - ' + 14 * f.throttle + 'px)';
    $('#landing').classList.toggle('active', !!f.targetGear && selected !== 0);
  }
}
function menuDraw(dt, selecting) {
  const portrait = innerHeight > innerWidth,
    aspect = innerWidth / innerHeight;
  const p = planes[selected],
    t = elapsed;
  cam.fov = portrait ? 63 : 48;
  const span = selecting ? Math.max(p.span, p.length) : p.span;
  const h = 2 * Math.tan(cam.fov * rad * 0.5),
    heightScale = selecting ? 0.6 : 0.549;
  let dist = span / (h * Math.min(aspect * (portrait ? 0.86 : heightScale), selecting ? 0.88 : 1.08));
  const choosing = state === 'routes' || state === 'log' || state === 'modes';
  if (choosing && !selecting) dist *= portrait ? 1.19 : selected === 1 ? 1.38 : 1.18;
  if (selecting) dist *= selected === 2 ? 1.04 : 1.08;
  const target = anchor.copy(menuAt).sub(origin);
  target.z += Math.sin(t * 0.097) * 248;
  target.x += Math.sin(t * 0.083) * 187;
  target.y += Math.sin(t * 0.151) * 42;
  airframe.root.position.copy(target);
  if (selecting) {
    still += dt;
    if (!drag && still > 3.5) orbit += 0.066 * dt;
    airframe.root.rotation.set(-0.193 + tilt, Math.PI - 0.84 + orbit, -0.025, 'XYZ');
  } else {
    airframe.root.rotation.set(
      0.093 + 0.026 * Math.sin(t * 0.61),
      Math.PI - 0.804 + 0.066 * Math.sin(t * 0.21),
      0.158 + 0.083 * Math.sin(t * 0.44),
      'YXZ'
    );
  }
  airframe.animate(dt, null, selecting);
  cam.position.copy(target).add(adjust.set(0, dist * (selecting ? 0.069 : 0.101), dist));
  let ax = selecting ? 0 : portrait ? 0 : -0.166,
    ay = selecting ? 0.071 : portrait ? -0.027 : 0.005;
  if (choosing && !selecting) {
    ax = portrait ? 0 : -0.213;
    ay = portrait ? 0.18 : 0.012;
  }
  if (state === 'routes' || state === 'log') {
    ax = portrait ? 0 : -0.21;
    ay = portrait ? 0.34 : 0.084;
  }
  cam.setViewOffset(
    innerWidth,
    innerHeight,
    ax * innerWidth,
    ay * innerHeight,
    innerWidth,
    innerHeight
  );
  cam.lookAt(target);
  lighting(selecting ? 15.87 : 17.46, 0, t, cam.position.y, selecting ? 0.269 : 0.34);
  U.beamPower = 0;
  U.fade = 1;
  render(target, span, false, airframe, true);
}
function flightDraw(dt, init = false) {
  const f = flight,
    p = f.p;
  streamer.syncRuins(f.ruins);
  streamer.plan(f.pos);
  streamer.pump();
  anchor.copy(f.pos).sub(origin);
  anchor.y -= f.spring;
  airframe.root.position.copy(anchor);
  airframe.root.quaternion.copy(f.q);
  // Pivot on the main axle. The taildragger raises its tail as it gathers speed.
  const weight = earth.height(f.pos.x, f.pos.z) > 0 ? 1 - earth.smooth(0.01, 1.3, f.clearance) : 0;
  const stand = selected === 0 ? 0.199 * (1 - earth.smooth(2, 19, f.speed)) * weight : 0;
  airframe.root.rotateX(stand);
  const axle = selected === 0 ? -1.12 : selected === 1 ? 2.31 : 0.82;
  airframe.root.position.y +=
    weight * (axle * Math.sin(f.pitch + stand) - (p.gear - p.wheel) * (1 - Math.cos(f.pitch + stand)));
  airframe.animate(dt, f);
  deck.root.position.copy(anchor).add(adjust.set(...p.eye).applyQuaternion(f.q));
  deck.root.quaternion.copy(f.q);
  deck.animate(dt, f);
  if (viewChange > 0) {
    viewChange = Math.max(0, viewChange - dt * 4.45);
    if (viewChange < 0.5) inside = desiredView;
  }
  // Keep the camera above the surface during a partial immersion.
  if (f.overWater && deck.root.position.y < 0.38 && inside) {
    inside = desiredView = false;
    viewChange = 0;
    lagQuat.copy(f.q);
  }
  const a = innerWidth / innerHeight;
  cam.clearViewOffset();
  cam.aspect = a;
  if (!inside && Math.abs(freeX) > Math.PI) freeX = Math.atan2(Math.sin(freeX), Math.cos(freeX));
  if (!drag && elapsed - lastLook > 1.32) {
    freeX = approach(freeX, 0, 3.48, dt);
    freeY = approach(freeY, 0, 3.48, dt);
  }
  freeY = clamp(freeY, inside ? -0.56 : -1.17, inside ? 0.79 : 1.23);
  if (inside) {
    freeX = clamp(freeX, -1.33, 1.33);
    deck.update(f);
    cam.fov = a < 1 ? clamp(74 / a, 84, 113) : 68;
    cam.position.copy(deck.root.position);
    cam.quaternion.copy(f.q).multiply(lookQuat.setFromEuler(euler.set(freeY - 0.071, freeX, 0, 'YXZ')));
  } else {
    if (init) lagQuat.copy(f.q);
    lagQuat.slerp(f.q, 1 - Math.exp(-dt * 6.5));
    const size = Math.max(p.length, p.span);
    cam.fov = a < 1 ? 74 : 57;
    const radius = size * (selected === 2 ? 1.24 : 1.29) * Math.max(1, 1.28 / a);
    lookQuat.copy(lagQuat).multiply(followQuat.setFromEuler(euler.set(freeY - 0.233, freeX, 0, 'YXZ')));
    direction.set(0, 0, 1).applyQuaternion(lookQuat);
    if (f.overWater) anchor.y = Math.max(0.12, anchor.y);
    cam.position.copy(anchor).addScaledVector(direction, radius);
    // Sample the entire chase boom and lift the endpoint enough to clear ridgelines.
    let liftBy = 0;
    for (let i = 1; i <= 12; i++) {
      let t = i / 12;
      adjust.copy(anchor).lerp(cam.position, t);
      let ground = Math.max(0, earth.height(adjust.x + origin.x, adjust.z + origin.z));
      liftBy = Math.max(liftBy, (ground + 1.04 - adjust.y) / t);
    }
    cam.position.y += liftBy;
    cam.up
      .set(0, 1, 0)
      .applyQuaternion(lagQuat)
      .lerp(adjust.set(0, 1, 0), 0.37)
      .normalize();
    cam.lookAt(aim.copy(anchor).addScaledVector(cam.up, 0.066 * size));
  }
  airframeMotion(f, inside, dt, init);
  lighting(hours, wet, environmentT, cam.position.y, clouds);
  if (cfg.weather === 4) U.underCloud = 0;
  U.beamPower = (1 - U.daylight) * f.gear;
  U.headlamp.copy(anchor).addScaledVector(f.forward, p.length * 0.34);
  U.beam.copy(f.forward).addScaledVector(f.up, -0.091).normalize();
  U.fade = 1 - 0.83 * (1 - Math.abs(viewChange * 2 - 1));
  if (f.id === 2 && (f.fired || f.detonations.length)) audio.cannon(f);
  if (f.contacts.some((e) => e.kind === 'plume')) audio.splash(0.54);
  effects.update(f, dt);
  render(anchor, Math.max(p.span, p.length), inside, airframe);
  readouts();
}
async function reset(next, retain = false, initial = false) {
  if (loading) return;
  loading = true;
  sceneReady = false;
  release();
  audio.hush();
  try {
    $('#load').hidden = false;
    $('#load').classList.remove('out');
    progress(0.035, 'Preparing flight');
    await delay(32);
    if (initial) {
      initGL(canvas);
      effects = new Effects();
      if (!levels[cfg.quality]) {
        let info = gpu.getContext(),
          dbg = info.getExtension('WEBGL_debug_renderer_info');
        let name = dbg ? info.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : '';
        cfg.quality = /swiftshader|llvmpipe|software/i.test(name)
          ? 0
          : isTouch() || (navigator.hardwareConcurrency || 4) < 6
            ? 1
            : 2;
      }
      persist();
    }
    if (initial || quality !== cfg.quality) preset(cfg.quality);
    progress(0.12, 'Preparing aircraft');
    if (!retain) {
      if (arrivalScene) {
        arrivalScene.dispose();
        arrivalScene = null;
      }
      audio.stop();
      effects.clear();
      if (next === 'home') {
        dispatch = null;
        recent = [];
        options = [];
      }
      flight = null;
      inside = desiredView = true;
      viewChange = 0;
      freeX = freeY = 0;
      cam.up.set(0, 1, 0);
      choose(next === 'home' ? 0 : selected);
      if (next === 'flight') {
        flight = new Flight(selected, earth);
        if (dispatch) {
          new Journey(dispatch, flight);
          $('#aboard').textContent = dispatch.count + ' aboard · ' + dispatch.party;
        }
        deck = cockpit(selected);
        panelScene.add(deck.root);
        audio.set(selected);
        hours = cfg.hour;
        environmentT = 0;
        wx(true, 0);
        lagQuat.copy(flight.q);
      }
    }
    streamer.syncRuins(flight?.ruins || null);
    const location = flight ? flight.pos : menuAt;
    await streamer.load(location, (t) =>
      progress(0.14 + 0.65 * t, flight ? 'Preparing runway' : 'Building landscape')
    );
    await document.fonts.ready;
    progress(0.84, 'Warming up graphics');
    await delay(28);
    frame = 0;
    if (flight) {
      const was = inside;
      inside = false;
      flightDraw(0, true);
      inside = was;
      flightDraw(0, true);
    } else menuDraw(0, next === 'hangar');
    progress(0.97, 'Checking instruments');
    await delay(100);
    if (failedShader || lost) throw Error('Graphics unavailable. Please retry.');
    progress(1, 'Ready');
    await delay(210);
    display(next);
    sceneReady = true;
    loading = false;
    $('#load').classList.add('out');
    setTimeout(() => {
      if (!loading && !lost) $('#load').hidden = true;
    }, 410);
    last = performance.now();
    sampleTime = 0;
    samples = 0;
  } catch (e) {
    loading = false;
    failure(e);
  }
}
function loop(now) {
  if (lost) return;
  requestAnimationFrame(loop);
  if (!sceneReady || loading || document.hidden) return;
  const dt = Math.min(0.35, Math.max(0, (now - last) / 1000));
  last = now;
  try {
    if (state === 'flight') {
      elapsed += dt;
      environmentT += dt;
      hours = (hours + (dt * 24) / [Infinity, 2160, 720, 7200][cfg.cycle]) % 24;
      const rain = wx(false, dt),
        k = getControls(dt);
      if (state !== 'flight') return;
      flight.advance(dt, k, env);
      if (flight.ended) {
        display('crash');
        crashStart = performance.now();
        streamer.syncRuins(flight.ruins);
        effects.burst(flight, airframe);
        inside = desiredView = false;
        viewChange = 0;
        if (flight.impact.water) audio.splash(flight.impact.strength, cfg);
        else audio.explode(flight.impact.strength, cfg);
        crashDraw(0);
        return;
      }
      flightDraw(dt);
      audio.tick(flight, cfg, inside, rain * (1 - earth.smooth(2100, 3300, flight.pos.y)));
      if (flight.route?.done) {
        pilot.settle(flight);
        beginArrival();
        return;
      }
    } else if (state === 'unloading') {
      arrivalScene.draw(dt);
      if (arrivalScene.time >= arrivalScene.duration) finishArrival();
    } else if (state === 'crash') {
      // Keep the cinematic in real time, including on slow software renderers.
      const duration = flight.impact.water ? 3.1 : 4.25;
      const remaining = duration - effects.time;
      let step = Math.min(remaining, Math.max(dt, (now - crashStart) * 0.001 - effects.time));
      while (step > 0.075) {
        effects.update(flight, 0.075);
        environmentT += 0.075;
        step -= 0.075;
      }
      crashDraw(Math.max(0, step));
      if (effects.time >= duration - 0.00001) display('ended');
    } else if (['home', 'hangar', 'modes', 'routes'].includes(state)) {
      elapsed += dt;
      menuDraw(dt, state === 'hangar');
    } else return;
    sampleTime += dt;
    samples++;
    if (sampleTime > 4.5 && samples >= 18) {
      const fps = samples / sampleTime;
      let next = renderFactor;
      if (fps < 26 && renderFactor > 0.73) next = Math.max(0.72, renderFactor - 0.1);
      else if (fps > 54 && renderFactor < 1) next = Math.min(1, renderFactor + 0.045);
      if (next !== renderFactor) {
        renderFactor = next;
        resize();
      }
      sampleTime = 0;
      samples = 0;
    }
  } catch (e) {
    failure(e);
  }
}
function crashDraw(dt) {
  environmentT += dt;
  effects.update(flight, dt);
  lighting(hours, wet, environmentT, cam.position.y, clouds);
  U.fade = 1;
  U.beamPower = 0;
  render(anchor, flight.p.span, false, airframe);
}
function resized() {
  if (!gpu || !level || loading) return;
  resize();
  if (arrivalScene) {
    arrivalScene.draw(0);
    return;
  }
  if (effects?.blast) {
    cam.aspect = innerWidth / innerHeight;
    crashDraw(0);
  } else if (flight && state !== 'flight') flightDraw(0);
  else if (state === 'settings' || state === 'controls' || state === 'log') menuDraw(0, false);
}
window.addEventListener('resize', resized);
canvas.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  failure(Error('Graphics context lost. Select Retry to reload.'));
});
if (!document.fullscreenEnabled) $('[data-action=full]').hidden = true;
$('#cards').innerHTML = planes
  .map((p, i) => `<button class="card" data-choose="${i}">${p.name}<small>${p.style}</small></button>`)
  .join('');
reset('home', false, true);
requestAnimationFrame(loop);

// Passenger dispatch, pilot logbook and arrival report.
let pilot = null,
  routeIndex = 0,
  arrivalScene = null;
const formatXP = (x) => x.toLocaleString('en-US') + ' XP';
const levelWings = (level) => `<svg class="wings" viewBox="0 0 124 54" aria-hidden="true">
 <g fill="currentColor" stroke="none">
 <path d="M1 9H43l-2 7H8zM11 20h29l1 6H17zM21 30h21l4 6H27zm102-21H81l2 7h33zm-10 11H84l-1 6h24zm-10 10H82l-4 6h19z"/>
 <path d="M62 0 82 10l-1 21-5 8-14 13-14-13-5-8-1-21z"/><path fill="#112238" d="M62 4 79 12l-1 18-5 8-11 10-11-10-5-8-1-18z"/>
 <path d="m62 7 1.2 3 3.3.2-2.5 2 .8 3.2-2.8-1.8-2.8 1.8.8-3.2-2.5-2 3.3-.2z"/>
 <text x="62" y="37" text-anchor="middle" font-family="Inter,sans-serif" font-size="22" font-weight="800">${level}</text></g></svg>`;
function pilotProgress(xp) {
  const a = rankAt(xp);
  return `<span class="rating"><span><b>${a.title}</b><small>${xp.toLocaleString('en-US')}${a.next ? ' / ' + a.next.toLocaleString('en-US') : ''} XP</small></span><i><b style="width:${100 * a.progress}%"></b></i></span>`;
}
const storageNote = () =>
  pilot.store ? '' : '<small class="localOnly">Progress lasts for this session only</small>';
function showRoutes(from, again = false) {
  if (!pilot) pilot = new PilotLog();
  dispatch = null;
  options = pilot.contracts(journeyChoices(earth, from, recent));
  const d = pilot.data;
  $('#pilotBadge').innerHTML =
    levelWings(rankAt(d.xp).level) +
    pilotProgress(d.xp) +
    `<span class="bookIcon">${icon('book')}<span>Logbook</span></span>`;
  $('#routeFrom').innerHTML =
    `${fieldName(earth, from)} <span>·</span> ${options.length} destinations ${storageNote()}`;
  showBand(0);
  if (again) reset('routes');
  else {
    choose(1);
    display('routes');
  }
}
// Tiny travel posters use a different palette, skyline and shore for each field.
function postcard(r, i) {
  const themes = [
    ['#2e8daa', '#ffe8aa', '#75acaa', '#347778', '#173e4c'],
    ['#515599', '#ffb690', '#ae7294', '#714e7d', '#312e5b'],
    ['#30598a', '#fac679', '#ce8664', '#a2523a', '#4a313c'],
    ['#517baa', '#ebf9ff', '#99b5cc', '#39608a', '#152d52'],
  ];
  const [top, sky, far, mid, near] = themes[i % 4];
  const seed = (n) => earth.hash(r.to.i, r.to.j, n + 722);
  const ridge = (key, y, amp) =>
    Array.from(
      { length: 12 },
      (_, n) => `${n * 10},${(y + Math.sin(n * 0.5 + key) * 4 - amp * seed(n + key)).toFixed(1)}`
    ).join(' ');
  let trees = '';
  for (let j = 0; j < 23; j++) {
    const x = j * 5,
      h = 4 + seed(210 + j) * 14 + Math.abs(x - 54) * 0.23;
    trees += `M${x} 67l4 -${h} 4 ${h}Z`;
  }
  return `<svg class="postcard" viewBox="0 0 110 66" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
  <defs><linearGradient id="sky${i}" x2="0" y2="1"><stop stop-color="${top}"/><stop offset=".65" stop-color="${sky}"/><stop offset="1" stop-color="${far}"/></linearGradient></defs>
  <path fill="url(#sky${i})" d="M0 0h110v66H0z"/><circle fill="#fff3cc" cx="${22 + 62 * seed(12)}" cy="${15 + seed(14) * 11}" r="8"/>
  <polygon fill="${far}" points="0,47 ${ridge(23, 36, 18)} 110,47"/>
  <polygon fill="${mid}" points="0,47 ${ridge(15, 44, 18)} 110,47"/>
  ${
    i % 2
      ? `<path d="M0 50 ${ridge(50, 52, 10).replaceAll(',', ' ')} 110 66H0Z" fill="${near}"/>`
      : `<path d="M0 41H110V66H0z" fill="${far}"/><path d="M35 45h35m-9 3h16m-46 4h21m-2 4h20" stroke="${sky}" opacity=".75"/>`
  }
  <path d="${trees}" fill="${near}"/></svg>`;
}
function showBand(k) {
  all('#routes .ranges button').forEach((b, i) => b.setAttribute('aria-pressed', k === i));
  $('#options').innerHTML = options
    .slice(k * perBand, (k + 1) * perBand)
    .map((r, j) => {
      const i = k * perBand + j;
      return `<button data-trip="${i}">${postcard(r, j)}<span><b>${r.name}</b><small>${Math.round(r.startDistance / 1000)} km &nbsp;·&nbsp; Elev. ${Math.round(r.to.y)} m</small></span><strong>+${formatXP(r.reward)}</strong>${icon('next')}</button>`;
    })
    .join('');
  selectRoute(k * perBand);
}
function selectRoute(i) {
  routeIndex = i;
  const r = options[i];
  all('[data-trip]').forEach((b) => b.setAttribute('aria-pressed', +b.dataset.trip === i));
  // Sample the actual terrain between runway centres. The arc is decorative.
  const profile = [];
  for (let k = 0; k <= 120; k++)
    profile.push(
      Math.max(0, earth.height(mix(r.from.x, r.to.x, k / 120), mix(r.from.z, r.to.z, k / 120)))
    );
  const peak = Math.round(Math.max(...profile));
  r.peak = peak;
  const line = profile
    .map((v, j) => `${10 + 4 * j},${(54 - (v / Math.max(350, peak)) * 25).toFixed(1)}`)
    .join(' ');
  const hdg = String((360 + Math.round(r.bearing / rad)) % 360 || 360).padStart(3, '0');
  $('#briefing').innerHTML =
    `<div class="tripTop"><b>AE ${r.number}</b><span>${icon('party')}${r.count} · ${r.party}</span></div>
    <div class="endpoints"><span>${r.departure}</span><span>${r.name}</span></div>
    <svg class="sectionChart" viewBox="0 0 500 57" preserveAspectRatio="none" aria-hidden="true">
    <defs><linearGradient id="sectionFill" x2="0" y2="1"><stop stop-color="#60b0b8" stop-opacity=".72"/><stop offset="1" stop-color="#50a2ae" stop-opacity=".07"/></linearGradient></defs>
    <path d="M10 55L${line}L490 55Z" fill="url(#sectionFill)" stroke="#79cbd3" stroke-opacity=".74" stroke-width="1.3"/>
    <path d="M10 37Q250 -18 490 37" fill="none" stroke="#ffe2ba" stroke-width="1.7" stroke-dasharray="5 5"/>
    <circle cx="10" cy="37" r="5" fill="#fff"/><circle cx="490" cy="37" r="5" fill="#ff883d"/>
    <path d="M235 5l4-1 5 4h6l-6-9h5l9 9h7q8 3 0 5h-7l-9 9h-5l6-9h-6l-5 4h-4l3-6z" fill="#ff9858"/></svg>
    <div class="journeyMeta"><span>Course ${hdg}°</span><span>Peak ~${peak.toLocaleString('en-US')} m</span><span>${r.bonus ? 'First visit +500' : 'Return visit'}</span></div>`;
}
function openLog(history = false) {
  display('log');
  const d = pilot.data,
    rank = rankAt(d.xp),
    dlg = $('#dialog');
  dlg.className = 'dialog journal';
  const table = history
    ? d.log
        .map(
          (item) =>
            `<li><span><b>${safeName(item.from)} → ${safeName(item.to)}</b><small>${item.count} · ${safeName(item.party)} · ${(item.distance / 1000).toFixed(1)} km</small></span><strong>+${formatXP(+item.earned)}</strong></li>`
        )
        .join('') || '<li>Complete a passenger flight to log it here.</li>'
    : ranks
        .map(
          ([xp, title, group], i) =>
            `<li class="${i === rank.tier ? 'current' : i < rank.tier ? 'promoted' : ''}">${levelWings(i + 1)}<span><b>${title}</b><small>${group}</small></span><strong>${i < rank.tier ? 'Reached' : i === rank.tier ? 'Current' : formatXP(xp)}</strong></li>`
        )
        .join('');
  dlg.innerHTML = `<header><button class="icon" aria-label="Back to departures" data-action="back">${icon('arrow', 'back')}</button><h2>Pilot logbook</h2></header>
    <div class="statsRow"><span>Flights<b>${d.legs}</b></span><span>Passengers<b>${d.people}</b></span><span>Distance<b>${(d.metres / 1000).toFixed(1)} km</b></span><span>XP<b>${d.xp.toLocaleString('en-US')}</b></span></div>
    <div class="ranges"><button data-action="log" aria-pressed="${!history}">Pilot ranks</button><button data-action="history" aria-pressed="${history}">Recent flights</button></div>
    <ul>${table}</ul>${storageNote()}`;
  dlg.scrollTop = 0;
}
function safeName(s) {
  return String(s).replace(/[<>&]/g, '');
}
function arrival() {
  const dlg = $('#dialog'),
    r = flight.route,
    { after, before, xp, earned, bonus } = r.receipt;
  const promoted = after.level > before.level;
  dlg.className = 'dialog receipt' + (promoted ? ' celebrate' : '');
  dlg.innerHTML = `<div class="kicker">${r.departure} &nbsp; → &nbsp; ${r.name}</div>
    <h2>Flight completed</h2><p>${r.count} passengers delivered · ${(r.trackLength / 1000).toFixed(1)} km · ${stamp(r.duration)}</p>
    <div class="payout"><span>+${formatXP(earned)}</span><small>${bonus ? 'Includes 500 XP for your first visit' : 'Flight reward'}</small></div>
    <div class="promotion">${levelWings(after.level)}${pilotProgress(xp)}</div>
    <div class="awardNote">${promoted ? `<b>Promoted to Level ${after.level}!</b> Now flying ${after.group.toLowerCase()}.` : after.next ? `${formatXP(after.next - xp)} to ${ranks[after.tier + 1][1]}` : 'Highest pilot rank reached'} ${storageNote()}</div>
    <nav class="buttons">${button('continue', 'Continue flying', 'plane', true)}
      <div class="twoActions"><button data-action="replay">${icon('return')}Replay arrival</button><button data-action="home">${icon('home')}Main menu</button></div>
    </nav>`;
  dlg.scrollTop = 0;
}

function beginArrival() {
  if (!flight?.route?.receipt) return;
  display('unloading');
  const r = flight.route;
  if (!arrivalScene) arrivalScene = new Arrivals(flight, airframe);
  arrivalScene.time = 0;
  $('#welcome').innerHTML =
    `<div class="kicker">Arrived · AE ${r.number}</div><h2>${r.name}</h2><b>+${formatXP(r.receipt.earned)}</b>`;
  $('#groupTitle').textContent = r.party;
  audio.arrive(cfg);
  arrivalScene.draw(0);
}
function finishArrival() {
  if (state !== 'unloading') return;
  display('complete');
  if (flight.route.receipt.after.level > flight.route.receipt.before.level) audio.promote(cfg);
  else audio.hush();
}
const markerPoint = new V(),
  markerFacing = new V();
function navigation(f) {
  const r = f.route,
    a = r.to,
    w = innerWidth,
    h = innerHeight;
  const distance = r.remaining(f.pos);
  const project = (x, y, z) => {
    markerPoint.set(x, y, z).sub(origin).applyMatrix4(cam.matrixWorldInverse);
    const front = markerPoint.z < -0.1;
    markerPoint.applyMatrix4(cam.projectionMatrix);
    return { x: (1 + markerPoint.x) * w * 0.5, y: (1 - markerPoint.y) * h * 0.5, front };
  };
  const mark = project(a.x, a.y + 3, a.z);
  cam.getWorldDirection(markerFacing);
  const dx = a.x - f.pos.x,
    dz = a.z - f.pos.z;
  const bearing = Math.atan2(
    -markerFacing.z * dx + markerFacing.x * dz,
    markerFacing.x * dx + markerFacing.z * dz
  );
  const b = $('#bearing'),
    onRunway = r.onStrip(f.pos) && f.clearance < 35;
  const near = distance < 6600;
  const inWindow = mark.front && mark.x > 8 && mark.x < w - 8;
  const visible = inWindow && mark.y > 5 && mark.y < h * (inside ? (w < h ? 0.535 : 0.58) : 0.78);
  const top = !inside && w > 680 ? (h > 540 ? 112 : 89) : Math.max(75, w * 0.02 + 60);
  const bottom = Math.max(top, h * (inside ? 0.39 : 0.415));

  const direction = r.landed
    ? r.stopped > 0
      ? 'Parked · Unloading soon'
      : 'Brake to stop'
    : onRunway
      ? f.ground
        ? 'Take off and land here'
        : 'Runway'
      : near
        ? 'RWY ' + (f.pos.z < a.z ? '18' : '36') + ' · ' + Math.round(a.y) + ' m'
        : null;
  $('#aboard').hidden = f.clock > 6 || f.time > 0;

  b.querySelector('strong').textContent = r.name;
  b.querySelector('span').textContent =
    (direction ? direction + ' · ' : '') + (distance / 1000).toFixed(1) + ' km';
  b.querySelector('i').style.transform = 'rotate(' + (onRunway ? 0 : bearing) + 'rad)';
  if (w < 380 && b.offsetWidth > w - 12 && near && !onRunway)
    b.querySelector('span').textContent = (distance / 1000).toFixed(1) + ' km';
  const inset = b.offsetWidth * 0.5 + 12;
  const bx = onRunway ? w * 0.5 : clamp(inWindow ? mark.x : bearing >= 0 ? w : 0, inset, w - inset);
  let by = visible ? clamp(mark.y - h * 0.12, top, bottom) : clamp(h * 0.32, top, bottom);
  if (!$('#aboard').hidden && (h < 430 || w < 360)) by = clamp(by + 18, top + 8, bottom);
  if (onRunway) by = top;
  if (!$('#aboard').hidden && (h < 430 || w < 360)) $('#aboard').style.top = by - 28 + 'px';
  else if (!$('#aboard').hidden && Math.abs(by - h * 0.24) < 38)
    $('#aboard').style.top = by + 38 + 'px';
  else $('#aboard').style.top = '';
  b.style.left = bx + 'px';
  b.style.top = by + 'px';
  const draw = visible && !onRunway,
    x = mark.x,
    y = mark.y;
  $('#diamond').setAttribute('d', draw ? `M${x} ${y - 6}l6 6-6 6-6-6z` : '');
  $('#leader').setAttribute('d', draw && y > by + 28 ? `M${bx} ${by + 14}L${x} ${y - 7}` : '');
  let ends = '';
  if (near && !onRunway)
    for (let sign of [-1, 1]) {
      const end = a.z + sign * (a.len * 0.5 - 18);
      const left = project(a.x - 31, a.y + 1, end),
        right = project(a.x + 31, a.y + 1, end);
      if (!left.front || !right.front) continue;
      for (const p of [left, right]) {
        if (p.y < top || p.y > h * (inside ? (w < h ? 0.535 : 0.58) : 0.75) || p.x < 0 || p.x > w)
          continue;
        const side = p.x < (left.x + right.x) / 2 ? 1 : -1;
        ends += `M${p.x} ${p.y - 9}v9h${side * 6}`;
      }
    }
  $('#brackets').setAttribute('d', ends);
}
