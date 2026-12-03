import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SETTINGS } from '../src/lib/morse/config.js';
import { TonePlayer } from '../src/lib/morse/player.js';

test('playback waits for audio, holds highlights through gaps and fades out on stop', async t => {
  let resume;
  let frame;
  let context;
  const voices = [];
  const gains = [];

  class FakeAudioContext {
    state = 'suspended';
    currentTime = 0;
    destination = {};

    constructor() {
      context = this;
    }

    resume() {
      return new Promise(resolve => {
        resume = () => {
          this.state = 'running';
          resolve();
        };
      });
    }

    createOscillator() {
      const oscillator = {
        frequency: {},
        connect: target => target,
        start: t.mock.fn(),
        stop: t.mock.fn(),
      };
      voices.push(oscillator);
      return oscillator;
    }

    createGain() {
      const gain = {
        gain: {
          setValueAtTime: t.mock.fn(),
          linearRampToValueAtTime: t.mock.fn(),
          cancelAndHoldAtTime: t.mock.fn(),
        },
        connect: target => target,
        disconnect: t.mock.fn(),
      };
      gains.push(gain);
      return gain;
    }
  }

  const globals = {
    AudioContext: FakeAudioContext,
    requestAnimationFrame(callback) {
      frame = callback;
      return 1;
    },
    cancelAnimationFrame() {
      frame = undefined;
    },
  };
  for (const [name, value] of Object.entries(globals)) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, value });
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, name, previous);
      else delete globalThis[name];
    });
  }

  const player = new TonePlayer();
  const starts = [];
  const highlights = [];
  const onEnd = t.mock.fn();
  const events = {
    onStart: characters => starts.push(characters),
    onProgress: index => highlights.push(index),
    onEnd,
  };

  assert.equal(context, undefined);
  const starting = player.playMorse('.- - / .', DEFAULT_SETTINGS, events);
  assert.equal(context.state, 'suspended');
  assert.deepEqual(starts, []);
  resume();
  await starting;
  assert.deepEqual(starts, [['A', 'T', ' ', 'E']]);
  assert.equal(voices[0].frequency.value, 600);

  const rampTimes = gains[0].gain.linearRampToValueAtTime.mock.calls
    .map(({ arguments: [, time] }) => Math.round(time * 1000));
  assert.deepEqual(rampTimes, [30, 105, 190, 425, 670, 905, 1470, 1545]);
  function sample(time) {
    context.currentTime = time;
    frame();
  }
  sample(0.010);
  assert.deepEqual(highlights, []);
  sample(0.030);
  sample(0.140); // Intra-letter gap in A.
  assert.deepEqual(highlights, [0]);
  sample(0.200);
  sample(0.500); // Letter gap.
  sample(0.675);
  assert.deepEqual(highlights, [0, 1]);
  sample(1.000); // Word gap.
  assert.deepEqual(highlights, [0, 1]);
  sample(1.470);
  assert.deepEqual(highlights, [0, 1, 3]);

  player.stop();
  player.stop();
  const stopAt = context.currentTime + 0.005;
  assert.equal(voices[0].stop.mock.callCount(), 2);
  assert.deepEqual(voices[0].stop.mock.calls[1].arguments, [stopAt]);
  assert.deepEqual(gains[0].gain.cancelAndHoldAtTime.mock.calls[0].arguments, [context.currentTime]);
  assert.deepEqual(gains[0].gain.linearRampToValueAtTime.mock.calls.at(-1).arguments, [0, stopAt]);
  assert.equal(gains[1].disconnect.mock.callCount(), 0);
  assert.equal(onEnd.mock.callCount(), 1);
  assert.equal(frame, undefined);
  voices[0].onended();
  assert.equal(gains[1].disconnect.mock.callCount(), 1);
  assert.equal(onEnd.mock.callCount(), 1);

  context.state = 'suspended';
  const canceled = player.playText('SOS', DEFAULT_SETTINGS, events);
  player.stop();
  resume();
  await canceled;
  assert.equal(voices.length, 1);

  await player.playMorse('.', DEFAULT_SETTINGS, events);
  voices[1].onended();
  assert.equal(voices[1].stop.mock.callCount(), 1);
  assert.equal(gains[3].disconnect.mock.callCount(), 1);
  assert.equal(onEnd.mock.callCount(), 2);
  assert.equal(frame, undefined);

  player.setMuted(true);
  await player.playMorse('.', DEFAULT_SETTINGS, events);
  await player.startSidetone(600);
  await player.playBlip(900, 75);
  const [playbackVolume, sidetoneVolume, scanVolume] = gains.filter((_, index) => index % 2).slice(-3);
  assert.equal(playbackVolume.gain.value, 0);
  assert.equal(sidetoneVolume.gain.value, 0);
  assert.equal(scanVolume.gain.value, 1);
  player.setMuted(false);
  assert.equal(playbackVolume.gain.setValueAtTime.mock.calls.at(-1).arguments[0], 1);
  assert.equal(sidetoneVolume.gain.setValueAtTime.mock.calls.at(-1).arguments[0], 1);
  assert.equal(scanVolume.gain.setValueAtTime.mock.callCount(), 0);
});

test('audio resumes once more when Safari leaves it interrupted', async t => {
  class InterruptedAudioContext {
    state = 'suspended';
    resume = t.mock.fn(() => {
      this.state = this.state === 'interrupted' ? 'running' : 'interrupted';
    });
  }
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'AudioContext');
  Object.defineProperty(globalThis, 'AudioContext', { configurable: true, value: InterruptedAudioContext });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'AudioContext', previous);
    else delete globalThis.AudioContext;
  });

  const context = await new TonePlayer().ensureRunning();
  assert.equal(context.state, 'running');
  assert.equal(context.resume.mock.callCount(), 2);
});

test('gain fallback holds the current level and fades before stopping the oscillator', async t => {
  const events = [];
  class FallbackAudioContext {
    state = 'running';
    currentTime = 1;
    destination = {};
    createOscillator() {
      return {
        frequency: {},
        connect: target => target,
        start() {},
        stop: time => events.push(['stop', time]),
      };
    }
    createGain() {
      return {
        connect: target => target,
        gain: {
          setValueAtTime(value, time) {
            this.value = value;
            events.push(['set', value, time]);
          },
          linearRampToValueAtTime(value, time) {
            this.value = value;
            events.push(['ramp', value, time]);
          },
          cancelScheduledValues: time => events.push(['cancel', time]),
        },
      };
    }
  }
  const original = Object.getOwnPropertyDescriptor(globalThis, 'AudioContext');
  Object.defineProperty(globalThis, 'AudioContext', { configurable: true, value: FallbackAudioContext });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'AudioContext', original);
    else delete globalThis.AudioContext;
  });
  const player = new TonePlayer();
  await player.startSidetone(600);
  events.length = 0;
  player.stopSidetone();
  assert.deepEqual(events, [
    ['cancel', 1], ['set', 0.18, 1], ['ramp', 0, 1.005], ['stop', 1.005],
  ]);
});
