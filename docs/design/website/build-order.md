# The order to build the new website in

Written on 2 January 2027. The drawings of every page are final. Read [README.md](README.md) first: what wins, the hard limits and each page's rules are there. When the owner says something else in your chat, that wins.

## Where it stands

Home, the Event page, Explore, Sign in, Booking, Tickets and claims, the host and performer pages, and the company pages are the new ones, at their own addresses, and the old ones' code is gone. Of the company pages, `/app` is in a pull request of its own, and `refunds`, `contact` and `ordering` wait for the owner's words. Every page that isn't redrawn yet has the new navbar and footer, except the old plain frame of the door and a held slot. Their drawings bring their own.

**Only the new, nowhere a second one** (owner, 2 January 2027). A new page takes the real address in the pull request that builds it, and the old page's code goes in the same one. No hidden or `-next` address, and no old copy kept beside it.

## Two sessions, side by side

| | Session 1: signing in and paying | Session 2: looking around |
|---|---|---|
| 1 | Sign in | Explore |
| 2 | Booking | Hosts and performers |
| 3 | Tickets and claims | Company pages |
| 4 | Door | |
| 5 | Venues and held slots | |
| 6 | Account | |

Session 1 goes strictly in this order: each page uses the one before it. Session 2's pages don't need each other.

## For every page

1. Read its drawings, its rules in the README, and today's page in the code.
2. Write the owner a short plan: the steps, what the API lacks, how it goes live, and any question only they can answer. Wait for their yes.
3. Build it at its real address, in place of today's page, and delete what only the old page used. Build the drawings exactly, and never redesign.
4. Check it beside the drawings on a phone, a tablet and a laptop. A different model from the one that wrote it reviews it. Sign in, Booking, Door, Venues and Account handle accounts and money, so they get the strongest reviewer there is.
5. Open a draft pull request from `main`, never on top of another page, and keep it a draft until the page is whole. Say what you couldn't check.

Before you delete a shared file, look at every page that used it: a stylesheet's missing class or picture fails no test and no type check.

## Two sessions, one repo

- Each works in its own git worktree.
- Never edit the shared frame at the same time: `web/src/app/(new)/_shell`, `new.css`, `layout.tsx` and `web/src/proxy.ts`. Session 1 owns them, and session 2 asks for a change.

## Going live

Merging puts nothing live: a deploy does. So a page is merged when it's whole and checked, and goes live with the next deploy. Every merge and every deploy needs the owner's yes. An API change is deployed before the page that needs it, or with it.

## Not yet

These wait for the owner's final words: the notice step in Sign in (`login-notice`), and `refunds`, `contact` and `ordering` in the Company pages. Until the notice is settled, sign-up keeps today's line about the Terms and the Privacy Policy.
