// Ashfall Derby — the game itself: the loop, the match state machine, the
// human's passing and shooting, tackles and traps, the goal celebration, and
// the deterministic staged scenes (?shot=) used for the screenshots.
import { CFG } from './config.js';
import { createAudio } from './audio.js';
import { createInput } from './input.js';
import { createWorld, clamp, dist, makeRng } from './physics.js';
import { updateAI } from './ai.js';
import { render, createCrowd } from './render.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const audio = createAudio();
const input = createInput(canvas);
const seed = parseInt(params.get('seed') || '7', 10);
const api = createWorld(seed);
const world = api.world;
const crowd = createCrowd(seed + 11);

const game = {
  world, P: api.P, goalTop: api.goalTop, goalBottom: api.goalBottom,
  crowd, confetti: world.confetti,
  controlled: null,
  shotCharging: 0,
};

let lastTime = performance.now();
let fpsFrames = 0;
let fpsTime = 0;
let fps = 60;
const testMode = params.get('test') === '1';
const testResult = { goals: 0, shots: 0, passes: 0, state: 'play', clockEnd: false, steals: 0, frames: 0 };

// ---- human actions -------------------------------------------------------

function bestPassTarget(from) {
  // The teammate furthest upfield who is open: prefer one ahead of the ball
  // in the attacking direction, weighted by openness.
  const dir = CFG.teams[from.team].attackDir;
  let best = null;
  let bestScore = -Infinity;
  for (const p of world.players) {
    if (p.team !== from.team || p === from || p.role === 'GK') continue;
    const forward = (p.x - from.x) * dir;
    const open = Math.min(...world.players
      .filter((q) => q.team !== from.team)
      .map((q) => dist(q.x, q.y, p.x, p.y)));
    const score = forward * 0.8 + open * 1.4 - dist(p.x, p.y, from.x, from.y) * 0.3;
    if (score > bestScore) { bestScore = score; best = p; }
  }
  return best;
}

function doPass(from, targetPoint) {
  const b = world.ball;
  let tx;
  let ty;
  const target = targetPoint ? null : bestPassTarget(from);
  if (target) { tx = target.x; ty = target.y; }
  else if (targetPoint) { tx = targetPoint.x; ty = targetPoint.y; }
  else return;
  const dx = tx - b.x;
  const dy = ty - b.y;
  const d = Math.hypot(dx, dy) || 1;
  // Lead a moving receiver slightly.
  const lead = target ? CFG.pass.lead : 0;
  const lx = target ? target.vx * lead : 0;
  const ly = target ? target.vy * lead : 0;
  const sp = CFG.pass.speed;
  b.vx = ((dx + lx) / d) * sp;
  b.vy = ((dy + ly) / d) * sp;
  world.possession = null;
  audio.pass();
  testResult.passes++;
}

function doShoot(from, charge, targetPoint) {
  const b = world.ball;
  const goal = api.goalArea(from.team);
  let gx = goal.x;
  let gy = (goal.top + goal.bottom) / 2;
  if (targetPoint) {
    // A click near the goal aims at it; a click elsewhere shoots that way.
    gx = targetPoint.x;
    gy = clamp(targetPoint.y, goal.top - 40, goal.bottom + 40);
  } else {
    // Aim at the far corner from the shooter.
    const far = from.y < (goal.top + goal.bottom) / 2 ? goal.bottom - 18 : goal.top + 18;
    gy = far;
  }
  const dx = gx - b.x;
  const dy = gy - b.y;
  const d = Math.hypot(dx, dy) || 1;
  const power = CFG.shot.minPower + (CFG.shot.maxPower - CFG.shot.minPower) * clamp(charge, 0, 1);
  b.vx = (dx / d) * power;
  b.vy = (dy / d) * power;
  b.vz = 150 + 160 * clamp(charge, 0, 1); // the shot rises
  world.possession = null;
  world.lastShotBy = from;
  audio.kick(charge);
  world.shake = Math.max(world.shake, 3 + 6 * charge);
  testResult.shots++;
}

function doSteal(p, carrier) {
  if (p.stealTimer > 0) return;
  p.stealTimer = CFG.ball.stealCooldown;
  world.possession = p;
  world.ball.lastTouch = p;
  world.ball.vx = 0;
  world.ball.vy = 0;
  audio.kick(0.2);
  testResult.steals++;
}

