import test from 'node:test';
import assert from 'node:assert/strict';
import { bindKeyer, PressInput } from '../src/lib/morse/keyer.js';

class FakeEventTarget {
  listeners = new Map();

  addEventListener(type, handler, { signal }) {
    if (signal.aborted) return;
    const handlers = this.listeners.get(type) ?? new Set();
    handlers.add(handler);
    this.listeners.set(type, handlers);
    signal.addEventListener('abort', () => handlers.delete(handler), { once: true });
  }

  dispatch(type, properties = {}) {
    const event = {
      target: this,
      defaultPrevented: false,
      preventDefault() { this.defaultPrevented = true; },
      ...properties,
    };
    for (const handler of this.listeners.get(type) ?? []) handler(event);
    return event;
  }

  closest() { return null; }
}

function setup(t) {
  const window = new FakeEventTarget();
  const document = Object.assign(new FakeEventTarget(), { hidden: false });
  const key = Object.assign(new FakeEventTarget(), {
    focus: t.mock.fn(),
    getBoundingClientRect: () => ({ left: 0, top: 0, right: 100, bottom: 100 }),
  });
  for (const [name, value] of Object.entries({ window, document })) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, value });
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, name, previous);
      else delete globalThis[name];
    });
  }

  let time = 0;
  const edges = [];
  const input = new PressInput({
    now: () => time,
    classifier: {
      pressStart: at => edges.push(['start', at]),
      pressEnd: (at, accepted) => edges.push(['end', at, accepted]),
    },
  });
  const unbind = bindKeyer(key, input);
  t.after(unbind);
  const space = (type, properties) => window.dispatch(type, { code: 'Space', ...properties });
  return { window, document, key, edges, unbind, space, advance: duration => { time += duration; } };
}

test('bindKeyer routes space presses, ignores repeats, and leaves buttons alone', t => {
  const { space, edges, advance } = setup(t);
  const button = { closest: selector => selector.includes('button') ? button : null };
  assert.equal(space('keydown', { target: button }).defaultPrevented, false);
  space('keyup');
  space('keydown', { repeat: true });
  space('keyup');
  assert.deepEqual(edges, []);

  assert.equal(space('keydown').defaultPrevented, true);
  advance(35);
  space('keydown', { repeat: true });
  advance(45);
  space('keyup');
  assert.deepEqual(edges, [['start', 0], ['end', 80, true]]);
});

test('bindKeyer routes pointer down and release and focuses the key', t => {
  const { window, key, edges, advance } = setup(t);
  key.dispatch('pointerdown', { pointerId: 2, button: 0 });
  advance(80);
  window.dispatch('pointerup', { pointerId: 2, target: key });
  assert.deepEqual(edges, [['start', 0], ['end', 80, true]]);
  assert.deepEqual(key.focus.mock.calls[0].arguments, [{ preventScroll: true }]);
});

test('bindKeyer force-ends on window blur and when the document becomes hidden', t => {
  const { window, document, space, edges, advance } = setup(t);
  space('keydown');
  advance(80);
  window.dispatch('blur');
  space('keyup');
  space('keydown');
  advance(40);
  document.dispatch('visibilitychange');
  assert.deepEqual(edges, [['start', 0], ['end', 80, true], ['start', 80]]);
  advance(40);
  document.hidden = true;
  document.dispatch('visibilitychange');
  space('keyup');
  assert.deepEqual(edges, [['start', 0], ['end', 80, true], ['start', 80], ['end', 160, true]]);
});

test('bindKeyer unbind force-ends the press and removes every listener', t => {
  const { window, document, key, edges, unbind, space, advance } = setup(t);
  space('keydown');
  advance(80);
  unbind();
  for (const target of [window, document, key]) {
    for (const handlers of target.listeners.values()) assert.equal(handlers.size, 0);
  }
  space('keyup');
  space('keydown');
  key.dispatch('pointerdown', { pointerId: 2, button: 0 });
  assert.deepEqual(edges, [['start', 0], ['end', 80, true]]);
  assert.equal(key.focus.mock.callCount(), 0);
});

for (const [type, onKey, properties] of [
  ['pointerleave', true, {}],
  ['pointermove', false, { clientX: 100, clientY: 50 }],
  ['pointercancel', false, {}],
]) {
  test(`bindKeyer ends a pointer press on ${type}`, t => {
    const { window, key, edges, advance } = setup(t);
    const touch = { pointerId: 2, pointerType: 'touch' };
    key.dispatch('pointerdown', { ...touch, button: 0 });
    advance(40);
    window.dispatch('pointermove', { ...touch, clientX: 50, clientY: 50 });
    assert.deepEqual(edges, [['start', 0]]);
    const target = onKey ? key : window;
    target.dispatch(type, { ...touch, ...properties });
    advance(40);
    window.dispatch('pointerup', touch);
    assert.deepEqual(edges, [['start', 0], ['end', 40, true]]);
  });
}

test('bindKeyer ignores a non-left pointer button', t => {
  const { window, key, edges, advance } = setup(t);
  key.dispatch('pointerdown', { pointerId: 2, button: 2 });
  advance(80);
  window.dispatch('pointerup', { pointerId: 2 });
  assert.deepEqual(edges, []);
  assert.equal(key.focus.mock.callCount(), 0);
});
