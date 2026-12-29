# API39: changing your tickets can't charge you twice

Status: **built**, 30 Dec 2026, not merged or deployed.

## What happens today

Reproduced on main 53f51576 with the API's fake Razorpay (not live): one General ticket, its UPI request left open, then a
second pick paid for, and the old request approved first.

| The buyer changes | What books | What comes back |
| --- | --- | --- |
| How many (1 to 2 General) | The **old** pick, 1 General | The new payment, in full, in days |
| Ticket type (General to VIP) | **Both** General and VIP | **Nothing** |

The second row is worse than first reported. "Already booked" is checked per ticket type (`seatCheck`,
`api/src/bookings.ts`), as holding two types is allowed, so `settle` sees two good sales. The buyer has to ask the host for
a refund, and Orbit's fee isn't part of one. At 18+ and 21+ events the check covers the whole event, so one goes back.

Why: `/pay` never asks about the first payment. The app and web do ask, but only when a coupon goes on or off.

## Choices, with defaults

1. **The check goes in the API, and the app and web widen the one they have.**
   - *API:* before `/pay` gives an order, it asks Razorpay about this buyer's other unpaid orders for the same event from the
     last hour. If one can still be paid, or was just paid, it answers 409 `payOpen`. This is API38's rule for slots, shared.
     It covers every client, a closed and reopened sheet, and a second phone.
   - *Clients:* the coupon check runs on any change to the order. The API can't cover one case alone: the old request is
     approved, books, and then the buyer pays for another type. To the API that looks like a wanted second ticket. The client
     knows it opened that order, so it shows the ticket they just got.
   - *Cost:* nothing for most buyers. Someone with another recent order waits for one more Razorpay call, 5 seconds at most.
     If Razorpay doesn't answer, `/pay` says to try again in a minute and makes no order.
2. **What the buyer sees: one new line, no new screen.**
   > Your last payment for this event is still open. You can change your order once it settles, usually within 10 minutes.
   - *App:* Review keeps the new pick at its ticket price, with no order behind it. Pay checks again.
   - *Web:* Continue stays on Tickets with the line. Review never opens on a pick that has no order.
   - Going back to the first pick still pays its own order, as now.
   - Coupons use this line too, in place of "You're already paying for this ticket" (web) and "If you approved it…" (app).
3. **Held back until Razorpay closes the request: about 10 minutes, an hour at most.** Only for this event, and only if a
   payment was started. Closing checkout without trying to pay holds nobody back. There's no "pay anyway" button, as that is
   the double charge.
4. **Limits stay at 10 a minute.** The API's check counts on its own, and only when there's an order to ask about. Reading a
   payment's status keeps its 10; a change after checkout opened uses one. Past either, the buyer is told to wait and no order
   is made.
5. **Older apps need no update.** They already show the API's own words on a 409 and go back to Tickets. They miss only the
   approved-then-changed case in 1.

## Not covered

- Two phones paying at the same moment, as with slots.
- A first payment tried on an order over an hour old, once the sheet has been closed.
- The sheet closed or the page reloaded, the old request approved, and only then another ticket type picked: Orbit can't tell
  that from a wanted second ticket, so both book. (Refused once before the approval, the client knows the order and shows its
  ticket.)
- Changing to a free ticket: only one payment is taken.
- Paying twice on the *same* order: `settle` already sends the second back.

## Build, after approval

One PR, no migration. The API deploy protects everyone; the web deploy and next app build add the client half.

- **API** (`payments/routes.ts`, `slots/routes.ts`): the check, with the "still open?" part shared with slots. Tests: created,
  authorized and captured are refused; failed and no attempt go through; for a new type and a new count; Razorpay down; over
  an hour old; another event; the limit.
- **App** (`pay.ts`, `book/[slug].tsx`): check on every change; `payOpen` keeps Review. Tests: each status, 429 and 502.
- **Web** (`book.tsx`, `actions.ts`, `next.ts`): the same, with the same tests.
- `event15-walkin-pay` is working in the same API file. Whichever merges second takes main in first.
