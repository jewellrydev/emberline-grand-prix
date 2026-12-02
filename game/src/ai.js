// AI drivers: follow the racing line with per-driver skill/aggression,
// occasional mistakes (wide line, rare spin) and gentle rubber-banding
// so the field stays close to the player.

import { pointAt, turnAhead, headingAt } from './tracks.js';
import { mulberry32 } from './rng.js';

const DRIVERS = [
  { skill: 0.97, aggression: 0.9, mistakeRate: 0.05 }, // Vex
  { skill: 0.94, aggression: 0.7, mistakeRate: 0.09 }, // Mara
  { skill: 0.90, aggression: 0.8, mistakeRate: 0.12 }, // Juno
  { skill: 0.86, aggression: 0.6, mistakeRate: 0.16 }, // Rook
  { skill: 0.82, aggression: 0.9, mistakeRate: 0.20 }, // Pip
];

export function makeAi(car, driverIdx, seed) {
  const d = DRIVERS[driverIdx % DRIVERS.length];
  return {
    ...d, rng: mulberry32(seed + driverIdx * 7919),
    wideUntil: 0, spinUntil: 0, nextMistake: 4 + mulberry32(seed + driverIdx)() * 8,
    lineOffset: 0, targetOffset: 0,
  };
}

// Returns the input for this AI car this step.
export function aiInput(car, track, player, dt, now, raceTime) {
  const ai = car.ai;
  if (car.spin > 0) {
    car.spin -= dt;
    return { throttle: 0, brake: 0.4, steer: 1, handbrake: false };
  }

  // Mistakes: schedule a wide line or (rarely) a spin.
  if (raceTime > ai.nextMistake) {
    ai.nextMistake = raceTime + 6 + ai.rng() * 14;
    const roll = ai.rng();
    if (roll < ai.mistakeRate * 0.25) {
      car.spin = 0.9; // rare spin: car rotates, loses speed
    } else if (roll < ai.mistakeRate) {
      ai.wideUntil = raceTime + 1.2 + ai.rng() * 1.2;
      ai.targetOffset = (ai.rng() < 0.5 ? -1 : 1) * (track.width * 0.32);
    }
  }
  const wide = raceTime < ai.wideUntil ? ai.targetOffset : 0;

  // Rubber-band: gently faster when behind the player, slower when ahead.
  let band = 1;
  if (player && !player.finished) {
    const gap = player.totalDist - car.totalDist;
    if (gap > 300) band = 1.06;
    else if (gap > 120) band = 1.03;
    else if (gap < -400) band = 0.94;
    else if (gap < -200) band = 0.97;
  }

  const spd = Math.abs(car.speed);
  const look = 90 + spd * 0.55;
  const ahead = pointAt(track, car.totalDist + look);
  const h = headingAt(track, ahead.idx);
  const nx = Math.cos(h + Math.PI / 2), ny = Math.sin(h + Math.PI / 2);
  const tx = ahead.x + nx * wide, ty = ahead.y + ny * wide;

  const desired = Math.atan2(ty - car.y, tx - car.x);
  let diff = desired - car.angle;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;
  const steer = Math.max(-1, Math.min(1, diff * 2.4));

  // Brake early for corners: the sharper the turn ahead, the earlier we lift.
  const turn = Math.abs(turnAhead(track, ahead.idx, 260));
  const cornerSpeed = 560 - Math.min(1, turn / 1.1) * 330;
  const top = car.def.topSpeed * ai.skill * band;
  const want = Math.min(top, cornerSpeed);
  const throttle = spd < want ? 1 : 0;
  const brake = spd > want + 60 ? 0.9 : 0;
  return { throttle, brake, steer, handbrake: false };
}
