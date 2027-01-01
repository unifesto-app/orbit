import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { allCities, type EventCard, type PublicEvent, type PublicHost, type PublicPerson } from "@orbit/contract";
import sharp from "sharp";
import { readParams } from "./app/(new)/_explore/params.ts";
import { drawEvent, drawExplore, drawHost, drawPerson, fitShaped, shaped } from "./app/share/draw.ts";
import { BG, cacheControl, column, cutName, mediaKey, DRAWABLE, drawable, eventShare, exploreAt, exploreShare, fitName, fitPerson, fitsIn, font, hostLayout, hostShare, INVERTER, monogram, nameBudget, nameSize, personShare, personSize, pictureWidth, scriptOf, SLOT, titleFont, titleLines, titleSize, venueLines, wrap } from "./app/share/rules.ts";

// An event's link-preview image (plan NB25 WZ2): what it says, and that it draws without calling out.
// SHARE_OUT=<dir> writes each drawn image there, to set beside the W-Z boards.

const tier = (rupees: number) => ({ pricePaise: rupees * 100 });
const ev = (o: Partial<Record<keyof PublicEvent, unknown>>) =>
  ({
    slug: "improv-night", title: "Improv night", startsAt: "2026-12-12T14:30:00Z", about: "Bring a friend.",
    place: { venue: "The Attic", city: "Hyderabad" }, tiers: [tier(299), tier(499)], wide: null, poster: null, ...o,
  }) as PublicEvent;

test("the title's size steps at 30 and 60 characters, and the cuts", () => {
  assert.deepEqual([30, 31, 60, 61].map((n) => titleSize("x".repeat(n))), [56, 44, 44, 36]);
  assert.equal(titleSize("é".repeat(30)), 56); // characters, not bytes
  assert.deepEqual([56, 44, 36].map(titleLines), [null, 3, 3]);
  assert.deepEqual([venueLines("x".repeat(28)), venueLines("x".repeat(29))], [null, 2]);
});

test("wide before poster, the picture's width and the words' column", () => {
  assert.deepEqual(eventShare(ev({ wide: "w.webp", poster: "p.webp" })).picture, { url: "w.webp", ratio: "4:3" });
  assert.deepEqual(eventShare(ev({ poster: "p.webp" })).picture, { url: "p.webp", ratio: "3:4" });
  assert.equal(eventShare(ev({})).picture, null);
  assert.deepEqual([pictureWidth("4:3"), pictureWidth("3:4")], [691, 388]);
  assert.deepEqual([column("4:3"), column("3:4"), column(null)], [349, 652, 560]);
});

test("price words as the event page's description", () => {
  const price = (tiers: unknown[]) => eventShare(ev({ tiers })).words.price;
  assert.equal(price([tier(299), tier(499)]), "From ₹299");
  assert.equal(price([tier(0), tier(0)]), "Free");
  assert.equal(price([tier(0), tier(499)]), "Free to ₹499");
  assert.equal(price([]), null);
  // A 21+ event's says so (APP17); an 18+ one's image is as it was.
  const aged = (minAge: number, tiers: unknown[]) => eventShare(ev({ tiers, minAge } as Parameters<typeof ev>[0])).words.price;
  assert.equal(aged(21, [tier(299), tier(499)]), "From ₹299 · 21+");
  assert.equal(aged(21, []), "21+");
  assert.equal(aged(18, [tier(299)]), "From ₹299");
});

test("the words, where, the path and alt", () => {
  const s = eventShare(ev({}));
  assert.deepEqual(s.words, { title: "Improv night", when: "Sat 12 Dec, 8 pm", where: "The Attic, Hyderabad", price: "From ₹299" });
  assert.equal(eventShare(ev({ place: null })).words.where, "Online");
  assert.match(s.path, /^\/share\/event\/improv-night\/[0-9a-f]{10}\.jpg$/);
  assert.equal(s.alt, "Improv night");
});

test("the version changes with what's drawn, never with about", () => {
  const v = (o: Parameters<typeof ev>[0]) => eventShare(ev(o)).path;
  const base = v({});
  for (const o of [{ title: "Improv nite" }, { startsAt: "2026-12-12T15:00:00Z" }, { tiers: [tier(199)] }, { wide: "w.webp" }, { poster: "p.webp" }, { place: { venue: "Other Hall", city: "Hyderabad" } }])
    assert.notEqual(v(o), base, JSON.stringify(o));
  assert.equal(v({ about: "Something else entirely." }), base);
});

