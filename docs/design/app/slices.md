# The slices

Part of [build-plan.md](build-plan.md). A board named `event-first` is the drawing `event/event-first.html`.

One pull request each, in build order. **Owns** lists the locked boards a slice builds. Every one of the 497 is owned once. **Must also match** lists boards another slice owns, such as the tablet or large-text board of the same group.

## Stop 1. The look page

### S01. Sizes, colours, photos, and the look page

Adds app/src/look with the six text sizes, the spacing steps, the corners and the five hour colours (read from @orbit/tokens, never typed as numbers). Adds the one Photo part (4:3, a 3:4 poster whole, 1:1) with its two looks and its colourless state. Look one, the Event photo: the whole photo edge to edge, with only its top and bottom edge rows stretched and blurred behind the clock and down into charcoal (a second copy of the photo stretched from its edge row with the Image's own blur, a charcoal gradient over it, the sharp photo on top). Look two: the fade into a pass's or ticket's colour, as a gradient of that colour. Colourless is a flat grey layer with the 'saturation' blend. Adds a look page at /look that only a development build can open; it shows every shared part and the capture tool photographs it. It is a workbench, not a second copy of any screen.

- **Kind:** Shared part
- **Files:** `app/src/look/sizes.ts` (new), `app/src/look/sizes.test.ts` (new), `app/src/look/Photo.tsx` (new), `app/src/app/look.tsx` (new, development builds only), `app/src/theme.ts`
- **Sizes and settings:** The look page shows each part at 360, 402, 466, 669, 800 and 1280 wide. Narrower than the page (tablets, the small screens) the Event photo's colours carry on at its sides too. Photo is tried with a white poster, a yellow poster with words, a bright photo, a dark photo and none (the host's initials).
- **Check:** The first phone trial, above all on a real Android device. (1) Is the grey photo truly grey on both phones? If not on iPhone, Photo switches inside itself to a react-native-svg colour matrix (Android keeps its own grayscale filter), and failing that to a darker photo with no grey. (2) Do the stretched, blurred edge rows meet the sharp photo with no seam, and scroll smoothly on Android? If not, the blur goes and the edge row is stretched plain; failing that, a charcoal gradient alone. Screens never draw either effect themselves, so a fallback changes one file.

### S02. Native settings, all in one go

One change to app.json and app.config.ts so the owner builds once: the launch picture (the unlit flat or/bit on charcoal, sized to sit inside Android's circle), Android link filters for /event, /host and /t, 'whatsapp' and Event Partner in the lists of apps the phone may ask about, and the Resolution font. No new native module. iPad stays off and the screen stays upright.

- **Kind:** Native settings
- **Files:** `app/app.json`, `app/app.config.ts`, `app/assets/splash` (new picture), `tokens/fonts/Resolution.otf` (read only)
- **Sizes and settings:** The launch picture is checked on a small Android phone (circle crop) and on a tablet.
- **Check:** After this merges the owner makes one development build for the iPhone and one for Android. Every later slice loads into those builds with no rebuild. The iPhone side of the links is a web deploy, held until release (see "what you do by hand" in the plan).

### S03. Words, buttons and glass

Adds the text part (one name a size, with the large-text limits read off the big-text boards and written once), the pill and circle buttons on glass, and the panel that is real glass on iOS 26 and a solid #1d1c25 panel everywhere else and with Reduce Transparency. Uses mobile/src/glass.tsx as it is; mobile/ is not changed.

- **Kind:** Shared part
- **Comes after:** S01
- **Files:** `app/src/look/T.tsx` (new), `app/src/look/Button.tsx` (new), `app/src/look/Panel.tsx` (new)
- **Sizes and settings:** Every tap target is 44 or more. Android and Reduce Transparency get the solid panel whenever words stand on it. Large text: the limits per size live here and nowhere else.
- **Check:** Words on a panel over a white poster still read, on Android and on iPhone.

### S04. Widths, large text and less motion

Changes the app's width rule to the drawings': under 700 the bar is at the foot (phones, Duo shut at 466, Duo open at 669); from 700 the rail is on the left and the page starts at 128; from 1000 a page may use two columns. Adds one hook that says 'text is large' and one that says 'less motion', and the list of timings (none over 400 ms).

- **Kind:** Shared part
- **Comes after:** S01
- **Files:** `app/src/window.ts`, `app/src/window.test.ts`, `app/src/useLayout.ts`, `app/src/tabBar.ts`, `app/src/look/motion.ts` (new), `app/src/look/motion.test.ts` (new)
- **Sizes and settings:** This is the rule every later slice reads. Old screens still on main keep working at each width, a little plainer on tablets until their own slice.
- **Check:** window.test.ts holds 599, 600, 669, 699, 700, 999 and 1000. The old tab bar still shows until stop 2.

### S05. The page frame

Adds the page every new screen stands in: charcoal ground, safe edges, scrolling, the top bar with Back and the title that comes up after a scroll, room for the bar at the foot, and the left rail's room on tablets.

- **Kind:** Shared part
- **Comes after:** S03, S04
- **Files:** `app/src/look/Page.tsx` (new)
- **Sizes and settings:** Edges 12, 20 and 36 as drawn; on tablets the page starts at 128; at 1000 and over it can give a fixed left column and a scrolling right one.
- **Check:** Android's back button and the iPhone back swipe both work, and can both be switched off by a screen (money flows need that).

### S06. The bar

Adds the glass bar at the foot that every screen uses: a big word, a small line, one or two buttons, a confirm inside the bar (in place of system alerts), an error line, the waiting light, and riding up on the keyboard. A screen can also raise it only for a message.

- **Kind:** Shared part
- **Comes after:** S03, S04
- **Files:** `app/src/look/Bar.tsx` (new)
- **Sizes and settings:** Solid on Android. With large text the bar grows taller and its buttons drop to a second line instead of shrinking. Less motion: it appears with no slide. A screen reader hears a new line when it changes.
- **Check:** On Android the bar sits on the keyboard, not under it, with both keyboard settings. This is the part most screens lean on; try it on both phones before stop 2.

### S07. The ticket

Adds the standing ticket from the drawing's own rules: photo fading into the hour's colour (Photo's second look), name at 34 then 26, the tear as punched holes with a bite each side (discs of the ground's colour, no mask), up to three stubs, the QR block at its drawn sizes, the colourless state and the no-photo face. Corners are the iPhone's continuous curve, and a plain round corner on Android; an Svg outline is used only if the owner sees a difference on the look page.

- **Kind:** Shared part
- **Comes after:** S01, S03
- **Files:** `app/src/look/Ticket.tsx` (new), `app/src/look/ticket.ts` (new, the height and name-size sums), `app/src/look/ticket.test.ts` (new)
- **Sizes and settings:** Widths 280 to 426. Large text adds 18 to the top part as drawn. A long name takes room from the photo so the tear never moves.
- **Check:** Lay it on the look page beside book-picks and tix-first. Try the white poster. The QR keeps its Pearl box and stays scannable at every width.

### S08. Lying ticket, torn stub, receipt, refund track

Adds the ticket lying down (362 by 84 and the taller ones), the stub torn off on its own, the paper receipt with its zigzag foot, the three-step refund track and the Lilac code slip.

- **Kind:** Shared part
- **Comes after:** S07
- **Files:** `app/src/look/Lying.tsx` (new), `app/src/look/Stub.tsx` (new), `app/src/look/Receipt.tsx` (new), `app/src/look/Track.tsx` (new)
- **Sizes and settings:** The lying ticket's photo is 4:3 (60 by 45; 96 by 72 on Home's opened ticket). With large text a stub goes to two lines and the receipt's sums wrap under their names.
- **Check:** The receipt adds up: it only prints numbers it is given, and never works one out itself.

### S09. Sign-in knows what you tapped

needsAccount takes an optional note of what was tapped (a name, a photo, a verb) and keeps it for the sign-in screen. Today's sign-in ignores it. Each new screen passes it as it is built, so the sign-in slices need not go back through every screen.

- **Kind:** Shared part, strictest review
- **Files:** `app/src/session.ts`, `app/src/signin.test.ts`
- **Check:** runPending still never acts for an account that is waiting to be deleted.

## Stop 2. The launch, the bar and Home

### S10. Places and cities: price, next free hour, event counts, areas

GET /public/places gains two optional fields on each place: fromPaise (its cheapest hour) and freeFrom (the next free start today; null means full today). Worked out with the slot sums the API already has, for the first places only. GET /public/discover gains two optional maps: cities (how many events each city has) and areas (each area that has an event or a place, and its city). Both come from live events and places, so nothing is kept by hand.

- **Kind:** API
- **Files:** `contract/src/slots.ts`, `api/src/events/public.ts`, `api/src/events/discover.test.ts`, `contract/src/events.ts`
- **Check:** When either field is missing the app leaves the line out. That is drawn. An area with nothing on is not known to Orbit and will not be found. It is in not-as-drawn.md.
- **Older versions:** Nothing changes: older apps ignore the new fields.

### S11. Thanks only to those who came

'Thanks for coming' goes only to bookings with someone let in. A fix on the server; it matches who can tap Loved it.

- **Kind:** API
- **Files:** `api/src/announcements.ts`, `api/src/announcements.test.ts`
- **Check:** A booking with nobody let in gets none.
- **Older versions:** Older apps see the same message, only the right people get it.

### S12. Opening: the launch

Rebuilds the launch: the flat or/bit lights over 400 ms and its halves part over 380 ms. 'Ready' means fonts, the saved session and Home's first answer or its kept copy; after 6 seconds it says so and offers 'Go in' with what the phone kept. Removes the bloom, the logo pictures and the Unusual Studios mark.

- **Kind:** Screen
- **Comes after:** S02, S03, S04
- **Owns 9 boards:** `start-splash`, `start-splash-lighting`, `start-splash-lit`, `start-splash-opening`, `start-splash-link`, `start-splash-offline`, `start-splash-slow`, `start-splash-tablet`, `start-motion`
- **Must also match:** `start-small-android`, `start-duo-shut`, `start-duo-open`, `start-tablet`, `start-tablet-wide`, `start-big-text`
- **Files:** `app/src/splash/Splash.tsx`, `app/src/splash/motion.ts`, `app/src/splash/motion.test.ts`, `app/src/app/_layout.tsx`, `app/assets` (old logo pictures removed)
- **Sizes and settings:** Less motion: the mark is simply lit, no parting. Tablet: the mark keeps its size, it does not grow with the screen. Where a board shows an event's photo behind the launch (opening from a link), it is Photo's first look.
- **Check:** No jump between the native launch picture and the first drawn frame, on both phones. Opening from a link goes to the link, not Home.

### S13. The tab bar and the orb

Adds the app's own tab bar in app/src/look: Home, Search, the orb with no rings and its line in the bar ('Bored? Ask me what's on.' and the rest of the drawn list), at the foot under 700 and a rail on the left from 700. The app stops using mobile/src/tabs.tsx, which stays as it is for HQ. The orb's lines are kept in app/src/tabBar.ts. Line icons are built as drawn.

- **Kind:** Shared part
- **Comes after:** S03, S04, S06
- **Owns 2 boards:** `home-orb-says`, `inbox-bar`
- **Files:** `app/src/look/TabBar.tsx` (new), `app/src/app/(tabs)/_layout.tsx`, `app/src/tabBar.ts`, `app/src/tabBar.test.ts`, `app/assets` (new orb picture)
- **Sizes and settings:** Solid on Android. Rail 88 wide from 700. Large text: the orb's line may take two lines, the discs keep their size. Less motion: no sliding pill.
- **Check:** Tap Home while on Home scrolls to the top. HQ and the partner apps are untouched: mobile/ has no change in this pull request.

