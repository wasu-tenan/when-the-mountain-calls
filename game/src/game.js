// The game itself: one turn at a time. Movement, combat, gear, the quest, the
// clue, the return journey and death. Pure logic: no drawing, no browser, so the
// same code runs in the browser and in a headless playtest.
import { GRID, QUESTS, GEAR, FOES, PLAYER, FOOD_EVERY_TURNS, HUNGER_EVERY_TURNS, LANTERN_TURNS, TORCH_TURNS, WOLF_DISTRACT_TURNS } from './config.js';
import { generatePass } from './pass.js';
import { makeRng } from './random.js';
import { foeAt, tileAt, moveFoe, foeDamage, playerDamage, canHurt, neighbours } from './encounter.js';

export function createGame(seed) {
  const pass = generatePass(seed);
  const rng = makeRng(seed ^ 0x5f3759df);
  const region = pass.regions[0];
  const state = {
    seed, pass, rng, regionIndex: 0,
    player: { x: region.start.x, y: region.start.y, hp: PLAYER.hp, maxHp: PLAYER.hp },
    rations: PLAYER.rations,
    turns: 0, kills: 0, gearFound: 0,
    gear: {
      lantern: 0, torch: 0, rope: false, crampons: false,
      horn: 0, charm: false, pick: false,
    },
    litTurns: 0, litKind: null,
    questDone: false, returning: false,
    clueKnown: false, clueRead: false,
    visited: new Set([0]),
    log: [],
    outcome: null, cause: '',
    banditChoice: null,
    foodTimer: FOOD_EVERY_TURNS, hungerTimer: HUNGER_EVERY_TURNS,
    started: false,
  };
  log(state, `Seed ${seed}. Quest: ${pass.questDef.verb} — ${pass.questDef.target}.`);
  log(state, 'Find the cairn stone. It tells the truth; the weathered signs lie.');
  return state;
}

export function log(state, message) {
  state.log.push(message);
  if (state.log.length > 60) state.log.shift();
}

export function currentRegion(state) {
  return state.pass.regions[state.regionIndex];
}

function hurtPlayer(state, amount, cause) {
  state.player.hp -= amount;
  if (state.player.hp <= 0) {
    state.player.hp = 0;
    state.outcome = 'death';
    state.cause = cause;
    log(state, `You die — ${cause}. The mountain keeps you.`);
  }
}

function removeFoe(state, foe) {
  const foes = currentRegion(state).foes;
  const i = foes.indexOf(foe);
  if (i >= 0) foes.splice(i, 1);
}

// ---- the return journey: the pass changes behind you ----

function applyReturnChange(state) {
  state.returning = true;
  for (const index of state.visited) {
    const region = state.pass.regions[index];
    for (const tile of region.avalanche) {
      if (region.tiles[tile.y][tile.x] === '.') region.tiles[tile.y][tile.x] = tile.to;
    }
    if (region.shortcut && region.tiles[region.shortcut.y][region.shortcut.x] === '#') {
      region.tiles[region.shortcut.y][region.shortcut.x] = '.';
    }
    // The mountain provides for the way home: a ration cache near the way
    // west in every region you crossed, so the return is a climb, not a fast.
    const home = region.up ?? region.start;
    if (home) {
      let placedCache = false;
      for (let tries = 0; tries < 40 && !placedCache; tries += 1) {
        const x = home.x + state.rng.range(-6, 6);
        const y = home.y + state.rng.range(-4, 4);
        const ch = tileAt(region, x, y);
        if (ch === '.' && !foeAt(state, x, y)
          && !(x === home.x && y === home.y)
          && !region.items.some((it) => it.x === x && it.y === y)) {
          region.items.push({ x, y, kind: 'ration', gear: 'ration' });
          placedCache = true;
        }
      }
    }
    // New wolves prowl the high trail you already walked. The low regions
    // stay quiet on the way home — the mountain stirs where you did your deed.
    if (index < 4) continue;
    let placed = false;
    for (let tries = 0; tries < 30 && !placed; tries += 1) {
      const x = 2 + state.rng.int(GRID.cols - 4);
      const y = 2 + state.rng.int(GRID.rows - 4);
      const ch = tileAt(region, x, y);
      if (ch === '.' && !foeAt(state, x, y) && Math.abs(x - state.player.x) + Math.abs(y - state.player.y) > 6) {
        region.foes.push({ x, y, type: 'wolf', hp: FOES.wolf.hp, distracted: 0 });
        placed = true;
      }
    }
  }
  log(state, 'THE PASS HAS CHANGED — the mountain answers your deed.');
  log(state, 'Rubble blocks old ground, drifts have shifted, new wolves prowl the trail — and caches wait by the way home.');
}

