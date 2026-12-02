// render.js — everything the player sees: the grass and trees, the asphalt
// ribbon with kerbs and a checkered start line, the cars, the smoke and
// sparks, and the HUD (lap, speed, position, minimap) drawn on the canvas
// so every screenshot carries it.

import { TRACK, TRACK_HALF, TRACK_WIDTH, pointAtDistance } from './track.js';
import { START_DIST as START_D, LAPS } from './car.js';

const W = 1280;
const H = 720;

// Deterministic trees: a tiny seeded generator, so the scenery never moves.
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function edgePoints(sign) {
  const out = [];
  for (let i = 0; i < TRACK.count; i++) {
    const p = TRACK.pts[i];
    const nx = Math.cos(TRACK.angle[i] + Math.PI / 2) * sign;
    const ny = Math.sin(TRACK.angle[i] + Math.PI / 2) * sign;
    out.push([p[0] + nx * (TRACK_HALF - 4), p[1] + ny * (TRACK_HALF - 4)]);
  }
  return out;
}

const LEFT_EDGE = edgePoints(-1);
const RIGHT_EDGE = edgePoints(1);

const TREES = (() => {
  const rnd = mulberry32(20261202);
  const trees = [];
  let guard = 0;
  while (trees.length < 110 && guard++ < 4000) {
    const x = 60 + rnd() * (TRACK.worldW - 120);
    const y = 60 + rnd() * (TRACK.worldH - 120);
    let clear = true;
    for (let i = 0; i < TRACK.count; i += 6) {
      const p = TRACK.pts[i];
      const dx = p[0] - x;
      const dy = p[1] - y;
      if (dx * dx + dy * dy < (TRACK_HALF + 90) * (TRACK_HALF + 90)) {
        clear = false;
        break;
      }
    }
    if (clear) trees.push({ x, y, r: 16 + rnd() * 16, shade: rnd() });
  }
  return trees;
})();

function strokePolyline(ctx, pts, closed) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  if (closed) ctx.closePath();
  ctx.stroke();
}

