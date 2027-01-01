# Orbit app redraw: build plan

The owner accepted this plan on 2 January 2027. "You" is the owner. The slices are in [slices.md](slices.md), and the details that can't be built as drawn are in [not-as-drawn.md](not-as-drawn.md). The drawings are beside this file: open `index.html`.

## In short

The whole phone app is rebuilt to the 497 locked boards in 96 small pull requests, called slices here. The Apple Watch app follows in 8 more, as its own project.

The slices are grouped into 16 stops. At the end of each stop you try that part on your phone.

- **Shared parts come first:** the ticket, photos, buttons, the bar, sizes and motion. Two risky photo effects are tried on a real iPhone and a real Android device before any screen uses them.
- **Each new screen takes the old one’s place** on main, and the old code goes in the same pull request. There are no hidden copies.
- **Nothing reaches people until one store release,** at stop 16. The app has no way to update itself outside the stores.
- **Android, iPhone Duo, tablets, large text and less motion are part of every slice.** They are never left for the end.
- **11 small API changes** come just before the screens that need them. None of them breaks the 1.0.0 app.

Nothing is built yet, and nothing in this plan has been tried on a real phone.

## What the owner decided

| # | Decision | Waits on it |
|---|---|---|
| 1 | What's already finished on main goes out first, as 1.1.0, once 1.0.0 is approved and tried on a phone. It's built from the last commit before S01 merges, never from main after that. | Nothing |
| 2 | The app is built on the owner's Mac, while the other laptop does the website. An iPhone build needs a Mac. | S01 |
| 3 | Ordinary slices merge without asking each time, when `ci` is green on the head commit and a different model's review is clean. The 30 slices on sign-in, money and seats (marked "strictest review") are asked one by one, and so is every deploy. | Nothing |
| 4 | heyorbit.in links to events, hosts and tickets open the app. iPhone links also need a web deploy, which waits for the release. | S02 |
| 5 | Sample photos never ship. The app uses photos the website already uses. | S26, S59 |
| 6 | A Promoted pass stands second in Home's stack, whatever its hour. The stack runs soonest first, so a late one would never be seen. | S15 |
| 7 | HQ's featured picks and wide ads are left off the new Home. Only the From Orbit band shows. | S20 |
| 8 | "Ask to host an event" starts from a row at the end of Help. | S77 |
| 9 | Delete account shows the full lists Orbit uses today, under the drawn headings, as they match the privacy page. | S78 |
| 10 | iPad stays off in the redraw release, as it can't be turned off again. The tablet screens are built anyway, for Android tablets. | Nothing |
| 11 | The Watch hears news through the iPhone, so "You're in" can be a little late. | W2 |

## Rules every slice follows

Each slice covers every size and setting for the part it builds, before it merges.

|  | What every slice does |
|---|---|
| Phones and iPhone Duo | Under 700 wide the bar is at the foot. That covers small Android phones (360), iPhone (402), and the Duo shut (466) and open (669). |
| Tablets | From 700 the navigation stands on the left edge and the page starts at 128. From 1000 a page may have two columns. iPad stays off. |
| Android | Where words stand on glass, Android gets a solid panel, as it has no blur. The bar rides on the keyboard. The back button closes the top thing first. |
| Large text | Words grow with the phone’s setting and things stack. Nothing shrinks. Words that end in dots can be read in full one tap away. |
| Less motion | Every move has a still form. No move runs over 400 ms. |
| Screen readers | Every swipe, hold and flip also has a button or a menu. Anything you tap is at least 44 wide and tall. |
| Photos | 4:3, or a 3:4 poster whole. Each one is tried with a white poster, a yellow one with words, a bright photo, a dark one and none. |

Five more rules keep the build safe:

- **The partner apps and HQ don’t change.** They share the `mobile/` folder with this app. New parts go in `app/src/look/` instead.
- **Money and sign-in keep their rules.** Each flow stays one piece of code. Only its look changes.
- **API changes only add.** The 1.0.0 app ignores the new fields and is never forced to update.
- **No new library for the screens.** What’s installed can draw all of it.
- **Two builders at most,** and one heavy command at a time, as the building Mac is small. GitHub runs the full checks.

## Shared parts first

Every screen is made from the same parts, so a fix in one place reaches them all. They live in `app/src/look/` unless the table says otherwise.

