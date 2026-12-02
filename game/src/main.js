// main.js — Ember Ridge Grand Prix: the race itself. States (title,
// countdown, racing, finished), keyboard + mouse input, the fixed-step
// loop, lap timing, positions, particles, camera, and the ?scene= hook
// the screenshots are taken through (the game's own code, same build).

import { TRACK, gridPose, pointAtDistance } from './track.js';
import { makeCar, updateCar, collideCars, raceDistance, carLap, LAPS, MAX_SPEED, START_DIST } from './car.js';
import { driveAutopilot, rubberBand } from './ai.js';
import { makeEngineSound } from './audio.js';
import { drawWorld, drawHud, drawTitle, drawResults, W, H } from './render.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

const RIVALS = [
  { name: 'Vega', color: '#2f7fe0', accent: '#9cc4ff', number: 7, skill: 0.82, lane: -28 },
  { name: 'Nova', color: '#e8b400', accent: '#ffe27a', number: 12, skill: 0.78, lane: 28 },
  { name: 'Orion', color: '#22a06b', accent: '#7fe0ae', number: 23, skill: 0.74, lane: 0 },
];

const params = new URLSearchParams(window.location.search);
const scene = params.get('scene') || '';

const sound = makeEngineSound();
let bestLapMs = null;
try {
  const saved = window.localStorage.getItem('ember-ridge-best-lap');
  if (saved) bestLapMs = Number(saved) || null;
} catch (err) { /* private mode: no persistence, the race still runs */ }

const keys = {};
let state = 'title'; // title | countdown | racing | finished
let countdownT = 0;
let raceTimeMs = 0;
let message = '';
let messageSub = '';
let messageUntil = 0;
let cars = [];
let player = null;
let particles = [];
let cam = { x: 0, y: 0, w: W, h: H, zoom: 0.72 };
let lastNow = 0;
let acc = 0;
const STEP = 1 / 60;

function buildCars() {
  const list = [];
  const you = gridPose(0);
  player = makeCar({ name: 'Comet', color: '#e63946', accent: '#ffffff', number: 1, isPlayer: true, x: you.x, y: you.y, angle: you.angle, sample: you.sample, distance: you.distance });
  player.bestLapMs = bestLapMs;
  list.push(player);
  RIVALS.forEach((r, i) => {
    const pose = gridPose(i + 1);
    list.push(makeCar({ name: r.name, color: r.color, accent: r.accent, number: r.number, x: pose.x, y: pose.y, angle: pose.angle, sample: pose.sample, distance: pose.distance }));
  });
  return list;
}

function resetRace() {
  cars = buildCars();
  particles = [];
  raceTimeMs = 0;
  message = '';
  messageSub = '';
  // Camera over the grid.
  cam.zoom = 0.72;
  centerCameraOn(player, 0);
}

function showMessage(text, sub, seconds) {
  message = text;
  messageSub = sub || '';
  messageUntil = raceTimeMs + seconds * 1000;
}

function startCountdown() {
  resetRace();
  state = 'countdown';
  countdownT = 0;
  sound.start();
}

function startRace() {
  state = 'racing';
  raceTimeMs = 0;
  showMessage('GO!', '', 0.9);
}

function finishCar(car) {
  car.finished = true;
  car.finishMs = raceTimeMs;
  if (car.isPlayer) {
    showMessage('FINISH!', `P${racePosition(player)} — ${formatMs(car.finishMs)}`, 999);
  }
}

function formatMs(ms) {
  const total = Math.max(0, ms) / 1000;
  const m = Math.floor(total / 60);
  const s = total - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
}

function racePosition(car) {
  const ranked = [...cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishMs - b.finishMs;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return raceDistance(b) - raceDistance(a);
  });
  return ranked.indexOf(car) + 1;
}

function standings() {
  return [...cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishMs - b.finishMs;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return raceDistance(b) - raceDistance(a);
  });
}

function readKeys() {
  return {
    up: !!(keys['ArrowUp'] || keys['KeyW']),
    down: !!(keys['ArrowDown'] || keys['KeyS']),
    left: !!(keys['ArrowLeft'] || keys['KeyA']),
    right: !!(keys['ArrowRight'] || keys['KeyD']),
    brake: !!keys['Space'],
  };
}

