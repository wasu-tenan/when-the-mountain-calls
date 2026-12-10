// The screenshot scenes behind ?shot=start|encounter|gear|end. Each one plays the
// real rules forward from a fresh run, steered by a small autopilot that walks the
// seeded pass with BFS, so the frame is what a short game really looks like and
// the same seed always gives the same frame. No scene is drawn by hand.
import { createGame, handleKey, findPath, currentRegion, log } from './game.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { foeAt } from './encounter.js';

const KEY_FOR_STEP = { '1,0': 'ArrowRight', '-1,0': 'ArrowLeft', '0,1': 'ArrowDown', '0,-1': 'ArrowUp' };

// A bandit met on the road gets the toll if the pack can pay it, else the fight:
// standing around while he holds the pass is not a plan.
function resolveBandit(state) {
  if (state.banditChoice) handleKey(state, state.rations >= 2 ? 'KeyP' : 'KeyF');
}

function stepAlong(state, tx, ty) {
  if (state.player.x === tx && state.player.y === ty) return true;
  const adj = adjacentFoes(state);
  // Light the dark before walking in it: a lantern in the pack is no light
  // at all, and a wraith beside you is the moment to burn one.
  if (state.litTurns === 0 && state.gear.lantern > 0
    && (currentRegion(state).dark || adj.some((f) => f.type === 'wraith'))) {
    handleKey(state, 'Digit1');
    return true;
  }
  // Eat when hurt — but keep two rations in reserve for a bandit's toll,
  // unless you are dying on your feet.
  const hurt = state.player.hp < state.player.maxHp;
  const desperate = state.player.hp <= 4;
  if (state.rations > 0 && hurt && (desperate || (state.player.hp <= 12 && state.rations > 2))) {
    handleKey(state, 'Digit4');
    return true;
  }
  // A wolf closing in gets a ration, not a fist, when you can afford it:
  // one ration buys six quiet turns, and a wolf fight costs ~4 HP — roughly
  // a ration of healing. Only when it is close (3 tiles): a wolf further off
  // is a detour, not a debt. Keep one ration in reserve for the road.
  const wolfNear = nearestWolf(state, 3);
  if (wolfNear && state.rations > 1 && state.player.hp <= 16) {
    handleKey(state, 'Digit5');
    return true;
  }
  // The horn clears a region of wolves: sound it when you are hurt and the
  // pack is closing in. Not when this seed's quest needs it for the beast.
  const pack = currentRegion(state).foes.filter((f) => f.type === 'wolf'
    && Math.max(Math.abs(f.x - state.player.x), Math.abs(f.y - state.player.y)) <= 6).length;
  if (state.gear.horn > 0 && state.player.hp <= 10 && pack >= 2 && state.pass.quest !== 'beast') {
    handleKey(state, 'Digit3');
    return true;
  }
  // Clear the way: a foe beside you gets fought — with a 3-damage fist a rat
  // dies in one hit and costs nothing, a wolf in two. Walking past teeth is
  // what costs HP. (Never a bandit — his toll is a choice, not a bump; never
  // a wraith in the dark, which fists cannot hurt.)
  const foe = adj.find((f) => f.type !== 'bandit' && f.type !== 'beast' && f.distracted <= 0 && (f.type !== 'wraith' || state.litTurns > 0));
  if (foe) {
    const dx = Math.sign(foe.x - state.player.x);
    const dy = Math.sign(foe.y - state.player.y);
    handleKey(state, dy === 0 ? KEY_FOR_STEP[`${dx},0`] : KEY_FOR_STEP[`0,${dy}`]);
    resolveBandit(state);
    return true;
  }
  let path = findPath(state, tx, ty);
  if (!path || path.length === 0) {
    // No way round: walk straight at what blocks the corridor and fight it.
    path = findPath(state, tx, ty, true);
  }
  if (!path || path.length === 0) {
    handleKey(state, 'Period');
    return true;
  }
  const [dx, dy] = path[0];
  handleKey(state, KEY_FOR_STEP[`${dx},${dy}`]);
  resolveBandit(state);
  return true;
}