function drawGrass(ctx, cam) {
  ctx.fillStyle = '#2c6e33';
  ctx.fillRect(cam.x - 40, cam.y - 40, cam.w + 80, cam.h + 80);
  // Mow stripes across the whole field.
  ctx.fillStyle = '#2a6831';
  const stripe = 180;
  const start = Math.floor((cam.y - 40) / stripe) * stripe;
  for (let y = start; y < cam.y + cam.h + 40; y += stripe * 2) {
    ctx.fillRect(cam.x - 40, y, cam.w + 80, stripe);
  }
  // Trees.
  for (const t of TREES) {
    if (t.x < cam.x - 60 || t.x > cam.x + cam.w + 60 || t.y < cam.y - 60 || t.y > cam.y + cam.h + 60) continue;
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.beginPath();
    ctx.ellipse(t.x + 6, t.y + 8, t.r, t.r * 0.7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = t.shade > 0.5 ? '#1f5c26' : '#26702e';
    ctx.beginPath();
    ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2f8a38';
    ctx.beginPath();
    ctx.arc(t.x - t.r * 0.25, t.y - t.r * 0.25, t.r * 0.55, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawTrack(ctx) {
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  // Asphalt ribbon.
  ctx.strokeStyle = '#33373d';
  ctx.lineWidth = TRACK_WIDTH;
  strokePolyline(ctx, TRACK.pts, true);
  ctx.strokeStyle = '#3d424a';
  ctx.lineWidth = TRACK_WIDTH - 18;
  strokePolyline(ctx, TRACK.pts, true);
  // Centre dashes.
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 4;
  ctx.setLineDash([26, 34]);
  strokePolyline(ctx, TRACK.pts, true);
  ctx.setLineDash([]);
  // White edge lines.
  ctx.strokeStyle = '#e8e8e8';
  ctx.lineWidth = 3;
  strokePolyline(ctx, LEFT_EDGE, true);
  strokePolyline(ctx, RIGHT_EDGE, true);
  // Red/white kerbs on the outside of the sharp corners.
  for (let i = 0; i < TRACK.count; i += 2) {
    if (TRACK.curve[i] < 0.045) continue;
    // Signed turn: with y down, a negative angle change turns left, so
    // the outside of the corner is the +normal side.
    let da = TRACK.angle[(i + 1) % TRACK.count] - TRACK.angle[(i - 1 + TRACK.count) % TRACK.count];
    while (da > Math.PI) da -= 2 * Math.PI;
    while (da < -Math.PI) da += 2 * Math.PI;
    const side = da < 0 ? 1 : -1;
    const p = TRACK.pts[i];
    const nx = Math.cos(TRACK.angle[i] + Math.PI / 2) * side;
    const ny = Math.sin(TRACK.angle[i] + Math.PI / 2) * side;
    const cx = p[0] + nx * (TRACK_HALF - 2);
    const cy = p[1] + ny * (TRACK_HALF - 2);
    ctx.fillStyle = (Math.floor(i / 2) % 2 === 0) ? '#d8232a' : '#f2f2f2';
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(TRACK.angle[i]);
    ctx.fillRect(-7, -7, 14, 14);
    ctx.restore();
  }
  drawStartLine(ctx);
}

function drawStartLine(ctx) {
  const s = pointAtDistance(START_D);
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.rotate(s.angle);
  const sq = TRACK_WIDTH / 8;
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 8; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#111111' : '#f5f5f5';
      ctx.fillRect(-10 + r * 10, -TRACK_WIDTH / 2 + c * sq, 10, sq);
    }
  }
  ctx.restore();
}

function drawCar(ctx, car) {
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.angle);
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath();
  ctx.ellipse(2, 4, 26, 15, 0, 0, Math.PI * 2);
  ctx.fill();
  // Body.
  ctx.fillStyle = car.color;
  ctx.beginPath();
  ctx.roundRect(-23, -12, 46, 24, 7);
  ctx.fill();
  if (car.isPlayer) {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }
  // Nose stripe.
  ctx.fillStyle = car.accent;
  ctx.fillRect(14, -12, 5, 24);
  // Windshield + cabin.
  ctx.fillStyle = '#10151c';
  ctx.beginPath();
  ctx.roundRect(-4, -9, 12, 18, 4);
  ctx.fill();
  ctx.fillStyle = 'rgba(160,210,255,0.85)';
  ctx.fillRect(-2, -8, 5, 16);
  // Rear wing.
  ctx.fillStyle = '#1c1f24';
  ctx.fillRect(-23, -13, 5, 26);
  // Number.
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 13px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(car.number), -12, 0);
  ctx.restore();
  // Player marker.
  if (car.isPlayer) {
    ctx.save();
    ctx.translate(car.x, car.y - 34);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(0, 8);
    ctx.lineTo(-7, -4);
    ctx.lineTo(7, -4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

function drawParticles(ctx, particles) {
  for (const p of particles) {
    const a = Math.max(0, p.life / p.max);
    if (p.kind === 'smoke') {
      ctx.fillStyle = `rgba(220,220,220,${0.5 * a})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (1.6 - a * 0.6), 0, Math.PI * 2);
      ctx.fill();
    } else if (p.kind === 'spark') {
      ctx.fillStyle = `rgba(255,200,60,${a})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 2.5, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = `rgba(140,110,60,${0.55 * a})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function formatTime(ms) {
  if (ms === null || ms === undefined) return '--:--.--';
  const total = Math.max(0, ms) / 1000;
  const m = Math.floor(total / 60);
  const s = total - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
}

function drawMinimap(ctx, cars, x, y, w, h) {
  const sx = w / TRACK.worldW;
  const sy = h / TRACK.worldH;
  ctx.save();
  ctx.fillStyle = 'rgba(10,14,10,0.72)';
  ctx.beginPath();
  ctx.roundRect(x - 8, y - 8, w + 16, h + 16, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i < TRACK.count; i++) {
    const px = x + TRACK.pts[i][0] * sx;
    const py = y + TRACK.pts[i][1] * sy;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.stroke();
  for (const car of cars) {
    ctx.fillStyle = car.isPlayer ? '#ffffff' : car.color;
    ctx.beginPath();
    ctx.arc(x + car.x * sx, y + car.y * sy, car.isPlayer ? 5 : 4, 0, Math.PI * 2);
    ctx.fill();
    if (car.isPlayer) {
      ctx.strokeStyle = '#111111';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }
  ctx.restore();
}

export function drawWorld(ctx, view) {
  const { cam, cars, particles } = view;
  ctx.save();
  ctx.scale(cam.zoom, cam.zoom);
  ctx.translate(-cam.x, -cam.y);
  drawGrass(ctx, cam);
  drawTrack(ctx);
  drawParticles(ctx, particles);
  const sorted = [...cars].sort((a, b) => a.y - b.y);
  for (const car of sorted) drawCar(ctx, car);
  ctx.restore();
}

export function drawHud(ctx, view) {
  const { player, cars, raceTimeMs, message, messageSub, speedKmh, position, muted } = view;
  ctx.save();
  ctx.textBaseline = 'alphabetic';
  // Top-left: lap + times.
  ctx.fillStyle = 'rgba(8,12,8,0.62)';
  ctx.beginPath();
  ctx.roundRect(18, 16, 250, 108, 12);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 40px Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`LAP ${Math.min(player.lap, LAPS)}/${LAPS}`, 34, 60);
  ctx.font = '700 19px Arial, sans-serif';
  ctx.fillStyle = '#cfe6cf';
  ctx.fillText(`TIME  ${formatTime(raceTimeMs)}`, 34, 90);
  ctx.fillText(`BEST  ${formatTime(player.bestLapMs)}`, 34, 114);
  // Top-centre: speed.
  ctx.fillStyle = 'rgba(8,12,8,0.62)';
  ctx.beginPath();
  ctx.roundRect(W / 2 - 110, 16, 220, 92, 12);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 52px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(String(Math.round(speedKmh)), W / 2, 72);
  ctx.font = '700 17px Arial, sans-serif';
  ctx.fillStyle = '#ffd94d';
  ctx.fillText('km/h', W / 2, 96);
  // Top-right: position + minimap.
  ctx.fillStyle = 'rgba(8,12,8,0.62)';
  ctx.beginPath();
  ctx.roundRect(W - 268, 16, 250, 176, 12);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 34px Arial, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(`P${position}`, W - 34, 56);
  ctx.font = '700 15px Arial, sans-serif';
  ctx.fillStyle = '#cfe6cf';
  ctx.textAlign = 'left';
  ctx.fillText('POSITION', W - 250, 56);
  drawMinimap(ctx, cars, W - 250, 66, 214, 112);
  // Centre message (countdown, FINAL LAP, FINISH).
  if (message) {
    ctx.font = '900 84px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 10;
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.strokeText(message, W / 2, H / 2 - 40);
    ctx.fillStyle = message === 'GO!' ? '#7dff6a' : '#ffffff';
    ctx.fillText(message, W / 2, H / 2 - 40);
    if (messageSub) {
      ctx.font = '700 26px Arial, sans-serif';
      ctx.fillStyle = '#ffd94d';
      ctx.fillText(messageSub, W / 2, H / 2 + 4);
    }
  }
  // Bottom hint.
  ctx.font = '700 15px Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.fillText('WASD / Arrows drive   •   SPACE drift   •   R restart   •   M sound ' + (muted ? '(OFF)' : '(ON)'), 20, H - 18);
  ctx.restore();
}

export function drawTitle(ctx, view) {
  const { bestLapMs } = view;
  ctx.save();
  ctx.fillStyle = 'rgba(6,10,6,0.55)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd94d';
  ctx.font = '900 26px Arial, sans-serif';
  ctx.fillText('WELCOME TO', W / 2, 150);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 92px Arial, sans-serif';
  ctx.lineWidth = 12;
  ctx.strokeStyle = 'rgba(0,0,0,0.6)';
  ctx.strokeText('EMBER RIDGE', W / 2, 250);
  ctx.fillText('EMBER RIDGE', W / 2, 250);
  ctx.fillStyle = '#ffd94d';
  ctx.font = '900 44px Arial, sans-serif';
  ctx.fillText('GRAND PRIX', W / 2, 306);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 22px Arial, sans-serif';
  ctx.fillText('3 laps  •  4 cars  •  one ribbon of trouble', W / 2, 352);
  if (bestLapMs) {
    ctx.fillStyle = '#7dff6a';
    ctx.font = '700 20px Arial, sans-serif';
    ctx.fillText(`Your best lap: ${formatTime(bestLapMs)}`, W / 2, 388);
  }
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 30px Arial, sans-serif';
  ctx.fillText('PRESS ENTER OR CLICK START', W / 2, 452);
  ctx.font = '700 19px Arial, sans-serif';
  ctx.fillStyle = '#cfe6cf';
  ctx.fillText('W A S D or Arrow Keys to drive  •  SPACE to drift  •  brake early, the hairpin bites', W / 2, 496);
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.font = '700 16px Arial, sans-serif';
  ctx.fillText('Beat Vega, Nova and Orion — and the clock.', W / 2, 528);
  ctx.restore();
}

export function drawResults(ctx, view) {
  const { standings, player } = view;
  ctx.save();
  ctx.fillStyle = 'rgba(6,10,6,0.72)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd94d';
  ctx.font = '900 54px Arial, sans-serif';
  ctx.fillText('RACE OVER', W / 2, 130);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 24px Arial, sans-serif';
  const place = standings.findIndex((c) => c.isPlayer) + 1;
  ctx.fillText(place === 1 ? 'You won the Ember Ridge Grand Prix!' : `You finished P${place} — the ridge keeps its secrets.`, W / 2, 172);
  // Standings table.
  const x0 = W / 2 - 260;
  ctx.textAlign = 'left';
  ctx.font = '700 24px Arial, sans-serif';
  standings.forEach((c, i) => {
    const y = 230 + i * 52;
    ctx.fillStyle = c.isPlayer ? 'rgba(255,217,77,0.25)' : 'rgba(255,255,255,0.08)';
    ctx.beginPath();
    ctx.roundRect(x0, y - 30, 520, 42, 8);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillText(`P${i + 1}`, x0 + 16, y);
    ctx.fillStyle = c.color;
    ctx.beginPath();
    ctx.arc(x0 + 90, y - 8, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillText(`${c.name}${c.isPlayer ? '  (YOU)' : ''}`, x0 + 112, y);
    ctx.textAlign = 'right';
    ctx.fillText(formatTime(c.finishMs), x0 + 504, y);
    ctx.textAlign = 'left';
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = '#cfe6cf';
  ctx.font = '700 20px Arial, sans-serif';
  ctx.fillText(`Your best lap: ${formatTime(player.bestLapMs)}`, W / 2, 470);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 26px Arial, sans-serif';
  ctx.fillText('PRESS R TO RACE AGAIN', W / 2, 530);
  ctx.restore();
}

export { formatTime, W, H };
