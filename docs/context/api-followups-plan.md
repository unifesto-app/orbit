# API follow-ups from the Console (WEB19–27) and HQ app (HQ34–45) builds

25 Dec 2026. Nine API gaps the Console and HQ reviews found, built as four slices on the orbit-pm API track. Each slice is
one PR off main, built by the implementer, reviewed by Fable (money, locks or access in every slice), merged by hand
when `ci` is green. Nothing here is deployed by a session. Migration numbers are claimed at merge: rebase on
origin/main, delete the slice's own .sql/snapshot/journal entry, run `pnpm --filter @orbit/api db:generate` again.

| Slice | Key | Gaps | Migration | Clients |
|---|---|---|---|---|
| S1 Idempotency keys | API28 (+ API26) | 1, 2 | yes | HQ, Galaxy web, Console |
| S2 Hold recorded per ask | API29 | 3 | yes | Console |
| S3 Event cancel follow-ups | API30 | 4, 8, 9 | no | Console |
| S4 Staff and team access | API31 | 5, 6, 7 | no | Console, host app |

Order: S1, S3, S4, S2 (S2 after S1 merges: same files and both add a migration). One build at a time in one worktree.

## S1 (API28): a repeat of a money write answers the first one

Gaps 1 and 2, and API26 (the host's own ask, same code). A body field `key` (optional uuid, so older apps still work)
on `StaffRefund`, `NewPayout`, `AskPayout` and `NewBroadcast`. The client makes it once when the sheet or form opens
and sends the same one on every press of that form, so a press after a timeout is a repeat.

- Columns: `refunds.idem_key`, `payouts.idem_key`, `broadcasts.idem_key` (uuid, null). Partial unique indexes on
  (by, idem_key), (asked_by, idem_key), (created_by, idem_key) where idem_key is not null.
- A repeat is found by (actor, key) and answered with the first result as it is now, status 200, with nothing done
  again: no second refund, payout, audit row, email or Razorpay send. A key the actor used on other details (another
  payment or amount; another event, host or amount; any broadcast body) is a 409 `keyUsed`.
- Where the lookup goes: right after the route's locks and before any other check, so a press landing while the first
  is still in its transaction waits on the same locks and then finds it. Refund: after the payment's lock, before
  `notPaid`/`tooMuch` (a full refund has moved the payment to refundPending). Payouts: inside `askPayout`, after the
  host and event locks, before the pots are read. Broadcasts take no lock: look up, insert, and on a unique violation
  (`taken`) look up again. Every insert also catches `taken` the same way (a key reused at once on another payment or
  event takes other locks).
- A host ask makes one payout per event (B8). The key goes on the ask's first payout only (PayoutAsked.id); the ask's
  other payouts are the rows with the same asked_by, host and created_at. A repeat answers PayoutAsked from them.
- Clients: HQ (refund sheet, New payout sheet, broadcast form), Galaxy web (refund, payout, broadcast forms: a hidden
  key made when the form renders), Console Request payout. No new dependency: HQ has no `crypto.randomUUID`, so a v4
  uuid from `expo-crypto` if installed, else from `Math.random` with the version and variant bits set (the key is per
  actor, not a secret). The host app's ask sheet (#429 blocks a re-send there) is a follow-up.
- Tests: each route twice with one key (one row, one audit row, one send), a repeat during the first's transaction,
  `keyUsed`, and no key behaving as before.

## S2 (API29): what each ask held back for a charge, recorded

Gap 3. Today `heldPaise` (GET /hosts/:id/money) is the hold standing now. It stays after the asks it covered, so the
Console guesses which part is new for its "less ₹… for <event>" words (`newHold`, `chargedFor` in
console/src/money.ts). The hold is state, not a ledger: it is min(owed, cover) for the host (booksOf), and it stays
until the charge is earned back. So each ask records a snapshot, and what an ask newly held is the rise since the last
standing ask.

- Columns on the ask's first payout (as S1's key): `held_paise` int not null default 0, `held_for` uuid[] not null
  default '{}', `hold` jsonb null = { paise: H, owed: { [eventId]: paise } }.
