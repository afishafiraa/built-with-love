import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatParentNames } from '../src/lib/parent-names.ts';
import { bindSheetSwipeDismiss } from '../src/lib/sheet-swipe.ts';

test('English parent greetings keep names, punctuation and religious titles intact', () => {
  const parents = 'Bapak H. Ahmad Wijaya dan Ibu Hj. Siti Aminah';
  assert.equal(formatParentNames(parents, 'en'), 'Mr. H. Ahmad Wijaya and Mrs. Hj. Siti Aminah');
  assert.equal(formatParentNames(parents, 'id'), parents);
  assert.equal(formatParentNames('Bapak Joko & Ibu Dewi', 'en'), 'Mr. Joko & Mrs. Dewi');
  assert.equal(formatParentNames('Mr. Joko & Mrs. Dewi', 'en'), 'Mr. Joko & Mrs. Dewi');
});

function scenario(t, run, reducedMotion = false) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const previousElement = globalThis.Element;
  const previousWindow = globalThis.window;
  class Element {
    constructor(interactive = false) { this.interactive = interactive; }
    closest() { return this.interactive ? this : null; }
  }
  globalThis.Element = Element;
  globalThis.window = { matchMedia: () => ({ matches: reducedMotion }) };
  const listeners = new Map();
  const properties = new Map();
  const classes = new Set();
  const sheet = new Element();
  sheet.scrollTop = 0;
  sheet.style = { setProperty: (name, value) => properties.set(name, value), removeProperty: name => properties.delete(name) };
  sheet.classList = { add: name => classes.add(name), remove: name => classes.delete(name) };
  sheet.addEventListener = (name, handler) => listeners.set(name, handler);
  sheet.removeEventListener = name => listeners.delete(name);
  let dismissed = 0;
  const cleanup = bindSheetSwipeDismiss(sheet, () => dismissed++);
  const fire = (type, x = 0, y = 0, options = {}) => {
    const event = {
      target: options.interactive ? new Element(true) : sheet,
      touches: type === 'touchend' ? [] : [{ clientX: x, clientY: y }],
      cancelable: true, defaultPrevented: false,
      preventDefault() { this.defaultPrevented = true; },
      ...options
    };
    listeners.get(type)?.(event);
    return event;
  };
  try {
    run({ fire, sheet, properties, classes, cleanup, listeners, dismissed: () => dismissed, tick: ms => t.mock.timers.tick(ms) });
  } finally {
    cleanup();
    if (previousElement === undefined) delete globalThis.Element; else globalThis.Element = previousElement;
    if (previousWindow === undefined) delete globalThis.window; else globalThis.window = previousWindow;
  }
}

test('a downward swipe dismisses after its exit transition', t => scenario(t, s => {
  s.fire('touchstart', 10, 40);
  const move = s.fire('touchmove', 12, 170);
  assert.equal(move.defaultPrevented, true);
  assert.equal(s.classes.has('is-dragging'), true);
  s.fire('touchend');
  assert.equal(s.properties.get('--sheet-drag-y'), '100%');
  assert.equal(s.dismissed(), 0);
  s.tick(220);
  assert.equal(s.dismissed(), 1);
}));

test('a small pull or reversed swipe returns the sheet without closing', t => scenario(t, s => {
  for (const reverse of [false, true]) {
    s.fire('touchstart');
    s.fire('touchmove', 0, reverse ? 140 : 40);
    if (reverse) s.fire('touchmove', 0, 5);
    s.fire('touchend');
    assert.equal(s.properties.has('--sheet-drag-y'), false);
    assert.equal(s.classes.has('is-dragging'), false);
  }
  s.tick(1000);
  assert.equal(s.dismissed(), 0);
}));

test('horizontal and upward scroll gestures never dismiss', t => scenario(t, s => {
  for (const [x, y] of [[150, 10], [0, -130]]) {
    s.fire('touchstart');
    assert.equal(s.fire('touchmove', x, y).defaultPrevented, false);
    s.fire('touchmove', 0, 160);
    s.fire('touchend');
  }
  s.tick(1000);
  assert.equal(s.dismissed(), 0);
}));

test('scrolling from inside the sheet and touching controls retain native behavior', t => scenario(t, s => {
  s.sheet.scrollTop = 200;
  s.fire('touchstart');
  s.sheet.scrollTop = 0;
  assert.equal(s.fire('touchmove', 0, 160).defaultPrevented, false);
  s.fire('touchend');
  s.fire('touchstart', 0, 0, { interactive: true });
  assert.equal(s.fire('touchmove', 0, 160).defaultPrevented, false);
  s.fire('touchend');
  s.tick(1000);
  assert.equal(s.dismissed(), 0);
}));

test('cancelled, multi-touch and browser-owned gestures do not close the sheet', t => scenario(t, s => {
  for (const cancel of [
    () => s.fire('touchcancel'),
    () => s.fire('touchmove', 0, 160, { touches: [{ clientX: 0, clientY: 160 }, { clientX: 20, clientY: 160 }] }),
    () => s.fire('touchmove', 0, 160, { cancelable: false })
  ]) {
    s.fire('touchstart');
    s.fire('touchmove', 0, 130);
    cancel();
    s.fire('touchend');
    assert.equal(s.properties.has('--sheet-drag-y'), false);
  }
  s.tick(1000);
  assert.equal(s.dismissed(), 0);
}));

test('unmount removes listeners and cancels a pending dismissal', t => scenario(t, s => {
  s.fire('touchstart');
  s.fire('touchmove', 0, 130);
  s.fire('touchend');
  s.cleanup();
  s.tick(1000);
  assert.equal(s.dismissed(), 0);
  assert.equal(s.listeners.size, 0);
  assert.equal(s.properties.size, 0);
  assert.equal(s.classes.size, 0);
}));

test('reduced motion dismisses without waiting for an exit transition', t => scenario(t, s => {
  s.fire('touchstart');
  s.fire('touchmove', 0, 130);
  s.fire('touchend');
  s.tick(0);
  assert.equal(s.dismissed(), 1);
}, true));