// The nearest cache or piece of gear lying close by on this region, if any.
// Food is worth a longer detour than gear: the road eats, and a hungry
// climber makes bad choices.
function nearestItem(state, maxDist) {
  const region = currentRegion(state);
  const p = state.player;
  let best = null;
  let bestD = Infinity;
  for (const item of region.items) {
    const d = Math.abs(item.x - p.x) + Math.abs(item.y - p.y);
    const limit = item.kind === 'ration' ? 14 : 8;
    if (d <= limit && d < bestD) { bestD = d; best = item; }
  }
  return best;
}

// Walk, region by region, to a tile in a (possibly later) region. Eastbound only.
// A cache or a piece of gear lying close by is detoured for on either leg:
// a climber who walks past food and tools is not careful, he is careless.
function navigateTo(state, regionIndex, x, y, maxTurns) {
  let guard = 0;
  while (guard < maxTurns) {
    guard += 1;
    if (state.outcome) return false;
    if (state.regionIndex === regionIndex && state.player.x === x && state.player.y === y) return true;
    const near = nearestItem(state);
    if (near && !(state.regionIndex === regionIndex && near.x === x && near.y === y)) {
      if (!stepAlong(state, near.x, near.y)) return false;
      continue;
    }
    if (state.regionIndex < regionIndex) {
      const region = currentRegion(state);
      if (!region.down) return false;
      if (!stepAlong(state, region.down.x, region.down.y)) return false;
    } else if (!stepAlong(state, x, y)) return false;
  }
  return state.regionIndex === regionIndex && state.player.x === x && state.player.y === y;
}

function adjacentFoe(state) {
  const p = state.player;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const foe = foeAt(state, p.x + dx, p.y + dy);
    if (foe) return foe;
  }
  return null;
}

// Every foe beside the player: the autopilot must see the wolf behind the rat.
function adjacentFoes(state) {
  const p = state.player;
  const out = [];
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const foe = foeAt(state, p.x + dx, p.y + dy);
    if (foe) out.push(foe);
  }
  return out;
}

// The nearest wolf within `range` tiles that is not already distracted.
function nearestWolf(state, range) {
  const region = currentRegion(state);
  const p = state.player;
  let best = null;
  let bestD = range + 1;
  for (const foe of region.foes) {
    if (foe.type !== 'wolf' || foe.distracted > 0) continue;
    const d = Math.max(Math.abs(foe.x - p.x), Math.abs(foe.y - p.y));
    if (d < bestD) { bestD = d; best = foe; }
  }
  return best;
}

// Walk up to a foe and stop beside it: the panel then shows the choice it offers.
function stageEncounter(state) {
  handleKey(state, 'Space');
  // Prefer a wolf in the early regions: the choice is the picture. A bandit
  // only if no wolf is near — his toll is a modal, not a standoff.
  let target = null;
  for (let ri = 0; ri < 4 && !target; ri += 1) {
    const region = state.pass.regions[ri];
    const wolf = region.foes.find((f) => f.type === 'wolf');
    if (wolf) target = { ...wolf, regionIndex: ri };
  }
  for (let ri = 0; ri < 4 && !target; ri += 1) {
    const region = state.pass.regions[ri];
    const bandit = region.foes.find((f) => f.type === 'bandit');
    if (bandit) target = { ...bandit, regionIndex: ri };
  }
  if (!target) {
    for (let ri = 0; ri < 9 && !target; ri += 1) {
      const region = state.pass.regions[ri];
      const foe = region.foes[0];
      if (foe) target = { ...foe, regionIndex: ri };
    }
  }
  if (!target) return { screen: SCREEN_PLAY };
  // Walk to a tile beside it.
  let guard = 0;
  while (guard < 400 && !state.outcome) {
    guard += 1;
    const foe = adjacentFoe(state);
    if (foe) break;
    // The foe may have moved: re-find it in its region each step.
    const region = state.pass.regions[target.regionIndex];
    const live = region.foes.find((f) => f.type === target.type);
    if (!live) break;
    if (state.regionIndex < target.regionIndex) {
      const here = currentRegion(state);
      if (!here.down || !stepAlong(state, here.down.x, here.down.y)) break;
      continue;
    }
    // Step to the free tile beside the foe that is closest to us.
    const p = state.player;
    const beside = [[1, 0], [-1, 0], [0, 1], [0, -1]]
      .map(([dx, dy]) => ({ x: live.x + dx, y: live.y + dy }))
      .filter((t) => t.x >= 0 && t.y >= 0)
      .sort((a, b) => Math.abs(a.x - p.x) + Math.abs(a.y - p.y) - (Math.abs(b.x - p.x) + Math.abs(b.y - p.y)));
    let stepped = false;
    for (const tile of beside) {
      if (stepAlong(state, tile.x, tile.y)) { stepped = true; break; }
    }
    if (!stepped) break;
  }
  const foe = adjacentFoe(state);
  if (foe) log(state, `A ${foe.type === 'wolf' ? 'snow-wolf' : foe.type === 'bandit' ? 'mountain bandit' : foe.type} bars your way. Fight, spend gear, or retreat — your call.`);
  return { screen: SCREEN_PLAY };
}

