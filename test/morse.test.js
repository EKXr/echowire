import test from 'node:test';
import assert from 'node:assert/strict';
import { CHAR_TO_MORSE, decode, decodeGroup, encode } from '../src/lib/morse/codec.js';
import { DEFAULT_SETTINGS, TIMING, normalizeSettings, unitToWpm, wpmToUnit } from '../src/lib/morse/config.js';
import { UnitEstimator } from '../src/lib/morse/adaptive.js';
import { TimingClassifier } from '../src/lib/morse/timing.js';
import { PressInput } from '../src/lib/morse/keyer.js';
import { playbackSequence } from '../src/lib/morse/player.js';
import { loadSettings, saveSettings } from '../src/lib/morse/settings.js';

const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.,?'!/()&:;+-_\"$@";
const assignments = [
  '.- -... -.-. -.. . ..-. --. .... .. .--- -.- .-.. -- -. --- .--. --.- .-. ... - ..- ...- .-- -..- -.-- --..',
  '----- .---- ..--- ...-- ....- ..... -.... --... ---.. ----.',
  '.-.-.- --..-- ..--.. .----. -.-.-- -..-. -.--. -.--.- .-... ---... -.-.-. .-.-. -....- ..--.- .-..-. ...-..- .--.-.',
].join(' ').split(' ');

function random(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

function randomText(rng, characters) {
  return Array.from({ length: 1 + Math.floor(rng() * 48) },
    () => characters[Math.floor(rng() * characters.length)]).join('');
}

function setup(settings = DEFAULT_SETTINGS) {
  let now = 0;
  const timers = new Map();
  const log = [];
  let output = '';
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
      const [id, timer] = [...timers].sort((a, b) => a[1].at - b[1].at)[0];
      if (timer.at > end) break;
      timers.delete(id);
      now = timer.at;
      timer.callback();
    }
    now = end;
  }
  const classifier = new TimingClassifier({
    clock,
    settings,
    events: {
      onElement: kind => log.push(kind),
      onLetter(char) {
        log.push(char);
        output += char;
      },
      onWordBoundary() {
        log.push('word');
        output += ' ';
      },
      onPendingChange: group => log.push(`pending:${group}`),
    },
  });
  function press(duration) {
    classifier.pressStart();
    advance(duration);
    classifier.pressEnd();
  }
  return { classifier, advance, press, log, clock, text: () => output };
}

test('encodes and decodes every specified ITU assignment', () => {
  assert.equal(Object.keys(CHAR_TO_MORSE).length, alphabet.length);
  assert.equal(assignments.length, alphabet.length);
  for (const [index, char] of [...alphabet].entries()) {
    assert.deepEqual(encode(char), { morse: assignments[index], dropped: 0 }, char);
    assert.equal(decodeGroup(assignments[index]), char);
  }
});

test('normalizes whitespace and ASCII case and counts dropped code points', () => {
  assert.deepEqual(encode('  s☺oS\t\n !  💡 ?  '), {
    morse: '... --- ... / -.-.-- / ..--..',
    dropped: 2,
  });
  assert.deepEqual(encode(' 💡 '), { morse: '', dropped: 1 });
  assert.equal(decode(''), '');
  assert.equal(decode('. ........ / -'), 'E� T');
  assert.equal(decodeGroup('.......'), '�');
});

test('seeded round-trip identity for supported text', () => {
  const rng = random(1001);
  for (let index = 0; index < 400; index++) {
    const source = randomText(rng, alphabet + alphabet.toLowerCase() + '   \n\t');
    assert.equal(decode(encode(source).morse), source.trim().replace(/\s+/g, ' ').toUpperCase());
  }
});

function sendText(stream, source, unitMs, jitter = units => units) {
  let gap = 0;
  for (const group of encode(source).morse.split(' ')) {
    if (group === '/') {
      gap = 7;
      continue;
    }
    if (gap) stream.advance(jitter(gap) * unitMs);
    for (const [position, element] of [...group].entries()) {
      if (position) stream.advance(jitter(1) * unitMs);
      stream.press(jitter(element === '.' ? 1 : 3) * unitMs);
    }
    gap = 3;
  }
}

test('fixed classifier tolerates ±30% jitter on nominal Morse timing', () => {
  const rng = random(84016);
  const jitter = units => units * (0.7 + rng() * 0.6);
  for (let index = 0; index < 180; index++) {
    const source = [0, 1, 2].map(() => randomText(rng, alphabet).slice(0, 12)).join(' ');
    const unitMs = 40 + rng() * 200;
    const stream = setup({ ...DEFAULT_SETTINGS, unitMs });
    sendText(stream, source, unitMs, jitter);
    stream.advance(2 * unitMs);
    assert.equal(stream.text(), source);
  }
});

test('fixed classification is monotonic above the bounce floor', () => {
  const rng = random(501);
  for (let index = 0; index < 500; index++) {
    const settings = { ...DEFAULT_SETTINGS, unitMs: 40 + rng() * 200 };
    const short = 20 + rng() * 480;
    const long = short + rng() * 200 + 1;
    const first = setup(settings);
    const second = setup(settings);
    first.press(short);
    second.press(long);
    if (second.log[0] === 'dot') assert.equal(first.log[0], 'dot');
    if (first.log[0] === 'dash') assert.equal(second.log[0], 'dash');
  }
});

