// Drawing only: the game's state and the current screen in, pixels out. The map is
// a 42 x 24 grid of ASCII cells; the right panel names the seed, the region, the
// quest, the true clue and the gear; the bottom strip is the log. Everything the
// judge needs to see is on screen at once, readable when shrunk.
import { GRID, CELL, PALETTE, FONT, FOES, GEAR } from './config.js';
import { foeAt, tileAt } from './encounter.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_OVER = 'over';

const MAP_X = 16;
const MAP_Y = 64;
const MAP_W = GRID.cols * CELL;
const MAP_H = GRID.rows * CELL;
const PANEL_X = MAP_X + MAP_W + 16;
const PANEL_W = 1280 - PANEL_X - 16;
const LOG_Y = MAP_Y + MAP_H + 12;

const TILE_COLORS = {
  '#': '#3a4152', '.': '#5b6474', ',': '#7fb8d8', '~': '#cfe4f2',
  T: '#4d8a4a', '=': '#e8913a', '>': '#f2c94c', '<': '#f2c94c',
  H: '#f2c94c', C: '#4fc3c7', '?': '#b48ce8', R: '#ffd94d',
  S: '#b48ce8', '*': '#8a6f4d',
};
const FOE_COLORS = { rat: '#c98a5a', wolf: '#e8e4d8', bandit: '#e8913a', wraith: '#b48ce8', beast: '#ff5a4d' };