// ---- match flow ----------------------------------------------------------

function onGoal(teamKey, scorer) {
  world.score[teamKey]++;
  world.state = 'goal';
  world.stateTimer = 2.6;
  world.goalScorer = scorer;
  world.goalTeam = teamKey;
  world.excitement = 1;
  world.shake = 14;
  if (scorer) scorer.celebrate = 2.6;
  spawnConfetti(teamKey);
  audio.cheer();
  audio.whistle(false);
  testResult.goals++;
}

function spawnConfetti(teamKey) {
  const colors = teamKey === 'ember'
    ? ['#ff5a1f', '#ffd23f', '#ffffff']
    : ['#3ec5ff', '#eaf7ff', '#ffd23f'];
  for (let i = 0; i < 140; i++) {
    world.confetti.push({
      x: 200 + Math.random() * 880,
      y: 120 + Math.random() * 200,
      vx: (Math.random() - 0.5) * 120,
      vy: 40 + Math.random() * 120,
      rot: Math.random() * 6.28,
      vr: (Math.random() - 0.5) * 8,
      color: colors[i % colors.length],
      life: 2.4,
    });
  }
}

function updateControlled(dt) {
  // The human plays the Ember outfield player nearest the ball.
  const prev = game.controlled;
  const next = api.nearestToBall('ember', true);
  if (next !== prev) {
    game.controlled = next;
    if (next) next.stamina = Math.max(next.stamina, 25);
  }
  const p = game.controlled;
  if (!p) return;
  // The automated test drives the player through game.testMove.
  const mv = game.testMove || input.moveVector();
  const sprinting = input.sprinting() && (mv.x !== 0 || mv.y !== 0) && p.stamina > CFG.stamina.minToSprint;
  const speed = sprinting ? CFG.speeds.sprint : CFG.speeds.walk;
  if (sprinting) p.stamina = Math.max(0, p.stamina - CFG.stamina.sprintDrain * dt);
  else p.stamina = Math.min(CFG.stamina.max, p.stamina + CFG.stamina.regen * dt);
  p.vx = mv.x * speed;
  p.vy = mv.y * speed;
  if (mv.x !== 0 || mv.y !== 0) p.face = Math.atan2(mv.y, mv.x);
  api.movePlayer(p, dt, speed);

  if (world.possession === p) {
    if (input.passPressed()) doPass(p, null);
    const click = input.mouseClick();
    if (click) {
      // Click toward a teammate: pass; click near the goal: shoot.
      const goal = api.goalArea(p.team);
      const nearGoal = Math.abs(click.x - goal.x) < 160 && click.y > goal.top - 60 && click.y < goal.bottom + 60;
      if (nearGoal) doShoot(p, 0.7, click);
      else doPass(p, click);
    }
    input.updateShoot(dt);
    game.shotCharging = input.shootCharge();
    const fired = input.shootFired();
    if (fired >= 0) {
      doShoot(p, fired, null);
      game.shotCharging = 0;
    }
  } else {
    game.shotCharging = 0;
    // Chasing the ball without it: shoulder-to-shoulder steal.
    const carrier = world.possession;
    if (carrier && carrier.team !== p.team && dist(p.x, p.y, carrier.x, carrier.y) < 22) {
      doSteal(p, carrier);
    }
  }
}

function updateBallPlay(dt) {
  const b = world.ball;
  // Traps: a loose ball slows near a player and is gathered.
  if (!world.possession) {
    const speed = Math.hypot(b.vx, b.vy);
    for (const p of world.players) {
      if (speed < CFG.ball.trapSpeed && dist(p.x, p.y, b.x, b.y) < 22) {
        world.possession = p;
        b.lastTouch = p;
        b.vx = 0; b.vy = 0;
        break;
      }
      // A fast ball can be blocked (not trapped) by a body in its path.
      if (speed >= CFG.ball.trapSpeed && dist(p.x, p.y, b.x, b.y) < 15) {
        b.vx *= -0.25; b.vy *= -0.25;
        audio.bounce();
        break;
      }
    }
  }
  // AI tackles: an opponent close to the carrier steals.
  if (world.possession && world.possession.team === 'ember') {
    const carrier = world.possession;
    for (const p of world.players) {
      if (p.team === 'frost' && p.role !== 'GK' && dist(p.x, p.y, carrier.x, carrier.y) < 20) {
        doSteal(p, carrier);
        break;
      }
    }
  }
  api.stepBall(dt);
  const scorer = api.checkGoal();
  if (scorer) {
    const last = b.lastTouch;
    onGoal(scorer, last && last.team === scorer ? last : null);
  }
  // Ball trail for the render.
  world.trail.push({ x: b.x, y: b.y });
  if (world.trail.length > 14) world.trail.shift();
}

