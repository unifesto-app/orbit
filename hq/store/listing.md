# Orbit HQ store listings (7 Dec 2026)

What App Store Connect and Play Console hold for Orbit HQ (`in.heyorbit.hq`). The consoles are the source of truth;
this is the record. English (U.K.). Copy names no place and claims no numbers. Shared with `docs/store/app-store-1.0.0.md`:
support URL and privacy policy https://heyorbit.in/privacy (heyorbit.in has no /support page; /privacy shows
hello@heyorbit.in), price Free, India only, manual release after approval, no iPad.

## App Store Connect: "Orbit HQ: Staff" (ASC 6843745790)

- Name: Orbit HQ: Staff (set at create; "Orbit HQ" was taken; the home-screen name stays "Orbit HQ")
- Subtitle: For Orbit’s own staff only
- Category: Business
- Keywords: staff,team,work,dashboard,admin,console,invite,notifications,support,payouts
- Support URL: https://heyorbit.in/privacy
- Marketing URL: none
- Privacy policy URL: https://heyorbit.in/privacy
- Copyright: 2027 Unifesto Private Limited (as the other three apps)
- Promotional text: Orbit’s work app for its own staff: today’s numbers, what needs you, search and notifications. Joining is by invite from Orbit only.

Description (also Play's full description):

```
Orbit HQ is the work app for Orbit’s own staff. It is not for the public: joining is by invite from Orbit, and anyone without staff access who signs in sees No access.

TODAY AT A GLANCE
Home shows today’s numbers for the parts of Orbit you look after, with 30-day charts and how this week compares with last week.

WHAT NEEDS YOU
Event requests, support threads, reports, refunds, payouts and papers waiting on you, in one list. Each one opens on Orbit HQ on the web.

SEARCH
Find a person, a host, a booking or a payment. You see only what your role allows.

NOTIFICATIONS
Notices meant for you, grouped by day. The bell shows a dot when something new comes in.

YOUR ACCOUNT
Your role, your papers and the devices you’re signed in on. You can delete your account from Account › Sign-in.

SIGNING IN
Sign in with your phone number or email and a 6-digit code; there is no password. Orbit HQ locks itself and opens with your phone’s own unlock.

Questions: hello@heyorbit.in
```

### App Review notes

Contact: as the other apps (owner, hello@heyorbit.in). Sign-in: the HQ review email (fourth `REVIEW_EMAILS` entry) and
the fixed code as the password, both typed by the owner and never written here.

```
Orbit HQ is the work app for Orbit’s own staff, not for the public. Joining is by invite only: someone at Orbit who manages staff sends it. Anyone else who signs in sees "No access", with Sign out and Delete account.

Sign-in: the demo account above is a review-only account. No email is sent to it: it accepts the fixed 6-digit code given as the password. Type the demo email into "Phone number or email", tap Continue, enter the code and tap Continue.

Phone lock: after sign-in, and after a minute away, Orbit HQ asks for the phone's Face ID or passcode. A phone with no passcode set stays locked, so please use a device with a passcode.

Sample data: everything this account shows is made-up sample data. It can't see or change any real person, booking or payment.

To try: Home (today's numbers, 30-day charts and Needs you), Search (type "Lantern" and tap Search), the bell for Notifications, and your initials at the top right for Account.

Web links: the Sections rows and the Needs you items open Orbit HQ on the web (hq.heyorbit.in), which is for staff. The demo account can't sign in there; it says "The demo account works in the Orbit HQ app only."

Delete account: tap your initials on Home > Account > Sign-in > Delete account. On this review account it asks as for anyone, and the account is put back for the next reviewer.
```

### Saved in App Store Connect (7 Dec 2026, owner's yes in chat)

- All of the above, with "Sign-in required" ticked and manual release after approval. The review user name and
  password are left for the owner to type.
- App Privacy, published: name, email address, phone number, user ID, device ID, Other Data (date of birth) and Other
  User Content (Orbit AI's questions, #247, added and republished 7 Dec 2026 on the owner's yes). Each one is used for
  App Functionality, linked to the user, and not used for tracking. HQ has no Sentry or analytics; its push token is
  covered by Device ID. The search audit log stores the kind of search and result ids, not the typed text, so there is
  no search-history label.
- Age rating: every answer None or No (calculated 4+), raised by hand to 18+ (Korea shows 19+). Content rights: no
  third-party content.
- Pricing: Free; available in India only; distribution Public (never Private); Mac and Apple Vision Pro off (App
  Attest and the phone lock aren't built for them).

## Play Console: "Orbit HQ" (app id 4972811116011797133)

- App name: Orbit HQ (replaces the temporary "in.heyorbit.hq (unreviewed)")
- Short description: Orbit’s work app for its own staff. Joining is by invite only.
- Full description: as the App Store description above.
- Store settings: App, category Business (saved 7 Dec 2026). Contact details: email hello@heyorbit.in, website
  https://heyorbit.in, no phone (published 7 Dec 2026 on the owner's yes; these go live straight away).
- Store listing saved as a draft (name, short and full description). The temporary name "in.heyorbit.hq
  (unreviewed)" goes once these changes are sent for review.
- Feature graphic: `feature-graphic.png` (1024 by 500, 24-bit PNG), Take 1 on canvas
  https://claude.ai/artifact/S1y9TDqC2VzYEv6bW86tBZ, approved 7 Dec 2026. Rebuild with
  `node hq/scripts/feature-graphic.cjs`. Uploaded and saved in the listing draft (owner's yes, 7 Dec 2026).
- App icon: `hq/assets/store/play-icon-512.png` (512 by 512, from #238), uploaded and saved in the listing draft
  (owner's yes, 7 Dec 2026).
- Screenshots: not taken yet. They come from the owner's phone signed in as the HQ review account (never the
  Simulator), once the build with the final icon is installed.
- Sign-in details (App access), name "Review account". "Any other information" (500 max; the owner types the email and
  code into their own fields):

```
Review-only account: no email is sent to it. It takes the fixed 6-digit code given as the password. Type the email into "Phone number or email", tap Continue, enter the code, tap Continue. The app then asks for the phone's screen lock (fingerprint, face or PIN), so use a device that has one. All data shown is made-up sample data. Section rows open hq.heyorbit.in, which this account can't sign in to. Staff-only app; joining is by invite. Delete account: your initials on Home > Account > Sign-in.
```

### Saved in Play Console (7 Dec 2026, owner's yes in chat)

- Privacy policy https://heyorbit.in/privacy; Advertising ID: no; Government app: no; Financial features: none;
  Health features: none.
- Sign-in details: "Review account" with the text above; the owner typed the email and code and ticked full access.
- Trader status: the account's trader status applies to this app; Terms of Service https://heyorbit.in/terms (owner).
- Content rating: category "All other app types", contact hello@heyorbit.in. Online content Yes, because Orbit AI
  (#247) shows AI-written replies; every other answer No. Result: Everyone (ESRB), PEGI 3, All ages (ClassInd).
- Target audience: 18 and over only (the optional "restrict minors" declaration left off).
- Data safety (saved): collected, not shared, encrypted in transit. Accounts are made in the app (Join, #239):
  "Username and other authentication" (email or phone plus a one-time code); delete-account link
  https://heyorbit.in/delete-account. Name, user IDs, date of birth ("Other info") and device IDs required; email and
  phone optional (one of them signs in). Purposes: App functionality and Account management, plus Fraud prevention,
  security and compliance for device IDs. Device IDs also cover HQ's push token (PR 18, #254), and the signer's
  device and network address kept with signed papers (#245). Other user-generated content: Orbit AI's questions
  (#247), kept in `ask_log` and answered by Anthropic as a service provider; collected, not shared, not ephemeral,
  optional, App functionality.
- Dashboard: 11 of 12 set-up tasks done; the store listing still needs 2 to 8 phone screenshots.

### Still to do

- heyorbit.in/delete-account names Event Partner and Play Partner but not Orbit HQ; Play wants the page to name the
  app or developer. Fixed in #256 (open; live once merged and the web is deployed).
- Screenshots for both stores, and the build with the #238 icon attached in App Store Connect.
