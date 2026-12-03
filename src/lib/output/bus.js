export function createOutputBus() {
  const listeners = new Set();
  return {
    emit({ text, source }) {
      if (!text.trim()) return;
      for (const listener of [...listeners]) listener({ text, source });
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export const outputBus = createOutputBus();