test("cache: a year for the current version, 5 minutes for an old one or a cancelled event, a minute without its picture, never for a fallback", () => {
  assert.equal(cacheControl("current"), "public, max-age=31536000, immutable");
  assert.equal(cacheControl("old"), "public, max-age=300");
  assert.equal(cacheControl("cancelled"), "public, max-age=300");
  assert.equal(cacheControl("noPicture"), "public, max-age=60");
  assert.equal(cacheControl("fallback"), "no-store");
});

test("only the API's own event pictures are fetched", () => {
  const bases = ["https://api.heyorbit.in/media/", "http://localhost:4000/media/"];
  const key = "events/0b6f1c2e-6a4d-4c43-9a51-2f0d3c9e8a11/AbCdEfGhIjKlMnOpQrSt_-.webp";
  assert.equal(mediaKey(`https://api.heyorbit.in/media/${key}`, bases), key);
  assert.equal(mediaKey(`http://localhost:4000/media/${key}`, bases), key);
  const host = "hosts/0b6f1c2e-6a4d-4c43-9a51-2f0d3c9e8a11/AbCdEfGhIjKlMnOpQrSt_-.webp";
  assert.equal(mediaKey(`https://api.heyorbit.in/media/${host}`, bases), host);
  assert.equal(mediaKey(`http://localhost:4000/media/${host}`, bases), host);
  for (const url of [
    `https://api.heyorbit.in.evil.com/media/${key}`,
    `https://api.heyorbit.in.evil.com/media/${host}`,
    `https://api.heyorbit.in/media/${host.replace("hosts/", "users/")}`,
    `https://api.heyorbit.in/media/${host.replace("hosts/", "content/")}`,
    `https://api.heyorbit.in/media/${host.replace("hosts/", "hosts/../")}`,
    `https://api.heyorbit.in/media/${host}#x`,
    `https://evil.com/?https://api.heyorbit.in/media/${key}`,
    "https://api.heyorbit.in/media/../auth/x",
    "https://api.heyorbit.in/media/events/%2e%2e/x",
    `https://api.heyorbit.in/media/${key}?x=1`,
    `https://api.heyorbit.in/media/${key}\n`,
    `https://api.heyorbit.in/media/${key.replace(".webp", ".png")}`,
    "http://localhost:3000/_next/static/media/jam.webp",
  ])
    assert.equal(mediaKey(url, bases), null, url);
});

test("lines from people: only what the fonts draw", () => {
  assert.equal(drawable("Improv night 🎭"), "Improv night");
  assert.equal(drawable("\u2764\uFE0F Love  \u{1F468}\u200D\u{1F469}\u200D\u{1F467} jam 1\uFE0F\u20E3 \u{1F1EE}\u{1F1F3}"), "Love jam");
  assert.equal(drawable("Café Fiesta: noite de fado à beira-mar"), "Café Fiesta: noite de fado à beira-mar");
  assert.equal(drawable("Café"), "Café"); // composed
  assert.equal(drawable("Żubrówka – “Łódź” night…"), "Żubrówka – “Łódź” night…");
  assert.equal(drawable("హైదరాబాద్ కామెడీ నైట్ 🎭"), "హైదరాబాద్ కామెడీ నైట్");
  assert.equal(drawable("Café night, 2026: హైదరాబాద్"), "Café night, 2026: హైదరాబాద్");
  assert.equal(drawable("कॉमेडी नाइट"), "कॉमेडी नाइट");
  assert.equal(drawable("क्\u200Dष \u200D<b>&"), "क्\u200Dष <b>&"); // a joiner only inside a cluster
  assert.equal(drawable("हिंदी తెలుగు"), null); // no one font has both
  assert.equal(drawable("కామెడీ Пицца"), null);
  assert.equal(drawable("தமிழ்"), null);
  assert.equal(drawable("Пицца"), null);
  assert.equal(drawable("🎭🎉"), null);
  assert.equal(drawable("Improv🎭night"), "Improv night");
  assert.equal(drawable("🎭, Hyderabad"), "Hyderabad");
  assert.equal(drawable("co\u00ADoperate"), "cooperate"); // soft hyphen
  assert.equal(drawable("a\u200Bb\u2060c\uFEFF"), "abc");
  assert.equal(drawable("Tickets €5"), null);
  assert.equal(drawable("Jam © 2026 ®"), "Jam © 2026 ®");
  assert.equal(eventShare(ev({ title: "கலை" })).words.title, null);
  assert.equal(eventShare(ev({ place: { venue: "ది అటిక్", city: "Hyderabad" } })).words.where, "ది అటిక్, Hyderabad");
});