test('160 ms threshold is inclusive for dashes', () => {
  for (const [duration, kind] of [[159, 'dot'], [160, 'dash'], [161, 'dash']]) {
    const stream = setup();
    stream.press(duration);
    assert.equal(stream.log[0], kind);
  }
});

test('letter and word events occur once at their release-relative deadlines', () => {
  const rng = random(733);
  for (let index = 0; index < 100; index++) {
    const unitMs = 40 + Math.floor(rng() * 201);
    const stream = setup({ ...DEFAULT_SETTINGS, unitMs });
    assert.equal(stream.classifier.state, 'IDLE');
    stream.press(unitMs);
    assert.equal(stream.classifier.state, 'GAP');
    stream.advance(2 * unitMs - 1);
    assert.equal(stream.text(), '');
    stream.advance(1);
    assert.equal(stream.text(), 'E');
    stream.advance(2.5 * unitMs - 1);
    assert.equal(stream.text(), 'E');
    stream.advance(1);
    assert.equal(stream.text(), 'E ');
    stream.advance(1000);
    assert.equal(stream.text(), 'E ');
    assert.equal(stream.classifier.state, 'IDLE');
  }
});

test('gap bands preserve letters and emit one space per word gap in a stream', () => {
  const stream = setup();
  const wordGaps = [360, 560, 10_000];
  let prefix = '';
  for (const gap of wordGaps) {
    stream.press(80);
    stream.advance(159);
    assert.equal(stream.text(), prefix);
    stream.press(240);
    stream.advance(160);
    assert.equal(stream.text(), prefix + 'A');
    stream.advance(199);
    assert.equal(stream.text(), prefix + 'A');
    stream.press(80);
    stream.advance(gap);
    prefix += 'AE ';
    assert.equal(stream.text(), prefix);
  }
  sendText(stream, 'ET', 80);
  stream.advance(160);
  assert.equal(stream.text(), 'AE AE AE ET');
  assert.equal(stream.log.filter(event => event === 'word').length, wordGaps.length);
});

test('a valid press during a gap cancels the preceding deadlines', () => {
  const stream = setup();
  stream.press(80);
  stream.advance(159);
  stream.classifier.pressStart();
  assert.equal(stream.classifier.state, 'KEY_DOWN');
  stream.advance(240);
  assert.equal(stream.text(), '');
  stream.classifier.pressEnd();
  stream.advance(160);
  assert.equal(stream.text(), 'A');
  stream.advance(199);
  assert.equal(stream.text(), 'A');
  stream.advance(1);
  assert.equal(stream.text(), 'A ');
});

test('setting changes apply to the next press and preserve existing deadlines', () => {
  const stream = setup();
  stream.classifier.pressStart();
  stream.advance(50);
  stream.classifier.setSettings({ ...DEFAULT_SETTINGS, unitMs: 40 });
  stream.advance(70);
  stream.classifier.pressEnd();
  stream.advance(159);
  assert.equal(stream.text(), '');
  stream.advance(1);
  assert.equal(stream.text(), 'E');
  stream.press(120);
  stream.advance(79);
  assert.equal(stream.text(), 'E');
  stream.advance(1);
  assert.equal(stream.text(), 'ET');
});

function sendH(stream, duration) {
  const unit = stream.classifier.effectiveUnit;
  for (let index = 0; index < 4; index++) {
    stream.press(duration);
    if (index < 3) stream.advance(duration);
  }
  stream.advance(unit * 3);
  return stream.classifier.effectiveUnit;
}

test('adaptive sender converges to 120 ms, then tracks 60 ms without oscillation', () => {
  const stream = setup({ ...DEFAULT_SETTINGS, mode: 'adaptive' });
  let previous = 80;
  for (let index = 0; index < 6; index++) {
    const unit = sendH(stream, 120);
    assert.ok(unit >= previous && unit <= previous * 1.1000000001);
    previous = unit;
  }
  assert.equal(previous, 120);
  for (let index = 0; index < 12; index++) {
    const unit = sendH(stream, 60);
    assert.ok(unit <= previous && unit >= previous * 0.8999999999);
    previous = unit;
  }
  assert.equal(previous, 60);
  assert.equal(stream.text(), 'H'.repeat(18));
});

test('adaptive classifier decodes a jittered nominal stream after warm-up at the sender unit', () => {
  const rng = random(4272);
  const stream = setup({ ...DEFAULT_SETTINGS, mode: 'adaptive' });
  const senderUnit = 110;
  sendText(stream, 'HHHHH', senderUnit);
  stream.advance(2 * senderUnit);
  assert.equal(stream.classifier.effectiveUnit, senderUnit);
  stream.advance(5 * senderUnit);

  sendText(stream, 'THE QUICK BROWN FOX', senderUnit, units => units * (0.7 + rng() * 0.6));
  stream.advance(2 * stream.classifier.effectiveUnit);
  assert.equal(stream.text(), 'HHHHH THE QUICK BROWN FOX');
});

