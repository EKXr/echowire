import { decodeGroup, encode, morseTokens } from './codec.js';
import { TIMING, wpmToUnit } from './config.js';

const RAMP_SECONDS = 0.005;
const TONE_LEVEL = 0.18;

export function playbackSequence(morse, wpm) {
  const unit = wpmToUnit(wpm) / 1000;
  const characters = [];
  const segments = [];
  let time = 0;
  let gap = 0;

  for (const group of morseTokens(morse)) {
    if (group === '/') {
      if (characters.length) gap = TIMING.wordGapUnits;
      continue;
    }

    if (!/^[.-]+$/.test(group)) continue;
    if (gap === TIMING.wordGapUnits) characters.push(' ');
    time += gap * unit;
    const index = characters.push(decodeGroup(group)) - 1;

    for (const [elementIndex, element] of [...group].entries()) {
      if (elementIndex > 0) time += unit;
      const duration = (element === '.' ? 1 : 3) * unit;
      segments.push({ start: time, end: time + duration, index });
      time += duration;
    }
    gap = TIMING.letterGapUnits;
  }
  return { characters, segments, duration: time };
}

export class TonePlayer {
  #context;
  #manual = null;
  #manualRequest = null;
  #playback = null;
  #playRequest = null;
  #muted = false;

  async ensureRunning() {
    const Audio = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!this.#context) this.#context = new Audio();
    if (this.#context.state !== 'running') await this.#context.resume();
    if (this.#context.state === 'interrupted') await this.#context.resume();
    if (this.#context.state !== 'running') throw new Error('Audio is unavailable');
    return this.#context;
  }

  #voice(context, frequency, muted = this.#muted) {
    const oscillator = context.createOscillator();
    const envelope = context.createGain();
    const volume = context.createGain();
    oscillator.frequency.value = frequency;
    envelope.gain.value = 0;
    volume.gain.value = muted ? 0 : 1;
    oscillator.connect(envelope).connect(volume).connect(context.destination);
    oscillator.start();
    return { oscillator, envelope, volume };
  }

  setMuted(muted) {
    this.#muted = muted;
    for (const voice of [this.#manual, this.#playback?.voice]) {
      if (voice) voice.volume.gain.setValueAtTime(muted ? 0 : 1, this.#context.currentTime);
    }
  }

  async playBlip(frequency, durationMs) {
    let context;
    try {
      context = await this.ensureRunning();
    } catch {
      // The scan highlight and selection announcements remain available.
      return;
    }
    const voice = this.#voice(context, frequency, false);
    const start = context.currentTime;
    const end = start + durationMs / 1000;
    const gain = voice.envelope.gain;
    gain.setValueAtTime(0, start);
    gain.linearRampToValueAtTime(TONE_LEVEL, start + RAMP_SECONDS);
    gain.setValueAtTime(TONE_LEVEL, end - RAMP_SECONDS);
    gain.linearRampToValueAtTime(0, end);
    voice.oscillator.onended = () => voice.volume.disconnect();
    voice.oscillator.stop(end);
  }

  async startSidetone(frequency) {
    this.stopSidetone();
    const request = this.#manualRequest = {};
    try {
      const context = await this.ensureRunning();
      if (this.#manualRequest !== request) return;
      this.#manual = this.#voice(context, frequency);
      const gain = this.#manual.envelope.gain;
      gain.setValueAtTime(0, context.currentTime);
      gain.linearRampToValueAtTime(TONE_LEVEL, context.currentTime + RAMP_SECONDS);
    } catch {
      // Keying remains available with the signal lamp and decoded output.
    }
  }

  stopSidetone() {
    this.#manualRequest = null;
    if (!this.#manual) return;
    const voice = this.#manual;
    this.#manual = null;
    this.#fadeOut(voice);
  }

  #fadeOut(voice) {
    const time = this.#context.currentTime;
    const gain = voice.envelope.gain;
    if (gain.cancelAndHoldAtTime) {
      gain.cancelAndHoldAtTime(time);
    } else {
      const level = gain.value;
      gain.cancelScheduledValues(time);
      gain.setValueAtTime(level, time);
    }
    gain.linearRampToValueAtTime(0, time + RAMP_SECONDS);
    voice.oscillator.onended = () => voice.volume.disconnect();
    voice.oscillator.stop(time + RAMP_SECONDS);
  }

  async playText(text, settings, events) {
    return this.playMorse(encode(text).morse, settings, events);
  }

  async playMorse(morse, { playbackWpm, toneHz }, events = {}) {
    this.stop();
    const sequence = playbackSequence(morse, playbackWpm);
    if (!sequence.segments.length) return;
    const request = this.#playRequest = {};
    let context;
    try {
      context = await this.ensureRunning();
    } catch (error) {
      if (this.#playRequest === request) events.onError?.(error);
      return;
    }
    if (this.#playRequest !== request) return;

    const voice = this.#voice(context, toneHz);
    const playback = this.#playback = { voice, events, frame: undefined };
    const start = context.currentTime + 0.025;
    for (const segment of sequence.segments) {
      const gain = voice.envelope.gain;
      gain.setValueAtTime(0, start + segment.start);
      gain.linearRampToValueAtTime(TONE_LEVEL, start + segment.start + RAMP_SECONDS);
      gain.setValueAtTime(TONE_LEVEL, start + segment.end - RAMP_SECONDS);
      gain.linearRampToValueAtTime(0, start + segment.end);
    }

    let position = 0;
    let previousIndex = -1;
    const update = () => {
      if (this.#playback !== playback) return;
      const elapsed = context.currentTime - start;
      if (elapsed >= sequence.duration) return;

      const { segments } = sequence;
      while (segments[position].end <= elapsed) position++;
      const segment = segments[position];
      const index = elapsed >= segment.start ? segment.index : segments[position - 1]?.index ?? -1;
      if (index !== previousIndex) {
        previousIndex = index;
        events.onProgress?.(index);
      }
      if (this.#playback === playback) playback.frame = requestAnimationFrame(update);
    };
    voice.oscillator.stop(start + sequence.duration);
    voice.oscillator.onended = () => {
      voice.volume.disconnect();
      if (this.#playback === playback) this.#finishPlayback();
    };
    events.onStart?.(sequence.characters);
    update();
  }

  stop() {
    this.#playRequest = null;
    if (!this.#playback) return;
    this.#fadeOut(this.#playback.voice);
    this.#finishPlayback();
  }

  #finishPlayback() {
    const { events, frame } = this.#playback;
    this.#playback = null;
    cancelAnimationFrame(frame);
    events.onEnd?.();
  }
}
