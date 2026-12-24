# EVENT17 (move a date), API27 (cancel takes what the host saw), EVENT16 (series): API plan

Written 24 Dec 2026. PM tasks EVENT17 (H16, H16.1), API27, EVENT16 (B14, H6, H6.1, H6.2). API and contract only:
the Console halves are WEB27 (EVENT17) and WEB26 (EVENT16); the Event Partner screens go to a later session.
Build order: EVENT17 → API27 → EVENT16, one PR each, Fable review, merged by hand when green. Never deployed here.
Migration numbers are claimed at merge (next free on origin/main), never before.

## Rules this follows (owner's flow docs)
- Money flow, Refunds: "The buyer asks within 7 days of the date moving by more than 2 hours or a new venue, before
  the event starts and before checking in | No one: automatic | Everything, fee included, as for a cancellation".
- Booking flow: a changed date or place tells every holder, with a one-tap refund. Notifications: Must, "Date, time or
  place changed", deduped by the change (a second change still goes).
- Hosts flow: each series date is its own event (own link, tickets, check-in); copied: ticket types with sale windows
  moved to the date, page, pictures, acts, team. Cancel one date or every later one; refunds as a cancel; past dates stay.
- Plan F42 B14: a draft carries a repeat, weekly or monthly, until a date or for 2 to 52 dates; publish makes the first
  12, each its own event; "add more" makes the next; monthly keeps the day, or the month's last day. H6.1: no 13th.
- B50 (API2): a cancel refunds everything and the host bears Orbit's buyer fee and commission on it (`cancelCharge`).

## Owner calls taken as defaults (the owner can still change them)
1. A refund after a date move charges the host Orbit's buyer fee and commission on it, as a cancel does (B50). The
   doc says "as for a cancellation"; B50 is today's cancel rule. Razorpay's own cost stays Orbit's (decision 6).
2. A series has at most 12 upcoming dates. Publish makes up to 12; "Add dates" tops it back up to 12, within the
   rule's end (its count or until date). That squares "a 13th is refused" with "the host adds more".
3. "Edit the rest" is this date and every later date of the series that hasn't ended and isn't cancelled, booked or
   not. A new start or end moves each of them by the same amount; booked ones get the change notice and refund window.
   There is no "detached" state: a date edited alone still takes a later "edit the rest".
4. Docs are silent, so: a second qualifying move restarts the 7 days, for orders made before it; no limit on moves;
   exactly 2 hours is not "more than 2 hours"; a change of the end alone tells holders but opens no refund.
5. A draft asking an Orbit venue (B51) can't carry a repeat, and one with a repeat can't ask: a venue holds one date's
   hours. Corrected 24 Dec: venue asks are drafts only, so a series can't use an Orbit venue at all; a host who needs
   one makes single events. (The first wording, "publish the first date, then ask for each", can't be done.)
6. Changing the rule of a published series isn't built (no take draws it), so `seriesDateKept` stays unsent.

## EVENT17: move a date

Data: `events.moved_at timestamptz null`, the last time the event's start moved by more than 2 hours or its place
changed (venue name or address text differs, or a place was added or removed). One migration.

Pure rule in `events/rules.ts`, `changeOf(cur, set)` → `{ told, refund }`, for a published event only:
- `told`: startsAt, endsAt or the place (venue/address) changed.
- `refund`: |new start − old start| > 2 h (MOVE = 2 * HOUR), or the venue or address text changed / place added or
  removed. Coordinates or placeId alone are no new venue.

`PATCH /events/:id` (existing roles and refusals stand: API1's lead `adminOnly` on an on-sale event's day or hours,
`venueHeld`, `endLocked`, `ended`): when `refund`, it also writes `movedAt = now`. After the commit, when `told`,
`tellChanged` tells every holder of a confirmed booking `eventChanged` in the background (as `tellHolders`):
- data `{ eventId, title, hostName, startsAt, was (the old start), venue (the new place's name, or null), refundUntil }`;
  `refundUntil` = min(movedAt + 7 days, new start), only when this change opened a refund.
- key `changed:<eventId>:<updatedAt ms>`, so every change goes once.
- wording (notification-emails.ts WORDS + VARS samples): subject "{title} has changed"; line "Now {day}, {time}{ at
  venue}." plus, with refundUntil, " Can't make it? Get a full refund in the app until {day}." Catalog test updated.

`POST /me/tickets/:id/change-refund` (no body), the holder's own ticket. Open while all hold, else a 409 in words:
event published (`notNow`); `movedAt` set (`noChange`); now < movedAt + 7 days (`refundClosed`, "…ended on {day}");
now < startsAt (`started`); booking confirmed (`notNow`); admitted 0 (`checkedIn`); its payment paid with a Razorpay
payment (`notPaid`); the order made before the move, `payment.createdAt < movedAt` (`bookedAfter`: they chose the new
date; an order in flight during the move counts as before); something left to send (`nothingBack`). 503 `paymentsOff`
with no Razorpay. Answers `ChangeRefunded` { amountPaise } (the app re-reads the ticket).

