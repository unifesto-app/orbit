# The new Orbit website: drawings to build from

Open `index.html` in a browser. Each file is one state of one page, at 1280 and 390. `*-tablet` is 768 and `*-large-screen` is 1920.

| Page | Drawings | Build it? |
|---|---|---|
| Home | `home/` (26) | Built: this is `/` |
| Event | `event/` (46) | Built: this is `/event/<slug>` |
| Booking | `book/` (53) | Built: this is `/event/<slug>/book` |
| Tickets and claims | `ticket/` (40) | Built: `ticket-*` is `/t/<link>`, `claim-*` is `/claim/<link>`. The saved ticket (`ticket-no-signal`) is built too, and off until the owner has tried it on real phones |
| Explore | `explore/` (26) | Built: this is `/explore` |
| Door | `door/` (52) | The drawings are final: this is `/door/<link>`, what a walk-in's phone opens from the crew's QR. Build it after Booking, as it pays the same way. It needs a short plan and the owner's yes before any code |
| Hosts and performers | `hosts/` (37) | Built: `host-*` is `/h/<slug>` for every host but a venue, which keeps today's page until its own is built, and `person-*` is `/p/<id>`, without the round photo until the API has one |
| Venues and held slots | `venue/` (78) | The drawings are final: `venue-*` is `/h/<slug>` for a venue, `hold-*` is `/h/<slug>/book/<id>`, the hour held and then booked. Build it after Home's frame and Booking, whose payment rules it shares. It needs a short plan and the owner's yes before any code |
| Sign in | `login/` (60) | Built: this is `/login`, all but its notice step, which waits for the owner's words |
| Account | `account/` (40) | The drawings are final: this is `/account`. Build it after Sign in, whose code field it uses, and after Tickets and Venues, which it opens. It needs a short plan and the owner's yes before any code |
| Company pages | `company/` (49) | Built: `careers`, `opening` (`/careers/<slug>`), `for-hosts`, `terms`, `privacy`, `delete-account`, and `not-found` for any address with no page. `app` (`/app`) is built in a pull request of its own, merged once the app in both stores does all it shows. `refunds`, `contact` and `ordering` wait for the owner's final words |

**What to build next is in [build-order.md](build-order.md).** Home's frame, navbar, button, sizes and footer (`web/src/app/(new)/_shell`) are what every other page uses. Booking, Tickets and claims, the Door and the held slot have a plainer frame, with a control in the corner and a slim footer: `_shell/plain.tsx`, as Sign in has it.

The drawings change here, in `main`. Pull before every step, and if `git log docs/design/website` shows a change to something already built, tell the owner and fix that first.

## What wins

1. The owner's own words in your chat.
2. The drawings. They are approved: build them exactly, never redesign, and ask the owner if one can't be built as drawn.
3. This page, then `build-order.md` for what comes next, then `home-plan.md`, whose first section corrects the rest of it.

## Hard limits

- Every merge and every deploy needs the owner's yes, each time. Merge only when `ci` is green on the exact head commit. Don't deploy from the building laptop.
- This repo is public. Nothing private goes in it: no keys, customer data or private notes.
- No new dependencies. No made-up numbers, events or proof lines on the live site.
- Never sort, group or rank anything by price.
- Payments: while money may still be moving, the only button is Check again. Refund lines come from `contract/src/money.ts`, never typed.
- The photos are samples, and some differ from the owner's own canvas. Real pages use the events' own pictures.

## Reading a drawing

Read exact sizes, colours and gaps from the HTML inside `data-new`, never from a screenshot. `pictures/` has the photos, the opal wordmarks and the banner art by name.

## The look