| Part | What it does | Lives in | Slice |
|---|---|---|---|
| Sizes | Text sizes, spacing, corners, and the colour a pass takes from its hour | `sizes.ts` | S01 |
| Photo | 4:3, a whole 3:4 poster, or square. The Event page’s fade, the fade into a pass or ticket, and no colour | `Photo.tsx` | S01 |
| Look page | Every part on one page, in development builds only, for the first phone trial | `app/src/app/look.tsx` | S01 |
| Words, buttons, panel | Text with its large-text limits, glass pills and circles, and a panel that is solid on Android | `T.tsx`, `Button.tsx`, `Panel.tsx` | S03 |
| Widths and motion | Where the bar or the left navigation stands, and every timing | `app/src/window.ts`, `motion.ts` | S04 |
| Page frame | The ground, Back, and room for the bar | `Page.tsx` | S05 |
| The bar | The glass bar at the foot: words, buttons, “are you sure?”, errors, and riding on the keyboard | `Bar.tsx` | S06 |
| The ticket | Photo, punched holes, bites, a stub a person, the QR, and no colour when it’s over | `Ticket.tsx` | S07 |
| Ticket’s family | The lying ticket, a torn stub, the paper receipt, the refund track | `Lying.tsx`, `Stub.tsx`, `Receipt.tsx`, `Track.tsx` | S08 |
| What you tapped | Lets sign-in show the event or host you were about to act on | `app/src/session.ts` | S09 |
| Tab bar and orb | Home, Search, the orb and its line; on the left edge on tablets | `TabBar.tsx` | S13 |
| The pass | An event in its hour’s colour | `Pass.tsx` | S14 |
| Growing panel, letter slider | Location and Save grow from what you tapped; the A to Z slider | `Grow.tsx`, `Letters.tsx` | S21, S22 |
| Notes | Short messages in the tab bar’s place | `app/src/note.tsx` | S24 |
| Small screens, Save | The frame for Where, agenda and the rest; the Save panel | `Small.tsx`, `SavePanel.tsx` | S36, S39 |

**Two photo effects go on trial first, in S01.** Each has a fallback inside the Photo part, so no screen would change.

- **Photos without colour:** this version of React Native can’t do it on iPhone in the usual way. A grey layer that takes the colour out should work on both phones.
- **The Event page’s fade:** the photo’s edge rows, stretched and blurred. Android is the one to watch, for speed.

## API changes, in the order they’re needed

Each one is its own slice, merged and deployed before the screen that needs it. If a field is missing, the new app leaves that line out.

| Slice | What the API adds | Needed by | What the 1.0.0 app sees |
|---|---|---|---|
| S10 | A place’s cheapest hour and next free time; events per city; areas that have something on | Home S19, Location S21, Search S28 | Nothing new |
| S11 | “Thanks for coming” goes only to people who were let in | Home S18 | The same message, to the right people |
| S25 | When a host joined, and how many people loved it | Search S27 | Nothing new |
| S41 | When each shared seat was let in; where a refund stands | Booking S47, Tickets S49 | Nothing new |
| S42 | An event’s old date and place after a move (new database column) | Tickets S53 | Nothing new |
| S43 | A place’s fee, name and photo before you pay; the free-slot alerts you’re waiting on | Places S54, S55 | For a paused place, a clearer message |
| S58 | Which limit was hit when there were too many tries | Sign in S63 | Nothing new |
| S69 | A payment’s photo and why money came back; the waitlist on saved events | Account S71 | Nothing new |
| S70 | Orbit’s answer to a hosting request also reaches the Orbit app | Account S77 | A row that opens today’s form |
| S84 | The facts behind an inbox message: the amount, the day, the name (new database column) | Inbox S85 | Nothing new |
| S90 | The hour’s colour for the live view | Live view S94 | Nothing new |
| W7 | Buttons and a picture on a push message | Watch | The same words as now |

S11 fixes something that’s wrong in the live app today, so it went first. It’s merged, in pull requests 611 and 613, and waits for an API deploy.

**No API deploys while 1.0.0 is in App Review.** 

## The order, and where you look

Home comes first, so you see the new app early. Money and sign-in come after the shared parts have been proven on simpler screens.

At each stop you open that part on your phone and try what the building Mac can’t show: real glass, the keyboard, large text, less motion, and speed on Android.

All 104 slices, with their boards, files, sizes and checks, are in [slices.md](slices.md).

## Widgets, lock screen and live view

Six slices, S90 to S95, once the ticket has its final look. Today’s widgets are already on main, so this redraws them and adds no new ones.

| Slice | What it builds | The limit |
|---|---|---|
| S91 | The ticket widget on iPhone, in every size | The punched holes are dark dots. iPhone can’t cut real holes in a widget. |
| S92 | A moved or cancelled ticket, nothing booked, the week, and the one-colour looks | A widget changes only after Orbit has been opened. |
| S93 | The lock screen shapes. The round one empties instead of being a ring. | iPhone only. |
| S94 | The live view and the island | iPhone moves it by itself. An update sent by the API has no photo, as drawn. |
| S95 | Android’s own widgets | No lock screen and no live view. A cancelled ticket stays in colour and says Cancelled. |

The icon’s long-press menu already matches its board, so it needs no work. The widgets keep their names, as the ones people have placed depend on them.

## The Apple Watch app, a separate project

The Watch starts after the redraw is out, as 8 slices and its own release. React Native can’t make a watch app, so this one is written in Swift, Apple’s own language.

**Where it lives:** in `app/targets/watch`, added to the iPhone project at each build by a small build tool, `@bacons/apple-targets`. The iPhone project is made fresh every time and isn’t kept in the repo, so anything added by hand would be lost. Nobody has checked yet that the tool works with this version of Expo, beside the widgets. If it doesn’t, a small tool of our own does the same job, and no Swift is lost.