function completeQuest(state) {
  state.questDone = true;
  log(state, state.pass.questDef.doneText);
  // The deed done, the mountain provides for the way home: the return journey
  // is a second gauntlet of new wolves and changed ground, so the climber
  // starts it whole — the challenge is the way back, not a slow bleed.
  state.player.hp = state.player.maxHp;
  state.rations += 6;
  state.gear.lantern += 3;
  log(state, `The mountain provides for the way home: wounds close (HP ${state.player.maxHp}/${state.player.maxHp}), +6 rations (now ${state.rations}), lantern rekindled (+3 charges).`);
  log(state, 'Now get back to the trailhead (H) in region 1 — alive.');
  applyReturnChange(state);
}

// ---- one turn: the foes move, the light burns down, the road eats ----

function endTurn(state, cost) {
  for (let step = 0; step < cost; step += 1) {
    state.turns += 1;
    // After the first step of a turn, every foe may act again: a counterattack
    // only spends the foe's first step, never the whole turn.
    if (step > 0) for (const foe of currentRegion(state).foes) foe.acted = false;
    if (state.litTurns > 0) {
      state.litTurns -= 1;
      if (state.litTurns === 0) log(state, 'Your light gutters out. The dark closes in.');
    }
    // The foes move. Each foe acts once per step: it moves, or it attacks.
    const region = currentRegion(state);
    for (const foe of region.foes.slice()) {
      if (foe.hp <= 0 || foe.acted || state.outcome) continue;
      const def = FOES[foe.type];
      const dist = Math.max(Math.abs(foe.x - state.player.x), Math.abs(foe.y - state.player.y));
      const steps = foe.type === 'wolf' && dist <= 4 && foe.distracted <= 0 ? 2 : 1;
      for (let s = 0; s < steps && !state.outcome; s += 1) {
        if (foe.hp <= 0) break;
        // A foe attacks only when it started this turn beside you (see
        // moveFoe): one that just closed in gives you a turn to answer.
        const result = moveFoe(state, foe, state.rng, s === 0 && dist <= 1);
        if (result === 'attack') {
          foe.acted = true;
          const dmg = foeDamage(foe, state);
          hurtPlayer(state, dmg, `a ${def.name}'s ${dmg} damage`);
          log(state, `The ${def.name} hits you for ${dmg}. HP ${state.player.hp}/${state.player.maxHp}.`);
          break;
        }
        // A wolf that runs onto ice slips and falls hard: lure them there.
        if (result === 'move' && foe.type === 'wolf' && tileAt(region, foe.x, foe.y) === ',') {
          foe.hp -= 2;
          log(state, 'The snow-wolf slips on the ice and falls hard (-2 HP).');
          if (foe.hp <= 0) {
            state.kills += 1;
            removeFoe(state, foe);
            log(state, 'The snow-wolf falls. The ice did your work.');
          }
          break;
        }
      }
    }
    if (state.outcome) return;
    // The road eats a ration every so often; with none, hunger eats you.
    state.foodTimer -= 1;
    if (state.foodTimer <= 0) {
      state.foodTimer = FOOD_EVERY_TURNS;
      if (state.rations > 0) {
        state.rations -= 1;
        log(state, `The road eats a ration. ${state.rations} left.`);
      }
    }
    if (state.rations <= 0) {
      state.hungerTimer -= 1;
      if (state.hungerTimer <= 0) {
        state.hungerTimer = HUNGER_EVERY_TURNS;
        hurtPlayer(state, 1, 'hunger on an empty belly');
        log(state, 'Hunger gnaws. HP -1. Find food or finish the quest.');
      }
    }
  }
}

// ---- the player's actions ----

