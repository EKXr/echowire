# Design — The Wire (Public Message Wall)

> **Amended 2026-12-03 (owner decision): LOCAL-ONLY.** The Supabase data model,
> RLS policies, backend trigger, and Realtime subscription from the original
> design are cut. The Wire is a purely local feature of the static app: zero
> external requests, zero runtime dependencies — the same constraint as the
> codec, keyer, and scanner. What follows is the local design.

## Storage model (browser localStorage)

Storage keys under the `echowire.` namespace:

- `echowire.wire.identity` — `{ nickname, clientToken }`, created on first visit.
- `echowire.wire.messages` — array of the visitor's own message records:
  `{ id, channel, nickname, body, morse, createdAt }` (ISO string), newest last
  in storage; display order is derived (newest first).
- `echowire.wire.state` — the first-open seed anchor and recent throttle
  timestamps carried across a clear. A clear removes all message records.
  Only IDs and timestamps from the current throttle window are carried forward.

The bundled seed set is NOT stored: it lives in code (`src/lib/wire/seeds.js`)
as records with the same shape plus relative hour offsets; at render time each
seed's `createdAt` is anchored to the visitor's first-open time minus its
offset, so the wall always looks like it has been alive for hours. Seeds are
merged with stored messages, de-duplicated by `id`, and sorted newest first.

- `morse` is computed with the shared codec at post time and stored, so readers
  never re-encode and the stored pair (body, morse) can be audited against the
  codec. Display uses the stored value. (Same rule as the original design.)
- `clientToken` is never rendered in the UI; in the local version it only
  drives the local throttle.

## Client modules (`src/lib/wire/`)

| Module | Responsibility |
|---|---|
| `nickname.js` | Callsign generation, edit validation (≤ 24 chars), local persistence, client token generation/persistence. |
| `filter.js` | Blocklist normalization and matching (lowercase; collapse 3+ repeated letters to 1; map common leetspeak digits/symbols to letters), shared by posting and seed validation. |
| `blocklist.js` | The blocklist as data: a small initial term list, exported as a frozen array. |
| `seeds.js` | The bundled seed set: per-channel messages with `SEED-` nicknames and staggered hour offsets; every body passes `filter.js` (enforced by a unit test). |
| `store.js` | localStorage load/save of own messages, merge with seeds, channel filtering, newest-first ordering, 50-at-a-time pagination, clear-own-messages. |
| `post.js` | Post flow: local validation (length, filter pre-check, 10-second / 30-per-hour local throttle), Morse encoding via the codec, error mapping to telegraph-style copy, draft preservation on failure. |

## Posting flow

1. User composes (typed directly, or pre-filled from the shared output channel
   per requirements 3.3) and explicitly presses POST.
2. `post.js` validates locally: length, filter pre-check, local throttle.
   Failures stop here with telegraph-style copy and keep the draft.
3. On success the record is appended to local storage and prepended to the
   visible list immediately (requirements 4.2). No network is involved, so
   there is no degraded/realtime state to indicate.

## Seed data

The seed set replaces the original Hook 2 database insertion. The hook
definition (`.kiro/hooks/demo-seed-traffic.json`) and its steering fallback
(`.kiro/steering/demo-seed-traffic.md`) now describe regenerating or extending
`seeds.js` under the same guardrails: `SEED-` nickname prefix, staggered
timestamps, keyword filter applied, seed set removable in one edit after the
competition judging period.
