import test from 'node:test';
import assert from 'node:assert/strict';
import { encode } from '../src/lib/morse/codec.js';
import { WIRE_BLOCKLIST } from '../src/lib/wire/blocklist.js';
import { findBlocked, isBlocked } from '../src/lib/wire/filter.js';
import { editWireNickname, loadWireIdentity, validateNickname, WIRE_IDENTITY_KEY } from '../src/lib/wire/nickname.js';
import { postWireMessage } from '../src/lib/wire/post.js';
import { WIRE_CHANNELS, WIRE_SEEDS } from '../src/lib/wire/seeds.js';
import {
  addWireMessage, clearWireMessages, getWireAnchor, loadWireMessages, mergeWireMessages,
  paginateWireMessages, saveWireMessages, WIRE_HOUR_MS, WIRE_MESSAGES_KEY,
} from '../src/lib/wire/store.js';

function fakeWireStorage() {
  const values = new Map();
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
  };
}

const channel = 'sos-practice';
const openTime = Date.UTC(2026, 11, 3, 12);
const sample = {
  id: 'own-1', channel, nickname: 'EW-TEST', body: 'SOS', morse: encode('SOS').morse,
  createdAt: new Date(openTime).toISOString(),
};

function postFixture() {
  const storage = fakeWireStorage();
  const identity = loadWireIdentity(storage);
  return {
    storage,
    submit: (options = {}) => postWireMessage({
      channel, identity, body: ' SOS ', storage, now: () => openTime, ...options,
    }),
  };
}

test('Wire filter catches plain, repeated-letter, and leetspeak spam', () => {
  assert.ok(Object.isFrozen(WIRE_BLOCKLIST));
  assert.equal(findBlocked('Try FREE MONEY now'), 'free money');
  assert.equal(findBlocked('Try frreeee money now'), 'free money');
  assert.equal(findBlocked('Try fr33 m0n3y now'), 'free money');
  assert.equal(findBlocked('cl41m y0ur pr1z3'), 'claim your prize');
  assert.equal(isBlocked('Good copy from the east pier'), false);
});

test('Wire identity persists and keeps the token through nickname edits', () => {
  const storage = fakeWireStorage();
  const identity = loadWireIdentity(storage);
  assert.match(identity.nickname, /^EW-[A-HJ-NP-Z2-9]{4}$/);
  assert.ok(identity.clientToken);
  assert.deepEqual(JSON.parse(storage.getItem(WIRE_IDENTITY_KEY)), identity);
  assert.deepEqual(loadWireIdentity(storage), identity);
  assert.equal(validateNickname('   '), null);
  assert.equal(validateNickname('A'.repeat(25)), null);
  assert.equal(validateNickname('A'.repeat(24)), 'A'.repeat(24));
  assert.equal(editWireNickname(identity, '   ', storage), null);
  assert.deepEqual(editWireNickname(identity, '  Signal  ', storage), {
    nickname: 'Signal', clientToken: identity.clientToken,
  });
  assert.deepEqual(loadWireIdentity(storage), { nickname: 'Signal', clientToken: identity.clientToken });
});

test('Each Wire channel has staggered, filter-safe seed traffic', () => {
  assert.deepEqual(Object.keys(WIRE_SEEDS), Object.keys(WIRE_CHANNELS));
  const ids = [];
  for (const seeds of Object.values(WIRE_SEEDS)) {
    assert.ok(seeds.length >= 5 && seeds.length <= 7);
    assert.equal(new Set(seeds.map(seed => seed.hoursAgo)).size, seeds.length);
    for (const seed of seeds) {
      assert.match(seed.id, /^seed-/);
      assert.match(seed.nickname, /^SEED-/);
      assert.equal(isBlocked(seed.nickname), false);
      assert.equal(isBlocked(seed.body), false);
      ids.push(seed.id);
    }
  }
  assert.equal(new Set(ids).size, ids.length);
});