function tryMove(state, dx, dy) {
  if (state.outcome || state.banditChoice) return;
  const region = currentRegion(state);
  const p = state.player;
  const nx = p.x + dx;
  const ny = p.y + dy;
  const ch = tileAt(region, nx, ny);

  const foe = foeAt(state, nx, ny);
  if (foe) { attack(state, foe); return; }

  if (ch === '#' || ch === 'T' || ch === '*') return; // solid ground: no turn spent
  if (ch === '=') {
    if (!state.gear.rope) { log(state, 'A chasm yawns across the trail. The Climbing Rope would carry you over.'); return; }
    log(state, 'You cross the chasm on your rope.');
  }

  let cost = 1;
  if (ch === '~') { cost = 2; log(state, 'You wade a snowdrift — slow going. The wolves do not wait.'); }
  if (ch === ',') {
    if (!state.gear.crampons) log(state, 'Ice! You slide.');
    else log(state, 'Your crampons bite the ice. Steady.');
  }

  p.x = nx; p.y = ny;

  // Ice without crampons slides you one tile further, into whatever is there.
  if (ch === ',' && !state.gear.crampons) {
    const sx = nx + dx;
    const sy = ny + dy;
    const slideFoe = foeAt(state, sx, sy);
    const sch = tileAt(region, sx, sy);
    if (slideFoe) { attack(state, slideFoe); return; }
    if (sch === '.' || sch === ',' || sch === '~' || sch === '>' || sch === '<' || sch === 'H') {
      p.x = sx; p.y = sy;
    }
  }

  afterStep(state);
  endTurn(state, cost);
}

function afterStep(state) {
  const region = currentRegion(state);
  const p = state.player;
  const ch = tileAt(region, p.x, p.y);

  if (ch === '>' && region.down) { changeRegion(state, state.regionIndex + 1, 1); return; }
  if (ch === '<' && region.up) { changeRegion(state, state.regionIndex - 1, -1); return; }
  if (ch === 'H' && state.regionIndex === 0 && state.questDone) {
    state.outcome = 'victory';
    log(state, 'You step back onto the trailhead. The mountain let you go.');
    return;
  }

  // The cairn tells the truth; the signs lie. Stepping on one reads it.
  if (ch === 'C' && !state.clueRead) {
    state.clueRead = true;
    state.clueKnown = true;
    log(state, `The cairn stone reads: "${state.pass.questDef.target} lies in ${state.pass.regions[state.pass.targetRegion].name} (region ${state.pass.targetRegion + 1})."`);
    log(state, `Gear that opens the way: ${GEAR[state.pass.questDef.gearNeeded].name}. ${state.pass.questDef.gearWhy}`);
  }
  if (ch === '?') {
    const sign = region.signs.find((s) => s.x === p.x && s.y === p.y);
    if (sign) log(state, `${sign.text} (A sign. The cairn told the truth.)`);
  }

  // Gear on the ground is picked up by walking over it.
  const items = region.items;
  for (let i = items.length - 1; i >= 0; i -= 1) {
    const item = items[i];
    if (item.x !== p.x || item.y !== p.y) continue;
    items.splice(i, 1);
    if (item.kind === 'ration') {
      state.rations += 4;
      log(state, `Ration cache! +4 rations (now ${state.rations}). Food is time; time is life.`);
    } else {
      const def = GEAR[item.gear];
      state.gearFound += 1;
      if (item.gear === 'lantern') state.gear.lantern += def.charges;
      else if (item.gear === 'torch') state.gear.torch += def.charges;
      else if (item.gear === 'horn') state.gear.horn += def.charges;
      else if (item.gear === 'rope') state.gear.rope = true;
      else if (item.gear === 'crampons') state.gear.crampons = true;
      else if (item.gear === 'charm') state.gear.charm = true;
      else if (item.gear === 'pick') state.gear.pick = true;
      log(state, `Found: ${def.name} — ${def.desc}`);
    }
  }
}