test('adaptive classification uses the effective unit for elements and both deadlines', () => {
  const stream = setup({ ...DEFAULT_SETTINGS, mode: 'adaptive' });
  for (let index = 0; index < 5; index++) sendH(stream, 120);
  assert.equal(stream.classifier.effectiveUnit, 120);

  stream.press(200);
  assert.deepEqual(stream.log.slice(-2), ['dot', 'pending:.']);
  stream.advance(239);
  assert.equal(stream.text(), 'HHHHH');
  stream.advance(1);
  assert.equal(stream.text(), 'HHHHHE');
  stream.advance(299);
  assert.equal(stream.text(), 'HHHHHE');
  stream.advance(1);
  assert.equal(stream.text(), 'HHHHHE ');
});

test('adaptation leaves the release-relative word deadline in place', () => {
  const stream = setup({ ...DEFAULT_SETTINGS, mode: 'adaptive' });
  for (let index = 0; index < 4; index++) {
    if (index) stream.advance(120);
    stream.press(120);
  }
  stream.advance(160);
  assert.equal(stream.classifier.effectiveUnit, 88);
  stream.advance(199);
  assert.equal(stream.text(), 'H');
  stream.advance(1);
  assert.equal(stream.text(), 'H ');
});

test('estimator requires four dots and clamps estimates to the unit range', () => {
  const estimator = new UnitEstimator(80);
  for (let index = 0; index < 3; index++) estimator.record(150, 'dot');
  estimator.record(240, 'dash');
  assert.equal(estimator.commitLetter(), 80);
  estimator.record(150, 'dot');
  assert.equal(estimator.commitLetter(), 88);
  for (let index = 0; index < 24; index++) estimator.record(25, 'dot');
  for (let index = 0; index < 30; index++) estimator.commitLetter();
  assert.equal(estimator.unitMs, TIMING.minUnitMs);
});

test('space repeats produce one hold and mismatched releases are ignored', () => {
  const stream = setup();
  const edges = [];
  const input = new PressInput({
    classifier: stream.classifier,
    now: stream.clock.now,
    onDown: () => edges.push('down'),
    onUp: () => edges.push('up'),
  });
  input.start('space');
  for (let index = 0; index < 4; index++) {
    stream.advance(50);
    input.start('space', true);
  }
  input.end('pointer:1');
  input.end('space');
  input.end('space');
  assert.deepEqual(edges, ['down', 'up']);
  assert.deepEqual(stream.log, ['dash', 'pending:-']);
});

test('10 ms bounce never enters the group or resets an existing gap deadline', () => {
  const stream = setup();
  const input = new PressInput({ classifier: stream.classifier, now: stream.clock.now });
  input.start('pointer:1');
  stream.advance(10);
  input.end('pointer:1');
  assert.deepEqual(stream.log, []);
  stream.press(80);
  stream.advance(155);
  input.start('space');
  stream.advance(10);
  input.end('space');
  assert.deepEqual(stream.log, ['dot', 'pending:.', 'pending:', 'E']);
  stream.advance(194);
  assert.equal(stream.text(), 'E');
  stream.advance(1);
  assert.equal(stream.text(), 'E ');
});

test('forced end on blur classifies the hold once and ignores late release', () => {
  const stream = setup();
  const input = new PressInput({ classifier: stream.classifier, now: stream.clock.now });
  input.start('space');
  stream.advance(20);
  input.forceEnd();
  input.end('space');
  stream.advance(160);
  assert.equal(stream.text(), 'E');
});

test('playback uses one, three and seven units of spacing and tracks character indexes', () => {
  const sequence = playbackSequence('.- . / -', 15);
  const toMs = seconds => Math.round(seconds * 1000);
  assert.deepEqual(sequence.characters, ['A', 'E', ' ', 'T']);
  assert.deepEqual(sequence.segments.map(({ start, end, index }) => [toMs(start), toMs(end), index]), [
    [0, 80, 0], [160, 400, 0], [640, 720, 1], [1280, 1520, 3],
  ]);
  assert.equal(toMs(sequence.duration), 1520);
});

test('settings round-trip through storage and recover from malformed data', t => {
  let value = '{';
  const oldStorage = Reflect.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: () => value, setItem: (_key, next) => { value = next; } },
  });
  t.after(() => {
    if (oldStorage) Object.defineProperty(globalThis, 'localStorage', oldStorage);
    else delete globalThis.localStorage;
  });
  assert.deepEqual(loadSettings(), DEFAULT_SETTINGS);
  const settings = normalizeSettings({ mode: 'adaptive', unitMs: 120, playbackWpm: 31, toneHz: 375 });
  assert.deepEqual(settings, { mode: 'adaptive', unitMs: 120, playbackWpm: 30, toneHz: 400 });
  saveSettings(settings);
  assert.deepEqual(loadSettings(), settings);
  assert.equal(wpmToUnit(unitToWpm(80)), 80);
});