1. **W1:** an empty watch app, built onto your watch. This proves the setup before any screen is drawn.
1. **W2:** the iPhone sends the watch your tickets, their QR codes and small photos. The watch sends back Save, Remove and Loved it.
1. **W3:** the roll of tickets and everything inside one.
1. **W4:** at the door.
1. **W5:** near you, saved, Loved it, and when something’s missing.
1. **W6:** the watch faces.
1. **W7:** messages with buttons and pictures.
1. **W8:** its release.

Four things it can’t promise:

- “You’re in” comes through the iPhone, so it can be late.
- The watch won’t open Orbit by itself in the last hour. It opens on the QR when you open it.
- “Open on iPhone” can’t bring the iPhone app to the front.
- The builder can’t try any of it. Every check is yours, on a real watch.

## Builds, and what you do by hand

One development build at the start is enough to follow all the screens. After it, each new screen loads onto your phone from the building Mac with no rebuild, until the widgets.

| Build | What’s in it | Why it needs a build |
|---|---|---|
| 1.0.0, and any urgent fix to it | Today’s app, from commit b74c9c99 only | Main has moved on since. |
| 1.1.0 | What’s finished on main today | Coupons, widgets and the rest reach people only through the stores. |
| A development build, after S02 | The launch picture, link settings, and the widgets already on main | Native settings can’t be loaded from the Mac. |
| A second development build, in stop 15 | The redrawn widgets’ first looks | They’re built into the app. |
| The redraw release, at stop 16 | Everything from S01 to S96 | The whole new app goes out at once. |
| The Watch release | The iPhone app with the Watch app inside | A watch app ships inside its iPhone app. |

Your steps, in order:

1. After S02, make the development builds: your iPhone, and an Android device. Your Android tablet will do for speed, and a small Android phone is worth borrowing.
1. Open the look page on both. Say whether the photo without colour is truly grey, and whether the Event photo’s fade is clean and smooth. No screen uses either before that.
1. At each stop, try that part and say yes or what’s wrong.
1. Say yes to each API deploy.
1. In stops 7 and 9, pay for one real ticket and one real slot, by UPI and by card, and ask for one refund.
1. Before stop 8 ends, ask a Telugu reader to confirm the line on the ticket.
1. In stop 14, change any saved Ask Orbit suggestion in HQ that it can’t answer, such as “Turf slots tonight”.
1. At the release, make new store pictures and review notes, build, and submit. Then deploy the web change for iPhone links, once 1.0.0 is seen to cope with them.
1. Before the Watch, add its ids in Apple’s portal and have a watch at hand.

## How each slice is checked against its boards

The tool that photographed today’s app for the drawings can photograph the new screens too. It runs the app’s real code in a browser with the boards’ own sample data, so a built screen and its locked board can be laid side by side.

1. The builder photographs every board the slice owns, at six widths: 360, 402, 466, 669, 800 and 1280.
1. Each photo is laid beside its locked board. Edges, gaps, text sizes and tap sizes are measured on both.
1. The Android and less-motion versions are photographed too.
1. New rules get small tests, and GitHub’s checks must be green.
1. A different model reviews the change. Sign-in, money and seats get the strongest one.
1. What the browser can’t show goes on your phone list for that stop.

The browser can’t show real glass, the keyboard, the phone’s own questions, large text, widgets, or a slow Android phone. The Duo is checked at its two sizes in the browser only, so it needs a look on a real one.

## What won’t match the drawings exactly

Thirty details on the boards ask for something Orbit can’t truthfully say, or a phone can’t draw. The full list is in [not-as-drawn.md](not-as-drawn.md). These six matter most:

| Drawn | What’s true | What gets built |
|---|---|---|
| A show that moves by an hour and a half offers all the money back | The rule gives money back only after a move of more than two hours, or a new place | “It changed”, with the new time lit and no money offer |
| A name on the ticket says “In, 10:05 AM” | The door counts people in. It doesn’t record which name came in. | The count: “3 of 4 in, first at 7:12” |
| A refund’s last step is “In your bank” | Orbit knows when the money was sent, never when it landed | “With your bank” |
| “Back to Google Pay” on an old refund | How you paid isn’t stored | “Back to how you paid” |
| Typing any area finds its city | Orbit has no list of areas | Areas that have an event or a place on Orbit |
| An event opens out of its pass as one moving shape | The app has no such move, and it’s the riskiest one drawn | The photo grows while the page fades in |

## What could go wrong

- **A money flow breaks while its look changes.** Each flow stays one piece of code, its tests are walked by hand, and you make a real payment.
- **The redraw takes long, and 1.0.0 needs a fix.** Fixes are made on a branch from the released commit, never from main.
- **A drawing changes after its screen is built.** The drawings change here, in `main`, so a builder pulls before every slice and looks at `git log docs/design/app`.
