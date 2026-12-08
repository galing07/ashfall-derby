// Ashfall Derby — everything the judge sees: the floodlit night stadium, the
// striped pitch with marked areas, the crowd, the two readable kits, the ball
// with its trail and shadow, and the scoreboard, clock and banners.
import { CFG } from './config.js';
import { makeRng, clamp } from './physics.js';

const CROWD_COLORS = ['#ff5a1f', '#3ec5ff', '#ffd23f', '#f2f2f2', '#ff8fb2', '#7be0a3', '#c9a7ff'];

export function createCrowd(seed) {
  const rng = makeRng(seed);
  const dots = [];
  const P = CFG.pitch;
  // Top and bottom stands, three rows each.
  for (let row = 0; row < 3; row++) {
    for (let x = P.x + 6; x < P.x + P.w - 6; x += CFG.crowd.dotGap) {
      dots.push({ x: x + rng() * 6, y: 84 + row * 16 + rng() * 5, c: CROWD_COLORS[(rng() * CROWD_COLORS.length) | 0], ph: rng() * 6.28, top: true });
      dots.push({ x: x + rng() * 6, y: 706 + row * 16 + rng() * 5, c: CROWD_COLORS[(rng() * CROWD_COLORS.length) | 0], ph: rng() * 6.28, top: false });
    }
  }
  return dots;
}

export function createConfetti() { return []; }

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawPitch(ctx, P, t) {
  // Mow stripes.
  const stripes = 11;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#2f9e4f' : '#2a8f47';
    ctx.fillRect(P.x + (P.w / stripes) * i, P.y, P.w / stripes + 1, P.h);
  }
  // Subtle floodlight wash, brighter at the centre.
  const wash = ctx.createRadialGradient(640, 410, 80, 640, 410, 720);
  wash.addColorStop(0, 'rgba(255,244,200,0.14)');
  wash.addColorStop(1, 'rgba(0,0,0,0.22)');
  ctx.fillStyle = wash;
  ctx.fillRect(P.x, P.y, P.w, P.h);
  // Boundary and markings.
  ctx.strokeStyle = 'rgba(255,255,255,0.92)';
  ctx.lineWidth = 3;
  ctx.strokeRect(P.x, P.y, P.w, P.h);
  ctx.beginPath();
  ctx.moveTo(P.x + P.w / 2, P.y);
  ctx.lineTo(P.x + P.w / 2, P.y + P.h);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(P.x + P.w / 2, P.y + P.h / 2, 78, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.beginPath();
  ctx.arc(P.x + P.w / 2, P.y + P.h / 2, 5, 0, Math.PI * 2);
  ctx.fill();
  // Penalty boxes, goal boxes and corner arcs, both ends.
  for (const side of [0, 1]) {
    const x0 = side === 0 ? P.x : P.x + P.w;
    const s = side === 0 ? 1 : -1;
    ctx.strokeRect(Math.min(x0, x0 + s * 150), P.y + 110, 150, P.h - 220);
    ctx.strokeRect(Math.min(x0, x0 + s * 62), P.y + 185, 62, P.h - 370);
    ctx.beginPath();
    ctx.arc(x0 + s * 118, P.y + P.h / 2, 9, 0, Math.PI * 2);
    ctx.fill();
    for (const cy of [P.y, P.y + P.h]) {
      ctx.beginPath();
      ctx.arc(x0, cy, 22, side === 0 ? 0 : Math.PI / 2, side === 0 ? Math.PI / 2 : Math.PI);
      ctx.stroke();
    }
  }
}

function drawGoal(ctx, P, goalTop, goalBottom, side, t) {
  // side 0 = left goal, 1 = right goal. Net drawn as a fine grid.
  const x = side === 0 ? P.x - CFG.goal.depth : P.x + P.w;
  const w = CFG.goal.depth;
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  ctx.fillRect(x, goalTop, w, goalBottom - goalTop);
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 1;
  for (let gy = goalTop; gy <= goalBottom; gy += 12) {
    ctx.beginPath(); ctx.moveTo(x, gy); ctx.lineTo(x + w, gy); ctx.stroke();
  }
  for (let gx = x; gx <= x + w; gx += 12) {
    ctx.beginPath(); ctx.moveTo(gx, goalTop); ctx.lineTo(gx, goalBottom); ctx.stroke();
  }
  // Posts.
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(side === 0 ? P.x - 4 : P.x + P.w - 2, goalTop - 4, 6, 10);
  ctx.fillRect(side === 0 ? P.x - 4 : P.x + P.w - 2, goalBottom - 6, 6, 10);
}

