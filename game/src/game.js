// Game state machine: menu → countdown → racing → finished, plus pause.
// Main loop, lap/position/timing logic, menu buttons, results table.

import { TRACKS, pointAt, headingAt } from './tracks.js';
import { CAR_DEFS, createCar, stepCar, collideCars } from './car.js';
import { makeAi, aiInput } from './ai.js';
import { drawWorld, drawHud, drawCountdown, fmtTime } from './render.js';
import { createInput } from './input.js';
import { ensureAudio, engineSound, beep, silence } from './audio.js';
import { applyShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const input = createInput(canvas);

export const game = {
  state: 'menu',           // menu | countdown | racing | finished | paused
  trackIdx: 0,
  track: TRACKS[0],
  cars: [], player: null,
  positions: [],
  raceTime: 0, countdownT: 0, countdownLights: 0, lastBeep: -1,
  wrongWay: false, cam: { x: 0, y: 0 },
  results: [], menuButtons: [],
  seed: 20261202,
};

function setupRace() {
  game.track = TRACKS[game.trackIdx];
  game.cars = CAR_DEFS.map((def, i) => {
    const car = createCar(def, game.track, i, CAR_DEFS.length);
    if (i > 0) car.ai = makeAi(car, i - 1, game.seed);
    car.lapStart = 0; car.bestLap = 0; car.totalDist = 0;
    return car;
  });
  game.player = game.cars[0];
  game.positions = [...game.cars];
  game.raceTime = 0; game.results = []; game.wrongWay = false;
  centerCameraOn(game.player);
}

function centerCameraOn(car) {
  game.cam.x = Math.max(0, Math.min(2600 - 1280, car.x - 640));
  game.cam.y = Math.max(0, Math.min(1600 - 720, car.y - 360));
}

function startCountdown() {
  setupRace();
  game.state = 'countdown';
  game.countdownT = 0; game.countdownLights = 0; game.lastBeep = -1;
}

function updatePositions() {
  game.positions = [...game.cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return (b.lap * 1e9 + b.totalDist) - (a.lap * 1e9 + a.totalDist);
  });
}

function stepRace(dt) {
  game.raceTime += dt;
  const p = game.player;
  input.poll();
  const pin = {
    throttle: input.up ? 1 : 0,
    brake: input.down ? 1 : 0,
    steer: (input.left ? -1 : 0) + (input.right ? 1 : 0),
    handbrake: input.handbrake,
  };
  for (const car of game.cars) {
    if (car.finished) continue;
    if (car.spin > 0) {
      car.spin -= dt;
      car.angle += 6 * dt;
      car.vx *= 0.98; car.vy *= 0.98;
      car.x += car.vx * dt; car.y += car.vy * dt;
      continue;
    }
    const inp = car === p ? pin : aiInput(car, game.track, p, dt, game.raceTime, game.raceTime);
    const prevLapDist = car.totalDist;
    stepCar(car, inp, dt, game.track, game.raceTime);
    // Boost pads: crossing one gives a 2.5s boost.
    for (const b of game.track.boosts) {
      const before = ((prevLapDist % game.track.length) + game.track.length) % game.track.length;
      const after = ((car.totalDist % game.track.length) + game.track.length) % game.track.length;
      if (before < b.at && after >= b.at) car.boost = 2.5;
    }
    // Lap crossing: totalDist wraps past a full lap.
    if (Math.floor(car.totalDist / game.track.length) + 1 > car.lap) {
      car.lap = Math.floor(car.totalDist / game.track.length) + 1;
      const lapTime = game.raceTime - car.lapStart;
      if (lapTime > 5 && (!car.bestLap || lapTime < car.bestLap)) car.bestLap = lapTime;
      car.lapStart = game.raceTime;
      if (car.lap > 3) {
        car.finished = true;
        car.finishTime = game.raceTime;
        if (car === p) finishRace();
      }
    }
  }
  collideCars(game.cars);
  updatePositions();

  // Wrong-way: player heading opposite the centerline heading.
  const nearIdx = p.lastIdx;
  const th = headingAt(game.track, nearIdx);
  let diff = p.angle - th;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;
  game.wrongWay = Math.abs(p.speed) > 80 && Math.abs(diff) > 2.2;

  // Camera follows the player smoothly.
  const tx = Math.max(0, Math.min(2600 - 1280, p.x - 640));
  const ty = Math.max(0, Math.min(1600 - 720, p.y - 360));
  game.cam.x += (tx - game.cam.x) * Math.min(1, dt * 5);
  game.cam.y += (ty - game.cam.y) * Math.min(1, dt * 5);

  engineSound(Math.min(1, Math.abs(p.speed) / p.def.topSpeed), p.drifting);
}

