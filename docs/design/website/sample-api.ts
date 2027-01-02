type BigEvent = any;
type ClaimOffer = any;
type DoorPage = any;
type EventCard = any;
type HostCard = any;
type LinkedTicket = any;
type Loved = any;
type Me = any;
type MySaves = any;
type MySlot = any;
type MyTickets = any;
type OpeningPage = any;
type PayOrder = any;
type PlaceCard = any;
type PublicEvent = any;
type PublicHost = any;
type PublicPerson = any;
type PublicSlots = any;
type Ticket = any;
type TierCard = any;
// A stand-in Orbit API on 127.0.0.1:4060 with invented Hyderabad data, for screenshots only.
import http from "node:http";
import { fileURLToPath } from "node:url";
import { existsSync, readFileSync } from "node:fs";

const REPO = fileURLToPath(new URL("../../..", import.meta.url));
const { feeTerms, slotPrice } = await import(new URL("../../../contract/src/index.ts", import.meta.url).href);

const H = 3600e3, D = 24 * H, IST = 5.5 * H;
const now = () => Date.now();
const today = () => Math.floor((now() + IST) / D) * D - IST; // India's midnight
const at = (d: number, h: number) => new Date(today() + d * D + h * H).toISOString();
const dayOf = (d: number) => new Date(today() + d * D + IST).toISOString().slice(0, 10);
const id = (n: number, k = "e") => `00000000-0000-4000-8000-${k.charCodeAt(0).toString(16)}${String(n).padStart(10, "0")}`;
// A kind's picture is the drawings' own, from pictures/
const PICTURES = new URL("./pictures/", import.meta.url);
const KIND: Record<string, string> = { comedy: "face-comedy", events: "now-events", hackathons: "now-hackathons", meetups: "now-meetups", sports: "site-sports" };
const pic = (k: string) => `http://localhost:4060/img/${k}.webp`;

// ---------- Hosts ----------
const hc = (n: number, slug: string, name: string, kind: string, verified = false): HostCard => ({ id: id(n, "h"), slug, name, kind, city: "Hyderabad", verified, logo: null });
export const hosts = {
  punch: hc(1, "punchline-collective", "Punchline Collective", "comedy-group", true),
  jam: hc(2, "deccan-jam-circle", "Deccan Jam Circle", "jam-circle"),
  run: hc(3, "tank-bund-runners", "Tank Bund Runners", "other", true),
  clay: hc(4, "clay-corner", "Clay Corner Studio", "workshop-studio"),
  college: hc(5, "musi-institute", "Musi Institute of Technology", "college", true),
  club: hc(6, "musi-coding-club", "Musi Coding Club", "college-club"),
  founders: hc(7, "charminar-founders", "Charminar Founders", "startup-community"),
  lan: hc(8, "lan-party-hyd", "LAN Party Hyderabad", "other"),
  band: hc(9, "the-monsoon-cartel", "The Monsoon Cartel", "performer", true),
  fresh: hc(10, "sunday-sketchers", "Sunday Sketchers", "other"),
  turf: hc(21, "green-box-arena", "Green Box Arena", "venue", true),
  cafe: hc(22, "pixel-den", "Pixel Den", "venue"),
  court: hc(23, "smash-point", "Smash Point", "venue"),
  nets: hc(24, "rooftop-nets", "Rooftop Nets", "venue"),
  shut: hc(25, "paused-turf", "Kickoff Turf", "venue"),
  notimes: hc(26, "no-times", "Boundary Line Turf", "venue"),
};

