import { WIRE_BLOCKLIST } from './blocklist.js';

const WIRE_LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', '$': 's' };

function normalizeWireText(text) {
  return text.toLowerCase()
    .replace(/[013457@$]/g, char => WIRE_LEET[char])
    .replace(/([a-z])\1{2,}/g, '$1');
}

function foldWireLetterPairs(text) {
  return text.replace(/([a-z])\1/g, '$1');
}

export function findBlocked(text) {
  const normalized = foldWireLetterPairs(normalizeWireText(text));
  return WIRE_BLOCKLIST.find(term => normalized.includes(foldWireLetterPairs(normalizeWireText(term)))) ?? null;
}

export function isBlocked(text) {
  return findBlocked(text) !== null;
}