function spawnParticles(car, dt) {
  if (car.drifting) {
    particles.push({ kind: 'smoke', x: car.x - Math.cos(car.angle) * 20, y: car.y - Math.sin(car.angle) * 20, size: 7 + Math.random() * 5, life: 0.7, max: 0.7 });
  }
  if (car.scraping && Math.random() < 0.6) {
    particles.push({ kind: 'spark', x: car.x, y: car.y, size: 2, life: 0.3, max: 0.3, vx: (Math.random() - 0.5) * 120, vy: (Math.random() - 0.5) * 120 });
  }
  if (car.offTrack && Math.abs(car.speed) > 150 && Math.random() < 0.5) {
    particles.push({ kind: 'dust', x: car.x, y: car.y, size: 5 + Math.random() * 4, life: 0.5, max: 0.5 });
  }
}

function updateParticles(dt) {
  for (const p of particles) {
    p.life -= dt;
    if (p.vx) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
  }
  particles = particles.filter((p) => p.life > 0);
  if (particles.length > 220) particles.splice(0, particles.length - 220);
}

function centerCameraOn(car, dt) {
  const zoom = 0.72 - Math.min(0.1, Math.abs(car.speed) / MAX_SPEED * 0.1);
  cam.zoom = zoom;
  const vw = W / zoom;
  const vh = H / zoom;
  const lookX = car.x + Math.cos(car.angle) * Math.abs(car.speed) * 0.18;
  const lookY = car.y + Math.sin(car.angle) * Math.abs(car.speed) * 0.18;
  const tx = lookX - vw / 2;
  const ty = lookY - vh / 2;
  if (dt === 0) {
    cam.x = tx;
    cam.y = ty;
  } else {
    const k = Math.min(1, 5 * dt);
    cam.x += (tx - cam.x) * k;
    cam.y += (ty - cam.y) * k;
  }
  cam.w = vw;
  cam.h = vh;
}

function step(dt) {
  if (state === 'countdown') {
    countdownT += dt;
    const n = 3 - Math.floor(countdownT);
    if (countdownT < 3) {
      message = String(Math.max(1, n));
      messageSub = 'Get ready…';
    } else {
      startRace();
    }
    // Cars sit on the grid, engines idling.
    sound.update(0.08, false, false);
    return;
  }
  if (state !== 'racing') return;

  raceTimeMs += dt * 1000;
  if (message && raceTimeMs > messageUntil) {
    message = '';
    messageSub = '';
  }

  const input = readKeys();
  // Lap timing for the player.
  const prevLap = player.lap;
  updateCar(player, scene === 'race' || scene === 'chase' || scene === 'finish' ? driveAutopilot(player, 0.9, dt) : input, dt);
  if (player.lap !== prevLap) {
    const lapMs = raceTimeMs - player.lapStart;
    player.lastLapMs = lapMs;
    if (!player.bestLapMs || lapMs < player.bestLapMs) {
      player.bestLapMs = lapMs;
      bestLapMs = lapMs;
      try { window.localStorage.setItem('ember-ridge-best-lap', String(lapMs)); } catch (err) { /* ignore */ }
    }
    player.lapStart = raceTimeMs;
    if (player.lap === LAPS) showMessage('FINAL LAP!', 'One more round of the ridge', 2.2);
  }
  if (!player.finished && raceDistance(player) >= LAPS * TRACK.length) finishCar(player);

  // Rivals.
  const leaderDist = Math.max(...cars.map((c) => c.trackDist));
  cars.forEach((car, i) => {
    if (car.isPlayer) return;
    const skill = rubberBand(car, leaderDist, RIVALS[i - 1].skill);
    updateCar(car, driveAutopilot(car, skill, dt, RIVALS[i - 1].lane), dt);
    if (!car.finished && raceDistance(car) >= LAPS * TRACK.length) finishCar(car);
  });

  // Car-to-car contact.
  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) collideCars(cars[i], cars[j]);
  }
  for (const car of cars) spawnParticles(car, dt);
  updateParticles(dt);
  centerCameraOn(player, dt);

  const speedRatio = Math.abs(player.speed) / MAX_SPEED;
  sound.update(speedRatio, player.drifting, true);

  if (player.finished && cars.every((c) => c.finished)) {
    state = 'finished';
  } else if (player.finished && raceTimeMs - player.finishMs > 6000) {
    state = 'finished';
  }
}

