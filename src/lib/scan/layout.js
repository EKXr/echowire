import { CHAR_TO_MORSE } from '../morse/codec.js';

const frequencyRows = [
  'ETAOIN', 'SHRDLU', 'CMWFGY', 'PBVKJX', 'QZ0123', '456789',
];

// Keep the six frequency rows intact and give the rest of the codec a punctuation row.
export const LETTER_ROWS = Object.freeze([
  ...frequencyRows.map(row => Object.freeze([...row])),
  Object.freeze(Object.keys(CHAR_TO_MORSE).filter(char => !frequencyRows.some(row => row.includes(char)))),
]);

export const CONTROL_ROW = Object.freeze(['SPACE', 'DELETE', 'SEND', 'CLEAR']);

// PLAY has its own final row, outside the fixed control row.
export const PLAY_ROW = Object.freeze(['PLAY']);
export const SCAN_ROWS = Object.freeze([...LETTER_ROWS, CONTROL_ROW, PLAY_ROW]);

export function flatSequence() {
  return SCAN_ROWS.flat();
}
