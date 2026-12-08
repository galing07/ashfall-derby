// Ashfall Derby — physics: players, the ball, the walled derby pitch and the
// goals. The pitch is walled (street-derby boards) except for the two goal
// mouths, so play never stops for a throw-in and the action stays dense.
import { CFG } from './config.js';

export function makeRng(seed) {
  let s = seed >>> 0 || 1;
  return function rng() {
    s |= 0; s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
export function dist(ax, ay, bx, by) { return Math.hypot(ax - bx, ay - by); }

export function createWorld(seed) {
  const rng = makeRng(seed || 20261208);
  const P = CFG.pitch;
  const goalTop = P.y + (P.h - CFG.goal.mouth) / 2;
  const goalBottom = goalTop + CFG.goal.mouth;

  function makePlayer(team, role, x, y, num) {
    return {
      team, role, num,
      x, y, vx: 0, vy: 0,
      stamina: CFG.stamina.max,
      face: team === 'ember' ? 0 : Math.PI,
      stealTimer: 0, diveTimer: 0, diveX: 0, diveY: 0,
      celebrate: 0,
    };
  }

  // 5-a-side: goalkeeper plus two defenders, one midfielder, one forward.
  function lineUp(teamKey) {
    const t = CFG.teams[teamKey];
    const dir = t.attackDir;
    const cx = P.x + P.w / 2;
    const cy = P.y + P.h / 2;
    const gx = dir === 1 ? P.x + 26 : P.x + P.w - 26;
    const fx = dir === 1 ? P.x + P.w - 170 : P.x + 170;
    return [
      makePlayer(teamKey, 'GK', gx, cy, 1),
      makePlayer(teamKey, 'DF', dir === 1 ? P.x + 230 : P.x + P.w - 230, cy - 130, 2),
      makePlayer(teamKey, 'DF', dir === 1 ? P.x + 230 : P.x + P.w - 230, cy + 130, 3),
      makePlayer(teamKey, 'MF', dir === 1 ? cx - 90 : cx + 90, cy, 8),
      makePlayer(teamKey, 'FW', fx, cy, 9),
    ];
  }

  const world = {
    rng,
    players: [...lineUp('ember'), ...lineUp('frost')],
    ball: { x: P.x + P.w / 2, y: P.y + P.h / 2, vx: 0, vy: 0, z: 0, vz: 0, lastTouch: null },
    possession: null, // player object currently dribbling, or null for a loose ball
    score: { ember: 0, frost: 0 },
    clock: CFG.matchSeconds,
    state: 'kickoff', // kickoff | play | goal | fulltime
    stateTimer: 0,
    goalScorer: null,
    goalTeam: null,
    excitement: 0.25,
    shake: 0,
    confetti: [],
    trail: [],
  };

  function resetKickoff(scoringTeam) {
    world.players = [...lineUp('ember'), ...lineUp('frost')];
    world.ball.x = P.x + P.w / 2;
    world.ball.y = P.y + P.h / 2;
    world.ball.vx = 0; world.ball.vy = 0; world.ball.z = 0; world.ball.vz = 0;
    world.possession = null;
    world.state = 'kickoff';
    world.stateTimer = 1.1;
    // The team that conceded kicks off: put their forward on the ball.
    const kickTeam = scoringTeam === 'ember' ? 'frost' : 'ember';
    const fw = world.players.find((p) => p.team === kickTeam && p.role === 'FW');
    if (fw) {
      fw.x = P.x + P.w / 2 - (kickTeam === 'ember' ? 22 : -22);
      fw.y = P.y + P.h / 2;
      world.possession = fw;
      world.ball.x = fw.x + (kickTeam === 'ember' ? 18 : -18);
      world.ball.y = fw.y;
      world.ball.lastTouch = fw;
    }
  }

  function goalArea(teamKey) {
    // Returns the goal this team attacks: {x (line), top, bottom}.
    if (CFG.teams[teamKey].attackDir === 1) {
      return { x: P.x + P.w, top: goalTop, bottom: goalBottom };
    }
    return { x: P.x, top: goalTop, bottom: goalBottom };
  }

  function stepBall(dt) {
    const b = world.ball;
    if (world.possession) {
      // Dribble: the ball rides just ahead of its carrier.
      const c = world.possession;
      const ahead = 17;
      b.x = c.x + Math.cos(c.face) * ahead;
      b.y = c.y + Math.sin(c.face) * ahead;
      b.vx = 0; b.vy = 0; b.z = 0; b.vz = 0;
      return;
    }
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    // Fake height: a shot rises, then falls back to the turf.
    if (b.z > 0 || b.vz !== 0) {
      b.z += b.vz * dt;
      b.vz -= 260 * dt;
      if (b.z <= 0) { b.z = 0; b.vz = 0; }
    }
    const fr = Math.pow(CFG.ball.friction, dt * 60);
    b.vx *= fr;
    b.vy *= fr;
    if (Math.hypot(b.vx, b.vy) < 8) { b.vx = 0; b.vy = 0; }
    // Walls: bounce everywhere except inside a goal mouth.
    const inMouth = b.y > goalTop && b.y < goalBottom;
    if (b.x - CFG.ballRadius < P.x) {
      if (inMouth && b.x < P.x - CFG.goal.depth) return; // inside the net: goal handled by caller
      if (inMouth && b.x < P.x) { /* let it travel into the net */ }
      else { b.x = P.x + CFG.ballRadius; b.vx = Math.abs(b.vx) * 0.72; }
    }
    if (b.x + CFG.ballRadius > P.x + P.w) {
      if (inMouth && b.x > P.x + P.w) { /* into the net */ }
      else { b.x = P.x + P.w - CFG.ballRadius; b.vx = -Math.abs(b.vx) * 0.72; }
    }
    if (b.y - CFG.ballRadius < P.y) { b.y = P.y + CFG.ballRadius; b.vy = Math.abs(b.vy) * 0.72; }
    if (b.y + CFG.ballRadius > P.y + P.h) { b.y = P.y + P.h - CFG.ballRadius; b.vy = -Math.abs(b.vy) * 0.72; }
  }

  function checkGoal() {
    const b = world.ball;
    if (world.possession || world.state !== 'play') return null;
    const inMouth = b.y > goalTop && b.y < goalBottom;
    if (!inMouth) return null;
    if (b.x < P.x - 6) return 'frost'; // Ember attacks right; a ball in the LEFT net is Frost's goal... see note
    if (b.x > P.x + P.w + 6) return 'ember';
    return null;
  }

  function movePlayer(p, dt, maxSpeed) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    // Stay inside the pitch (goalkeepers may step into the net mouth a little).
    const m = CFG.playerRadius;
    p.x = clamp(p.x, P.x - 8 + m * 0.4, P.x + P.w + 8 - m * 0.4);
    p.y = clamp(p.y, P.y + m, P.y + P.h - m);
    if (p.stealTimer > 0) p.stealTimer -= dt;
    if (p.diveTimer > 0) p.diveTimer -= dt;
    if (p.celebrate > 0) p.celebrate -= dt;
  }

  function nearestToBall(teamKey, outfieldOnly) {
    let best = null;
    let bd = Infinity;
    for (const p of world.players) {
      if (p.team !== teamKey) continue;
      if (outfieldOnly && p.role === 'GK') continue;
      const d = dist(p.x, p.y, world.ball.x, world.ball.y);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }

  return {
    world, P, goalTop, goalBottom,
    goalArea, resetKickoff, stepBall, checkGoal, movePlayer, nearestToBall,
    makeRng,
  };
}
