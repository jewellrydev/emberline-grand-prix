// Car physics + drawing by silhouette type.
// Arcade velocity model: forward drive force, lateral grip kills sideways
// slide; handbrake drops grip so the car drifts, lays tire marks and sparks.

import { closestPoint, distAt, headingAt } from './tracks.js';

export const CAR_DEFS = [
  { name: 'You',       color: '#ffcf2e', silhouette: 'wedge',      topSpeed: 560 },
  { name: 'Vex',       color: '#e63b2e', silhouette: 'coupe',      topSpeed: 548 },
  { name: 'Mara',      color: '#2e7fd6', silhouette: 'hatchback',  topSpeed: 552 },
  { name: 'Juno',      color: '#8a4fd0', silhouette: 'longtail',   topSpeed: 540 },
  { name: 'Rook',      color: '#1fae6b', silhouette: 'openwheel',  topSpeed: 556 },
  { name: 'Pip',       color: '#ff7a1a', silhouette: 'pickup',     topSpeed: 534 },
];

export function createCar(def, track, gridSlot, totalGrid) {
  // Grid: two columns behind the start line, staggered.
  const back = 40 + Math.floor(gridSlot / 2) * 62;
  const side = gridSlot % 2 === 0 ? -26 : 26;
  const d = -back;
  const i = ((Math.round((d / track.length) * track.pts.length) % track.pts.length) + track.pts.length) % track.pts.length;
  const p = track.pts[i];
  const h = headingAt(track, i);
  const nx = Math.cos(h + Math.PI / 2), ny = Math.sin(h + Math.PI / 2);
  return {
    def, track,
    x: p[0] + nx * side, y: p[1] + ny * side,
    angle: h, vx: 0, vy: 0,
    speed: 0,                 // forward speed (px/s), signed
    lap: 1, totalDist: 0,     // unwrapped distance along centerline
    lastIdx: i, finished: false, finishTime: 0, bestLap: 0, lapStart: 0,
    offTrack: false, drifting: false, spin: 0, boost: 0,
    marks: [],                // tire-mark segments {x1,y1,x2,y2,life}
    sparks: [],               // spark particles {x,y,vx,vy,life}
    dust: [],                 // dust puffs {x,y,life,size}
    ai: null,
  };
}

export function carSpeedKmh(car) { return Math.round(Math.abs(car.speed) * 0.32); }

// One physics step. input: {throttle 0..1, brake 0..1, steer -1..1, handbrake bool}
export function stepCar(car, input, dt, track, now) {
  const top = car.def.topSpeed * (car.boost > 0 ? 1.35 : 1);
  const near = closestPoint(track, car.x, car.y, 2);
  const off = near.dist > track.width / 2;
  car.offTrack = off;

  const fx = Math.cos(car.angle), fy = Math.sin(car.angle);
  let fwd = car.vx * fx + car.vy * fy;          // forward velocity
  let lat = -car.vx * fy + car.vy * fx;         // lateral velocity

  // Drive / brake.
  if (input.throttle > 0) fwd += 620 * input.throttle * dt * (fwd < top ? 1 : 0.15);
  if (input.brake > 0) fwd -= (fwd > 0 ? 900 : 420) * input.brake * dt;
  if (input.throttle <= 0 && input.brake <= 0) fwd -= fwd * 0.35 * dt; // coast drag
  fwd -= fwd * 0.12 * dt;                                            // air drag
  if (off) fwd -= fwd * 0.9 * dt;                                    // gravel drag
  if (fwd > top) fwd = top;
  if (fwd < -140) fwd = -140;

  // Steering: sharper at low speed, needs motion; handbrake loosens the rear.
  const spd = Math.abs(fwd);
  const steerAuthority = Math.min(1, spd / 120);
  const steerRate = 2.6 * (1 - Math.min(0.45, spd / 1400));
  car.angle += input.steer * steerRate * steerAuthority * dt * (fwd < 0 ? -1 : 1);

  // Drift: handbrake + steering at speed => low lateral grip, slide + marks + sparks.
  const wantDrift = input.handbrake && spd > 200 && Math.abs(input.steer) > 0.25;
  car.drifting = wantDrift;
  const grip = wantDrift ? 1.6 : (off ? 4.5 : 9.5);
  lat *= Math.exp(-grip * dt);

  const nfx = Math.cos(car.angle), nfy = Math.sin(car.angle);
  car.vx = nfx * fwd - nfy * lat;
  car.vy = nfy * fwd + nfx * lat;
  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.speed = fwd;

  if (car.boost > 0) car.boost -= dt;

  // Tire marks + sparks while drifting.
  if (wantDrift) {
    const bx = car.x - nfx * 16, by = car.y - nfy * 16;
    const px = -nfy, py = nfx;
    for (const s of [-9, 9]) {
      car.marks.push({ x1: bx + px * s, y1: by + py * s, x2: bx + px * s - car.vx * dt, y2: by + py * s - car.vy * dt, life: 1 });
    }
    if (Math.random() < 0.6) {
      car.sparks.push({ x: bx + (Math.random() - 0.5) * 20, y: by + (Math.random() - 0.5) * 20,
        vx: (Math.random() - 0.5) * 260, vy: (Math.random() - 0.5) * 260, life: 0.5 });
    }
  }
  if (off && spd > 120 && Math.random() < 0.5) {
    car.dust.push({ x: car.x - nfx * 14 + (Math.random() - 0.5) * 24, y: car.y - nfy * 14 + (Math.random() - 0.5) * 24, life: 0.7, size: 8 + Math.random() * 10 });
  }
  for (const arr of [car.marks, car.sparks, car.dust]) {
    for (let i = arr.length - 1; i >= 0; i--) {
      const p = arr[i];
      p.life -= dt * (arr === car.marks ? 0.12 : 1.6);
      if (p.vx !== undefined) { p.x += p.vx * dt; p.y += p.vy * dt; }
      if (p.life <= 0) arr.splice(i, 1);
    }
  }
  if (car.marks.length > 400) car.marks.splice(0, car.marks.length - 400);

  // Lap progress: unwrapped distance along the centerline.
  const n = track.pts.length;
  let di = near.idx - car.lastIdx;
  if (di > n / 2) di -= n;
  if (di < -n / 2) di += n;
  car.totalDist += (di / n) * track.length;
  car.lastIdx = near.idx;
  car.centerDist = near.dist;
  return near;
}