function update(dt) {
  // Clock runs only while the ball is in play.
  if (world.state === 'play') {
    world.clock -= dt;
    if (world.clock <= 0) {
      world.clock = 0;
      world.state = 'fulltime';
      world.stateTimer = 0;
      audio.whistle(true);
      world.excitement = world.score.ember === world.score.frost ? 0.5 : 0.85;
    }
  }
  if (world.state === 'kickoff') {
    world.stateTimer -= dt;
    if (world.stateTimer <= 0) { world.state = 'play'; audio.whistle(false); }
  }
  if (world.state === 'goal') {
    world.stateTimer -= dt;
    if (world.stateTimer <= 0) api.resetKickoff(world.goalTeam);
  }

  updateControlled(dt);
  updateAI(api, game.controlled, dt, {
    onShoot(p, gx, gy) {
      const b = world.ball;
      const dx = gx - b.x;
      const dy = gy - b.y;
      const d = Math.hypot(dx, dy) || 1;
      const power = 520 + Math.random() * 160;
      b.vx = (dx / d) * power;
      b.vy = (dy / d) * power;
      b.vz = 120 + Math.random() * 90;
      world.possession = null;
      audio.kick(0.6);
      testResult.shots++;
    },
    onPass(p) { doPass(p, null); },
    onSave(p) { audio.cheer(); world.excitement = Math.max(world.excitement, 0.8); },
  });

  // Move every player except the human-controlled one (moved above).
  for (const p of world.players) {
    if (p === game.controlled) continue;
    // Stamina: AI sprinting is rare; regenerate.
    p.stamina = Math.min(CFG.stamina.max, p.stamina + CFG.stamina.regen * 0.6 * dt);
    api.movePlayer(p, dt, CFG.speeds.ai);
  }
  updateBallPlay(dt);

  // Excitement decays toward a base level that rises near the goal.
  const nearGoal = Math.min(
    dist(world.ball.x, world.ball.y, api.P.x, api.P.y + api.P.h / 2),
    dist(world.ball.x, world.ball.y, api.P.x + api.P.w, api.P.y + api.P.h / 2),
  );
  const base = nearGoal < 260 ? 0.55 : 0.25;
  world.excitement += (base - world.excitement) * dt * 0.8;
  if (world.shake > 0) world.shake = Math.max(0, world.shake - dt * 22);
  // Confetti falls.
  for (const c of world.confetti) {
    c.x += c.vx * dt;
    c.y += c.vy * dt;
    c.rot += c.vr * dt;
    c.life -= dt;
  }
  world.confetti = world.confetti.filter((c) => c.life > 0 && c.y < 820);
}

// ---- deterministic staged scenes for the screenshots ---------------------