// The host's image (plan NB25 WZ4).
const LONG_HOST = "The Hyderabad Collective of Independent Musicians, Poets, Storytellers and Street Performers";
const hs = (o: Partial<Record<keyof PublicHost, unknown>>) =>
  ({
    id: "0b6f1c2e-6a4d-4c43-9a51-2f0d3c9e8a11", slug: "the-attic", name: "The Attic Collective", kind: "comedy-group", city: "Hyderabad",
    verified: true, about: "Stand-up.", website: null, logo: null, banner: null, parent: null, clubs: [], followers: 12, following: null, ...o,
  }) as PublicHost;
// 100-character names, as the contract's longest (hosts.ts).
const HUNDRED = [
  "Society for the Promotion of Indian Classical Music and Culture Amongst Youth, Hyderabad Chapter Two",
  "Hyderabad Weekend Runners, Cyclists, Swimmers and Triathletes Association of Gachibowli and Kondapur",
];

test("the name's size steps at 30 and 60 characters", () => {
  assert.deepEqual([30, 31, 60, 61].map((n) => nameSize("x".repeat(n))), [52, 44, 44, 36]);
  assert.equal(hostShare(hs({ name: "x".repeat(61) })).words.size, 36);
});

test("a long name is cut at a word, and the tick still follows it", () => {
  for (const name of [...HUNDRED, LONG_HOST])
    for (const banner of [null, "b.webp"]) {
      const s = hostShare(hs({ name, banner }));
      assert.equal(s.words.size, 36);
      const cut = s.words.name!;
      const budget = nameBudget(36, !!banner);
      if ([...name].length <= budget) assert.equal(cut, name);
      else {
        assert.ok(cut.endsWith("…") && [...cut].length <= budget + 1, cut);
        assert.ok(name.startsWith(`${cut.slice(0, -1)} `) || name.startsWith(`${cut.slice(0, -1)},`), cut); // at a word
      }
      assert.equal(s.words.verified, true);
    }
  assert.equal(cutName(LONG_HOST, 58), "The Hyderabad Collective of Independent Musicians, Poets…");
  assert.equal(cutName("x".repeat(70), 58), `${"x".repeat(58)}…`);
  assert.equal(hostShare(hs({ name: "The Attic Collective" })).words.name, "The Attic Collective");
  assert.equal(hostShare(hs({ name: "தமிழ் சங்கம்" })).words.name, null);
  assert.deepEqual([hostShare(hs({ name: "హైదరాబాద్ (కామెడీ)" })).words.name, monogram("హైదరాబాద్ (కామెడీ)")], ["హైదరాబాద్ (కామెడీ)", "హక"]);
  assert.equal(hostShare(hs({ city: "Hyderabad", kind: "jam-circle" })).words.kind, "Jam circle · Hyderabad");
});

test("a long word steps the size down, and one too wide even at 36 px is cut, the tick after it", () => {
  // At 52 or 44 px "Thiruvananthapuram" and the tick are wider than the 349 column: 36, whole.
  assert.deepEqual(fitName("Comedy Thiruvananthapuram", true, true), { name: "Comedy Thiruvananthapuram", size: 36 });
  assert.deepEqual(fitName("Comedy Thiruvananthapuram", false, true), { name: "Comedy Thiruvananthapuram", size: 52 });
  const one = fitName("Entrepreneurshipinnovationcell", true, true);
  assert.equal(one.size, 36);
  assert.ok(one.name.endsWith("…") && "Entrepreneurshipinnovationcell".startsWith(one.name.slice(0, -1)), one.name);
  assert.ok(font("Inverter-Bold.otf").em(one.name) * 36 + 0.2 * 36 + 34 <= 349, one.name);
  assert.equal(fitName("Entrepreneurshipinnovationcell", false, true).name, "Entrepreneurshipinnovationcell");
  // A middle word too wide: the name ends there.
  const mid = fitName("The Entrepreneurshipandsustainabilityinnovationcell Club", true, false).name;
  assert.match(mid, /^The Entrepreneurship\w+…$/);
});

