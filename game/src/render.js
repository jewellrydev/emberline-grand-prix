// All canvas drawing: ground, track, scenery, cars, HUD, minimap, menus.
// HUD elements are drawn on the canvas (never over the road) so screenshots
// always show lap, speed, position and time.

import { drawCar, carSpeedKmh } from './car.js';
import { pointAt, headingAt } from './tracks.js';

export function drawWorld(ctx, game, cam) {
  const track = game.track;
  const pal = track.palette;
  ctx.save();
  ctx.translate(-cam.x, -cam.y);

  // Ground: two-tone checker of big soft patches for texture.
  ctx.fillStyle = pal.ground;
  ctx.fillRect(cam.x - 40, cam.y - 40, 1360, 800);
  ctx.fillStyle = pal.ground2;
  for (let gx = Math.floor((cam.x - 40) / 260) * 260; gx < cam.x + 1320; gx += 260) {
    for (let gy = Math.floor((cam.y - 40) / 260) * 260; gy < cam.y + 760; gy += 260) {
      if (((gx / 260 + gy / 260) | 0) % 2 === 0) ctx.fillRect(gx, gy, 260, 260);
    }
  }
  // Coastal water band on the coast track.
  if (pal.water) {
    ctx.fillStyle = pal.water;
    ctx.fillRect(cam.x - 40, 1420, 1360, 220);
    ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 3;
    for (let x = Math.floor((cam.x - 40) / 90) * 90; x < cam.x + 1320; x += 90) {
      ctx.beginPath(); ctx.moveTo(x, 1460); ctx.quadraticCurveTo(x + 22, 1450, x + 45, 1460); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x + 10, 1510); ctx.quadraticCurveTo(x + 32, 1500, x + 55, 1510); ctx.stroke();
    }
  }

  drawScenery(ctx, game);
  drawTrack(ctx, game);
  drawBoosts(ctx, game);

  // Tire marks under the cars.
  for (const car of game.cars) {
    ctx.strokeStyle = 'rgba(20,20,20,0.55)';
    ctx.lineWidth = 4;
    for (const m of car.marks) {
      ctx.globalAlpha = Math.max(0, m.life);
      ctx.beginPath(); ctx.moveTo(m.x1, m.y1); ctx.lineTo(m.x2, m.y2); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  // Start/finish line (checkered) at sample 0.
  const s = pointAt(track, 0);
  drawStartLine(ctx, track, s);

  // Corner numbers.
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const cn of track.corners) {
    ctx.beginPath(); ctx.arc(cn.x, cn.y, 15, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(10,10,14,0.75)'; ctx.fill();
    ctx.fillStyle = '#ffd94d'; ctx.fillText(String(cn.n), cn.x, cn.y + 1);
  }

  // Dust puffs, then cars, then sparks.
  for (const car of game.cars) {
    for (const d of car.dust) {
      ctx.globalAlpha = Math.max(0, d.life * 0.5);
      ctx.fillStyle = '#cbb28a';
      ctx.beginPath(); ctx.arc(d.x, d.y, d.size * (1.6 - d.life), 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  for (const car of game.cars) drawCar(ctx, car);
  for (const car of game.cars) {
    for (const sp of car.sparks) {
      ctx.globalAlpha = Math.max(0, sp.life * 2);
      ctx.fillStyle = '#ffd94d';
      ctx.fillRect(sp.x - 2, sp.y - 2, 4, 4);
    }
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}

function drawTrack(ctx, game) {
  const track = game.track;
  const pal = track.palette;
  const pts = track.pts;
  const path = () => {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
  };
  // Asphalt + edge lines.
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  path(); ctx.strokeStyle = pal.asphalt; ctx.lineWidth = track.width; ctx.stroke();
  path(); ctx.strokeStyle = pal.edge; ctx.lineWidth = track.width + 6; ctx.globalAlpha = 0.9; ctx.stroke();
  ctx.globalAlpha = 1;
  path(); ctx.strokeStyle = pal.asphalt; ctx.lineWidth = track.width; ctx.stroke();
  // Centre dashes.
  ctx.setLineDash([26, 30]);
  path(); ctx.strokeStyle = pal.line; ctx.lineWidth = 3; ctx.globalAlpha = 0.75; ctx.stroke();
  ctx.setLineDash([]);
  // Kerbs on the corners: red/white blocks along the outer edge.
  for (const cn of track.corners) {
    for (let k = -3; k <= 3; k++) {
      const i = (cn.idx + k * 4 + pts.length) % pts.length;
      const h = headingAt(track, i);
      const nx = Math.cos(h + Math.PI / 2), ny = Math.sin(h + Math.PI / 2);
      const ox = pts[i][0] + nx * (track.width / 2 + 2), oy = pts[i][1] + ny * (track.width / 2 + 2);
      ctx.fillStyle = ((k + 30) % 2 === 0) ? pal.kerbA : pal.kerbB;
      ctx.save(); ctx.translate(ox, oy); ctx.rotate(h);
      ctx.fillRect(-7, -7, 14, 14); ctx.restore();
    }
  }
}

function drawStartLine(ctx, track, s) {
  const h = s.heading;
  const nx = Math.cos(h + Math.PI / 2), ny = Math.sin(h + Math.PI / 2);
  const w = track.width / 2;
  const cols = 8, rows = 2;
  const cell = (w * 2) / cols;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const along = (r - 0.5) * 12;
      const across = -w + c * cell;
      const x = s.x + Math.cos(h) * along + nx * across;
      const y = s.y + Math.sin(h) * along + ny * across;
      ctx.fillStyle = (r + c) % 2 === 0 ? '#111' : '#fff';
      ctx.save(); ctx.translate(x, y); ctx.rotate(h);
      ctx.fillRect(0, 0, 12, cell + 1); ctx.restore();
    }
  }
}

function drawBoosts(ctx, game) {
  const track = game.track;
  for (const b of track.boosts) {
    const p = pointAt(track, b.at);
    const h = p.heading;
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(h);
    if (Math.cos(h) < 0) ctx.rotate(Math.PI); // keep the BOOST label readable
    ctx.fillStyle = '#19c2ff';
    ctx.globalAlpha = 0.9;
    ctx.beginPath(); ctx.moveTo(-14, -track.width / 2 + 8); ctx.lineTo(14, -track.width / 2 + 8);
    ctx.lineTo(6, 0); ctx.lineTo(14, track.width / 2 - 8); ctx.lineTo(-14, track.width / 2 - 8);
    ctx.lineTo(-6, 0); ctx.closePath(); ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#fff'; ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('BOOST', 0, 0);
    ctx.restore();
  }
}

function drawScenery(ctx, game) {
  for (const it of game.track.scenery) {
    ctx.save(); ctx.translate(it.x, it.y); ctx.rotate(it.rot);
    const s = it.size;
    if (it.kind === 'pine' || it.kind === 'palm') {
      ctx.fillStyle = it.kind === 'pine' ? '#1d5c2e' : '#2e8b57';
      ctx.beginPath(); ctx.moveTo(0, -s); ctx.lineTo(s * 0.7, s * 0.6); ctx.lineTo(-s * 0.7, s * 0.6); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#5a3a1e'; ctx.fillRect(-s * 0.12, s * 0.5, s * 0.24, s * 0.5);
      if (it.kind === 'palm') { ctx.fillStyle = '#7a5a2e'; ctx.beginPath(); ctx.arc(0, 0, s * 0.28, 0, Math.PI * 2); ctx.fill(); }
    } else if (it.kind === 'rock') {
      ctx.fillStyle = '#8d8578';
      ctx.beginPath(); ctx.moveTo(-s * 0.6, s * 0.3); ctx.lineTo(-s * 0.2, -s * 0.5); ctx.lineTo(s * 0.5, -s * 0.3); ctx.lineTo(s * 0.6, s * 0.4); ctx.closePath(); ctx.fill();
    } else if (it.kind === 'cactus') {
      ctx.fillStyle = '#2f7d32';
      ctx.fillRect(-s * 0.15, -s, s * 0.3, s * 1.6);
      ctx.fillRect(-s * 0.7, -s * 0.3, s * 0.3, s * 0.5); ctx.fillRect(s * 0.4, -s * 0.5, s * 0.3, s * 0.5);
    } else if (it.kind === 'ember') {
      ctx.fillStyle = '#ff6a1a';
      ctx.beginPath(); ctx.arc(0, 0, s * 0.4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffd94d'; ctx.beginPath(); ctx.arc(0, 0, s * 0.2, 0, Math.PI * 2); ctx.fill();
    } else if (it.kind === 'wave') {
      ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(-s, 0); ctx.quadraticCurveTo(0, -s * 0.6, s, 0); ctx.stroke();
    }
    ctx.restore();
  }
}

// --- HUD (canvas, top strip + left column; minimap top-right, off the road) ---
export function drawHud(ctx, game) {
  const W = 1280, H = 720;
  const p = game.player;
  const pos = game.positions.indexOf(p) + 1;
  ctx.save();
  // Top bar.
  ctx.fillStyle = 'rgba(8,10,16,0.78)';
  ctx.fillRect(0, 0, W, 64);
  ctx.fillStyle = '#fff';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.fillText(`LAP ${Math.min(p.lap, 3)}/3`, 20, 34);
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.fillStyle = '#ffd94d';
  ctx.fillText(`P${pos}/6`, 170, 34);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 30px system-ui, sans-serif';
  ctx.fillText(`${carSpeedKmh(p)} km/h`, 300, 34);
  ctx.font = '20px system-ui, sans-serif';
  ctx.fillText(`TIME ${fmtTime(game.raceTime)}`, 480, 34);
  ctx.fillText(`BEST ${p.bestLap ? fmtTime(p.bestLap) : '--:--.---'}`, 700, 34);
  ctx.fillStyle = p.offTrack ? '#ff9a3c' : '#7ee2a0';
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.fillText(p.offTrack ? 'OFF TRACK — GRAVEL' : (p.drifting ? 'DRIFT!' : 'ON TRACK'), 950, 34);
  if (game.wrongWay) {
    ctx.fillStyle = '#ff4d4d'; ctx.font = 'bold 30px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('⚠ WRONG WAY ⚠', W / 2, 110);
  }
  drawMinimap(ctx, game, W - 218, 76, 200, 132);
  ctx.restore();
}

export function drawMinimap(ctx, game, x, y, w, h) {
  const track = game.track;
  ctx.save();
  ctx.fillStyle = 'rgba(8,10,16,0.72)';
  ctx.fillRect(x - 6, y - 6, w + 12, h + 12);
  ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = 1;
  ctx.strokeRect(x - 6, y - 6, w + 12, h + 12);
  const sx = w / 2600, sy = h / 1600;
  ctx.beginPath();
  track.pts.forEach((pt, i) => { if (i === 0) ctx.moveTo(x + pt[0] * sx, y + pt[1] * sy); else ctx.lineTo(x + pt[0] * sx, y + pt[1] * sy); });
  ctx.closePath();
  ctx.strokeStyle = '#cfd3da'; ctx.lineWidth = 4; ctx.stroke();
  for (const car of game.cars) {
    ctx.fillStyle = car === game.player ? '#ffd94d' : car.def.color;
    ctx.beginPath(); ctx.arc(x + car.x * sx, y + car.y * sy, car === game.player ? 5 : 3.5, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

export function fmtTime(t) {
  if (!t || t <= 0) return '0:00.000';
  const m = Math.floor(t / 60), s = Math.floor(t % 60), ms = Math.floor((t % 1) * 1000);
  return `${m}:${String(s).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}

export function drawCountdown(ctx, game) {
  const W = 1280, H = 720;
  ctx.save();
  ctx.fillStyle = 'rgba(8,10,16,0.45)';
  ctx.fillRect(0, 0, W, H);
  const lights = game.countdownLights; // 0..3 lit
  for (let i = 0; i < 3; i++) {
    const cx = W / 2 - 90 + i * 90;
    ctx.beginPath(); ctx.arc(cx, 300, 34, 0, Math.PI * 2);
    ctx.fillStyle = '#1a1d24'; ctx.fill();
    ctx.strokeStyle = '#555'; ctx.lineWidth = 3; ctx.stroke();
    if (i < lights) { ctx.fillStyle = '#ff2e2e'; ctx.beginPath(); ctx.arc(cx, 300, 28, 0, Math.PI * 2); ctx.fill(); }
  }
  if (game.state === 'racing' && game.raceTime < 0.8) {
    ctx.fillStyle = '#39d353'; ctx.font = 'bold 84px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.fillText('GO!', W / 2, 300);
  }
  ctx.fillStyle = '#fff'; ctx.font = 'bold 34px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(game.track.name, W / 2, 420);
  ctx.font = '22px system-ui, sans-serif';
  ctx.fillText('3 laps · first to the line wins', W / 2, 460);
  ctx.restore();
}