function stageShot(name) {
  const rng = makeRng(seed * 31 + name.length * 7);
  const P = api.P;
  const cy = P.y + P.h / 2;
  const cx = P.x + P.w / 2;
  const place = (team, role, x, y, num) => {
    const p = world.players.find((q) => q.team === team && q.role === role && (num === undefined || q.num === num));
    if (!p) return null;
    p.x = x; p.y = y; p.vx = 0; p.vy = 0;
    return p;
  };
  const jitter = (v, amt) => v + (rng() - 0.5) * amt;
  if (name === 'cover') {
    // The densest moment: the ball has just crossed the line, scorer
    // celebrating, keeper beaten on the turf, defenders converging.
    world.score.ember = 2; world.score.frost = 1;
    world.clock = 48;
    world.state = 'goal';
    world.stateTimer = 2.2;
    world.goalTeam = 'ember';
    world.excitement = 1;
    const scorer = place('ember', 'FW', P.x + P.w - 210, cy + 30);
    if (scorer) { scorer.celebrate = 2.2; scorer.face = Math.PI; world.goalScorer = scorer; }
    place('ember', 'MF', P.x + P.w - 330, cy - 90);
    place('ember', 'DF', P.x + P.w - 430, cy + 120, 2);
    place('ember', 'DF', P.x + P.w - 520, cy - 40, 3);
    const gk = place('frost', 'GK', P.x + P.w - 40, cy + 70);
    if (gk) { gk.diveTimer = 0.5; gk.face = Math.PI / 2; }
    place('frost', 'DF', P.x + P.w - 260, cy - 120, 2);
    place('frost', 'DF', P.x + P.w - 300, cy + 150, 3);
    place('frost', 'MF', P.x + P.w - 470, cy - 110);
    place('frost', 'FW', cx - 120, cy + 140);
    place('ember', 'GK', P.x + 40, cy);
    // The ball has just crossed the line: keep it inside the mouth, visible
    // against the green, with a short trail behind it.
    world.ball.x = P.x + P.w - 34;
    world.ball.y = cy + 12;
    world.ball.vx = 0; world.ball.vy = 0; world.ball.z = 0;
    world.possession = null;
    world.trail = [];
    for (let i = 0; i < 10; i++) {
      world.trail.push({ x: world.ball.x - 26 - i * 14, y: world.ball.y + 4 + i * 3 });
    }
    spawnConfetti('ember');
  } else if (name === 'play') {
    // Midfield scrum: loose ball, four players converging, both teams set.
    world.score.ember = 1; world.score.frost = 1;
    world.clock = 65;
    world.state = 'play';
    world.excitement = 0.6;
    world.ball.x = cx + 30; world.ball.y = cy - 20;
    world.ball.vx = 40; world.ball.vy = -30; world.ball.z = 0;
    world.possession = null;
    place('ember', 'FW', cx - 60, cy - 60);
    place('ember', 'MF', cx - 140, cy + 40);
    place('frost', 'MF', cx + 120, cy - 70);
    place('frost', 'FW', cx + 60, cy + 80);
    place('ember', 'DF', cx - 260, cy - 120, 2);
    place('frost', 'DF', cx + 250, cy + 110, 2);
    place('ember', 'DF', P.x + 260, cy + 130, 3);
    place('frost', 'DF', P.x + P.w - 280, cy - 130, 3);
    place('ember', 'GK', P.x + 40, cy);
    place('frost', 'GK', P.x + P.w - 40, cy);
  } else if (name === 'goal') {
    // A rising shot to the top corner; the keeper dives across.
    world.score.ember = 2; world.score.frost = 2;
    world.clock = 31;
    world.state = 'play';
    world.excitement = 0.9;
    const striker = place('ember', 'FW', P.x + P.w - 320, cy - 40);
    if (striker) { striker.face = 0; }
    world.ball.x = P.x + P.w - 190;
    world.ball.y = cy - 90;
    world.ball.vx = 640; world.ball.vy = -120; world.ball.z = 26; world.ball.vz = 60;
    world.ball.lastTouch = striker;
    world.possession = null;
    const gk = place('frost', 'GK', P.x + P.w - 46, cy - 60);
    if (gk) { gk.diveTimer = 0.5; gk.vx = -260; gk.vy = -160; }
    place('frost', 'DF', P.x + P.w - 200, cy + 90, 2);
    place('frost', 'DF', P.x + P.w - 330, cy - 140, 3);
    place('ember', 'MF', P.x + P.w - 430, cy + 60);
    place('ember', 'DF', cx + 120, cy - 110, 2);
    place('frost', 'MF', cx - 40, cy + 120);
    place('frost', 'FW', cx - 200, cy - 60);
    place('ember', 'DF', P.x + 280, cy + 100, 3);
    place('ember', 'GK', P.x + 40, cy);
    world.trail = [];
    for (let i = 0; i < 12; i++) {
      world.trail.push({ x: world.ball.x - i * 16, y: world.ball.y + i * 6 });
    }
  } else if (name === 'end') {
    // Full time: Cinder win, players spread out, crowd up.
    world.score.ember = 3; world.score.frost = 2;
    world.clock = 0;
    world.state = 'fulltime';
    world.excitement = 0.9;
    world.ball.x = cx; world.ball.y = cy;
    world.ball.vx = 0; world.ball.vy = 0;
    const scorer = place('ember', 'FW', cx + 90, cy + 40);
    if (scorer) scorer.celebrate = 60;
    place('ember', 'MF', cx - 60, cy - 80);
    place('frost', 'FW', cx - 160, cy + 90);
    place('frost', 'MF', cx + 180, cy - 70);
    place('ember', 'DF', P.x + 300, cy + 120, 2);
    place('frost', 'DF', P.x + P.w - 320, cy - 110, 2);
    place('ember', 'DF', P.x + 420, cy - 130, 3);
    place('frost', 'DF', P.x + P.w - 420, cy + 130, 3);
    place('ember', 'GK', P.x + 40, cy);
    place('frost', 'GK', P.x + P.w - 40, cy);
    spawnConfetti('ember');
  }
  game.controlled = api.nearestToBall('ember', true);
}