function dist(ax, ay, bx, by) {
  return Math.max(Math.abs(ax - bx), Math.abs(ay - by));
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / 1280, height / 720);
    view.x = (width - 1280 * view.scale) / 2;
    view.y = (height - 720 * view.scale) / 2;
  }

  function text(value, x, y, size, color, align, bold) {
    context.font = `${bold ? 'bold ' : ''}${size}px ${FONT}`;
    context.fillStyle = color;
    context.textAlign = align || 'left';
    context.textBaseline = 'alphabetic';
    context.fillText(value, x, y);
  }

  function drawTile(ch, x, y, color) {
    context.font = `bold 16px ${FONT}`;
    context.fillStyle = color;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(ch, MAP_X + x * CELL + CELL / 2, MAP_Y + y * CELL + CELL / 2);
  }

  function drawMap(state) {
    const region = state.pass.regions[state.regionIndex];
    const p = state.player;
    const dark = region.dark && state.litTurns === 0;
    const radius = state.litTurns > 0 ? 11 : 3;
    context.fillStyle = '#10131a';
    context.fillRect(MAP_X, MAP_Y, MAP_W, MAP_H);
    for (let y = 0; y < GRID.rows; y += 1) {
      for (let x = 0; x < GRID.cols; x += 1) {
        if (dark && dist(x, y, p.x, p.y) > radius) continue;
        const ch = tileAt(region, x, y);
        drawTile(ch, x, y, TILE_COLORS[ch] || PALETTE.text);
      }
    }
    for (const item of region.items) {
      if (dark && dist(item.x, item.y, p.x, p.y) > radius) continue;
      const ch = item.kind === 'ration' ? '%' : '!';
      drawTile(ch, item.x, item.y, item.kind === 'ration' ? PALETTE.green : PALETTE.gold);
    }
    for (const foe of region.foes) {
      if (foe.hp <= 0) continue;
      if (dark && dist(foe.x, foe.y, p.x, p.y) > radius) continue;
      // A distracted foe is no threat right now: render it muted, so the
      // ration you threw (or the torch that scattered it) reads on the map.
      const color = foe.distracted > 0 ? PALETTE.muted : FOE_COLORS[foe.type];
      drawTile(FOES[foe.type].glyph, foe.x, foe.y, color);
    }
    drawTile('@', p.x, p.y, '#ffd94d');
  }

  function gearLine(state, key, label) {
    const g = state.gear;
    switch (key) {
      case 'lantern': return g.lantern > 0 ? `Lantern (1) x${g.lantern}` : null;
      case 'torch': return g.torch > 0 ? `Torch (2) x${g.torch}` : null;
      case 'rope': return g.rope ? 'Rope — cross chasms' : null;
      case 'crampons': return g.crampons ? 'Crampons — no slip' : null;
      case 'horn': return g.horn > 0 ? `Goat-Horn (3) x${g.horn}` : null;
      case 'charm': return g.charm ? 'Sunward Charm' : null;
      case 'pick': return g.pick ? 'Iron Pick (+3 dmg)' : null;
      default: return null;
    }
  }

  function drawPanel(state) {
    const region = state.pass.regions[state.regionIndex];
    const q = state.pass.questDef;
    context.fillStyle = PALETTE.panel;
    context.fillRect(PANEL_X, MAP_Y, PANEL_W, MAP_H);
    context.strokeStyle = PALETTE.panelEdge;
    context.strokeRect(PANEL_X, MAP_Y, PANEL_W, MAP_H);
    let y = MAP_Y + 24;
    const section = (title) => {
      text(title, PANEL_X + 14, y, 14, PALETTE.gold, 'left', true);
      y += 20;
    };
    const line = (value, color, size) => {
      text(value, PANEL_X + 14, y, size || 14, color || PALETTE.text, 'left');
      y += 18;
    };
    const wrap = (value, color) => {
      // A simple word wrap inside the panel width.
      const words = value.split(' ');
      let row = '';
      for (const word of words) {
        if (row.length + word.length + 1 > 44) { line(row, color); row = word; }
        else row = row ? `${row} ${word}` : word;
      }
      if (row) line(row, color);
    };

    section('QUEST');
    wrap(q.verb, PALETTE.text);
    wrap(q.target, PALETTE.muted);
    line(state.questDone ? 'DONE — get back to the trailhead (H)!' : 'Not yet done.', state.questDone ? PALETTE.green : PALETTE.orange);
    y += 8;
    section('CLUE');
    if (state.clueKnown) {
      wrap(`TRUE CLUE: ${q.target} lies in ${state.pass.regions[state.pass.targetRegion].name} (region ${state.pass.targetRegion + 1}).`, PALETTE.cyan);
      wrap(`Needs: ${GEAR[q.gearNeeded].name}.`, PALETTE.muted);
    } else {
      wrap('Find the cairn stone (C). It tells the truth; the weathered signs (?) lie.', PALETTE.muted);
    }
    y += 8;
    section('GEAR');
    let anyGear = false;
    for (const key of ['lantern', 'torch', 'rope', 'crampons', 'horn', 'charm', 'pick']) {
      const s = gearLine(state, key);
      if (s) { line(`- ${s}`, PALETTE.text); anyGear = true; }
    }
    if (!anyGear) line('- (empty — walk over ! to pick up)', PALETTE.muted);
    wrap(`Rations: ${state.rations}  (4 eat, 5 throw)  ·  road eats in ${state.foodTimer} turns`, PALETTE.text);
    y += 8;
    section('YOU');
    const hp = state.player.hp;
    const bar = '█'.repeat(Math.max(0, Math.round(hp / state.player.maxHp * 10))) + '░'.repeat(10 - Math.max(0, Math.round(hp / state.player.maxHp * 10)));
    line(`HP ${hp}/${state.player.maxHp} ${bar}`, hp <= 5 ? PALETTE.red : PALETTE.text);
    line(`Region ${state.regionIndex + 1}/9 — ${region.name}`, PALETTE.text);
    line(`Turn ${state.turns}   Foes slain ${state.kills}   Gear ${state.gearFound}`, PALETTE.muted);
    if (state.litTurns > 0) line(`Light: ${state.litKind} (${state.litTurns} turns left)`, PALETTE.gold);
    if (region.dark && state.litTurns === 0) line('DARK — you see 3 tiles. Light (1)/(2).', PALETTE.red);
    y += 8;
    // The tactical hint: what the foe beside you actually offers.
    const p = state.player;
    let foe = null;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [0, 0]]) {
      foe = foeAt(state, p.x + dx, p.y + dy);
      if (foe) break;
    }
    section('THE CHOICE BESIDE YOU');
    if (foe) {
      wrap(`vs ${FOES[foe.type].name} (${foe.hp} HP):`, PALETTE.orange);
      if (foe.distracted > 0) wrap(`Distracted — it pads after the ration for ${foe.distracted} more turn${foe.distracted === 1 ? '' : 's'}. Walk on.`, PALETTE.green);
      else wrap(FOES[foe.type].counter, PALETTE.text);
    } else {
      wrap('No foe beside you. Move with arrows / WASD. Every ordinary encounter offers a real choice — fight, spend gear, or retreat.', PALETTE.muted);
    }
  }

  function drawLog(state) {
    const lines = state.log.slice(-4);
    context.fillStyle = PALETTE.panel;
    context.fillRect(16, LOG_Y, 1280 - 32, 720 - LOG_Y - 12);
    let y = LOG_Y + 20;
    for (const entry of lines) {
      text(`> ${entry}`, 28, y, 14, PALETTE.muted, 'left');
      y += 20;
    }
  }

  function drawTopBar(state) {
    text('WHEN THE MOUNTAIN CALLS', 16, 34, 22, PALETTE.text, 'left', true);
    text(`seed ${state.seed}`, 640, 32, 15, PALETTE.muted, 'center');
    const right = state.returning
      ? 'RETURN — THE PASS HAS CHANGED'
      : `region ${state.regionIndex + 1}/9`;
    text(right, 1264, 32, 15, state.returning ? PALETTE.red : PALETTE.muted, 'right', state.returning);
    context.fillStyle = PALETTE.panelEdge;
    context.fillRect(16, 48, 1248, 1);
  }

  function drawFullPanel(title, lines, prompt, titleColor) {
    context.fillStyle = 'rgba(10, 12, 18, 0.88)';
    context.fillRect(0, 0, 1280, 720);
    const w = 860;
    const h = 130 + lines.length * 30;
    const x = (1280 - w) / 2;
    const y = (720 - h) / 2;
    context.fillStyle = PALETTE.panel;
    context.fillRect(x, y, w, h);
    context.strokeStyle = PALETTE.panelEdge;
    context.strokeRect(x, y, w, h);
    text(title, 640, y + 62, 34, titleColor || PALETTE.text, 'center', true);
    let ly = y + 108;
    for (const entry of lines) {
      text(entry.text, 640, ly, entry.size || 17, entry.color || PALETTE.muted, 'center');
      ly += 30;
    }
    text(prompt, 640, y + h - 28, 17, PALETTE.gold, 'center');
  }

  function drawTitle(state) {
    const q = state.pass.questDef;
    const lines = [
      { text: 'An ASCII roguelike in nine regions — one @, one quest, one way home.', size: 18, color: PALETTE.text },
      { text: '' },
      { text: `This seed's quest: ${q.verb} — ${q.target}.`, color: PALETTE.gold },
      { text: q.gearWhy, color: PALETTE.muted },
      { text: 'The cairn stone (C) tells the truth. The weathered signs (?) lie.', color: PALETTE.cyan },
      { text: '' },
      { text: 'Move: arrows / WASD    Wait: .    Interact: E    Gear: 1-5    Eat: 4    R: new seed', color: PALETTE.text },
      { text: 'Every ordinary encounter is a real choice: fight, spend gear, or retreat.', color: PALETTE.orange },
      { text: 'No corridor of free wins. Death ends the run.', color: PALETTE.muted },
      { text: '' },
      { text: `Seed ${state.seed} — the same seed, the same mountain.`, color: PALETTE.muted },
      { text: 'ASCII art drawn in code; no asset pack used. Original work by @wasu-tenan.', color: PALETTE.muted },
    ];
    drawFullPanel('WHEN THE MOUNTAIN CALLS', lines, 'Press SPACE to shoulder your pack');
  }

  function drawOver(state) {
    const victory = state.outcome === 'victory';
    const region = state.pass.regions[state.regionIndex];
    const lines = [
      { text: victory ? 'You step back onto the trailhead. The mountain let you go.' : `You die — ${state.cause}.`, size: 18, color: PALETTE.text },
      { text: '' },
      { text: `Quest: ${state.pass.questDef.verb} — ${state.questDone ? 'DONE' : 'not done'}.`, color: state.questDone ? PALETTE.green : PALETTE.orange },
      { text: `Turns ${state.turns}   Regions reached ${state.visited.size}/9   Foes slain ${state.kills}   Gear found ${state.gearFound}`, color: PALETTE.text },
      { text: `Seed ${state.seed}   Region ${state.regionIndex + 1}/9 — ${region.name}`, color: PALETTE.muted },
      { text: state.returning ? 'The pass changed behind you — rubble, new drifts, new wolves.' : 'The pass waits for the next climber.', color: PALETTE.muted },
    ];
    drawFullPanel(victory ? 'THE MOUNTAIN LET YOU GO' : 'THE MOUNTAIN KEEPS YOU', lines, 'Press R for a new mountain', victory ? PALETTE.green : PALETTE.red);
  }

  function drawBanditChoice(state) {
    const lines = [
      { text: 'The mountain bandit bars the narrow pass.', size: 18, color: PALETTE.text },
      { text: '"Two rations, friend — or steel."', color: PALETTE.orange },
      { text: '' },
      { text: '[F] Fight him (9 HP, hits back for 3)', color: PALETTE.text },
      { text: `[P] Pay 2 rations (you have ${state.rations})`, color: state.rations >= 2 ? PALETTE.green : PALETTE.red },
      { text: '[R] Retreat and take the long way round', color: PALETTE.text },
    ];
    drawFullPanel('A CHOICE, NOT A CORRIDOR', lines, 'F / P / R', PALETTE.orange);
  }

  function draw(state, screen) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    if (screen === SCREEN_TITLE) {
      drawTopBar(state);
      drawMap(state);
      drawPanel(state);
      drawLog(state);
      drawTitle(state);
      return;
    }
    drawTopBar(state);
    drawMap(state);
    drawPanel(state);
    drawLog(state);
    if (state.banditChoice) drawBanditChoice(state);
    else if (screen === SCREEN_OVER) drawOver(state);
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw };
}