- **Every page has its own idea.** Share the basics below, never another page's layout, sections or shapes.
- **Spacing first.** 144 above a section (96 on a phone), 48 under a heading (32), edges 48 (20). On a laptop the three columns start at 48, 456 and 864, each 368 wide.
- **Ground:** charcoal `#121215`. No cuts, tear lines or rules between rows. 
- **One button:** a full pill (980px), padding 11 by 21, text 17, so 44 tall at every width, in Orbit's own colours and glass. Round ones are 44. One bright button a screen.
- **The page you're on** shows in the navbar by colour, never an underline: its link is `#8e7ecf` on charcoal and photos, and has `aria-current="page"`. The other links stay as they are. Home has no link of its own, so nothing is coloured there.
- **Text sizes:** laptop 15, 17, 21, 26, 36, 52, 72, 128. Phone 14, 16, 18, 21, 26, 30, 40, 64, and 17 inside buttons only.
- **Type:** Inverter for titles and numbers, DM Sans for text, Resolution only for tonight, today and tomorrow, big initials and the wordmark. Sacramento only for a name written in a venue's book. All are in the repo.
- **Photos** are 4:3 and in full colour. People and logos are round.
- **A photo on its own is lifted, never faded.** It stands whole with 6 px corners and Home's shadow: `inset 0 1px 0 rgba(255,255,255,.3), 0 34px 60px -12px rgba(0,0,0,.75), 0 10px 22px rgba(0,0,0,.5)`. Nothing is written on it. Only a banner (Home's), a card (Explore's, and Booking's ticket) or a run of several photos (the host's nights) may fade. Put the shadow on a plain box with the picture inside it, or the shadow darkens the words under it.
- **Motion:** 240 or 380 ms with `cubic-bezier(.2,.8,.2,1)`, only the moves on each page's `*-motion` drawing, and none when the person asks for less motion.
- No small label above a heading, no card inside a card, no icon inside a card, no dots between words, no rings, planets or orbit lines. Every fact once.

## Rules for the Event page

- Its idea is when the event is and how close that is, so the day is the biggest thing. It becomes On now, Ended or Cancelled, and the ticket follows: Book, then the waitlist, then no ticket. `event-as-it-nears` shows one event at six moments.
- Hosts must add a 3:4 poster, while the 4:3 photo is optional. With only a poster, the whole poster stands where the photo would (`event-poster`).
- **The opening** on a laptop and a tablet: the name and the photo side by side, then the day across the page, then the ticket. On a phone: the photo, the day, the hour, the name, the ticket.
- The refund answer is `refundLine()` in `contract/src/money.ts`. A cancelled event refunds in full, fee included.
- "Booking fee included" only where `feeIncluded` is on.
- A ticket type that is sold out or opens later stays listed, dimmed, with why, and can't be picked. Past four types, show two and "5 more tickets".
- On a phone the ticket has its own button. The bar at the foot is there whenever that button isn't on screen, from the first screen on if need be, and it names the picked ticket.
- 18+ and 21+ both show on the ticket.
- Sold out, closed, cancelled and ended name the host's next date with See it, from `GET /public/hosts/:slug/events`.
- Not stored yet: performers' photos. A hackathon's round times are typed text, so the hour ruler has to read them or leave them as words.

## Rules for the Booking page

- Its idea is that everyone who's coming is a number on the ticket.
- **The ticket** says the event, who's coming and the ticket type, each once, and never a price. On a laptop it's 240 tall. It's 776 wide for one and two people, so it ends where the second column does, then 102 wider for each person, and 1184 from six. From seven the numbers stand in two rows, at 52 instead of 72. Adding a person never moves the button that did it.
- A poster stays whole over its own blurred colours, which melt into the ticket.
- **The sum** keeps room for three rows (the ticket, Add a coupon, the booking fee), so the total and Pay stay at one height whatever is picked. With no ticket picked it says ₹0, with Pay off.
- The sum stands in the column right after what comes before it, so a page with less to ask has no hole in its middle.
- Pay that's off always has the reason under it as a link, which goes to the thing that's missing.
- While money may still be moving, the only button is Check again. A payment's news is the page's title.
- A refund's amount is in the title only. A cancelled event's ticket is dimmed and says Cancelled.
- A failed payment names its amount. If the hold has ended too, say the seat was let go.
- "Ask about this payment" is new: an email to `CONTACT` in `contract/src/notifications.ts`, with the payment's number already in the subject.
- Don't say nothing was charged unless the API says so. Don't promise when a bank will return a failed payment.
- A fest that asks for names (`askNames`) has a list of its own under the ticket, and the ticket prints each name.
- Ticket types come in the host's own order (`sortOrder`), never by price.
- Sold out, closed, not open yet and too young keep the event's ticket, with the ways on where Add a person was.
- On a phone a bar carries the total until the sum is on screen. It leads down to the sum, never straight to paying.
- **As built** (owner, 2 January 2027): it's one page, so the order is made when Pay is pressed, and Razorpay opens only when that order comes to the total on the page (`_book/ask.ts`, `paying.ts`). "Your seat was let go" is left out of `book-failed-late`, as events hold no seat while someone pays. A payment started on another phone or tab is said to be still open, without its ticket or amount, as the API gives only its number. The email's subject is "Payment order_…", and the phone's bar says "Check and register" on a free ticket.
- The tab keeps an order whose money may still land (`_book/kept.ts`), and a page that comes back asks about it once, before Pay can do anything. After that Check again is a tap.
- When an answer says the event has changed, Book reads it again by itself (`fresh` in `_book/actions.ts`) and not by a page refresh, which would put "can't load" over a refund's news if that one read failed.
- A code goes back in its field when the ticket type changes, as it may not be for that one. `book-coupon-on` draws a fee of ₹14.35, but each seat's fee is rounded, so it's ₹14.36.
- The Door, the held slot and today's venue page still wear `(flow)/old-book.tsx` and `old-book.module.css`. Delete both when those are rebuilt.

## Rules for the ticket page

- Its idea is two halves, getting there and getting in, which change places on the day (`ticket-through-the-day`). On a laptop both are always in view. On a phone the code comes first from the start's India day, or 6 hours before the start if that's earlier, until everyone is in or the event ends.
- **The code stays lit while the door can still scan it:** 24 hours before the start to 3 hours after the end (`doorShut` in `api/src/checkin.ts`). Once everyone is in, or the door has closed, it folds to one dark line.
- **On a laptop** the photo, the words and the code are three columns, with the host's word under the photo. With only a poster, the host's word goes below all three (`ticket-poster`).
- **The code's size:** as wide as its own quiet border of four modules allows, so 390 on a phone with the border (306 of code) and 368 on a laptop (288). Never wider: a scanner needs that border. Always dark on Pearl. The words under it stand on the code's own edge.
- On the day a phone shows the code, the greeting, Directions, the host's word, the photo, then the rest. Before the day the photo comes first.
- The greeting follows the clock: See you tomorrow, See you tonight, It's on now, 1 of 3 in, You're in, It ended at 10 PM, That was Thu 24 Dec. Straight after paying it's "Booked for 2, see you tomorrow" on a phone and "Booked, see you tomorrow" on a laptop. After a claim it's "It's yours, see you tomorrow". The link can't know those two, so Booking and Claim have to pass it on.
- The only thing shared from this page is the event, never the ticket's own link. Keep the page out of search and send no referrer, as today.
- `paidPaise` is null for a free ticket and for a claimed seat, so say "Nothing to pay", never "It was free".
- A link stops when the booking or the event is cancelled, or a free ticket is passed on whole. The page can't tell which.
- **As built** (owner, 2 January 2027): a stopped link's button says Get the app until the account page lists tickets. Account's own pull request turns it into See my tickets, to `/account` (`GetTheApp` in `_ticket/nothing.tsx`). One person who's in reads "Scanned".
- On a phone the code stays first until the door closes, as `ticket-just-ended` draws it, and it's lit from the day it's booked, as `ticket-team` does. So nothing anyone sees changes 24 hours before.
- Booking and Claim leave a note for the ticket's page (`_ticket/just.ts`): a cookie for that one address, gone in a minute or once it's read. It says booked or claimed, and the friend's first name. Never put it in the address, which is the ticket.
- The open page reads its ticket again by itself on the day, every 20 seconds while it's in view, through `/t/again`, with the link in the body. A read that fails changes nothing: only the API's own word ends a ticket that's on screen.
- **The saved ticket** is behind `TICKET_SAVED=1` in web.env, read for each request. A ticket is kept in the browser under a lock only its own link opens (`_ticket/keep.ts`), and a worker for `/t/` alone shows it when the network gives no answer (`_ticket/worker.ts`). Copies go at the door's close, once everyone is in, when the link stops, and when anyone signs out or in. The new account page must keep that: `forgetTickets` at sign-out, at delete, and where its session has ended. It must open a ticket with a full load too, never the router, as `Mine` in `_shell/plain.tsx` does for the way there: a page keeps its ticket as it loads. A change to what's kept (`Kept`) needs a new `v1`.

## Rules for the claim page

- Its idea is that a friend's ticket comes apart: their Indigo piece and a Pearl piece that says You. They stand 12 apart, with 8 px corners where they face each other. A whole ticket stays one Pearl piece.
- What's in the way is said on your piece, with the way on. The words come from the API's answers in `api/src/claims.ts`.
- The page knows the friend's first name only: no photo, no number of seats, and not whether it was paid. "Nothing to pay" is always true; "Paid for by Aarav" might not be.
- Signed out, say that Claim signs you in first.
- **As built**: the drawings' words stand in for the API's by its codes (`_claim/rules.ts`), and a test reads `api/src/claims.ts`, so a new answer there is seen. With no name for the friend it says "A friend", with no circle. A link that closed between looking and tapping says so, with See my ticket when they have one.

## Rules for the Explore page

- Its idea is the shape of the night: every kind is a card in a colour that is always its own, on Charcoal, and the kinds with most on are biggest and come first.
- **Colours:** Ink for Events and Hackathons, Indigo for Sports and Gaming, Iris for Comedy and Fests, Lilac for Meetups and Run clubs, Pearl for Jams and Workshops. A card that is a day with kinds mixed on it is `#1e1e22`, which no kind uses.
- **Who is wide** (laptop, three to a row): the kinds with most on, as many as it takes for every row to fill. Ten kinds: two. Nine: three. Eight: one. Seven: two. Six: three. Three: none. One sits left, the next right. On a tablet, two to a row, a wide card has the whole row.
- Kinds are ordered by how many are on, never by price. With fewer than two kinds that have two events each, cards are days instead. With a kind picked, cards are its days, all in its colour.
- **On a card:** the kind, its first event in full, two more, and All N when there are more. The words stand on the card's foot, 24 from it, and the photo takes the slack, so cards in a row line up. Down a card the gaps are 16, 24, 16, 24, 24.
- **What opens what** (`explore-what-opens`): the photo opens the first event, the kind's name and All N open the kind, a line opens its event. The photo's link is hidden from screen readers, as the event's own link says the same.
- How an event stands goes under its price, in the words of `contract/src/status.ts`. Sold out and Booking closed take the price's place, and the event's own words go quiet.
- The line under the place is one fact about the event: its language, its length, how often it repeats, or when it ends. Never seats.
- **Photos** melt into the card's colour with no edge. Every event has a 3:4 poster and a photo is optional (`explore-posters`): on a small card the poster is as wide as the card and melts at its foot, on a wide one it stands whole.
- Counts are exact up to the 50 events a search returns. Past that say "50+ on", and don't show a kind's count that can't be known.
- Filters keep their place and width. A picked one is lit, and pressing it again lets go.
- **Play at:** every hour keeps its place, only the picked one grows, and a taken place says from when it's free. It's on tomorrow's, quiet and empty pages too. It opens on the next hour with something free.
- On a phone, photos after the first card are shorter, and kinds with one event stand two to a row.

## Rules for the Door page

- Its idea is that the room's light says how the QR stands, so the crew can read it across a queue. The event's photo is a lifted picture whose lights have three steps:
  - **Closed** (used, run out, sold out, cancelled): almost black, no colour.
  - **To pay**, being checked, and already booked: dim, no colour of its own, tinted Indigo.
  - **Paid or Booked**: full colour and a little brighter.
- Full light is only for a booking made on this QR. Already booked stays dim. The light never stands alone: the big word says the same.
- **One foot for every state.** The big sum or word and its button share one line, with a label and a link under it, then two lines of small print, so the button is at the same height in every state. The foot stands on what the browser really shows (`100svh`), never under its bars: see `door-short-phone` and `door-short-phone-checking` at 660 tall. The photo stands in the room that's left between the title and the foot, and gets shorter as the lines grow. Under 96 of room it goes, and the words say it alone.
- **₹412 turns into Paid in its own place.** It stays 2 seconds or until it's tapped, then their ticket opens. Today's page leaves at once (`location.assign` in `view.tsx`).
- The refund line (`noRefund` in `door.ts`) stands above the sum, so it's read before Pay.
- Rupees are big and paise small beside them. Screen readers get the whole amount once.
- While money may still land there is no Pay, only Check again, as in `door.ts`. While Razorpay's window is open the button says Waiting… and is off.
- While a payment is checked, the light may breathe, but only a little: it must never look like Paid. It's still for people who ask for less motion.
- A last payment that's still open can outlast this QR, so that state says to ask for a new one.
- With questions to answer, the phone's bar with the total shows only until the sum is on screen. It leads down to the sum and never pays.
- **An event with only a poster:** the poster itself, with the same three steps of light.
- The Door has no navbar links and no footer: the wordmark and Close.

## Rules for the host page

- Its idea is that a host is their nights: everything they have coming up is one long picture, each night's photo melting into the next, with its words under its own part. No cards, no lines between, no colour per kind.
- **The joins:** neighbours overlap by 40, and each photo is nearly dark by then, so nobody shows through anybody. Each part fades on its own with a CSS mask: read the stops from the drawing.
- **How wide a part is** on a laptop: three nights stand on the page's columns, 408 apart. More than three are 376 apart, so the fourth looks in from the side. Two share the width, 612 apart. One isn't a run, so its photo is lifted, with its words beside it. The first and last parts run to the screen's own edges. It scrolls sideways at every width, by touch, trackpad, keys and the round arrows.
- **Every event has a 3:4 poster and a photo is optional** (`host-posters`): the poster is as wide as its part and melts at its foot and sides, over its own blurred colours.
- The API sends only the next date of a weekly or monthly show, so say how often it runs: `series` on the event and `repeatLabel` in `contract/src/series.ts`.
- All N dates (from five) puts a list in the picture's place. Each month reads down its own column.
- Price is one size everywhere. Sold out, Waitlist open and Opens Sat 9 Jan take its place, in the words of `contract/src/status.ts`.
- "Their new events land on your Home" shows only once they follow. When Follow fails, the reason stands in the same place.
- Followers and loved by are left out when the API sends null (under 10).
- With nothing coming up, the host's banner stands there, lifted, with its words beside it.
- Once Follow has scrolled away, a bar brings it back with their next night (`host-scrolled`).
- While a page at `/h/` loads, a host can't be told from a venue, so it shows only what both have: the name, two lines and the picture (owner, 2 January 2027).
- **Hear them first:** nothing loads from YouTube, Spotify or Instagram until it's tapped, as today. Each player keeps its own shape (`host-clip-playing`), the sizes in `player.module.css`.

## Rules for the performer page

- Its idea is a name on a bill, like the back of a tour shirt: the nearest date is the biggest, and each after it a size smaller, 72, 52, 36, then 26 on a laptop.
- **The nearest show has its photo**, beside its words on a laptop and a tablet and above them on a phone. It's lifted, and no words stand on it. It belongs to the show, so never put it by the performer's name: whoever is in it may be someone else. Later dates are words only.
- The API has no photo of a performer yet, so `person-no-photo` is the page to build first. The round portrait is for when it has one.
- `GET /public/people/:id` sends every date of a weekly show, up to 100. Show each series once, at its next date, by `series.id` (an API from before it: by its words). Say Every Friday only when they're on two or more of its coming dates.
- A past event more than six months old says its year, here and on the host page.
- The venue's name is on every row. Its area, and the host, are left out when the row above has just said them.
- There is no Follow for a performer.
- Can't load, not found and link copied look as they do on the host page.

## Rules for the venue page

- Its idea is the book at the venue's desk: a page for the day, a line for every hour, and what there is to book as index tabs on its edge. The page is Pearl paper with the next pages under it. No drawn pitches or courts.
- **A free hour is an empty line, and only a line can be tapped.** It's a start by `startsFor` in `web/src/app/(home)/slots.ts`, for the hours and how many that are picked. An hour that can't be one is grey, with no line, and says why: Taken, Only 2 left, 1 hour only.
- How long and how many stand at the top of the page, as they decide which hours are grey.
- **Where things stand:** on a phone and a tablet the book comes before the photo. On a laptop the photo is lifted beside it, whole, with their tops level. With no photo the book takes two columns and the words the third.
- **Columns of hours:** one up to seven lines. More than that, two on a phone. On a laptop and a tablet, two up to fourteen and three from there. Every line is 44 tall or more.
- Your pick is one block over its hours with You on it, in pencil. Over a column's end it goes on at the top of the next.
- Off-peak prices stand on their own lines, and the foot says which hour costs what.
- On a phone a bar carries the total only while the page's own Book slot isn't on screen. It leads down to it and never books.
- When nothing was held but the pick is still good (`kept` in `refusal`), the button says Try again.
- Not taking bookings, closed, full and couldn't load all say so inside the book, where the lines were.

## Rules for the held slot and the booked one

- **The name on the line says how it stands:** pencil while it's held, fainter in the last minute, ink once it's booked, rubbed out when it lapsed or was let go, crossed out when it was cancelled, refunded or a no-show. Taken stands in its place when someone else has it. The title always says the same in words, and so does the line under the name: the look is never the only way.
- The name keeps its size and its place from pencil to ink. Once it's booked, the QR and its code join the page, right under the time on a phone.
- **The name** is `me.name`, or You when there is none, with the email or phone under it. Sacramento has Latin letters only: a name in Telugu or Devanagari takes Noto Sans from `tokens/fonts`, in the same pencil or ink. A long one gets smaller, then takes a second line.
- The clock is the title until something happens to the money. It runs on the API's clock (`leftMs`), never the device's.
- While money may land there is no Pay, only Check again, as in `slot.ts`.
- **New words, before Pay:** the cancel line also says the booking fee stays. With the fee inside the price the order doesn't name it, so no amount is given there. Change `cancelLine` and its test.
- A failed payment says what `FAILED_LATE` says: if money left their account, their bank sends it back. Never say nothing was charged for it.
- When the hold can't be checked, don't show a time.

## Rules for the sign-in page

- Its idea is one big field that never moves. The phone number or email, the code, the name and the date of birth are each asked and answered in it, and the question turns into the answer. Signed in, it turns Pearl with their name for about a second, then the page goes on.
- **Nothing moves between steps.** The field is 128 tall and starts at 219 (84 and 142 on a phone). The photo starts at 464 (470 on a phone). So every line stands under the field, never over it, and a title is one line on a phone. Keep the height of the words under the field, even when there are none.
- **Only what's shown changes.** The steps, their order, `actions.ts`, the cookies, `safeNext` and the Turnstile check stay as they are. Errors are the API's own words, through `said()`.
- **What they came for** comes from `next`, read on the server: the event, venue, host or ticket, with its photo, name and time. Show only what that page already shows someone signed out. When there's nothing to show, it's one event on tonight, and no photo if there is none. Suspended, closed, under 18 and a deleted account have no photo.
- **The code** is one real field under six places, so pasting and the phone's own offer work. The sixth digit sends it. A refused code clears itself, keeps the field ready to type in, and still says where it was sent. The message shown beside it has dots: never a made-up code.
- Nothing is said about an account until its code is proved.
- **Name, then date of birth,** one at a time. The API still takes both together (`signUp`), so the page keeps the name, shows it on the second step with Change name, and goes back to the name when the API refuses it. The date is the browser's own date field.
- **Then the notice,** "What we keep, and why" (`login-notice`), a step of its own before any account is made. Agree and join is the only thing that runs `signUp`; the date's button is Next. What's agreed is kept as a row of its own in `legal_acceptances`, beside the Terms'. Its words are the owner's to settle: ask before building, and for the other languages its link promises. A refusal that comes after it (`login-just-taken`) is said on it; a refused name still goes back to the name.
- **Is this you?** comes up the first time a number signs in on a new browser, so many people see it. Show the name as the API sends it, hidden or "An account". Say that starting fresh takes the number off the old account.
- Never promise that email works: it only helps when the account has one. The words are "Have an email on your account? Use it instead."
- A number that's on another account is said at the number, with Change number as the way on.
- "Sending…" and "Checking…" are at full strength on a glass button. Only a button that can't be used is dimmed. The ring is there whenever the field can be typed in.
- `login-scan*` shows only with `QR_SIGN_IN=1`, on a laptop.
- **As built** (owner, 2 January 2027): until the notice is there the date's button makes the account, so it says Create account. A date that isn't one says "Check the date. It needs a real day, month and year.", as the browser's field never tells the page what was typed. Where a drawing says one of the API's sentences another way, the drawing's is shown, for that exact sentence only (`saysOf` in `_login/rules.ts`, and its test reads the API's source).
- Beside the field, only a verified host's picture is shown, and the others have their words alone: anyone can open a host, and a poster there could ask for the code in Orbit's voice.
- "See your ticket" comes from a note kept in the tab (`PAYING` in `app/words.ts`), never the address. Booking and the Door leave it when someone signed out while their payment was being confirmed. Keep that when they're rebuilt.

