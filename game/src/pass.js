// The seeded mountain pass: nine connected regions, one quest per seed, one true
// clue, gear placed before the danger that needs it, foes placed so every ordinary
// encounter has a counter-play. Pure data: no drawing, no browser, no input.
// The same seed always builds the same pass.
import { GRID, REGIONS, QUESTS, FOES } from './config.js';
import { makeRng } from './random.js';

const WALL = '#';
const TRAIL = '.';
const PINE = 'T';
const DRIFT = '~';
const ICE = ',';
const CHASM = '=';

// Tiles a walker can stand on when no gear is carried. Gear never gates movement:
// it makes the pass safer, faster or cheaper. Connectivity is checked against this.
function walkable(ch) {
  return ch !== WALL && ch !== PINE && ch !== CHASM && ch !== '*';
}

function blankTiles() {
  const tiles = [];
  for (let y = 0; y < GRID.rows; y += 1) tiles.push(new Array(GRID.cols).fill(WALL));
  return tiles;
}

function carveRoom(tiles, x, y, w, h) {
  for (let ry = y; ry < y + h; ry += 1) {
    for (let rx = x; rx < x + w; rx += 1) tiles[ry][rx] = TRAIL;
  }
}

function carveCorridor(tiles, x0, y0, x1, y1) {
  let x = x0;
  let y = y0;
  while (x !== x1) { tiles[y][x] = TRAIL; x += x1 > x ? 1 : -1; }
  while (y !== y1) { tiles[y][x] = TRAIL; y += y1 > y ? 1 : -1; }
  tiles[y][x] = TRAIL;
}

// Every tile reachable from (sx, sy) without crossing a wall, pine or chasm.
function reachableFrom(tiles, sx, sy) {
  const seen = new Set([`${sx},${sy}`]);
  const queue = [[sx, sy]];
  while (queue.length > 0) {
    const [x, y] = queue.pop();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= GRID.cols || ny >= GRID.rows) continue;
      if (!walkable(tiles[ny][nx]) || seen.has(`${nx},${ny}`)) continue;
      seen.add(`${nx},${ny}`);
      queue.push([nx, ny]);
    }
  }
  return seen;
}

function trailTiles(tiles, reach) {
  const out = [];
  for (let y = 1; y < GRID.rows - 1; y += 1) {
    for (let x = 1; x < GRID.cols - 1; x += 1) {
      if (tiles[y][x] === TRAIL && (!reach || reach.has(`${x},${y}`))) out.push({ x, y });
    }
  }
  return out;
}

function farTile(list, x0, y0, rng) {
  // A tile far from (x0, y0): the far end of a region, where targets and stairs sit.
  const shuffled = rng.shuffle(list);
  shuffled.sort((a, b) => (Math.abs(b.x - x0) + Math.abs(b.y - y0)) - (Math.abs(a.x - x0) + Math.abs(a.y - y0)));
  return shuffled[0];
}

