# What won't match the drawings

Each row is a detail on a locked board that Orbit can't truthfully say, a phone can't draw, or the owner has since chosen otherwise. The rest of the board is built as drawn.

| Board | Drawn | What's true | What gets built |
|---|---|---|---|
| `tix-moved` | The third phone: the start moves from 8 PM to 9:30 PM and 'All your money, if you like' is offered. | A refund opens only when the start moves more than two hours or the place changes. A move of an hour and a half is told, not refunded. | 'It changed' and 'It was 8 PM' with the new time lit, and no money offer. The offer shows only when the API sends one. |
| `tix-moved` | 'It was Sat 23 Jan, 10 AM' and 'It was The Courtyard'. | The old place is kept nowhere, and the old start only in an inbox message. | S42 keeps them from then on. An event moved before that shows 'It changed' with the new value lit and no 'It was' line. |
| `tix-moved`, `tix-over`, `book-refunds` | 'All of it, back to Google Pay'. | Orbit does not store which way a payment was made. | The way is named only when it was paid in this sitting. Otherwise: 'back to how you paid'. |
| `tix-moved`, `tix-over`, `acct-payments`, `play-cancel`, `inbox-money` | The refund track's third step, 'In your bank'. | The API knows when Razorpay sent the money, never when it landed. | The third step reads 'With your bank' and lights when Razorpay has sent it. 'Banks take 5 to 7 working days' stays. |
| `tix-people` | 'Asha, In, 10:05 AM' beside a name. | The door keeps a count, not which name came in. | No name carries 'In'. The ticket says '3 of 4 in'. |
| `tix-doors`, `play-desk` | '3 of 4 in, last at 7:12'. | The API keeps the first let-in time only. | '3 of 4 in, first at 7:12'. |
| `tix-share` | 'You're both in, 7:12 PM'. | True only if both came in together. | 'Both in', and the time as 'first at'. |
| `event-motion`, `home-motion` | A pass opens into its event as one moving shape, 380 ms. | The app has no shared-element move, and adding one is the riskiest motion in the set. | The pass's photo grows as the page fades in, in 380 ms. |
| `home-signed-out` | 'Sign in' alone at the right of Home's header. | Account, and with it Appearance, Permissions, Help and Legal, couldn't be opened without signing in. The owner, 2 Jan 2027: let them in. | 'Sign in' as drawn, and after it the round Account button with a person in it, as someone signed in has with no name yet. It opens Account signed out, which S71 redraws as `acct-rest`. On a narrow phone, or with large text, the place beside them says less, so 'Set location' still fits: 'Everywhere' for 'Showing everywhere', then no pin, nor the small arrow after 'Set location'. |
| `location-open` and the rest of Location | Cities with something on are bright, with how many events, and the others quieter. | The counts come with Home's list. An API from before them doesn't send any, and an old or missing list can't be gone by. | As drawn when Home's list has the counts. Without them every city is bright and none has a count, so no city is said to have nothing on. |
| `location-open` and the rest of Location, `start-notes` | The panel, its buttons and the notes are glass on an iPhone. | On the owner's iPhone (2 Jan 2027) no glass drew in Location's panel: only its words showed, over Home. Why isn't known, and a browser can't show it. | The solid colours of `location-no-blur` on every phone, for what grows or fades in over a page: Location's panel, all that's in it, the notes, and the orb's line in the tab bar (`NoGlass` in app/src/glass.tsx). |
| `location-from-account` | The panel opens 20 over Account's Location row. | The row can be near the phone's foot, where the panel wouldn't fit under it. | As drawn where it fits. Nearer the foot it stands as far up as it needs. |
| `location-duo-open`, `location-tablet-wide` | They open on every city, with no way to be found where you are. | Finding you is in the first view, which these widths skip. | As drawn, and a round button beside Close, 'Use my current location', which goes to the first view and looks. |
| `location-off` | 'Turn on While using the app in Settings.' | That's the iPhone's name for it. Android keeps it a step further in, under Permissions. | As drawn on an iPhone. On Android: 'In Settings, tap Permissions, then Location.' |
| `location-area` | Typing an area finds its city. | Orbit has no list of areas. | S10 sends the areas that have an event or a place. Other areas give 'no match'. |
| `home-play-gaps`, `search-sports` | Price an hour and 'Free from 8 PM' on a place. | The places read has neither today. | S10 adds both. When either is missing the line is left out, which the boards allow. |
| Places to play on Home's boards | '₹500 an hour' on every place. | That's its cheapest hour. Another hour, or another station, can cost more. The owner, 2 Jan 2027: say from. | 'From ₹500 an hour' where anything there costs more, as `host-places` has it, and '₹500 an hour' where it's all one price. 'Free and paid' where a station is free and another isn't. An API from before this sends the price without saying, so it stands alone. |
| search-browse and the kind boards | A count under each kind. | The phone counts from Home's list: 200 events at most, one date of a series. | Counts from that list, and the search's own total once a day is picked. Can be a little low in a very busy city. |
| `small-item-show`, `small-item-workshop` | 'Then, at the fest' with real times. | A fest item's time is the host's free words. | The host's own words as written, and 'then' by the host's order. No date is added. |
| `acct-edit` | 'Birthday: Add yours' as something to tap. | No route adds a birthday. | Birthday shows as a fact when there is one, and is left out when there is none. |
| `acct-asked` | When Orbit asks for a change, the Where line is lit. | The API sends a note, not which answer to change. | Orbit's note is shown over the ask; no line is lit. |
| `acct-asking` | 'You can add a logo'. | The request has no logo field. | Words only, not a control. |
| `acct-secure` | A picture of each device. | The API sends a name only. | The picture is picked from the name (phone, tablet, computer), a phone when unsure. |
| `acct-telling` | A picture on each notification row. | Not decided where they come from. | One fixed picture a kind, shipped in the app. |
| `acct-helping` | Four question tiles. | Staff can publish up to twenty answers. | The first four as tiles, then 'All N'. |
| `play-trouble` | 'Not open just now' for a paused place. | A paused place answers 'not found' today. | S43 gives it its own code. |
| `inbox-yours` | The deletion day, big ('30 Jan'). | The row does not carry the date. | S84 adds it. Older rows show their words only. |
| `inbox-money`, `inbox-people` | Amounts, names, hours and reasons as big words. | They are only inside the sentence, which staff can reword. | S84 adds them as facts. Older rows show the sentence. |
| `inbox-says` | 'Your account's on hold' from Ask Orbit. | Ask Orbit has no such refusal. | Left out. |
| `inbox-answers` | A 'Places to play' button under an answer about free hours. | An answer is words only. It can't tell the app to show a button. | The app shows the button when your question or the answer names a turf, a court, a pitch or a slot. Otherwise there is none. |
| `inbox-extras` | A photo on each suggestion chip. | Chips are plain words written by staff. | The photo is guessed from a kind's name in the words; no kind, no photo. |
| `out-android` | A cancelled ticket's photo in grey. | Android's widgets cannot grey a photo. | The photo stays in colour and the widget says Cancelled. |
| `out-news` | The widget shows a moved or cancelled ticket at once. | Widgets redraw only when the app is opened. The live view does move by itself. | Built as drawn; it shows after the next open. |
| `out-live` | The live view beside the bed with a large photo. | iOS picks that layout. | Whatever iOS makes of the lock screen card. |
| `sign-links` | Event, host and ticket links open Orbit. | Today only /app does, and on Android /claim too. | Android from the redraw release (S02). iPhone after a web deploy at the release, once 1.0.0 is checked to cope. |
| `acct-browser`, `acct-secure` | Sign a browser in by scanning a code. | The website's side is switched off today, so it would lead nowhere. | The row stays hidden until the website's side is on. |
| `inbox-yours` or `inbox-people` | A team invite says 'Say yes in the Event Partner app by 14 Jan'. | The API's words today are 'Sign in to Orbit ... to answer'. | Today's words. |

