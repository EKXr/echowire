import { clamp, TIMING } from './config.js';

export class UnitEstimator {
  #window = [];

  constructor(unitMs) {
    this.unitMs = unitMs;
  }

  record(duration, kind) {
    this.#window.push({ duration, kind });
    if (this.#window.length > TIMING.adaptiveWindow) this.#window.shift();
  }

  commitLetter() {
    const dots = this.#window.filter(item => item.kind === 'dot')
      .map(item => item.duration).sort((a, b) => a - b);
    if (dots.length < TIMING.adaptiveMinDots) return this.unitMs;

    const middle = Math.floor(dots.length / 2);
    const median = (dots[middle] + dots[Math.floor((dots.length - 1) / 2)]) / 2;
    const step = this.unitMs * TIMING.adaptiveStep;
    this.unitMs = clamp(
      clamp(median, this.unitMs - step, this.unitMs + step),
      TIMING.minUnitMs,
      TIMING.maxUnitMs,
    );
    return this.unitMs;
  }
}