function finishRace() {
  game.state = 'finished';
  silence();
  // Results: finished cars by finish time, then the rest by progress.
  const done = game.cars.filter((c) => c.finished).sort((a, b) => a.finishTime - b.finishTime);
  const rest = game.cars.filter((c) => !c.finished).sort((a, b) => (b.lap * 1e9 + b.totalDist) - (a.lap * 1e9 + a.totalDist));
  const order = [...done, ...rest];
  const winnerTime = order[0].finishTime || game.raceTime;
  game.results = order.map((c, i) => ({
    pos: i + 1, name: c.def.name, color: c.def.color,
    bestLap: c.bestLap, gap: c.finished ? (c.finishTime - winnerTime) : null,
  }));
}

// --- Menu / results drawing (canvas, clickable buttons) ---
function drawMenu() {
  const W = 1280, H = 720;
  ctx.save();
  ctx.fillStyle = 'rgba(6,8,14,0.62)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffd94d';
  ctx.font = 'bold 64px system-ui, sans-serif';
  ctx.fillText('EMBERLINE GRAND PRIX', W / 2, 96);
  ctx.fillStyle = '#fff';
  ctx.font = '24px system-ui, sans-serif';
  ctx.fillText('3 tracks  ·  6 cars  ·  3 laps  ·  9 boost pads  ·  drift, dust & sparks', W / 2, 148);
  ctx.font = '20px system-ui, sans-serif';
  ctx.fillStyle = '#c8ccd4';
  ctx.fillText('Arrows / WASD to drive · Space to drift · P pause · R restart', W / 2, 182);

  game.menuButtons = [];
  TRACKS.forEach((t, i) => {
    const bx = 190 + i * 320, by = 240, bw = 280, bh = 150;
    const sel = i === game.trackIdx;
    ctx.fillStyle = sel ? 'rgba(255,217,77,0.92)' : 'rgba(20,24,34,0.92)';
    ctx.strokeStyle = sel ? '#fff' : '#555';
    ctx.lineWidth = sel ? 4 : 2;
    ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 12); ctx.fill(); ctx.stroke();
    ctx.fillStyle = sel ? '#111' : '#fff';
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.fillText(t.name, bx + bw / 2, by + 42);
    ctx.font = '18px system-ui, sans-serif';
    ctx.fillStyle = sel ? '#333' : '#c8ccd4';
    ctx.fillText(t.tagline, bx + bw / 2, by + 80);
    ctx.fillText(sel ? '● SELECTED' : 'click to select', bx + bw / 2, by + 116);
    game.menuButtons.push({ x: bx, y: by, w: bw, h: bh, track: i });
  });

  const sb = { x: W / 2 - 160, y: 450, w: 320, h: 70 };
  ctx.fillStyle = '#39d353';
  ctx.beginPath(); ctx.roundRect(sb.x, sb.y, sb.w, sb.h, 12); ctx.fill();
  ctx.fillStyle = '#06210c'; ctx.font = 'bold 30px system-ui, sans-serif';
  ctx.fillText('▶  START RACE', W / 2, sb.y + 36);
  game.menuButtons.push({ ...sb, start: true });

  ctx.fillStyle = '#c8ccd4'; ctx.font = '18px system-ui, sans-serif';
  ctx.fillText('6 drivers — You (yellow wedge) vs Vex, Mara, Juno, Rook & Pip', W / 2, 570);
  ctx.restore();
}