Money (written by this session, not the implementer):
- amount = `p.amountPaise − askedBack(p)`: everything left, fee included, as `refundPaid` sends on a cancel.
- charge = `cancelCharge([p], await refundsOf(tx, [p.id]))`, read before the refund row: Orbit's fee and commission
  on what goes back, never more than the sale had. Added to the event: `cancelChargePaise = cancelChargePaise + charge`.
  `tally` already takes `chargePaise` off the event's earnings and `booksOf` counts it as owed, so payouts, held and
  owes need no change. The contract's `chargePaise` notes widen to "refunds the host caused: its cancel (B50) and
  change refunds (EVENT17)". Console/Event Partner show the line whenever it's above 0, not only when cancelled.
- `cancelling()` must add too: `cancelChargePaise: cur.cancelChargePaise + charge` (it only charges still-paid
  payments, so a change-refunded sale is never charged twice). The stats preview stays right: earningsAfter =
  earnings − back holds with the sum.
- booking → `cancelled` (link null), payment → `refundPending`, refund row kind `auto`, reason "The date or place
  changed", sent after the commit (`sendRefund(…, first = true)`; the poller retries). An open refund ask on the
  ticket closes with it (askStatus reads a cancelled booking as closed).
- the buyer hears `refundApproved` {eventId, title, amountPaise} (key `changeRefund:<bookingId>`), then `refundSent`.

Worked examples (one ₹1,000 ticket):
- 3+2 fee on top: paid 103000 (price 100000, fee 3000, commission 2000). Refund 103000. Host earnings on it 98000 → 0;
  charge = min(3000 + 2000, 103000 − 98000) = 5000. Host net −5000, as on a cancel.
- 5+0 fee included: fee 100000 × 500 / 10500 = 4762, commission 0, paid 100000. Refund 100000. Earnings 95238 → 0;
  charge = min(4762, 100000 − 95238) = 4762.
- A staff part refund of 20000 first (3+2): it handed back 400 commission, so earnings before are 100000 − 1600 −
  20000 = 78400 → 0; back 83000; charge = min(5000, 83000 − 78400) = 4600 (the 400 already went back with it).

Locks (as the refund ask's POST, then the payment): the person (`mine`), the event FOR UPDATE (read the booking's
event unlocked first; serialises change refunds on one event for the charge update and waits for a cancel, which takes
the event first), the booking, then the payment. A cancel landing first leaves the booking `cancelledByHost` → 409.
ponytail: settle locks payment → person, so a paid-twice webhook for this very payment can deadlock with this
(40P01, a 500; tapping again works), as the refund ask's answer already notes.

Ticket contract: `Ticket.changeRefund: { until: Iso; amountPaise: number } | null`, set when the route would accept
now (bookings.ts `tickets()`: the event's movedAt and start, the booking's payment and askedBack).

