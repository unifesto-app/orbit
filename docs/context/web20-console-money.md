# WEB20: Console Money (plan F42, B43; PM H14.2, H14.6, H13.3)

A host's Money page and its host agreement, from Take 6 (Money.dc.html), Take 12 (MoneyNoBank, MoneyChecking, MoneySign:
what stops an ask), Take 17 (Agreement.dc.html: sign with a typed name and a WhatsApp code; an Admin who isn't the owner
reads and waits; the signed copy) and Take 19 (AgreementWrong, AgreementExpired: a bad code keeps the code in the field).
Boards: docs/context/artifacts/console-canvas/indigo/project (main checkout). Money.dc.html's props: `block` none, nobank,
checking, agreement; `cancel` and `by` are Take 20's cancel states (below). Agreement.dc.html's `view`: sign, code, wrong,
expired, signed, admin.

## Who sees it

An **Admin of an event host** (`seatOf(team) === "admin"`, `team.kind !== "venue"`); everyone else gets Page not found. A
venue's Money has no take (plan F42), so a venue's nav leaves it out. The nav gains **Money** after Events for an event
host's Admin.

## Calls made here

- **Left out until B50 (API2) lands**: Take 20's cancel states (MoneyCancelCovered, MoneyCancelOwes: "You owe Orbit",
  "Buyer fee on cancels", "less ₹179.10"). The API has no host debt yet (owner's Q1: B27/B42 build all but the fee lines).
- **The bank form** has no Console board. It follows Event Partner's approved Bank board
  (docs/context/artifacts/event-partner-canvas/Bank.dc.html), opened in place under "Where you get paid": the same
  fields, checks and words.
- **No weekly limit** for an event host (owner's Q2), so no "Next ask" line.
- **Refund requests** (the task's H14.6) are answered on Home's Waiting on you (WEB15); Money's boards draw none, so
  this page adds none.
- **A rejected account** (not drawn): the block reads "Your bank account wasn't accepted" with the API's reason and
  "Replace", the bank row "Not accepted · <reason>".
- **Several reasons at once**: each block that holds shows, bank first, then the agreement.

## Reads (server, in parallel)

`GET /hosts/:id/money` (`HostMoney`), `GET /hosts/:id/stats` (`HostStats.weeks` for Earned a week), `GET /hosts/:id/agreement`
(`HostAgreement`: is it current, am I the owner), `GET /hosts/:id` (`HostPage`: the host's name, for "since Punchline
joined"). Any failing (not 404) → the page's h1 and one line, `role="alert"`: "Money didn't load. Reload to try again."
(as Home).

## Money page: `/<host>/money` (Money.dc.html, the main column then the aside)

**Hero** (Inverter 44/48 amount; line under it, 15/22):
- `readyPaise > 0`: the amount; "Ready to ask, to HDFC Bank ••4821" (no account: "Ready to ask"). A **Request payout**
  glass pill when nothing blocks.
- else, a payout `requested`: the requested total; "Asked <day word>, on its way to HDFC Bank ••4821" (today: "Asked
  today"; else "Asked Mon 7 Dec").
- else: "₹0"; "Nothing to ask yet" and, when an event's money opens later, " · next opens Mon 14 Dec" (the soonest
  future `opensAt` with `availablePaise > 0`).
- **Request payout** opens the confirm in place: "Ask for ₹11,063 to HDFC Bank ••4821?" / "All of Late Night Laughs,
  Fri 4 Dec." (one ready event; several: "From 3 events.") then " Orbit pays by bank transfer and sends you the UTR.";
  **Not now** and **Request**. Request → `POST /hosts/:id/payouts { amountPaise: readyPaise }` (no event id: B8's one ask
  across ready events). Done → `revalidatePath` so the page re-reads (the hero turns to Asked). Failed → an amber
  `role="alert"` line under the confirm, from `answerOf("request", …)` in console/src/home.ts (reuse it).
- The ready event(s) for the line: `/money` events with `availablePaise > 0`, `requestedPaise === 0`, `opensAt <= now`
  (as Home's `waiting()`).

**Blocks** (`role="status"`, under the hero, an amber-ringed dot, title 600 15/22, line `--orbit-text-2`, a link pill):
- no account → "Add where you get paid" / "Orbit checks it within 72 hours, then you can ask." / **Add bank account**
  (opens the bank form below).
- `checking` → "Your bank account is being checked" / "HDFC Bank ••4821. You can ask once it's verified, by Mon 14 Dec."
  (`until`'s day). No link.
- `rejected` → "Your bank account wasn't accepted" / its `reason` / **Replace** (opens the form).
- agreement not `current`: owner → "Sign Orbit's host agreement" / "Payouts wait till you do." / **Read and sign** →
  `/<host>/money/agreement`. Not the owner → "Orbit's host agreement isn't signed yet" / "Payouts wait till the owner
  signs it." / **Read it** → the same page.
Request payout hides while any block shows; the money still reads as ready.

**Where your money is**: "₹3,23,004" (Inverter 32/36) / "Your earnings since <host name> joined", then one bar 12px
tall split by amount, with a legend of swatches (Money.dc.html's `sw`): In your bank (Σ `paidOutPaise`, Lilac fill),
Asked, on its way (Σ `requestedPaise`, Lilac ring), Ready to ask (`readyPaise`, text fill), Opens after each event (the
rest: earnings − bank − asked − ready, never below 0; hatched). A part at 0 is left out of the bar and legend. The bar is
`role="img"` with the legend's words as its label. Earnings: Σ `earningsPaise` over `/money` events.

**By event**: one row per `/money` event with earnings or a payout: title + its day (from `endsAt`: "Tonight" when it
ends today, else "Fri 4 Dec"), earned (`earningsPaise`), and its state with a swatch:
- `requestedPaise > 0` → "Asked today" / "Asked Mon 7 Dec" (the open payout's `askedAt`), ring;
- `availablePaise > 0` and `opensAt <= now` → "Ready to ask", text fill;
- `opensAt` ahead → "Opens Mon 14 Dec", hatched;
- `paidOutPaise > 0` → "In your bank, Tue 1 Dec" (its latest `paid` payout's `at`), Lilac fill;
- else "Nothing to pay out", no swatch.
Order: ready, asked, opening (soonest first), then in your bank (newest first). The first 10; then "Show N older, all
paid" (or "Show N older" when not all paid) shows the rest.

**Earned a week**: the board's 8 bars from `stats.weeks` (oldest first, this week last), Lilac, in its card; axis "Week of
19 Oct", the middle week's day, "This week". `role="img"`, label "Earned a week over the last 8 weeks, ₹X in all". Left
out when every week is 0.

**Payouts**: newest first, payouts from one ask (same `askedAt` and status) as one row: the amount summed, "from" their
titles ("Roast Battle and Open Mic Night"); state: requested → "Asked Mon 7 Dec, on its way to HDFC Bank ••4821" and
"UTR once it's sent"; paid → "Sent Tue 1 Dec to HDFC Bank ••4821" and "UTR 334512908761"; cancelled → "Cancelled Tue 1
Dec" and its `reason`. The first 4; "Show N older" shows the rest. Left out with none.

**How it adds up** (aside; rows label left, amount right, notes under the label in `--orbit-text-2`):
Ticket sales (Σ `salesPaise`); Commission (−Σ `commissionPaise`, note "You're on 5% from buyers, 0% from you" from the
plan); Buyer fee you included (−Σ `includedPaise`; left out at 0 unless `feeIncluded`); Refunded (−Σ `refundedPaise`);
**Your earnings** (Σ `earningsPaise`, 600 with a rule above); Paid out (−Σ `paidOutPaise`, note "N payouts to HDFC Bank
••4821", N the paid payouts); **Available** (earnings − paid out, 600 with a rule; note "₹11,063 ready, ₹50,394 opens
after each event", each part left out at 0, "₹X asked" first when there is one). Minus rows in `--orbit-text-2`.

**Where you get paid** (aside): the account line ("HDFC Bank ••4821", or "Not added yet") over its state ("Verified ·
<holder>", "Checking, by Mon 14 Dec · <holder>", "Not accepted · <reason>", or "A bank account or UPI ID"), and an
**Add** / **Replace** pill; under it "Orbit pays by bank transfer and sends you the UTR."

**The bank form** (opens in place of that row; Event Partner's Bank.dc.html): heading "Add bank account" / "Replace bank
account" (with "Replacing HDFC Bank ••4821" when there is one); a two-pill group "Pay to" (Bank account, UPI ID); fields
Account holder, Account number, Number again, IFSC (bank) or UPI ID, Holder (UPI), `autocomplete="off"`,
`spellcheck=false`; a "Bank" row from the IFSC (`bankName()` from @orbit/contract); one status line: the first problem
("Add the name the bank has.", "An account number is 9 to 18 digits.", "The two account numbers don't match.", "An IFSC
is 11 characters, like HDFC0001234.", "A UPI ID reads like name@bank.") else "Orbit checks it within 72 hours, and payouts
wait till then. Every Admin gets an email."; **Cancel** and the submit pill "Add HDFC ••1234" / "Replace with HDFC
••1234" (off until valid). Submit → `PUT /hosts/:id/payout-account` with `SetPayoutAccount`'s shape, checked with
`SetPayoutAccount.safeParse` in the action first. Done → `revalidatePath`; the row reads Checking. The API's 400/429
messages show on the status line in `--orbit-warn`. The numbers never go anywhere but that PUT: not logged, not echoed
back in the action's answer.

**Fee plan** (aside): both plans (`FEE_PLANS` in @orbit/contract): "3% from buyers, 2% from you" / "On ₹1,200: buyers pay
₹1,236, you keep ₹1,176" (worked from the plan's numbers, not typed in), "Yours" with a Lilac dot on the host's `plan`,
**Switch** on the other → `PATCH /hosts/:id { feePlan }`, then `revalidatePath`; a failure shows the API's message under
it. Under both: "For every event you run. A switch counts for sales from now on; each sale so far keeps its plan."

## The agreement: `/<host>/money/agreement` (Agreement.dc.html)

Header: a round Back link to `/<host>/money` ("Back to Money"), h1 "Host agreement", "Version 1" (`version`). Two columns
(the article 1fr, the aside 340px; stacked on a phone).

The article: the paper's `body` as written (`white-space: pre-wrap`), 15/24, max 680px. With no `paper` (signed, or
nothing to sign) the body comes from the owner's signed paper (`GET /me/papers`, the latest with `host.id === host` and
`slug === HOST_AGREEMENT`) when the reader is the owner; otherwise the article says "Signed version <n> on <day>." alone.

The aside, by state:
- **Not the owner**, not current: the status block "The owner signs it, as <host>'s owner" / "Payouts wait till then."
  (name the owner when a read the Console already makes names them; else these words).
- **Owner, not current** (`paper` set): h2 "Sign"; the row "Signing as · Owner, <host name>"; **Your full name**
  (`autocomplete="name"`, placeholder "As your signature"); "You sign with your typed name and a code on WhatsApp."; the
  pill **Get the code** (off until the name has 2+ characters) → `POST /me/papers/:pid/code` → the **Code** field
  (`inputmode="numeric"`, `autocomplete="one-time-code"`, 6 digits), the line "Sent on WhatsApp to +91 ••••••3210." (the
  API's `phone`), a text button **Send a new code** (again the code route; its 429 says when), and the pill **Sign** (off
  until 6 digits) → `POST /me/papers/:pid { name, code }` (`SignPaper` checked first).
  - wrong code / expired code: the API's message on the line in `--orbit-warn` (`role="status"`); the code stays in the
    field (Take 19). Other errors: their message, same place.
  - signed → `revalidatePath` on Money and here; the signed view.
- **Signed** (current with `signed`): rows "Signed by · <name>, Owner" (the paper's `typedName`, owner only) and "On ·
  Fri 11 Dec, 4:22 PM"; "Payouts are open."; the owner gets **Signed copy, PDF**; everyone **Back to Money**.

**Signed copy, PDF**: a Console route, `/<host>/money/agreement/pdf`, signed-in, finds the owner's signed paper as above
and returns `GET /me/papers/:id/pdf`'s bytes as `application/pdf` (`Content-Disposition: inline`). Anyone else, or none
signed: 404.

## Writes: `console/src/app/(console)/[host]/money/actions.ts` ("use server")

Request payout reuses `askPayout(host, amount)` from `[host]/actions.ts` (Home's and Events', no event id). New here:
`setAccount(host, input)`, `switchPlan(host, plan)`, `sendCode(host, paperId)`, `signPaper(host, paperId, name, code)`. All public endpoints: check every id is a UUID and every input with the contract's
own schema (`AskPayout`, `SetPayoutAccount`, `FeePlan`, `SignPaper`) before calling. Each returns `{ ok: true }` or
`{ ok: false, message }`; Request uses `answerOf`.

## Files

- `console/src/nav.ts`, `console/src/nav.test.ts`: Money for an event host's Admin.
- new `console/src/money.ts`: the pure parts (hero, blocks, the split, By event rows and order, payouts grouped, the
  statement, plan lines, the bank form's checks and words, the agreement view).
- new `console/src/money.test.ts`.
- new `console/src/app/(console)/[host]/money/page.tsx`, `money.module.css`, client parts (`ask.tsx`, `bank.tsx`,
  `plan.tsx`, the Show older lists), `actions.ts`; `money/agreement/page.tsx`, `sign.tsx` (client), and
  `money/agreement/pdf/route.ts`.

## Tests (console/src/money.test.ts)

- The split sums to the earnings; a part at 0 is out; "Opens after each event" never below 0.
- The statement adds up: sales − commission − included − refunded = earnings; earnings − paid out = available.
- Which blocks show for: no account, checking, rejected, agreement unsigned (owner and not), and two at once.
- The hero for ready, asked, nothing (with and without a next opening).
- By event: each state, the order, Show older's words.
- Payouts from one ask grouped; each state's words.
- Plan lines worked from `FEE_PLANS` ("buyers pay ₹1,236, you keep ₹1,176" on ₹1,200).
- The bank form: each first problem, the submit label for bank and UPI.
- The agreement view for owner/not, current/not, code sent/not.

## Done

Types, the Console tests, lint and build pass. In the browser on a production build against a local API with seeded
data, as an event host's Admin (owner) and as a second Admin, at 1440 and 390: Money matches Money.dc.html; no account,
checking and unsigned match their boards; Request asks for the ready money and the page turns to Asked; Add bank account
sends a valid account and refuses a mismatched one; Switch changes the plan; the agreement signs with the review code
and a wrong code keeps the field; the non-owner Admin sees the waiting view; the signed PDF opens.