### S14. Home: the pass and the stack

Replaces Home with the new page: the header (place, bell, you, or Sign in) and the stack of passes, soonest first, tonight then tomorrow, with Next and a swipe that is a paging scroll. Adds the pass part. Deletes the carousel and every old Home section and their layout code; the sections come back new in the next slices. Shows the km on a pass.

- **Kind:** Screen
- **Comes after:** S05, S13, S09
- **Owns 12 boards:** `home-first`, `home-next-pass`, `home-tomorrow`, `home-sunday`, `home-many-tonight`, `home-big-text`, `home-duo-open`, `home-duo-shut`, `home-motion`, `home-small-android`, `home-tablet`, `home-tablet-wide`
- **Files:** `app/src/app/(tabs)/index.tsx`, `app/src/look/Pass.tsx` (new), `app/src/home/Stack.tsx` (new), `app/src/home/stack.ts` (new), `app/src/home/stack.test.ts` (new), `app/src/home/layout.ts`, `app/src/home/layout.test.ts`, `app/src/home/Carousel.tsx` (deleted), `app/src/events.ts`
- **Sizes and settings:** Book sits at one height on every pass. Duo open: the stack is wider, the bar stays at the foot. Tablet: rail left, stack beside the first section. Tablet wide: two columns. Large text: fewer lines of words, the photo gives room. Less motion: Next swaps passes with no slide.
- **Check:** The swipe follows the finger on a slow Android phone. A screen reader can reach every pass and Next.

### S15. Home: a pass at every hour and status

The pass takes its colour from its hour, says Promoted, shows each status, stands with no photo and with long words. The Promoted pass's place in the stack follows the owner's answer.

- **Kind:** Screen
- **Comes after:** S14
- **Owns 7 boards:** `home-morning`, `home-late-night`, `home-evening`, `home-promoted`, `home-every-status`, `home-no-photo`, `home-long-text`
- **Must also match:** `home-big-text`, `home-duo-open`, `home-duo-shut`, `home-motion`, `home-small-android`, `home-tablet`, `home-tablet-wide`
- **Files:** `app/src/look/Pass.tsx`, `app/src/home/stack.ts`, `app/src/home/stack.test.ts`, `app/src/labels.ts`
- **Sizes and settings:** Pearl and Lilac passes take dark words; checked for contrast at large text too.
- **Check:** The white poster and the yellow poster with words on a pass of each colour.

### S16. Home: quiet, empty, loading, no signal

Builds Home when little or nothing is on, when no place is set, on first open, while loading, with a kept copy and no signal, and when it can't load.

- **Kind:** Screen
- **Comes after:** S14
- **Owns 11 boards:** `home-quiet-week`, `home-nothing-near`, `home-nothing-on`, `home-city-picked`, `home-first-open`, `home-no-location`, `home-new-place-failed`, `home-loading`, `home-offline-kept`, `home-offline-nothing-kept`, `home-cant-load`
- **Must also match:** `home-big-text`, `home-duo-open`, `home-duo-shut`, `home-motion`, `home-small-android`, `home-tablet`, `home-tablet-wide`
- **Files:** `app/src/app/(tabs)/index.tsx`, `app/src/home/stack.ts`, `app/src/home/stack.test.ts`
- **Sizes and settings:** Loading shapes match the pass at each width. Less motion: loading shapes do not pulse.
- **Check:** Airplane mode with a kept copy, and with none.

### S17. Home: the ticket pocket

Adds the pocket fixed at the foot (Iris, and Pearl on the night) and the deck pulled up from it: the front ticket with its QR at 248, 'Starts in', the rest lying under, folding into 'N more, See all'. At the door the screen brightens. When Home is scrolled the ticket slips into the tab bar between Home and the orb. One rule says when 'the night' and 'the door' begin: the widgets' own in plan.ts, so the app and the lock screen agree.

- **Kind:** Screen
- **Comes after:** S14, S07, S08
- **Owns 6 boards:** `home-tonight-ticket`, `home-slot-tonight`, `home-tickets-open`, `home-many-tickets`, `home-at-the-door`, `home-no-tickets`
- **Must also match:** `home-big-text`, `home-duo-open`, `home-duo-shut`, `home-motion`, `home-small-android`, `home-tablet`, `home-tablet-wide`
- **Files:** `app/src/app/(tabs)/index.tsx`, `app/src/home/Pocket.tsx` (new), `app/src/look/TabBar.tsx`, `app/src/bright.ts` (read only)
- **Sizes and settings:** On a tablet the pocket sits at the foot of the page column, not under the rail. Large text: the folded ticket shows name and day only. Less motion: the deck opens with a fade.
- **Check:** Brightness goes back when the deck closes or the app leaves. The QR scans from the deck on both phones.

### S18. Home: the morning after

Adds the last-night pass with Loved it, Not now, What was good and Take it back, and the room pass. 'Once' is kept on the phone.

- **Kind:** Screen
- **Comes after:** S17, S11
- **Owns 3 boards:** `home-last-night`, `home-loved`, `home-who-was-there`
- **Must also match:** `home-big-text`, `home-duo-open`, `home-duo-shut`, `home-motion`, `home-small-android`, `home-tablet`, `home-tablet-wide`
- **Files:** `app/src/app/(tabs)/index.tsx`, `app/src/home/After.tsx` (new), `app/src/tickets.ts` (read only)
- **Sizes and settings:** Large text: the four answers stack one a line.
- **Check:** It shows once and only to someone who was let in.

### S19. Home: play, your hosts, after tonight

Adds the sections under the stack: places to play (one large and two), your hosts' next nights as three posters, one event a day after tonight, one host to follow with 'Show another', and the signed-out page. Nothing shows twice. 'See all' opens Search with no day.

- **Kind:** Screen
- **Comes after:** S16, S10
- **Owns 5 boards:** `home-scrolled`, `home-play-gaps`, `home-one-host`, `home-follows-no-one`, `home-signed-out`
- **Must also match:** `home-big-text`, `home-duo-open`, `home-duo-shut`, `home-motion`, `home-small-android`, `home-tablet`, `home-tablet-wide`
- **Files:** `app/src/app/(tabs)/index.tsx`, `app/src/home/sections.ts` (new), `app/src/home/sections.test.ts` (new), `app/src/home/Play.tsx` (new), `app/src/home/Nights.tsx` (new)
- **Sizes and settings:** 112 between sections. Tablet: posters four across. Large text: a day row goes to two lines.
- **Check:** A place with no price or free hour shows neither line. 'Play tonight' or 'Play today' follows the stack's first day.

### S20. Home: for you, what you like, from Orbit

Adds For you this week as a poster list with its reason and the Save star, the row you pull aside (Save, Not for me) with the same two in a hold menu, the hidden note, the 'What do you like?' block, and the From Orbit and mood bands. From Orbit uses HQ's featured image slide (4:3 picture, label, button); the other featured kinds and the wide ads are not shown, by the owner's answer.

- **Kind:** Screen
- **Comes after:** S19
- **Owns 6 boards:** `home-for-you`, `home-for-you-hold`, `home-hidden-note`, `home-what-do-you-like`, `home-likes-picked`, `home-from-orbit`
- **Must also match:** `home-big-text`, `home-duo-open`, `home-duo-shut`, `home-motion`, `home-small-android`, `home-tablet`, `home-tablet-wide`
- **Files:** `app/src/app/(tabs)/index.tsx`, `app/src/home/ForYou.tsx` (new), `app/src/home/Likes.tsx` (new), `app/src/orbitAd.tsx` (deleted if nothing else uses it)
- **Sizes and settings:** The pull-aside row also has its two actions in a hold menu and as screen-reader actions, so nobody needs the swipe. Less motion: the row does not spring.
- **Check:** For you is hidden unless the server has PICKS on. Pull a row aside on Android while the page scrolls.

## Stop 3. Location and notes

### S21. Location: the panel

Location stops being a screen. It is a panel that grows from the place button over the page: twelve cities as words, bright when something is on, your place, Continue. Adds the growing panel part. Removes the location route's sheet.

- **Kind:** Screen
- **Comes after:** S14, S10
- **Owns 12 boards:** `location-open`, `location-picked`, `location-no-place`, `location-long-name`, `location-no-blur`, `location-big-text`, `location-duo-open`, `location-duo-shut`, `location-motion`, `location-small-android`, `location-tablet`, `location-tablet-wide`
- **Files:** `app/src/look/Grow.tsx` (new), `app/src/app/location.tsx`, `app/src/app/_layout.tsx`, `app/src/place.ts` (read only)
- **Sizes and settings:** Solid panel on Android, always. Duo open and tablet wide open straight to the full list. Large text: the panel grows to full height. Less motion: it fades in at full size.
- **Check:** Android's back button closes the panel, not the app.

### S22. Location: every city, and the search box

Adds 'All 172 cities': big letters, names flowing under them, the letter slider at the side, opened at your city, with the state shown for names that look alike. Opens from Account's row too. The old city list stays only for Edit profile until Account's slice. The box at the foot, 'City, area or state': old and other names print the other name, an area finds its city, a state lists its cities, Return picks the first, and no match.

- **Kind:** Screen
- **Comes after:** S21
- **Owns 11 boards:** `location-all`, `location-all-first`, `location-long-name-all`, `location-whole`, `location-from-account`, `location-typing`, `location-typed`, `location-old-name`, `location-area`, `location-by-state`, `location-no-match`
- **Must also match:** `location-big-text`, `location-duo-open`, `location-duo-shut`, `location-motion`, `location-small-android`, `location-tablet`, `location-tablet-wide`
- **Files:** `app/src/app/location.tsx`, `app/src/look/Letters.tsx` (new), `app/src/app/account/index.tsx`, `contract/src/cities.ts` (read only)
- **Sizes and settings:** The letter slider is an adjustable control for a screen reader. Large text: the slider's letters keep their size and the names wrap. The box rides on the keyboard on Android.
- **Check:** Sliding the letters on a slow Android phone. 'gachi' finds Hyderabad only when Orbit has something in Gachibowli.

### S23. Location: finding you, and asking

Inside the same panel: Locating with Stop (a late answer is ignored), 'Found you' before it closes, failed, the ask before the phone's own prompt, and location switched off.

- **Kind:** Screen
- **Comes after:** S21
- **Owns 5 boards:** `location-finding`, `location-found`, `location-failed`, `location-ask`, `location-off`
- **Must also match:** `location-big-text`, `location-duo-open`, `location-duo-shut`, `location-motion`, `location-small-android`, `location-tablet`, `location-tablet-wide`
- **Files:** `app/src/app/location.tsx`, `app/src/place.ts`, `app/src/home/place.test.ts`
- **Sizes and settings:** Android's 'off' steps differ from iPhone's; both as drawn.
- **Check:** The phone's own prompt on both phones, and coming back from Settings.

### S24. Notes

Redraws the note: on a page with tabs they fold to one disc and the note takes their place beside the orb; on other pages a bar comes up only for the note. 10 seconds with an action, 4 without, and it stays for a screen reader. The store and the calls stay, so every screen keeps calling it the same way.

- **Kind:** Shared part
- **Comes after:** S20
- **Owns 7 boards:** `start-note-tabs`, `start-note-version`, `start-note-long`, `start-note-follow`, `start-note-alone`, `start-note-reader`, `start-notes`
- **Must also match:** `start-small-android`, `start-duo-shut`, `start-duo-open`, `start-tablet`, `start-tablet-wide`, `start-big-text`
- **Files:** `app/src/note.tsx`, `app/src/look/TabBar.tsx`, `app/src/look/Bar.tsx`
- **Sizes and settings:** Large text: a long note takes three lines, then ends in dots. Less motion: no fold, a fade.
- **Check:** A note while a page's own bar is showing. System alerts are replaced screen by screen in later slices, not here.

