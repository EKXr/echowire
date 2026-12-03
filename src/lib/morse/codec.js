export const CHAR_TO_MORSE = Object.freeze({
  A: '.-', B: '-...', C: '-.-.', D: '-..', E: '.', F: '..-.',
  G: '--.', H: '....', I: '..', J: '.---', K: '-.-', L: '.-..',
  M: '--', N: '-.', O: '---', P: '.--.', Q: '--.-', R: '.-.',
  S: '...', T: '-', U: '..-', V: '...-', W: '.--', X: '-..-',
  Y: '-.--', Z: '--..',
  0: '-----', 1: '.----', 2: '..---', 3: '...--', 4: '....-',
  5: '.....', 6: '-....', 7: '--...', 8: '---..', 9: '----.',
  '.': '.-.-.-', ',': '--..--', '?': '..--..', "'": '.----.',
  '!': '-.-.--', '/': '-..-.', '(': '-.--.', ')': '-.--.-',
  '&': '.-...', ':': '---...', ';': '-.-.-.', '+': '.-.-.',
  '-': '-....-', '_': '..--.-', '"': '.-..-.', '$': '...-..-', '@': '.--.-.',
});

const MORSE_TO_CHAR = new Map(Object.entries(CHAR_TO_MORSE).map(([char, code]) => [code, char]));

export function encode(text) {
  const tokens = [];
  let separator = false;
  let dropped = 0;

  for (const char of text) {
    if (/\s/u.test(char)) {
      separator = tokens.length > 0;
      continue;
    }

    const upper = /^[a-z]$/.test(char) ? char.toUpperCase() : char;
    const group = CHAR_TO_MORSE[upper];
    if (!group) {
      dropped++;
      continue;
    }

    if (separator) tokens.push('/');
    tokens.push(group);
    separator = false;
  }

  return { morse: tokens.join(' '), dropped };
}

export const decodeGroup = group => MORSE_TO_CHAR.get(group) ?? '�';
export const morseTokens = morse => morse.trim().split(/\s+/).filter(Boolean);

export function decode(morse) {
  return morseTokens(morse).map(group => group === '/' ? ' ' : decodeGroup(group)).join('');
}
