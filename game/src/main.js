// Boot and the one loop: keys are read every frame and handed to the game as
// turns; the renderer paints what is there. Three screens: title, play, over.
//
// ?seed=N fixes the mountain. ?shot=start|encounter|gear|end (with &seed=N) stages
// that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
import { createGame, handleKey } from './game.js';
import { createInput } from './input.js';
import { createRenderer, SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
let game = createGame(seed);
const renderer = createRenderer(canvas);

function announce(message) {
  status.textContent = message;
}

function runShot(name) {
  const scene = stageShot(name, game);
  let painted = 0;
  function paint() {
    renderer.draw(game, scene.screen, scene.best);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput();
  let screen = SCREEN_TITLE;

  function frame() {
    requestAnimationFrame(frame);
    for (const code of input.takeKeys()) {
      if (screen === SCREEN_TITLE && (code === 'Space' || code === 'Enter')) {
        handleKey(game, code);
        screen = SCREEN_PLAY;
        announce('Playing. The mountain waits.');
      } else if (screen === SCREEN_OVER && code === 'KeyR') {
        game = createGame(Math.floor(Math.random() * 4294967296));
        screen = SCREEN_TITLE;
        announce('A new mountain. Press Space to start.');
      } else if (screen === SCREEN_PLAY) {
        handleKey(game, code);
        if (game.outcome) {
          screen = SCREEN_OVER;
          announce(game.outcome === 'victory' ? 'Victory. The mountain let you go.' : `You died — ${game.cause}.`);
        }
      }
    }
    renderer.draw(game, screen);
  }

  announce('When the Mountain Calls. Press Space to start.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
