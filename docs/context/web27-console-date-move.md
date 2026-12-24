# WEB27: Console, change an event's date (H16.2), on EVENT17

**The date move itself shipped in WEB19 (#452).** Edit lets an Admin move a published event's day, hours or place. Save's step then says what holders get:
- "<n> tickets are sold. Holders are told, and can take a full refund for 7 days; Orbit's fee on those refunds comes from your earnings.";
- or "<n> tickets are sold. Holders are told."

WEB20 (#455) shows the fee in Money. There is no WEB27 board; H16.2's "tickets stay valid, holders told, refunds offered" is met.

**What's left** is WEB19's known gap (`console/src/edit.ts:222`, Fable's M1 on #452). The API counts the 2-hour window from `movedFrom` as well as from the current start, so small moves add up. The Event read has no `movedFrom`, so the Console's `changeOf` says "Holders are told." on a second small move that the API turns into a 7-day refund.

## API (small; no migration: `moved_from` exists since 0059)

- **contract/src/events.ts, `TeamEvent`:** add `movedFrom: z.string().datetime().nullable().default(null)`, declared like `startsAt`. Comment it "EVENT17: the start before a run of small moves; defaulted, as older APIs don't send it".
- **api/src/events/routes.ts `toTeamEvent`:** `movedFrom: iso(e.movedFrom)`.
  - Every read that builds a TeamEvent gets it: GET /events/:id, the writes that answer one, and galaxy.ts.
  - It is the host's own date, so it's fine to send everywhere TeamEvent goes. Check galaxy.ts:78, which strips `onlineLink` for holders: say whether `movedFrom` should go too. The default is that it stays: it's a public fact that the event moved.
- **API test:** after a published event with a paid booking is moved 90 minutes, GET /events/:id has `movedFrom` equal to the old start. After a second 90-minute move, it is unchanged and the refund opened. Use your own test DB: `orbit_console_test`, or a free `_s1`–`_s4` slot.
- Fix every TeamEvent fixture the type change breaks, across the repo: `console/src/edit.test.ts`, `events.test.ts`, `home.test.ts`, and any in `host/`, `galaxy/` or `web/`. **Run the whole-repo `pnpm typecheck`.** WEB19's CI broke on exactly this.

## Console

- **`changeOf(e, b)`** takes `movedFrom` in its Pick and mirrors api/src/events/rules.ts:42: `far = start && (s0 === null || s1 === null || |s1 − s0| > MOVE || |s1 − (movedFrom ?? s0)| > MOVE)`.
- Drop the `ponytail:` comment at edit.ts:222-223, and the "small moves that add up" caveat in `docs/context/web19-console-edit.md`'s amendment 2 (one line).
- **Tests (edit.test.ts):**
  - a second 90-minute move with `movedFrom` set 90 minutes back gives a refund;
  - a move back toward `movedFrom` within 2 hours gives no refund, as the API does;
  - `movedFrom` null is unchanged.
- **Differential probe:** WEB19's /private/tmp/claude-501/s/464416650175/scratchpad/fuzz.ts compared the Console's `changeOf` with the API's over 108,159 cases. Extend it with random `movedFrom` and run it: 0 differences.

## Done

- Whole-repo typecheck, the API tests for events, and the Console's four checks pass.
- **Browser,** local API on 4023 (restart it on this branch), as review-launch:
  - On a published event with sales (Rooftop Indie Night, 8 Jan 01:30), move the start 90 minutes and Save: the step says "Holders are told."
  - Move it 90 minutes more: the step says holders "can take a full refund for 7 days". Keep, which changes nothing.
  - Then put the start back to 01:30, and `moved_from` and `moved_at` back to their seed values by SQL.

## Owner calls (defaults taken)

1. **`movedFrom` reaches ticket holders' reads.** Default: yes, it's harmless.
2. **No "Moved from Fri 8 Jan" line on Overview.** It's not on any board; the default is to leave it out.

## Amendments, 25 Dec (after the build and Fable's review)

- **`movedFrom` after a refund.** A move that opens a refund resets `movedFrom` to the new start (routes.ts ~548), so the 7-day window and the next 2 hours count from there. It isn't "unchanged" after the second move; the API test asserts the reset.
- **Owner call 1 is moot.** The galaxy read (galaxy.ts:78) is staff-only, and `toTeamEvent` reaches Admins, the lead and staff, never ticket holders. `movedFrom` stays in all of them.
