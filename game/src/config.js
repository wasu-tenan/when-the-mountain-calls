// Every tuning number, name and colour in one place. The pass is nine regions, each a
// 42 x 24 grid of ASCII cells; the renderer draws it on a 1280 x 720 canvas. No rule
// below depends on the screen size, and nothing here touches the browser.

export const GRID = { cols: 42, rows: 24 };
export const CELL = 20;

// The nine regions of the pass, west to east. The quest target always lies in one of
// the last three; the clue cairn always lies in region 2 or 3.
export const REGIONS = [
  'Trailhead of the Low Pines',
  'The Goat Track',
  'Cairnfield of the Old Kings',
  'The Howling Gap',
  'The Frozen Tarn',
  'The Hollow Dark',
  'The White Stair',
  'The Storm Shelf',
  'The Summit Shrine',
];

// One quest per seed: recover a relic, break a curse, or drive out a beast.
export const QUESTS = {
  relic: {
    key: 'relic',
    verb: 'RECOVER THE RELIC',
    target: 'the Ember of the First Fire',
    targetGlyph: 'R',
    gearNeeded: 'lantern',
    gearWhy: 'The relic sleeps in a dark cavern. No light, no way in.',
    doneText: 'You lift the Ember of the First Fire. The mountain goes quiet.',
  },
  curse: {
    key: 'curse',
    verb: 'BREAK THE CURSE',
    target: 'the Shrine of the Hollow King',
    targetGlyph: 'S',
    gearNeeded: 'charm',
    gearWhy: 'The shrine burns cold without the Sunward Charm. Touch it bare and it bites.',
    doneText: 'The Sunward Charm flares. The Hollow King\'s curse breaks like ice.',
  },
  beast: {
    key: 'beast',
    verb: 'DRIVE OUT THE BEAST',
    target: 'the White Maw',
    targetGlyph: 'B',
    gearNeeded: 'horn',
    gearWhy: 'The White Maw fears the Goat-Horn — or an Iron Pick swung by someone brave.',
    doneText: 'The White Maw flees down the pass, howling. The summit is yours.',
  },
};

// Gear: every piece has a named, exact effect. Gear gates danger; nothing is flavour.
export const GEAR = {
  lantern: { key: '1', name: 'Cairn Lantern', charges: 3, glyph: '!', desc: 'Use (1): light 20 turns. Reveals the clue region, hurts wraiths, lights the dark.' },
  torch: { key: '2', name: 'Pine Torch', charges: 3, glyph: '!', desc: 'Use (2): melt a drift, scatter rats, light 10 turns.' },
  rope: { key: null, name: 'Climbing Rope', charges: null, glyph: '!', desc: 'Passive: cross chasm tiles. The short cut over the Tarn is yours.' },
  crampons: { key: null, name: 'Iron Crampons', charges: null, glyph: '!', desc: 'Passive: no slipping on ice.' },
  horn: { key: '3', name: 'Goat-Horn', charges: 1, glyph: '!', desc: 'Use (3): scare every wolf on this region away. Drives out the White Maw.' },
  charm: { key: null, name: 'Sunward Charm', charges: null, glyph: '!', desc: 'Passive: wraiths hurt half as much. Lets you break the curse at the shrine.' },
  pick: { key: null, name: 'Iron Pick', charges: null, glyph: '!', desc: 'Passive weapon: your attacks deal 5 damage instead of 3.' },
  ration: { key: '4', name: 'Ration', charges: null, glyph: '%', desc: 'Eat (4): heal 8 HP. Throw (5): distract a wolf. Pay (P): a bandit\'s toll is 2.' },
};

// Foes: each one has a counter-play. No ordinary encounter is a free win.
export const FOES = {
  rat: { glyph: 'r', name: 'rock-rat', hp: 3, dmg: 1, chase: 3, speed: 1, counter: 'Flee to a doorway and fight them one by one — or scatter them with a torch (2).' },
  wolf: { glyph: 'w', name: 'snow-wolf', hp: 6, dmg: 2, chase: 6, speed: 2, counter: 'It runs twice as fast as you in the open. Throw a ration (5), sound the horn (3), or lure it onto ice where it slips.' },
  bandit: { glyph: 'b', name: 'mountain bandit', hp: 9, dmg: 3, chase: 0, speed: 1, counter: 'He blocks the narrow pass and never leaves his post. Pay his toll (2 rations), fight him, or take the long way round.' },
  wraith: { glyph: 's', name: 'storm-wraith', hp: 5, dmg: 2, chase: 6, speed: 1, counter: 'Your fists pass through it. Light the Cairn Lantern (1) and it can be hurt.' },
  beast: { glyph: 'B', name: 'the White Maw', hp: 18, dmg: 4, chase: 9, speed: 1, counter: 'Quest beast. The Goat-Horn (3) drives it out. The Iron Pick makes the fight winnable.' },
};

export const PLAYER = { hp: 24, rations: 10, fistDmg: 3, pickDmg: 5 };
export const FOOD_EVERY_TURNS = 120; // one ration eaten by the road every 120 turns
export const HUNGER_EVERY_TURNS = 10; // with no rations, 1 HP lost every 10 turns
export const LANTERN_TURNS = 20;
export const TORCH_TURNS = 10;
export const WOLF_DISTRACT_TURNS = 6;
export const DARK_RADIUS = 3; // how far you see in a dark region with no light
export const LIT_RADIUS = 11;

export const PALETTE = {
  backdrop: '#0d0f14',
  panel: '#171b24',
  panelEdge: '#2e3547',
  text: '#e8e4d8',
  muted: '#9aa0ae',
  gold: '#f2c94c',
  green: '#7ec97a',
  red: '#e5534b',
  blue: '#6fb3e8',
  cyan: '#4fc3c7',
  purple: '#b48ce8',
  orange: '#e8913a',
  white: '#ffffff',
};

export const FONT = '"Courier New", ui-monospace, monospace';