## Rules for the account page

- Its idea is your calendar, opened at your next plan. Each plan's photo sits on its day, one picture runs across a fest's days, and an empty week is only a line of numbers. It shows this week and the next four, then only weeks with something in them (`account-many-tickets`).
- **Where it comes from:** `GET /me/tickets`, `GET /me/slots` and `GET /me/saves`. The website's account shows none of them today. Slots come only while they're ahead, so Past tickets has none.
- **The open plan** is the next one to start, unless a day is picked. On a laptop it's the first column and the calendar takes the other two. On a phone it opens under its own week, with the time, the name and Open ticket before the photo, so the button is on the first screen whatever else the page says. The one exception is a laptop while the account is set to go: Keep my account comes first.
- Open ticket leads to `/t/<link>`, and for a slot to `/h/<slug>/book/<id>`.
- A day with a plan can be tapped, by its photo or its number. The open day has a Pearl pill. Today is the word Today over its column. Lilac is for the day an account goes and nothing else in the calendar.
- **A moved event:** the API doesn't send the old date, so never show one. `changeRefund` has what comes back and until when.
- A day pass shows across all the fest's days, as the API doesn't say which day it's for.
- **Nothing booked:** the big photo is the nearest event they saved, and the list below has the others. Only someone with nothing saved sees one of Orbit's.
- The star takes a saved event off, with Undo in its place (`/me/saves/remove`, `/me/saves/restore`).
- Sign out stands by the name, on every size.

