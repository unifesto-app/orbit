import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PearlTicket } from "../../../(flow)/pearl";
import { Plane } from "../../band";
import { Down, Fact, Field, Mono, Pills, RoundButton, Rows, Said, Statement, Status, Tiles } from "../../detail";
import { Icon } from "../../../icons";
import { DayHead, PosterCard, SplitCard } from "../../poster";
import p from "./parts.module.css";
import { Counting } from "./steppers";
import comedy from "../../_hero/comedy.webp";
import events from "../../_hero/events.webp";
import fests from "../../_hero/fests.webp";
import gaming from "../../_hero/gaming.webp";
import hackathons from "../../_hero/hackathons.webp";
import jams from "../../_hero/jams.webp";
import meetups from "../../_hero/meetups.webp";
import runClubs from "../../_hero/run-clubs.webp";
import sports from "../../_hero/sports.webp";
import workshops from "../../_hero/workshops.webp";

// The parts in every state (WEB62), from fixtures, each with its state's name under it as the boards' state() draws it.
// Pictures are Home's kind photos (4:3), one a card. Development only: production answers 404 (notFound() before anything else, so the build prerenders it as one) and it is
// in no sitemap. A page slice (WEB64 on) adds its parts as one more entry in SECTIONS.
export const metadata: Metadata = { title: "Parts", robots: { index: false, follow: false } };

const State = ({ name, children }: { name: string; children: React.ReactNode }) => (
  <section className={p.state}>
    <div>{children}</div>
    <p className={p.name}>{name}</p>
  </section>
);

const WEEK = [
  { top: "Tue 8 PM", title: "Late Laughs: open mic", host: "The Attic", price: "₹299", pic: comedy.src },
  { top: "Wed 9 PM", title: "Wednesday Jam", host: "The Loft", price: "₹499", pic: jams.src },
  { top: "Thu 9 PM", title: "New Year’s Eve at The Loft", host: "The Loft", price: "₹1,499", pic: fests.src },
];
const LOVED = [
  { title: "Founders over coffee", host: "Build Club", n: 96, pic: meetups.src },
  { title: "Sunday long run", host: "Sunday Runners", n: 88, pic: runClubs.src },
  { title: "Draw night", host: "Clay House", n: 74, pic: workshops.src },
  { title: "Hack night", host: "Build Club", n: 66, pic: hackathons.src },
];
const KINDS = ["All", "Jams", "Comedy", "Fests", "Meetups", "Workshops", "Hackathons", "Gaming", "Sports", "Run clubs", "Events", "Free"];
const DAYS = [
  ["29", "Today"],
  ["30", "Wed"],
  ["31", "Thu"],
  ["1", "Fri"],
  ["2", "Sat"],
  ["3", "Sun"],
  ["4", "Mon"],
] as const;
const num = (x: string | number) => <span className="num">{x}</span>;
const loved = (n: number) => <>{num(n)} loved it</>;
const SHARE = <Icon name="share" size={20} />;

