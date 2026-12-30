# EVENT15: a walk-in pays at the door on their own phone

Covers B13 and H11.6. Status: **approved with every default**, 30 Dec 2026, with Take 28. The take is on the Event
Partner canvas (https://claude.ai/artifact/2TvNLdikrfTNuGJ9Si8smR).

## Today

- **An event's Door has no walk-ins at all**, not even cash. `host/src/app/walkin.tsx`, which the board names, is Play
  Partner's sheet for a venue's stations. `scan.tsx` says "Add a walk-in (EVENT15)" comes later. The Console's Door has none
  either.
- The Door's **Add a walk-in** button is approved (Takes 16 and 17), for Admins, the lead and Crew. Nothing behind it was drawn.
- Someone at the door can book on heyorbit.in like anyone else, until online sales close or the event ends. The Door hears
  nothing, so they then show the new ticket to be scanned.
- Every booking and payment belongs to an account (`user_id` is required on both).
- `settle` runs `seatCheck` again as money lands. It refuses once sales have closed or the event has ended, and the money
  goes back.

## Already settled (Event day flow, decision 7, accepted in November)

- The Door shows a Pay now QR. It opens Orbit's checkout on the walk-in's own phone, and they enter their own details.
- Admins, the event's lead and Crew can all take it. Crew never hold money.
- They're let in by themselves only while Pay now is still open on the Door. Otherwise their new ticket is scanned.
- The seat is taken when the money lands. Sold out meanwhile, or paid twice: everything goes back by itself.
- Walk-ins go on after online sales stop, until check-in closes (3 hours after the end). A sold-out event takes none.
- At 18+ and 21+, one person a QR. Needs signal.

## Choices, with defaults

1. **The QR opens `heyorbit.in/door/<link>`, made for this one walk-in.** Crew pick the ticket and how many first, so the page
   only has to be paid. *Alternative:* one printed QR for the whole door. Simpler, but the Door can't tell who has paid.
2. **It can be opened for 10 minutes, by one payer.** The first person to tap Pay has it; anyone else reads "This QR has been
   used. Ask at the door for a new one." Whoever took it can start a payment, or try again, until 20 minutes after it was made.
3. **They sign in, as for any ticket**: a code on WhatsApp or by email, the site's only ways (Google, Apple and passkeys are in
   the app). New to Orbit, they need a WhatsApp number, a name and a date of birth: one code if they start with
   the number. What it is and what it costs show before signing in. *Alternative:* pay as a guest. Quicker at a queue, but
   tickets, refunds and age checks all hang on an account, so it's a much larger build.
4. **No seat is held while they pay** (settled). To make a refund at the door rare, the sheet shows how many are left, and a
   new QR counts the others still waiting: "The last one is being paid for." Online buyers can still get there first.
   *Alternative:* hold it for 10 minutes. Then every walk-in who gives up also blocks an online buyer.
5. **Paid means in.** The Door lets the whole group in with the check-in it has today, with Undo. No "How many are here?", as
   Crew just counted them.
6. **Closing the QR**: before anyone taps Pay, X ends it. After that X only puts it aside: Crew scan others, and the walk-in's
   ticket is scanned when it comes.
7. **Money that lands 30 minutes or more after the QR was made goes back whole**, fee too. Razorpay ends an abandoned attempt
   after about 10 minutes, so a payment started within the 20 lands in time. Online, late money still books. Here it would leave
   someone who has gone home with a ticket nobody can refund.
8. **Several people, one payment**: up to the ticket's own limit, on one ticket in the payer's name. A fest still asks for the
   others' names. Hackathon team tickets aren't sold at the door.
9. **Same price and fee as online.** The host's plan, Money and payouts don't change. *Left out:* a different door price.
10. **No refund once they're in, or once it has started**, as today. The page says so before Pay. A walk-in who pays before the
    start and isn't let in can still ask; the cut-off has usually passed by then, so Orbit decides. A cancelled event still
    refunds everyone in full. A mistake is put right by Orbit staff in HQ.
11. **Only the questions that must be answered**, on the pay page. **No coupon field**: the total on both phones has to match.
12. **18+ and 21+**: the sheet says "21+ · check ID" before the QR, and the account's date of birth is checked as online. The
    flow doc had Crew type the date in; signing in already covers it.