// ---------- Events ----------
const P = {
  courtyard: { venue: "The Courtyard", address: "Road No. 36, Jubilee Hills, Hyderabad 500033", area: "Jubilee Hills", city: "Hyderabad", lat: 17.43, lng: 78.41 },
  loft: { venue: "Banyan Loft", address: "Road No. 12, Banjara Hills, Hyderabad 500034", area: "Banjara Hills", city: "Hyderabad", lat: 17.41, lng: 78.44 },
  bund: { venue: "Necklace Road", address: "People’s Plaza, Necklace Road, Hyderabad 500063", area: "Necklace Road", city: "Hyderabad", lat: 17.42, lng: 78.46 },
  studio: { venue: "Clay Corner Studio", address: "Plot 88, Kavuri Hills, Madhapur, Hyderabad 500081", area: "Madhapur", city: "Hyderabad", lat: 17.44, lng: 78.39 },
  campus: { venue: "Musi Institute grounds", address: "Bandlaguda Jagir, Hyderabad 500086", area: "Bandlaguda", city: "Hyderabad", lat: 17.35, lng: 78.39 },
  hub: { venue: "The Hub at Kondapur", address: "Botanical Garden Road, Kondapur, Hyderabad 500084", area: "Kondapur", city: "Hyderabad", lat: 17.46, lng: 78.36 },
  dome: { venue: "Lakeside Dome", address: "Financial District, Gachibowli, Hyderabad 500032", area: "Gachibowli", city: "Hyderabad", lat: 17.42, lng: 78.34 },
};
let tn = 100;
const tier = (name: string, rupees: number, quantity: number | null = 100, left: number | null = 60, x: Partial<TierCard> = {}): TierCard => ({ id: id(++tn, "t"), name, pricePaise: rupees * 100, quantity, left, salesStartAt: null, salesEndAt: null, note: null, perPersonLimit: 10, ...x });
let en = 0;
const FULL: PublicEvent[] = [];
type X = Partial<PublicEvent>;
const ev = (slug: string, title: string, category: string, wide: string | null, startsAt: string, hours: number, place: EventCard["place"], host: HostCard, tiers: TierCard[], x: X = {}): PublicEvent => {
  const e: PublicEvent = {
    id: id(++en), slug, title, category, startsAt, endsAt: new Date(Date.parse(startsAt) + hours * H).toISOString(), timezone: "Asia/Kolkata", publishedAt: at(-12, 10),
    status: "published", visibility: "public", place, online: !place, poster: null, wide: wide && pic(wide), wideEdge: null, tone: "#2a2145",
    pricePaise: tiers.length ? Math.min(...tiers.map((t) => t.pricePaise)) : null, tiers, host, distanceKm: null, inRoom: false, languages: [], minAge: null,
    feePlan: "3+2", feeIncluded: false, about: null, agenda: [], faq: [], terms: [], vibes: [], interested: 0, people: [], festItems: [], acts: [], details: {}, teams: null, ...x,
  };
  FULL.push(e);
  return e;
};
const people = {
  kavya: { id: id(1, "p"), name: "Kavya Rao", headline: "Stand-up comic, Telugu and English" },
  rohan: { id: id(2, "p"), name: "Rohan Iyer", headline: "Stand-up comic and improviser" },
  meera: { id: id(3, "p"), name: "Meera Nair", headline: "Potter and teacher" },
  zoya: { id: id(4, "p"), name: "Zoya Khan", headline: "Singer and songwriter" },
};
const showAbout = "Four comics, one small room and a lot of new material. Doors open at 7 PM, and the front row is fair game.\n\nCome early for a seat near the stage. The café downstairs stays open till midnight.";
const rich: X = {
  about: showAbout, languages: ["telugu", "english"], details: { seating: "First come, first seated" },
  people: [{ ...people.kavya, role: "Headliner" }, { ...people.rohan, role: "Host" }],
  faq: [{ q: "Is there parking?", a: "Yes, for bikes and cars, on Road No. 36." }, { q: "Can I come late?", a: "You can, up to 30 minutes after it starts." }],
  terms: ["Phones on silent during the show.", "No recording of any set."],
};
const D2 = at(2, 20); // Saturday, 8 PM
export const E = {
  // today
  mic: ev("late-laughs", "Late Laughs: year-end open mic", "comedy", "comedy", at(0, 21), 2, P.courtyard, hosts.punch, [tier("General", 299)], rich),
  nye: ev("midnight-jam", "The Midnight Jam", "jams", "jams", at(0, 22), 3, P.loft, hosts.jam, [tier("General", 499, 120, 30)]),
  countdown: ev("lakeside-countdown", "Lakeside Countdown", "events", "events", at(0, 20), 5, P.dome, hosts.band, [tier("Standing", 999, 800, 420), tier("Deck", 1999, 100, 20)]),
  // the week
  firstrun: ev("first-run", "First Run of the Year", "run-clubs", "run-clubs", at(1, 6), 2, P.bund, hosts.run, [tier("Runner", 0, 200, 140)]),
  brunch: ev("founders-brunch", "Founders’ Brunch", "meetups", "meetups", at(1, 11), 3, P.hub, hosts.founders, [tier("Seat", 350, 40, 22)], { inRoom: true, about: "A long table, good coffee and thirty people building something. Come with a problem, leave with three people to call." }),
  comedy: ev("friday-night-stand-up", "Friday Night Stand-up", "comedy", "comedy", D2, 2, P.courtyard, hosts.punch, [tier("Early bird", 299, 60, 24), tier("Front row", 499, 20, 14, { note: "First two rows" })], { ...rich, acts: [hosts.band] }),
  clay: ev("wheel-for-beginners", "Pottery Wheel for Beginners", "workshops", "workshops", at(2, 10), 3, P.studio, hosts.clay, [tier("Seat, clay included", 1200, 12, 2)], { people: [{ ...people.meera, role: "Teacher" }], about: "Two hours on the wheel and one at the glazing table. Your bowl is fired and ready to collect in ten days." }),
  cup: ev("sunday-fives", "Sunday Fives Cup", "sports", "sports", at(3, 17), 4, P.dome, hosts.turf, [tier("Player", 250, 80, 28)]),
  jam: ev("acoustic-sundays", "Acoustic Sundays", "jams", "jams", at(3, 18.5), 2.5, P.loft, hosts.jam, [tier("Listener", 199, 60, 40), tier("Player", 0, 20, 12)], { languages: ["none"], details: { style: "Old Hindi and Telugu songs, unplugged", bring: "Your own instrument", onSite: "A cajon, two guitars and a keyboard" }, about: "Bring a song or just a chair. We go round the circle once, then see where the night takes it." }),
  lan: ev("lan-night", "LAN Night: Doubles", "gaming", "gaming", at(4, 19), 4, P.hub, hosts.lan, [tier("Seat", 400, 64, 40)]),
  film: ev("write-your-first-five", "Write Your First Five Minutes", "workshops", null, at(5, 18), 2, P.courtyard, hosts.punch, [tier("Seat", 600, 15, 9)], { poster: "/demo/mic.webp", tone: "#3a1f2b" }),
  talk: ev("build-in-hyderabad", "Built in Hyderabad: Demo Night", "meetups", "meetups", at(6, 18), 3, P.hub, hosts.founders, [tier("Seat", 0, 150, 90)]),
  // later
  fest: ev("musi-fest", "Musi Fest 2027", "fests", "fests", at(23, 10), 61, P.campus, hosts.college, [tier("Day pass", 499, 2000, 1100), tier("All 3 days", 1199, 1000, 380, { note: "Every show and workshop" })], {
    about: "Three days, two stages and forty things to do. The music starts at sundown every day.", details: { festType: "College cultural fest", highlights: ["Battle of the bands", "Street play finals", "Food street", "Night market"] }, askNames: true, languages: ["telugu", "hindi", "english"],
    festItems: [
      { id: id(1, "f"), title: "Battle of the bands", kind: "Competition", when: "Sat, 5:00 PM", where: "Main stage", about: "Eight college bands.", team: "3 to 7 people", prize: "₹50,000", act: null },
      { id: id(2, "f"), title: "The Monsoon Cartel, live", kind: "Performance", when: "Sun, 8:30 PM", where: "Main stage", about: "The closing show.", team: null, prize: null, act: hosts.band },
      { id: id(3, "f"), title: "Screen printing", kind: "Workshop", when: "Sat, 11:00 AM", where: "Block C", about: "Print your own tote.", team: null, prize: null, act: null },
      { id: id(4, "f"), title: "Food street", kind: "Food", when: "All day", where: "East lawn", about: "Twenty stalls.", team: null, prize: null, act: null },
    ],
  }),
  hack: ev("buildathon-36", "Buildathon 36", "hackathons", "hackathons", at(16, 9), 36, P.campus, hosts.club, [tier("Team seat", 200, 400, 96, { team: { min: 2, max: 4 } })], {
    about: "36 hours to build something Hyderabad can use on Monday. Mentors on the floor through the night, food at every meal.", teams: 76,
    details: { teamMin: 2, teamMax: 4, rounds: [{ name: "Idea check", when: "Sat, 12 PM" }, { name: "Midnight demo", when: "Sat, 11:30 PM" }, { name: "Final pitch", when: "Sun, 5 PM" }], tracks: [{ name: "City", brief: "Buses, water, waste: anything the city runs on" }, { name: "Campus", brief: "What students need every day" }], prizes: [{ place: "First", prize: "₹1,00,000 and a mentor for three months" }, { place: "Second", prize: "₹50,000" }], criteria: [{ name: "It works", weight: 50 }, { name: "It’s useful", weight: 30 }, { name: "The pitch", weight: 20 }] },
  }),
  concert: ev("monsoon-cartel-live", "The Monsoon Cartel: Homecoming", "events", "events", at(30, 19), 3, P.dome, hosts.band, [tier("Standing", 1499, 1500, 400), tier("Seated", 2999, 400, 90)], { languages: ["telugu", "hindi"] }),
};
// One event a state, each a copy of the Friday night one.
const like = (slug: string, title: string, x: X & { start?: string; hours?: number } = {}): PublicEvent => {
  const { start = D2, hours = 2, ...rest } = x;
  return ev(slug, title, "comedy", "comedy", start, hours, P.courtyard, hosts.punch, x.tiers ?? [tier("Early bird", 299, 60, 24), tier("Front row", 499, 20, 14, { note: "First two rows" })], { ...rich, visibility: "public", ...rest });
};
like("just-announced", "New Material Night", { publishedAt: at(-1, 10) });
like("filling-fast", "The Roast Room", { tiers: [tier("General", 399, 100, 32)] });
like("almost-full", "Tiny Room Comedy", { wide: pic("events"), tiers: [tier("General", 399, 60, 4)] });
like("opens-soon", "Big Stage Saturday", { start: at(16, 20), tiers: [tier("General", 599, 300, 300, { salesStartAt: at(4, 10) })] });
like("sales-closed", "Lunchtime Laughs", { tiers: [tier("General", 299, 60, 24, { salesEndAt: at(-1, 18) })] });
like("sold-out", "Crowd Work Only", { tiers: [tier("General", 399, 60, 0), tier("Front row", 599, 20, 0)] });
like("waitlist", "Kavya Rao: One Hour", { tiers: [tier("General", 499, 80, 0, { perPersonLimit: 4 })], waitlist: true });
like("waitlist-free", "Free Mic Tuesday", { tiers: [tier("Seat", 0, 40, 0, { perPersonLimit: 1 })], waitlist: true });
like("on-now", "Afternoon Mic", { start: new Date(Math.floor(now() / H) * H - H).toISOString(), hours: 9 });
like("ended", "Christmas Eve Special", { start: at(-7, 20) });
like("cancelled", "Rooftop Laughs", { status: "cancelled" });
like("cancelled-free", "Open Mic at the Park", { status: "cancelled", tiers: [tier("Seat", 0, 60, 30)] });
like("over-21", "After Dark: 21 and Over", { minAge: 21, wide: pic("jams"), tiers: [tier("General", 599, 80, 50, { perPersonLimit: 1 })] });
like("over-18", "Uncensored", { minAge: 18, tiers: [tier("General", 499, 80, 50, { perPersonLimit: 1 })] });
like("link-only", "Friends and Family Night", { visibility: "link" });
like("fee-included", "One Price Comedy", { feeIncluded: true });
like("types-off", "Three Kinds of Seat", { tiers: [tier("Early bird", 199, 40, 0), tier("General", 299, 100, 60), tier("Balcony", 399, 40, 40, { salesStartAt: at(1, 10) })] });
like("held-one", "Second Helping", {});
like("held-all", "Already Going", { tiers: [tier("General", 299, 60, 24)] });
like("with-coupon", "Coupon Comedy", { coupons: true });
like("with-free-type", "Pay or Volunteer", { tiers: [tier("Volunteer", 0, 10, 6), tier("General", 299, 60, 24)] });
like("asks", "Dinner and Comedy", { tiers: [tier("Dinner and show", 899, 40, 18)], questions: [
  { id: id(1, "q"), kind: "choice", ask: "Veg or non-veg?", choices: ["Veg", "Non-veg", "Vegan"], must: true, tickets: null },
  { id: id(2, "q"), kind: "yesno", ask: "Do you need step-free seating?", must: false, tickets: null },
  { id: id(3, "q"), kind: "text", ask: "Any allergies?", must: false, tickets: null },
] });
ev("lake-walk", "Sunrise Lake Walk", "run-clubs", null, at(3, 6), 1.5, P.bund, hosts.fresh, [tier("Walker", 0, null, null)], { tone: "#2a2145" });
ev("online-critique", "Portfolio Reviews, Online", "workshops", null, at(4, 19), 1.5, null, hosts.clay, [tier("Seat", 450, 30, 21)], { poster: "/demo/draw.webp", tone: "#2a2145", about: "Bring three pieces. Ten minutes each, with notes you can use the same week.", languages: ["english"] });