function render() {
  ctx.clearRect(0, 0, W, H);
  if (state === 'title') {
    // Title over a slow overview of the whole circuit.
    cam.zoom = 0.42;
    cam.w = W / cam.zoom;
    cam.h = H / cam.zoom;
    cam.x = TRACK.worldW / 2 - cam.w / 2;
    cam.y = TRACK.worldH / 2 - cam.h / 2;
    drawWorld(ctx, { cam, cars, particles });
    drawTitle(ctx, { bestLapMs });
    return;
  }
  drawWorld(ctx, { cam, cars, particles });
  if (state === 'finished') {
    drawResults(ctx, { standings: standings(), player });
    return;
  }
  const speedKmh = Math.abs(player.speed) * 0.62; // px/s -> km/h feel
  drawHud(ctx, {
    player,
    cars,
    raceTimeMs,
    message,
    messageSub,
    speedKmh,
    position: racePosition(player),
    muted: sound.muted,
  });
}

function frame(now) {
  if (!lastNow) lastNow = now;
  let dt = (now - lastNow) / 1000;
  lastNow = now;
  if (dt > 0.1) dt = 0.1;
  acc += dt;
  while (acc >= STEP) {
    step(STEP);
    acc -= STEP;
  }
  render();
  requestAnimationFrame(frame);
}

// Input: keyboard.
window.addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  keys[e.code] = true;
  if (e.code === 'Enter' && state === 'title') startCountdown();
  if ((e.code === 'KeyR') && (state === 'racing' || state === 'finished')) startCountdown();
  if (e.code === 'KeyM') sound.toggleMute();
});
window.addEventListener('keyup', (e) => {
  keys[e.code] = false;
});

// Input: mouse — click anywhere on the title to start, on results to restart.
canvas.addEventListener('click', () => {
  if (state === 'title') startCountdown();
  else if (state === 'finished') startCountdown();
});

// Screenshot scenes: deterministic setups of the game's own code.
// ?scene=start  -> title over the full circuit (default if no scene)
// ?scene=race  -> autopilot race, shot ~4s in: the pack on the main straight
// ?scene=chase -> autopilot race, shot ~9s in: mid-field, cars spread out
// ?scene=finish-> lap 3, player metres from the line, shot after the flag
function applyScene() {
  resetRace();
  if (scene === 'race' || scene === 'chase' || scene === 'finish') {
    startCountdown();
    // Skip the countdown instantly: the shots want racing, not waiting.
    state = 'racing';
    raceTimeMs = 0;
    message = '';
    if (scene === 'finish') {
      // Put the player on lap 3, 260px short of the line, rivals behind.
      // Seed the clock as if two laps were already raced, so the results
      // screen shows a plausible three-lap total, not a half-second one.
      raceTimeMs = 30500;
      player.bestLapMs = 15230;
      bestLapMs = 15230;
      const spot = pointAtDistance(START_DIST + 2 * TRACK.length + (TRACK.length - 260));
      player.x = spot.x;
      player.y = spot.y;
      player.angle = spot.angle;
      player.sample = spot.index;
      player.trackDist = START_DIST + 2 * TRACK.length + (TRACK.length - 260);
      player.lastSampleDist = TRACK.cum[spot.index];
      player.speed = 430;
      player.lap = 3;
      player.lapStart = raceTimeMs;
      cars.forEach((c, i) => {
        if (c.isPlayer) return;
        const back = pointAtDistance(START_DIST + 2 * TRACK.length + (TRACK.length - 260 - (i + 1) * 160));
        c.x = back.x;
        c.y = back.y;
        c.angle = back.angle;
        c.sample = back.index;
        c.trackDist = START_DIST + 2 * TRACK.length + (TRACK.length - 260 - (i + 1) * 160);
        c.lastSampleDist = TRACK.cum[back.index];
        c.speed = 400;
        c.lap = 3;
      });
      centerCameraOn(player, 0);
    }
  }
}

resetRace();
applyScene();
if (scene === 'race' || scene === 'chase') {
  // Warm the autopilot for a moment so the first painted frame already
  // shows the cars moving, not parked on the grid.
  for (let i = 0; i < 30; i++) step(STEP);
}
requestAnimationFrame(frame);
