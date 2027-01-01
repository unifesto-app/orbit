# The order to build the new website in

Written on 2 January 2027. The drawings of every page are final. Read [README.md](README.md) first: what wins, the hard limits and each page's rules are there. When the owner says something else in your chat, that wins.

## Where it stands

The new Home and the new Event page are built, in draft pull requests that wait for the owner's yes. Look at GitHub for how each one stands now.

| Pull request | What it is | Sits on |
|---|---|---|
| [603](https://github.com/unifesto-app/orbit/pull/603) | A day's list, in the API and Explore | `main` |
| [607](https://github.com/unifesto-app/orbit/pull/607) | A repeating event's other dates, in the API | 603 |
| [604](https://github.com/unifesto-app/orbit/pull/604) | The new Home, hidden, with the frame every page uses | `main` |
| [605](https://github.com/unifesto-app/orbit/pull/605) | The city sheet, for the day Home goes live | 604 |
| [606](https://github.com/unifesto-app/orbit/pull/606) | Home goes live | 605 |
| [608](https://github.com/unifesto-app/orbit/pull/608) | The new Event page, hidden | 606 |
| [609](https://github.com/unifesto-app/orbit/pull/609) | Event goes live | 608 |

## First, clear the pile

1. Ask the owner for their yes to merge 603, 607 and 604, in that order, once each is green on its latest commit. Say in simple words what each one changes for people. 604 changes no page people use.
2. Then move 608 onto `main`, so the hidden Event page no longer waits for Home to go live. 605, 606 and 609 stay as go-live pull requests.
3. Give the owner a short list of what to look at on an iPhone, for Home and for Event. Safari hasn't been checked.

Don't start another page on top of these.

## Then two sessions, side by side

| | Session 1: signing in and paying | Session 2: looking around |
|---|---|---|
| 1 | Sign in | Explore |
| 2 | Booking | Hosts and performers |
| 3 | Tickets and claims | Company pages |
| 4 | Door | |
| 5 | Venues and held slots | |
| 6 | Account | |

Session 1 goes strictly in this order: each page uses the one before it. Session 2's pages don't need each other, and only need the frame in 604.

## For every page

1. Read its drawings, its rules in the README, and today's page in the code.
2. Write the owner a short plan: the steps, what the API lacks, how it goes live, and any question only they can answer. Wait for their yes.
3. Build it at a hidden address, as `/home-next` was. Build the drawings exactly, and never redesign.
4. Check it beside the drawings on a phone, a tablet and a laptop. A different model from the one that wrote it reviews it. Sign in, Booking, Door, Venues and Account handle accounts and money, so they get the strongest reviewer there is.
5. Open a draft pull request from `main`, never on top of another page. Say what you couldn't check.

## Two sessions, one repo

- Each works in its own git worktree.
- Never edit the shared frame at the same time: `web/src/app/(new)/_shell`, `new.css`, `layout.tsx` and `web/src/proxy.ts`. Session 1 owns them, and session 2 asks for a change.

## Going live

One page at a time, each on the owner's yes: Home, then the new navbar and footer on every other page, then Event, Explore, and the rest in the order they're built. An API change is deployed before the page that needs it.

## Not yet

These wait for the owner's final words: the notice step in Sign in (`login-notice`), and `refunds`, `contact` and `ordering` in the Company pages. Until the notice is settled, sign-up keeps today's line about the Terms and the Privacy Policy.