## Stop 4. Search

### S25. When a host joined, and how loved

Host cards in the public reads gain the two optional fields the app's label rules already read: joined and lovedBy. No new rule.

- **Kind:** API
- **Files:** `contract/src/events.ts`, `api/src/events/public.ts`, `api/src/events/discover.test.ts`
- **Check:** lovedBy is a count only; no person is named.
- **Older versions:** Nothing changes: older apps ignore them (they never showed these labels).

### S26. Search: browsing

Replaces Search: the photo of the picked kind, the one-line kind slider that loops and skips empty kinds, the count under it, rows grouped by day with the picture on the right and a star, and the search box moved into the tab bar. Ships the kind photos. Deletes the Explore rows, the When capsule and the old sections.

- **Kind:** Screen
- **Comes after:** S24
- **Owns 12 boards:** `search-browse`, `search-scrolled`, `search-whole`, `search-every-kind`, `search-loading`, `search-big-text`, `search-duo-open`, `search-duo-shut`, `search-motion`, `search-small-android`, `search-tablet`, `search-tablet-wide`
- **Files:** `app/src/app/(tabs)/search.tsx`, `app/src/search/Kinds.tsx` (new), `app/src/search/Rows.tsx` (new), `app/src/look/TabBar.tsx`, `app/src/categories.tsx` (deleted when nothing uses it), `app/assets/kinds` (new)
- **Sizes and settings:** The slider is one adjustable control for a screen reader. Tablet: the day is a column at the left. Fewer than five kinds: no loop. Less motion: kinds change with no slide.
- **Check:** Counts come from what Home already loaded, which holds 200 events at most and one date of a series. With a day picked the count is the search's own total.

### S27. Search: rows, labels, the end

Every status on a row, Promoted, New on Orbit and People's choice, long words, and the end of the list with its questions and the From Orbit band.

- **Kind:** Screen
- **Comes after:** S26, S25
- **Owns 5 boards:** `search-end`, `search-end-no-questions`, `search-promoted`, `search-every-status`, `search-long-text`
- **Must also match:** `search-big-text`, `search-duo-open`, `search-duo-shut`, `search-motion`, `search-small-android`, `search-tablet`, `search-tablet-wide`
- **Files:** `app/src/search/Rows.tsx`, `app/src/app/(tabs)/search.tsx`, `app/src/events.ts`, `app/src/labels.ts` (read only)
- **Sizes and settings:** Large text: a row's picture drops under its words.
- **Check:** 21+ events stay hidden from those who may not see them.

### S28. Search: kinds, filters, and places to play

A picked kind, the four filters in one line, 'Any language' as a menu, and the route taking a kind so other pages can open Search on it. With Sports or Gaming picked, places come first with price, free hour and Book, and 'Places to play didn't load' with Try again.

- **Kind:** Screen
- **Comes after:** S26, S10
- **Owns 11 boards:** `search-comedy`, `search-comedy-weekend`, `search-weekend`, `search-free`, `search-week`, `search-languages`, `search-telugu`, `search-tablet-weekend`, `search-tablet-wide-comedy`, `search-sports`, `search-sports-no-places`
- **Must also match:** `search-big-text`, `search-duo-open`, `search-duo-shut`, `search-motion`, `search-small-android`, `search-tablet`, `search-tablet-wide`
- **Files:** `app/src/app/(tabs)/search.tsx`, `app/src/search/Kinds.tsx`, `app/src/search.ts`, `app/src/search.test.ts`, `app/src/search/Places.tsx` (new)
- **Sizes and settings:** The language menu is a plain menu on Android. Large text: the filters scroll sideways, they never shrink. Tablet: places two across.
- **Check:** Real kind names only (kindLabel). The free hour says its day when it is not today.

### S29. Search: typing and results

Typing in the bar's box with the keyboard up, results for events, hosts and people, typing inside a kind, and searching.

- **Kind:** Screen
- **Comes after:** S28
- **Owns 8 boards:** `search-typing`, `search-typed-keyboard`, `search-typed`, `search-typed-in-kind`, `search-one-event`, `search-hosts-only`, `search-people`, `search-searching`
- **Must also match:** `search-big-text`, `search-duo-open`, `search-duo-shut`, `search-motion`, `search-small-android`, `search-tablet`, `search-tablet-wide`
- **Files:** `app/src/app/(tabs)/search.tsx`, `app/src/look/TabBar.tsx`, `app/src/search/Rows.tsx`
- **Sizes and settings:** The bar rides on the keyboard on both phones. Duo open and tablets: the box is in the rail's page, at the foot.
- **Check:** Fast typing on Android: no lost letters, one search after the 300 ms pause.

### S30. Search: nothing found, and failures

Nothing for the words, the filters, the kind or the language, with the next one that is on; nothing on at all; a kept copy with no signal; can't reach; can't load; the search failing, with and without older results.

- **Kind:** Screen
- **Comes after:** S29
- **Owns 10 boards:** `search-nothing-words`, `search-nothing-chips`, `search-nothing-kind`, `search-nothing-language`, `search-nothing-on`, `search-offline-kept`, `search-cant-reach`, `search-cant-load`, `search-search-failed`, `search-failed-over`
- **Must also match:** `search-big-text`, `search-duo-open`, `search-duo-shut`, `search-motion`, `search-small-android`, `search-tablet`, `search-tablet-wide`
- **Files:** `app/src/app/(tabs)/search.tsx`, `app/src/search.ts`, `app/src/search.test.ts`
- **Check:** 'The next one is Sat 23 Jan' comes from the list with no filter.

## Stop 5. The event page

### S31. Event: the page

