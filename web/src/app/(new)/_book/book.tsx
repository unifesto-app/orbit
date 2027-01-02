"use client";

import { type Answer, type EventFees, formatPrice, type Me as Person, type PayOrder, questionsFor } from "@orbit/contract";
import Link from "next/link";
import { unstable_isUnrecognizedActionError, usePathname, useRouter } from "next/navigation";
import Script from "next/script";
import { useEffect, useEffectEvent, useRef, useState, useTransition } from "react";
import { CHECKOUT_JS, openCheckout, type Paid } from "../../(flow)/checkout";
import { initials } from "../../format";
import { PAYING, payingNote, showPhone } from "../../words";
import glass from "../_shell/glass.module.css";
import { check, order, register, still } from "./actions";
import type { Want } from "./ask";
import { Asks, Names, Team } from "./asks";
import { Bar } from "./bar";
import s from "./book.module.css";
import { type Bill, keepCode, keepOrder, keptCode, keptOrder } from "./kept";
import { answersOf, type Asked, namesOf, others, teamNameOf, unanswered } from "./names";
import { type Opened, openOn, pickOf, turnsTo } from "./next";
import { isOver, type News, type On, opensAt, remember, type Turn, type Wait } from "./paying";
import { Pick } from "./pick";
import { feeRate, type Off, offOf, type Shut, sumOf, sumsOf } from "./rules";
import { Instead, Sums, Terms, Total } from "./sum";
import { type Shown, Stepper, Ticket, Ways } from "./ticket";
import type { Tier } from "./tiers";
import { askAbout, asks, haveSays, newsSays, WAITS } from "./words";

// Booking an event, on one page (docs/design/website/book/): everyone who's coming is a number on the ticket, what it comes
// to is beside it, and Pay makes the order. Checkout only ever opens on an order that comes to the total on the page, and
// while money may still be moving there's no Pay, only Check again. What an answer means is paying.ts and next.ts.

const BUSY = { title: "Finish in Razorpay’s window", line: "This page waits for it." };
const ASKING = "Which ticket?";
type Ordered = Extract<Turn, { order: unknown }>;
/** An order on its way, as it's drawn. `bill`: what it was for, when this tab knows. */
type Waiting = { kind: Wait; on: On; bill?: Bill };
type Props = {
  e: Shown & { id: string; slug: string };
  tiers: Tier[];
  me: Pick<Person, "id" | "name" | "email" | "phone">;
  fees: EventFees | null; // null only on an event with nothing to pay
  aged: 18 | 21 | null;
  askNames: boolean;
  questions: Asked[];
  coupons: boolean;
  host: string;
  refunds: string | null;
  shut: Shut | null; // why there's nothing to book
  want?: string; // the type picked on the event's page
};

