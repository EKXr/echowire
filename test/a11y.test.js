import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8').split('<!-- BEGIN EMBEDDED KEYER -->')[0];
const tags = [...html.matchAll(/<[a-z][^>]*>/gi)].map(match => match[0]);
const attr = (tag, name) => tag?.match(new RegExp(`\\s${name}="([^"]*)"`, 'i'))?.[1];
const byId = id => tags.find(tag => attr(tag, 'id') === id);
const plainText = markup => markup.replace(/<[^>]*>/g, '').trim();

test('static controls have accessible names and tab order uses no positive tabindex', () => {
  const labels = [...html.matchAll(/(<label\b[^>]*>)([\s\S]*?)<\/label>/gi)];
  for (const tag of tags) {
    assert.ok(!(Number(attr(tag, 'tabindex')) > 0), tag);
    if (!/^<(button|input|select|textarea)\b/i.test(tag)) continue;
    const id = attr(tag, 'id');
    const associated = labels.some(([, label, body]) => plainText(body) &&
      (id && attr(label, 'for') === id || body.includes(tag)));
    const buttonText = tag.startsWith('<button') &&
      plainText(html.split(tag)[1].split('</button>')[0].replace(
        /<([a-z]+)\b[^>]*aria-hidden="true"[^>]*>[\s\S]*?<\/\1>/gi, '',
      ));
    assert.ok(attr(tag, 'aria-label')?.trim() || associated || buttonText, `Unnamed control ${tag}`);
  }
});

test('header navigation targets focusable section headings', () => {
  const nav = html.match(/<nav\b[^>]*>([\s\S]*?)<\/nav>/)[1];
  const anchors = [...nav.matchAll(/<a href="#([^"]+)">([^<]+)<\/a>/g)];
  assert.deepEqual(anchors.map(match => match[2]), ['KEYER', 'SCAN', 'THE WIRE', 'REFERENCE']);
  for (const [, id] of anchors) {
    const heading = byId(id);
    assert.match(heading, /^<h2\b/);
    assert.equal(attr(heading, 'tabindex'), '-1');
    assert.ok(tags.some(tag => tag.startsWith('<section ') && attr(tag, 'aria-labelledby') === id));
  }
});

test('decoded characters, scan highlights and Wire confirmations have polite live regions', () => {
  for (const [id, role] of [['announcements', 'log'], ['scan-announcements', 'log'], ['wire-status', 'status']]) {
    assert.equal(attr(byId(id), 'aria-live'), 'polite', id);
    assert.equal(attr(byId(id), 'role'), role, id);
  }
});

test('Wire tabs own labelled panels and only the selected tab is in the tab order', () => {
  const tabs = tags.filter(tag => attr(tag, 'role') === 'tab');
  assert.equal(tabs.length, 3);
  assert.equal(tabs.filter(tab => attr(tab, 'aria-selected') === 'true').length, 1);
  for (const tab of tabs) {
    const panel = byId(attr(tab, 'aria-controls'));
    assert.equal(attr(panel, 'role'), 'tabpanel');
    assert.equal(attr(panel, 'aria-labelledby'), attr(tab, 'id'));
    const active = attr(tab, 'aria-selected') === 'true';
    assert.equal(attr(tab, 'tabindex'), active ? undefined : '-1');
    assert.equal(/\shidden\b/.test(panel), !active);
  }
});