const card = (e: PublicEvent): EventCard => {
  const { feePlan, feeIncluded, about, agenda, faq, terms, vibes, interested, people, festItems, acts, details, teams, askNames, questions, coupons, ...c } = e;
  return c;
};
const week = [E.mic, E.nye, E.countdown, E.firstrun, E.brunch, E.comedy, E.clay, E.cup, E.jam, E.lan, E.film, E.talk];
const big: BigEvent[] = [{ ...card(E.concert), taken: 1410 }, { ...card(E.fest), taken: 1520 }, { ...card(E.hack), taken: 304 }];
const past = [
  ev("october-gala", "The October Gala", "comedy", "comedy", at(-66, 20), 2, P.courtyard, hosts.punch, [tier("General", 299)]),
  ev("improv-jam", "Improv Jam", "comedy", null, at(-40, 19), 2, P.loft, hosts.punch, [tier("General", 199)], { poster: "/demo/haha.webp" }),
  ev("two-mics", "Two Mics, One Room", "comedy", "comedy", at(-19, 20), 2, P.courtyard, hosts.punch, [tier("General", 299)]),
];
const loved: Loved = { items: [
  { kind: "person", id: people.kavya.id, name: "Kavya Rao", line: "Stand-up comic", loves: 1284 },
  { kind: "host", id: hosts.jam.id, slug: hosts.jam.slug, name: hosts.jam.name, line: "Jam circle", logo: null, loves: 962 },
  { kind: "person", id: people.zoya.id, name: "Zoya Khan", line: "Singer and songwriter", loves: 871 },
  { kind: "host", id: hosts.run.id, slug: hosts.run.slug, name: hosts.run.name, line: "Run club", logo: null, loves: 640 },
  { kind: "person", id: people.meera.id, name: "Meera Nair", line: "Potter and teacher", loves: 415 },
] };

