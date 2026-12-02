// ai.js — the autopilot: steers any car toward a lookahead point on the
// racing line and brakes early for corners. AI rivals and the screenshot
// scenes both drive through this one function.

import { TRACK, pointAtDistance } from './track.js';
import { MAX_SPEED } from './car.js';

function wrapAngle(a) {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

// skill 0..1: top speed and how late it brakes. Rivals sit just under the
// player's pace so the field stays close for the whole race.
// lane: a lateral offset from the racing line, so rivals hold different
// lines across the track instead of all converging on the same point.
export function driveAutopilot(car, skill, dt, lane = 0) {
  const lookAhead = 130 + Math.abs(car.speed) * 0.35;
  const target = pointAtDistance(car.trackDist + lookAhead);
  const nx = Math.cos(target.angle + Math.PI / 2);
  const ny = Math.sin(target.angle + Math.PI / 2);
  const tx = target.x + nx * lane;
  const ty = target.y + ny * lane;

  // Corner ahead? Scan the curvature in front and pick a safe speed.
  let worstCurve = 0;
  for (let d = 60; d <= 420; d += 60) {
    const p = pointAtDistance(car.trackDist + d);
    if (p.curve > worstCurve) worstCurve = p.curve;
  }
  const cornerSpeed = 540 - Math.min(340, worstCurve * 2600);
  const cruise = (300 + skill * 190);
  const want = Math.min(cruise, cornerSpeed);

  const desired = Math.atan2(ty - car.y, tx - car.x);
  const diff = wrapAngle(desired - car.angle);
  const input = { up: 0, down: 0, left: 0, right: 0, brake: 0 };
  if (diff < -0.06) input.left = Math.min(1, -diff * 2.2);
  else if (diff > 0.06) input.right = Math.min(1, diff * 2.2);
  if (car.speed < want) input.up = 1;
  else if (car.speed > want + 60) input.brake = 1;
  // A touch of handbrake on the sharpest hairpins, for the drift look.
  if (worstCurve > 0.11 && Math.abs(diff) > 0.35 && car.speed > 260) input.brake = 1;
  return input;
}

// Keep the pack honest: a rival far behind gets a small pace lift, one far
// ahead a small cut, so no one ever runs away with the race.
export function rubberBand(car, leaderDist, skill) {
  const gap = leaderDist - car.trackDist;
  if (gap > 700) return Math.min(1, skill + 0.12);
  if (gap < -700) return Math.max(0.55, skill - 0.12);
  return skill;
}

export { MAX_SPEED, TRACK };