function changeRegion(state, next, direction) {
  state.regionIndex = next;
  state.visited.add(next);
  const region = currentRegion(state);
  const p = state.player;
  // Arrive at the stair that leads back the way you came: eastbound you enter
  // through the up stair, westbound through the down stair.
  const stair = direction > 0 ? region.up : region.down;
  if (stair) { p.x = stair.x; p.y = stair.y; }
  else if (next === 0 && region.start) { p.x = region.start.x; p.y = region.start.y; }
  log(state, `Region ${next + 1} of 9 — ${region.name}${region.dark ? ' (DARK — light helps)' : ''}.`);
}

function attack(state, foe) {
  if (state.outcome) return;
  const def = FOES[foe.type];
  // The bandit does not want a fight at first: he wants his toll.
  if (foe.type === 'bandit' && !foe.hostile) {
    state.banditChoice = { foe };
    log(state, `The mountain bandit bars the narrow pass. "Two rations, friend — or steel." [F]ight  [P]ay 2 rations  [R]etreat`);
    return;
  }
  if (!canHurt(foe, state)) {
    log(state, 'Your fist passes through the storm-wraith. Light the Cairn Lantern (1) and it can be hurt.');
    endTurn(state, 1);
    return;
  }
  const dmg = playerDamage(state);
  foe.hp -= dmg;
  log(state, `You hit the ${def.name} for ${dmg} (${Math.max(0, foe.hp)} HP left).`);
  if (foe.hp <= 0) {
    state.kills += 1;
    removeFoe(state, foe);
    log(state, `The ${def.name} falls. ${state.kills} foe${state.kills === 1 ? '' : 's'} slain.`);
    if (foe.type === 'beast') {
      log(state, 'The White Maw is driven off — beaten, not merely scared.');
      completeQuest(state);
    }
    endTurn(state, 1);
    return;
  }
  // It hits back: fighting always costs something. That counterattack is the
  // foe's action for this turn, so it does not hit again in the foe phase.
  const back = foeDamage(foe, state);
  foe.acted = true;
  hurtPlayer(state, back, `a ${def.name}'s ${back} damage`);
  log(state, `The ${def.name} hits back for ${back}. HP ${state.player.hp}/${state.player.maxHp}.`);
  endTurn(state, 1);
}

function interact(state) {
  if (state.outcome || state.banditChoice) return;
  const region = currentRegion(state);
  const p = state.player;
  const tiles = [[p.x, p.y], ...neighbours(p.x, p.y)];
  for (const [x, y] of tiles) {
    const ch = tileAt(region, x, y);
    if (ch === 'R' && state.pass.quest === 'relic') {
      region.tiles[y][x] = '.';
      log(state, 'You lift the Ember of the First Fire from its cold stone bed.');
      completeQuest(state);
      endTurn(state, 1);
      return;
    }
    if (ch === 'S' && state.pass.quest === 'curse') {
      if (state.gear.charm) {
        log(state, 'You set the Sunward Charm on the shrine.');
        completeQuest(state);
      } else {
        hurtPlayer(state, 4, "the shrine's cold bite");
        log(state, 'The shrine burns cold without the Sunward Charm. -4 HP. Find the charm first.');
      }
      endTurn(state, 1);
      return;
    }
  }
  if (state.pass.quest === 'beast') {
    log(state, 'The White Maw is out there. The Goat-Horn (3) drives it out — or beat it down with the Iron Pick.');
    return;
  }
  log(state, 'Nothing here answers. The mountain is quiet.');
}

function useLantern(state) {
  if (state.gear.lantern <= 0) { log(state, 'No Cairn Lantern. One lies somewhere in the pass.'); return; }
  if (state.litTurns > 0 && state.litKind === 'lantern') { log(state, 'The lantern already burns.'); return; }
  state.gear.lantern -= 1;
  state.litTurns = LANTERN_TURNS;
  state.litKind = 'lantern';
  if (!state.clueKnown) {
    state.clueKnown = true;
    log(state, `The Cairn Lantern flares — and the true clue burns clear: ${state.pass.questDef.target} lies in ${state.pass.regions[state.pass.targetRegion].name} (region ${state.pass.targetRegion + 1}).`);
  } else {
    log(state, 'The Cairn Lantern burns steady. The dark pulls back; wraiths can be hurt while it lasts.');
  }
  endTurn(state, 1);
}