// ---------- Host pages ----------
const ph = (c: HostCard, x: Partial<PublicHost> = {}): PublicHost => ({ id: c.id, slug: c.slug, name: c.name, kind: c.kind as PublicHost["kind"], city: c.city!, verified: c.verified, about: null, website: null, logo: c.logo, banner: null, parent: null, clubs: [], followers: null, following: null, loves: null, clip: null, ...x });
const hostPages: Record<string, { h: PublicHost; upcoming: PublicEvent[]; past: PublicEvent[] }> = {};
const page = (c: HostCard, x: Partial<PublicHost>, upcoming: PublicEvent[], pastEvents: PublicEvent[] = []) => (hostPages[c.slug] = { h: ph(c, x), upcoming, past: pastEvents });
page(hosts.punch, { about: "Hyderabad’s Friday night comedy, since 2022. A line-up of four, a room of eighty, and new jokes every week.\n\nComics: write to us for a spot. We book two new names a month.", website: "https://punchline-collective.example/shows", banner: pic("comedy"), followers: 3240, loves: 1106, clip: "https://www.youtube.com/watch?v=aaaaaaaaaaa" }, [E.mic, E.comedy, E.film], past);
page(hosts.fresh, {}, []);
page(hosts.college, { about: "A technical institute on the Musi, with nineteen student clubs and one very loud fest.", banner: pic("fests"), followers: 5120, clubs: [{ slug: "musi-coding-club", name: "Musi Coding Club" }, { slug: "musi-drama", name: "Drama Society" }, { slug: "musi-photo", name: "Photography Club" }, { slug: "musi-music", name: "Music Club" }] }, [E.fest, E.hack]);
page(hosts.club, { about: "We build things and teach whoever turns up.", banner: pic("hackathons"), followers: 612, parent: { slug: "musi-institute", name: "Musi Institute of Technology" } }, [E.hack]);
page(hosts.band, { banner: pic("jams"), followers: 8420, loves: 2210, about: "Five people, two languages, one van.", clip: "https://open.spotify.com/track/0000000000000000000000" }, [E.concert]);
page(hosts.turf, { banner: pic("sports"), about: "Two floodlit pitches off the ORR, with nets high enough for a six. Changing rooms, parking and chai at the counter." }, [E.cup]);
page(hosts.cafe, { banner: pic("gaming"), about: "Twenty gaming PCs, four consoles and a coffee machine that never stops." }, []);
page(hosts.court, {}, []);
page(hosts.nets, { banner: pic("sports") }, []);
page(hosts.shut, { banner: pic("sports"), about: "One full-size pitch, open since 2023." }, []);
page(hosts.notimes, { banner: pic("sports"), about: "Cricket and football under lights." }, []);

