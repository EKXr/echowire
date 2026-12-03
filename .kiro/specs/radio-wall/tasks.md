# Tasks — The Wire (Public Message Wall)

> Amended 2026-12-03: local-only version (owner decision). The original
> Supabase schema / RLS / trigger / realtime tasks are deleted, not deferred.
> Execute in order. Requirements references are to this spec's
> `requirements.md` (local version).

- [x] 1. Filter and blocklist
  - [x] 1.1 Implement `src/lib/wire/blocklist.js`: the initial term list as a frozen data array. (Req 5.3)
  - [x] 1.2 Implement `src/lib/wire/filter.js`: normalization (lowercase, collapse 3+ repeated letters to 1, leetspeak mapping) and substring matching for body and nickname. (Req 5.1, 5.2)
  - [x] 1.3 Unit tests: blocked term in plain, repeated-letter, and leetspeak forms is rejected; a normal message passes; nickname is checked too. (Req 5)

- [x] 2. Identity
  - [x] 2.1 Implement `src/lib/wire/nickname.js`: callsign-style nickname generation, local persistence, editing with the 24-character limit. (Req 1.2, 1.3)
  - [x] 2.2 Generate and persist the anonymous `client_token` on first visit. (Req 6.1)

- [x] 3. Seed set
  - [x] 3.1 Implement `src/lib/wire/seeds.js`: realistic telegraph-style seed messages across all three channels, `SEED-` nickname prefix, staggered hour offsets, a mix of plain text and Morse-interesting content (SOS drills, the daily phrase). (Req 7.1, 7.2)
  - [x] 3.2 Unit test: every seed body and nickname passes the keyword filter; every seed nickname carries the `SEED-` prefix; all three channels have seeds. (Req 7.2)

- [x] 4. Store
  - [x] 4.1 Implement `src/lib/wire/store.js`: localStorage load/save of own messages, merge with seeds (de-duplicated by id), channel filtering, newest-first order, pagination in batches of 50, clear-own-messages. (Req 3.5, 4.1)
  - [x] 4.2 Unit tests with a fake localStorage: save/load round-trip; seeds merge without duplication; pagination returns older batches in order; clearing removes only own messages. (Req 3.5, 4.1)

- [x] 5. Posting
  - [x] 5.1 Implement `src/lib/wire/post.js`: local length validation, filter pre-check, local throttle (10 s between posts, 30 per rolling hour, with wait-time reporting), Morse encoding via the codec, error mapping to telegraph-style copy, draft preserved on any failure. (Req 3.1–3.4, 6.2, 6.3)
  - [x] 5.2 Unit tests: empty/over-limit rejected; filtered post rejected with draft kept; second post within 10 s rejected with a wait time; a valid post is stored with its Morse encoding. (Req 3, 6)
  - [x] 5.3 Subscribe to the shared output channel: a composed keyer/scanner message pre-fills the composer in the current channel, posting still requires the explicit POST action. (Req 3.3)

- [x] 6. Wire page integration
  - [x] 6.1 Build the wire section of the page: channel tabs, message list showing text and Morse for every message, per-message play control with progress via the codec player, composer with character count, nickname editor, load-older control, clear-my-messages control. (Req 2, 4.1, 4.3, 4.4)
  - [x] 6.2 Accessibility pass: channel tabs and play controls fully keyboard-operable with accessible names; new own posts announced politely without stealing focus; no color-only distinction between channels or states. (Product steering non-negotiables)
