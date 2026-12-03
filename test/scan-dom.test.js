import test from 'node:test';
import assert from 'node:assert/strict';
import { mountScanPage } from '../src/ui/scan-page.js';

class ScanElement extends EventTarget {
  children = [];
  attributes = new Map();
  classList = new Set();
  textContent = '';

  constructor() {
    super();
    this.classList.remove = name => this.classList.delete(name);
  }

  append(child) { this.children.push(child); }
  focus() { this.focused = true; }
  setAttribute(name, value) { this.attributes.set(name, value); }

  fire(type, properties = {}) {
    const event = Object.assign(new Event(type, { cancelable: true }), properties);
    this.dispatchEvent(event);
    return event;
  }
}

test('scan surface routes Space, Enter and clicks independently of pointer position', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const elements = new Map();
  const get = id => {
    if (!elements.has(id)) elements.set(id, new ScanElement());
    return elements.get(id);
  };
  const view = new EventTarget();
  t.after(() => view.dispatchEvent(new Event('pagehide')));
  for (const [name, value] of Object.entries({
    window: view,
    document: { getElementById: get, createElement: () => new ScanElement() },
  })) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, value });
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, name, previous);
      else delete globalThis[name];
    });
  }
  const playBlip = t.mock.fn();
  const playText = t.mock.fn();
  mountScanPage({ player: { playBlip }, playText, getKeyerSettings: () => ({ toneHz: 600 }) });

  const surface = get('scan-surface');
  const toggle = get('scan-toggle');
  const status = get('scan-status');
  const grid = get('scan-grid');
  const composition = get('scan-text');

  assert.equal(get('scan-interval').fire('keydown', { key: 'Enter' }).defaultPrevented, false);
  assert.equal(surface.fire('keydown', { key: ' ', code: 'Space' }).defaultPrevented, true);
  assert.equal(status.textContent, 'SCANNING ROWS');
  assert.ok(grid.children[0].classList.has('scan-highlight'));
  surface.fire('keydown', { key: ' ', code: 'Space', repeat: true });
  assert.equal(status.textContent, 'SCANNING ROWS');
  surface.fire('click', { clientX: 300, clientY: 500 });
  assert.equal(status.textContent, 'SCANNING SELECTED ROW');
  assert.ok(grid.children[0].children[0].classList.has('scan-highlight'));
  playBlip.mock.resetCalls();
  surface.fire('keydown', { key: 'Enter' });
  assert.equal(composition.textContent, 'E');
  assert.deepEqual(playBlip.mock.calls.map(call => call.arguments), [[900, 75]]);
  assert.ok(grid.children[0].classList.has('scan-highlight'));
  assert.equal(get('scan-announcements').children.at(-1).textContent, 'Row 1');
  surface.fire('click', { clientX: 5, clientY: 5 });
  assert.equal(status.textContent, 'SCANNING SELECTED ROW');
  surface.fire('click', { clientX: 800, clientY: 600 });
  assert.equal(composition.textContent, 'EE');
  assert.ok(playBlip.mock.calls.some(({ arguments: args }) => args[1] === 75));

  assert.equal(surface.fire('keydown', { key: 'Tab' }).defaultPrevented, false);
  toggle.fire('click');
  assert.equal(toggle.attributes.get('aria-pressed'), 'false');
  assert.ok(!grid.children[0].classList.has('scan-highlight'));
  assert.equal(status.textContent, 'READY');
  toggle.fire('click');
  assert.equal(toggle.attributes.get('aria-pressed'), 'true');
  assert.equal(surface.focused, true);

  const tick = get('scan-tick');
  const select = get('scan-select');
  tick.checked = false;
  tick.fire('change');
  playBlip.mock.resetCalls();
  surface.fire('click'); // Enter the first row with ticks muted.
  surface.fire('click'); // Select E with confirmation still audible.
  assert.deepEqual(playBlip.mock.calls.map(call => call.arguments), [[900, 75]]);

  tick.checked = true;
  tick.fire('change');
  select.checked = false;
  select.fire('change');
  playBlip.mock.resetCalls();
  surface.fire('click');
  surface.fire('click');
  assert.deepEqual(playBlip.mock.calls.map(call => call.arguments), [[600, 35]]);

  select.checked = true;
  select.fire('change');
  for (let row = 0; row < 8; row++) t.mock.timers.tick(1200); // Advance to the PLAY row.
  surface.fire('click'); // Enter the PLAY row.
  playBlip.mock.resetCalls();
  surface.fire('click');
  assert.deepEqual(playText.mock.calls.map(call => call.arguments), [['EEEE']]);
  assert.equal(playBlip.mock.callCount(), 0);
});