test("a cut keeps most of the name, and the monogram is the whole name's, in letters Resolution has", () => {
  const long = "The Entrepreneurshipandsustainabilityinnovationcellofhyderabadsecunderabad";
  assert.equal(cutName(long, 54), `${[...long].slice(0, 54).join("")}…`); // not "The…"
  assert.equal(cutName("Rock & Roll Society", 7), "Rock…");
  assert.equal(cutName("Art / Craft Club", 6), "Art…");
  assert.equal(cutName("Jam – Circle Club", 6), "Jam…");
  assert.equal(cutName("Supercalifragilisti(x) Club", 20), "Supercalifragilisti…"); // a hard cut
  assert.equal(cutName("Jamcircleclub+ Hyd", 14), "Jamcircleclub…");
  assert.equal(cutName("Open Jam Circle", 10), "Open Jam…");
  assert.equal(hostShare(hs({ name: long, banner: "b.webp" })).words.initials, "TE");
  assert.equal(monogram("The Attic Collective"), "TA");
  assert.equal(monogram("µTech ƒorum"), "TO"); // Μ and Ƒ, µ and ƒ in capitals, aren't drawable
  assert.equal(monogram("µ ƒ"), "");
});

test("no tick when not verified", () => assert.equal(hostShare(hs({ verified: false })).words.verified, false));

test("no banner: the 518 square, and no small logo", () => {
  assert.deepEqual(hostLayout(true), { picture: [691, 518], column: 349, small: 96 });
  assert.deepEqual(hostLayout(false), { picture: [518, 518], column: 522, small: null });
});

test("the host's version changes with the tick, the banner or the logo, never with about", () => {
  const v = (o: Parameters<typeof hs>[0]) => hostShare(hs(o)).path;
  const base = v({});
  assert.match(base, /^\/share\/host\/the-attic\/[0-9a-f]{10}\.jpg$/);
  for (const o of [{ verified: false }, { banner: "b.webp" }, { logo: "l.webp" }, { name: "The Attic" }, { city: "Pune" }])
    assert.notEqual(v(o), base, JSON.stringify(o));
  assert.equal(v({ about: "Something else.", followers: 99 }), base);
  assert.equal(hostShare(hs({})).alt, "The Attic Collective");
});

// A performer's image (plan NB25 WZ5).
const ps = (o: Partial<Record<keyof PublicPerson, unknown>>) =>
  ({ id: "0b6f1c2e-6a4d-4c43-9a51-2f0d3c9e8a11", name: "Kabir Sen", headline: "Improviser and stand-up comic", bio: null, links: [], ...o }) as PublicPerson;
// The boards' longest, and the contract's (people.ts: a name of 80, a headline of 120).
const LONG_PERSON = ps({
  name: "Venkata Lakshmi Narasimha Subrahmanya Sastry Bhamidipati Ramachandra",
  headline: "Carnatic violinist, composer and teacher, playing temple festivals, sabhas and the odd rock gig across South India",
});
const NAME_80 = "Venkata Lakshmi Narasimha Subrahmanya Sastry Bhamidipati Ramachandra Murthy Raoo";
const LINE_120 = "Carnatic violinist, composer and teacher, playing temple festivals, sabhas and the odd rock gig across South India, live";

test("a performer's name: its size steps, and 2 lines at the longest", async () => {
  assert.deepEqual([30, 31, 60, 61].map((n) => personSize("x".repeat(n))), [72, 56, 56, 44]);
  assert.deepEqual(await fitPerson("Kabir Sen"), { lines: ["Kabir Sen"], size: 72 });
  assert.equal(NAME_80.length, 80);
  for (const name of [NAME_80, LONG_PERSON.name, "x".repeat(80), "W".repeat(30), "Lakshmi Narasimha Subrahmanyam", "Łódź ".repeat(16).trim()]) {
    const { lines, size } = await fitPerson(name);
    assert.ok(lines.length <= 2 && lines.every(fitsIn(522, size, titleFont(name))), `${size} ${lines.join(" / ")}`);
    if (size > 44) assert.equal(lines.join(" "), name); // smaller before cut
    else if (lines.join("") !== name) assert.ok(lines[1]!.endsWith("…")); // 30 Ws: broken, not cut
  }
});

test("a performer's headline: 3 lines, or left out", async () => {
  assert.equal(LINE_120.length, 120);
  const fits = fitsIn(522, 26, "DM Sans");
  for (const line of [LINE_120, "W".repeat(120), `Singer ${"w".repeat(113)}`]) {
    const { lines } = await wrap(line, 3, fits);
    assert.ok(lines.length <= 3 && lines.every(fits), lines.join(" / "));
  }
  assert.deepEqual(await wrap("one two three four", 2, (l) => l.length <= 8), { lines: ["one two", "three…"], whole: false });
  assert.deepEqual(await wrap("abcdefghij", 3, (l) => l.length <= 4), { lines: ["abcd", "efgh", "ij"], whole: false });
  for (const headline of [null, undefined, "", "🎭", "Пицца"]) assert.equal(personShare(ps({ headline })).words.line, null);
});

