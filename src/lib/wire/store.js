import { encode } from '../morse/codec.js';
import { WIRE_SEEDS } from './seeds.js';

export const WIRE_MESSAGES_KEY = 'echowire.wire.messages';
const WIRE_STATE_KEY = 'echowire.wire.state';
export const WIRE_PAGE_SIZE = 50;
export const WIRE_HOUR_MS = 3_600_000;

export function loadWireMessages(storage = globalThis.localStorage) {
  const raw = storage.getItem(WIRE_MESSAGES_KEY);
  try {
    const messages = JSON.parse(raw);
    return Array.isArray(messages) ? messages : [];
  } catch {
    return [];
  }
}

export function saveWireMessages(messages, storage = globalThis.localStorage) {
  storage.setItem(WIRE_MESSAGES_KEY, JSON.stringify(messages));
}

export function addWireMessage(message, storage = globalThis.localStorage) {
  saveWireMessages([...loadWireMessages(storage), message], storage);
}

function readWireState(storage) {
  const raw = storage.getItem(WIRE_STATE_KEY);
  try {
    return JSON.parse(raw) ?? {};
  } catch {
    return {};
  }
}

export function getWireAnchor(storage = globalThis.localStorage, now = Date.now) {
  const state = readWireState(storage);
  if (Number.isFinite(state.firstOpenedAt)) return state.firstOpenedAt;
  const firstOpenedAt = now();
  storage.setItem(WIRE_STATE_KEY, JSON.stringify({ ...state, firstOpenedAt }));
  return firstOpenedAt;
}

export function recentWirePosts(clientToken, at, storage = globalThis.localStorage) {
  const { throttle } = readWireState(storage);
  const recent = new Map(throttle?.clientToken === clientToken ? throttle.posts : []);
  for (const { id, createdAt } of loadWireMessages(storage)) {
    recent.set(id, Date.parse(createdAt));
  }
  return [...recent].filter(([, time]) => time > at - WIRE_HOUR_MS);
}

export function clearWireMessages(storage = globalThis.localStorage, clientToken, now = Date.now) {
  if (clientToken) {
    const state = readWireState(storage);
    const posts = recentWirePosts(clientToken, now(), storage);
    storage.setItem(WIRE_STATE_KEY, JSON.stringify({ ...state, throttle: { clientToken, posts } }));
  }
  storage.removeItem(WIRE_MESSAGES_KEY);
}

export function mergeWireMessages(channel, anchor, ownMessages) {
  const merged = new Map();
  for (const message of ownMessages) {
    if (message.channel === channel) merged.set(message.id, message);
  }
  for (const { id, nickname, body, hoursAgo } of WIRE_SEEDS[channel] ?? []) {
    merged.set(id, {
      id, channel, nickname, body,
      morse: encode(body).morse,
      createdAt: new Date(anchor - hoursAgo * WIRE_HOUR_MS).toISOString(),
    });
  }
  return [...merged.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function paginateWireMessages(messages, offset = 0) {
  const end = offset + WIRE_PAGE_SIZE;
  return { messages: messages.slice(offset, end), hasMore: end < messages.length };
}