// Simple pairwise push so cars cannot pass through each other.
export function collideCars(cars) {
  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i], b = cars[j];
      const dx = b.x - a.x, dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      const min = 34;
      if (d > 0.01 && d < min) {
        const push = (min - d) / 2;
        const ux = dx / d, uy = dy / d;
        a.x -= ux * push; a.y -= uy * push;
        b.x += ux * push; b.y += uy * push;
        const rel = (b.vx - a.vx) * ux + (b.vy - a.vy) * uy;
        if (rel < 0) {
          a.vx -= ux * rel * 0.6; a.vy -= uy * rel * 0.6;
          b.vx += ux * rel * 0.6; b.vy += uy * rel * 0.6;
        }
      }
    }
  }
}

// --- Drawing: one distinct silhouette per car type. Length ~44px, width ~22px. ---
export function drawCar(ctx, car) {
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.angle);
  const c = car.def.color;
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(2, 3, 24, 13, 0, 0, Math.PI * 2); ctx.fill();
  const s = car.def.silhouette;
  ctx.fillStyle = c;
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.lineWidth = 1.5;
  if (s === 'wedge') {
    poly(ctx, [[24, 0], [8, -11], [-20, -11], [-22, -7], [-22, 7], [-20, 11], [8, 11]]);
  } else if (s === 'hatchback') {
    roundRect(ctx, -22, -11, 44, 22, 8);
    ctx.fillStyle = '#20242c'; roundRect(ctx, -6, -9, 18, 18, 4);
  } else if (s === 'longtail') {
    poly(ctx, [[28, -6], [20, -10], [-26, -10], [-28, -6], [-28, 6], [-26, 10], [20, 10], [28, 6]]);
    ctx.fillStyle = '#20242c'; roundRect(ctx, 2, -8, 16, 16, 3);
  } else if (s === 'coupe') {
    roundRect(ctx, -21, -10, 42, 20, 9);
    ctx.fillStyle = '#20242c'; roundRect(ctx, -2, -8, 14, 16, 5);
  } else if (s === 'openwheel') {
    // Narrow body + four exposed wheels.
    ctx.fillStyle = '#111'; for (const [wx, wy] of [[12, -13], [12, 13], [-12, -13], [-12, 13]]) roundRect(ctx, wx - 5, wy - 4, 10, 8, 2);
    ctx.fillStyle = c; poly(ctx, [[22, 0], [10, -7], [-18, -7], [-22, -3], [-22, 3], [-18, 7], [10, 7]]);
    ctx.fillStyle = '#20242c'; roundRect(ctx, -4, -5, 12, 10, 3);
    ctx.fillStyle = c; roundRect(ctx, -24, -2, 6, 4, 1);
  } else { // pickup
    roundRect(ctx, -22, -10, 44, 20, 4);
    ctx.fillStyle = '#20242c'; roundRect(ctx, 6, -8, 12, 16, 2);
    ctx.strokeStyle = 'rgba(0,0,0,0.4)'; ctx.strokeRect(-20, -8, 18, 16);
  }
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillRect(20, -8, 3, 4); ctx.fillRect(20, 4, 3, 4); // headlights
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 9px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(car.def.name[0], -2, 0);
  ctx.restore();
}

function poly(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath(); ctx.fill(); ctx.stroke();
}
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath(); ctx.fill(); ctx.stroke();
}
