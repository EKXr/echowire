export class Composer {
  #text = '';
  #onChange;

  constructor({ onChange } = {}) {
    this.#onChange = onChange;
  }

  get text() {
    return this.#text;
  }

  #update(text) {
    if (text === this.#text) return;
    this.#text = text;
    this.#onChange?.(text);
  }

  append(char) {
    this.#update(this.#text + char);
  }

  appendSpace() {
    this.append(' ');
  }

  deleteLast() {
    this.#update(this.#text.slice(0, -1));
  }

  clear() {
    this.#update('');
  }
}

// Apply the same composition and output behavior in the workbench and logic tests.
export function applyScanItem(item, composer, bus, playText) {
  switch (item) {
    case 'SPACE': composer.appendSpace(); break;
    case 'DELETE': composer.deleteLast(); break;
    case 'CLEAR': composer.clear(); break;
    case 'PLAY':
      if (composer.text.trim()) playText?.(composer.text);
      break;
    case 'SEND':
      if (!composer.text.trim()) break;
      bus.emit({ text: composer.text, source: 'scan' });
      composer.clear();
      return 'DRAFT SENT TO THE WIRE STOP';
    default: composer.append(item);
  }
  return item;
}
