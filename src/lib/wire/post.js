import { encode } from '../morse/codec.js';
import { isBlocked } from './filter.js';
import { createWireId } from './nickname.js';
import { addWireMessage, recentWirePosts, WIRE_HOUR_MS } from './store.js';

export const WIRE_BODY_LIMIT = 280;

function rejectWirePost(code, message) {
  return { ok: false, code, message };
}

export function postWireMessage({ channel, identity, body, storage = globalThis.localStorage, now = Date.now }) {
  const trimmed = body.trim();
  if (!trimmed) return rejectWirePost('EMPTY', 'EMPTY STOP');
  if (trimmed.length > WIRE_BODY_LIMIT) return rejectWirePost('TOO_LONG', 'TOO LONG STOP');
  if (isBlocked(trimmed) || isBlocked(identity.nickname)) return rejectWirePost('FILTERED', 'FILTERED STOP');

  try {
    const at = now();
    const recent = recentWirePosts(identity.clientToken, at, storage)
      .map(([, time]) => time).sort((a, b) => b - a);
    const wait = Math.max((recent[0] ?? at - 10_000) + 10_000 - at,
      recent.length >= 30 ? recent[29] + WIRE_HOUR_MS - at : 0);
    if (wait > 0) {
      const seconds = Math.ceil(wait / 1000);
      return rejectWirePost('TOO_FAST', `TOO FAST — WAIT ${seconds} ${seconds === 1 ? 'SECOND' : 'SECONDS'} STOP`);
    }

    const record = {
      id: createWireId(),
      channel,
      nickname: identity.nickname,
      body: trimmed,
      morse: encode(trimmed).morse,
      createdAt: new Date(at).toISOString(),
    };
    addWireMessage(record, storage);
    return { ok: true, record };
  } catch {
    return rejectWirePost('STORAGE', 'LOCAL SAVE FAILED STOP');
  }
}
