export const WIRE_IDENTITY_KEY = 'echowire.wire.identity';

const CALLSIGN_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateCallsign() {
  const suffix = Array.from({ length: 4 }, () =>
    CALLSIGN_ALPHABET[Math.floor(Math.random() * CALLSIGN_ALPHABET.length)]).join('');
  return `EW-${suffix}`;
}

export function validateNickname(value) {
  const nickname = value.trim();
  return nickname.length >= 1 && nickname.length <= 24 ? nickname : null;
}

export function createWireId() {
  return globalThis.crypto.randomUUID?.() ??
    Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)),
      byte => byte.toString(16).padStart(2, '0')).join('');
}

export function loadWireIdentity(storage = globalThis.localStorage) {
  let saved;
  try {
    saved = JSON.parse(storage.getItem(WIRE_IDENTITY_KEY));
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
  }
  if (typeof saved?.nickname === 'string' && validateNickname(saved.nickname) &&
      typeof saved.clientToken === 'string' && saved.clientToken) return saved;

  const identity = { nickname: generateCallsign(), clientToken: createWireId() };
  storage.setItem(WIRE_IDENTITY_KEY, JSON.stringify(identity));
  return identity;
}

export function editWireNickname(identity, value, storage = globalThis.localStorage) {
  const nickname = validateNickname(value);
  if (!nickname) return null;
  const edited = { nickname, clientToken: identity.clientToken };
  storage.setItem(WIRE_IDENTITY_KEY, JSON.stringify(edited));
  return edited;
}
