# App Store listings, version 1.0.0 (29 Nov 2026)

What App Store Connect holds for the three iOS apps. The consoles are the source of truth; this is a record so
Play and later versions say the same thing. English (U.K.). Copy names no place and claims no numbers.

Shared by all three: support URL and privacy policy https://heyorbit.in/privacy (heyorbit.in has no /support page;
/privacy shows hello@heyorbit.in), marketing URL https://heyorbit.in, copyright "2027 Unifesto Private Limited",
price Free, available in India only (not in new territories), manual release after approval, no iPad.

## Orbit (in.heyorbit.app, ASC 6834901997), build 4

- Name: Orbit: Events, Gigs, Meetups (was "Orbit: Beyond the Usual"; Play renamed 7 Dec 2026, iOS on 8 Dec when 1.0.0 was pulled from review and resubmitted)
- Subtitle: Fests, comedy, turf and gaming
- Category: Entertainment, then Lifestyle
- Keywords: events,hyderabad,hackathon,standup,jam,meetup,tickets,cricket,court,cafe,college,open mic,weekend
- Promotional text: There’s more to life beyond the usual. Fests in one click, hackathons, comedy, jams and meetups, plus turf, courts and gaming by the hour.

Description:

```
There’s more to life beyond the usual.

Orbit is one app for what’s on in your city: fests, hackathons, comedy, jams and meetups, plus turf, courts and gaming cafés you can book by the hour.

FESTS IN ONE CLICK
Pick a fest, tap once and you’re in. Going as a group? Add your friends’ names and go together.

TURF, COURTS AND GAMING BY THE HOUR
See the open slots at turfs, courts and gaming cafés, and book the hour that suits you. If the slot you wanted frees up later, Orbit tells you once.

HACKATHONS, START TO FINISH
Register with your team, answer the host’s questions and follow the hackathon all the way to the results.

COMEDY AND JAMS
Find stand-up nights and jamming sessions, and follow the comedians and bands you love. After a show you went to, tap Loved it to show them some love. Love, not ratings.

MEETUPS AND inROOM
At a meetup, inRoom shows you who else is there. You choose what you share, so the conversation can carry on after the meetup ends.

SAVE FOR LATER
Tap the star on anything that catches your eye and come back to it when you’re ready.

TICKETS IN YOUR POCKET
Pay with UPI or card through Razorpay, and keep your ticket and its QR code in the app.

Each event on Orbit is listed by its own host.

Questions or feedback: hello@heyorbit.in
Orbit is made by Unifesto Private Limited.
```

## Orbit Event Partner (in.heyorbit.launch, ASC 6840257197), build 2

- Subtitle: Run your events on Orbit
- Category: Business
- Keywords: events,organiser,tickets,check-in,scanner,fest,comedy,hackathon,meetup,host,payouts,box office
- Promotional text: List your events on Orbit, sell tickets, scan them at the door and see what you've earned.

```
Orbit Event Partner is the app for organisers, fests and performers who list their events on Orbit.

Create an event
Add the poster, date, place and details, pick what kind of event it is (comedy, jams, hackathons, meetups, fests and more), then publish it to people on Orbit.

Tickets
Free or paid tickets, with tiers, limits and sale dates. People book and pay in the Orbit app, by UPI or card.

Check-in
Scan tickets at the door, or find a guest by name, and see who's in as it happens.

Who's on
Add the performers and acts on your bill, so people can follow them.

Earnings
See what each event has earned and when it's paid out to you.

Event Partner needs an Orbit account. Questions? Write to hello@heyorbit.in.

Made by Unifesto Private Limited.
```

## Orbit Play Partner (in.heyorbit.station, ASC 6840257296), build 3

- Subtitle: Bookings for turfs and cafés
- Category: Business
- Keywords: turf,court,gaming cafe,booking,slots,venue,sports,badminton,cricket,football,walk-in,desk
- Promotional text: Take bookings for your turf, court or gaming café by the hour, and run the desk from your phone.

```
Orbit Play Partner is the app for turfs, courts and gaming cafés that take bookings on Orbit.

Set up your place
Request your venue, then add your stations (pitches, courts, PCs or consoles) with your hours and prices, including off-peak rates.

Bookings
People find your place in the Orbit app and book a slot by the hour. See the day's bookings at a glance.

Walk-ins and blocks
Log walk-ins at the desk, and block times for maintenance or private use.

At the desk
Check people in when they arrive.

Money
See what you've earned and when it's paid out to you.

Play Partner needs an Orbit account. Questions? Write to hello@heyorbit.in.

Made by Unifesto Private Limited.
```

## Age rating (all three, answered 28 Nov)

