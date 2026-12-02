// car.js — one race car: arcade physics with drift, off-track slowdown,
// wall scraping and a lap/progress meter that drives laps and positions.

import { TRACK, TRACK_HALF, nearestSample, pointAtDistance, START_DIST } from './track.js';

export const CAR_LENGTH = 46;
export const CAR_WIDTH = 24;
export const MAX_SPEED = 540; // px/s on asphalt
export const OFFTRACK_MAX = 190; // px/s crawling through the grass
export const LAPS = 3;

export { START_DIST };

export function makeCar(opts) {
  return {
    name: opts.name,
    color: opts.color,
    accent: opts.accent,
    number: opts.number,
    isPlayer: !!opts.isPlayer,
    x: opts.x,
    y: opts.y,
    angle: opts.angle,
    vx: 0,
    vy: 0,
    speed: 0, // signed forward speed, px/s
    sample: opts.sample,
    trackDist: opts.distance, // continuous distance along the track
    lastSampleDist: opts.distance,
    lap: 1,
    lapStart: 0, // race time when the current lap began
    lastLapMs: null,
    bestLapMs: null,
    finished: false,
    finishMs: null,
    offTrack: false,
    scraping: false,
    drifting: false,
    steer: 0,
    throttle: 0,
  };
}

function wrapAngle(a) {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

// Distance from the start line, 0 at the line, TRACK.length per lap.
export function raceDistance(car) {
  return car.trackDist - START_DIST;
}

export function carLap(car) {
  const d = raceDistance(car);
  if (d < 0) return 1;
  return Math.min(LAPS, Math.floor(d / TRACK.length) + 1);
}

// input: { up, down, left, right, brake } each 0..1 (AI fills the same shape)
export function updateCar(car, input, dt) {
  const near = nearestSample(car.x, car.y, car.sample);
  car.sample = near.index;
  car.offTrack = Math.abs(near.lateral) > TRACK_HALF - 6;

  // Lap progress: the sample distance wraps at the loop seam, so fold the
  // delta into (-half, +half] and accumulate a continuous track distance.
  const sampleDist = TRACK.cum[near.index];
  let delta = sampleDist - car.lastSampleDist;
  if (delta > TRACK.length / 2) delta -= TRACK.length;
  if (delta < -TRACK.length / 2) delta += TRACK.length;
  // A wild jump (teleport across the infield) is ignored, not counted.
  if (Math.abs(delta) < 120) car.trackDist += delta;
  car.lastSampleDist = sampleDist;
  car.lap = carLap(car);

  const topSpeed = car.offTrack ? OFFTRACK_MAX : MAX_SPEED;
  const accel = car.offTrack ? 190 : 430;
  const brakeForce = 900;

  if (input.up) car.speed += accel * dt;
  else if (input.down) car.speed -= (car.speed > 0 ? brakeForce : 260) * dt * (car.speed > 0 ? 1 : 0.55);
  else {
    // Coast: gentle drag, stronger in the grass.
    car.speed -= car.speed * (car.offTrack ? 1.6 : 0.35) * dt;
  }
  if (input.brake) car.speed -= brakeForce * 0.7 * dt;
  if (car.speed > topSpeed) car.speed -= (car.speed - topSpeed) * Math.min(1, 6 * dt);
  if (car.speed < -170) car.speed = -170;

  // Steering bites harder the faster you go, and fades to nothing stopped.
  const speedFactor = Math.min(1, Math.abs(car.speed) / 260);
  const steerRate = 2.5 * speedFactor * (car.speed < 0 ? -1 : 1);
  const targetSteer = (input.left ? -1 : 0) + (input.right ? 1 : 0);
  car.steer += (targetSteer - car.steer) * Math.min(1, 12 * dt);
  car.angle += car.steer * steerRate * dt * (input.brake ? 1.35 : 1);

  // Drift: handbrake kills lateral grip, so the tail steps out.
  const grip = input.brake ? 2.2 : 9;
  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  const fwd = car.vx * fx + car.vy * fy;
  const latX = car.vx - fwd * fx;
  const latY = car.vy - fwd * fy;
  const latSpeed = Math.hypot(latX, latY);
  car.drifting = input.brake && Math.abs(car.speed) > 200 && latSpeed > 40;
  const keep = Math.exp(-grip * dt);
  car.vx = fwd * fx + latX * keep;
  car.vy = fwd * fy + latY * keep;
  // Re-apply the forward speed along the heading.
  const cur = Math.hypot(car.vx, car.vy);
  const want = car.speed;
  if (cur > 0.001) {
    car.vx = (car.vx / cur) * want;
    car.vy = (car.vy / cur) * want;
  } else {
    car.vx = fx * want;
    car.vy = fy * want;
  }
  // Blend velocity direction toward the heading (the car points where it goes).
  const blend = Math.min(1, 8 * dt);
  car.vx += (fx * want - car.vx) * blend;
  car.vy += (fy * want - car.vy) * blend;

  car.x += car.vx * dt;
  car.y += car.vy * dt;

  // Wall scrape: the ribbon's edge pushes the car back and scrubs speed.
  const after = nearestSample(car.x, car.y, car.sample);
  car.sample = after.index;
  const edge = TRACK_HALF - 10;
  car.scraping = false;
  if (Math.abs(after.lateral) > edge) {
    const nx2 = Math.cos(TRACK.angle[after.index] + Math.PI / 2);
    const ny2 = Math.sin(TRACK.angle[after.index] + Math.PI / 2);
    const push = (Math.abs(after.lateral) - edge) * Math.sign(after.lateral);
    car.x -= nx2 * push;
    car.y -= ny2 * push;
    car.speed *= 0.985;
    car.scraping = Math.abs(car.speed) > 120;
  }
  return near;
}

// Circle push-apart between two cars; returns true if they touched.
export function collideCars(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  const min = 34;
  if (d === 0 || d >= min) return false;
  const push = (min - d) / 2;
  const ux = dx / d;
  const uy = dy / d;
  a.x -= ux * push;
  a.y -= uy * push;
  b.x += ux * push;
  b.y += uy * push;
  const damp = 0.97;
  a.speed *= damp;
  b.speed *= damp;
  return true;
}

// Ranking key: total race distance, finished cars first by finish time.
export function raceProgress(car) {
  return raceDistance(car);
}

export { pointAtDistance, wrapAngle };
