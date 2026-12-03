import test from 'node:test';
import assert from 'node:assert/strict';
import { CHAR_TO_MORSE } from '../src/lib/morse/codec.js';
import { createOutputBus } from '../src/lib/output/bus.js';
import { Composer, applyScanItem } from '../src/lib/scan/composer.js';
import { CONTROL_ROW, LETTER_ROWS, PLAY_ROW, SCAN_ROWS, flatSequence } from '../src/lib/scan/layout.js';
import { ScanController } from '../src/lib/scan/scanner.js';
import { DEFAULT_SCAN_SETTINGS, loadScanSettings, normalizeScanSettings, saveScanSettings } from '../src/lib/scan/settings.js';

function setup(overrides = {}, onApply) {
  let now = 0;
  let presses = 0;
  const timers = new Map();
  const settings = { ...DEFAULT_SCAN_SETTINGS, ...overrides };
  const clock = {
    now: () => now,
    set(callback, delay) {
      const id = Symbol();
      timers.set(id, { callback, at: now + delay });
      return id;
    },
    clear: id => timers.delete(id),
  };
  function advance(duration) {
    const end = now + duration;
    while (timers.size) {
      assert.equal(timers.size, 1);
      const [id, { callback, at }] = timers.entries().next().value;
      if (at > end) break;
      timers.delete(id);
      now = at;
      callback();
    }
    now = end;
  }
  const applied = [];
  const changes = [];
  const highlights = [];
  const scanner = new ScanController({
    clock,
    getSettings: () => settings,
    onApply(item) {
      applied.push(item);
      onApply?.(item);
    },
    onChange: snapshot => changes.push(snapshot),
    onHighlight: snapshot => highlights.push(snapshot),
  });
  return {
    scanner, settings, advance, applied, changes, highlights, clock,
    press() {
      presses++;
      scanner.switchPress();
    },
    get presses() { return presses; },
  };
}

test('layout preserves the frequency rows and covers every codec character once', () => {
  assert.deepEqual(LETTER_ROWS.slice(0, 6).map(row => row.join('')),
    ['ETAOIN', 'SHRDLU', 'CMWFGY', 'PBVKJX', 'QZ0123', '456789']);
  assert.deepEqual(LETTER_ROWS.flat().sort(), Object.keys(CHAR_TO_MORSE).sort());
  assert.ok(SCAN_ROWS.every(row => row.length > 0));
  assert.deepEqual(CONTROL_ROW, ['SPACE', 'DELETE', 'SEND', 'CLEAR']);
  assert.deepEqual(flatSequence(), SCAN_ROWS.flat());
  assert.equal(flatSequence().filter(item => item === 'PLAY').length, 1);
  assert.equal(flatSequence().at(-1), 'PLAY');
  assert.deepEqual(SCAN_ROWS.at(-1), PLAY_ROW);
  assert.deepEqual(PLAY_ROW, ['PLAY']);
});

test('switch starts a row scan, enters the highlighted row, and selects an item', () => {
  const { scanner, press, advance, applied, changes, highlights } = setup();
  assert.equal(scanner.snapshot.state, 'IDLE');
  press();
  assert.deepEqual(scanner.snapshot, {
    state: 'ROW_SCAN', mode: 'grouped', rowIndex: 0, itemIndex: null,
    highlightedItem: null, cyclesCompleted: 0,
  });
  advance(1200);
  press();
  assert.equal(scanner.snapshot.state, 'ITEM_SCAN');
  assert.equal(scanner.snapshot.itemIndex, 0);
  assert.equal(scanner.snapshot.highlightedItem, 'S');
  advance(1200);
  press();
  assert.deepEqual(applied, ['H']);
  assert.equal(scanner.snapshot.state, 'ROW_SCAN');
  assert.equal(scanner.snapshot.rowIndex, 0);
  assert.deepEqual(changes, highlights);
});

test('item phase times out at the wrap boundary without applying the first item again', () => {
  const { scanner, press, advance, applied } = setup();
  press();
  press();
  advance(5 * 1200);
  assert.equal(scanner.snapshot.highlightedItem, 'N');
  advance(1199);
  assert.equal(scanner.snapshot.state, 'ITEM_SCAN');
  advance(1);
  assert.equal(scanner.snapshot.state, 'ROW_SCAN');
  assert.equal(scanner.snapshot.rowIndex, 0);
  assert.deepEqual(applied, []);
});

test('row phase wraps twice, pauses after the third cycle, and resumes by switch', () => {
  const { scanner, press, advance } = setup();
  press();
  const cycle = SCAN_ROWS.length * 1200;
  for (const completed of [1, 2]) {
    advance(cycle);
    assert.equal(scanner.snapshot.rowIndex, 0);
    assert.equal(scanner.snapshot.cyclesCompleted, completed);
  }
  advance(cycle);
  assert.equal(scanner.snapshot.state, 'PAUSED');
  assert.equal(scanner.snapshot.cyclesCompleted, 3);
  advance(cycle);
  assert.equal(scanner.snapshot.state, 'PAUSED');
  press();
  assert.equal(scanner.snapshot.state, 'ROW_SCAN');
  assert.equal(scanner.snapshot.rowIndex, 0);
  assert.equal(scanner.snapshot.cyclesCompleted, 0);
});

