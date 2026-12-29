# EVENT19: coupons, the host makes them and the buyer applies one

Covers H5.6 and the coupon half of P10.2 and P10.5. Status: **approved with every default**, 29 Dec 2026, with Take 25. The
take is Take 25 on the Event Partner canvas (https://claude.ai/artifact/2TvNLdikrfTNuGJ9Si8smR).

## Today

- No coupons: no table, no contract, no control, no approved board.
- `/pay` works out the price and fee once (`feeTerms`) and freezes them on the order. Refunds, earnings, cancel charges and
  HQ all read `payments.unitPricePaise`. Put the price after the coupon there and none of their maths changes.
- `/pay` checks, makes the Razorpay order with no lock held, then writes the order. Two buyers can both pass the check, so
  the uses must be counted again as the order is written.
- **Already settled** in the flow docs (defaults accepted in November):
  - Money: the fee and commission are worked out on the price after the coupon. A 100% coupon counts towards the 5 free
    tickets an event gets.
  - Booking: one coupon a booking; one use a ticket; held for 30 minutes while paying; money that lands late books at the
    price paid even if the coupon has since run out.
  - Hosts: percent or flat, with a cap, minimum, uses and dates; Admins and the event's lead; each date of a series copies
    them.

## Choices, with defaults

1. **Percent or an amount, off each ticket.** Percent is a whole number, 1 to 100. An amount is whole rupees. A ticket never
   lands between free and ₹1, Razorpay's least: it stops at ₹1. *Left out from the flow doc:* the cap and the minimum. One
   booking is one ticket type at one price, so the host already sees exactly what each ticket will cost.
2. **The fee and commission come after the coupon** (settled). The host gives the whole discount; Orbit's part shrinks with
   the price. Sums below.
3. **A coupon can make a ticket free, up to 5 free tickets an event** (settled). It covers 100%, and an amount as big as the
   price. The 5 are counted over all the event's coupons. Alternative: no free coupons yet, which saves slice C2.
4. **Limits: total uses, an end date and which tickets.** Uses can be left with no limit; the end is when sales end unless
   the host picks a date; every ticket type is ticked. *Left out:* a start date (make it the day you share it), and a limit
   per person. A person can only hold one booking of a ticket type, up to that ticket's own limit.
5. **A group uses one per ticket, all or nothing.** Four tickets on a code with 2 left: "Only 2 left on this code." No part
   discounts.
6. **A use is held while someone pays**, 30 minutes at most, and comes back if they don't, or when the ticket is refunded or
   cancelled. A failed try keeps its hold until the 30 minutes are up, as the same order can still be paid.
7. **Once used, the code and what it takes off are fixed.** The host can still change uses (never below those used), the end
   and the tickets, or tap **Stop coupon** and start it again. Unused, it can be changed or deleted.
8. **Stopping never touches someone already paying.** Their price is frozen on the order.
9. **Admins and the event's lead** make, change and stop them, as they do ticket prices. Crew never see them.
10. **A copied event starts with no coupons.** Its old codes are already out there. A new series date does take them, with its
    own uses and its end moved with the date.
11. **Up to 20 coupons an event.** A code is 4 to 20 letters and numbers, unique in its event, and capitals don't matter.

## The sums

General ₹399 × 2 with ROAST20 (20% off): ₹399 − ₹79.80 = ₹319.20 each, ₹638.40 for two. From the real `feeTerms`, worked per
ticket, then summed:

| Host's plan | Buyer fee | Buyer pays | Commission | Host keeps | Orbit gets |
| --- | --- | --- | --- | --- | --- |
| 5% + 0%, on top | ₹31.92 | ₹670.32 | ₹0 | ₹638.40 | ₹31.92 |
| 3% + 2%, on top | ₹19.16 | ₹657.56 | ₹12.76 | ₹625.64 | ₹31.92 |
| 5% + 0%, included | ₹30.40 | ₹638.40 | ₹0 | ₹608.00 | ₹30.40 |
| 3% + 2%, included | ₹18.60 | ₹638.40 | ₹12.40 | ₹607.40 | ₹31.00 |

Every row: host + Orbit = what the buyer pays. Orbit gets includes Razorpay's cost, as now. Without the coupon, the first row
is ₹837.90 paid, ₹798 kept and ₹39.90 to Orbit.

- The buyer's Review: tickets ₹798, ROAST20 − ₹159.60, booking fee ₹31.92 (5% of ₹638.40), total ₹670.32.
- The host's statement: "Ticket sales" is what buyers paid after coupons (settled in Money). Its note gains "after ₹957.60 in
  coupons", so tickets × price can be followed.

## What follows from those

- **Refund asked for**: the price after the coupon comes back, never the buyer fee, as now. ₹638.40 here. Never the full price.
- **The host cancels, or a move's refund**: everything paid comes back, fee included, and the host is charged as now.
- **Part refund by staff**: the ticket stands, so its uses stay used.
- **Late money**: books at the price paid if seats are left. Each such payment can take a code past its limit ("51 of 50
  used"). A failed try and the order that replaced it also both count, for up to 30 minutes, as either can still be paid. The alternative, refunding someone who paid, was turned down in the Booking doc.
- **The ticket's price changed while paying**: a new order at the new price with the same coupon, as now.
- **Waitlist**: joining says nothing about coupons. One applies when they book the freed seat.
- **Claimed seats**: a friend claiming a seat uses nothing more; the booker's booking used them all.
- **Hackathon teams**: the price is per person, so a team of 4 takes 4 uses.
- **18+, 21+, fests and questions**: no change. A free ticket type takes no coupon.
- **Series**: making or stopping a coupon asks "Later dates too". Each date counts its own uses.
- **A deleted ticket type** drops out of the coupon; one left with no tickets stops.
- **Prices elsewhere** (Explore, the event page, share images, Ask Orbit) stay the full price.

**Free by coupon** (C2). No order and no payment, so `/pay` answers "free" with the sums and the app books it. It isn't a paid
ticket, and four rules that read the ticket type's price must know that: its holder can cancel it, there's no refund to ask
for, a single one can't be passed on, and its uses follow a claimed seat. `/book` with the code books it, and expires an
order the buyer still had open for that ticket: money that lands on it all the same is refunded whole, as they're booked.

## With EVENT21's lock and EVENT18

- An order with a coupon is an order: it locks the refund cut-off and the event's end as any other. A ticket made free by a
  coupon doesn't, as no money could come back.
- The lock never stops a coupon. A host can make, change or stop one after tickets have sold. It's also the way to lower a
  price then, as a sold ticket type's price is fixed. People who paid full price get nothing back.
- The refund line before paying stays; it goes when the coupon makes the total ₹0.
- Answers to questions travel with the order as now. Applying a code asks for the order again with the same answers.

## Wrong codes and guessing

- Codes are checked signed in only, and an account needs a phone or email Orbit has checked.
- **10 wrong codes an hour a person**, then "Too many codes. Try again in an hour." They can still book at full price.
- An unknown code: "That code doesn't work here." A real one says why: "That code has ended.", "That code is used up.", "Only
  2 left on this code.", "That code isn't for Front row." Whoever has the code already knows it exists.
- A refused code never loses the order already on Review.
- The field shows only when the event has a coupon that works now. The public event says only that (`coupons: true`), never a
  code or a number.
- Codes go through `objectionable` (`api/src/words.ts`).

## Where the host sees uses

- **Event Partner and Console**: the coupon's row says "12 of 50 used"; its sheet adds what it has taken off. Uses count
  tickets held right now by someone paying, too.
- **HQ**: a payment shows its code and what it took off. Nothing to stop it with in the first version.
- Not in the first version: who used a code, a CSV column, a chart.

## Older apps

- **An Orbit app from before this** sends no code and shows no field. It books at full price, as today. Someone who applied a
  code on the web and then opens the old app gets a new order at full price, never a mix.
- **An Event Partner from before this** doesn't show coupons and can't break them.
- **`COUPONS=on`** in the API's environment shows hosts the control, as `REFUND_CUTOFF` and `QUESTIONS` do. It goes on once the
  Orbit app with the field is in the stores, or hosts would share codes that most buyers can't type.

## Data

One migration, its number taken at merge:

- `coupons`: `id`, `event_id`, `code` (stored in capitals), `percent` or `off_paise` (exactly one, by a check), `uses` (null:
  no limit), `ends_at` (null: with sales), `tickets jsonb` (null: every type), `stopped_at`, `created_by`, times. Unique on
  event and code.
- `payments.coupon_id` and `payments.coupon_off_paise` (per ticket, default 0). `unit_price_paise` is the price after it.
- `bookings.coupon_id`, only on a ticket a coupon made free.

**Uses are counted, never stored**, so nothing has to be given back by hand:

- orders `paid`, plus orders `created` or `failed` in the last 30 minutes, by `payments.quantity` (a claim never changes it);
- plus confirmed bookings with `coupon_id`.
- A buyer's own unpaid orders for this ticket type don't count against them, or a failed try would use up their own last one.

**Locks.** The check in `/pay` runs under seatCheck's locks. Then, in the transaction that writes the order: the event shared
(as `stillAsked`), the coupon `for update`, count, write. If the last use went meanwhile it answers 409 and the Razorpay order
is never used. Free tickets take all of the event's coupon rows, in id order, so the 5 are counted once. `settle` never looks
at the coupon. The host's edit takes the event, then the coupon: the same order.

An open order is reused only if its coupon is the same one too, and, with a coupon, only inside its 30 minutes.

**Contract**: `coupon` on `/pay` and `/book` (optional); `PayOrder.breakdown` gains `fullPaise` and `coupon: { code, offPaise }`
(optional), or the free answer; `coupons` on `PublicEvent` (optional); `couponPaise` on `EventEarnings` (optional). One shared
function gives the price after a coupon, for the API and the host's preview.

## Design

- **Drawn, Take 25** (sample: Roast Battle, 9 Jan, on 5% + 0%): Edit event's Coupons; the coupon sheet, with each ticket's
  price as it changes; the same once used; the buyer's Review in the Orbit app with the code field, then with it applied.
- **Take 26**: web booking, wide and on a phone.
- **Take 27**: the Console's Edit, "Later dates too" on a series, the statement's note, and HQ's payment.

## Build, after approval

| Slice | What | Ships by |
| --- | --- | --- |
| C1 | Contract, API, migration: coupons off a paid ticket, the uses and locks, wrong-code limit, host routes, series, `COUPONS` switch. Money and locks: Fable reviews | API deploy |
| C2 | A coupon that makes a ticket free, and the 5. Fable reviews | API deploy |
| C3 | Orbit app: the field and Review's lines | Orbit app build |
| C4 | Web booking | Web deploy |
| C5 | Event Partner: Coupons, the sheet, the statement's note | Event Partner build |
| C6 | Console: Edit and the note. HQ web and app: the code on a payment | Console and HQ deploy |

C1 then C2, one at a time: both change `payments/routes.ts` and `bookings.ts`. C3 to C6 can follow in any order. **C5 waits for
EVENT33–36 and EVENT18's Q4**, which are being built in `host/`.

Order out: the API with the switch off → web → the Orbit app build reaches the stores → Event Partner build, Console and HQ →
`COUPONS=on`.

Tests that matter: the last use with two buyers between check and write; a hold that fails, expires and is replaced; the
buyer's own failed try; late money past the limit; refunded, cancelled and part-refunded; each row of the sums, and a total
that never drops below ₹1; four tickets with two uses left; stopped, ended, changed and price changed while paying; the 5 free
across two coupons at once; a free one cancelled and claimed; a series and a copy; a lead, Crew and another host; ten wrong
codes; an old app's `/pay` after a coupon order.

## Needs the owner

- The choices above. Numbers 1, 3, 4 and 10 are the ones most worth a look.
- The published Host agreement (v1, in HQ) isn't in the repo. Check that it doesn't promise the host the listed price: the
  discount is the host's.