const SECTIONS: { ground?: "pearl"; states: [string, React.ReactNode][] }[] = [
  {
    states: [
      [
        "Poster cards: the time at the top",
        <div key="w" className={p.three}>
          {WEEK.map((e) => (
            <PosterCard key={e.title} href="/explore" pic={e.pic} top={e.top} title={e.title} line={<>{e.host} · {num(e.price)}</>} />
          ))}
        </div>,
      ],
      ["Poster card: a rank, and Book", <PosterCard key="r" href="/explore" pic={events.src} top={1} title="Late Laughs: open mic" line={<>The Attic · {loved(212)}</>} book="/explore" className={p.wide} />],
      [
        "Narrow poster cards: host and count on two lines",
        <div key="n" className={p.across}>
          {LOVED.map((e, i) => (
            <PosterCard key={e.title} href="/explore" pic={e.pic} top={i + 4} title={e.title} line={[e.host, loved(e.n)]} className={p.narrow} />
          ))}
        </div>,
      ],
      ["Split card: the picture at the left, with Book", <SplitCard key="s1" href="/explore" pic={gaming.src} label={1} title="Late Laughs: open mic" lines={["The Attic", loved(212)]} book="/explore" className={p.splitBig} />],
      [
        "Split cards: the picture at the left, no Book",
        <div key="s2" className={p.across}>
          {LOVED.slice(0, 2).map((e, i) => (
            <SplitCard key={e.title} href="/explore" pic={e.pic} label={i + 2} title={e.title} lines={[e.host, loved(e.n)]} className={p.splitSide} />
          ))}
        </div>,
      ],
      ["Split card: the picture on top", <SplitCard key="s3" href="/explore" pic={jams.src} label="9 PM" title="Wednesday Jam" lines={[<>The Loft · {num("₹499")}</>]} top className={p.splitTop} />],
      [
        "Split card: a place, with Book",
        <SplitCard key="s4" href="/explore" pic={sports.src} title="The Turf Yard" lines={["5-a-side · 3 courts", <>from {num("₹800")} an hour</>]} book="/explore" className={p.splitPlace} />,
      ],
      [
        "Day heads: today on the Lilac chip",
        <div key="d" className={p.days}>
          {DAYS.slice(0, 5).map(([n, w]) => (
            <DayHead key={n} n={n} word={w} today={w === "Today"} />
          ))}
        </div>,
      ],
      [
        "Rows on Charcoal",
        <div key="r" className={p.col}>
          <Rows items={[["Runtime", "90 min"], ["Language", "English, Hindi"], ["Age", "18+"], ["Seating", "Mixed"]]} last />
        </div>,
      ],
      [
        "Statement",
        <div key="m" className={p.col}>
          <Statement items={[["Tickets", "2 × ₹299", "₹598"], ["Booking fee", "3% of ₹598", "₹17.94"]]} total="₹615.94" />
        </div>,
      ],
      [
        "Statement with a coupon",
        <div key="c" className={p.col}>
          <Statement items={[["Tickets", "2 × ₹299", "₹598"], ["Coupon LAUGHS", "₹30 off each", "− ₹60"], ["Booking fee", "3% of ₹538", "₹16.14"]]} total="₹554.14" />
        </div>,
      ],
      [
        "Facts",
        <div key="f" className={p.col}>
          <Fact value={num("8 PM")} label={<>{num("Tue 29 Dec")} · runs {num("90 minutes")}</>} />
          <Fact value={num("₹299")} label={<>to {num("₹499")} · booking fee shown at checkout</>} />
          <Fact value="The Attic" label="Second floor, above the bookshop" />
        </div>,
      ],
      [
        "Status",
        <div key="st" className={p.stack}>
          {["Filling fast", "Sold out", "Booked", "Checked in"].map((x) => (
            <Status key={x}>{x}</Status>
          ))}
        </div>,
      ],
    ],
  },
  {
    ground: "pearl",
    states: [
      [
        "Rows on Pearl",
        <div key="rp" className={p.col}>
          <Rows items={[["Language", "English, Hindi"], ["Age", "18+ only · bring a photo ID"], ["Can I sign up to perform?", "At the door, from 7:30"]]} last />
        </div>,
      ],
      [
        "Statement on Pearl",
        <div key="sp" className={p.col}>
          <Statement items={[["Tickets", "2 × ₹299", "₹598"], ["Booking fee", "3% of ₹598", "₹17.94"]]} total="₹615.94" />
        </div>,
      ],
      ["A host on Pearl", <Mono key="h" name="The Attic" size={72} />],
    ],
  },
  {
    states: [
      [
        "Said: the hold ran out",
        <div key="h" className={p.col}>
          <Said bold="The hold ran out" quiet="Nothing was charged. Hold it again while it’s free." />
          <a href="#hold" className={`button ${p.go}`} data-tint="iris">
            Hold again
          </a>
        </div>,
      ],
      ["Said: a payment waiting", <div key="w" className={p.col}><Said bold="Confirming your payment" quiet="Razorpay takes a minute or two." /></div>],
      ["Said: payment failed", <div key="f" className={p.col}><Said bold="Payment failed" quiet="Try again, or pay another way." /></div>],
      ["Message: not found", <Down key="nf" bare title="This page isn’t on Orbit" lead="The link may be wrong, or the page was taken down." href="/explore" label="Explore what’s on" tint="iris" />],
      ["Message: can’t load", <Down key="cl" bare title="This event can’t load right now" lead="Try again in a minute." href="/demo/parts" label="Try again" />],
      ["Pills: one picked, wrapping", <Pills key="p" wrap items={["Any day", "Today", "Tomorrow", "This weekend", "Pick a date"].map((x, i) => ({ label: x, href: `/demo/parts?when=${i}`, on: i === 0 }))} />],
      ["Pills: a row that scrolls across", <Pills key="ps" items={KINDS.map((x, i) => ({ label: x, href: `/demo/parts?kind=${i}`, on: i === 2 }))} className={p.scroll} />],
      ["Day tiles", <Tiles key="t" items={DAYS.map(([n, w], i) => ({ n, word: w, href: `/demo/parts?day=${n}`, on: i === 1 }))} className={p.scroll} />],
      ["Field", <Field key="fi" label="Coupon code" placeholder="Code" name="code" autoComplete="off" className={p.col} />],
      [
        "Stepper: at 0, at 2, at 10",
        <div key="sp" className={p.stack}>
          <Counting from={0} max={10} />
          <Counting from={2} max={10} label="tickets" />
          <Counting from={10} max={10} />
        </div>,
      ],
      [
        "Round buttons: 48 and 44",
        <div key="rb" className={p.row}>
          <RoundButton label="Share" href="#share">
            {SHARE}
          </RoundButton>
          <RoundButton label="Share" size={44} href="#share">
            {SHARE}
          </RoundButton>
        </div>,
      ],
      [
        "Monograms: a person and a host, at 72 and 48",
        <div key="mo" className={p.row}>
          <Mono name="Kabir Sen" round size={72} />
          <Mono name="The Attic" size={72} />
          <Mono name="Kabir Sen" round size={48} />
          <Mono name="The Attic" size={48} ground="indigo" />
        </div>,
      ],
      [
        "Pearl ticket: booked",
        <div key="pt" className={p.ticket}>
          <PearlTicket qr="ORB7K2Q-demo" main="Admits 2" code="ORB7K2Q" hint="Type the code at the gate if the QR won’t scan" foot={["General × 2", "₹598 · paid"]} />
        </div>,
      ],
      [
        "Pearl ticket: checked in",
        <div key="pc" className={p.ticket}>
          <PearlTicket qr="ORB7K2Q-demo" used main="2 of 2 in" code="ORB7K2Q" hint="Everyone on this ticket is in" foot={["General × 2", "₹598 · paid"]} />
        </div>,
      ],
    ],
  },
];

export default function Parts() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <div className={p.page}>
      {SECTIONS.map(({ ground, states }, i) => {
        const inner = states.map(([name, part]) => (
          <State key={name} name={name}>
            {part}
          </State>
        ));
        return ground ? (
          <Plane key={i} ground={ground}>
            {inner}
          </Plane>
        ) : (
          <div key={i} className={p.column}>
            {inner}
          </div>
        );
      })}
    </div>
  );
}
