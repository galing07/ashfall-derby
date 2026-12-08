// Ashfall Derby — team intelligence. Every outfield player that is not under
// the human's control runs this brain: press the carrier, cover space, make
// runs, pass under pressure and shoot in range. Goalkeepers track the ball
// and dive at hard shots.
import { CFG } from './config.js';
import { clamp, dist } from './physics.js';

function steer(p, tx, ty, speed, dt) {
  const d = dist(p.x, p.y, tx, ty);
  if (d < 4) { p.vx = 0; p.vy = 0; return; }
  const s = Math.min(speed, d * 6);
  p.vx = ((tx - p.x) / d) * s;
  p.vy = ((ty - p.y) / d) * s;
  p.face = Math.atan2(ty - p.y, tx - p.x);
}

function homeSpot(p, ball, P) {
  // Formation anchor: defenders stay goal-side, midfielders central,
  // forwards push up. The anchor slides with the ball.
  const dir = CFG.teams[p.team].attackDir;
  const cx = P.x + P.w / 2;
  const cy = P.y + P.h / 2;
  const bx = clamp(ball.x, P.x + 60, P.x + P.w - 60);
  switch (p.role) {
    case 'DF': return { x: cx - dir * 300 + (bx - cx) * 0.28, y: cy + (p.num === 2 ? -135 : 135) + (ball.y - cy) * 0.22 };
    case 'MF': return { x: cx - dir * 60 + (bx - cx) * 0.5, y: cy + (ball.y - cy) * 0.4 };
    case 'FW': return { x: cx + dir * 190 + (bx - cx) * 0.55, y: cy + (ball.y - cy) * 0.45 };
    default: return { x: cx, y: cy };
  }
}

export function updateAI(worldApi, controlled, dt, hooks) {
  const { world, P } = worldApi;
  const b = world.ball;
  const now = performance.now();

  for (const p of world.players) {
    if (p === controlled) continue;
    const myGoal = worldApi.goalArea(p.team === 'ember' ? 'frost' : 'ember');
    const ownGoalX = p.team === 'ember' ? P.x : P.x + P.w;
    const speed = CFG.speeds.ai * (p.stamina > 20 ? 1 : 0.82);

    if (p.role === 'GK') {
      // Track the ball along the goal line; rush out to smother slow balls
      // in the box; dive at fast shots heading for the net.
      const gy = P.y + P.h / 2;
      const targetY = clamp(b.y, gy - 95, gy + 95);
      const targetX = ownGoalX + (p.team === 'ember' ? 24 : -24);
      const ballSpeed = Math.hypot(b.vx, b.vy);
      const inBox = p.team === 'ember'
        ? b.x < P.x + 170 && Math.abs(b.y - gy) < 170
        : b.x > P.x + P.w - 170 && Math.abs(b.y - gy) < 170;
      const shotComing = !world.possession && ballSpeed > 430 &&
        ((p.team === 'ember' && b.vx < 0) || (p.team === 'frost' && b.vx > 0)) &&
        Math.abs(b.y - gy) < 200;
      if (shotComing && p.diveTimer <= 0) {
        // Dive across the shot's path.
        p.diveTimer = 0.55;
        p.diveX = b.x;
        p.diveY = clamp(b.y, P.y + 30, P.y + P.h - 30);
        p.vx = (p.diveX - p.x) * 4;
        p.vy = (p.diveY - p.y) * 4;
      } else if (p.diveTimer > 0) {
        // Keep flying through the dive.
      } else if (!world.possession && inBox && ballSpeed < 300) {
        steer(p, b.x, b.y, CFG.speeds.gk, dt);
      } else {
        steer(p, targetX, targetY, CFG.speeds.gk, dt);
      }
      // A diving keeper smothers the ball.
      if (p.diveTimer > 0 && !world.possession && dist(p.x, p.y, b.x, b.y) < 30) {
        world.possession = p;
        b.vx = 0; b.vy = 0;
        hooks.onSave?.(p);
      }
      continue;
    }

    const hasBall = world.possession === p;
    const myTeamHasBall = world.possession && world.possession.team === p.team;

    if (hasBall) {
      // Dribble at the goal; pass if a presser is close; shoot in range.
      const gx = myGoal.x;
      const gy = P.y + P.h / 2;
      const dGoal = dist(p.x, p.y, gx, gy);
      const nearestFoe = world.players
        .filter((q) => q.team !== p.team)
        .reduce((best, q) => {
          const d = dist(q.x, q.y, p.x, p.y);
          return d < best.d ? { q, d } : best;
        }, { q: null, d: Infinity });
      const pressClose = nearestFoe.d < CFG.ai.passWhenPressed;
      if (dGoal < CFG.ai.shootRange && Math.abs(p.y - gy) < 200) {
        hooks.onShoot?.(p, gx, gy);
      } else if (pressClose) {
        hooks.onPass?.(p);
      } else {
        // Dribble: run at the goal with a little weave.
        const weave = Math.sin(now / 700 + p.num) * 60;
        steer(p, gx, clamp(gy + weave, P.y + 60, P.y + P.h - 60), speed, dt);
      }
      continue;
    }

    if (myTeamHasBall) {
      // Support: push into space ahead of the ball, stay onside of the play.
      const spot = homeSpot(p, b, P);
      const dir = CFG.teams[p.team].attackDir;
      steer(p, spot.x + dir * 70, spot.y, speed * 0.9, dt);
      continue;
    }

    // Defending: the closest outfield player presses the carrier; the next
    // one cuts the lane to the goal; the rest hold their shape.
    const carrier = world.possession;
    if (carrier) {
      const mates = world.players
        .filter((q) => q.team === p.team && q.role !== 'GK')
        .sort((a, c) => dist(a.x, a.y, carrier.x, carrier.y) - dist(c.x, c.y, carrier.x, carrier.y));
      const rank = mates.indexOf(p);
      if (rank === 0) {
        steer(p, carrier.x, carrier.y, speed * 1.04, dt);
      } else if (rank === 1) {
        const gx = ownGoalX;
        const gy = P.y + P.h / 2;
        steer(p, (carrier.x + gx) / 2, (carrier.y + gy) / 2, speed, dt);
      } else {
        const spot = homeSpot(p, b, P);
        steer(p, spot.x, spot.y, speed * 0.85, dt);
      }
    } else {
      // Loose ball: the closest player chases it.
      const mates = world.players
        .filter((q) => q.team === p.team && q.role !== 'GK')
        .sort((a, c) => dist(a.x, a.y, b.x, b.y) - dist(c.x, c.y, b.x, b.y));
      if (mates[0] === p) steer(p, b.x, b.y, speed * 1.05, dt);
      else { const spot = homeSpot(p, b, P); steer(p, spot.x, spot.y, speed * 0.85, dt); }
    }
  }
}
