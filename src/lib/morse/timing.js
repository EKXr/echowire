import { DEFAULT_SETTINGS, TIMING } from './config.js';
import { decodeGroup } from './codec.js';
import { UnitEstimator } from './adaptive.js';

const realClock = {
  now: () => performance.now(),
  set: (callback, delay) => setTimeout(callback, delay),
  clear: timer => clearTimeout(timer),
};

export class TimingClassifier {
  #clock;
  #events;
  #settings;
  #estimator;
  #press = null;
  #gap = null;
  #timer;
  #pending = '';

  constructor({ clock = realClock, settings = DEFAULT_SETTINGS, events = {} } = {}) {
    this.#clock = clock;
    this.#events = events;
    this.#settings = settings;
    this.#estimator = new UnitEstimator(settings.unitMs);
  }

  get state() {
    if (this.#press) return 'KEY_DOWN';
    return this.#gap ? 'GAP' : 'IDLE';
  }

  get effectiveUnit() {
    return this.#settings.mode === 'adaptive' ? this.#estimator.unitMs : this.#settings.unitMs;
  }

  setSettings(settings) {
    if (settings.unitMs !== this.#settings.unitMs || settings.mode !== this.#settings.mode) {
      this.#estimator = new UnitEstimator(settings.unitMs);
    }
    this.#settings = settings;
  }

  pressStart(at = this.#clock.now()) {
    if (this.#press) return;
    this.#advance(at);
    this.#press = { at, unit: this.effectiveUnit, estimator: this.#estimator };
  }

  pressEnd(at = this.#clock.now(), accepted = true) {
    const press = this.#press;
    if (!press) return;
    this.#press = null;

    if (accepted) {
      const duration = at - press.at;
      const kind = duration < press.unit * TIMING.thresholdUnits ? 'dot' : 'dash';
      if (this.#settings.mode === 'adaptive' && press.estimator === this.#estimator) {
        this.#estimator.record(duration, kind);
      }
      this.#pending += kind === 'dot' ? '.' : '-';
      // Anchor both deadlines to the release and the unit used for this press.
      this.#gap = {
        letter: at + press.unit * TIMING.letterCommitUnits,
        word: at + press.unit * TIMING.wordCommitUnits,
      };
      this.#events.onElement?.(kind);
      this.#events.onPendingChange?.(this.#pending);
      this.#schedule();
    } else if (this.#timer === undefined) {
      // A deadline that elapsed during a possible bounce still uses its original time.
      this.#advance(at);
      this.#schedule();
    }
  }

  discardPending() {
    if (!this.#pending) return false;
    this.clear();
    return true;
  }

  clear() {
    this.#pending = '';
    this.#gap = null;
    this.#schedule();
    this.#events.onPendingChange?.('');
  }

  #advance(at) {
    if (!this.#gap) return;
    if (at >= this.#gap.letter) {
      this.#gap.letter = Infinity;
      if (this.#pending) {
        const group = this.#pending;
        const char = decodeGroup(group);
        this.#pending = '';
        if (this.#settings.mode === 'adaptive') this.#estimator.commitLetter();
        this.#events.onPendingChange?.('');
        this.#events.onLetter?.(char, group);
      }
    }
    if (at >= this.#gap.word) {
      this.#gap = null;
      this.#events.onWordBoundary?.();
    }
  }

  #schedule() {
    this.#clock.clear(this.#timer);
    this.#timer = undefined;
    if (this.#press || !this.#gap) return;

    const deadline = Math.min(this.#gap.letter, this.#gap.word);
    this.#timer = this.#clock.set(() => {
      this.#timer = undefined;
      if (this.#press) return;
      this.#advance(this.#clock.now());
      this.#schedule();
    }, Math.max(0, deadline - this.#clock.now()));
  }
}