test("a performer's path, initials and version", () => {
  const base = personShare(ps({}));
  assert.match(base.path, /^\/share\/person\/0b6f1c2e-6a4d-4c43-9a51-2f0d3c9e8a11\/[0-9a-f]{10}\.jpg$/);
  assert.deepEqual([base.words.initials, base.alt], ["KS", "Kabir Sen"]);
  for (const o of [{ name: "Kabir S" }, { headline: "Comic" }]) assert.notEqual(personShare(ps(o)).path, base.path);
  assert.equal(personShare(ps({ bio: "New.", links: [{ label: "x", url: "https://x.com" }] })).path, base.path);
  assert.equal(personShare(ps({ name: "Пицца" })).words.name, null);
});

// Explore's image (plan NB25 WZ6).
const card = (n: number, o: Partial<EventCard> = {}) => ({ wide: `w${n}.webp`, poster: null, tone: null, ...o });
const three = [card(1), card(2), card(3)];

test("Explore: the address is the kind's and city's, whatever the words, day or Free", () => {
  const at = (raw: Record<string, string>) => exploreShare(readParams(raw), three)?.path.replace(/[0-9a-f]{10}\.jpg$/, "v");
  assert.equal(at({ category: "comedy" }), "/share/explore/comedy/all/v");
  assert.equal(at({ in: "navi mumbai" }), "/share/explore/all/navi-mumbai/v");
  assert.equal(at({ category: "comedy", in: "Hyderabad" }), "/share/explore/comedy/hyderabad/v");
  const base = exploreShare(readParams({ category: "comedy", in: "Hyderabad" }), three);
  assert.deepEqual(exploreShare(readParams({ category: "comedy", in: "Hyderabad", q: "improv", when: "weekend", free: "1" }), three), base);
  assert.equal(base!.title, "Comedy in Hyderabad");
  assert.equal(exploreShare({}, three), null);
  assert.equal(exploreShare({ q: "improv", free: true }, three), null);
});

test("Explore: the address in, back to the view; anything else is none", () => {
  for (const c of allCities) assert.deepEqual(exploreAt("all", exploreShare({ in: c.name }, three)!.path.split("/")[4]!), { in: c.name });
  assert.deepEqual(exploreAt("comedy", "all"), { category: "comedy" });
  assert.deepEqual(exploreAt("run-clubs", "pune"), { category: "run-clubs", in: "Pune" });
  for (const [k, c] of [["all", "all"], ["nope", "pune"], ["comedy", "nope"], ["comedy", "Pune"], ["comedy", "../pune"], ["comedy", ""], ["", "pune"], ["constructor", "all"]])
    assert.equal(exploreAt(k!, c!), null, `${k}/${c}`);
});

test("Explore: the first three with a picture, a poster on its tone, and the version changes with them", () => {
  const urls = (events: Parameters<typeof exploreShare>[1]) => exploreShare({ category: "comedy" }, events)?.pictures.map((p) => p.url);
  const bare = card(0, { wide: null });
  assert.equal(urls([]), undefined);
  assert.equal(urls([bare, bare]), undefined);
  assert.deepEqual(urls([bare, card(1)]), ["w1.webp"]);
  assert.deepEqual(urls([card(1), bare, card(2)]), ["w1.webp", "w2.webp"]);
  assert.deepEqual(urls(three), ["w1.webp", "w2.webp", "w3.webp"]);
  assert.deepEqual(urls([card(1), bare, card(2), card(3), card(4)]), ["w1.webp", "w2.webp", "w3.webp"]);
  const poster = (tone: string | null) => exploreShare({ in: "Pune" }, [card(1, { wide: null, poster: "p.webp", tone })])!.pictures;
  assert.deepEqual(poster("#8E7ECF"), [{ url: "p.webp", tone: "#8E7ECF" }]);
  assert.deepEqual([poster(null)[0]!.tone, poster("red;x")[0]!.tone], ["#2A2342", "#2A2342"]);
  const v = (events: Parameters<typeof exploreShare>[1]) => exploreShare({ category: "comedy" }, events)!.path;
  assert.equal(v([...three, card(4)]), v(three));
  for (const other of [[card(1), card(2), card(4)], [card(2), card(1), card(3)], [card(1), card(2)]]) assert.notEqual(v(other), v(three));
  assert.equal(3 * SLOT.width + 2 * SLOT.gap, 1088);
});

