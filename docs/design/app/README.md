# The redrawn Orbit phone app: drawings to build from

Open `index.html` in a browser. Each file is one state, or a few of the same kind side by side. All 497 are approved by the owner. None of them is built yet.

| Group | Folder | Drawings |
|---|---|---|
| Home | `home/` | 51 |
| Search | `search/` | 46 |
| Location | `location/` | 28 |
| Event | `event/` | 50 |
| Event, smaller screens: where, agenda, refunds, save, report | `small/` | 47 |
| Opening the app: launch, welcome, gates, asks | `start/` | 51 |
| Sign in | `sign/` | 61 |
| Account | `acct/` | 32 |
| Booking and paying | `book/` | 21 |
| Tickets, names, refunds and claims | `tix/` | 24 |
| Places to play | `play/` | 21 |
| Hosts, performers and rooms | `host/` | 24 |
| Inbox and Ask Orbit | `inbox/` | 20 |
| Outside the app: widgets, lock screen, live view, Apple Watch | `out/` | 21 |

**Start with [build-plan.md](build-plan.md).** It says what was decided and the order. [slices.md](slices.md) has the 104 pull requests, each with the drawings it builds. [not-as-drawn.md](not-as-drawn.md) has the thirty details that are built differently, and why.

The drawings change here, in `main`. Pull before every slice, and if `git log docs/design/app` shows a change to something already built, tell the owner and fix that first.

## What wins

1. The owner's own words in your chat.
2. `not-as-drawn.md`, where a drawing asks for something Orbit can't truthfully say or a phone can't draw.
3. The drawings. Build them exactly, never redesign, and ask the owner if one can't be built as drawn.
4. `build-plan.md`, then `slices.md`.

## Hard limits

- This repo is public. Nothing private goes in it: no keys, customer data or private notes.
- Merging and deploying follow decision 3 in the plan: sign-in, money, seats and every deploy are asked one by one.
- Never change `mobile/`, the partner apps or HQ for the redraw.
- The photos here are samples, and some differ from the owner's own drawings. None of them ships. Real screens use the events' own pictures.
- The phone around each screen is only a plain outline. It isn't part of the design.
- Names, numbers, codes and UPI IDs in the drawings are made up.

## Reading a drawing

Read exact sizes, colours and gaps from the HTML inside `data-new`, never from a screenshot. `data-screen` is the screen itself, without the phone around it: 402 by 874 on an iPhone, 360 by 760 on a small Android phone, 466 by 678 and 669 by 951 on an iPhone Duo shut and open, 800 by 1280 and 1280 by 800 on a tablet. `pictures/` has the photos, icons and fonts by name.

## The look

- **Every page has its own idea.** Share the basics below, never another page's layout.
- **Spacing first.** Edges are 20 on a phone. Copy the gaps as drawn.
- **Ground:** charcoal `#121215` on every page, with no coloured ground. Colour comes from the photos, the passes and the tickets.
- **One button:** a full pill, 44 tall, padding 11 by 21, text 17, on glass. One bright button a screen. Anything you tap is at least 44.
- **Corners:** the iPhone's continuous curve on cards, tickets and panels only. Never on a button, a pill or a field.
- **Type:** Inverter for titles and numbers, DM Sans for text, Resolution only for big initials.
- **Photos** are 4:3, or a whole 3:4 poster, never another shape. Nothing is written on them. Try each place with a white poster, a yellow one with words, a bright photo, a dark one and none.
- **The Event page's photo** shows whole, edge to edge. Only the colours along its top and bottom edge run on and fade, and they're gone by the event's name.
- **Motion:** nothing over 400 ms, only the moves on each group's `*-motion` drawing, and a still form of each when the person asks for less motion.
- **On tablets** the navigation stands on the left.
- No rings, planets, orbit lines or decorative symbols. No icon inside a card, no card inside a card, no small label above a title, no dots or arrows between words. Every fact once.
- Say "events", never "nights". The word for taking something away is Remove.