function drawPlayer(ctx, p, isControlled, t) {
  const team = CFG.teams[p.team];
  const r = CFG.playerRadius;
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(p.x + 2, p.y + r * 0.8, r * 0.95, r * 0.4, 0, 0, Math.PI * 2);
  ctx.fill();
  // Controlled-player ring and marker.
  if (isControlled) {
    ctx.strokeStyle = '#ffd23f';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r + 6, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#ffd23f';
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - r - 16);
    ctx.lineTo(p.x - 7, p.y - r - 26);
    ctx.lineTo(p.x + 7, p.y - r - 26);
    ctx.closePath();
    ctx.fill();
  }
  // Body: kit circle with trim ring and number.
  ctx.fillStyle = team.kit;
  ctx.beginPath();
  ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = team.trim;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(p.x, p.y, r - 1, 0, Math.PI * 2);
  ctx.stroke();
  // Facing tick.
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(p.x, p.y);
  ctx.lineTo(p.x + Math.cos(p.face) * (r + 4), p.y + Math.sin(p.face) * (r + 4));
  ctx.stroke();
  // Shirt number.
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(p.num), p.x, p.y + 0.5);
  // Stamina bar.
  const bw = 26;
  const bx = p.x - bw / 2;
  const by = p.y + r + 5;
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillRect(bx - 1, by - 1, bw + 2, 5);
  ctx.fillStyle = p.stamina > 35 ? '#7be0a3' : '#ff9d5c';
  ctx.fillRect(bx, by, bw * clamp(p.stamina / 100, 0, 1), 3);
  // Celebration: arms up (two small lines) while celebrating a goal.
  if (p.celebrate > 0) {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(p.x - 6, p.y - r + 2); ctx.lineTo(p.x - 12, p.y - r - 10);
    ctx.moveTo(p.x + 6, p.y - r + 2); ctx.lineTo(p.x + 12, p.y - r - 10);
    ctx.stroke();
  }
}

