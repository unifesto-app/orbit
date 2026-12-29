# EVENT18: booking questions, the host asks and the buyer answers

Covers H5.5 and the questions half of P10.5. Status: **approved with every default**, 29 Dec 2026, with
Take 22 on the Event Partner canvas (https://claude.ai/artifact/2TvNLdikrfTNuGJ9Si8smR).

## Today

- No questions anywhere: no table, no contract, no control. The app's mock question steps are already gone;
  `app/src/app/book/[slug].tsx` only says "Not built yet: the host's own questions".
- Fest names (APP18) and team names (APP23) already do most of the work. They're typed before Review, sent with
  `POST /events/:id/book` or `/pay`, kept on the order (`payments.names`), moved to the booking when the money lands,
  cleared by `sweepNames` 30 days after the event or on a cancel, and cleared when the account is deleted.
- The guest list is one read (`GET /hosts/:id/events/:id/guests`) that Crew at the door can also make. The Console's
  Attendees page and its CSV use it.
- Already settled in the Booking and Hosts flow docs (defaults accepted 15 and 17 Nov): questions are set once for the
  event and ticked per ticket; they're asked before paying; an answered question's type locks; a series copies them; a
  ticket passed on loses its answers; Crew see names and tickets only.

## Choices, with defaults

1. **Three types: Short answer (200 characters), Pick one (2 to 10 choices), Yes or no. Up to 5 questions an event.**
   The flow doc lists 15 types with show-if rules. These three cover food, T-shirt size, college and "how did you hear".
   Files, ratings and show-if wait until a host asks.
2. **Optional unless the host turns on "Must answer".** A buyer can't go on without a needed answer.
3. **Asked once a booking, not once a person.** Someone booking four answers once. *This differs from the flow doc*, which
   also has per-person questions. Asking each person means asking again on claim links, and a buyer guessing for friends.
   The cost: a T-shirt size for a group of four needs a Short answer ("Everyone's sizes"). Per person can come later.
4. **Every ticket type by default; the host can untick some.** The row shows only when the event has two or more types.
5. **After someone has answered**, a question's words, type and existing choices are fixed. The host can still add a choice,
   change Must answer or the tickets, or tap **Stop asking**: answers already given stay until they're deleted. A question
   nobody has answered can be changed freely or removed. People who booked before a question was added aren't messaged.
6. **Buyers can see and change their answers on the ticket in the app until the event starts**, as with fest names.
   Someone who only uses the web can't: the web ticket opens by link without sign-in, so answers never show there.
7. **Seen by the host's Admins and the event's lead. Never by Crew, never at the door, never by other hosts on the bill.**
   Alternative: a "Show at the door" switch per question, for handing out T-shirts. Left out until a host asks.
8. **Answers are in the Console's CSV**, one column a question. *Fest names are never exported.* Answers differ because the
   buyer types them about their own booking and hosts need them for caterers and printers. The cost: Orbit can't delete a
   file a host has downloaded, and the privacy page has to say so.
9. **Deleted 30 days after the event**, within the hour when a booking is cancelled, and at once when the account is deleted.
10. **Hosts can't ask for what Orbit promises to keep from them.** See Privacy.

## What follows from those

- **Free bookings** ask the same way. A free event with no questions keeps its two taps.
- **Fests**: names first, then questions. A fest that asks questions isn't one-click (Booking decision 13).
- **Hackathon teams**: the lead answers once for the team. Teammates claiming seats aren't asked.
- **Waitlist**: joining asks nothing. The questions come when they book the freed seat; nothing is held while they answer,
  as now.
- **Claimed seats**: the answers stay with the booker's booking. The friend isn't asked.
- **A free ticket passed on whole**: the answers are cleared, and the new holder can answer from their ticket.
- **Series**: new dates and "Add dates" take the questions. "Edit the rest" sets them on each date and refuses the whole
  edit, naming the date, if it would change an answered one.
- **A copied event** takes the questions, unlocked. Ticked tickets are matched to the copy's own tickets.
- **A question changed while someone is paying**: the money always books. The order keeps each question's words with its
  answer, and landing money never checks them again.
- **A changed set before that**: a needed question missing from what was sent answers 409 `answers`; the sheet reads the
  event again and shows it.
- **Refunds, moved dates**: no change.

## Older apps

An app from before this sends no `answers`. **It still books**, without answers, and Answers counts it as unanswered ("54 of 58 bookings"). Refusing would stop sales
to anyone who hasn't updated, and paid buyers can't be asked twice. Once they update, the ticket lets them answer. A new app
always sends `answers`, even empty, which is how the API tells the two apart and enforces Must answer.

Hosts get the control only when `QUESTIONS=on` in the API's environment, as `REFUND_CUTOFF` does. It goes on after the Orbit
app that asks is in the stores and the privacy text is approved.

## Privacy

**Hosts must not ask for**, and the API refuses in words ("Orbit can't ask buyers for that."):

- Phone, WhatsApp, email or social handles. The privacy page promises hosts never see a buyer's number or email. The flow
  doc's phone and email types would break that, so they're out.
- Passwords, codes, card, bank or UPI details; Aadhaar, PAN, passport or any ID number.
- Religion, caste, politics, sexuality or health conditions.
- Gender and age, until the lawyer answers (Booking decision 18 already waits on that). 18+ and 21+ stay Orbit's own check.

The check is a word list on the question and its choices, beside `objectionable` in `api/src/words.ts`. It's English and
Latin letters only and can be got round, so two more things back it: buyers can report the event, as today, and HQ can
remove a question, which deletes its answers too. Buyers' answers go through `objectionable` only.

**Food and access needs** ("Do you need step-free entry?") are useful and can hint at health. Default: allowed, but only the
wording above is refused. The lawyer should say if these need more.

**Also kept clean**: answers stay out of the guest read, the public ticket link, emails and pushes, Ask Orbit, HQ's lists and
error reports.

**What the buyer reads**, under the questions: "Only Punchline's team sees this. Deleted 30 days after the event."

**Needs the owner**, before the switch goes on:

- The privacy page: a new paragraph under Bookings and payments, and a clause in How long we keep it. Approved by the
  owner and added, 29 Dec 2026; the lawyer still reads it. "A host can ask
  a few questions when you book. Your answers go to the host's Admins and the person running that event, who can download
  them. We delete ours 30 days after the event, when the booking is cancelled, or when you delete your account. We can't
  delete a copy a host has downloaded."
- The store privacy forms: what buyers type now reaches hosts. Check both forms still match.

**Needs the lawyer**: that paragraph; whether hosts need a duty to delete downloaded copies in the Host agreement (v1 isn't
in the repo, so check what it says); food and access needs. Send it with the open questions on fest names (NB7) and For you
this week.

## Where answers show

- **Event Partner**: an Answers row on the event page opens Answers. Pick one and Yes or no as counts, Short answers as a
  list with names. No search or filter in the first version.
- **Console**: the same on Attendees, and the CSV columns. Questions are set in Edit, under Tickets.
- **People app**: Your answers on the ticket.
- **HQ**: the event page lists the questions with Remove (a reason, audit-logged). Answers are never shown to staff.

## Design

- **Drawn, Take 22**: Edit event's Questions, the question sheet, the same once answered, the host's Answers, and the app's
  Questions step between Tickets and Review.
- **Take 23**: web booking, with the questions under the tickets, and Your answers on the ticket with its edit sheet.
- **Take 24**: the Console's Edit and Attendees (a People / Answers switch), and HQ web's Remove. Not in the HQ phone app.

All approved, 29 Dec 2026.

## Data

No new table. One migration, its number taken at merge:

- `events.questions jsonb not null default '[]'`: `{ id, kind, ask, choices?, must, tickets: string[] | null, off? }`.
  `tickets` null is every type; `off` is one the host stopped asking, whose answers are still kept.
- `bookings.answers` and `payments.answers`, `jsonb not null default '[]'`: `{ q, ask, answer }`, the words as the buyer saw
  them.

`EditEvent.questions` replaces the whole list. The lock is read under the event's row lock, as the refund cut-off's is. It
looks for that question's id on a booking or an open order. A deleted ticket type drops out of `tickets`; a question left
with none stops being asked.

As built (Q1), for the clients:

- Send `ask` with every answer. If the host has reworded the question since, the API answers 409 `answers`.
- Event Partner and the Console send their own `id` for a new question, so a retried save doesn't add it twice.
- Any order still holding answers locks a question, up to 2 days for one never paid. HQ's Remove takes the question and its answers
  off every date of a series, past and cancelled ones too (owner, 29 Dec).

## Build, after approval

| Slice | What | Ships by |
| --- | --- | --- |
| Q1 | Contract, API, migration, the sweep and account deletion, `PUT /me/tickets/:id/answers`, `GET /events/:id/answers` (Admin and lead), word check, HQ's remove route, `QUESTIONS` switch. Backend with locks and money: Fable reviews | API deploy |
| Q2 | Orbit app: the Questions step and Your answers | Orbit app build |
| Q3 | Web booking, and the privacy page (owner's words) | Web deploy |
| Q4 | Event Partner: Questions, the sheet, Answers | Event Partner build |
| Q5 | Console: Edit, Attendees, CSV. HQ: Remove | Console and HQ deploy |

Q1 goes first; the rest can follow in any order. **Q4 waits for EVENT33–36**, which another session is building in `host/`.

Order out: Q1 and Q3 deploy with the switch off → the Orbit app build reaches the stores → the owner approves the privacy
text and the lawyer answers → Event Partner build, Console and HQ → `QUESTIONS=on`.

Tests that matter: a needed answer missing, on free and paid; an old app's booking with no `answers`; the same order paid
again with changed answers; questions changed while paying; answers only for the ticket booked; the lock; a copy and a
series; passed on, claimed, cancelled, swept, account deleted; Crew refused; each refused word; a CSV answer starting with
`=`.
