// Deterministic screenshot hooks: ?shot=start|play|end and ?seed=N.
// Default (no ?shot) is the normal interactive game starting at the menu.

import { pointAt } from './tracks.js';

export function applyShot(game, params, hooks) {
  const shot = params.get('shot');
  if (!shot) return;
  const trackIdx = parseInt(params.get('track') || '0', 10);
  if (Number.isFinite(trackIdx) && trackIdx >= 0 && trackIdx < 3) game.trackIdx = trackIdx;

  if (shot === 'start') {
    // Menu over the track, cars lined up on the grid at the start line.
    game.state = 'menu';
    hooks.setupRace();
    const s = pointAt(game.track, 0);
    game.cam.x = Math.max(0, Math.min(2600 - 1280, s.x - 640));
    game.cam.y = Math.max(0, Math.min(1600 - 720, s.y - 360));
  } else if (shot === 'play') {
    // Mid-race, lap 2, field bunched mid-pack at speed, player drifting.
    hooks.setupRace();
    game.state = 'racing';
    game.raceTime = 96.4;
    const mid = game.track.length * 0.52;
    const offsets = [30, -90, 90, -30, 120, -120]; // player mid-pack: P3/6
    game.cars.forEach((car, i) => {
      const d = mid + offsets[i] + (i % 2 === 0 ? 18 : -18);
      const p = pointAt(game.track, d);
      const nx = Math.cos(p.heading + Math.PI / 2), ny = Math.sin(p.heading + Math.PI / 2);
      const side = (i % 3 - 1) * 26;
      car.x = p.x + nx * side; car.y = p.y + ny * side;
      car.angle = p.heading + (i === 0 ? 0.35 : (i % 2 === 0 ? 0.06 : -0.06));
      const spd = 470 + i * 8;
      car.vx = Math.cos(car.angle) * spd; car.vy = Math.sin(car.angle) * spd;
      car.speed = spd;
      car.lap = 2; car.totalDist = d; car.lapStart = 61.2;
      car.bestLap = 61.2 + i * 0.7;
      car.lastIdx = p.idx;
      car.boost = 0;
    });
    const p = game.player;
    p.drifting = true;
    p.handbrake = true;
    // Pre-lay tire marks + sparks behind the player so the drift reads.
    for (let k = 0; k < 26; k++) {
      const bx = p.x - Math.cos(p.angle) * (18 + k * 9);
      const by = p.y - Math.sin(p.angle) * (18 + k * 9);
      const px = -Math.sin(p.angle), py = Math.cos(p.angle);
      for (const s of [-9, 9]) {
        p.marks.push({ x1: bx + px * s, y1: by + py * s, x2: bx + px * s - 4, y2: by + py * s - 4, life: 1 });
      }
      if (k % 2 === 0) {
        p.sparks.push({ x: bx + (k % 5 - 2) * 6, y: by + (k % 3 - 1) * 8, vx: 40, vy: -30, life: 0.5 });
      }
    }
    game.cam.x = Math.max(0, Math.min(2600 - 1280, p.x - 640));
    game.cam.y = Math.max(0, Math.min(1600 - 720, p.y - 360));
    // Freeze the race clock for the still shot: keep rendering the state.
    game.positions = [...game.cars].sort((a, b) => (b.lap * 1e9 + b.totalDist) - (a.lap * 1e9 + a.totalDist));
    game.frozen = true;
  } else if (shot === 'end') {
    // Finished race with a full results table.
    hooks.setupRace();
    game.state = 'racing';
    game.raceTime = 187.342;
    game.cars.forEach((car, i) => {
      car.lap = 4; car.finished = true;
      car.finishTime = 181.204 + i * 2.317;
      car.bestLap = 58.412 + i * 1.13;
      car.lapStart = 0;
      const d = game.track.length * 0.98 - i * 40;
      const p = pointAt(game.track, d);
      car.x = p.x; car.y = p.y; car.angle = p.heading;
      car.vx = 0; car.vy = 0; car.speed = 0; car.totalDist = d; car.lastIdx = p.idx;
    });
    // Player wins the shot.
    game.cars[0].finishTime = 181.204;
    game.cars[0].bestLap = 58.412;
    hooks.finishRace();
    game.frozen = true;
    const s = pointAt(game.track, game.track.length * 0.98);
    game.cam.x = Math.max(0, Math.min(2600 - 1280, s.x - 640));
    game.cam.y = Math.max(0, Math.min(1600 - 720, s.y - 360));
  }
}