Overridden to 18+ (Orbit accounts are for adults). Orbit also declares: advertising, user-generated content, and
infrequent/mild alcohol or drug references, contests and crude humour (comedy and fest listings). The partner apps
declare user-generated content only. Korea would show 19+ and needs a Korean rating number to sell there (moot: India only).

## App Privacy (published 28 Nov, from a code inventory). Tracking: none, in all three.

- Orbit, linked to you, for app functionality: name, email, phone, user ID, device ID, precise and coarse location,
  photos, purchase history, search history, customer support, other user content, other data. Linked, for analytics:
  product interaction. Not linked, app functionality: crash data, performance data, other diagnostics (Sentry).
- Event Partner, linked, app functionality: name, email, phone, other contact info, physical address, user ID,
  device ID, photos, other financial info (payouts), customer support, other user content, other data.
- Play Partner: as Event Partner, without photos.

## App Review

Contact: Abhinavtej Reddy, hello@heyorbit.in (phone entered by the owner). Sign-in: the review-only accounts from
api/src/auth/review.ts (four REVIEW_EMAILS, in Orbit, Event Partner, Play Partner, HQ order; the fixed REVIEW_CODE as
the password). Both are entered by the owner and never written here. Notes:

Orbit (build 4, 29 Dec 2026; App Store Connect takes 4,000 characters):
```
Sign-in: the demo account above is a review-only account. No email is sent to it: it accepts the fixed 6-digit code given as the password. It already has a name, date of birth and accepted terms, so it goes straight in.

On the sign-in sheet, type the demo email into "Phone number or email", tap "Send code by email", then enter the code.

PLEASE SIGN IN FIRST. Orbit is launching now, so before sign-in there may be few or no public events. Once signed in, this account sees demo content in place of the public listings: eight made-up events, their hosts and a turf, each marked as a demo. Only this account sees it. Everything else is the same app everyone uses. The demo resets each time this account asks for a code.

To try:
- Home and Search: open an event or a host, tap the star to save it, follow a host.
- Book "Open Mic Night" (free). Its ticket opens with a QR code.
- Book "Build in a Day" (free) for a team of 2 to 4, with a team name.
- In Search, open Demo Turf and book the Football turf (free).
- On Home, "Thanks for coming to Coffee Meetup (demo)" > See who was there: a room with five demo people.

Payments are for real-world events and places, through Razorpay (UPI or card, India only), and are live. "Saturday Stand-up" and the Badminton court are paid, so you can open the checkout. Please don't complete a payment; if one goes through, it is refunded in full automatically.

SAFETY (guideline 1.2)
- Terms: the sign-in sheet says that by continuing you agree to the Terms, with a link. They have a section on no tolerance for objectionable content or abusive people: https://heyorbit.in/terms
- Filter: names, room cards and team names with objectionable words are refused.
- Report: in the room, open a person's menu > Report. Events and hosts have Report in their menus too.
- Block: in the same menu. The person disappears from the room at once, and our team is notified.
- We act on every report within 24 hours: we remove the content and the person who posted it.
Screen recording (attached, made on an iPhone with the previous build, 3): the terms, the room, Report and Block.

Location is optional and only shows what's near you; you can pick a city instead.

Delete account: Account > Delete account. On this review account it asks as for anyone, and the account is put back for the next reviewer.

Events are listed by their own hosts, who use our separate apps Orbit Event Partner and Orbit Play Partner.
```

Event Partner:
```
Sign-in: the demo account above is a review-only account. No email is sent to it: it accepts the fixed 6-digit code given as the password. It already has a name, date of birth and accepted terms, so it goes straight in.

On "Sign in to Orbit Event Partner", type the demo email, tap Continue, then enter the code.

This account is the Admin of a private demo host, so nothing you create is shown to people in the Orbit app.

To try: Events tab > create an event (poster, date, place, tickets) and publish it; open an event to see check-in (scan a ticket QR with the camera, or find a guest by name); Money tab shows earnings (empty on this account); Host tab for the host's profile.

Event Partner is for organisers. People book in our separate Orbit app.
```

Play Partner:
```
Sign-in: the demo account above is a review-only account. No email is sent to it: it accepts the fixed 6-digit code given as the password. It already has a name, date of birth and accepted terms, so it goes straight in.

On "Sign in to Orbit Play Partner", type the demo email, tap Continue, then enter the code.

This account runs a private demo venue with one station, which takes no bookings from the Orbit app, so nothing you do reaches real people.

To try: Today tab for the day's bookings, logging a walk-in and blocking a time; Venue tab for stations, hours and prices.

Play Partner is for turfs, courts and gaming cafés. People book in our separate Orbit app.
```
