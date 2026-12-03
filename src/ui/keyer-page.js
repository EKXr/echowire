import { KEYER_COPY } from '../lib/copy.js';
import { CHAR_TO_MORSE, decode, encode } from '../lib/morse/codec.js';
import { normalizeSettings, unitToWpm } from '../lib/morse/config.js';
import { loadSettings, saveSettings } from '../lib/morse/settings.js';
import { TimingClassifier } from '../lib/morse/timing.js';
import { PressInput, bindKeyer } from '../lib/morse/keyer.js';
import { TonePlayer } from '../lib/morse/player.js';
import { outputBus } from '../lib/output/bus.js';
import { mountWirePage } from './wire-page.js';
import { mountScanPage } from './scan-page.js';

const element = id => document.getElementById(id);
for (const link of document.querySelectorAll('.section-nav a')) {
  link.addEventListener('click', event => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    element(link.hash.slice(1)).focus({ preventScroll: true });
  });
}

const chart = element('chart');
for (const [char, code] of Object.entries(CHAR_TO_MORSE)) {
  const entry = document.createElement('div');
  const term = document.createElement('dt');
  const definition = document.createElement('dd');
  term.textContent = char;
  definition.textContent = code;
  entry.append(term, definition);
  chart.append(entry);
}

const player = new TonePlayer();
const groups = [];
let settings = loadSettings();
let translation = '';
let highlight;

const fields = {
  mode: element('mode'),
  unitMs: element('unit'),
  playbackWpm: element('speed'),
  toneHz: element('frequency'),
};

function showUnit() {
  const unit = classifier.effectiveUnit;
  element('effective').textContent = `${Number(unit.toFixed(1))} ms · ${Number(unitToWpm(unit).toFixed(1))} WPM`;
}

function showMessage() {
  const decoded = decode(groups.join(' '));
  element('message').textContent = decoded || KEYER_COPY.empty;
  element('send-to-wire').disabled = !decoded.trim();
  element('play-message').disabled = groups.length === 0;
}

const classifier = new TimingClassifier({
  settings,
  events: {
    onPendingChange(group) {
      element('pending').textContent = group || KEYER_COPY.pending;
    },
    onLetter(char, group) {
      groups.push(group);
      showMessage();
      showUnit();
      const announcement = document.createElement('span');
      announcement.textContent = char;
      const live = element('announcements');
      live.append(announcement);
      if (live.childElementCount > 24) live.firstElementChild.remove();
    },
    onWordBoundary() {
      if (groups.length && groups.at(-1) !== '/') groups.push('/');
      showMessage();
    },
  },
});

const key = element('key');
const input = new PressInput({
  classifier,
  onDown() {
    key.dataset.down = 'true';
    element('key-state').textContent = KEYER_COPY.active;
    void player.startSidetone(settings.toneHz);
  },
  onUp() {
    key.dataset.down = 'false';
    element('key-state').textContent = KEYER_COPY.ready;
    player.stopSidetone();
  },
});
bindKeyer(key, input);

function backspace() {
  if (!classifier.discardPending()) {
    classifier.clear();
    groups.pop();
    showMessage();
  }
}

element('send-to-wire').addEventListener('click', () => {
  outputBus.emit({ text: decode(groups.join(' ')), source: 'keyer' });
});
element('backspace').addEventListener('click', backspace);
element('clear').addEventListener('click', () => {
  classifier.clear();
  groups.length = 0;
  element('announcements').replaceChildren();
  showMessage();
});
window.addEventListener('keydown', event => {
  if (event.key !== 'Backspace' || event.isComposing || event.defaultPrevented ||
    event.altKey || event.ctrlKey || event.metaKey ||
    event.target.closest?.('input, textarea, select, [contenteditable]')) return;
  event.preventDefault();
  backspace();
});

for (const [name, field] of Object.entries(fields)) {
  field.value = settings[name];
  field.addEventListener('change', () => {
    const value = name === 'mode' ? field.value : field.valueAsNumber;
    settings = normalizeSettings({ ...settings, [name]: Number.isNaN(value) ? settings[name] : value });
    field.value = settings[name];
    saveSettings(settings);
    classifier.setSettings(settings);
    showUnit();
  });
}
showUnit();

const textInput = element('text');
function translate() {
  const { morse, dropped } = encode(textInput.value);
  translation = morse;
  element('translation').textContent = morse || KEYER_COPY.pending;
  element('dropped').textContent = dropped ? KEYER_COPY.dropped(dropped) : '';
  element('play-text').disabled = !morse;
}
textInput.addEventListener('input', translate);
translate();

const stopButton = element('stop');
const playbackStatus = element('playback-status');
const playbackText = element('playback-text');
const mute = element('mute');
function updateMute() {
  player.setMuted(mute.checked);
}
mute.addEventListener('change', updateMute);
updateMute();

let clearPlaybackView;

function play(message, method = 'playMorse', progressText = playbackText, onFinish) {
  player.stop();
  finishPlayback(KEYER_COPY.idle);
  clearPlaybackView = onFinish;
  stopButton.disabled = false;
  playbackStatus.textContent = KEYER_COPY.idle;
  playbackText.replaceChildren();
  void player[method](message, settings, {
    onStart(characters) {
      playbackStatus.textContent = KEYER_COPY.playing;
      for (const char of characters) {
        const span = document.createElement('span');
        span.textContent = char;
        progressText.append(span);
      }
    },
    onProgress(index) {
      highlight?.classList.remove('sounding');
      highlight = progressText.children[index];
      highlight?.classList.add('sounding');
    },
    onEnd: () => finishPlayback(KEYER_COPY.stopped),
    onError: () => finishPlayback(KEYER_COPY.audioError),
  });
}

function finishPlayback(status) {
  highlight?.classList.remove('sounding');
  highlight = undefined;
  clearPlaybackView?.(status);
  clearPlaybackView = undefined;
  playbackStatus.textContent = status;
  stopButton.disabled = true;
}

element('play-message').addEventListener('click', () => play(groups.join(' ')));
element('play-text').addEventListener('click', () => play(translation));
stopButton.addEventListener('click', () => {
  player.stop();
  finishPlayback(KEYER_COPY.stopped);
});
window.addEventListener('pagehide', () => {
  player.stop();
  finishPlayback(KEYER_COPY.stopped);
});

mountScanPage({ player, playText: text => play(text, 'playText'), getKeyerSettings: () => settings });

mountWirePage({
  playWireMorse: (morse, progress, onFinish) => {
    play(morse, 'playMorse', progress, onFinish);
  },
  stopWireMorse: () => {
    player.stop();
    finishPlayback(KEYER_COPY.stopped);
  },
});