// ---- test hook -----------------------------------------------------------

function runTestStep(dt) {
  // Scripted play: drive the controlled player at the ball, pass and shoot
  // on a schedule, fast-forward the clock, and record what happened.
  testResult.frames++;
  const p = game.controlled;
  if (p && world.possession === p) {
    const goal = api.goalArea('ember');
    const gy = (goal.top + goal.bottom) / 2;
    const dx = goal.x - p.x;
    const dy = gy - p.y;
    const d = Math.hypot(dx, dy) || 1;
    game.testMove = { x: dx / d, y: dy / d };
    if (testResult.frames % 240 === 0) doShoot(p, 0.8, null);
    if (testResult.frames % 150 === 0) doPass(p, null);
  } else {
    game.testMove = null;
  }
  if (testResult.frames === 300) {
    // Fast-forward: 3 seconds left, then let the clock run out.
    world.clock = 3;
  }
  if (testResult.frames === 420) {
    // Deterministic goal check: place the ball a foot from the line with
    // too much pace for the keeper to reach, and confirm the goal registers
    // on the scoreboard.
    world.possession = null;
    world.ball.x = api.P.x + api.P.w - 10;
    world.ball.y = api.P.y + api.P.h / 2;
    world.ball.vx = 700;
    world.ball.vy = 0;
  }
  if (world.state === 'fulltime') testResult.clockEnd = true;
  testResult.state = world.state;
  // Write continuously so any DOM snapshot shows the live result.
  const el = document.getElementById('test-result');
  if (el) el.textContent = JSON.stringify(testResult);
}

// ---- boot ----------------------------------------------------------------

const shot = params.get('shot');
if (shot) stageShot(shot);
else if (testMode) { world.state = 'play'; world.clock = 120; }

function frame(now) {
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;
  fpsFrames++;
  fpsTime += dt;
  if (fpsTime >= 1) { fps = Math.round(fpsFrames / fpsTime); fpsFrames = 0; fpsTime = 0; }
  if (!shot) update(dt);
  if (testMode) runTestStep(dt);
  // A staged shot is frozen for the screenshot, but the crowd and confetti
  // still animate: advance only the cosmetic bits.
  if (shot) {
    for (const c of world.confetti) {
      c.x += c.vx * 0.016;
      c.y += c.vy * 0.016;
      c.rot += c.vr * 0.016;
      c.life -= 0.016;
    }
    world.confetti = world.confetti.filter((c) => c.life > 0 && c.y < 820);
  }
  render(ctx, game, now);
  requestAnimationFrame(frame);
}

window.addEventListener('keydown', (e) => {
  audio.unlock();
  if ((e.key === 'r' || e.key === 'R') && world.state === 'fulltime') {
    world.score.ember = 0;
    world.score.frost = 0;
    world.clock = CFG.matchSeconds;
    world.confetti = [];
    api.resetKickoff(null);
    audio.whistle(false);
  }
  if (e.key === 'm' || e.key === 'M') audio.toggleMute();
});
canvas.addEventListener('mousedown', () => audio.unlock());

document.getElementById('fps').textContent = '';
requestAnimationFrame(frame);