function useTorch(state) {
  if (state.gear.torch <= 0) { log(state, 'No Pine Torch. One lies somewhere in the pass.'); return; }
  state.gear.torch -= 1;
  state.litTurns = TORCH_TURNS;
  state.litKind = 'torch';
  const region = currentRegion(state);
  const p = state.player;
  let melted = false;
  let scattered = 0;
  for (const [x, y] of neighbours(p.x, p.y)) {
    if (tileAt(region, x, y) === '~') { region.tiles[y][x] = '.'; melted = true; }
    const foe = foeAt(state, x, y);
    if (foe && foe.type === 'rat') {
      foe.distracted = 6;
      scattered += 1;
    }
  }
  log(state, `The Pine Torch flares.${melted ? ' A drift melts to open trail.' : ''}${scattered > 0 ? ` ${scattered} rock-rat${scattered === 1 ? '' : 's'} scatter from the flame.` : ''}`);
  endTurn(state, 1);
}

function useHorn(state) {
  if (state.gear.horn <= 0) { log(state, 'No Goat-Horn. One lies somewhere in the pass.'); return; }
  const region = currentRegion(state);
  const p = state.player;
  const beast = region.foes.find((f) => f.type === 'beast' && Math.max(Math.abs(f.x - p.x), Math.abs(f.y - p.y)) <= 3);
  state.gear.horn -= 1;
  if (beast) {
    removeFoe(state, beast);
    log(state, 'You sound the Goat-Horn. The White Maw turns and flees down the pass, howling.');
    completeQuest(state);
    endTurn(state, 1);
    return;
  }
  const wolves = region.foes.filter((f) => f.type === 'wolf');
  for (const wolf of wolves) wolf.distracted = 99;
  log(state, wolves.length > 0
    ? `You sound the Goat-Horn. ${wolves.length} snow-wolf${wolves.length === 1 ? '' : 'ves'} break and run.`
    : 'You sound the Goat-Horn. Nothing answers — the wolves are elsewhere.');
  endTurn(state, 1);
}

function eatRation(state) {
  if (state.rations <= 0) { log(state, 'No rations left. The road is hungry work.'); return; }
  if (state.player.hp >= state.player.maxHp) { log(state, 'You are hale. Save the ration — food is time.'); return; }
  state.rations -= 1;
  state.player.hp = Math.min(state.player.maxHp, state.player.hp + 8);
  log(state, `You eat. +8 HP (now ${state.player.hp}/${state.player.maxHp}). ${state.rations} rations left.`);
  endTurn(state, 1);
}

function throwRation(state) {
  if (state.rations <= 0) { log(state, 'No rations to throw.'); return; }
  const region = currentRegion(state);
  const p = state.player;
  let best = null;
  let bestD = 6;
  for (const foe of region.foes) {
    if (foe.type !== 'wolf' || foe.distracted > 0) continue;
    const d = Math.max(Math.abs(foe.x - p.x), Math.abs(foe.y - p.y));
    if (d <= bestD) { bestD = d; best = foe; }
  }
  state.rations -= 1;
  if (!best) {
    log(state, 'You toss a ration into the snow. No wolf comes. A waste — food is time.');
  } else {
    best.distracted = WOLF_DISTRACT_TURNS;
    log(state, 'You toss a ration. The snow-wolf pads after it, torn between you and the meal.');
  }
  endTurn(state, 1);
}

function resolveBandit(state, key) {
  const choice = state.banditChoice;
  if (!choice) return;
  const foe = choice.foe;
  if (key === 'r') {
    state.banditChoice = null;
    log(state, 'You step back from the bandit. The narrow pass stays his — for now.');
    return;
  }
  if (key === 'p') {
    if (state.rations < 2) {
      log(state, 'You have too few rations for his toll. Fight him, or take the long way round.');
      return;
    }
    state.rations -= 2;
    state.banditChoice = null;
    removeFoe(state, foe);
    log(state, 'The bandit pockets your rations and waves you through. "The mountain provides."');
    endTurn(state, 1);
    return;
  }
  if (key === 'f') {
    state.banditChoice = null;
    foe.hostile = true;
    attack(state, foe);
  }
}

// ---- the one public action: a keypress ----

