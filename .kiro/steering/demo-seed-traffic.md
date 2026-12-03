# Steering fallback — demo seed traffic (Hook 2)

This file is the steering fallback for Hook 2 (`.kiro/hooks/demo-seed-traffic.json`).
If the Hooks panel does not surface the hand-written Manual hook, invoke the
same behavior by asking Kiro in chat: "run the demo seed traffic instructions
in .kiro/steering/demo-seed-traffic.md". The instructions below mirror the hook
definition exactly; if the two ever disagree, the hook JSON wins and this file
should be re-synced.

---

Generate demo seed traffic for the EchoWire Wire and write it into the
project's bundled seed module `src/lib/wire/seeds.js`. This is
manual-invocation only: run it solely when a human explicitly invokes it
before recording the demo video or producing a presentation build. Never run
it on a file save, on a schedule, or as a side effect of any other task.

What to generate:
- A seed set of realistic, short, telegraph-style Wire messages spread across
  all three channels: SOS Practice, Daily Phrase, and Open Wire.
- Use callsign-style anonymous nicknames, and give every seeded message a
  nickname with the reserved prefix `SEED-` so the whole seed set can be
  identified and deleted in one edit after the presentation.
- Keep messages brief. Mix plain text with messages whose Morse playback is
  interesting to hear (for example SOS drills and the daily phrase).
- Stagger the message timestamps (hour offsets) over the preceding hours so
  the wall does not look staged at a single instant.

Guardrails (all mandatory):
- Seed only into EchoWire's own `src/lib/wire/seeds.js`. Before writing
  anything, verify the target is the EchoWire project; if it is not, refuse
  to run and report why.
- Pass every seeded message through the same keyword filter applied to user
  posts; drop anything the filter would reject.
- Do not modify, delete, or overwrite any non-seed content.
- After the competition judging period, if the wall is kept online, delete
  the seed set (all entries whose nickname carries the `SEED-` prefix).
