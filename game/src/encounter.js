// Foe movement and combat: the rules that make an ordinary encounter a decision.
// Every foe has a counter-play (see config.js FOES); nothing here is a free win.
// Pure logic: no drawing, no browser.
import { FOES, PLAYER } from './config.js';

export function foeAt(state, x, y) {
  const foes = state.pass.regions[state.regionIndex].foes;
  for (const foe of foes) if (foe.x === x && foe.y === y && foe.hp > 0) return foe;
  return null;
}

export function tileAt(region, x, y) {
  if (x < 0 || y < 0 || x >= region.tiles[0].length || y >= region.tiles.length) return '#';
  return region.tiles[y][x];
}

function foeWalkable(region, x, y) {
  const ch = tileAt(region, x, y);
  return ch !== '#' && ch !== 'T' && ch !== '=' && ch !== '*';
}

function chebyshev(ax, ay, bx, by) {
  return Math.max(Math.abs(ax - bx), Math.abs(ay - by));
}

/**
 * One step of one foe. A foe that reaches the player attacks instead of moving.
 * Returns 'attack' when it hit the player, 'move' when it stepped, 'stay' otherwise.
 * A foe only attacks when it STARTED the turn beside the player: one that
 * closes in gives you a turn to answer — fight, spend gear, or step away.
 * That turn to answer is what makes an encounter a choice.
 */
export function moveFoe(state, foe, rng, mayAttack) {
  const region = state.pass.regions[state.regionIndex];
  const p = state.player;
  const dist = chebyshev(foe.x, foe.y, p.x, p.y);

  // The bandit holds his post and never strikes first: he is a toll, not a
  // hunter. You meet him by walking into him, and then you choose.
  if (foe.type === 'bandit') return 'stay';

  if (foe.distracted > 0) {
    foe.distracted -= 1;
    // Pad away from the player: the step that grows the distance most.
    let best = null;
    let bestD = dist;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = foe.x + dx;
      const ny = foe.y + dy;
      if (!foeWalkable(region, nx, ny) || foeAt(state, nx, ny)) continue;
      const d = chebyshev(nx, ny, p.x, p.y);
      if (d > bestD) { bestD = d; best = [nx, ny]; }
    }
    if (best) { foe.x = best[0]; foe.y = best[1]; return 'move'; }
    return 'stay';
  }

  const def = FOES[foe.type];
  if (dist > def.chase) {
    // Wander: a random step, so the pass feels alive even off the trail.
    if (!rng.chance(0.4)) return 'stay';
    const dirs = rng.shuffle([[1, 0], [-1, 0], [0, 1], [0, -1]]);
    for (const [dx, dy] of dirs) {
      const nx = foe.x + dx;
      const ny = foe.y + dy;
      if (foeWalkable(region, nx, ny) && !foeAt(state, nx, ny)) {
        foe.x = nx; foe.y = ny; return 'move';
      }
    }
    return 'stay';
  }

  // Rats are slow and half-hearted: they hesitate half their turns, so a pack
  // is a problem to solve, not a wall of teeth.
  if (foe.type === 'rat' && rng.chance(0.5)) return 'stay';

  // Chase: the step that closes the distance most; adjacent means an attack,
  // but only when the foe started the turn beside you.
  if (dist <= 1) return mayAttack ? 'attack' : 'stay';
  const dirs = rng.shuffle([[1, 0], [-1, 0], [0, 1], [0, -1]]);
  let best = null;
  let bestD = dist;
  for (const [dx, dy] of dirs) {
    const nx = foe.x + dx;
    const ny = foe.y + dy;
    if (!foeWalkable(region, nx, ny) || foeAt(state, nx, ny)) continue;
    const d = chebyshev(nx, ny, p.x, p.y);
    if (d < bestD) { bestD = d; best = [nx, ny]; }
  }
  if (best) {
    foe.x = best[0]; foe.y = best[1];
    return 'move';
  }
  return 'stay';
}

/** Damage the player takes from this foe's hit (the charm halves a wraith). */
export function foeDamage(foe, state) {
  let dmg = FOES[foe.type].dmg;
  if (foe.type === 'wraith' && state.gear.charm) dmg = 1;
  return dmg;
}

/** Damage the player deals with one attack (the pick raises it). */
export function playerDamage(state) {
  return state.gear.pick ? PLAYER.pickDmg : PLAYER.fistDmg;
}

/** A wraith can only be hurt while the lantern burns. */
export function canHurt(foe, state) {
  return foe.type !== 'wraith' || state.litTurns > 0;
}

/** The four neighbours of a tile, for interactions and gear. */
export function neighbours(x, y) {
  return [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]];
}
