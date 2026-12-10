// Keyboard input: one keypress is one turn. Held keys do not repeat a turn:
// each keydown that is not a repeat queues exactly one action, taken once.
const CONFIRM = new Set(['Space', 'Enter']);
const RESTART = new Set(['KeyR']);
const MOVE = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyA', 'KeyS', 'KeyD']);
const ACT = new Set(['Period', 'Numpad5', 'KeyE', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'KeyF', 'KeyP']);

export function createInput() {
  const queue = [];
  window.addEventListener('keydown', (event) => {
    if (event.repeat) return;
    if (CONFIRM.has(event.code) || RESTART.has(event.code) || MOVE.has(event.code) || ACT.has(event.code)) {
      queue.push(event.code);
      event.preventDefault();
    }
  });
  return {
    /** The queued key codes since the last call, in order. */
    takeKeys() {
      return queue.splice(0, queue.length);
    },
  };
}
