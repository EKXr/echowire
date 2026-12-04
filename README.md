# EchoWire

EchoWire revives the telegraph and Morse code as a modern web application: a working communication channel for people and situations where a keyboard, a touchscreen, or a network connection is too much to ask for.

**Live demo:** https://ekxr.github.io/echowire/ — no install, no account, no server. Open it and start keying.

## The problem

Two groups still need a lowest-bandwidth human interface, and mainstream software serves neither:

- **People who can operate only a single switch.** For users with severe motor impairments (for example ALS), one reliable binary input — a key, a button, a tap — may be the only available channel. Morse code turns that one channel into full text.
- **People in degraded conditions.** Morse code survives in emergency communication precisely because it works at extremely low bandwidth and can be sent or received by ear. When data networks fail, a tone and a timing pattern still get through.

## Features

- **Morse keyer** — Key with a mouse, touch, or the spacebar. Read decoded letters as you key, translate typed text to Morse, and play either result. Use fixed or adaptive timing.
- **Single-switch scan** — Compose, edit, and play text using Space, Enter, or a tap. Choose grouped or linear scanning, adjust the interval, and control the scan sounds independently of Morse audio.
- **The Wire** — Read bundled example messages and save your own posts in SOS Practice, Daily Phrase, or Open Wire. Each post shows text and Morse and offers playback. The keyer and scanner can fill the Wire draft. Select **POST** to save it in this browser.

EchoWire is a static app with zero dependencies. It uses JavaScript ES modules, the Web Audio API, and browser local storage. The Wire is local to the current browser and does not require an account, server, or Supabase.

## How Kiro was used

This project was built spec-first with Kiro:

- **Specs** (`.kiro/specs/`) — Three features, each with EARS-format requirements, a design document, and a task list: `morse-codec`, `switch-scan-input`, `radio-wall`. Timing parameters for Morse decoding are pinned in the codec spec, not left to taste.
- **Steering** (`.kiro/steering/`) — Product, tech, and structure documents fix the non-negotiables: telegraph-style copy, accessibility rules, stack conventions, and the requirement that the codec carry property-based tests.
- **Property-based testing** — The codec is verified by generated tests: encode/decode round-trip identity, and decodability under ±30% timing noise.
- **Agent hooks** (`.kiro/hooks/`) — Documented automations: run the matching property tests when a spec is saved, and generate demo seed traffic for the Wire before a presentation build.

## Running locally

Open `index.html` in a modern browser. To rebuild the embedded JavaScript after changing a source module and run the tests, use Node.js (tested with version 24).

```bash
npm run build
npm test
```

No package installation or environment configuration is required. Keep `src/ui/keyer.css` beside the page at its existing relative path when serving the static files.

## License

MIT — see [LICENSE](LICENSE).
