# EVENT21: the host sets the refund cut-off per event

Covers H13.4. Status: approved and built, 29 Dec 2026 (the choices below and Take 21, Event Partner canvas).

## Today

- A buyer can ask for a refund from their ticket until the event starts, once, if nobody on it is in.
- The host's Admins answer until the earlier of 24 hours before the start and 3 days after the ask, while the host is
  live or paused. Then Orbit decides (`hostUntil`, `decides` in `api/src/payments/refund-requests.ts`).
- Both are worked out on each read. Nothing is stored and no job runs, so only this one function changes.
- `RefundAsk.hostUntil` already carries the answer to Event Partner, Console, HQ, the email and the push, so those
  follow by themselves. Two places restate the rule and would go wrong: `whoDecides` in `app/src/tickets.ts` (24 hours
  written in) and `REFUND_RULE` in `console/src/event.ts`.

## Choices, with defaults

1. **What the host sets: when their own say ends.** Buyers can still ask until the start, and Orbit answers after the
   cut-off. Not a "no refunds after" date: that would take away a right buyers have today and need new Terms.
2. **Choices: 6 hours, 12 hours, 1 day, 2 days, 1 week before. Default 1 day**, for new and existing events, so nothing
   changes until a host picks. Nothing under 6 hours, so Orbit has time to answer before the start.
3. **It locks once a ticket is paid for or being paid for.** Every buyer keeps the rule they saw, and so does every open
   request, with no copy of the rule on each ticket. The same test as the event's end (`endLocked`), under the same event
   lock. Alternative: it can change any time and each ticket keeps its own; more code, and one event's buyers then have
   different rules. An event already on sale keeps 1 day.
4. **Admins only.** An Event lead sees it and can't change it: refund requests and money are the Admins'.

## What follows from those

- 3 days of silence stays, for every choice: the earlier of the two wins.
- A moved date: the cut-off counts from the new start. EVENT17's full refund doesn't change; nobody decides it.
- A cancel by the host or Orbit: doesn't change; everyone gets everything back and open requests close.
- Series: new dates and "Add dates" take the cut-off. "Edit the rest" sets it on each date, and refuses the whole edit,
  naming the date, if one has sold.
- A copied event takes the cut-off (its tickets start unsold, so it can change).
- A paused host still answers; a suspended host's requests go to Orbit at once, as now.
- Free events: the row is hidden until a ticket has a price.
- HQ staff see "until" as now, and can't change the cut-off.

## Where a buyer sees it before paying

- Web, Book, by the total: "Refunds: ask until it starts. Punchline decides until Fri 8 Jan, 9 PM, then Orbit does. The
  booking fee isn't refunded." The page has no refund line today because the API had no rule to show.
- App: the same line on the booking sheet, and in Terms & Conditions in place of "Refunds follow the host's policy."
  The "host cancels, money back in full" sentence stays.
- After buying: `whoDecides` in the app's refund sheet uses the event's cut-off.

## Terms

- heyorbit.in/terms says nothing about refunds, so it isn't wrong and doesn't have to change for this.
- The app's Terms & Conditions lines are marked in code as placeholders. The new line needs the owner's yes, and a lawyer
  should read it with the rest of them.
- The published Host agreement (v1, in HQ) isn't in the repo. The owner should check whether it names 24 hours; if so it
  needs a next version.
- Help's answer ("The host decides until their cut-off, then Orbit does") is already right.

## Build, after approval (one PR)

1. Contract: `REFUND_CUTOFFS = [6, 12, 24, 48, 168]` hours, the default, `hostUntil(createdAt, startsAt, hours)` moved
   here from the API, and the words. `refundCutoffHours` in `EditEvent`, and optional in `TeamEvent`, `EventCard` (ticket
   reads use it) and `PublicEvent`; absent means 24.
2. API: `events.refund_cutoff_hours integer not null default 24` with a check (number taken at merge); `hostUntil` in
   `asksWhere`, `answer` and the new-ask notice; the lock and the Admin check in `editOne`, only when the value changes;
   `pageOf` for copies and series. Tests: each choice, 3 days against the cut-off, the lock with an open order, a lead,
   the rest of a series, a copy, a moved date.
3. Event Partner: the row and sheet (Take 21). 4. Console: pills in Edit event, and `REFUND_RULE` from the event.
5. App and web: the buyer's words. `app/src/app/refund/[id].tsx` and `app/src/app/book/[slug].tsx` are being edited by
   APP23-24 (worktree `app10-12`): build on that once it lands.

Older builds: installed apps ignore the new field. An old Orbit app would name the wrong decider on an event whose
cut-off isn't 1 day (words only; the API decides). So release in this order: API and web, then the Orbit app, then the
control in Event Partner and Console.

## As built, after review

- **The lock's window.** An open, paid or refunded order locks the cut-off (and the event's end). So does one that failed
  or expired, for 24 hours from when it was made (`LATE_FOR`), as money landing late on it still makes a ticket. After that
  it unlocks, so one abandoned checkout doesn't hold an event for good.
- **The switch.** `REFUND_CUTOFF=on` in the API's environment shows the control in Event Partner and the Console. Off by
  default: the team's reads leave the cut-off out, which hides the row and the pills, and changing it answers 409
  `cutoffOff`. The rule, copies and what buyers read don't depend on it. Turn it on once the Orbit app that names the
  cut-off is in the stores, and leave it on once a host has used it.
- **Known gap.** An order already past its checks can land just after a change, so its buyer saw the cut-off before it.
  The way out is `/pay` carrying the cut-off the buyer saw, with a 409 when it differs.