function buildRegion(rng, index, quest, targetRegion) {
  const tiles = blankTiles();
  const rooms = [];
  const roomCount = 3 + rng.int(3);
  for (let i = 0; i < roomCount; i += 1) {
    const w = rng.range(6, 11);
    const h = rng.range(4, 7);
    const x = rng.range(2, GRID.cols - w - 2);
    const y = rng.range(2, GRID.rows - h - 2);
    carveRoom(tiles, x, y, w, h);
    rooms.push({ x, y, w, h, cx: x + Math.floor(w / 2), cy: y + Math.floor(h / 2) });
  }
  rooms.sort((a, b) => a.cx - b.cx);
  for (let i = 1; i < rooms.length; i += 1) {
    carveCorridor(tiles, rooms[i - 1].cx, rooms[i - 1].cy, rooms[i].cx, rooms[i].cy);
  }
  // The west entry and the east exit always join the room chain.
  carveCorridor(tiles, 1, rooms[0].cy, rooms[0].cx, rooms[0].cy);
  carveCorridor(tiles, rooms[rooms.length - 1].cx, rooms[rooms.length - 1].cy, GRID.cols - 2, rooms[rooms.length - 1].cy);

  // Pines: impassable, but only where they cannot cut the pass.
  const pineCount = rng.range(4, 9);
  for (let i = 0; i < pineCount; i += 1) {
    const x = rng.range(2, GRID.cols - 3);
    const y = rng.range(2, GRID.rows - 3);
    if (tiles[y][x] === TRAIL) tiles[y][x] = PINE;
  }

  // Snowdrifts: crossing one costs two turns. More of them high up the mountain.
  const driftCount = rng.range(5, 8) + (index >= 6 ? 4 : 0);
  for (let i = 0; i < driftCount; i += 1) {
    const x = rng.range(2, GRID.cols - 3);
    const y = rng.range(2, GRID.rows - 3);
    if (tiles[y][x] === TRAIL) tiles[y][x] = DRIFT;
  }

  // Ice patches on the high, cold regions: you slide one tile further.
  if (index === 3 || index === 4 || index === 6 || index === 7) {
    for (let p = 0; p < 2; p += 1) {
      const x = rng.range(3, GRID.cols - 6);
      const y = rng.range(3, GRID.rows - 5);
      for (let i = 0; i < rng.range(3, 6); i += 1) {
        const nx = x + rng.int(3);
        const ny = y + rng.int(2);
        if (tiles[ny][nx] === TRAIL) tiles[ny][nx] = ICE;
      }
    }
  }

  // A chasm lake in the Frozen Tarn: rope cuts straight across, the trail goes round.
  if (index === 4) {
    const cx = rng.range(14, 24);
    const cy = rng.range(8, 14);
    for (let i = 0; i < 6; i += 1) {
      const x = cx + rng.int(5) - 2;
      const y = cy + rng.int(3) - 1;
      if (tiles[y][x] === TRAIL) tiles[y][x] = CHASM;
    }
  }

  // Pines and the chasm can seal the only corridor to a room: revert blocking
  // tiles, one at a time from the reachable frontier, until every room centre
  // and the far exit are reachable from the west entry.
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const reach = reachableFrom(tiles, 1, rooms[0].cy);
    const targets = [...rooms.map((r) => [r.cx, r.cy]), [GRID.cols - 2, rooms[rooms.length - 1].cy]];
    const missing = targets.filter(([x, y]) => !reach.has(`${x},${y}`));
    if (missing.length === 0) break;
    const blockers = [];
    for (let y = 1; y < GRID.rows - 1; y += 1) {
      for (let x = 1; x < GRID.cols - 1; x += 1) {
        if ((tiles[y][x] === PINE || tiles[y][x] === CHASM)
          && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => reach.has(`${x + dx},${y + dy}`))) {
          blockers.push([x, y]);
        }
      }
    }
    if (blockers.length === 0) break;
    const [bx, by] = blockers[rng.int(blockers.length)];
    tiles[by][bx] = TRAIL;
  }

  const dark = index === 5 || (index === targetRegion && quest === 'relic');
  const region = {
    index, name: REGIONS[index], dark, tiles, rooms,
    up: null, down: null, start: null,
    items: [], foes: [], cairn: null, signs: [], target: null,
    avalanche: [], shortcut: null,
  };

  // Stairs and the start sit on reachable ground, west entry then east exit.
  // Any walkable tile counts: a drift or an ice patch is still a stair.
  const entry = { x: 1, y: rooms[0].cy };
  const reach = reachableFrom(tiles, entry.x, entry.y);
  const open = [];
  for (let y = 1; y < GRID.rows - 1; y += 1) {
    for (let x = 1; x < GRID.cols - 1; x += 1) {
      if (reach.has(`${x},${y}`) && walkable(tiles[y][x])) open.push({ x, y });
    }
  }
  const west = open.filter((t) => t.x < 12);
  const east = open.filter((t) => t.x > GRID.cols - 13);
  if (index > 0 && west.length > 0) {
    region.up = west[rng.int(west.length)];
    tiles[region.up.y][region.up.x] = '<';
  }
  if (index < 8 && east.length > 0) {
    region.down = farTile(east, entry.x, entry.y, rng);
    tiles[region.down.y][region.down.x] = '>';
  }
  if (index === 0) {
    region.start = { x: 2, y: rooms[0].cy };
    tiles[region.start.y][region.start.x] = 'H';
  }
  return region;
}

function placeOnTrail(region, rng, avoid, reach) {
  const open = trailTiles(region.tiles, null).filter((t) => {
    if (region.tiles[t.y][t.x] !== TRAIL) return false;
    if (reach && !reach.has(`${t.x},${t.y}`)) return false;
    for (const a of avoid) if (a.x === t.x && a.y === t.y) return false;
    return true;
  });
  if (open.length === 0) return null;
  return open[rng.int(open.length)];
}