13. **Free tickets use the same QR.** The page says Get ticket in place of Pay. Without this, Add a walk-in leads nowhere at a
    free event. The flow doc's free walk-in with only a name and a contact becomes a guest, EVENT22.
14. **Cash stays off Orbit.** The Door doesn't record it: no ticket, no count, no fee. Play Partner's cash walk-in stays as it
    is. A Pay now QR for venues would be its own Play task, on the same page.
15. **Phones only at first**: Event Partner, which Crew use too since EVENT37. The Console's Door can follow.

## What the Door shows

| What happened | The Door |
| --- | --- |
| QR up | The QR, ₹627.90, "2 General", "Waiting for them to scan" |
| Someone tapped Pay | "Neha is paying". The QR goes, so nobody else can use it |
| A minute later, still nothing | Amber: "Not paid yet. Scan others. Their ticket works once it's paid." |
| Paid | "Neha + 1 · 2 of 2 in", with Undo and Scan next |
| The payment failed | "Neha's payment didn't go through." They can try again on their phone |
| Sold out or sent back | Red: "Sold out. Their money is on its way back." |
| 10 minutes, nobody paid | "This QR has run out", with New QR |
| No signal, making one | Amber: "No signal. A walk-in needs it." Nothing is made |
| No signal, QR already up | It stays, as they pay on their own signal. The Door catches up, or their ticket is scanned later |

## Misuse

- **A photo of the QR**: one payer, 10 minutes, full price. A stranger who uses it has bought a ticket, and the Door shows a
  name that isn't the person standing there.
- **A fake "paid" screen**: Crew go by their own Door, never the walk-in's phone.
- **Guessing links**: 192 random bits, as a ticket's link. Masked in the web logs, as `/t/` and `/claim/` are.
- **Crew**: 60 QRs an hour each. HQ's payment shows who made it. Crew see this one total and nothing else about money.

## Data and API

One migration, its number taken at merge.

- `door_sales`: event, ticket type, quantity, `link` (unique), `made_by`, `created_at`, `closed_at`, `user_id` (set by the first
  Pay), `booking_id`.
- `payments.door_sale_id`, empty for everything else.
- **Door** (Admin, lead, Crew; door open): read the tickets with price and left; make a QR; read it; close it.
- `POST /public/door {link}`: the event, the ticket, the sums, and whether it's still open. No names.
- `/events/:id/pay` and `/book` take an optional `door` link. The ticket and count must match it. They keep every check and
  lock they have today.
- `seatCheck` gets one switch: at the door, "closed" and "ended" become "check-in has closed".
- `settle` reads the sale from the payment, so money landing after online sales close still books. Past the 30 minutes it
  refunds.
- **Letting in** is the check-in route there is now, sent by the Door when it reads "paid". So "only while it's open on the
  Door" needs no new code in `settle`, and Undo and who let them in work as they are.
- The Door reads every 2 seconds. If a payment is slow, that read asks Razorpay itself, at most every 10 seconds. Without this
  a lost webhook would leave someone standing there for up to 15 minutes.
- **Locks**: the order there is today (payment, person, event, ticket), with the door sale last.

**With API39** (paying twice when tickets change, also waiting for you). Build this after it merges and use its check. If that
person still has another payment open for the event, the page shows API39's line. For the same ticket and count, their open
order is used again and tied to this QR.

## Build, after approval

| Slice | What | Review |
| --- | --- | --- |
| D1 | API: table, routes, `seatCheck`, `settle`, tests | Fable |
| D2 | The pay page on heyorbit.in, its sign-in and log masking | Fable (payments) |
| D3 | Event Partner, Crew's Door in it: the sheet, the QR, its states | Sonnet |
| D4 | HQ: "At the door, by Meera Iyer" on a payment | Sonnet |

Tests that must be there: two people on one QR; the last seat bought online while they pay; sales closed and event ended; money
landing at 29 and 31 minutes; a webhook that never comes; Undo after paying; Crew of another event.

**Order out:** API39 first, then D1 to D4 merge. Deploy API, web and HQ together. Make one real payment on an iPhone and one on
an Android phone, through a UPI app and back. Then build Event Partner. No switch is needed, as nothing shows
until those builds are out. The Orbit app needs no update.