test('Wire messages round-trip and merge newest first without duplicate ids', () => {
  const storage = fakeWireStorage();
  assert.deepEqual(loadWireMessages(storage), []);
  saveWireMessages([sample], storage);
  assert.deepEqual(loadWireMessages(storage), [sample]);
  addWireMessage({ ...sample, channel: 'open-wire' }, storage);
  const seeds = mergeWireMessages(channel, openTime, []);
  const merged = mergeWireMessages(channel, openTime, [...loadWireMessages(storage), sample, seeds[0]]);
  assert.deepEqual(merged, [sample, ...seeds]);
  assert.equal(seeds[0].createdAt, new Date(openTime - WIRE_HOUR_MS).toISOString());
  assert.equal(seeds[0].morse, encode(seeds[0].body).morse);
  clearWireMessages(storage);
  assert.equal(storage.getItem(WIRE_MESSAGES_KEY), null);
  assert.deepEqual(mergeWireMessages(channel, openTime, loadWireMessages(storage)), seeds);
});

test('Wire pagination returns batches of 50 in newest-first display order', () => {
  const own = Array.from({ length: 64 }, (_, index) => ({
    ...sample, id: `own-${index}`, createdAt: new Date(openTime + index * 1000).toISOString(),
  }));
  const merged = mergeWireMessages(channel, openTime, own);
  const first = paginateWireMessages(merged);
  const second = paginateWireMessages(merged, 50);
  assert.deepEqual(first.messages.map(message => message.id), own.slice(14).reverse().map(message => message.id));
  assert.deepEqual(second.messages, [...own.slice(0, 14).reverse(), ...mergeWireMessages(channel, openTime, [])]);
  assert.equal(first.hasMore, true);
  assert.equal(second.hasMore, false);
});

test('Wire saves a valid trimmed post with its Morse and ISO time', () => {
  const { storage, submit } = postFixture();
  const result = submit();
  assert.equal(result.ok, true);
  assert.deepEqual(result.record, { ...sample, id: result.record.id, nickname: loadWireIdentity(storage).nickname });
  assert.ok(result.record.id);
  assert.deepEqual(loadWireMessages(storage), [result.record]);
});

test('Wire rejects invalid lengths and filtered bodies or nicknames without saving', () => {
  const { storage, submit } = postFixture();
  assert.equal(submit({ body: '   ' }).code, 'EMPTY');
  assert.equal(submit({ body: 'A'.repeat(281) }).code, 'TOO_LONG');
  assert.deepEqual(submit({ body: 'free money' }), {
    ok: false, code: 'FILTERED', message: 'FILTERED STOP',
  });
  assert.equal(submit({ identity: { ...loadWireIdentity(storage), nickname: 'fr33 m0n3y' } }).code, 'FILTERED');
  assert.deepEqual(loadWireMessages(storage), []);
});

test('Wire rate limits across channels and accepts a post at exactly 10 seconds', () => {
  const { storage, submit } = postFixture();
  assert.equal(submit().ok, true);
  assert.deepEqual(submit({ channel: 'open-wire', now: () => openTime + 10 }), {
    ok: false, code: 'TOO_FAST', message: 'TOO FAST — WAIT 10 SECONDS STOP',
  });
  assert.deepEqual(submit({ now: () => openTime + 9_999 }), {
    ok: false, code: 'TOO_FAST', message: 'TOO FAST — WAIT 1 SECOND STOP',
  });
  assert.equal(loadWireMessages(storage).length, 1);
  assert.equal(submit({ now: () => openTime + 10_000 }).ok, true);
});

test('Wire rejects the 31st post until the oldest post leaves the rolling hour', () => {
  const { storage, submit } = postFixture();
  for (let index = 0; index < 30; index++) {
    assert.equal(submit({ now: () => openTime + index * 10_000 }).ok, true);
  }
  assert.deepEqual(submit({ now: () => openTime + 300_000 }), {
    ok: false, code: 'TOO_FAST', message: 'TOO FAST — WAIT 3300 SECONDS STOP',
  });
  assert.equal(loadWireMessages(storage).length, 30);
  assert.equal(submit({ now: () => openTime + WIRE_HOUR_MS }).ok, true);
});

test('Wire keeps the seed anchor and recent throttle history across a clear', () => {
  const { storage, submit } = postFixture();
  const identity = loadWireIdentity(storage);
  assert.equal(getWireAnchor(storage, () => openTime), openTime);
  assert.equal(submit().ok, true);
  clearWireMessages(storage, identity.clientToken, () => openTime + 1000);
  assert.deepEqual(loadWireMessages(storage), []);
  assert.equal(getWireAnchor(storage, () => openTime + WIRE_HOUR_MS), openTime);
  assert.equal(submit({ now: () => openTime + 1000 }).code, 'TOO_FAST');
  assert.equal(submit({ now: () => openTime + 10_000 }).ok, true);
});