Reminders: `announcements.ts` keys eventTomorrow/eventStartingSoon by event id, so a moved event loses its new
reminder. Key them `<eventId>:<startsAt ms>`. (A deploy inside a reminder's window may send that one reminder twice.)

Payouts: open 3 days after the scheduled end (computed from endsAt), so a later end moves them; `endLocked` stops an
earlier end once anyone paid; a host can't ask before end + 3 days, when the date is locked. A staff early payout then
change refunds: as any refund after a payout, only the charge is owed (booksOf).

Tests (orbit_event17_test): changeOf edges (2 h exactly no, 2 h 1 min yes, earlier and later, end only, venue text,
coordinates only, place removed); PATCH tells holders once per change with refundUntil only on a qualifying move, a
draft tells nobody; change refund: fee on top and included amounts and charge, part refund first, order before vs
after movedAt, day 7 edge (open at movedAt + 7d − 1 ms, closed at + 7d), after the start, checked in, already
refunded, free ticket, twice (second 409), then a cancel charges only the rest (charge column sums); cancel vs change
refund racing on one event (one wins, no double refund, charge sums); reminder re-sent after a move.

## API27: the cancel takes what the host saw

`CancelEvent` gains optional `backPaise` and `chargePaise` (ints ≥ 0; old apps send neither and cancel as today).
`cancelling()` works out back (Σ amount − askedBack over paid payments, refundPaid's sum) and the charge before writing;
when either was sent and differs it refuses: 409 `changed` "Sales or refunds changed since you looked. Check the new
amounts and cancel again." with `{ backPaise, chargePaise }`. Galaxy's cancel takes the same. Tests: match cancels,
a sale or a refund in between → 409 with the new numbers, nothing written.

## EVENT16: series

Data (one migration): table `event_series` (id, host_id → hosts, every 'week' | 'month', until timestamptz null,
count int null, check exactly one of until/count, count 2–52, created_by → users, created_at, updated_at);
`events.series_id` (→ event_series, null) and `events.series_index` int null, unique (series_id, series_index),
index on series_id.

Contract: `Repeat = { every: "week" | "month", until?: Iso, count?: 2..52 }` (exactly one). `Series = { id, every,
until, count, index }`. `TeamEvent.series` and `EventRow.series`: Series | null. `EventCard.series: { every } | null`
(Discover's tag). Pure `datesOf(start, end, repeat, from, n)` (week: +7k days; month: same day of month in India time,
clamped to the month's last day, same time and length) and `repeatLabel(every, startsAt)` ("Every Friday", "Every
month on the 5th", "Every month on the last day"), with tests: month ends (31 Jan → 28/29 Feb → 31 Mar), leap year,
until on a date's own start, 12 cap.

Routes:
- `PUT /events/:id/repeat` {Repeat} / `DELETE /events/:id/repeat`: Admins, drafts only (`notDraft`); needs the draft's
  start and end (`needsDate`); refused while it has a live venue ask (`venueRepeat`); the rule must give at least 2
  dates (`oneDate`). Writes or removes the draft's series row. `PUT /events/:id/venue-ask` refuses a draft with a repeat.
- Publish of a draft with a series: one transaction, all or nothing. The draft is date 0; dates 1…n−1 (n = min(12,
  the rule's dates)) are new published events: fresh slug, series_id/index, dates moved, the page, ticket types with
  sale windows moved by the same amount, acts, and the draft's started event seats (team_roles with event_id).
  Pictures copied per date before the transaction (`copyFile`, as copy does) and dropped again on any refusal or throw.
  A slug clash retries the whole publish. Followers told once, for date 0. Copying shares one helper with POST
  /events/:id/copy (the one piece both need).
- `POST /series/:id/more`: Admins; adds dates after the last one so at most 12 are upcoming (not ended, not cancelled),
  within the rule's end, copying from the latest date; 409 `noMore` when none fit. Each act host's Admins hear
  `seriesDatesAdded` {eventId, title, hostName}. Answers the new EventRows.
- Edit one date: `PATCH /events/:id` as today (EVENT17's notices and refund window apply).
- `PATCH /events/:id/rest` {EditEvent without slug}: same roles as PATCH; one transaction over this date and every
  later date of its series not ended and not cancelled, each through PATCH's own checks (its body moves into one
  function both call), locked in (startsAt, id) order after the host's shared lock. startsAt/endsAt move each later
  date by this date's delta. All or nothing: a date that refuses refuses the edit, naming its day. Each changed
  published date tells its holders (EVENT17). Answers the changed TeamEvents.
- `GET /events/:id/rest`: Admins; the dates "the rest" covers, each `{ id, startsAt, tickets, backPaise, chargePaise }`,
  and the totals: Cancel rest's preview (as stats.paid).
- `POST /events/:id/cancel-rest` {reason, backPaise?, chargePaise?}: Admins; this date and every later published, not
  ended date, each through `cancelling()` (full refunds and the B50 charge per date), locked in (startsAt, id) order
  after the host; API27's check on the totals; holders told per date; refunds sent after the commit.
- Discover lists, search and the host page show only the next upcoming date of each series (public.ts); one date's
  own link still opens it.

Tests (orbit_event16_test): repeat rules and refusals; publish makes 12 of 52 with moved dates and sale windows, copies
tickets/acts/seats/pictures; a publish failing part-way (a slug clash forced twice, a throw) leaves no events, no
tickets and no picture files; more tops up to 12 and stops at the rule's end; edit the rest moves later dates and tells
holders, skips ended ones, refuses whole on one refusal; cancel the rest refunds and charges each date, leaves past
dates, 409 on changed totals; Discover shows one date per series.

## What the apps need
- WEB27 / Event Partner (EVENT17): PATCH as today; tell the host before saving a move over 2 h or a new place that
  holders get 7 days to take a full refund, charged to the host as on a cancel; show `chargePaise` above 0 on any event.
  People app: `Ticket.changeRefund` → "Get ₹… back" → POST /me/tickets/:id/change-refund; inbox kind eventChanged.
- WEB26 / Event Partner (EVENT16): PUT/DELETE repeat on Edit (drafts), publish answers date 0; rows carry `series`
  ("Every Friday" from repeatLabel); Add dates; edit "this date / the rest"; Cancel "this date / the rest" with
  GET /events/:id/rest as its preview. Cancel sends backPaise/chargePaise (API27).