// Tiles the avalanche will change when the quest is done and you turn back:
// trail off the main west-east line, so the way home is never sealed, only harder.
// Rubble is impassable, so a rubble tile is only allowed if converting it leaves
// every tile reachable from the region's entry stair — the way home is never
// sealed by the very change that is meant to make it interesting.
function planReturnChange(region, rng) {
  const entry = region.down ?? region.up ?? { x: 1, y: region.rooms[0].cy };
  const before = reachableFrom(region.tiles, entry.x, entry.y);
  const open = trailTiles(region.tiles, before).filter((t) => {
    const onLine = Math.abs(t.y - region.rooms[0].cy) <= 1;
    return !onLine && region.tiles[t.y][t.x] === TRAIL;
  });
  const picked = rng.shuffle(open).slice(0, rng.range(4, 7));
  const avalanche = [];
  for (const t of picked) {
    let to = rng.chance(0.6) ? '*' : '~';
    if (to === '*') {
      region.tiles[t.y][t.x] = '*';
      const after = reachableFrom(region.tiles, entry.x, entry.y);
      let sealed = false;
      for (const key of before) if (!after.has(key)) { sealed = true; break; }
      region.tiles[t.y][t.x] = TRAIL;
      if (sealed) to = '~';
    }
    avalanche.push({ x: t.x, y: t.y, to });
  }
  region.avalanche = avalanche;
  // One thin wall between two trail tiles becomes a shortcut home.
  for (let tries = 0; tries < 40 && !region.shortcut; tries += 1) {
    const x = rng.range(2, GRID.cols - 3);
    const y = rng.range(2, GRID.rows - 3);
    if (region.tiles[y][x] !== WALL) continue;
    const left = region.tiles[y][x - 1] === TRAIL;
    const right = region.tiles[y][x + 1] === TRAIL;
    const up = region.tiles[y - 1][x] === TRAIL;
    const down = region.tiles[y + 1][x] === TRAIL;
    if ((left && right) || (up && down)) region.shortcut = { x, y };
  }
}

// A bandit belongs on the narrow ground: the one-wide stretch of the exit
// corridor east of the last room, where there is no way round him — only the
// toll, the fight, or the long way back. Anywhere else he is decoration.
function placeBandit(region, rng, avoid, reach) {
  const last = region.rooms[region.rooms.length - 1];
  const row = last.cy;
  const eastEdge = last.x + last.w;
  const spots = [];
  for (let x = eastEdge + 1; x < GRID.cols - 3; x += 1) {
    if (!['.', '~', ','].includes(region.tiles[row][x])) continue;
    if (!reach.has(`${x},${row}`)) continue;
    if (avoid.some((a) => a.x === x && a.y === row)) continue;
    spots.push({ x, y: row });
  }
  if (spots.length > 0) return spots[rng.int(spots.length)];
  return null;
}

// A ration cache sits on the way out: on the exit corridor just west of the
// down stair, where a climber heading east cannot miss it. Food is the clock,
// and the clock should be fed on the road, not hunted for.
function placeCache(region, rng, avoid, reach) {
  const down = region.down;
  if (down) {
    const spots = [];
    for (let x = down.x - 5; x < down.x; x += 1) {
      if (!['.', '~', ','].includes(region.tiles[down.y][x])) continue;
      if (!reach.has(`${x},${down.y}`)) continue;
      if (avoid.some((a) => a.x === x && a.y === down.y)) continue;
      spots.push({ x, y: down.y });
    }
    if (spots.length > 0) return spots[rng.int(spots.length)];
  }
  return null;
}