// ---------- Venues ----------
type Station = PublicSlots["stations"][number];
type Def = { area: string; address: string; lat: number; lng: number; week: [number, number][] | ([number, number] | null)[]; stations: Omit<Station, "free">[] };
const st = (n: number, name: string, unit: string, count: number, rupees: number, whole: boolean, x: Partial<Station> = {}): Omit<Station, "free"> => ({ id: id(n, "s"), name, unit, tile: whole ? "sports" : "gaming", count, whole, step: whole ? 60 : 30, archived: false, charges: rupees > 0, pricePaise: rupees * 100, coopPaise: null, offPeak: null, games: null, ...x });
const every = (o: number, c: number) => Array.from({ length: 7 }, (): [number, number] => [o, c]);
const venues: Record<string, Def> = {
  [hosts.turf.id]: { area: "Gachibowli", address: "Survey 42, Service Road, Gachibowli, Hyderabad 500032", lat: 17.44, lng: 78.35, week: every(6, 24), stations: [
    st(1, "5-a-side football", "pitch", 1, 1200, true, { offPeak: { from: 6, to: 16, weekdays: true, pricePaise: 90000 } }),
    st(2, "Box cricket", "pitch", 1, 1500, true),
    st(3, "Practice nets", "net", 4, 300, false, { step: 60, tile: "sports" }),
  ] },
  [hosts.cafe.id]: { area: "Madhapur", address: "2nd floor, 100 Feet Road, Madhapur, Hyderabad 500081", lat: 17.45, lng: 78.39, week: every(10, 26), stations: [
    st(11, "Gaming PC", "PC", 20, 120, false, { offPeak: { from: 10, to: 16, weekdays: true, pricePaise: 8000 }, games: "Valorant, CS2, Dota 2 and FC 27" }),
    st(12, "PS5", "console", 4, 200, false, { games: "FC 27, Tekken 8" }),
  ] },
  [hosts.court.id]: { area: "Kondapur", address: "Kothaguda Junction, Kondapur, Hyderabad 500084", lat: 17.46, lng: 78.37, week: every(5, 23), stations: [st(21, "Badminton court", "court", 1, 500, true)] },
  [hosts.nets.id]: { area: "Kukatpally", address: "KPHB Phase 6, Kukatpally, Hyderabad 500072", lat: 17.49, lng: 78.39, week: [[6, 23], null, [6, 23], [6, 23], [6, 23], null, [6, 23]], stations: [st(31, "Cricket net", "net", 3, 400, false, { step: 60, tile: "sports" })] },
};
const FULLAT: Record<string, number[]> = { [id(1, "s")]: [18, 19], [id(2, "s")]: [17, 20], [id(21, "s")]: [18, 19] };
const slots = (hid: string, day?: string): PublicSlots | null => {
  const v = venues[hid];
  if (!v) return null;
  const n = day ? Math.round((Date.parse(`${day}T00:00:00+05:30`) - today()) / D) : 0;
  const wd = new Date(today() + n * D + IST).getUTCDay();
  const w = v.week[wd];
  const gone = scene.late && n === 0;
  return {
    day: dayOf(n), opening: w ? { opens: at(n, w[0]), closes: at(n, w[1]) } : null,
    venue: { address: v.address, area: v.area, lat: v.lat, lng: v.lng, week: v.week as never },
    stations: v.stations.map((s) => {
      const free: Station["free"] = [];
      if (w && !gone) for (let h = w[0]; h < w[1]; h += s.step / 60) {
        const t = today() + (n * 24 + h) * H;
        if (t <= now()) continue;
        const full = (FULLAT[s.id] ?? []).includes(Math.floor(h)) || (!!scene.tight && Math.floor(h) % 3 === 0);
        free.push({ at: new Date(t).toISOString(), free: full ? 0 : s.count === 1 ? 1 : h >= 19 && h < 21 ? 0 : h >= 18 && h < 22 ? Math.min(2, s.count) : Math.ceil(s.count * 0.7) });
      }
      return { ...s, free };
    }),
  };
};
const place = (c: HostCard, tile: "gaming" | "sports", stations: string, banner: string | null): PlaceCard => ({ ...c, tile, area: venues[c.id]!.area, stations, banner, distanceKm: null });
const places = [place(hosts.turf, "sports", "5-a-side football, Box cricket, Practice nets", pic("sports")), place(hosts.cafe, "gaming", "Gaming PC, PS5", pic("gaming")), place(hosts.nets, "sports", "Cricket net", pic("sports")), place(hosts.court, "sports", "Badminton court", null)];

// ---------- People ----------
const person = (p: { id: string; name: string; headline: string }, x: Partial<PublicPerson>): PublicPerson => ({ ...p, bio: null, links: [], appearances: [], loves: null, clip: null, ...x });
const persons: Record<string, PublicPerson> = {
  [people.kavya.id]: person(people.kavya, { bio: "Kavya writes about traffic, aunties and the flat she can’t afford. Her first hour, One Hour, has been round eleven cities.\n\nShe hosts Late Laughs on the last night of every month.", links: [{ label: "Instagram", url: "https://instagram.example/kavya" }, { label: "YouTube", url: "https://youtube.example/kavya" }], loves: 1284, clip: "https://www.youtube.com/watch?v=aaaaaaaaaaa", appearances: [{ role: "Headliner", event: card(E.mic) }, { role: "Headliner", event: card(E.comedy) }, ...past.map((e) => ({ role: "Comic", event: card(e) }))] }),
  [people.rohan.id]: person(people.rohan, { bio: "Improviser, host and the loudest laugh in the room.", appearances: past.slice(0, 2).map((e) => ({ role: "Host", event: card(e) })) }),
  [people.zoya.id]: person(people.zoya, {}),
};