## Rules for deleting an account

- It's the same calendar, and the day the account goes is lit on it. That day comes from the API (`GRACE_DAYS`, `dueAt`).
- The three lists are `contract/src/deletion.ts`, printed as they come. Never shorten or reword them.
- **Their own tickets are named above the lists:** the ones before that day still work, one after it will be cancelled that day with everything back, and one already under way that day is cancelled with nothing back (`account-delete-under-way`). Say "will be", as nothing is cancelled before that day, and keeping the account keeps the ticket.
- The last button says Delete account, and the date stands right under the code. Here the sixth digit doesn't send by itself: only the button does.
- Keep it is the bright button, and the way to delete is always there beside it, in plain words.
- Someone held for signing in on a new phone, with no email, is sent to the app, which can confirm them with Google, Apple or a passkey (`account-delete-held-no-email`).
- While a request runs, Keep my account says "Keeping it…" and Cancel is off.

## Rules for the company pages

- **Get the app** (`/app`): three real phones, each doing something only the app does. Before it goes live, the app in both stores must do all three: open a ticket with no signal, pass a seat on, and send the push. The QR is today's app link.
- **For hosts:** the sum opens the page. What's typed goes through `feeTerms()` in `contract/src/money.ts`, for both plans at once, with Indian commas. The phones show an example, and say so: no counts, and no made-up numbers anywhere. Under the sum it says "You start on the first, and can switch in the app" (owner, 2 January 2027), not the drawings' "You choose one of the two when you start": a new host is on 3% + 2% until an Admin changes it under Money.
- **Careers:** the roles come in right under the headline, by city, A to Z. An opening has no photo, so none is shown for it.
- **An opening:** you apply by finishing a letter. Every blank is a real field with its own label and autofill. Bright ones are needed (name, email, résumé) and quiet ones aren't. An error stands under its own blank, the page moves to it, and one line says it again beside Send. Once it's sent, the letter reads as plain sentences.
- **Delete account** (`/delete-account`) is the app stores' link and must never move. The three lists are `contract/src/deletion.ts`, as they come. The steps in each app must match the apps.
- **Refunds, Contact and How Orbit orders events** are new: `refunds`, `contact` and `ordering`. Their paths and their last words are the owner's to settle. Every rule on them is the code's, so when one changes, change the page with it: `REFUND_CUTOFFS`, `HOST_FOR`, `MOVE`, `CHANGE_REFUND_FOR`, a venue's `cutoffMinutes`, `/public/big` and `/public/loved`. "Hosts can't pay for it" is true only while staff set Promoted (`contract/src/content.ts`).
- **Terms and Privacy:** the words are the ones in today's pages, and stay there. Only how they read changes. The contents list scrolls by itself on a laptop and in its sheet on a phone, and keeps the section you're in, in view.
- **Not found:** what's on tonight, else tomorrow, else the days after, and never more than there is (`not-found-quiet-night`). When something broke on Orbit's side, it lists nothing.
- The footer will need links to the new pages. It's on every page, so ask the owner first.
- **As built** (2 January 2027): a wrong address is a real 404 on the not-found page, where it used to open Home; only `/coming-soon` and `/waitlist` still do. That page can't ask who's looking, so it lists nothing that's 21+. City buttons come from the fourth city on. A new page's own rules go in `_company/page.module.css`'s way, and `app/global-not-found.tsx` keeps its imports in the order every page has, or the build puts `globals.css` after every page's own sheet.

