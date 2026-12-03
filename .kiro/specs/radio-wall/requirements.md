# Requirements — The Wire (Public Message Wall)

Feature: an anonymous, no-signup message wall — the shared "radio channel" of EchoWire.
Owned modules: `src/lib/wire/`. UI: wire section of the single-page app (`index.html`).

> **Amended 2026-12-03 (owner decision): LOCAL-ONLY.** The networked design
> (Supabase tables, RLS, Realtime) is cut. The Wire ships as a fully local
> feature: messages live in the visitor's own browser storage, seed traffic is
> bundled with the app, and there are **zero external requests** — the same
> hard constraint as the rest of EchoWire. Requirements below are the local
> version; anything that presupposed a backend has been rewritten or removed,
> and the removal is stated rather than silent.

Requirements use EARS notation.

## 1. Identity

1.1. THE SYSTEM SHALL NOT require an account, password, or any sign-up to read or post.

1.2. WHEN a visitor first opens the Wire, THE SYSTEM SHALL assign an anonymous callsign-style nickname (for example `EW-7K2Q`) and store it locally.

1.3. THE SYSTEM SHALL allow the visitor to edit their nickname (maximum 24 characters) and SHALL persist the edited nickname locally across sessions.

## 2. Channels

2.1. THE SYSTEM SHALL provide exactly three fixed channels: `sos-practice` (SOS Practice), `daily-phrase` (Daily Phrase), and `open-wire` (Open Wire). Users SHALL NOT be able to create channels.

2.2. WHEN the visitor switches channels, THE SYSTEM SHALL show that channel's messages (the visitor's own posts plus the bundled seed traffic for that channel).

## 3. Posting

3.1. WHEN the visitor submits a message, THE SYSTEM SHALL store it locally with: channel, nickname, text body, the Morse encoding of the body (computed with the codec from the `morse-codec` spec), and a local timestamp.

3.2. THE SYSTEM SHALL accept message bodies of 1–280 characters after trimming; IF a body is empty or over the limit, THEN THE SYSTEM SHALL reject the submission locally with a telegraph-style explanation and SHALL NOT store it.

3.3. WHEN a composed message arrives on the shared output channel (from the keyer or the scanner), THE SYSTEM SHALL offer it as a pre-filled Wire post in the currently selected channel, still requiring an explicit post action by the user.

3.4. IF a post is rejected (filter or local rate limit), THEN THE SYSTEM SHALL show the reason in telegraph-style copy and SHALL keep the draft text so the user does not lose it.

3.5. THE SYSTEM SHALL persist the visitor's own messages in browser local storage so they survive reloads, and SHALL provide a way to clear them (the seed traffic is not deletable from the UI; it is part of the app bundle).

## 4. Display and playback

4.1. WHEN the Wire opens, THE SYSTEM SHALL show the 50 most recent messages of the selected channel, newest first, with a way to load older messages in batches of 50.

4.2. WHEN the visitor posts a message, THE SYSTEM SHALL prepend it to the visible list immediately without a page reload. (Local version: there is no cross-device realtime; other visitors' messages do not arrive. This replaces the original realtime requirement.)

4.3. THE SYSTEM SHALL display every message in both forms: the text body, and its Morse encoding rendered as dots and dashes.

4.4. WHEN the user activates a message's play control, THE SYSTEM SHALL play that message's Morse encoding as audio using the codec player, and SHALL visually track progress through the message.

## 5. Moderation: keyword filter

5.1. WHEN a message is submitted, THE SYSTEM SHALL check the body and nickname against the blocklist before the message becomes visible, normalizing case, repeated letters, and common leetspeak substitutions before matching.

5.2. IF a submission matches the blocklist, THEN THE SYSTEM SHALL reject it (the message is never stored) and inform the user with telegraph-style copy that does not quote the blocked term.

5.3. (Local version) THE SYSTEM SHALL enforce the filter in the client only; there is no backend. The blocklist ships as data in the app bundle (`src/lib/wire/blocklist.js`), editable without changing logic.

## 6. Moderation: local rate limiting

6.1. THE SYSTEM SHALL generate a random client token on first visit and store it locally (kept for parity with the original design; in the local version it only drives the local throttle).

6.2. THE SYSTEM SHALL reject posts made within 10 seconds of the visitor's previous post, and posts beyond 30 per rolling hour, enforced locally; IF a post is rate-limited, THEN THE SYSTEM SHALL tell the user how long to wait before posting again.

## 7. Seed traffic

7.1. THE SYSTEM SHALL ship with a bundled seed set of realistic telegraph-style messages across all three channels, so a first-time visitor never lands on an empty wall.

7.2. Every seed message SHALL carry a nickname with the reserved prefix `SEED-`, SHALL have a timestamp staggered over the hours preceding first use, and SHALL pass the same keyword filter as user posts (guardrails per `.kiro/hooks/demo-seed-traffic.json`).

7.3. Seed messages SHALL be visually indistinguishable in format from user messages except for the `SEED-` nickname prefix.
