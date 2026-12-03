import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { WIRE_MESSAGES_KEY } from '../src/lib/wire/store.js';
import { buildIndexHtml } from '../scripts/embed-keyer.js';

test('index.html embeds the current keyer modules', () => {
  const root = new URL('../', import.meta.url);
  const read = path => readFileSync(new URL(path, root), 'utf8');
  const html = read('index.html');
  assert.equal(html, buildIndexHtml(html, read), 'Embedded keyer is stale. Run npm run build.');
});

test('embedded workbench focuses sections and sends Keyer and Scan output to the Wire draft', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  let focus;
  class Element extends EventTarget {
    children = [];
    dataset = {};
    classList = { add() {}, remove() {} };
    attributes = new Map();
    value = '';
    textContent = '';
    tabIndex = 0;

    get childElementCount() { return this.children.length; }
    get firstElementChild() { return this.children[0]; }
    append(...nodes) { this.children.push(...nodes); }
    prepend(node) { this.children.unshift(node); }
    replaceChildren(...nodes) { this.children = nodes; }
    setAttribute(name, value) { this.attributes.set(name, value); }
    focus() { focus = this; }

    fire(type, properties) {
      const event = Object.assign(new Event(type, { cancelable: true }), properties);
      this.dispatchEvent(event);
      return event;
    }
  }
  const elements = new Map([...html.matchAll(/\sid="([^"]+)"/g)].map(([, id]) => [id, new Element()]));
  const get = id => elements.get(id);
  const links = [...html.matchAll(/<a href="(#[^"]+)"/g)].map(([, hash]) => Object.assign(new Element(), { hash }));
  for (const [id, panel] of elements) {
    if (id.startsWith('wire-panel-')) panel.append(new Element());
  }

  let now = 0;
  let timerId = 0;
  const timers = new Map();
  function advance(ms) {
    const end = now + ms;
    while (timers.size) {
      const [id, timer] = [...timers].sort(([, a], [, b]) => a.at - b.at)[0];
      if (timer.at > end) break;
      now = timer.at;
      timers.delete(id);
      timer.callback();
    }
    now = end;
  }
  const data = new Map();
  let nextId = 0;
  const view = new Element();
  const document = Object.assign(new Element(), {
    getElementById: get,
    querySelectorAll: () => links,
    createElement: () => new Element(),
  });
  Object.defineProperty(document, 'activeElement', { get: () => focus });
  runInNewContext(html.match(/<script type="module">([\s\S]*?)<\/script>/)[1], {
    AbortController,
    window: view,
    document,
    crypto: { randomUUID: () => String(++nextId) },
    localStorage: {
      getItem: key => data.get(key) ?? null,
      setItem: (key, value) => data.set(key, value),
    },
    performance: { now: () => now },
    setTimeout(callback, delay) {
      timers.set(++timerId, { at: now + delay, callback });
      return timerId;
    },
    clearTimeout: id => timers.delete(id),
  });

  for (const link of links) {
    assert.equal(link.fire('click').defaultPrevented, false);
    assert.equal(focus, get(link.hash.slice(1)));
  }
  assert.equal(get('chart').children.length, 53);
  assert.deepEqual(get('chart').children[0].children.map(node => node.textContent), ['0', '-----']);

  const key = get('key');
  key.focus();
  view.fire('keydown', { code: 'Space' });
  advance(80);
  view.fire('keyup', { code: 'Space' });
  advance(160);
  assert.equal(get('announcements').children[0].textContent, 'E');
  get('send-to-wire').fire('click');
  assert.equal(get('wire-draft').value, 'E');
  assert.equal(get('wire-count').textContent, '1 / 280');
  assert.equal(data.has(WIRE_MESSAGES_KEY), false);
  get('backspace').fire('click');
  assert.equal(get('message').textContent, 'NO MESSAGE YET');

  const wireTab = get('wire-tab-sos-practice');
  const nextTab = get('wire-tab-daily-phrase');
  assert.ok(wireTab.fire('keydown', { key: 'ArrowRight' }).defaultPrevented);
  assert.equal(focus, nextTab);
  assert.equal(wireTab.tabIndex, -1);
  assert.equal(nextTab.tabIndex, 0);
  assert.equal(nextTab.attributes.get('aria-selected'), 'true');
  assert.equal(get('wire-panel-daily-phrase').hidden, false);

  const scan = get('scan-surface');
  const switchPress = () => scan.fire('keydown', { key: 'Enter' });
  switchPress(); // Start row scan.
  switchPress(); // Enter the first row.
  advance(1200); // Highlight T.
  switchPress(); // Select T.
  advance(7 * 1200); // Highlight the controls row.
  switchPress();
  advance(2 * 1200); // Highlight SEND.
  switchPress();
  assert.equal(get('scan-text').textContent, 'NO MESSAGE YET');
  assert.equal(get('wire-draft').value, 'T');
  assert.equal(data.has(WIRE_MESSAGES_KEY), false);
  get('scan-toggle').fire('click');
  advance(1200);
  assert.equal(get('scan-status').textContent, 'READY');

  get('wire-composer').fire('submit');
  assert.equal(get('wire-draft').value, '');
  assert.deepEqual(JSON.parse(data.get(WIRE_MESSAGES_KEY)).map(({ body, channel }) => [body, channel]),
    [['T', 'daily-phrase']]);
  assert.equal(get('wire-status').firstElementChild.textContent, 'POSTED TO DAILY PHRASE STOP');
});