// ---------- The signed-in person ----------
const me: Me = { id: id(1, "u"), name: "Aarav Mehta", phone: "+919876543210", email: "aarav@example.com", dob: "1999-04-12", gender: null, photo: null, city: "Hyderabad", since: "2025-06-10T06:00:00.000Z", deletionDue: null, termsDue: null } as unknown as Me;
const L = (c: string) => c.repeat(32);
const CODE = "7K4MQ2XB";
const ticket = (n: number, e: PublicEvent, t: TierCard, x: Partial<Ticket> = {}): Ticket => ({ id: id(n, "b"), status: "confirmed", quantity: 2, admitted: 0, checkedInAt: null, qr: `orbit:${L("q")}`, code: CODE, link: L("t"), createdAt: at(-2, 11), cancelledAt: null, ticketType: { id: t.id, name: t.name, pricePaise: t.pricePaise }, event: card(e), onlineLink: null, refundAsk: null, changeRefund: null, ...x });
const by = (slug: string) => FULL.find((e) => e.slug === slug)!;
const tickets: MyTickets = { upcoming: [ticket(1, by("held-one"), by("held-one").tiers[0]!), ticket(2, by("held-all"), by("held-all").tiers[0]!)], past: [] };
const linked = (e: PublicEvent, x: Partial<LinkedTicket> = {}): LinkedTicket => ({ quantity: 2, admitted: 0, event: card(e), onlineLink: null, qr: `orbit:${L("q")}`, code: CODE, ticketType: { name: e.tiers[0]!.name, pricePaise: e.tiers[0]!.pricePaise }, paidPaise: e.tiers[0]!.pricePaise ? feeTerms(e.tiers[0]!.pricePaise, 2, "3+2", false).amountPaise : null, hostSays: null, ...x });
const links: Record<string, LinkedTicket> = {
  [L("t")]: linked(E.comedy, { hostSays: { text: "Doors open at 7 PM. The gate is on the lane side, next to the bakery.", at: at(0, 11) } }),
  [L("i")]: linked(E.comedy, { admitted: 1, quantity: 3, paidPaise: feeTerms(29900, 3, "3+2", false).amountPaise }),
  [L("u")]: linked(E.comedy, { admitted: 2 }),
  [L("f")]: linked(E.firstrun, { quantity: 1 }),
  [L("o")]: linked(by("online-critique"), { quantity: 1, onlineLink: "https://meet.example/critique", paidPaise: 46350 }),
  [L("m")]: linked(E.hack, { quantity: 1, teamName: "Late Commit", teamOpen: 2, paidPaise: 82400 }),
  [L("n")]: linked(by("online-critique"), { quantity: 1, paidPaise: 46350 }), // no link to join yet
  [L("d")]: linked(by("over-21"), { quantity: 1, paidPaise: 61697 }),
  [L("p")]: linked(E.film, { quantity: 1, paidPaise: 61800 }), // a poster alone
  [L("e")]: linked(past[1]!, { admitted: 2 }),
};
const claims: Record<string, ClaimOffer> = {
  [L("s")]: { from: "Aarav", whole: false, ticketType: { name: "Early bird" }, minAge: null, event: card(E.comedy) },
  [L("w")]: { from: "Aarav", whole: true, ticketType: { name: "General" }, minAge: 18, event: card(by("over-18")) },
  [L("m")]: { from: "Aarav", whole: false, ticketType: { name: "Team seat" }, minAge: null, event: card(E.hack), team: "Late Commit" },
};
const breakdown = (unit: number, n: number, included = false): PayOrder["breakdown"] => { const f = feeTerms(unit, n, "3+2", included); return { pricePaise: f.pricePaise, feePaise: included ? 0 : f.buyerFeePaise, feeIncluded: included, amountPaise: f.amountPaise }; };
const door = (e: PublicEvent, n: number, x: Partial<DoorPage> = {}): DoorPage => { const t = e.tiers[0]!; return { state: "open", event: card(e), ticketType: { id: t.id, name: t.name }, quantity: n, breakdown: t.pricePaise ? breakdown(t.pricePaise, n) : null, questions: [], minAge: e.minAge, askNames: false, ...x }; };
const doors: Record<string, DoorPage> = {
  [L("p")]: door(E.mic, 2),
  [L("n")]: door(by("on-now"), 1),
  [L("f")]: door(E.firstrun, 1),
  [L("q")]: door(E.fest, 3, { askNames: true, questions: [{ id: id(1, "q"), kind: "choice", ask: "Which day?", choices: ["Friday", "Saturday", "Sunday"], must: true, tickets: null }] }),
  [L("u")]: door(E.mic, 1, { state: "used" }),
  [L("e")]: door(E.mic, 1, { state: "ended" }),
  [L("c")]: door(E.mic, 1, { state: "paid", bookingId: id(99, "b") }),
  [L("y")]: door(by("over-21"), 1),
  [L("h")]: door(by("held-all"), 1),
};

// ---------- A slot held or booked ----------
const CLAIM = id(1, "c");
const slot = (over: Partial<MySlot> = {}): MySlot => ({ id: CLAIM, stationId: id(1, "s"), start: at(2, 20), end: at(2, 22), count: 1, holdEndsAt: new Date(now() + 582e3).toISOString(), status: "held", qr: null, code: null, now: new Date(now()).toISOString(), letGo: false, noShow: false, station: { name: "5-a-side football", unit: "pitch", whole: true }, totalPaise: 240000, order: null, paid: null, cancelUntil: at(2, 18), ...over });

// ---------- Careers ----------
const opening = (slug: string, title: string, team: string, place: string, kind: OpeningPage["kind"], pay?: string): OpeningPage => ({ slug, title, team, place, kind, pay, about: "You’ll find the rooms, turfs and studios where people already gather, and bring them onto Orbit.\n\nMost of the week is out in the city, talking to owners. The rest is making sure their first month goes well.", does: ["Meet ten venues a week and list the ones that fit", "Set up their first week of bookings with them", "Tell us what they ask for that we don’t have"], needs: ["You know your city’s rooms and turfs by name", "You write a clear message and pick up the phone", "Telugu or Hindi, and English"] });
const openings = [opening("venue-partnerships-hyderabad", "Venue Partnerships, Hyderabad", "Partnerships", "Hyderabad, out in the city", "full", "₹6 to 8 lakh a year"), opening("community-intern-hyderabad", "Community Intern, Hyderabad", "Community", "Hyderabad, mostly from home", "intern"), opening("campus-lead-pune", "Campus Lead, Pune", "Community", "Pune", "part"), opening("product-designer", "Product Designer", "Design", "Remote in India", "full")];

// ---------- The control: what a scene changes ----------
type Rule = { m?: string; p: string; s?: number; b?: unknown; wait?: number; down?: boolean; n?: number; patch?: Record<string, unknown> };
type Scene = { few?: string[]; rules?: Rule[]; me?: Partial<Me>; slot?: Partial<MySlot> & { holdLeft?: number }; saved?: string[]; follows?: string[]; waiting?: { eventId: string; quantity: number }[]; reach?: "push" | "email" | null; blockers?: unknown[]; empty?: boolean; many?: boolean; skipSat?: boolean; tight?: boolean; late?: boolean };
let scene: Scene = {};