function drawResults() {
  const W = 1280, H = 720;
  ctx.save();
  ctx.fillStyle = 'rgba(6,8,14,0.72)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffd94d'; ctx.font = 'bold 52px system-ui, sans-serif';
  ctx.fillText('RACE RESULTS', W / 2, 90);
  ctx.fillStyle = '#fff'; ctx.font = '22px system-ui, sans-serif';
  ctx.fillText(`${game.track.name} · 3 laps`, W / 2, 140);
  const x0 = 340, y0 = 190, rowH = 52;
  ctx.textAlign = 'left';
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.fillStyle = '#9aa0aa';
  ctx.fillText('POS', x0, y0); ctx.fillText('DRIVER', x0 + 80, y0);
  ctx.fillText('BEST LAP', x0 + 300, y0); ctx.fillText('GAP', x0 + 470, y0);
  game.results.forEach((r, i) => {
    const y = y0 + 34 + i * rowH;
    if (r.name === 'You') { ctx.fillStyle = 'rgba(255,217,77,0.18)'; ctx.fillRect(x0 - 16, y - 22, 620, 44); }
    ctx.fillStyle = '#fff'; ctx.font = 'bold 24px system-ui, sans-serif';
    ctx.fillText(`P${r.pos}`, x0, y);
    ctx.fillStyle = r.color;
    ctx.beginPath(); ctx.arc(x0 + 66, y, 9, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = '22px system-ui, sans-serif';
    ctx.fillText(r.name, x0 + 86, y);
    ctx.fillText(r.bestLap ? fmtTime(r.bestLap) : '--:--.---', x0 + 300, y);
    ctx.fillText(r.gap === null ? 'DNF' : (r.gap === 0 ? '—' : `+${r.gap.toFixed(3)}s`), x0 + 470, y);
  });
  ctx.fillStyle = '#c8ccd4'; ctx.font = '22px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('Press R to race again · click a track in the menu to switch', W / 2, 600);
  ctx.restore();
}

function handleMenuClick(click) {
  for (const b of game.menuButtons) {
    if (click.x >= b.x && click.x <= b.x + b.w && click.y >= b.y && click.y <= b.y + b.h) {
      if (b.start) { ensureAudio(); startCountdown(); return; }
      if (b.track !== undefined) { game.trackIdx = b.track; setupRace(); }
    }
  }
}

function frame(t) {
  const dt = Math.min(0.05, (t - (frame.last || t)) / 1000 || 0.016);
  frame.last = t;
  input.poll();

  if (input.consumeKey('KeyP') || input.consumeKey('Escape')) {
    if (game.state === 'racing') { game.state = 'paused'; silence(); }
    else if (game.state === 'paused') game.state = 'racing';
  }
  if (input.consumeKey('KeyR')) {
    if (game.state === 'racing' || game.state === 'finished' || game.state === 'paused') startCountdown();
  }
  const click = input.consumeClick();
  if (click) {
    ensureAudio();
    if (game.state === 'menu') handleMenuClick(click);
    else if (game.state === 'finished') { game.state = 'menu'; setupRace(); }
  }
  input.clearPressed();

  if (game.state === 'countdown' && !game.frozen) {
    game.countdownT += dt;
    const lights = Math.min(3, Math.floor(game.countdownT / 0.7));
    if (lights !== game.countdownLights) {
      game.countdownLights = lights;
      beep(false);
    }
    if (game.countdownT >= 2.1) {
      game.state = 'racing';
      game.raceTime = 0;
      for (const c of game.cars) { c.lapStart = 0; }
      beep(true);
    }
  } else if (game.state === 'racing' && !game.frozen) {
    stepRace(dt);
  }

  // Render.
  ctx.clearRect(0, 0, 1280, 720);
  drawWorld(ctx, game, game.cam);
  if (game.state === 'menu') { drawHud(ctx, game); drawMenu(); }
  else if (game.state === 'countdown') { drawHud(ctx, game); drawCountdown(ctx, game); }
  else if (game.state === 'racing') { drawHud(ctx, game); }
  else if (game.state === 'finished') { drawHud(ctx, game); drawResults(); }
  else if (game.state === 'paused') {
    drawHud(ctx, game);
    ctx.fillStyle = 'rgba(6,8,14,0.6)'; ctx.fillRect(0, 0, 1280, 720);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 56px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.fillText('PAUSED', 640, 360);
  }
  requestAnimationFrame(frame);
}

// Boot.
setupRace();
const params = new URLSearchParams(location.search);
const seedParam = parseInt(params.get('seed') || '', 10);
if (Number.isFinite(seedParam)) game.seed = seedParam;
applyShot(game, params, { setupRace, startCountdown, finishRace, centerCameraOn });
requestAnimationFrame(frame);