## Running it with made-up events

The sample server has the drawings' own names. Two terminals, from the repo:

```bash
node docs/design/website/sample-api.ts
```

```bash
cd web && ORBIT_API_URL=http://localhost:4060 node_modules/.bin/next dev -p 3060
```

Then open http://localhost:3060. Useful pages: `/`, `/explore`, `/h/punchline-collective`. To see a page signed in, set two cookies on localhost, `ob_a` and `ob_r`, both to `sample`.

To see an answer sign-in rarely gets, tell the sample API what to say, then put it back with `{}`. It has one scene for everyone who's using it:

```bash
curl -X POST localhost:4060/__scene -d '{"rules":[{"m":"POST","p":"^/auth/code/verify$","s":400,"b":{"error":"codeExpired","message":"That code has expired. Send a new one."}}]}'
```

If you drive the page with a script in a headless browser, Next's dev client may reload it over and over. Use a production build for those checks.

## Before you call a step done

- At 390, 768, 1080, 1280 and 1920, put a screenshot beside the drawing and compare every line of text, size and gap.
- Safari as well as Chrome. Keyboard only, and with less motion on.
- Paste `audit.js` in the console: nothing under 44 to tap, no low contrast, at most eight text sizes (nine on a phone, where the button's 17 is the ninth).
- `pnpm --filter @orbit/web test` and `pnpm --filter @orbit/web typecheck`.
- Have a different model review the change before the owner sees it.
- Show the owner the screenshots, say in plain words what is done and what isn't, then ask.
- Say in the pull request what can't be built as drawn and what you suggest instead.