const read = async (q: http.IncomingMessage) => { const c: Buffer[] = []; for await (const x of q) c.push(x as Buffer); const s = Buffer.concat(c).toString(); try { return s ? JSON.parse(s) : {}; } catch { return {}; } };
const fail = (s: number, error: string, message: string, x: object = {}) => [s, { error, message, ...x }] as const;
const NOT = fail(404, "notFound", "Not found");

function answer(m: string, path: string, q: URLSearchParams, b: any, signed: boolean): readonly [number, unknown] {
  let g: RegExpExecArray | null;
  const is = (method: string, re: RegExp) => m === method && !!(g = re.exec(path));
  const G = () => g![1]!;
  if (is("GET", /^\/public\/search$/)) {
    if (scene.empty) return [200, { events: [], hosts: [], people: [], total: 0 }];
    let l = week.filter((e) => Date.parse(e.endsAt) > now());
    const when = q.get("when"), words = q.get("q")?.toLowerCase(), cat = q.get("category"), lang = q.get("language"), city = q.get("in") ?? q.get("city");
    const all = [...l, E.fest, E.hack, E.concert];
    if (when === "today") l = l.filter((e) => Date.parse(e.startsAt) < today() + D);
    else if (when === "weekend") { const wd = new Date(today() + IST).getUTCDay(); const f = wd === 0 ? 0 : 6 - wd; const from = today() + f * D; l = [...l.filter((e) => Date.parse(e.startsAt) >= from && Date.parse(e.startsAt) < from + 2 * D), card(by("almost-full")) as PublicEvent, card(by("over-21")) as PublicEvent].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt)); }
    else if (when !== "week") l = all;
    if (q.get("free")) l = l.filter((e) => e.pricePaise === 0);
    if (cat) l = l.filter((e) => e.category === cat);
    if (lang) l = l.filter((e) => e.languages?.includes(lang as never));
    if (city && city !== "Hyderabad") l = [];
    let hs: HostCard[] = [];
    if (words) { l = all.filter((e) => `${e.title} ${e.category} ${e.host.name}`.toLowerCase().includes(words)); hs = Object.values(hosts).filter((h) => h.name.toLowerCase().includes(words) || (words.startsWith("com") && h === hosts.punch) || (words === "jam" && h === hosts.band)); }
    if (scene.few) l = l.filter((e) => scene.few!.includes(e.title)); // a quiet week: only these, by title
    if (scene.skipSat) l = l.filter((e) => e !== E.comedy && e !== E.clay);
    if (scene.many) l = Array.from({ length: 50 }, (_, i) => ({ ...all[i % all.length]!, id: id(900 + i) }));
    return [200, { events: l.map((e) => card(e)), hosts: hs, people: [], total: l.length }];
  }
  if (is("GET", /^\/public\/big$/)) return [200, { events: scene.empty ? [] : big }];
  if (is("GET", /^\/public\/loved$/)) return [200, scene.empty ? { items: [] } : loved];
  if (is("GET", /^\/public\/places$/)) return [200, { places: scene.empty || scene.few || (q.get("in") && q.get("in") !== "Hyderabad") ? [] : places }];
  if (is("GET", /^\/public\/venues\/([^/]+)\/slots$/)) { const s = slots(G(), q.get("day") ?? undefined); return s ? [200, s] : G() === hosts.shut.id ? NOT : fail(500, "server", "x"); }
  if (is("GET", /^\/public\/events\/([^/]+)$/)) { if (G() === "old-friday-night") return [200, E.comedy]; const e = by(G()); return e ? [200, e] : NOT; }
  if (is("GET", /^\/public\/hosts\/([^/]+)\/events$/)) { const h = hostPages[G()]; return h ? [200, { upcoming: h.upcoming.map(card), past: [...h.past].reverse().map(card) }] : NOT; }
  if (is("GET", /^\/public\/hosts\/([^/]+)$/)) { const h = hostPages[G()]; return h ? [200, h.h] : NOT; }
  if (is("GET", /^\/public\/people\/([^/]+)$/)) return persons[G()] ? [200, persons[G()]] : NOT;
  if (is("GET", /^\/public\/openings$/)) return [200, { openings: openings.map(({ slug, title, team, place, kind }) => ({ slug, title, team, place, kind })) }];
  if (is("GET", /^\/public\/openings\/([^/]+)$/)) { const o = openings.find((x) => x.slug === G()); return o ? [200, o] : NOT; }
  if (is("POST", /^\/public\/openings\/([^/]+)\/apply$/)) return [201, {}];
  if (is("POST", /^\/public\/ticket$/)) return links[b.link] ? [200, links[b.link]] : NOT;
  if (is("POST", /^\/public\/claim$/)) return claims[b.link] ? [200, claims[b.link]] : NOT;
  if (is("POST", /^\/public\/door$/)) return doors[b.link] ? [200, doors[b.link]] : NOT;
  if (is("POST", /^\/public\/visits?/) || path.startsWith("/public/visit")) return [204, null];
  if (is("POST", /^\/auth\/code$/)) return [200, { retryIn: 30 }];
  if (is("POST", /^\/auth\/signout$/)) return [204, null];
  if (path.startsWith("/auth/")) return fail(500, "server", "Something went wrong on our side. Try again in a minute.");
  if (!signed) return fail(401, "signedOut", "Sign in to do that.");
  if (is("GET", /^\/me$/)) return [200, { ...me, ...scene.me }];
  if (is("GET", /^\/me\/tickets$/)) return [200, tickets];
  if (is("GET", /^\/me\/tickets\/([^/]+)$/)) return [200, ticket(1, E.comedy, E.comedy.tiers[0]!)];
  if (is("GET", /^\/me\/saves$/)) return [200, { saved: (scene.saved ?? []).map((s) => ({ eventId: by(s).id, at: at(-1, 9) })), lists: [], events: [] } satisfies MySaves];
  if (is("GET", /^\/me\/follows$/)) return [200, (scene.follows ?? []).map((s) => ({ id: hostPages[s]!.h.id }))];
  if (is("GET", /^\/me\/waitlist$/)) return [200, { waitlist: (scene.waiting ?? []).map((w) => ({ ...w, eventId: by(w.eventId).id })), reach: scene.reach === undefined ? "push" : scene.reach }];
  if (is("PUT", /^\/me\/waitlist\//)) return [200, { quantity: b.quantity, reach: "push" }];
  if (is("GET", /^\/me\/deletion$/)) return [200, { deleted: ["Sign-in methods and passkeys", "Sessions", "Roles on hosts and staff access", "Hosts you follow", "Photo", "Requests to host, to be verified, or to own a host, that weren't approved", "Messages to Orbit support and our replies", "Room cards, connections and blocks", "Papers you were asked to sign and didn't"], scrubbed: ["Name", "Phone", "Email", "Date of birth", "Gender", "City"], kept: ["Bookings, payments, refunds and payouts, with your details scrubbed, kept 8 years as books of account", "Reports you sent, without your notes", "Papers you signed, as you signed them, since they're a legal record"], blockers: scene.blockers ?? [], dueAt: scene.me?.deletionDue ?? null }];
  if (is("GET", /^\/me\/slots\//)) return NOT;
  if (is("POST", /^\/events\/([^/]+)\/pay$/)) {
    const e = FULL.find((x) => x.id === G())!, t = e.tiers.find((x) => x.id === b.ticketTypeId)!;
    const full = t.pricePaise * b.quantity;
    if (b.coupon === "FREEPASS") return [200, { free: true, breakdown: { pricePaise: 0, feePaise: 0, feeIncluded: false, amountPaise: 0, fullPaise: full, coupon: { code: "FREEPASS", offPaise: full, percent: 100 } } }];
    if (b.coupon && b.coupon !== "LAUGH20") return fail(409, "couponUnknown", "That code doesn't work here.");
    const off = b.coupon ? full * 0.2 : 0;
    const bd = breakdown(t.pricePaise - off / b.quantity, b.quantity, e.feeIncluded);
    return [200, { orderId: "order_Sample1", amountPaise: bd.amountPaise, keyId: "rzp_test_none", already: false, breakdown: { ...bd, ...(off && { fullPaise: full, coupon: { code: b.coupon, offPaise: off, percent: 20 } }) } } satisfies PayOrder];
  }
  if (is("POST", /^\/events\/([^/]+)\/book$/)) return [201, ticket(1, E.comedy, E.comedy.tiers[0]!)];
  if (is("GET", /^\/payments\//)) return [200, { status: "created", bookingId: null }];
  if (is("POST", /^\/payments\/[^/]+\/verify$/)) return [200, { status: "paid", bookingId: id(1, "b") }];
  if (is("POST", /^\/venues\/([^/]+)\/holds$/)) return [201, slot({ stationId: b.stationId })];
  if (is("GET", /^\/venues\/([^/]+)\/holds\/([^/]+)$/)) { if (g![2] !== CLAIM) return NOT; const { holdLeft, ...s } = scene.slot ?? {}; return [200, slot({ ...s, ...(holdLeft !== undefined && { holdEndsAt: new Date(now() + holdLeft * 1000).toISOString() }) })]; }
  if (is("POST", /^\/venues\/([^/]+)\/holds\/([^/]+)\/pay$/)) { const f = breakdown(scene.slot?.totalPaise ?? 240000, 1); return [200, { orderId: "order_Slot1", amountPaise: f.amountPaise, keyId: "rzp_test_none", already: false, breakdown: f }]; }
  return NOT;
}

http.createServer(async (q, r) => {
  const u = new URL(q.url!, "http://x");
  if (u.pathname.startsWith("/img/")) { const k = /^([a-z0-9-]+)\.webp$/.exec(u.pathname.slice(5))?.[1], f = k && new URL(`${KIND[k] ?? k}.webp`, PICTURES); if (!f || !existsSync(f)) return void r.writeHead(404).end(); r.writeHead(200, { "content-type": "image/webp", "cache-control": "max-age=600" }); return void r.end(readFileSync(f)); }
  const b: any = await read(q);
  if (u.pathname === "/__scene") { scene = b; r.writeHead(200).end("ok"); return; }
  if (u.pathname === "/__ids") { r.writeHead(200, { "content-type": "application/json" }); r.end(JSON.stringify({ events: Object.fromEntries(FULL.map((e) => [e.slug, { id: e.id, tiers: e.tiers.map((t) => t.id) }])), hosts: Object.fromEntries(Object.entries(hosts).map(([k, h]) => [k, h.id])), sat: dayOf(2), tomorrow: dayOf(1) })); return; }
  const send = (s: number, o: unknown) => { r.writeHead(s, { "content-type": "application/json" }); r.end(s === 204 ? undefined : JSON.stringify(o)); };
  const rule = scene.rules?.find((x) => (!x.m || x.m === q.method) && new RegExp(x.p).test(u.pathname + u.search) && (x.n === undefined || x.n-- > 0));
  if (rule?.wait) await new Promise((d) => setTimeout(d, rule.wait));
  if (rule?.down) return void q.socket.destroy();
  const [s, o] = rule?.s ? [rule.s, rule.b ?? null] : answer(q.method!, u.pathname, u.searchParams, b, !!q.headers.authorization);
  send(s, rule?.patch ? { ...(o as object), ...rule.patch } : o);
  if (process.env.LOG) console.log(q.method, u.pathname + u.search, s);
}).listen(4060, "127.0.0.1", () => console.log("fake api on 4060"));
