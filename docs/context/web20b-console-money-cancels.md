# WEB20 follow-up: Money's cancel states (plan F42, Take 20)

The cancel states WEB20 left until B50: Money.dc.html with `cancel` = "ready covers it" / "you owe" and `by` = you /
Orbit, and the boards MoneyCancelCovered.dc.html and MoneyCancelOwes.dc.html (docs/context/artifacts/console-canvas/indigo/project
in the main checkout). Since EVENT17 (#447) the same charge also comes from the full refunds a date or place move opens,
so the words name refunds the host caused, not only cancels. Same key (WEB20), no new task.

## What the API sends (GET /hosts/:id/money, contract/src/money.ts)

- Each event's `chargePaise`: Orbit's buyer fee and commission on the refunds its host caused (its cancel, B50, and
  EVENT17's change refunds). Its `earningsPaise` already has it taken off, so a cancelled event's earnings are below 0.
  `cancelledAs`: "host" or "orbit" (null when not cancelled).
- `heldPaise`: what came off money the host could ask for now. Each due event's `availablePaise` is already shown less
  its part of it, and `readyPaise` is already less all of it.
- `owesPaise`: what the ready money doesn't cover, "You owe Orbit". It comes off what opens next.
- Both optional (APIs before B50): absent means 0.

## Words, and where they go (the boards')

**Hero**
- `owesPaise > 0`: the amount is `−₹179.10` in the owe colour (amber token). The line is "You owe Orbit · comes off what
  opens Mon 14 Dec", the soonest future `opensAt` of an event with money; with none, "You owe Orbit · comes off what you
  earn next". No Request payout: ready is 0 then.
- The hold is for good in the API: `heldPaise` stays above 0 after the payout that covered it. So the words use the
  hold this ask newly takes, `newHold`: `heldPaise` less what earlier payouts left on free due events
  (max(0, earnings − paid out − asked) on each with a payout). An ask for less than ready also leaves money behind, so
  then the words under-report; the amounts are always the API's.
- New hold > 0 and money ready: "Ready to ask, less ₹179.10 for Sunday Jam". One charged event names it; several say
  "for 2 events". The account goes after it, as now when nothing is held. The confirm's "from" reads "Late Night Laughs,
  Fri 4 Dec, less ₹179.10 for Sunday Jam." in place of "All of …". When the new hold touched more than one event, "From
  2 events, less ₹179.10 for Sunday Jam." The "for" names only charged events still below 0.
- Otherwise as now.

**Where your money is (split)**
- A part "You owe Orbit" with the amount `−₹179.10` and the owe swatch (amber ring, empty fill) when `owesPaise > 0`.
  It has no bar width (it's not money the host has); it shows in the legend and the split's label ("you owe Orbit").
  With no other part there's no bar.

**By event**
- An event with `chargePaise > 0` whose earnings are at or below 0 shows. Today's filter drops it.
- Its earned is negative ("−₹179.10"). Its state is "Cancelled · Orbit's fee", or "Cancelled by Orbit · Orbit's fee" for
  `cancelledAs === "orbit"`; one charged and not cancelled (a date move) reads "Refunds after a date or place change · Orbit's
  fee". While something is owed or newly held: the owe swatch, and it sorts first. Otherwise no swatch, by date with
  the paid.
- The new hold, spread over the free due unpaid events newest first (the API's order), each at most its raw − shown
  `availablePaise`: an event with some left reads "Ready, less ₹179.10"; one swallowed whole reads "Held for Sunday Jam"
  ("Held for 2 events"), no swatch (not on the boards: a default). A paid event with nothing shown is "In your bank".
- When `owesPaise > 0`, the soonest event still to open says "Opens Mon 14 Dec, less ₹179.10", capped at its money.

**How it adds up (statement)**
- A line "Fee on cancel or date-change refunds", `−₹179.10`, after Refunded, when the events' `chargePaise` sum is above
  0. Its note names the charged events ("Sunday Jam"; three or more: "3 events"). The label is the same as WEB19's event
  Overview row.
- Your earnings stays the sum of the events' earnings (charges already off).
- **Available = the parts (asked, ready, opens after each event) − `owesPaise`.** That is earnings − paid out, except
  where an event's own refunds came after its payout, which WEB20 counts as no debt. When the host owes, the note ends
  "less ₹179.10 you owe".
- A test proves sales − commission − included − refunded − fee = earnings, and earnings − paid out = Available, in
  three cases: no charge, covered, owes.

**Payouts:** unchanged. The API keeps no per-payout hold, so a past ask can't say "less ₹… for …". The board's covered +
requested variant is left out.

## Not here
- Home (WEB15) still shows ready money only, so a host who owes sees no hero there. That's a follow-up if wanted.
- The amounts never say "from Orbit"; the host bears Orbit's fee.
