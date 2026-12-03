import { SCAN_ROWS, flatSequence } from './layout.js';
import { DEFAULT_SCAN_SETTINGS } from './settings.js';

const scanClock = {
  now: () => performance.now(),
  set: (callback, delay) => setTimeout(callback, delay),
  clear: timer => clearTimeout(timer),
};
const linearItems = flatSequence();

export class ScanController {
  #clock;
  #getSettings;
  #events;
  #state = 'IDLE';
  #mode = 'grouped';
  #rowIndex = null;
  #itemIndex = null;
  #cyclesCompleted = 0;
  #timer;

  constructor({ clock = scanClock, getSettings = () => DEFAULT_SCAN_SETTINGS,
    onApply, onChange, onHighlight } = {}) {
    this.#clock = clock;
    this.#getSettings = getSettings;
    this.#events = { onApply, onChange, onHighlight };
    this.#readMode();
  }

  get snapshot() {
    const rowIndex = this.#rowIndex;
    const itemIndex = this.#itemIndex;
    const items = this.#mode === 'linear' ? linearItems : SCAN_ROWS[rowIndex];
    return {
      state: this.#state,
      mode: this.#mode,
      rowIndex,
      itemIndex,
      highlightedItem: items?.[itemIndex] ?? null,
      cyclesCompleted: this.#cyclesCompleted,
    };
  }

  #readMode() {
    this.#mode = this.#getSettings().linear ? 'linear' : 'grouped';
  }

  #startRowScan() {
    this.#state = 'ROW_SCAN';
    this.#rowIndex = this.#mode === 'grouped' ? 0 : null;
    this.#itemIndex = this.#mode === 'linear' ? 0 : null;
    this.#cyclesCompleted = 0;
  }

  reset() {
    const previous = this.snapshot;
    this.#readMode();
    this.#state = 'IDLE';
    this.#rowIndex = this.#itemIndex = null;
    this.#cyclesCompleted = 0;
    this.#publish(previous);
  }

  switchPress() {
    const previous = this.snapshot;
    if (this.#state === 'IDLE' || this.#state === 'PAUSED') {
      this.#readMode();
      this.#startRowScan();
    } else if (this.#mode === 'grouped' && this.#state === 'ROW_SCAN') {
      this.#state = 'ITEM_SCAN';
      this.#itemIndex = 0;
      this.#cyclesCompleted = 0;
    } else {
      if (this.#mode === 'grouped') this.#startRowScan();
      this.#cyclesCompleted = 0;
      this.#events.onApply?.(previous.highlightedItem);
      this.#publish(previous, { afterSelection: true });
      return;
    }
    this.#publish(previous);
  }

  #tick() {
    const previous = this.snapshot;
    if (this.#state === 'ITEM_SCAN') {
      this.#itemIndex++;
      if (this.#itemIndex === SCAN_ROWS[this.#rowIndex].length) this.#startRowScan();
    } else if (this.#mode === 'linear') {
      this.#itemIndex = (this.#itemIndex + 1) % linearItems.length;
      if (this.#itemIndex === 0) this.#completeCycle();
    } else {
      this.#rowIndex = (this.#rowIndex + 1) % SCAN_ROWS.length;
      if (this.#rowIndex === 0) this.#completeCycle();
    }
    this.#publish(previous);
  }

  #completeCycle() {
    if (++this.#cyclesCompleted < 3) return;
    this.#state = 'PAUSED';
    this.#rowIndex = this.#itemIndex = null;
  }

  #publish(previous, { afterSelection = false } = {}) {
    if (this.#timer !== undefined) this.#clock.clear(this.#timer);
    this.#timer = undefined;
    const snapshot = this.snapshot;
    if (this.#state === 'ROW_SCAN' || this.#state === 'ITEM_SCAN') {
      this.#timer = this.#clock.set(() => this.#tick(), this.#getSettings().intervalMs);
    }
    this.#events.onChange?.(snapshot);
    const hasHighlight = snapshot.rowIndex !== null || snapshot.itemIndex !== null;
    if (hasHighlight &&
      (snapshot.rowIndex !== previous.rowIndex || snapshot.itemIndex !== previous.itemIndex)) {
      this.#events.onHighlight?.(snapshot, { afterSelection });
    }
  }
}