/** Handle one key (a KeyboardEvent.code). Returns nothing; the state is the record. */
export function handleKey(state, code) {
  if (state.outcome) {
    if (code === 'KeyR') return 'restart';
    return null;
  }
  // A new player action is a new turn: every foe may act again.
  for (const foe of currentRegion(state).foes) foe.acted = false;
  if (state.banditChoice) {
    if (code === 'KeyF') resolveBandit(state, 'f');
    else if (code === 'KeyP') resolveBandit(state, 'p');
    else if (code === 'KeyR') resolveBandit(state, 'r');
    return null;
  }
  if (!state.started) {
    if (code === 'Space' || code === 'Enter') { state.started = true; log(state, 'You shoulder your pack and step onto the trail. Region 1 of 9.'); }
    return null;
  }
  switch (code) {
    case 'ArrowUp': case 'KeyW': tryMove(state, 0, -1); break;
    case 'ArrowDown': case 'KeyS': tryMove(state, 0, 1); break;
    case 'ArrowLeft': case 'KeyA': tryMove(state, -1, 0); break;
    case 'ArrowRight': case 'KeyD': tryMove(state, 1, 0); break;
    case 'Period': case 'Numpad5': endTurn(state, 1); log(state, 'You wait, listening to the mountain.'); break;
    case 'KeyE': interact(state); break;
    case 'Digit1': useLantern(state); break;
    case 'Digit2': useTorch(state); break;
    case 'Digit3': useHorn(state); break;
    case 'Digit4': eatRation(state); break;
    case 'Digit5': throwRation(state); break;
    default: break;
  }
  return null;
}

/** A shortest-path (BFS) route from the player to a tile, for the screenshot autopilot.
 *  With `ignoreFoes`, foe tiles count as passable: the route then walks up to
 *  whatever blocks the way, so a foe in a one-wide corridor cannot stall it. */
// Dijkstra pathfinding with a danger cost: the autopilot routes around foes
// the way a careful climber would — a tile beside a wolf costs extra, because
// stepping into a wolf's reach is a hit you chose. Corridors are 1-wide, so
// sometimes the only way through is past the teeth; the cost only makes the
// detour when one exists.
export function findPath(state, tx, ty, ignoreFoes) {
  const region = currentRegion(state);
  const p = state.player;
  const startKey = `${p.x},${p.y}`;
  const prev = new Map([[startKey, null]]);
  const cost = new Map([[startKey, 0]]);
  const queue = [[0, p.x, p.y]];
  const passable = (x, y) => {
    const ch = tileAt(region, x, y);
    if (ch === '#' || ch === 'T' || ch === '*' || ch === '=') return false;
    if (!ignoreFoes && foeAt(state, x, y)) return false;
    return true;
  };
  // Stepping beside a foe invites a hit on its turn. Price that in.
  const danger = (x, y) => {
    let d = 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const f = foeAt(state, x + dx, y + dy);
      if (!f) continue;
      if (f.type === 'wolf') d += 4;
      else if (f.type === 'wraith') d += 3;
      else if (f.type === 'bandit') d += 3;
      else d += 2;
    }
    return d;
  };
  while (queue.length > 0) {
    // Cheapest first (small grid; a linear scan is fine).
    let bi = 0;
    for (let i = 1; i < queue.length; i += 1) if (queue[i][0] < queue[bi][0]) bi = i;
    const [c, x, y] = queue.splice(bi, 1)[0];
    if (c > (cost.get(`${x},${y}`) ?? Infinity)) continue;
    if (x === tx && y === ty) {
      const path = [];
      let cx = x;
      let cy = y;
      while (!(cx === p.x && cy === p.y)) {
        const prevCell = prev.get(`${cx},${cy}`);
        path.unshift([cx - prevCell[0], cy - prevCell[1]]);
        cx = prevCell[0];
        cy = prevCell[1];
      }
      return path;
    }
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx;
      const ny = y + dy;
      const key = `${nx},${ny}`;
      if (!passable(nx, ny)) continue;
      const nc = c + 1 + danger(nx, ny);
      if (nc < (cost.get(key) ?? Infinity)) {
        cost.set(key, nc);
        prev.set(key, [x, y]);
        queue.push([nc, nx, ny]);
      }
    }
  }
  return null;
}
