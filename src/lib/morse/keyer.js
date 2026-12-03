import { TIMING } from './config.js';

export class PressInput {
  #active = null;

  constructor({ classifier, now = () => performance.now(), onDown, onUp }) {
    this.classifier = classifier;
    this.now = now;
    this.onDown = onDown;
    this.onUp = onUp;
  }

  start(source, repeated = false) {
    if (repeated || this.#active) return;
    const at = this.now();
    this.#active = { source, at };
    this.classifier.pressStart(at);
    this.onDown?.();
  }

  end(source) {
    if (this.#active?.source === source) this.forceEnd();
  }

  forceEnd() {
    if (!this.#active) return;
    const at = this.now();
    const accepted = at - this.#active.at >= TIMING.bounceMs;
    this.#active = null;
    this.onUp?.();
    this.classifier.pressEnd(at, accepted);
  }
}

export function bindKeyer(key, input) {
  const controller = new AbortController();
  const listen = (target, type, handler) => {
    target.addEventListener(type, handler, { signal: controller.signal });
  };
  const isSpace = event => event.code === 'Space' || event.key === ' ';
  const pointerSource = event => `pointer:${event.pointerId}`;
  const forceEnd = () => input.forceEnd();

  listen(window, 'keydown', event => {
    if (event.defaultPrevented || !isSpace(event) || event.isComposing ||
      event.altKey || event.ctrlKey || event.metaKey ||
      (event.target !== key && event.target.closest?.(
        'button, input, textarea, select, summary, a[href], [contenteditable], [role="button"]',
      ))) return;
    event.preventDefault();
    input.start('space', event.repeat);
  });
  listen(window, 'keyup', event => {
    if (isSpace(event)) input.end('space');
  });

  listen(key, 'pointerdown', event => {
    if (event.button !== 0) return;
    key.focus({ preventScroll: true });
    input.start(pointerSource(event));
  });
  for (const type of ['pointerup', 'pointercancel']) {
    listen(window, type, event => input.end(pointerSource(event)));
  }
  listen(key, 'pointerleave', event => input.end(pointerSource(event)));
  listen(window, 'pointermove', event => {
    // Touch pointers are implicitly captured and may never dispatch pointerleave.
    const bounds = key.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX >= bounds.right ||
        event.clientY < bounds.top || event.clientY >= bounds.bottom) {
      input.end(pointerSource(event));
    }
  });

  listen(key, 'blur', forceEnd);
  listen(window, 'blur', forceEnd);
  listen(window, 'pagehide', forceEnd);
  listen(document, 'visibilitychange', () => {
    if (document.hidden) forceEnd();
  });

  return () => {
    forceEnd();
    controller.abort();
  };
}
