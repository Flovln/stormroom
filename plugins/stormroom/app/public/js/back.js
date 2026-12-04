import { $, showView, state } from './core.js';
import { closePop } from './comments.js';

// Jumps (outline, changes, comments) remember where you were; Back or ⌫ returns there.
export const backStack = [];
let lastJump = '';
export function pushBack(kind) {
  if (kind === lastJump && backStack.length) return;
  lastJump = kind;
  backStack.push({ view: state.view, y: scrollY });
  if (backStack.length > 20) backStack.shift();
  $('#backPill').hidden = false;
}
export function goBack() {
  const b = backStack.pop();
  lastJump = '';
  $('#backPill').hidden = !backStack.length;
  if (!b) return;
  closePop();
  if (b.view !== state.view) showView(b.view);
  scrollTo({ top: b.y, behavior: 'smooth' });
}

// Listeners and timers, started by main.js once every module is loaded.
export function init() {
  $('#backPill').addEventListener('click', goBack);
}