// Read the true clue, find a light, and use it: the HUD then shows the clue.
function stageGear(state) {
  handleKey(state, 'Space');
  const pass = state.pass;
  if (pass.regions[pass.clueRegion].cairn) {
    const c = pass.regions[pass.clueRegion].cairn;
    navigateTo(state, pass.clueRegion, c.x, c.y, 500);
  }
  // A lantern first, a torch second, wherever in the pass it lies.
  for (const want of ['lantern', 'torch']) {
    if (state.outcome) break;
    let found = null;
    for (let ri = 0; ri < 8 && !found; ri += 1) {
      const item = pass.regions[ri].items.find((it) => it.gear === want);
      if (item) found = { ...item, regionIndex: ri };
    }
    if (!found) continue;
    if (!navigateTo(state, found.regionIndex, found.x, found.y, 800)) continue;
    if (state.gear.lantern > 0) handleKey(state, 'Digit1');
    else if (state.gear.torch > 0) handleKey(state, 'Digit2');
    break;
  }
  return { screen: SCREEN_PLAY };
}

// Reckless to the end: chase every foe, use nothing, eat nothing. Hunger or a
// foe finishes the run, and the game-over panel reports the outcome.
function stageEnd(state) {
  handleKey(state, 'Space');
  let guard = 0;
  while (!state.outcome && guard < 5000) {
    guard += 1;
    const region = currentRegion(state);
    const p = state.player;
    let foe = adjacentFoe(state);
    if (foe) {
      const dx = foe.x - p.x;
      const dy = foe.y - p.y;
      handleKey(state, KEY_FOR_STEP[`${Math.sign(dx)},0`] && dy === 0 ? KEY_FOR_STEP[`${Math.sign(dx)},0`] : KEY_FOR_STEP[`0,${Math.sign(dy)}`]);
      if (state.banditChoice) handleKey(state, 'KeyF');
      continue;
    }
    // Nearest foe in this region, else the way east, else wait for hunger.
    let best = null;
    let bestD = Infinity;
    for (const f of region.foes) {
      const d = Math.abs(f.x - p.x) + Math.abs(f.y - p.y);
      if (d < bestD) { bestD = d; best = f; }
    }
    if (best) {
      const beside = [[1, 0], [-1, 0], [0, 1], [0, -1]]
        .map(([dx, dy]) => ({ x: best.x + dx, y: best.y + dy }))
        .sort((a, b) => Math.abs(a.x - p.x) + Math.abs(a.y - p.y) - (Math.abs(b.x - p.x) + Math.abs(b.y - p.y)));
      let stepped = false;
      for (const tile of beside) {
        if (stepAlong(state, tile.x, tile.y)) { stepped = true; break; }
      }
      if (!stepped && region.down) stepAlong(state, region.down.x, region.down.y);
    } else if (region.down) {
      stepAlong(state, region.down.x, region.down.y);
    } else {
      handleKey(state, 'Period');
    }
  }
  return { screen: state.outcome ? SCREEN_OVER : SCREEN_PLAY };
}

export function stageShot(name, world) {
  if (name === 'encounter') return stageEncounter(world);
  if (name === 'gear') return stageGear(world);
  if (name === 'end') return stageEnd(world);
  return { screen: SCREEN_TITLE };
}

// Re-exported for the playtest: a fresh game at a seed.
export function freshGame(seed) {
  return createGame(seed);
}