export function Book(p: Props) {
  const { e, me, tiers } = p;
  const router = useRouter();
  const path = usePathname();
  const login = `/login?next=${encodeURIComponent(path)}`;
  const [pick, setPick] = useState(() => openOn(tiers, p.want));
  const [news, setNews] = useState<News | null>(null);
  const [wait, setWait] = useState<Waiting | null>(null);
  const [spent, setSpent] = useState<Bill>(); // what the last one was for, once its money went back
  const [up, setUp] = useState(false); // checkout is open
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ qr: string | null } | null>(null); // booked, on the way to their ticket
  const [moved, setMoved] = useState(false); // something has changed, so from now on what changes moves
  const [came, setCame] = useState(p.want); // the type they came for, or just tried: theirs first, if they have it
  const [typed, setTyped] = useState<string[]>([]); // names, kept through a new count
  const [team, setTeam] = useState("");
  const [taken, setTaken] = useState<string | null>(null); // a team's name that somebody has
  const [told, setTold] = useState<Answer[]>([]);
  const [off, setOff] = useState<Off | null>(null); // the code that's on
  const [takes, setTakes] = useState(p.coupons); // a code that's on may hold the event's last use, so `coupons` is gone when it's read again
  const [field, setField] = useState(false);
  const [code, setCode] = useState("");
  const [codeSaid, setCodeSaid] = useState<string | null>(null);
  const [, draw] = useTransition();

  // ---------- What's picked ----------

  const few = news?.at === "few" ? news.left : undefined;
  const tier = tiers.find((t) => t.id === pick?.id && !t.off);
  const most = tier ? Math.min(tier.most, few ?? tier.most) : 1;
  const n = tier ? Math.max(tier.min, Math.min(pick!.n, most)) : 0;
  const count = others(p.askNames, n);
  const names = namesOf(typed, count); // null while one is missing
  const teamName = tier?.team ? teamNameOf(team) : undefined; // the same; undefined on any other ticket
  const asked = tier ? questionsFor(p.questions, tier.id) : [];
  const open = unanswered(asked, told);
  const free = tier?.pricePaise === 0;
  const sums = tier && p.fees && !free ? sumsOf(tier.pricePaise, n, p.fees, off) : null;
  const gratis = !!sums && sums.amountPaise === 0;
  const total = !tier ? "₹0" : free || gratis ? "Free" : formatPrice(sums!.amountPaise);
  /** Why Pay is off, and where to go about it. */
  const missing = !tier
    ? { to: "pick", words: "Pick a ticket" }
    : teamName === null
      ? { to: "team", words: "Name your team" }
      : teamName !== undefined && teamName === taken
        ? { to: "team", words: "Change the team name" }
        : !names
          ? { to: "names", words: "Add everyone’s name" }
          : open
            ? { to: open.id, words: `Answer “${open.ask}”` }
            : null;
  const want = (coupon?: string): Want => ({
    eventId: e.id, ticketTypeId: tier!.id, quantity: n, coupon,
    names: p.askNames ? (names ?? []) : undefined, teamName: teamName ?? undefined, answers: p.questions.length ? answersOf(asked, told) : undefined, // [] too: an event that asks is always told
  });

  // ---------- What an answer does ----------

  const root = useRef<HTMLDivElement>(null);
  const going = useRef(false); // one thing at a time, from the tap itself
  const visit = useRef(0); // up by one each time the page goes off screen, even when Next keeps it
  const opened = useRef<Opened>(undefined); // the last order checkout was opened on, or another of theirs that may still be paid: read before a new one is made
  const paidOn = useRef<string>(undefined); // the order checkout said was paid
  const onTop = useRef(false); // checkout is open, and says how it ends
  const bills = useRef(new Map<string, Bill>()); // what each order of this page was for
  const tapped = useRef(false);

  const stop = () => {
    going.current = false;
    setBusy(false);
  };
  const reread = () => draw(() => router.refresh());
  const keep = ({ kind, on, bill }: Waiting) => keepOrder(me.id, e.id, { on, bill, was: kind === "paying" || kind === "lastOpen" ? kind : undefined });
  const forget = () => keepOrder(me.id, e.id, null);

  /** `about`: the order it's about. */
  const take = (r: Turn, about = opened.current?.orderId) => {
    setMoved(true);
    opened.current = remember(opened.current, r);
    if ("go" in r) {
      forget();
      keepCode(me.id, e.id, undefined);
      setCame((about && bills.current.get(about)?.tierId) ?? pick?.id); // theirs now, if the browser brings this page back
      return leave(r.go, r.qr ?? null); // stays busy while it opens
    }
    if ("other" in r) return location.reload(); // drawn for the last person: afresh, for who's here now
    stop();
    if ("out" in r) return router.push(login); // an order that may still be paid stays kept for them
    if ("wait" in r) {
      const on = { orderId: r.orderId, amountPaise: r.amountPaise, paid: r.paid };
      const w = { kind: r.wait, on, bill: bills.current.get(r.orderId) };
      keep(w);
      setNews(null);
      return setWait(w);
    }
    if ("code" in r) return setCodeSaid(r.code);
    forget(); // nothing is on its way
    setWait(null);
    if ("clear" in r) return setNews(null);
    if (!("news" in r)) return;
    const { news: x } = r;
    setNews(x);
    if (x.at === "team") setTaken(teamName ?? null);
    if (x.at === "few" && tier) setPick({ id: tier.id, n: Math.max(tier.min, x.left) });
    if (isOver(x)) {
      // Pick again, where there's more than one to pick
      const bill = about ? bills.current.get(about) : undefined;
      setSpent(bill);
      setCame(bill?.tierId ?? pick?.id);
      if (tiers.length > 1) setPick(null);
      drop();
    }
    if (x.at === "booked") {
      setCame(pick?.id);
      setPick(null);
    }
    if (r.reread) reread();
  };

  // A full load, not the router: Razorpay's checkout goes with this page, and the ticket's no-referrer header
  // (next.config.ts) holds from the start. The ticket turns into theirs first.
  const leave = (link: string, qr: string | null) => {
    setWait(null);
    setNews(null);
    setUp(false);
    setDone({ qr });
    const go = () => location.assign(new URL(`/t/${link}`, location.origin));
    if (document.visibilityState === "hidden" || matchMedia("(prefers-reduced-motion: reduce)").matches) go();
    else setTimeout(go, 400);
  };

  // Lost on the way, before an order: only said. A page from before a deploy has to be loaded again.
  const lost = (x: unknown): Turn => ({ news: { at: unstable_isUnrecognizedActionError(x) ? "reload" : "offline" } });
  // About one: it's still waited on. The page loaded again finds the order it kept.
  const lostOn = (on: On, was?: Wait) => (x: unknown): Turn => {
    if (unstable_isUnrecognizedActionError(x)) location.reload();
    return { wait: on.paid ? "confirming" : was === "paying" || was === "lastOpen" || was === "signature" ? was : "unchecked", ...on };
  };

  // ---------- Paying ----------

  const go = async () => {
    if (going.current || wait || up || done) return;
    if (missing || !tier) return nudge(missing?.to ?? "pick");
    if (!free && !gratis && !window.Razorpay) return tell({ at: "notLoaded" }); // before an order is made for it
    going.current = true;
    tapped.current = true;
    setBusy(true);
    setCodeSaid(null);
    const here = visit.current;
    const left = () => visit.current !== here; // what shows the page again starts it afresh
    if (free || gratis) {
      const r = await register(me.id, want(off?.code)).catch(lost);
      if (left()) return;
      return "order" in r ? reprice(r) : take(r);
    }
    const shown = sums!.amountPaise;
    const r = await order(me.id, want(off?.code), { opened: opened.current }).catch(lost);
    if (left()) return;
    if (!("order" in r)) return take(noted(r));
    note(r.order);
    if (!opensAt(r.order, shown)) return reprice(r);
    const no = await still(me.id).catch(lost);
    if (left()) return;
    if (no) return take(no);
    start(r.order);
  };
  /** An order, and what it's for: another one ends what was remembered of the last, as that was asked about first. */
  const note = (o: Ordered["order"]) => {
    opened.current = remember(opened.current, { order: o });
    if ("free" in o) return;
    bills.current.set(o.orderId, { tierId: tier!.id, n, breakdown: o.breakdown });
  };
  const noted = (r: Turn): Turn => {
    if ("wait" in r && r.of) bills.current.set(r.orderId, { tierId: tier!.id, n, breakdown: r.of.breakdown });
    return r;
  };
  /** It doesn't come to what the page says: nothing opens, and the page says what it does come to. */
  const reprice = ({ order: o, why }: Ordered) => {
    stop();
    setMoved(true);
    const now = offOf(o.breakdown, n);
    setNews(null);
    if (why) {
      setCode(now ? "" : (off?.code ?? code));
      setField(!now);
      setCodeSaid(why);
    }
    setOff(now);
    keepCode(me.id, e.id, now?.code);
    const then = sumsOf(tier!.pricePaise, n, p.fees!, now).amountPaise;
    if (then !== o.breakdown.amountPaise || !why) {
      setNews({ at: "changed" });
      reread();
    }
  };
  const start = (o: PayOrder) => {
    const bill = bills.current.get(o.orderId);
    keepOrder(me.id, e.id, { on: { orderId: o.orderId, amountPaise: o.amountPaise, paid: false }, bill });
    paidOn.current = undefined; // a new try at the same order, whose closing counts again
    const not = openCheckout(o, e.title, me, { paid: (x) => void finish(o, x), closed: () => paidOn.current !== o.orderId && void finish(o) });
    setBusy(false);
    if (not) {
      forget();
      return take({ news: { at: "said", message: typeof not === "string" ? not : not.join(". ") } });
    }
    opened.current = { orderId: o.orderId, amountPaise: o.amountPaise, pick: pickOf(tier!.id, n, off?.code) };
    onTop.current = true;
    setMoved(true);
    setNews(null);
    setUp(true);
  };
  // Checkout is done: said paid, or closed. Kept before it's asked about, as the page can go at any moment.
  const finish = async (o: PayOrder, paid?: Paid) => {
    onTop.current = false;
    const on: On = { orderId: o.orderId, amountPaise: o.amountPaise, paid: !!paid };
    if (paid) paidOn.current = o.orderId;
    tapped.current = true;
    await follow({ kind: paid ? "confirming" : "checking", on, bill: bills.current.get(o.orderId) }, paid ?? "closed");
  };
  /** Where an order stands, asked now. `by`: checkout just said so, with its proof or by closing. */
  const follow = async (w: Waiting, by?: Paid | "closed") => {
    going.current = true;
    setBusy(true);
    keep(w);
    setUp(false);
    setNews(null);
    setWait(w);
    if (w.bill) bills.current.set(w.on.orderId, w.bill);
    const here = visit.current;
    const r = await check(me.id, w.on, { paid: by === "closed" ? undefined : by, was: w.kind }).catch(lostOn(w.on, w.kind));
    if (visit.current !== here) return; // left: asked again when it's back
    if (by === "closed" && paidOn.current === w.on.orderId) return; // it said paid while the close was asked about, and that is being asked
    take(r, w.on.orderId);
  };
  const again = () => {
    if (going.current || !wait) return;
    tapped.current = true;
    void follow(wait);
  };

  // ---------- A coupon ----------

  const drop = () => {
    setOff(null);
    setField(false);
    setCode("");
    setCodeSaid(null);
    keepCode(me.id, e.id, undefined);
  };
  const apply = async () => {
    if (going.current || wait || up) return;
    if (missing || !tier) return nudge(missing?.to ?? "pick");
    going.current = true;
    setBusy(true);
    setCodeSaid(null);
    const here = visit.current;
    const r = await order(me.id, want(code), { trying: true, opened: opened.current }).catch(lost);
    if (visit.current !== here) return;
    setMoved(true);
    if ("code" in r) {
      stop();
      setCodeSaid(r.code);
      return root.current?.querySelector<HTMLElement>("[data-code]")?.focus();
    }
    if (!("order" in r)) return take(noted(r));
    stop();
    note(r.order);
    const on = offOf(r.order.breakdown, n);
    setOff(on);
    setTakes(true);
    setField(false);
    setCode("");
    setNews(null);
    keepCode(me.id, e.id, on?.code);
  };

  // ---------- Picking ----------

  const change = () => {
    setMoved(true);
    setNews(null);
  };
  const choose = (id: string) => {
    const t = tiers.find((x) => x.id === id);
    if (!t || t.id === pick?.id || going.current) return;
    change();
    setPick({ id, n: Math.max(t.min, Math.min(pick && !t.team && !tier?.team ? n || t.min : t.min, t.most)) });
    // A code may not be for this one: it's in its field again, to be applied
    if (off) {
      setCode(off.code);
      setField(true);
      setOff(null);
    }
    setCodeSaid(null);
  };
  const step = (to: number) => {
    if (going.current) return;
    change();
    setPick({ id: tier!.id, n: to });
  };
  const tell = (x: News) => {
    setMoved(true);
    setNews(x);
  };
  /** To the thing that's missing, with a nudge. */
  const nudge = (to: string) => {
    const at = root.current?.querySelector<HTMLElement>(`[data-ask="${CSS.escape(to)}"]`);
    if (!at) return;
    const fields = [...at.querySelectorAll<HTMLInputElement>("input:enabled")];
    (fields.find((x) => x.type === "radio" || !x.value.trim()) ?? fields[0])?.focus();
    at.scrollIntoView({ block: "nearest" });
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
      at.animate([{}, { transform: "translateX(-7px)" }, { transform: "translateX(6px)" }, { transform: "translateX(-3px)" }, {}], { duration: 240, easing: "cubic-bezier(.2,.8,.2,1)" });
  };

  // Here again from the event's page with another ticket picked there: Next has kept this page as it was left, so it goes
  // to that one (next.ts turnsTo). What it last said stays: a refund can have come while this page was out of sight.
  const [wanted, setWanted] = useState(p.want);
  if (p.want !== wanted) {
    setWanted(p.want);
    if (turnsTo(p.want, wanted, { busy: busy || up, wait: !!wait })) {
      setPick(openOn(tiers, p.want));
      setCame(p.want);
      setOff(null);
      setField(false);
      setCodeSaid(null);
    }
  }

  // ---------- On screen ----------

  // For the first time or again (the phone dropped it, or Next or the browser kept it): what was on its way is over, and an
  // order still open is asked about before anything else.
  const onShow = useEffectEvent(() => {
    onTop.current = false;
    stop();
    setDone(null);
    const kept = keptOrder(me.id, e.id);
    const w: Waiting | null = kept ? { kind: kept.was ?? (kept.on.paid ? "confirming" : "checking"), on: kept.on, bill: kept.bill } : wait;
    if (w) void follow(w);
    else setUp(false);
    const was = keptCode(me.id, e.id);
    if (was && !off && !field) {
      setTakes(true);
      setCode(was);
      setField(true);
    }
  });
  const onKept = useEffectEvent(() => {
    visit.current++;
    onShow();
    reread(); // as old as when they left it
  });
  useEffect(() => {
    const first = visit.current;
    const soon = setTimeout(() => (first ? onKept() : onShow())); // so development's mount, unmount, mount is one showing
    const kept = (x: PageTransitionEvent) => x.persisted && !onTop.current && onKept(); // checkout came back with the page, and says how it ended
    window.addEventListener("pageshow", kept);
    return () => {
      clearTimeout(soon);
      window.removeEventListener("pageshow", kept);
    };
  }, []);
  useEffect(() => () => void visit.current++, []);

  // ---------- What it says ----------

  // A ticket of theirs: the one they came for or just tried, or any when there's nothing else to have
  const mine = tier || wait || up ? undefined : (tiers.find((t) => t.held && t.id === came) ?? (p.shut || tiers.every((t) => t.off) ? tiers.find((t) => t.held) : undefined));
  const money = !!news && isOver(news);
  const said = wait ? WAITS[wait.kind] : up ? BUSY : done ? null : mine && !money ? null : p.shut && !money ? null : news && newsSays(news);
  const back = news?.at === "refunded" && (news.reason === "booked" || news.reason === "cancelled") ? news.reason : null;
  const says =
    said ??
    (mine ? haveSays(mine.name, !!p.aged && !mine.team) : (p.shut ?? asks({ n, min: tier?.min ?? 1, most: tier?.team ? tier.most : most, team: !!tier?.team, one: !!tier?.one, aged: tier?.team ? null : p.aged, few })));

  // Said aloud: the title is the page's, so a screen reader only hears it change here.
  const aloud = done ? "Booked" : said ? [said.title, said.line].filter(Boolean).join(". ") : "";

  // The button is off while it's asked, so a keyboard's focus can fall to the page: once answered, it goes to the button
  // there now, or to what was said when there's none.
  useEffect(() => {
    if (busy || up || !tapped.current) return;
    tapped.current = false;
    const at = document.activeElement;
    if (at && at !== document.body && !(at as HTMLButtonElement).disabled) return;
    const to = [...(root.current?.querySelectorAll<HTMLElement>("[data-go]") ?? [])].find((x) => x.offsetParent && !(x as HTMLButtonElement).disabled) ?? root.current?.querySelector<HTMLElement>("h1");
    to?.focus();
  }, [busy, up, wait, news]);

  const event = `/event/${e.slug}`;
  const paid = tiers.some((t) => t.pricePaise > 0);
  const bill = wait?.bill ?? (back ? spent : undefined);
  const billed = bill && tiers.find((t) => t.id === bill.tierId);
  const contact = me.email ?? (me.phone && showPhone(me.phone));
  const shutOff = up || !!done;

  const ticket = wait ? (
    <Ticket e={e} n={billed ? bill!.n : 0} type={billed?.name} />
  ) : back ? (
    <Ticket e={back === "cancelled" ? { ...e, when: "Cancelled" } : e} n={billed ? bill!.n : 0} type={billed?.name} dim={back === "cancelled"} />
  ) : mine && !money ? (
    <Ticket e={e} n={mine.held!.n} type={mine.name}>
      <Ways ways={[{ label: "See your ticket", href: `/t/${mine.held!.link}`, whole: true }]} />
    </Ticket>
  ) : p.shut ? (
    <Ticket e={p.shut.when ? { ...e, when: p.shut.when } : e} dim={p.shut.dim}>
      <Ways
        ways={[
          ...(p.shut.see ? [{ label: "See it", href: `/event/${p.shut.see.slug}`, spoken: `See it, ${p.shut.see.day}` }] : p.shut.explore ? [{ label: "What else is on", href: "/explore" }] : []),
          { label: "Back to the event", href: event },
        ]}
      />
    </Ticket>
  ) : (
    <Ticket e={e} n={n} type={tier?.name} names={count > 0 ? [me.name, ...typed.slice(0, count)] : undefined} dim={up} booked={done ?? undefined}>
      {tier && !tier.one && !shutOff && <Stepper n={n} min={tier.min} most={most} what={tier.team ? "Add a teammate" : "Add a person"} onChange={step} />}
    </Ticket>
  );

  const who = (link: boolean) => (
    <section className={s.who} data-dim={up ? "" : undefined}>
      <h2 className={s.head}>Booked by</h2>
      <div className={s.person}>
        {me.name && (
          <span aria-hidden="true" className={s.disc}>
            {initials(me.name)}
          </span>
        )}
        <span className={s.name}>
          {me.name ?? "You"}
          {contact && <span>{contact}</span>}
        </span>
        {link && (
          <Link href="/account" prefetch={false} className={s.link}>
            <span>Not you?</span>
          </Link>
        )}
      </div>
    </section>
  );
  const ask = (orderId?: string) => {
    const href = askAbout(orderId);
    return (
      href && (
        <p className={s.after}>
          <a href={href} className={s.link}>
            <span>Ask about this payment</span>
          </a>
        </p>
      )
    );
  };
  const bright = `${glass.btn} ${glass.bright} ${s.pay}`;

  let parts: React.ReactNode = null;
  if (wait) {
    const x = WAITS[wait.kind];
    const button =
      wait.kind === "out" ? (
        // Sign-in then says it's about their ticket
        <Link href={login} prefetch={false} data-go="" className={`${bright} ${s.wide}`} onClick={() => sessionStorage.setItem(PAYING, payingNote(path, Date.now()))}>
          Sign in
        </Link>
      ) : (
        <button type="button" data-go="" className={bright} aria-disabled={busy || undefined} onClick={again}>
          Check again
        </button>
      );
    parts = (
      <div className={s.parts}>
        <div className={s.left}>{wait.kind !== "out" && who(false)}</div>
        {billed ? (
          <Sums name={billed.name} n={bill!.n} sum={sumOf(bill!.breakdown, bill!.n, p.fees?.feePlan)} free={false} rate={null} coupon={null} short>
            <Total words={formatPrice(bill!.breakdown.amountPaise)} label={x.under}>
              {button}
            </Total>
            {x.ask && ask(wait.on.orderId)}
          </Sums>
        ) : (
          <section aria-label="Your payment" className={s.sum}>
            <Instead words={x.under}>{button}</Instead>
            {x.ask && ask(wait.on.orderId)}
          </section>
        )}
      </div>
    );
  } else if (back) {
    const held = tiers.find((t) => t.held && (!spent || t.id === spent.tierId)) ?? tiers.find((t) => t.held);
    const button =
      back === "cancelled" ? (
        <Link href="/explore" data-go="" className={bright}>
          What else is on
        </Link>
      ) : (
        held && (
          <a href={`/t/${held.held!.link}`} data-go="" className={bright}>
            See your ticket
          </a>
        )
      );
    parts = (
      <div className={s.parts}>
        <div className={s.left}>{who(false)}</div>
        {billed ? (
          <Sums name={billed.name} n={bill!.n} sum={sumOf(bill!.breakdown, bill!.n, p.fees?.feePlan)} free={false} rate={null} coupon={null} short>
            <Instead words="Refunded">{button}</Instead>
          </Sums>
        ) : (
          <section aria-label="Your payment" className={s.sum}>
            <Instead words="Refunded">{button}</Instead>
          </section>
        )}
      </div>
    );
  } else if (mine && !money) {
    if (!p.shut && tiers.some((t) => !t.off)) parts = <div className={s.parts}><div className={s.left}><Pick title="Another ticket?" tiers={tiers} off={false} onPick={choose} /></div></div>;
  } else if (!p.shut) {
    const kinds = tiers.length > 1;
    const more = !!tier?.team || count > 0 || asked.length > 0;
    parts = (
      <div className={s.parts} data-up={up ? "" : undefined}>
        <div className={s.left} data-both={kinds && more ? "" : undefined}>
          {kinds && (
            <div className={s.kinds} data-dim={up ? "" : undefined}>
              <Pick title={tier ? ASKING : money ? "Which one now?" : null} tiers={tiers} picked={tier?.id} off={shutOff} onPick={choose} />
            </div>
          )}
          {more && (
            <div className={s.more} data-dim={up ? "" : undefined}>
              {tier?.team && <Team typed={team} off={busy || shutOff} onType={setTeam} />}
              {count > 0 && <Names count={count} typed={typed} off={busy || shutOff} onType={setTyped} />}
              {asked.length > 0 && <Asks host={p.host} asked={asked} told={told} off={busy || shutOff} onTell={setTold} />}
            </div>
          )}
          {who(!up && !tier?.one)}
        </div>
        <Sums
          name={tier?.name}
          n={n}
          sum={tier ? (free ? { full: 0, unit: 0, off: null, fee: { note: "", paise: null }, total: 0 } : sumOf(sums!, n, p.fees!.feePlan)) : null}
          free={!!free}
          short={!paid}
          rate={p.fees && paid ? (p.fees.feeIncluded ? { note: "Nothing on top", words: "Included" } : { words: feeRate(p.fees) }) : null}
          coupon={
            takes || off
              ? {
                  open: field, code, said: codeSaid, busy,
                  show: () => {
                    setMoved(true);
                    setField(true);
                    setTimeout(() => root.current?.querySelector<HTMLElement>("[data-code]")?.focus());
                  },
                  type: (to) => (setCode(to), setCodeSaid(null)),
                  apply: () => void apply(),
                  remove: () => {
                    drop();
                    setMoved(true);
                  },
                }
              : null
          }
          off={shutOff}
        >
          <Total words={total} label="Total">
            <button type="button" data-go="" className={`${bright} ${s.wide}`} disabled={!!missing || shutOff} aria-disabled={busy || undefined} aria-label={free || gratis || !tier ? undefined : `Pay ${total}`} onClick={() => void go()}>
              {free || gratis ? "Register" : "Pay"}
            </button>
          </Total>
          {missing && !up && (
            <p className={s.after}>
              <button type="button" className={s.link} onClick={() => nudge(missing.to)}>
                <span>{missing.words}</span>
              </button>
            </p>
          )}
          {(news?.at === "failed" || news?.at === "failedLate") && ask(news.orderId)}
          {tier && <Terms refunds={p.refunds} free={free || gratis} />}
        </Sums>
      </div>
    );
  } else if (news?.at === "failedLate") parts = ask(news.orderId);

  return (
    <div ref={root} className={s.book} data-moved={moved ? "" : undefined}>
      {paid && !p.shut && <Script src={CHECKOUT_JS} strategy="afterInteractive" />}
      <h1 key={says.title} tabIndex={-1} aria-label={p.shut || mine ? undefined : `${says.title.replace(/\?$/, "")}, ${e.title}`} className={s.title}>
        {says.title}
      </h1>
      <p key={says.line} data-said={!said && (mine || p.shut) ? "" : undefined} className={s.line}>
        {says.line}
      </p>
      <p role="status" className="sr-only">
        {aloud}
      </p>
      <div className={s.at}>{ticket}</div>
      {parts}
      {parts && tier && !wait && !back && !mine && !shutOff && !p.shut && (
        <Bar
          price={total}
          line={free || gratis ? `${n} ${n === 1 ? "ticket" : "tickets"}` : sums!.feeIncluded ? "Booking fee included" : `With ${formatPrice(sums!.feePaise)} booking fee`}
          label={free || gratis ? "Check and register" : "Check and pay"}
        />
      )}
    </div>
  );
}