- At each ask (staff or host, in `askPayout`, under its locks): H = min(owed, cover) and each charged event's owed
  (booksOf, extended to give owed per event; no `also`, so it matches GET money). H_prev and owed_prev are the `hold`
  of the host's latest payout that isn't cancelled and has one (none: 0 and {}). Then `held_paise` = max(0, H − H_prev)
  and `held_for` = the events whose owed rose, newest rise first.
- GET /hosts/:id/money adds `newHeldPaise` and `heldFor` (event ids): the same sum for an ask made now. `heldPaise`
  keeps its meaning (the host apps read it). HostPayout adds `heldPaise` and `heldFor`.
- Console: the hero line and the ask's confirm take `newHeldPaise`/`heldFor` (titles from `events`); payout rows say
  "less ₹… for <event>" from their own fields; `newHold`'s seen/last-ask guesses and `chargedFor`'s end-date order go.
  The by-event "Ready, less ₹…" spreads `newHeldPaise` over the free due events newest first, each up to what's held
  on it.
- Known limits, in the code as ponytail notes: payouts from before the migration have no snapshot, so the first ask
  after the deploy shows the whole standing hold once; if a hold falls (a charge earned back) and rises again between
  two asks, the words under-report. The amounts are always the API's.
- Tests: first ask after a charge records it; a second ask with no new charge records 0; a new charge between asks
  records only it; a cancelled ask doesn't count as the baseline; the GET preview equals what the ask then records.

## S3 (API30): event cancel follow-ups

- Gap 4. POST /events/:id/cancel-rest takes `dateIds` (optional, the ids of GET /events/:id/rest's dates) besides
  API27's totals. A different set (a date added or gone since the preview, free or not) is 409 `changed` with the
  current numbers, as the totals are. Console WEB26 sends them.
- Gap 8. Today the cancel's notices to holders (`tellHolders`) are written after the answer with no retry. Writing them
  inside the cancel's transaction was tried and refused in review: notify's inserts key-share each holder's user row
  after the event, the reverse of booking, settle and a holder's own cancel, so a normal cancel can deadlock. Instead
  the cancel writes one `notice_jobs` row per cancelled date (no user foreign key) in its transaction. The route runs
  it right after the commit, and the notice-jobs worker (its own 5 s loop, apart from deliveries) runs any not done (claimed as the refund poller claims, each
  holder in its own short transaction, the `key: eventId` dedupe making a re-run safe). Covers POST /events/:id/cancel,
  cancel-rest and Galaxy's cancel. Adds a migration.
- Gap 9. The rule stays as built: the date-move refund window closes at the earlier of 7 days after the change and the
  new start (no refund once the event has started). The Console's Edit words say "until it starts, for up to 7 days";
  the holder's email and app already give the date (`refundUntil`, `changeRefund.until`).
- Tests: cancel-rest with a date added after the preview is refused; holders' notices roll back with a refused cancel
  and are there after a committed one.

## S4 (API31): staff and team access

- Gap 5. Staff never act on a host they're on (`onHost`, the `ownHost` 403 payouts and accounts use): add it to PUT
  /galaxy/money/fees/:hostId, POST …/payouts/:id/cancel, …/refunds/:id/retry, /galaxy/bookings/:id/cancel,
  …/payments/:id/refund and /galaxy/slot-holds/:claimId/release. `ownHost` moves to roles/access.ts beside `onHost`.
- Gap 6. A host or event invite checks the person, not only the text typed: the account whose verified phone or email
  is the contact, and any seat it holds on the host (or event), counts as `onTeam`/`invited`.
- Gap 7. DELETE /hosts/:id/team/:seat and DELETE /events/:id/team/:seat take `?withdraw=1` from a Withdraw press. With
  it, a seat that has started (they accepted meanwhile) is refused 409 `accepted` ("They accepted while you were
  looking. They're on the team now.") and the end's update only touches a seat that hasn't started. Without it, a
  withdraw whose seat started meanwhile ends nothing (409 `notOpen`); a started seat is removed as before. Console and
  the host app's Team send it on Withdraw.
- Tests: each staff route refuses a staff member on the host; an Admin added by phone isn't invited by their email;
  withdraw after Accept is refused and leaves them on.

## Done

Every slice merged and DONE on the board. The deploy note lists the migrations (S1, S2) and says the clients' halves
ship with their own deploys and builds: Console and Galaxy web with the next web deploy, HQ and the host app with their
next store builds.