// Hindi and Telugu (plan NB25 WZ7).
const TE_120 = "స్వాతంత్ర్య దినోత్సవ సాంస్కృతిక కార్యక్రమాలు మరియు శాస్త్రీయ సంగీత నృత్య ప్రదర్శనలు హైదరాబాద్ రవీంద్ర భారతి వేదికపై నేడు";
const HI = "विद्यार्थियों की प्रस्तुति: हिन्दी हास्य कवि सम्मेलन और शास्त्रीय संगीत संध्या";

test("which script a line is in", () => {
  assert.deepEqual(["Improv night ₹299", "కామెడీ", "Comedy కామెడీ 2026", "हास्य Night", "தமிழ்", ""].map(scriptOf), [null, "Telugu", "Telugu", "Devanagari", null, null]);
});

test("a long Telugu or Hindi title: 3 lines that fit, cut between clusters", async () => {
  assert.ok(TE_120.length <= 120, `${TE_120.length}`);
  for (const [text, script] of [[TE_120, "Telugu"], [HI, "Devanagari"], ["శ్రీ".repeat(24), "Telugu"]] as const) {
    const { lines, size } = await fitShaped(text, script, [36], 3, 349);
    assert.ok(lines.length <= 3, lines.join(" / "));
    for (const l of lines) assert.ok((await shaped(l, script, size, "#DFDAD7")).width <= 349, l);
    // What's kept is whole clusters of the text, in order.
    const clusters = (s: string) => [...new Intl.Segmenter().segment(s.replaceAll(" ", ""))].map((x) => x.segment);
    const kept = clusters(lines.join("").replace("…", ""));
    assert.deepEqual(kept, clusters(text).slice(0, kept.length));
  }
  assert.match((await fitShaped(TE_120, "Telugu", [36], 3, 349)).lines[2]!, /…$/);
});

test("markup in people's words is drawn as typed", async () => {
  const width = async (s: string) => (await shaped(s, "Telugu", 36, "#DFDAD7")).width;
  assert.ok((await width("<b>కామెడీ</b> & <")) > (await width("కామెడీ")) + 100);
  assert.ok((await width("&lt;కా")) > (await width("<కా")) + 20);
});

// Every character drawable() keeps, in runs short enough to stay on the image.
test("the character lists match the fonts", () => {
  const [inverter, dm] = [font("Inverter-Bold.otf"), font("DMSans-Medium.ttf")];
  for (let c = 0; c <= 0xffff; c++) {
    const ch = String.fromCharCode(c);
    if (DRAWABLE.test(ch)) assert.ok(inverter.has(ch) || dm.has(ch), `U+${c.toString(16)} is in neither font`);
    assert.equal(INVERTER.test(ch), DRAWABLE.test(ch) && inverter.has(ch), `U+${c.toString(16)}`);
  }
  assert.equal(titleFont("Improv night: à la “Café” – ₹299…"), "Inverter");
  assert.deepEqual(["Tickets $5", "Łódź jam", "Ørsted"].map(titleFont), ["DM Sans", "DM Sans", "DM Sans"]);
});

const every = [...Array(0x2100).keys()].map((c) => String.fromCodePoint(c)).filter((ch) => ch !== " " && DRAWABLE.test(ch));
const runs = Array.from({ length: Math.ceil(every.length / 24) }, (_, i) => every.slice(i * 24, i * 24 + 24).join(""));