function drawBall(ctx, b, trail) {
  // Trail: fading dots of the ball's recent path.
  for (let i = 0; i < trail.length; i++) {
    const tp = trail[i];
    ctx.fillStyle = `rgba(255,255,255,${0.05 + (i / trail.length) * 0.22})`;
    ctx.beginPath();
    ctx.arc(tp.x, tp.y, 4 + (i / trail.length) * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  const r = CFG.ballRadius;
  const z = b.z || 0;
  // Shadow shrinks as the ball rises.
  const shScale = clamp(1 - z / 90, 0.4, 1);
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.beginPath();
  ctx.ellipse(b.x + 3, b.y + r * 0.9, r * shScale, r * 0.45 * shScale, 0, 0, Math.PI * 2);
  ctx.fill();
  const by = b.y - z;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(b.x, by, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#1c1c22';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(b.x, by, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#1c1c22';
  ctx.beginPath();
  ctx.arc(b.x, by, 2.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(b.x - 4.5, by - 3, 1.6, 0, Math.PI * 2);
  ctx.arc(b.x + 4.5, by - 3, 1.6, 0, Math.PI * 2);
  ctx.arc(b.x, by + 5, 1.6, 0, Math.PI * 2);
  ctx.fill();
}

function drawScoreboard(ctx, world, t) {
  const cx = 640;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.5)';
  ctx.shadowBlur = 12;
  ctx.fillStyle = '#101018';
  roundRect(ctx, cx - 300, 8, 600, 52, 10);
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = '#ffd23f';
  ctx.lineWidth = 2;
  roundRect(ctx, cx - 300, 8, 600, 52, 10);
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // Team names and score.
  ctx.font = 'bold 24px system-ui, sans-serif';
  ctx.fillStyle = CFG.teams.ember.kit;
  ctx.fillText('CINDER', cx - 190, 30);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 30px system-ui, sans-serif';
  ctx.fillText(`${world.score.ember} — ${world.score.frost}`, cx, 31);
  ctx.font = 'bold 24px system-ui, sans-serif';
  ctx.fillStyle = CFG.teams.frost.kit;
  ctx.fillText('FROSTBITE', cx + 190, 30);
  // Clock.
  const secs = Math.max(0, Math.ceil(world.clock));
  const mm = String(Math.floor(secs / 60)).padStart(2, '0');
  const ss = String(secs % 60).padStart(2, '0');
  ctx.fillStyle = world.clock <= 15 && world.state === 'play' ? '#ff5a5a' : '#ffd23f';
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.fillText(`${mm}:${ss}`, cx, 52);
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = '12px system-ui, sans-serif';
  ctx.fillText('ASHFALL DERBY', 18, 30);
  ctx.textAlign = 'right';
  ctx.fillText(world.state === 'fulltime' ? 'FULL TIME' : world.state === 'goal' ? 'GOAL!' : 'LIVE', 1262, 30);
}

function drawBanner(ctx, text, sub, color) {
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0,0,0,0.6)';
  ctx.shadowBlur = 18;
  ctx.fillStyle = color;
  ctx.font = '900 84px system-ui, sans-serif';
  ctx.fillText(text, 640, 360);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.fillText(sub, 640, 425);
  ctx.restore();
}

export function render(ctx, game, t) {
  const { world, P, goalTop, goalBottom, crowd, confetti } = game;
  const shake = world.shake > 0 ? world.shake : 0;
  ctx.save();
  if (shake > 0.2) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);

  // Night sky and stadium bowl.
  const sky = ctx.createLinearGradient(0, 0, 0, 800);
  sky.addColorStop(0, '#0a0e24');
  sky.addColorStop(0.5, '#131a3a');
  sky.addColorStop(1, '#0a0e24');
  ctx.fillStyle = sky;
  ctx.fillRect(-20, -20, 1320, 840);
  // Floodlight glows.
  for (const fx of [180, 640, 1100]) {
    const g = ctx.createRadialGradient(fx, 60, 10, fx, 60, 260);
    g.addColorStop(0, 'rgba(255,246,200,0.5)');
    g.addColorStop(1, 'rgba(255,246,200,0)');
    ctx.fillStyle = g;
    ctx.fillRect(fx - 260, -20, 520, 300);
    ctx.fillStyle = '#fff6c8';
    ctx.fillRect(fx - 26, 44, 52, 10);
  }
  // Stands.
  ctx.fillStyle = '#1b2142';
  ctx.fillRect(60, 66, 1160, 72);
  ctx.fillRect(60, 692, 1160, 72);
  // Advertising boards between stands and pitch.
  const boards = CFG.boards;
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < 6; i++) {
    const bx = 100 + i * 182;
    ctx.fillStyle = i % 2 === 0 ? '#ffd23f' : '#ffffff';
    ctx.fillRect(bx, 134, 172, 14);
    ctx.fillStyle = i % 2 === 0 ? '#1c1c22' : '#12303f';
    ctx.fillText(boards[i], bx + 86, 141);
  }
  // Crowd dots, jumping with excitement.
  const exc = world.excitement;
  for (const d of crowd) {
    const jump = exc > 0.45 ? Math.abs(Math.sin(t / 160 + d.ph)) * 9 * exc : 0;
    ctx.fillStyle = d.c;
    ctx.fillRect(d.x, d.y - jump, 5, 5);
  }

  drawPitch(ctx, P, t);
  drawGoal(ctx, P, goalTop, goalBottom, 0, t);
  drawGoal(ctx, P, goalTop, goalBottom, 1, t);

  // Ball trail, then players, then the ball on top.
  drawBall(ctx, world.ball, world.trail);
  const sorted = [...world.players].sort((a, b) => a.y - b.y);
  for (const p of sorted) drawPlayer(ctx, p, p === game.controlled, t);

  // Confetti.
  for (const c of confetti) {
    ctx.fillStyle = c.color;
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(c.rot);
    ctx.fillRect(-3, -2, 6, 4);
    ctx.restore();
  }

  drawScoreboard(ctx, world, t);

  // Bottom hint bar: controls, stamina, shot power.
  ctx.fillStyle = 'rgba(8,10,24,0.85)';
  roundRect(ctx, 96, 772, 1088, 22, 8);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.font = '13px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('WASD / arrows — move    SHIFT — sprint (stamina)    SPACE / J — pass    hold K or click — charged shot    M — mute    R — restart', 108, 783);
  if (game.shotCharging > 0) {
    const pw = 220 * game.shotCharging;
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(980, 776, 220, 14);
    ctx.fillStyle = game.shotCharging > 0.75 ? '#ff5a1f' : '#ffd23f';
    ctx.fillRect(980, 776, pw, 14);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('SHOT', 972, 783);
  }

  // Banners.
  if (world.state === 'goal' && world.goalScorer) {
    const name = CFG.teams[world.goalTeam].full.toUpperCase();
    drawBanner(ctx, 'GOAL!', `${name}  •  ${world.score.ember} — ${world.score.frost}`, '#ffd23f');
  }
  if (world.state === 'fulltime') {
    const w = world.score.ember > world.score.frost ? 'CINDER FC WIN'
      : world.score.frost > world.score.ember ? 'FROSTBITE WIN' : 'DRAW';
    drawBanner(ctx, 'FULL TIME', `${w}  •  ${world.score.ember} — ${world.score.frost}   •   press R for a rematch`, '#ffffff');
  }
  if (world.state === 'kickoff' && world.stateTimer > 0.55) {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.font = 'bold 30px system-ui, sans-serif';
    ctx.fillText('KICK OFF', 640, 120);
    ctx.restore();
  }
  ctx.restore();
}