test('row and item selection reset idle cycle counting', () => {
  const { scanner, press, advance } = setup();
  press();
  advance(2 * SCAN_ROWS.length * 1200);
  press();
  assert.equal(scanner.snapshot.cyclesCompleted, 0);
  press();
  advance(SCAN_ROWS.length * 1200);
  assert.equal(scanner.snapshot.cyclesCompleted, 1);
});

test('interval changes affect the next scheduled step without moving the current deadline', () => {
  const { scanner, settings, press, advance } = setup();
  press();
  advance(400);
  settings.intervalMs = 600;
  advance(799);
  assert.equal(scanner.snapshot.rowIndex, 0);
  advance(1);
  assert.equal(scanner.snapshot.rowIndex, 1);
  advance(599);
  assert.equal(scanner.snapshot.rowIndex, 1);
  advance(1);
  assert.equal(scanner.snapshot.rowIndex, 2);
});

test('linear scan wraps past PLAY and selects with one press without a new highlight event', () => {
  const { scanner, press, advance, applied, highlights } = setup({ linear: true });
  press();
  const sequence = flatSequence();
  advance((sequence.length - 1) * 1200);
  assert.equal(scanner.snapshot.highlightedItem, 'PLAY');
  advance(1200);
  assert.equal(scanner.snapshot.highlightedItem, 'E');
  assert.equal(scanner.snapshot.cyclesCompleted, 1);
  const count = highlights.length;
  press();
  assert.deepEqual(applied, ['E']);
  assert.equal(scanner.snapshot.mode, 'linear');
  assert.equal(scanner.snapshot.cyclesCompleted, 0);
  assert.equal(highlights.length, count);
});

test('reset disarms the scan and cancels the pending step', () => {
  const { scanner, press, advance, changes } = setup();
  press();
  scanner.reset();
  const count = changes.length;
  advance(60000);
  assert.equal(scanner.snapshot.state, 'IDLE');
  assert.equal(changes.length, count);
});

test('composer reports only text changes and supports unrestricted length', () => {
  const changes = [];
  const composer = new Composer({ onChange: text => changes.push(text) });
  composer.deleteLast();
  composer.clear();
  composer.append('H');
  composer.appendSpace();
  composer.append('I');
  composer.deleteLast();
  composer.clear();
  assert.equal(composer.text, '');
  assert.deepEqual(changes, ['H', 'H ', 'H I', 'H ', '']);
  const longText = 'A'.repeat(10000);
  composer.append(longText);
  assert.equal(composer.text, longText);
});

test('settings round-trip and recover from missing or malformed storage', t => {
  const values = new Map();
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) },
  });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else delete globalThis.localStorage;
  });
  assert.deepEqual(loadScanSettings(), DEFAULT_SCAN_SETTINGS);
  const custom = { intervalMs: 800, linear: true, tickSound: false, selectSound: false };
  saveScanSettings(custom);
  assert.deepEqual(JSON.parse(values.get('echowire.scan-settings')), custom);
  assert.deepEqual(loadScanSettings(), custom);
  for (const malformed of ['broken JSON', 'null', '{"intervalMs":"600","linear":1,"tickSound":null}']) {
    values.set('echowire.scan-settings', malformed);
    assert.deepEqual(loadScanSettings(), DEFAULT_SCAN_SETTINGS);
  }
});

test('settings snap intervals to 100 ms and clamp the supported range', () => {
  for (const [input, expected] of [[-1, 600], [649, 600], [650, 700], [2999, 3000], [4000, 3000]]) {
    assert.equal(normalizeScanSettings({ intervalMs: input }).intervalMs, expected);
  }
});

test('output bus skips whitespace, preserves payloads and unsubscribes', () => {
  const bus = createOutputBus();
  const received = [];
  const unsubscribe = bus.subscribe(message => received.push(message));
  bus.emit({ text: ' \n ', source: 'scan' });
  bus.emit({ text: ' A ', source: 'keyer' });
  unsubscribe();
  bus.emit({ text: 'B', source: 'scan' });
  assert.deepEqual(received, [{ text: ' A ', source: 'keyer' }]);
});

test('compose, correct, play and send HELLO WORLD from idle using only the switch', () => {
  const bus = createOutputBus();
  const composer = new Composer();
  const received = [];
  const played = [];
  bus.subscribe(message => received.push(message));
  const run = setup({}, item => applyScanItem(item, composer, bus, text => played.push(text)));
  const { scanner, press, advance } = run;

  function select(item) {
    const row = SCAN_ROWS.findIndex(items => items.includes(item));
    while (scanner.snapshot.rowIndex !== row) advance(1200);
    press();
    while (scanner.snapshot.highlightedItem !== item) advance(1200);
    press();
  }

  assert.equal(scanner.snapshot.state, 'IDLE');
  press();
  for (const item of ['H', 'E', 'L', 'L', 'O', 'SPACE', 'X']) select(item);
  assert.equal(composer.text, 'HELLO X');
  for (const item of ['DELETE', 'W', 'O', 'R', 'L', 'D']) select(item);
  assert.equal(composer.text, 'HELLO WORLD');
  select('PLAY');
  assert.deepEqual(played, ['HELLO WORLD']);
  assert.deepEqual(received, []);
  select('SEND');
  assert.deepEqual(received, [{ text: 'HELLO WORLD', source: 'scan' }]);
  assert.equal(composer.text, '');
  assert.equal(run.presses, 31);
  assert.equal(run.clock.now(), 88800);
  select('SEND');
  select('SPACE');
  select('SEND');
  assert.equal(received.length, 1);
});