Replaces the event page: the whole photo, 4:3 or a 3:4 poster, edge to edge from 84 down, its edge colours running on behind the clock and down into charcoal (Photo's first look); the name at 64 when it fits one line, else 48, or 40 when long; the host with Follow, one line of what and with whom, then When, Where with Directions and the distance worked out on the phone, with answers 24 apart; About folding at six lines, questions inline, and the name rising into the top bar. A pass opens into it with its photo growing and a cross-fade. The host's follower count is one more read. Deletes the fact cards and tags.

- **Kind:** Screen
- **Comes after:** S05, S06, S09, S14
- **Owns 12 boards:** `event-first`, `event-scrolled`, `event-whole`, `event-no-photo`, `event-long-name`, `event-big-text`, `event-duo-open`, `event-duo-shut`, `event-motion`, `event-small-android`, `event-tablet`, `event-tablet-wide`
- **Files:** `app/src/app/event/[slug].tsx`, `app/src/event/Top.tsx` (new), `app/src/event/Facts.tsx` (new), `app/src/event/name.ts` (new, which size a name takes), `app/src/event/name.test.ts` (new), `app/src/events.ts`, `app/src/events.test.ts`, `app/src/detail.ts`
- **Sizes and settings:** Tablets: the photo is narrower than the page, so its colours carry on at the sides. Tablet wide: the pass is fixed at the left and the answers scroll. Large text: the name steps down sooner, the same three sizes. Less motion: the pass does not grow, the page fades in.
- **Check:** The running edge colours while scrolling on a real Android phone. No picture shows the host's initials.

### S32. Event: each kind's facts

The facts of a jam, hackathon, meetup, fest, sport, free and online event as big words, judging as one share bar (a list past four), and long words.

- **Kind:** Screen
- **Comes after:** S31
- **Owns 8 boards:** `event-long-words`, `event-jam`, `event-hackathon`, `event-meetup`, `event-fest`, `event-sport`, `event-free`, `event-online`
- **Must also match:** `event-big-text`, `event-duo-open`, `event-duo-shut`, `event-motion`, `event-small-android`, `event-tablet`, `event-tablet-wide`
- **Files:** `app/src/kindSections.tsx`, `app/src/app/event/[slug].tsx`
- **Sizes and settings:** Large text: the share bar becomes the list.
- **Check:** 'Booking once brings your whole team' only on team tickets. 'Every Sunday' is built from the series.

### S33. Event: the bar while you can book, and your own place on it

The bar is always there: Book, seats left, opens soon with Save and 'We'll tell you', sold out, the waitlist and your place on it with Change, on now. You have a ticket (See it), Interested as a row, no place set, 18+ and 21+, and under 21. The top bar hides the star and heart when the bar offers them.

- **Kind:** Screen
- **Comes after:** S31
- **Owns 13 boards:** `event-bars`, `event-seats-left`, `event-opens-soon`, `event-sold-out`, `event-waitlist`, `event-waitlist-on`, `event-on-now`, `event-booked`, `event-interested`, `event-no-location`, `event-over-18`, `event-over-21`, `event-under-21`
- **Must also match:** `event-big-text`, `event-duo-open`, `event-duo-shut`, `event-motion`, `event-small-android`, `event-tablet`, `event-tablet-wide`
- **Files:** `app/src/app/event/[slug].tsx`, `app/src/event/bar.ts` (new, which bar for which state), `app/src/event/bar.test.ts` (new), `app/src/waitlist.ts` (read only), `app/src/event/bar.ts`, `app/src/event/bar.test.ts`
- **Sizes and settings:** Large text: the small line goes above the button.
- **Check:** The page now reads your own waitlist place; today only booking does. With only a city picked there is no distance line.

### S34. Event: after it, cancelled, ended

You went (Loved it, What was good, See who was there), cancelled with and without a ticket, ended and ended while saved, with 'More comedy' opening Search on that kind. Ended or cancelled, the photo is colourless and darker.

- **Kind:** Screen
- **Comes after:** S33, S28
- **Owns 8 boards:** `event-went`, `event-went-loved`, `event-went-room`, `event-cancelled`, `event-cancelled-ticket`, `event-cancelled-free`, `event-ended`, `event-ended-saved`
- **Must also match:** `event-big-text`, `event-duo-open`, `event-duo-shut`, `event-motion`, `event-small-android`, `event-tablet`, `event-tablet-wide`
- **Files:** `app/src/app/event/[slug].tsx`, `app/src/event/bar.ts`, `app/src/event/bar.test.ts`
- **Sizes and settings:** The colourless photo is Photo's own; its running edge colours go grey with it.
- **Check:** 'More comedy' for a kind with nothing on opens Search on that kind's nothing-on state.

### S35. Event: menu, notes, loading and failures

The menu (long and short), Link copied and 'That didn't save' in the bar, loading, not found, a kept copy with no signal, can't reach, can't load.

- **Kind:** Screen
- **Comes after:** S31
- **Owns 9 boards:** `event-menu`, `event-menu-short`, `event-link-copied`, `event-didnt-work`, `event-loading`, `event-not-found`, `event-offline-kept`, `event-cant-reach`, `event-cant-load`
- **Must also match:** `event-big-text`, `event-duo-open`, `event-duo-shut`, `event-motion`, `event-small-android`, `event-tablet`, `event-tablet-wide`
- **Files:** `app/src/app/event/[slug].tsx`, `app/src/useEvent.ts` (read only)
- **Sizes and settings:** The menu is a solid panel on Android.
- **Check:** Share and calendar from the menu on both phones.

## Stop 6. The event's small screens

### S36. Small screens: the frame, and Where

Adds the frame the event's small screens share: the event's photo at the top (Photo's first look, smaller, its colours carrying on at the sides), the tapped word as the title, Back, the event's bar staying. Builds Where: the address in big lines, Copy, Share, Directions. These stop being sheets and become pages.

- **Kind:** Screen
- **Comes after:** S35
- **Owns 11 boards:** `small-where`, `small-where-copied`, `small-where-long`, `small-no-signal`, `small-big-text`, `small-duo-open`, `small-duo-shut`, `small-motion`, `small-small-android`, `small-tablet`, `small-tablet-wide`
- **Files:** `app/src/look/Small.tsx` (new), `app/src/app/venue/[slug].tsx`, `app/src/app/_layout.tsx`
- **Sizes and settings:** Tablet: the small screen opens beside the event, not over it. Large text: the address drops a size.
- **Check:** The address is one string; it is split at commas. A long one still fits.

### S37. Small screens: agenda and questions

Agenda to scale across days with 'On now' and past rows quiet; questions all shown, with find-in-answers and lit hits. Times stay as real times inside the app so lengths can be worked out.

- **Kind:** Screen
- **Comes after:** S36
- **Owns 6 boards:** `small-agenda`, `small-agenda-days`, `small-agenda-now`, `small-questions`, `small-questions-find`, `small-questions-none`
- **Must also match:** `small-big-text`, `small-duo-open`, `small-duo-shut`, `small-motion`, `small-small-android`, `small-tablet`, `small-tablet-wide`
- **Files:** `app/src/app/agenda/[slug].tsx`, `app/src/app/faq/[slug].tsx`, `app/src/events.ts`, `app/src/events.test.ts`, `app/src/app/_layout.tsx`
- **Sizes and settings:** The find box rides on the keyboard.
- **Check:** An item's length is the gap to the next one; the last ends when the event ends.

### S38. Small screens: refunds, entry, a fest item

Refunds with the 'Who decides' bar and its dates, far off, late and over; entry rules and the host's terms (five, then all); a fest item with the host's words and what comes next in the host's order. Stops adding the event's first day to every fest item, which is wrong today.

- **Kind:** Screen, strictest review
- **Comes after:** S36
- **Owns 9 boards:** `small-refunds`, `small-refunds-far`, `small-refunds-late`, `small-refunds-over`, `small-entry`, `small-item-contest`, `small-item-gone`, `small-item-show`, `small-item-workshop`
- **Must also match:** `small-big-text`, `small-duo-open`, `small-duo-shut`, `small-motion`, `small-small-android`, `small-tablet`, `small-tablet-wide`
- **Files:** `app/src/app/terms/[slug].tsx`, `app/src/app/fest/[fest]/[item].tsx`, `app/src/app/_layout.tsx`
- **Sizes and settings:** Large text: the two-half bar stacks.
- **Check:** Refund words come from the contract's own rules (cutoffAt, untilWords, refundAnswer), never written again here.

### S39. Small screens: Save, and naming a list

Save becomes a panel growing from the star, over the event, Home and Search: lists as chips, a new list typed in the panel, Unsave, Done, and errors in the panel's own line. Removes the Save sheet. The typed name is the screen, and the button is in the bar above the keyboard. New and rename.

- **Kind:** Screen
- **Comes after:** S36, S27, S21
- **Owns 14 boards:** `small-save`, `small-save-ask`, `small-save-first`, `small-save-home`, `small-save-many`, `small-save-naming`, `small-save-removed`, `small-save-says`, `small-save-search`, `small-save-typed`, `small-name-new`, `small-name-rename`, `small-name-says`, `small-name-typed`
- **Must also match:** `small-big-text`, `small-duo-open`, `small-duo-shut`, `small-motion`, `small-small-android`, `small-tablet`, `small-tablet-wide`
- **Files:** `app/src/app/lists/[event].tsx`, `app/src/look/SavePanel.tsx` (new), `app/src/app/(tabs)/index.tsx`, `app/src/search/Rows.tsx`, `app/src/app/event/[slug].tsx`, `app/src/app/list-name.tsx`, `app/src/app/_layout.tsx`
- **Sizes and settings:** The panel rides on the keyboard on Android. Solid on Android. Large text: the name wraps and stays whole.
- **Check:** Saving signed out goes through sign-in and then saves. The keyboard on Android.

### S40. Small screens: report

Pick a reason and it becomes the title, an optional note, Send in the bar and the result in the bar. The same screen still serves reports on hosts and people.

- **Kind:** Screen
- **Comes after:** S36
- **Owns 7 boards:** `small-report`, `small-report-long`, `small-report-others`, `small-report-picked`, `small-report-says`, `small-report-sent`, `small-report-typed`
- **Must also match:** `small-big-text`, `small-duo-open`, `small-duo-shut`, `small-motion`, `small-small-android`, `small-tablet`, `small-tablet-wide`
- **Files:** `app/src/app/report.tsx`, `app/src/app/_layout.tsx`
- **Check:** A report on a host and on a person in a room still sends.

## Stop 7. Booking and paying

### S41. Who is in, and where a refund stands

Tickets gain optional fields: the let-in time on each shared seat, and refund (amount, status, when it last moved). Slot tickets gain the same refund. No new table.

- **Kind:** API, strictest review
- **Files:** `contract/src/bookings.ts`, `contract/src/slots.ts`, `api/src/bookings.ts`, `api/src/slots/routes.ts`, `api tests beside each`
- **Check:** The refund is the booking's own, never another booking's for the same event.
- **Older versions:** Nothing changes: older apps ignore the new fields.

### S42. Where a moved event was

When a host changes an event's start or place, the API keeps the one before. Tickets gain optional moved (old start, old place name). Needs a new column; the number is taken at merge.

- **Kind:** API, strictest review
- **Files:** `api/src/db/schema.ts`, `api migration` (number taken at merge), `api/src/events/routes.ts`, `api/src/bookings.ts`, `contract/src/bookings.ts`, `api tests beside each`
- **Check:** After a second move, which earlier start is kept must follow the API's own refund rule; the builder reads it in api/src/events/rules.ts and does not invent one.
- **Older versions:** Nothing changes: older apps ignore the field. Events moved before this is live have no 'It was' line.

### S43. A place's fee, name and photo before paying; your waiting alerts

The slots read gains optional fee terms (so the held receipt can show the fee and total without making an order), the place's name and photo; slot tickets gain the photo; the 'check in from' and no-show minutes move into the contract; a paused place answers with its own code in place of 'not found'. Adds GET /me/slot-alerts, so the hour grid can show what you are waiting for after a restart.

- **Kind:** API, strictest review
- **Files:** `contract/src/slots.ts`, `api/src/slots/routes.ts`, `api/src/slots/rules.ts`, `api tests beside each`
- **Check:** The app works the fee out with the same function the server uses (feeTerms), and the server's order is still the price. Only your own alerts.
- **Older versions:** Older apps ignore the new fields. For a paused place they show the server's message, as they do for any refusal. A new route; older apps never call it.

### S44. Booking: the page and the tickets step

Booking becomes a full page with Back, where you watch the ticket being made: a stub a person, the still stepper above the bar, ticket kinds as tiles (up to three) or a list, free and team tickets, loading and failures. It stays ONE component with steps as state: the order, checkout and refs are not moved. No Back or swipe once a seat or money is moving. The later steps keep today's fields inside the new page until their own slices.

- **Kind:** Screen, strictest review
- **Comes after:** S07, S08, S05, S06, S33
- **Owns 11 boards:** `book-picks`, `book-free`, `book-team`, `book-read`, `book-duo-open`, `book-duo-shut`, `book-tablet`, `book-small-android`, `book-big-text`, `book-motion`, `book-says`
- **Files:** `app/src/app/book/[slug].tsx`, `app/src/book/Picks.tsx` (new), `app/src/app/_layout.tsx`, `app/src/pickers.tsx`
- **Sizes and settings:** Duo open and tablet: the ticket at the left, the choices at the right, one page. Large text: tiles become the list. Less motion: a stub appears with no growing.
- **Check:** Walk every path in pay.test.ts by hand on the fake API: same pick reuses its order; one order out at a time. A failed or offline call never traps you on a page with no Back.

### S45. Booking: names and questions

Names typed one stub at a time with three in view; the team name as its own step; one question a screen with big answers and Skip.

- **Kind:** Screen, strictest review
- **Comes after:** S44
- **Owns 2 boards:** `book-names`, `book-asks`
- **Must also match:** `book-duo-open`, `book-duo-shut`, `book-tablet`, `book-small-android`, `book-big-text`, `book-motion`, `book-says`
- **Files:** `app/src/app/book/[slug].tsx`, `app/src/book/Names.tsx` (new), `app/src/book/Asks.tsx` (new), `app/src/nameFields.tsx`, `app/src/questionFields.tsx`
- **Sizes and settings:** The bar rides on the keyboard; the stub being typed stays in view on a small Android phone.
- **Check:** Names and answers are still part of the order's key: change one and a new order is made, not the old one reused.

### S46. Booking: review, codes, the receipt, how to pay

The paper receipt under the ticket, a code as a Lilac slip with Remove and typed on its own step, and the ways to pay as tiles in the page (last used, up to three UPI apps, Card, More). Drops the 'Apple Pay coming soon' row. The full list of ways to pay as a page.

- **Kind:** Screen, strictest review
- **Comes after:** S45
- **Owns 4 boards:** `book-review`, `book-codes`, `book-nopay`, `book-how`
- **Must also match:** `book-duo-open`, `book-duo-shut`, `book-tablet`, `book-small-android`, `book-big-text`, `book-motion`, `book-says`
- **Files:** `app/src/app/book/[slug].tsx`, `app/src/book/Review.tsx` (new), `app/src/codeField.tsx`, `app/src/fact.tsx`, `app/src/payChoices.tsx`, `app/src/app/pay.tsx`, `app/src/app/_layout.tsx`
- **Sizes and settings:** Large text: the receipt's amounts go under their names. The UPI apps shown are the ones on the phone; Android and iPhone lists differ.
- **Check:** Every number on the receipt is the server's order. Fee 3% or 5% by the host's plan, on top or inside. A free-by-code booking never opens Razorpay. UPI verify and a direct UPI payment on a real phone, with a small real amount, by the owner.

### S47. Booking: paid, not yet, and sent back

Success stays on the page: the QR at 200 where the stubs were, Add to calendar, Share a seat, 'You're going'. The empty QR 'Not yours yet' with Check again. Refunded while paying: the grey ticket and the refund track. The refund names the way you paid only because it was paid just now.

- **Kind:** Screen, strictest review
- **Comes after:** S46, S41
- **Owns 2 boards:** `book-paid`, `book-refunds`
- **Must also match:** `book-duo-open`, `book-duo-shut`, `book-tablet`, `book-small-android`, `book-big-text`, `book-motion`, `book-says`
- **Files:** `app/src/app/book/[slug].tsx`, `app/src/book/Done.tsx` (new)
- **Sizes and settings:** Less motion: the QR is simply there.
- **Check:** Never reopen checkout while 'confirming'; never pay while an attempt is 'pending'. Check again asks at most as often as the server allows.

### S48. Booking: dead ends and the waitlist

Closed, sold out and under 21 as a grey ticket with two other events; the waitlist as a ticket with its stub torn off, the stepper staying after you join. Deletes the old booking fields and step capsule that nothing uses now.

- **Kind:** Screen, strictest review
- **Comes after:** S47
- **Owns 2 boards:** `book-gone`, `book-wait`
- **Must also match:** `book-duo-open`, `book-duo-shut`, `book-tablet`, `book-small-android`, `book-big-text`, `book-motion`, `book-says`
- **Files:** `app/src/app/book/[slug].tsx`, `app/src/book/Gone.tsx` (new), `app/src/pickers.tsx`, `app/src/nameFields.tsx` (deleted when nothing uses it), `app/src/questionFields.tsx` (deleted when nothing uses it)
- **Check:** Five waitlists at most; the refusal reads in the bar.

## Stop 8. Tickets

### S49. Ticket: the page

The ticket is the page: the new ticket with its photo, the bar with the countdown, distance and Directions (Join when online), Seats, Paid with the receipt, Can't come, the host's words folding at three lines, 'Loved it' on the photo, and the kept copy with no signal said in the bar. Loading, failed and signed out.

- **Kind:** Screen, strictest review
- **Comes after:** S07, S08, S05, S06, S41
- **Owns 12 boards:** `tix-first`, `tix-words`, `tix-onit`, `tix-trouble`, `tix-duo-open`, `tix-duo-shut`, `tix-tablet`, `tix-tablet-wide`, `tix-small-android`, `tix-big-text`, `tix-motion`, `tix-says`
- **Files:** `app/src/app/ticket/[id].tsx`, `app/src/tix/Seats.tsx` (new), `app/src/app/_layout.tsx`
- **Sizes and settings:** Tablet wide: the ticket fixed at the left. Large text: the ticket's top part grows by 18. With no signal and no kept photo the ticket uses its no-photo face.
- **Check:** The receipt counts claimed seats too. Add to calendar and Share are gone from dead tickets. The Telugu line waits for a Telugu reader (owner).

### S50. Ticket: at the door, and after

The door state: the ticket folds, the QR at 290, the page brighter, 'Show the code' turning the card over, and the stub tearing off with 'You're in' and the time. The page reads the ticket again on a timer on the day, since no message says someone was let in. Over, cancelled and passed on: no QR, grey, the bar says which, with the refund track.

- **Kind:** Screen
- **Comes after:** S49, S17
- **Owns 2 boards:** `tix-doors`, `tix-over`
- **Must also match:** `tix-duo-open`, `tix-duo-shut`, `tix-tablet`, `tix-tablet-wide`, `tix-small-android`, `tix-big-text`, `tix-motion`, `tix-says`
- **Files:** `app/src/app/ticket/[id].tsx`, `app/src/tix/Door.tsx` (new), `app/src/tickets.ts`, `app/src/tickets.test.ts`
- **Sizes and settings:** Less motion: the card does not flip, the code replaces the QR. The flip has a button, so a screen reader can do it.
- **Check:** The words are 'first in at', because the API keeps the first let-in time, not the last. Brightness goes back on leaving.

### S51. Ticket: sharing seats, passing on, claiming

Stubs are people: Share on an open stub, a name on a claimed one, Take back with the confirm in the bar, passing the whole ticket on, and the claim page as a ticket with a stub coming to you, with each refusal after the tap.

- **Kind:** Screen, strictest review
- **Comes after:** S49
- **Owns 4 boards:** `tix-share`, `tix-passing`, `tix-claim`, `tix-claimno`
- **Must also match:** `tix-duo-open`, `tix-duo-shut`, `tix-tablet`, `tix-tablet-wide`, `tix-small-android`, `tix-big-text`, `tix-motion`, `tix-says`
- **Files:** `app/src/app/ticket/[id].tsx`, `app/src/tix/Seats.tsx`, `app/src/app/claim/[link].tsx`
- **Sizes and settings:** The share sheet is the phone's own on both.
- **Check:** A paid ticket for one, and a named booking, offer no link. 'Both in' is said only when the count says so.

### S52. Ticket: names, team, answers

Names changed one at a time on a stub, the team and its rename, and answers one question a screen.

- **Kind:** Screen
- **Comes after:** S49, S48
- **Owns 3 boards:** `tix-people`, `tix-teams`, `tix-answers`
- **Must also match:** `tix-duo-open`, `tix-duo-shut`, `tix-tablet`, `tix-tablet-wide`, `tix-small-android`, `tix-big-text`, `tix-motion`, `tix-says`
- **Files:** `app/src/app/names/[id].tsx`, `app/src/app/answers/[id].tsx`, `app/src/app/ticket/[id].tsx`, `app/src/app/_layout.tsx`
- **Sizes and settings:** The bar rides on the keyboard.
- **Check:** The whole list of names is still sent on each change. No name carries 'In': the door keeps a count only.

### S53. Ticket: asking for money back, a moved event, cancelling

The refund ask with the receipt first and the reason typed on its own step; the moved event with 'It changed', the old value when the API has it, and 'All your money' only when the API offers it; cancelling with the confirm in the bar.

- **Kind:** Screen, strictest review
- **Comes after:** S49, S42, S47
- **Owns 3 boards:** `tix-asking`, `tix-moved`, `tix-cancel`
- **Must also match:** `tix-duo-open`, `tix-duo-shut`, `tix-tablet`, `tix-tablet-wide`, `tix-small-android`, `tix-big-text`, `tix-motion`, `tix-says`
- **Files:** `app/src/app/refund/[id].tsx`, `app/src/app/ticket/[id].tsx`, `app/src/app/_layout.tsx`
- **Sizes and settings:** Large text: the receipt's amounts go under their names.
- **Check:** A move of two hours or less with the same place is told, with no money offered. That is the rule; the drawing's third phone is not built as drawn.

## Stop 9. Places to play

### S54. Play: picking a game, a day and hours

The place's page: its photo going from dark to lit, name, street, distance and Directions, games as words with prices, days as a word row, and the hour grid (five across, four for gaming and large text): tap a start, tap on to take up to four hours. It stays ONE component: the hold is still let go on leaving, the two pollers stay. Loading, not found, paused, failed, signed out.

- **Kind:** Screen, strictest review
- **Comes after:** S52, S43, S05, S06
- **Owns 12 boards:** `play-turf`, `play-others`, `play-days`, `play-trouble`, `play-duo-open`, `play-duo-shut`, `play-tablet`, `play-tablet-wide`, `play-small-android`, `play-big-text`, `play-motion`, `play-says`
- **Files:** `app/src/app/slot/[venue].tsx`, `app/src/play/Grid.tsx` (new), `app/src/play/grid.ts` (new), `app/src/play/grid.test.ts` (new), `app/src/app/_layout.tsx`
- **Sizes and settings:** Tablet wide: the photo and facts at the left, the grid at the right. Large text: four across. Each cell is 44 or more and reads its hour, price and state to a screen reader.
- **Check:** Joined lit cells wrap across rows correctly. Pitches start on the hour; gaming may start at half past.

### S55. Play: waiting, holding, time's up

A taken hour with 'Tell me' and your waiting alerts with Stop; the hold with the big clock, the receipt with the fee, and 'Let it go' confirmed in the bar; time's up with 'Hold it again'.

- **Kind:** Screen, strictest review
- **Comes after:** S54, S43
- **Owns 3 boards:** `play-taken`, `play-holding`, `play-ended`
- **Must also match:** `play-duo-open`, `play-duo-shut`, `play-tablet`, `play-tablet-wide`, `play-small-android`, `play-big-text`, `play-motion`, `play-says`
- **Files:** `app/src/app/slot/[venue].tsx`, `app/src/play/Held.tsx` (new), `app/src/slots.ts`, `app/src/slots.test.ts`
- **Sizes and settings:** The clock is read to a screen reader once a minute, not every second.
- **Check:** A hold with an order that may still be paid is never let go. If the price changed from free, it says what it costs now (a bug today).

### S56. Play: paying and the result

Paying a held slot, 'money may be moving' with Check again, no way to pay, success on the page, and money sent back.

- **Kind:** Screen, strictest review
- **Comes after:** S55, S46
- **Owns 3 boards:** `play-paying`, `play-nopay`, `play-sentback`
- **Must also match:** `play-duo-open`, `play-duo-shut`, `play-tablet`, `play-tablet-wide`, `play-small-android`, `play-big-text`, `play-motion`, `play-says`
- **Files:** `app/src/app/slot/[venue].tsx`, `app/src/play/Held.tsx`
- **Check:** Every path in slots.test.ts by hand on the fake API. A real slot paid on a phone by the owner.

### S57. Play: your slot, and cancelling it

The slot ticket with the place's photo, 'Check in from', Paid with the receipt, the desk state, let go and over. Deletes the old pearl ticket, which nothing uses now. Cancel with the receipt on the page, what comes back, and the refund track after.

- **Kind:** Screen, strictest review
- **Comes after:** S56, S50
- **Owns 3 boards:** `play-yours`, `play-desk`, `play-cancel`
- **Must also match:** `play-duo-open`, `play-duo-shut`, `play-tablet`, `play-tablet-wide`, `play-small-android`, `play-big-text`, `play-motion`, `play-says`
- **Files:** `app/src/app/slot-ticket/[id].tsx`, `app/src/pearl.tsx` (deleted), `app/src/app/slot-cancel/[id].tsx`, `app/src/app/_layout.tsx`
- **Sizes and settings:** As the ticket page.
- **Check:** 'Check in from' uses the contract's minutes, the same the desk uses. The fee stays with Orbit on a player's cancel; the page says so before the tap.

## Stop 10. Welcome, asks and gates

### S58. Which limit was hit

The 'too many' refusal on sending a code and on starting Google gains an optional limit: 'phone' or 'codes'. The two look the same today and need different screens.

- **Kind:** API, strictest review
- **Files:** `contract/src/user.ts`, `api/src/auth/routes.ts`, `api/src/auth/api.test.ts`
- **Check:** No new way to learn whether a number has an account.
- **Older versions:** Nothing changes: older apps ignore the field and show the message as now.

### S59. Opening: welcome

The first launch after the mark, the eight turning words and photos (still with less motion), and 'You're signed in' on coming back. Ships the photos. Removes the rings, the phone picture and the old welcome pictures.

- **Kind:** Screen
- **Comes after:** S12, S06
- **Owns 12 boards:** `start-splash-first`, `start-welcome`, `start-welcome-run`, `start-welcome-sing`, `start-welcome-play`, `start-welcome-signed-in`, `start-small-android`, `start-duo-shut`, `start-duo-open`, `start-tablet`, `start-tablet-wide`, `start-big-text`
- **Files:** `app/src/app/welcome.tsx`, `app/src/welcome.ts`, `app/src/welcome.test.ts`, `app/assets/welcome`
- **Sizes and settings:** Tablet and tablet wide: photo left, words right. Large text: the turning word drops a size and never cuts. Where a board shows an event's own photo it is Photo's first look.
- **Check:** The photos are cleared to ship (owner).

### S60. Opening: the location ask

The first-run ask as a full screen with one button, Continue; finding with Stop, failed, and off with numbered steps for each phone; and notifications switched off.

- **Kind:** Screen
- **Comes after:** S59, S23
- **Owns 7 boards:** `start-location`, `start-location-prompt`, `start-location-finding`, `start-location-failed`, `start-location-off`, `start-location-off-android`, `start-push-off`
- **Must also match:** `start-small-android`, `start-duo-shut`, `start-duo-open`, `start-tablet`, `start-tablet-wide`, `start-big-text`
- **Files:** `app/src/app/allow.tsx`, `app/src/app/_layout.tsx`
- **Sizes and settings:** The steps differ on Android, as drawn.
- **Check:** Coming back from Settings picks up the new answer.

### S61. Opening: the gates

Update needed, suspended, closed, waiting to be deleted, and new terms (Read them, then Accept, and 'I don't accept' leading to Log out or Delete account). The ticket bar stands at the foot whenever the phone keeps tickets, on every gate. If the terms changed again meanwhile, the app reads them again.

- **Kind:** Screen, strictest review
- **Comes after:** S59, S50
- **Owns 9 boards:** `start-update`, `start-suspended`, `start-suspended-plain`, `start-closed`, `start-deletion`, `start-terms`, `start-terms-read`, `start-gate-says`, `start-gate-wide`
- **Must also match:** `start-small-android`, `start-duo-shut`, `start-duo-open`, `start-tablet`, `start-tablet-wide`, `start-big-text`
- **Files:** `app/src/gates.tsx`, `app/src/gate.ts`, `app/src/gate.test.ts`
- **Sizes and settings:** Wide: as start-gate-wide.
- **Check:** The order of the gates does not change (gate.test.ts). A gated person can still show a kept ticket's QR.

### S62. Opening: Orbit's asks

Orbit's ask grows out of the bar with 'Tell me' and 'Not now', then the phone's own prompt, then 'You'll hear' or 'No notifications, then'. A notification arriving while the app is open. Removes the old speech bubble.

- **Kind:** Screen
- **Comes after:** S61, S39
- **Owns 7 boards:** `start-ask-follow`, `start-ask-prompt`, `start-ask-prompt-android`, `start-ask-done`, `start-ask-no`, `start-asks`, `start-push-in-app`
- **Must also match:** `start-small-android`, `start-duo-shut`, `start-duo-open`, `start-tablet`, `start-tablet-wide`, `start-big-text`
- **Files:** `app/src/push.tsx`, `app/src/orbitSays.tsx` (deleted when nothing uses it), `app/src/app/host/[slug].tsx`, `app/src/app/lists/[event].tsx`
- **Sizes and settings:** Android's prompt differs, as drawn.
- **Check:** One ask only, as today. The result of the phone's prompt is what the bar says.

## Stop 11. Sign in

### S63. Sign in: the start

Sign-in becomes a full screen, one question a screen, Back not a cross: the number or email, the photo and line of what you tapped, the bar over the keys as the only button and the only place for errors, and the waiting light. It stays ONE step machine: run() and prove() are not changed. Later steps keep today's fields inside the new screen until their slices.

- **Kind:** Screen, strictest review
- **Comes after:** S58, S06, S09
- **Owns 12 boards:** `sign-start`, `sign-start-typing`, `sign-start-phone`, `sign-sending`, `sign-start-email`, `sign-start-long`, `sign-start-abroad`, `sign-from`, `sign-then`, `sign-motion`, `sign-big-start`, `sign-big-text`
- **Must also match:** `sign-small-android`, `sign-small-rest`, `sign-duo-shut`, `sign-duo-open`, `sign-tablet`, `sign-tablet-typed`, `sign-tablet-wide`
- **Files:** `app/src/app/login.tsx`, `app/src/sign/Start.tsx` (new), `app/src/app/_layout.tsx`, `app/src/account/kit.tsx`
- **Sizes and settings:** Small phones: the photo gives way before the keys do. Large text: the question wraps, the field keeps one line. Sign in's own photo bands keep their own fade; where a board shows the tapped event's photo whole, it is Photo's first look.
- **Check:** mobile/src/signin.ts and signinSteps.ts are not changed (the partner apps use them). Closing at any question still runs or drops the tapped action as today.

### S64. Sign in: other ways, and every size

Use email and Use number, the start with no extra ways, Android's start, and no passkey on this phone. This slice also settles sign-in at every width.

- **Kind:** Screen, strictest review
- **Comes after:** S63
- **Owns 11 boards:** `sign-start-use-email`, `sign-start-plain`, `sign-start-android`, `sign-no-passkey`, `sign-small-android`, `sign-small-rest`, `sign-duo-shut`, `sign-duo-open`, `sign-tablet`, `sign-tablet-typed`, `sign-tablet-wide`
- **Files:** `app/src/app/login.tsx`, `app/src/sign/Start.tsx`, `app/src/ways.ts` (read only)
- **Sizes and settings:** Tablet: the question at the left, the keys at the right; tablet wide as drawn. Duo open keeps the phone's order.
- **Check:** On the number step the app no longer repeats the server's 'Use your email instead' where email can't help.

### S65. Sign in: the code

Six plain digits, shake and clear on a wrong one, Open WhatsApp only when it is there, Paste, checking, no code came, the email code, paused, and the two 'too many' screens: codes used up (offers the ways that still work) and tries used up (does not).

- **Kind:** Screen, strictest review
- **Comes after:** S64
- **Owns 10 boards:** `sign-code`, `sign-code-typing`, `sign-code-copied`, `sign-code-checking`, `sign-code-wrong`, `sign-code-none`, `sign-code-email`, `sign-paused`, `sign-no-codes`, `sign-no-tries`
- **Must also match:** `sign-small-android`, `sign-small-rest`, `sign-duo-shut`, `sign-duo-open`, `sign-tablet`, `sign-tablet-typed`, `sign-tablet-wide`
- **Files:** `app/src/app/login.tsx`, `app/src/sign/Code.tsx` (new), `app/src/account/kit.tsx`
- **Sizes and settings:** Less motion: no shake, the digits clear and the line says why. The six digits are one field to a screen reader.
- **Check:** 'That number or email was just used' now starts sign-in again, as the server asks. Against a server without the limit field both 'too many' cases show the safer screen (tries used up).

### S66. Sign in: whose account, your name and birthday

Adding a number, its paused state, 'Is this you?', going on as them, and an account with no name. Name and birthday as two screens (still one sign-up call), making the account, and under 18 with the day it opens.

- **Kind:** Screen, strictest review
- **Comes after:** S65
- **Owns 13 boards:** `sign-number`, `sign-number-paused`, `sign-you`, `sign-you-going`, `sign-you-no-name`, `sign-about`, `sign-about-known`, `sign-about-long`, `sign-born`, `sign-born-age`, `sign-making`, `sign-under-18`, `sign-under-18-waits`
- **Must also match:** `sign-small-android`, `sign-small-rest`, `sign-duo-shut`, `sign-duo-open`, `sign-tablet`, `sign-tablet-typed`, `sign-tablet-wide`
- **Files:** `app/src/app/login.tsx`, `app/src/sign/You.tsx` (new), `app/src/sign/About.tsx` (new)
- **Sizes and settings:** The birthday picker is the phone's own on each.
- **Check:** 'Start fresh' says it takes the number off the old account, before the tap. The app reads opensOn now. Nothing about an under-18 is kept on the phone beyond what the server says.

### S67. Sign in: you're in, and the questions after

'You're in' and 'Welcome back', and the add-email, add-Google and passkey questions, move off the sign-in screen onto the page underneath, in its bar. Their tokens are kept outside the screen so they outlive it. Every error line.

- **Kind:** Screen, strictest review
- **Comes after:** S66, S24
- **Owns 5 boards:** `sign-in-new`, `sign-in-back`, `sign-ask-passkey`, `sign-after`, `sign-says`
- **Must also match:** `sign-small-android`, `sign-small-rest`, `sign-duo-shut`, `sign-duo-open`, `sign-tablet`, `sign-tablet-typed`, `sign-tablet-wide`
- **Files:** `app/src/app/login.tsx`, `app/src/session.ts`, `app/src/sign/after.ts` (new), `app/src/sign/after.test.ts` (new), `app/src/note.tsx`
- **Sizes and settings:** The questions use the bar, so they follow its rules.
- **Check:** The tokens are held in memory only, and dropped on sign-out and after their time. The tapped action runs once.

### S68. Sign in: still you, passkeys, the system sheets, links

'Still you?' with the ways as big words and the reason, its code and loading, naming a passkey, what stands behind the Google, passkey and Apple sheets, and links into the app. Deletes the old sheet frame if nothing uses it.

- **Kind:** Screen, strictest review
- **Comes after:** S67
- **Owns 10 boards:** `sign-confirm`, `sign-confirm-why`, `sign-confirm-loading`, `sign-confirm-code`, `sign-confirm-says`, `sign-passkey-name`, `sign-passkey-says`, `sign-google`, `sign-phone-sheets`, `sign-links`
- **Must also match:** `sign-small-android`, `sign-small-rest`, `sign-duo-shut`, `sign-duo-open`, `sign-tablet`, `sign-tablet-typed`, `sign-tablet-wide`
- **Files:** `app/src/app/account/verify.tsx`, `app/src/app/account/passkey-name.tsx`, `app/src/ways.ts`, `app/src/app/google.tsx`, `app/src/app/+native-intent.ts`, `app/src/sheet.tsx` (deleted when nothing uses it)
- **Sizes and settings:** The system sheets are the phone's own.
- **Check:** An event, host or ticket link opens the right page signed in and signed out, on Android. The iPhone side waits for the web deploy.

## Stop 12. Account

### S69. A payment's photo and reason; a saved event's waitlist

GET /me/payments gains optional image and why (why money came back). GET /me/saves sends waitlist as the public reads do.

- **Kind:** API, strictest review
- **Files:** `contract/src/money.ts`, `api/src/payments/routes.ts`, `api/src/saves.ts`, `api tests beside each`
- **Check:** why is one of a fixed list of reasons, never a person's typed words.
- **Older versions:** Nothing changes: older apps ignore the fields.

### S70. The answer to a hosting request reaches Orbit

When staff answer a request to host, the person also gets a row in Orbit's inbox and a notification on Orbit, not only in the partner apps.

- **Kind:** API, strictest review
- **Files:** `contract/src/notifications.ts`, `api/src/hosts/requests.ts`, `api/src/notifications.ts`, `api tests beside each`
- **Check:** Only the person who asked is told.
- **Older versions:** Older apps get the row and open /account/host, where they see today's form. Not wrong, only plain.

### S71. Account: the main page

The strip of last nights' photos, your name, the next ticket lying down, four picture tiles, the eight rows, Log out with its confirm in the bar, Terms, Privacy, Delete, the version, Edit. The pages the drawing folded away are removed. On tablets your things are at the left and the open one at the right.

- **Kind:** Screen
- **Comes after:** S69, S08, S05, S06, S68
- **Owns 11 boards:** `acct-first`, `acct-rest`, `acct-went`, `acct-says`, `acct-motion`, `acct-small-android`, `acct-duo-shut`, `acct-duo-open`, `acct-tablet`, `acct-tablet-wide`, `acct-big-text`
- **Files:** `app/src/app/account/index.tsx`, `app/src/account/page.tsx`, `app/src/account/foot.tsx`, `app/src/app/account/profile.tsx`, `app/src/app/account/refunds.tsx` (deleted), `app/src/app/legal.tsx`, `app/src/app/_layout.tsx`
- **Sizes and settings:** Tablet: two panes. Large text: the four tiles go two by two. Initials use Resolution, which the native slice loaded.
- **Check:** Every number comes from reads the app already makes. A theme row or an icon name that shipped still works for a phone that has it.

### S72. Account: edit, tickets, nights out

Edit with the photo as the page and no Save button (it saves as you go, the bar says so, Undo); your tickets; nights out as a photo wall with hearts and 'Didn't happen'. The shared empty and failed states of Account. Deletes the old city list.

- **Kind:** Screen
- **Comes after:** S71, S22
- **Owns 5 boards:** `acct-edit`, `acct-tickets`, `acct-been`, `acct-none`, `acct-trouble`
- **Must also match:** `acct-motion`, `acct-small-android`, `acct-duo-shut`, `acct-duo-open`, `acct-tablet`, `acct-tablet-wide`, `acct-big-text`
- **Files:** `app/src/app/account/edit.tsx`, `app/src/app/account/city.tsx`, `app/src/citySheet.tsx` (deleted), `app/src/app/account/tickets.tsx`, `app/src/app/account/history.tsx`, `app/src/account/empty.tsx`
- **Sizes and settings:** The photo wall is three across on a phone and five on a tablet.
- **Check:** Birthday shows as a fact when there is one. There is no 'Add yours': no route adds one.

### S73. Account: saved, a list, following, likes

Saved as list piles with each event's state and a count of past ones, a list's page and menu, following as marks three across with Undo and a box at the foot when there are many, and likes as photo tiles that are grey until picked.

- **Kind:** Screen
- **Comes after:** S72
- **Owns 4 boards:** `acct-saves`, `acct-alist`, `acct-following`, `acct-liking`
- **Must also match:** `acct-motion`, `acct-small-android`, `acct-duo-shut`, `acct-duo-open`, `acct-tablet`, `acct-tablet-wide`, `acct-big-text`
- **Files:** `app/src/app/account/saved.tsx`, `app/src/account/saved.tsx`, `app/src/app/account/list/[id].tsx`, `app/src/app/account/following.tsx`, `app/src/app/account/interests.tsx`
- **Sizes and settings:** Hold-down on a saved event has the same actions in its menu. Likes use Photo's colourless state.
- **Check:** The picks switches are hidden unless the server has PICKS on.

### S74. Account: payments, and pay with

Payments as one page with the three-step refund track and the paper receipt with Copy; Pay with, the first one large, tap to swap, with UPI verify. Card and UPI details stay on the phone.

- **Kind:** Screen, strictest review
- **Comes after:** S71
- **Owns 2 boards:** `acct-payments`, `acct-paying`
- **Must also match:** `acct-motion`, `acct-small-android`, `acct-duo-shut`, `acct-duo-open`, `acct-tablet`, `acct-tablet-wide`, `acct-big-text`
- **Files:** `app/src/app/account/transactions.tsx`, `app/src/app/account/payment.tsx`, `app/src/payChoices.tsx`
- **Sizes and settings:** Large text: amounts go under their names.
- **Check:** The third step reads 'With your bank': Orbit can see the money sent, not landed. No card number is shown.

### S75. Account: notifications, looks, on this phone, help

Notifications with Phone and Email tabs and a row a switch with a fixed picture for each kind, and the 'From Orbit' rows; Looks as the icon grid of nine; and what this phone allows. Help with the first four answers as tiles and 'All N' for the rest, and writing to Orbit.

- **Kind:** Screen
- **Comes after:** S71
- **Owns 4 boards:** `acct-telling`, `acct-looking`, `acct-allowed`, `acct-helping`
- **Must also match:** `acct-motion`, `acct-small-android`, `acct-duo-shut`, `acct-duo-open`, `acct-tablet`, `acct-tablet-wide`, `acct-big-text`
- **Files:** `app/src/app/account/notifications.tsx`, `app/src/notices.ts`, `app/src/notices.test.ts`, `app/src/app/account/appearance.tsx`, `app/src/app/account/permissions.tsx`, `app/src/app/account/help.tsx`
- **Sizes and settings:** Android has no icon picker where the phone does not allow it; as today.
- **Check:** Turning any row on also turns push on for an account that had it off, since the one big switch is gone. The shipped icon name InOrbit is never removed. A reply from staff shows until a newer one comes; there is no read mark.

### S76. Account: ways in, contact, a browser

Ways in with pictures of each phone, tablet and computer (picked from the device's name) and the marks of each way; changing number or email; signing a browser in.

- **Kind:** Screen, strictest review
- **Comes after:** S71
- **Owns 3 boards:** `acct-secure`, `acct-contact`, `acct-browser`
- **Must also match:** `acct-motion`, `acct-small-android`, `acct-duo-shut`, `acct-duo-open`, `acct-tablet`, `acct-tablet-wide`, `acct-big-text`
- **Files:** `app/src/app/account/security.tsx`, `app/src/app/account/contact.tsx`, `app/src/app/account/browser.tsx`
- **Sizes and settings:** More than three devices go on as the same rows.
- **Check:** The rules stay: the last way in can't be removed, and fresh proof is asked before a change. The browser row stays hidden until the website's side is on.

### S77. Account: asking to host

The seven-step ask to host (a calendar for the date, the whole day for the time, not mornings only), the review, then the five answers: waiting, take it back, change it, yes, no. It sends for real now. Where it starts follows the owner's answer.

- **Kind:** Screen
- **Comes after:** S75, S70
- **Owns 2 boards:** `acct-asking`, `acct-asked`
- **Must also match:** `acct-motion`, `acct-small-android`, `acct-duo-shut`, `acct-duo-open`, `acct-tablet`, `acct-tablet-wide`, `acct-big-text`
- **Files:** `app/src/app/account/host.tsx`, `app/src/requests.ts`, `app/src/requests.test.ts` (new)
- **Sizes and settings:** One step a screen; the bar rides on the keyboard.
- **Check:** When Orbit asks for a change its note is shown; no line is lit, because the API says no field. 'You can add a logo' is words, not a button.

### S78. Account: deleting

Delete with the greyed photos, what is cancelled, and the things that block it. After it, 'Keep it' opens sign-in, because every session has ended.

- **Kind:** Screen, strictest review
- **Comes after:** S71
- **Owns 1 board:** `acct-deleting`
- **Must also match:** `acct-motion`, `acct-small-android`, `acct-duo-shut`, `acct-duo-open`, `acct-tablet`, `acct-tablet-wide`, `acct-big-text`
- **Files:** `app/src/app/account/delete.tsx`
- **Sizes and settings:** Uses Photo's colourless state.
- **Check:** The lists of what goes and what is kept follow the owner's answer (the server's lists by default).

## Stop 13. Hosts, performers and rooms

### S79. Host: the page

The host's page: the real square logo, the strip of nights through time (past at the left and grey, the next in the middle with the star), the words under the middle one changing with its state, Follow and the bell in the bar, 'Back to the next', and a quiet host. The strip is a snapping sideways scroll.

- **Kind:** Screen
- **Comes after:** S34, S62
- **Owns 12 boards:** `host-first`, `host-stands`, `host-kinds`, `host-follow`, `host-quiet`, `host-small-android`, `host-duo-shut`, `host-duo-open`, `host-tablet`, `host-tablet-wide`, `host-big-text`, `host-motion`
- **Files:** `app/src/app/host/[slug].tsx`, `app/src/host/Strip.tsx` (new), `app/src/hosts.ts`, `app/src/hosts.test.ts`
- **Sizes and settings:** Tablet: five posters in view. Less motion: the strip still scrolls, nothing slides by itself. Each poster is reachable by a screen reader in order.
- **Check:** The page now reads your waitlist and ticket for the middle night.

### S80. Host: a place, menus, lists, failures

A place to play as a host ('See hours'), the one More menu, 'Every event', 'Every club' and 'All of what they say' as pages, loading and failures, and every bar line. Deletes the old book bar if nothing uses it.

- **Kind:** Screen
- **Comes after:** S79, S57
- **Owns 4 boards:** `host-places`, `host-menus`, `host-trouble`, `host-says`
- **Must also match:** `host-small-android`, `host-duo-shut`, `host-duo-open`, `host-tablet`, `host-tablet-wide`, `host-big-text`, `host-motion`
- **Files:** `app/src/app/host/[slug].tsx`, `app/src/app/host/[slug]/events.tsx` (new), `app/src/app/host/[slug]/clubs.tsx` (new), `app/src/app/host/[slug]/said.tsx` (new), `app/src/bookBar.tsx` (deleted when nothing uses it)
- **Check:** Past events stop at the twelve the API sends.

### S81. Host: a performer, and Loved it

A performer as a page with the tour poster and Watch or Listen in the bar; Loved it with the photo grey until the first tag is picked, Send in the bar, and 'Follow who was on?'.

- **Kind:** Screen
- **Comes after:** S79
- **Owns 2 boards:** `host-person`, `host-loved`
- **Must also match:** `host-small-android`, `host-duo-shut`, `host-duo-open`, `host-tablet`, `host-tablet-wide`, `host-big-text`, `host-motion`
- **Files:** `app/src/app/person/[id].tsx`, `app/src/app/loved/[event].tsx`, `app/src/app/_layout.tsx`
- **Sizes and settings:** Less motion: the colour returns at once.
- **Check:** Going back from a performer lands on the event it was opened from.

### S82. Room: joining, the room, a person

The room rebuilt: the badge (ribbon, front and back), yours folded at the top, people with square pictures, a person's badge as its own page turning over once you are connected, and finding by name.

- **Kind:** Screen
- **Comes after:** S81
- **Owns 3 boards:** `host-joining`, `host-room`, `host-theirs`
- **Must also match:** `host-small-android`, `host-duo-shut`, `host-duo-open`, `host-tablet`, `host-tablet-wide`, `host-big-text`, `host-motion`
- **Files:** `app/src/app/room/[slug].tsx`, `app/src/room/Badge.tsx` (new), `app/src/room/Person.tsx` (new), `app/src/rooms.ts`, `app/src/rooms.test.ts`
- **Sizes and settings:** Less motion: the badge does not flip, its back replaces its front. The flip has a button.
- **Check:** A way to reach someone shows only once both are connected.

### S83. Room: staying safe, changing your badge, the end

Report and hide, the three-step badge wizard, and the room ending.

- **Kind:** Screen
- **Comes after:** S82, S40
- **Owns 3 boards:** `host-safe`, `host-changing`, `host-ends`
- **Must also match:** `host-small-android`, `host-duo-shut`, `host-duo-open`, `host-tablet`, `host-tablet-wide`, `host-big-text`, `host-motion`
- **Files:** `app/src/app/room/[slug].tsx`, `app/src/room/Wizard.tsx` (new), `app/src/rooms.ts`, `app/src/rooms.test.ts`
- **Sizes and settings:** The wizard is one step a screen.
- **Check:** 'Other' reads 'Something else'; the value sent does not change.

## Stop 14. Inbox and Ask Orbit

### S84. Facts on an inbox row

Inbox rows gain optional data: a short list of facts allowed for each kind (an amount, a due day, a start, a name, a station, a role, a reason). Needs a new column; the number is taken at merge.

- **Kind:** API
- **Files:** `api/src/db/schema.ts`, `api migration` (number taken at merge), `api/src/me-notifications.ts`, `api/src/notifications.ts`, `contract/src/notifications.ts`, `api tests beside each`
- **Check:** Only the allowed facts for each kind are sent.
- **Older versions:** Nothing changes: older apps ignore the field. Rows written before this have none, and the new app shows their words.

### S85. Inbox: the page

'N new', the first three unread whole and the rest as rows, read ones under 'Before', the end line, loading shapes, failed with Try again (blank today), 'No signal, as of' from a kept copy, and the smaller failures.

- **Kind:** Screen
- **Comes after:** S84, S08, S05, S82
- **Owns 10 boards:** `inbox-first`, `inbox-states`, `inbox-says`, `inbox-small-android`, `inbox-duo-shut`, `inbox-duo-open`, `inbox-tablet`, `inbox-tablet-wide`, `inbox-big-text`, `inbox-motion`
- **Files:** `app/src/app/inbox.tsx`, `app/src/inboxStore.ts`, `app/src/inbox.ts`, `app/src/inbox.test.ts`, `app/src/kept.ts`
- **Sizes and settings:** Tablet: the list at the left, the opened thing at the right. The row you pull aside has its actions in a menu too.
- **Check:** A failed first read no longer leaves a blank page.

### S86. Inbox: ticket and money messages

The twenty kinds about tickets and money, each as its own thing: the lying ticket, the receipt with its track, the place and hour. The app writes each kind's headline; the server's words are the line under it. An unknown kind is plain words.

- **Kind:** Screen
- **Comes after:** S85
- **Owns 2 boards:** `inbox-tickets`, `inbox-money`
- **Must also match:** `inbox-small-android`, `inbox-duo-shut`, `inbox-duo-open`, `inbox-tablet`, `inbox-tablet-wide`, `inbox-big-text`, `inbox-motion`
- **Files:** `app/src/notices.ts`, `app/src/notices.test.ts`, `app/src/inbox/Rows.tsx` (new)
- **Sizes and settings:** Large text: a row's picture goes above its words.
- **Check:** A big amount or date is shown only when the row carries it as a fact; it is never read out of the sentence.

### S87. Inbox: people and account messages

The eighteen kinds about people and your account: the badge, a host's words beside their mark, a poster, a way in, Orbit's icon.

- **Kind:** Screen
- **Comes after:** S86
- **Owns 2 boards:** `inbox-people`, `inbox-yours`
- **Must also match:** `inbox-small-android`, `inbox-duo-shut`, `inbox-duo-open`, `inbox-tablet`, `inbox-tablet-wide`, `inbox-big-text`, `inbox-motion`
- **Files:** `app/src/notices.ts`, `app/src/notices.test.ts`, `app/src/inbox/Rows.tsx`
- **Sizes and settings:** As the slice before.
- **Check:** The deletion day shows big only on rows that carry it. The team invite keeps the API's words.

### S88. Ask Orbit: asking and answers

Chat rebuilt: a 380 ms colour rise in place of the long wave, the question as the title with the answer under it, events as cards (the app reads each event named in the answer), '2 more', Stop after ten seconds, 'Ask it again'. Bubbles, faces, typing-out, photos, voice and the mic go.

- **Kind:** Screen
- **Comes after:** S85, S13
- **Owns 3 boards:** `inbox-opening`, `inbox-ask`, `inbox-answers`
- **Must also match:** `inbox-small-android`, `inbox-duo-shut`, `inbox-duo-open`, `inbox-tablet`, `inbox-tablet-wide`, `inbox-big-text`, `inbox-motion`
- **Files:** `app/src/app/chat.tsx`, `app/src/ask/Cards.tsx` (new), `app/src/ask/parse.ts` (new), `app/src/ask/parse.test.ts` (new), `app/assets` (orb wave pictures removed)
- **Sizes and settings:** The box rides on the keyboard. Less motion: no rise. An answer is announced once it is whole.
- **Check:** The rules on what is sent stay (20 turns, aside lines left out).

### S89. Ask Orbit: what it can't do, and the extras

What it can't do, 'About this chat', reactions, and the suggestion chips with a photo guessed from their words. The two default chips it can't answer are replaced in the contract.

- **Kind:** Screen
- **Comes after:** S88
- **Owns 2 boards:** `inbox-cant`, `inbox-extras`
- **Must also match:** `inbox-small-android`, `inbox-duo-shut`, `inbox-duo-open`, `inbox-tablet`, `inbox-tablet-wide`, `inbox-big-text`, `inbox-motion`
- **Files:** `app/src/app/chat.tsx`, `contract/src/content.ts`, `contract/src/content.test.ts`
- **Check:** A chip with no kind in its words gets no photo. Staff's own saved chips are changed by the owner in HQ.

## Stop 15. Widgets, lock screen and live view

### S90. The hour's colour on the live view

The live view's card gains an optional colour name, set by the app and by the API's pushes.

- **Kind:** API
- **Files:** `contract/src/liveActivities.ts`, `api/src/live.ts`, `api tests beside each`
- **Check:** A name from the five, never a free colour.
- **Older versions:** Nothing changes: an older app ignores it and keeps its own colours.

### S91. Widgets: the ticket, iPhone

The ticket widget redrawn in every size: words centred, the photo whole in its own corners, the hour's colour, the tear as a row of small discs. All the data the widgets need is added to the plan here: hour colour, tall or wide photo, the hour a thing moved from, a photo and a name when nothing is booked. The hold menu is checked against its board; it needs no change.

- **Kind:** Outside the app
- **Comes after:** S17, S50
- **Owns 7 boards:** `out-home`, `out-life`, `out-any`, `out-menu`, `out-small`, `out-big-text`, `out-motion`
- **Files:** `app/src/widgets/plan.ts`, `app/src/widgets/plan.test.ts`, `app/src/widgets/layouts.tsx`, `app/src/widgets/look.ts`, `app/src/widgets/photos.ts`, `app/src/widgets/photos.test.ts`
- **Sizes and settings:** Small iPhone, Duo and tablet sizes as out-small. Large text as out-big-text. Widgets do not move.
- **Check:** Widget names in app.json do not change: placed widgets depend on them. All timeline entries still draw inside iOS's memory limit with the extra pictures.

### S92. Widgets: news, nothing booked, the week, one colour

A moved or cancelled ticket on the widget, nothing booked (with a photo, and a bundled dusk photo when signed out or nothing is near), and the tinted and clear looks, where pictures go away. The week widget redrawn, nexts as coloured strips with the row of discs.

- **Kind:** Outside the app
- **Comes after:** S91
- **Owns 4 boards:** `out-news`, `out-none`, `out-plain`, `out-week`
- **Must also match:** `out-small`, `out-big-text`, `out-motion`
- **Files:** `app/src/widgets/layouts.tsx`, `app/src/widgets/made.ts`, `app/src/widgets/photos.ts`, `app/assets` (one widget photo)
- **Sizes and settings:** The one-colour looks are iPhone only. As out-small.
- **Check:** The grey photo in a widget has not been tried; if it does not draw, the cancelled widget drops its photo. A date always stands with its time.

### S93. Lock screen

The lock screen shapes: line, rectangle and the round one as a circle that empties (a clipped fill, redrawn each five minutes, not a ring).

- **Kind:** Outside the app
- **Comes after:** S92
- **Owns 2 boards:** `out-lock`, `out-shapes`
- **Must also match:** `out-small`, `out-big-text`, `out-motion`
- **Files:** `app/src/widgets/layouts.tsx`, `app/src/widgets/plan.ts`, `app/src/widgets/plan.test.ts`
- **Sizes and settings:** iPhone only, as drawn.
- **Check:** No ring and no arc anywhere.

### S94. Live view and the island

The live view on the lock screen and in the island, and the small strip elsewhere, with the hour's colour, the lit new hour after a move, and the dashed time line made from iOS's own timer bar with gaps laid over it.

- **Kind:** Outside the app
- **Comes after:** S91, S90
- **Owns 3 boards:** `out-live`, `out-island`, `out-else`
- **Must also match:** `out-small`, `out-big-text`, `out-motion`
- **Files:** `app/src/widgets/live.tsx`, `app/src/widgets/plan.ts`, `app/src/widgets/plan.test.ts`, `app/src/widgets/host.tsx`
- **Sizes and settings:** iPhone only. Beside the bed (StandBy) iOS picks the layout itself.
- **Check:** The dashed line has not been tried; if the gaps do not sit right it is a plain moving bar. A push from the server replaces the card, so the photo goes, as drawn.

### S95. Widgets: Android

Android's own widget layouts redrawn with what Android's widgets can do: colour, size, corners, centred words, the photo at its ratio, discs as small rounded blocks in nested rows.

- **Kind:** Outside the app
- **Comes after:** S91
- **Owns 1 board:** `out-android`
- **Must also match:** `out-small`, `out-big-text`, `out-motion`
- **Files:** `app/src/widgets/layouts.android.tsx`, `app/src/widgets/made.android.ts`
- **Sizes and settings:** 2x2, 4x2, 2x1 and the week. No lock screen and no live view on Android.
- **Check:** A cancelled ticket stays in colour and says Cancelled: Android's widgets can't grey a photo.

## Stop 16. The release

### S96. The redraw release

The version goes up. A short script lists any file in app/src that nothing imports, and they go. mobile/ is checked: nothing there is deleted while HQ or a partner app uses it. The owner walks every group on an iPhone and an Android phone from the phone lists, then builds for the stores.

- **Kind:** Native settings
- **Comes after:** every slice before it
- **Files:** `app/app.json`, `app/package.json`, `app/src` (unused files deleted)
- **Sizes and settings:** The full walk is at six sizes, with large text, with less motion and with a screen reader.
- **Check:** Every API slice is live before the build is sent. 1.0.0 keeps working: nothing it uses was changed or removed.

## Stop 17. The Watch

### W1. Watch: the target, proven

Adds an empty watch app and its face extension as Swift in app/targets/watch, put into the Xcode project at prebuild by @bacons/apple-targets. Nothing installed can make a watch target (expo-widgets makes only an iPhone widget), and the plugin runs at build time only. The owner builds it to a watch. If the plugin does not work with this Expo or beside the widgets' target, the same Swift folder is wired by our own small plugin, modelled on mobile/plugins/withWidgetFonts.js.

- **Kind:** Native settings
- **Comes after:** S96
- **Files:** `app/targets/watch` (new), `app/targets/watch-face` (new), `app/app.json`, `app/package.json`, `app/eas.json`
- **Check:** The iPhone app, its widgets and the live view still build and run with the new targets in.

### W2. Watch: what the iPhone sends

A small module of our own in the repo that sends the watch your tickets, slot tickets, saved and near events, the QR as a grid (watchOS can't make one) and small photos, and takes back Save, Remove and Loved it, which wait in line when there is no signal.

- **Kind:** Native settings, strictest review
- **Comes after:** W1
- **Files:** `app/modules/watch-link` (new, Swift and TypeScript), `app/src/watch.ts` (new), `app/src/watch.test.ts` (new), `app/src/session.ts`
- **Check:** On sign-out the watch is emptied. Nothing but what the screens show is sent.

### W3. Watch: the roll and a ticket

The roll of tickets the crown turns, the list lying down, a ticket's QR, the way there, and who's with you, through each time of the day.

- **Kind:** Outside the app
- **Comes after:** W2
- **Owns 1 board:** `out-watch`
- **Files:** `app/targets/watch/*.swift`
- **Sizes and settings:** 40, 42, 46 and 49 mm, and large text, in this slice.
- **Check:** The QR scans off the wrist at each size.

### W4. Watch: at the door

The last hour opening on the QR when the app is opened, the code on a tap, the QR turning to face a reader, wrist down (ground dark, QR hidden in place), and let in.

- **Kind:** Outside the app
- **Comes after:** W3
- **Owns 1 board:** `out-watch-door`
- **Files:** `app/targets/watch/*.swift`
- **Sizes and settings:** All four sizes.
- **Check:** 'You're in' arrives through the iPhone, so it can be late. See what the Watch can't promise.

### W5. Watch: near you, saved, Loved it, and when it can't

Near you and Saved with Save, Remove and 'Open on iPhone'; Loved it with Undo; and loading, signed out, no iPhone app, iPhone not near, no signal, can't reach Orbit.

- **Kind:** Outside the app
- **Comes after:** W3
- **Owns 1 board:** `out-watch-more`
- **Files:** `app/targets/watch/*.swift`
- **Sizes and settings:** All four sizes.
- **Check:** 'Open on iPhone' hands the page over; the watch can't bring the iPhone app to the front.

### W6. Watch: faces and the stack card

The line, long and round places on a face in colour and in one colour, and the Smart Stack card, in every state drawn.

- **Kind:** Outside the app
- **Comes after:** W3
- **Owns 1 board:** `out-watch-face`
- **Files:** `app/targets/watch-face/*.swift`
- **Sizes and settings:** Each kind of place on a face.
- **Check:** Every place has something to show in every state, as Apple asks.

### W7. Watch: messages with buttons and pictures

Pushes gain a category (for the buttons) and, for pictures, a picture link read by a small notification extension on the iPhone side. The watch's short and long looks use them.

- **Kind:** API
- **Comes after:** W1
- **Files:** `api/src/push.ts`, `api tests beside each`, `app/targets/notify` (new), `app/src/push.tsx`
- **Check:** The picture link is Orbit's own media address only.
- **Older versions:** Older apps ignore the new fields and show the same words as now.

### W8. Watch: its release

New ids and profiles for the watch app, the store's watch pictures, and the build.

- **Kind:** Native settings
- **Comes after:** W3, W4, W5, W6, W7
- **Files:** `app/app.json`, `app/eas.json`
- **Sizes and settings:** The walk is on a real watch at one small and one large size.
- **Check:** The iPhone app without a watch is unchanged.