export function generatePass(seed) {
  const rng = makeRng(seed);
  const questKeys = Object.keys(QUESTS);
  const quest = questKeys[rng.int(questKeys.length)];
  const targetRegion = rng.pick([6, 7, 8]);
  const clueRegion = rng.pick([1, 2]);
  const regions = [];
  for (let i = 0; i < 9; i += 1) regions.push(buildRegion(rng, i, quest, targetRegion));

  const questDef = QUESTS[quest];
  const avoid = [];
  // Reachable tiles per region, from the west entry: everything placed from here
  // on (clue, gear, foes, target) sits on ground the player can actually reach.
  const reachByRegion = regions.map((r) => reachableFrom(r.tiles, 1, r.rooms[0].cy));
  const place = (region, avoidList) => placeOnTrail(region, rng, avoidList, reachByRegion[region.index]);
  for (const r of regions) {
    if (r.up) avoid.push(r.up);
    if (r.down) avoid.push(r.down);
    if (r.start) avoid.push(r.start);
  }

  // The true clue: a cairn stone in region 2 or 3, naming the target region exactly.
  const cairnAt = place(regions[clueRegion], avoid);
  if (cairnAt) {
    regions[clueRegion].cairn = cairnAt;
    regions[clueRegion].tiles[cairnAt.y][cairnAt.x] = 'C';
    avoid.push(cairnAt);
  }

  // False rumours: weathered signs that name the WRONG region. Trust the cairn.
  const wrongRegions = [0, 1, 2, 3, 4, 5, 6, 7, 8].filter((i) => i !== targetRegion && i !== clueRegion);
  const signRegions = rng.shuffle(wrongRegions).slice(0, 2);
  for (const si of signRegions) {
    const at = place(regions[si], avoid);
    if (!at) continue;
    const wrong = rng.pick(wrongRegions.filter((i) => i !== si));
    regions[si].signs.push({ x: at.x, y: at.y, text: `A weathered sign reads: "${questDef.target} lies in ${REGIONS[wrong]}."` });
    regions[si].tiles[at.y][at.x] = '?';
    avoid.push(at);
  }

  // The quest target, far east in its region.
  const targetAt = place(regions[targetRegion], avoid);
  if (targetAt) {
    regions[targetRegion].target = { x: targetAt.x, y: targetAt.y, kind: quest };
    if (quest === 'relic') regions[targetRegion].tiles[targetAt.y][targetAt.x] = 'R';
    if (quest === 'curse') regions[targetRegion].tiles[targetAt.y][targetAt.x] = 'S';
    avoid.push(targetAt);
  }

  // Gear: the piece the quest needs is placed BEFORE the target region, guarded.
  const needed = questDef.gearNeeded;
  const gearRegion = rng.range(3, Math.max(3, targetRegion - 1));
  const gearAt = place(regions[gearRegion], avoid);
  if (gearAt) {
    regions[gearRegion].items.push({ x: gearAt.x, y: gearAt.y, kind: 'gear', gear: needed });
    avoid.push(gearAt);
    const guard = place(regions[gearRegion], avoid);
    if (guard) regions[gearRegion].foes.push({ x: guard.x, y: guard.y, type: 'wolf', hp: FOES.wolf.hp });
  }

  // The rest of the gear, one piece per region across the middle of the pass.
  const others = rng.shuffle(['lantern', 'torch', 'rope', 'crampons', 'horn', 'charm', 'pick'].filter((g) => g !== needed));
  const gearRegions = rng.shuffle([1, 2, 3, 4, 5, 6, 7]).slice(0, 5);
  for (let i = 0; i < gearRegions.length && i < others.length; i += 1) {
    const at = place(regions[gearRegions[i]], avoid);
    if (!at) continue;
    regions[gearRegions[i]].items.push({ x: at.x, y: at.y, kind: 'gear', gear: others[i] });
    avoid.push(at);
  }

  // Ration caches: food is the clock, and the clock is a decision.
  for (const ri of [1, 2, 4, 6]) {
    const at = placeCache(regions[ri], rng, avoid, reachByRegion[ri]) ?? place(regions[ri], avoid);
    if (!at) continue;
    regions[ri].items.push({ x: at.x, y: at.y, kind: 'ration', gear: 'ration' });
    avoid.push(at);
  }

  // Foes: early rats in packs, wolves from the Goat Track on, bandits on narrow
  // ground, wraiths in the dark. Later regions are thicker with them.
  const foePlan = [
    [['rat', 2]],
    [['rat', 2]],
    [['rat', 1], ['wolf', 1]],
    [['wolf', 1], ['bandit', 1]],
    [['wolf', 1]],
    [['wraith', 1], ['wolf', 1], ['bandit', 1]],
    [['wraith', 1], ['wolf', 1]],
    [['wolf', 1], ['bandit', 1]],
    [['wolf', 1]],
  ];
  for (let i = 0; i < 9; i += 1) {
    for (const [type, count] of foePlan[i]) {
      for (let n = 0; n < count; n += 1) {
        const at = type === 'bandit'
          ? (placeBandit(regions[i], rng, avoid, reachByRegion[i]) ?? place(regions[i], avoid))
          : place(regions[i], avoid);
        if (!at) continue;
        regions[i].foes.push({ x: at.x, y: at.y, type, hp: FOES[type].hp });
        avoid.push(at);
      }
    }
  }
  // The beast, when the seed says so, waits in the target region.
  if (quest === 'beast' && regions[targetRegion].target) {
    const at = place(regions[targetRegion], avoid);
    if (at) regions[targetRegion].foes.push({ x: at.x, y: at.y, type: 'beast', hp: FOES.beast.hp });
  }

  for (const r of regions) planReturnChange(r, rng);

  return { seed, quest, questDef, targetRegion, clueRegion, regions };
}