test("draws every board sample as a JPEG, without calling out", async () => {
  const calls: string[] = [];
  const realFetch = globalThis.fetch;
  // Satori's layout engine loads itself from a data: URL; anything else is a call out.
  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input).startsWith("data:")) return realFetch(input, init);
    calls.push(String(input));
    throw new Error("no fetch while drawing");
  };
  try {
    // Stand-ins for uploads, WebP as every Orbit upload is: Take 3's colourways, 4:3 and 3:4.
    const webp = (w: number, h: number, bg: string, fg: string) =>
      sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="${bg}"/><circle cx="${w * 0.7}" cy="${h * 0.3}" r="${h / 6}" fill="${fg}"/><rect x="${w * 0.08}" y="${h * 0.7}" width="${w * 0.5}" height="${h * 0.16}" fill="${fg}"/></svg>`)).webp().toBuffer();
    const wide = await webp(1200, 900, "#493F6F", "#DFDAD7");
    const tall = await webp(900, 1200, "#8E7ECF", "#121215");
    const free = [tier(0)];
    const samples: [string, PublicEvent, Buffer | null][] = [
      ["improv", ev({ wide: "w.webp" }), wide],
      ["jam", ev({ title: "Sunday Jam Circle", startsAt: "2026-12-13T11:30:00Z", place: { venue: "Backyard Café", city: "Hyderabad" }, tiers: free, poster: "p.webp" }), tall],
      ["run", ev({ title: "Sunday 10K", startsAt: "2026-12-13T00:30:00Z", place: { venue: "Lake Gate", city: "Hyderabad" }, tiers: free }), null],
      ["long", ev({
        title: "Build Weekend: a 36-hour hackathon for first-time builders, with mentors from Hyderabad startups and meals all weekend",
        startsAt: "2026-12-12T03:30:00Z", tiers: [tier(499)], wide: "w.webp",
        place: { venue: "Hall 2, Hyderabad International Convention Centre, Novotel and HICC Complex, near HITEC City", city: "Hyderabad" },
      }), wide],
      ["accented", ev({ title: "Café Fiesta: noite de fado à beira-mar", tiers: [tier(0), tier(499)], poster: "p.webp" }), tall],
      ["emoji", ev({ title: "Improv night 🎭🎉", wide: "w.webp" }), wide],
      ["dollar", ev({ title: "Tickets $5 at Łódź", wide: "w.webp" }), wide],
      ["telugu", ev({ title: "హైదరాబాద్ కామెడీ నైట్", place: null, tiers: [] }), null],
      ["telugu-long", ev({ title: TE_120, place: { venue: "రవీంద్ర భారతి, సైఫాబాద్, లక్డీకాపూల్ మెట్రో స్టేషన్ దగ్గర", city: "Hyderabad" }, wide: "w.webp" }), wide],
      ["telugu-tall", ev({ title: "స్త్రీ శక్తి సంగీతోత్సవం", poster: "p.webp" }), tall],
      ["hindi", ev({ title: "हिन्दी हास्य कवि सम्मेलन", place: { venue: "रवीन्द्र भारती", city: "Hyderabad" }, wide: "w.webp" }), wide],
      ["hindi-long", ev({ title: HI, poster: "p.webp" }), tall],
      ["markup", ev({ title: "<b>కామెడీ</b> & Café <i>", wide: "w.webp" }), wide],
      ...runs.map((r, i): [string, PublicEvent, null] => [`every-${i}`, ev({ title: r, place: { venue: r, city: "x" } }), null]),
    ];
    const out = process.env.SHARE_OUT;
    if (out) mkdirSync(out, { recursive: true });
    for (const [name, e, picture] of samples) {
      const jpg = await drawEvent(eventShare(e), picture);
      const m = await sharp(jpg).metadata();
      assert.deepEqual([m.format, m.width, m.height], ["jpeg", 1200, 630], name);
      assert.ok(jpg.length < 300 * 1024, `${name}: ${jpg.length} bytes`);
      if (out) writeFileSync(path.join(out, `${name}.jpg`), jpg);
    }
    const logo = await webp(800, 800, "#2A2342", "#BEB6E8");
    const clear = await sharp({ create: { width: 800, height: 800, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).png().toBuffer();
    const hosts: [string, PublicHost, Buffer | null, Buffer | null, boolean][] = [
      ["host", hs({ logo: "l.webp", banner: "b.webp" }), logo, wide, true],
      ["host-mono", hs({ banner: "b.webp" }), null, wide, true],
      ["host-square", hs({ logo: "l.webp" }), logo, null, true],
      ["host-no-banner", hs({}), null, null, true],
      ["host-unverified", hs({ verified: false, banner: "b.webp" }), null, wide, true],
      ["host-long", hs({ name: LONG_HOST, kind: "other", banner: "b.webp" }), null, wide, true],
      ...HUNDRED.map((name, i): [string, PublicHost, null, Buffer, boolean] => [`host-100-${i}`, hs({ name, banner: "b.webp" }), null, wide, true]),
      ...HUNDRED.map((name, i): [string, PublicHost, null, null, boolean] => [`host-100-square-${i}`, hs({ name, kind: "startup-community" }), null, null, true]),
      ["host-44", hs({ name: "Hyderabad Independent Musicians and Poets Society", banner: "b.webp" }), null, wide, true],
      ["host-bad-logo", hs({ logo: "l.webp", banner: "b.webp" }), Buffer.from("not a picture"), wide, false],
      ["host-no-banner-read", hs({ logo: "l.webp", banner: "b.webp" }), logo, null, false],
      ["host-tvm", hs({ name: "Comedy Thiruvananthapuram", banner: "b.webp" }), null, wide, true],
      ["host-one-word", hs({ name: "Entrepreneurshipinnovationcell", banner: "b.webp" }), null, wide, true],
      ["host-mid-word", hs({ name: "The Entrepreneurshipandsustainabilityinnovationcellofhyderabadsecunderabad", banner: "b.webp" }), null, wide, true],
      ["host-micro", hs({ name: "µTech ƒorum" }), null, null, true],
      ["host-no-letters", hs({ name: "µ ƒ", banner: "b.webp" }), null, wide, true],
      ["host-telugu", hs({ name: "హైదరాబాద్ కామెడీ సంఘం", banner: "b.webp" }), null, wide, true],
      ["host-telugu-long", hs({ name: TE_120.slice(0, 100).trim() }), null, null, true],
      ["host-hindi", hs({ name: "हिन्दी साहित्य समिति", logo: "l.webp", banner: "b.webp" }), logo, wide, true],
      ["host-clear-logo", hs({ logo: "l.webp" }), clear, null, true],
    ];
    for (const [name, host, l, b, whole] of hosts) {
      const d = await drawHost(hostShare(host), l, b);
      const m = await sharp(d.jpeg).metadata();
      assert.deepEqual([m.format, m.width, m.height, d.whole], ["jpeg", 1200, 630, whole], name);
      assert.ok(d.jpeg.length < 300 * 1024, `${name}: ${d.jpeg.length} bytes`);
      if (out) writeFileSync(path.join(out, `${name}.jpg`), d.jpeg);
      if (name === "host-clear-logo") {
        // The middle of the 518 square: the frame's Charcoal through the clear logo, not black.
        const { data } = await sharp(d.jpeg).extract({ left: 1200 - 56 - 259, top: 315, width: 1, height: 1 }).raw().toBuffer({ resolveWithObject: true });
        const want = [0x12, 0x12, 0x15];
        assert.ok([...data].every((v, i) => Math.abs(v - want[i]!) <= 4), `${[...data]} isn't ${BG}`);
      }
    }
    const people: [string, PublicPerson][] = [
      ["person", ps({})],
      ["person-long", LONG_PERSON],
      ["person-80", ps({ name: NAME_80, headline: LINE_120 })],
      ["person-no-line", ps({ headline: null })],
      ["person-unbroken", ps({ name: "W".repeat(80), headline: "w".repeat(120) })],
      ["person-telugu", ps({ name: "శ్రీ రవి శంకర్", headline: "హాస్య నటుడు మరియు రచయిత" })],
      ["person-hindi", ps({ name: "वेङ्कट लक्ष्मी नरसिंह सुब्रह्मण्य शास्त्री भमिडिपाटि", headline: HI })],
      ["person-mixed", ps({ headline: "Stand-up, తెలుగు and English" })],
      ["person-56", ps({ name: "Lakshmi Narasimha Subrahmanyam" })],
    ];
    for (const [name, p] of people) {
      const jpg = await drawPerson(personShare(p));
      const m = await sharp(jpg).metadata();
      assert.deepEqual([m.format, m.width, m.height], ["jpeg", 1200, 630], name);
      if (out) writeFileSync(path.join(out, `${name}.jpg`), jpg);
    }
    const comedy = exploreShare({ category: "comedy", in: "Hyderabad" }, [card(1), card(2, { wide: null, poster: "p.webp", tone: "#F5EEE0" }), card(3)])!;
    const pune = exploreShare({ in: "Pune" }, [card(1), card(2)])!;
    const longest = exploreShare({ category: "hackathons", in: "Chhatrapati Sambhajinagar" }, [card(1)])!;
    const bad = Buffer.from("not a picture");
    for (const [name, share, pictures, whole] of [
      ["explore", comedy, [wide, tall, wide], true],
      ["explore-two", pune, [wide, wide], true],
      ["explore-long", longest, [wide], true],
      ["explore-bad", comedy, [bad, tall, null], false],
    ] as const) {
      const d = (await drawExplore(share, [...pictures]))!;
      const m = await sharp(d.jpeg).metadata();
      assert.deepEqual([m.format, m.width, m.height, d.whole], ["jpeg", 1200, 630, whole], name);
      if (out) writeFileSync(path.join(out, `${name}.jpg`), d.jpeg);
    }
    assert.equal(await drawExplore(pune, [bad, null]), null);
    assert.deepEqual(calls, []);
    await assert.rejects(drawEvent(eventShare(ev({ wide: "w.webp" })), Buffer.from("not a picture")));
  } finally {
    globalThis.fetch = realFetch;
  }
});
