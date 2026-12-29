"use client";

import { type Answer, ANSWER_MAX, type EventFees, formatPrice, MAX_NAME, type PayOrder, questionsFor, TEAM_NAME_MAX } from "@orbit/contract";
import { palette } from "@orbit/tokens";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import Script from "next/script";
import { useEffect, useRef, useState } from "react";
import { Icon } from "../../../../icons";
import { barGo, BuyBar } from "../../../../(home)/detail";
import { Figures } from "../../../../(home)/figures";
import f from "../../../login/login.module.css";
import { check, fresh, order, register, verify } from "./actions";
import s from "./book.module.css";
import { ahead, onePage, review } from "./fee";
import { answersOf, answerTo, type Asked, choicesOf, namesOf, others, teamNameOf, unanswered, withAnswer } from "./names";
import { CONFIRMING, have, type Next, type Said, waitOn } from "./next";

// Book's two steps, Tickets then Review (plan F51 W27; Book boards, Take 1, 16 Dec 2026), on the step rail, with the
// order in a column beside them, or along the bottom on a phone. Review's column is a statement that adds up: the
// tickets with their maths, the booking fee with its % (fee.ts), the total, and Pay for that total. One ticket type a
// booking, as the API books: a + on another type moves the pick there. A paid pick's order is made on Continue, so
// Review shows the fee and total before Pay opens Razorpay's checkout on it; the API's word on the payment decides
// what comes next (next.ts). Free ones book on Register. Either way the ticket's own page opens, /t/<link>. When every
// type is free (W28, BookFree boards) there's no money to review: one page, no rail, and Register books at once. When
// an order ends with nothing booked (W30, BookRefunded boards), it's back to Tickets with nothing picked, the types read
// again, and the line saying what happened to the money. A type they hold reads "Already yours" (W31, BookHave boards),
// and when every type they could pick is theirs, See your ticket takes the place of the total and Continue. With the
// host's fee plan on the event (W32, `fees`), Tickets says the fee for the pick before Review, the same maths the order
// runs; without it (an API from before W32), "fee at Review". A fest that asks (`askNames`, APP18) takes the name of
// everyone else in a group under the tickets, before the order or the free booking is made. `aged`: 18+ or 21+, so one
// ticket each. A hackathon's team ticket (`team`, APP23) books a whole team, from its smallest size up, with the team's
// name typed under the tickets. What the host asks of the picked type (`questions`, EVENT18) is answered there too, once
// a booking; a needed answer missing keeps Continue off, and the line under the price names it. `refunds`: who decides a refund and until when, by a paid pick's total (EVENT21).

// `at`: the time a type's sales open, after its line in .num ("Opens Fri 11 Dec, 10 AM").
// `held`: their ticket's link, a type they hold (tiers.ts heldOf).
export type Tier = { id: string; name: string; line: string; at?: string; pricePaise: number; team: boolean; min: number; max: number; off: boolean; held?: string };
type Me = { name: string | null; email: string | null; phone: string | null };
type Rzp = { open(): void };
declare global {
  interface Window {
    Razorpay?: new (o: object) => Rzp;
  }
}

export function Book(p: { eventId: string; slug: string; title: string; tiers: Tier[]; me: Me; fees: EventFees | null; aged: boolean; askNames: boolean; questions: Asked[]; host: string; refunds: string | null }) {
  const router = useRouter();
  const path = usePathname();
  const [tiers, setTiers] = useState(p.tiers); // read again when an order ends with nothing booked (actions.ts fresh)
  const [questions, setQuestions] = useState(p.questions); // read again with them, or when the host has changed them
  const first = tiers.find((t) => !t.off);
  const [pick, setPick] = useState(first ? { id: first.id, n: first.min } : null);
  const [step, setStep] = useState<"tickets" | "review">("tickets");
  const [paying, setPaying] = useState<PayOrder | null>(null); // Review's order, for a paid pick
  const [say, setSay] = useState<{ text: Said; link?: string } | null>(null);
  const [wait, setWait] = useState<{ text: Said; orderId?: string; amountPaise?: number } | null>(null); // paid, being confirmed: Pay never opens again
  const [busy, setBusy] = useState(false);
  const [came, setCame] = useState<string>(); // the type an order that ended was for: theirs first, if it's now held
  const [typed, setTyped] = useState<string[]>([]); // names, kept through a new count, Back and a restart
  const [team, setTeam] = useState(""); // the team's name, kept the same way
  const [told, setTold] = useState<Answer[]>([]); // the answers to the host's questions, too
  const tier = tiers.find((t) => t.id === pick?.id);
  const n = pick?.n ?? 0;
  const asks = others(p.askNames, n);
  const names = namesOf(typed, asks); // null while one is missing
  const teamName = tier?.team ? teamNameOf(team) : undefined; // the same; undefined on any other ticket
  const asked = pick ? questionsFor(questions, pick.id) : [];
  const open = unanswered(asked, told);
  const missing = !names ? "Add everyone’s name" : teamName === null ? "Name your team" : open ? `Answer ${open.ask}` : null; // why Continue is off: on a phone the fields can be off screen
  const free = tier?.pricePaise === 0;
  const one = onePage(tiers);
  // Nothing left to pick but what they hold: their ticket is the main action (W31).
  const mine = step === "tickets" && !wait && tiers.every((t) => t.off) ? (tiers.find((t) => t.held && t.id === came) ?? tiers.find((t) => t.held)) : undefined;

  // What an action answered: the ticket, Review's order, a line to say, or a wait. `paid`: Razorpay said the money
  // went, so if Orbit can't be reached it's a wait (Check again), never Pay again.
  const act = async (call: () => Promise<Next>, paid = false) => {
    setBusy(true);
    setSay(null);
    let r: Next;
    try {
      r = await call();
    } catch {
      r = paid ? { wait: CONFIRMING } : { say: ["Can’t reach Orbit right now", "Try again in a minute."] };
    }
    if ("out" in r) return router.push(`/login?next=${encodeURIComponent(path)}`);
    if ("order" in r) {
      setPaying(r.order);
      setStep("review");
    } else if ("wait" in r) setWait({ text: r.wait, ...waitOn(r, wait, paying) });
    else if ("say" in r) {
      setSay({ text: r.say, link: r.link });
      if (r.back) {
        setPaying(null);
        setStep("tickets");
      }
      // That order is done (the money went back, or none was taken): the Tickets step again, nothing picked, and the
      // types read again, so one that sold out says so (a pick made meanwhile on a type now off goes).
      if (r.restart) {
        setWait(null);
        setPaying(null);
        setCame(pick?.id);
        setPick(null);
        setStep("tickets");
      }
      if (r.restart || r.reread)
        void fresh(p.slug)
          .catch(() => null)
          .then((e) => {
            if (!e) return;
            setTiers(e.tiers);
            setQuestions(e.questions);
            setPick((k) => (k && e.tiers.some((x) => x.id === k.id && !x.off) ? k : null));
          });
    }
    // A full load, not the router: Razorpay's checkout goes with this page, and the ticket's no-referrer header
    // (next.config.ts) holds from the start. Stays busy while it opens.
    else return location.assign(new URL(`/t/${r.link}`, location.origin));
    setBusy(false);
  };

  // Both off, as the fields are, while an answer is out: Review would show another pick than its order's.
  const more = (t: Tier) => setPick(pick?.id === t.id ? { id: t.id, n: Math.min(n + 1, t.max) } : { id: t.id, n: t.min });
  const less = (t: Tier) => pick?.id === t.id && setPick(n > t.min ? { id: t.id, n: n - 1 } : null);
  const back = () => {
    setStep("tickets");
    setPaying(null);
    setSay(null);
  };

  const go = () => {
    if (!pick || busy || wait || !names || teamName === null || open) return;
    const send = p.askNames ? names : undefined;
    const answers = questions.length ? answersOf(asked, told) : undefined; // [] too: an event that asks is always told
    if (step === "tickets" && !one) return free ? setStep("review") : void act(() => order(p.eventId, pick.id, pick.n, send, teamName, answers));
    if (free) return void act(() => register(p.eventId, pick.id, pick.n, send, teamName, answers));
    if (!paying) return;
    if (!window.Razorpay) return setSay({ text: ["Razorpay’s checkout hasn’t loaded", "Check your connection and try again."] });
    const o = paying;
    setBusy(true);
    setSay(null);
    const checkout = new window.Razorpay({
      key: o.keyId,
      order_id: o.orderId,
      amount: o.amountPaise,
      currency: "INR",
      name: "Orbit",
      description: p.title,
      prefill: { name: p.me.name ?? undefined, email: p.me.email ?? undefined, contact: p.me.phone ?? undefined },
      theme: { color: palette.indigo },
      handler: (r: { razorpay_payment_id: string; razorpay_signature: string }) => void act(() => verify(o.orderId, r.razorpay_payment_id, r.razorpay_signature, o.amountPaise), true),
      modal: { ondismiss: () => void act(() => check(o.orderId, true, o.amountPaise)) },
    });
    try {
      checkout.open();
    } catch {
      setBusy(false);
      setSay({ text: ["Razorpay’s checkout didn’t open", "Try again in a minute."] });
    }
  };

  // Review's statement is the order's own (fee.ts), so its total is what Razorpay is asked for; before an order, the pick.
  const picked = tier ? tier.pricePaise * n : 0;
  const { price, fee, total, unit, pct } = paying ? review(paying, n, p.fees?.feePlan) : { price: picked, fee: null, total: picked, unit: tier?.pricePaise ?? 0, pct: null };
  const count = `${n} ${n === 1 ? "ticket" : "tickets"}`;
  // Tickets' line under the pick's price, in the column and the phone bar: the count, then the fee (W32), on top with its
  // amount in .num or included; "fee at Review" without the host's plan; nothing for a free pick.
  const early = free ? null : ahead(tier?.pricePaise ?? 0, n, p.fees);
  const picks = (
    <>
      {count}
      {free ? null : !early ? " · fee at Review" : early.feeIncluded ? " · fee included" : (
        <>
          {" + "}
          <span className="num">{formatPrice(early.buyerFeePaise)}</span> fee
        </>
      )}
    </>
  );
  // Continue and Back swap the column's content, and its button is disabled while busy, so keyboard focus would fall to
  // the page: once the step changes, it goes to that step's button (on a phone that one is hidden and the bar's stays).
  const col = useRef<HTMLElement>(null);
  const shown = useRef(step);
  useEffect(() => {
    if (shown.current !== step) col.current?.querySelector("button")?.focus();
    shown.current = step;
  }, [step]);
  // Who's booking: on Review, or under the tickets on one page.
  const who = (
    <li className={s.fact}>
      <span className={s.name}>{p.me.name ?? "You"}</span>
      <span className={s.line}>
        Booking as you{p.me.email || p.me.phone ? ` · ${p.me.email ?? p.me.phone}` : ""} ·{" "}
        <Link href="/account" prefetch={false} className={s.u}>
          Not you?
        </Link>
      </span>
    </li>
  );
  // What the last try came to: above the steps on a phone (`top`), in the column from 768 up; CSS shows one of the two.
  // The column's is its first child whatever the step, so it stays the same live region (CSS draws it under Review's
  // statement, above Pay).
  const said = (className: string) => (
    <Status className={className} text={wait?.text ?? say?.text ?? (mine && have(mine.name))} link={mine ? undefined : say?.link} />
  );
  // Their ticket, a full load, so the ticket's no-referrer header (next.config.ts) holds from the start.
  const theirs = (className: string, label: string) => mine && <a href={`/t/${mine.held}`} className={`button ${className}`}>{label}</a>;
  const button = (className: string, label: React.ReactNode) =>
    wait ? (
      <button type="button" className={`button ${className}`} disabled={busy} onClick={() => wait.orderId && void act(() => check(wait.orderId!, false, wait.amountPaise), true)}>
        Check again
      </button>
    ) : (
      <button type="button" className={`button ${className}`} disabled={!pick || !!missing || busy} onClick={go}>
        {label}
      </button>
    );

  // Continue that found the type already theirs leaves focus on nothing (the pick goes, Continue turns off): it goes to
  // See your ticket once that shows, the column's or, on a phone, the bar's.
  const root = useRef<HTMLDivElement>(null);
  const had = useRef(mine?.held); // theirs on load: no focus moved
  useEffect(() => {
    const at = document.activeElement;
    if (had.current === mine?.held) return;
    had.current = mine?.held;
    if (!mine?.held || (at && at !== document.body && !(at as HTMLButtonElement).disabled)) return;
    [...(root.current?.querySelectorAll<HTMLAnchorElement>(`a[href="/t/${mine.held}"]`) ?? [])].find((a) => a.offsetParent)?.focus();
  }, [mine?.held]);

  return (
    <div ref={root} className={s.bk}>
      {!one && !free && <Script src="https://checkout.razorpay.com/v1/checkout.js" strategy="lazyOnload" />}
      {said(s.top)}
      {/* Explore's When rail as the two steps: the one you're on carries the Lilac bar. Review can go back, unless a
          payment is being confirmed. */}
      {!one && (
        <nav className={s.rail} aria-label="Booking steps">
          {step === "review" && !wait ? (
            <button type="button" className={s.step} disabled={busy} onClick={back}>
              <Step n={1} name="Tickets" />
            </button>
          ) : (
            <span className={step === "tickets" ? `${s.step} ${s.on}` : s.step} aria-current={step === "tickets" ? "step" : undefined}>
              <Step n={1} name="Tickets" />
            </span>
          )}
          <span className={step === "review" ? `${s.step} ${s.on}` : s.step} aria-current={step === "review" ? "step" : undefined}>
            <Step n={2} name="Review" />
          </span>
        </nav>
      )}

      <div className={one ? `${s.grid} ${s.flat}` : s.grid}>
        <div className={s.main}>
          {step === "tickets" ? (
            <section aria-label="Tickets">
              <ul className={s.list}>
                {tiers.map((t) => {
                  const has = pick?.id === t.id ? n : 0;
                  return (
                    <li key={t.id} className={s.tier}>
                      <div className={s.what}>
                        <span className={s.name}>{t.name}</span>
                        {t.line && (
                          <span className={s.line}>
                            {t.line}
                            {t.at && (
                              <>
                                , <span className="num">{t.at}</span>
                              </>
                            )}
                          </span>
                        )}
                      </div>
                      <span className={t.off ? `num ${s.price} ${s.mute}` : `num ${s.price}`}>
                        {formatPrice(t.pricePaise)}
                        {t.team && t.pricePaise > 0 && <span className={s.per}> a person</span>}
                      </span>
                      <div role="group" aria-label={`${t.name} tickets`} className={s.stepper}>
                        <button type="button" className={`button ${s.round}`} aria-label={`One less ${t.name}`} disabled={!has || busy || !!wait} onClick={() => less(t)}>
                          <Icon name="minus" size={18} />
                        </button>
                        <span className={has ? `num ${s.n} ${s.has}` : `num ${s.n}`} aria-live="polite">
                          {has}
                        </span>
                        <button type="button" className={`button ${s.round}`} aria-label={`One more ${t.name}`} disabled={t.off || has >= t.max || busy || !!wait} onClick={() => more(t)}>
                          <Icon name="plus" size={18} />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
              <p className={s.note}>{tier?.team || tiers.every((t) => t.team) ? "One booking is one team. Invite teammates from the Orbit app: each claims their own ticket." : p.aged ? "One ticket a person." : one && tiers.length === 1 ? "Up to 10. One QR lets everyone in." : "One ticket type a booking, up to 10. One QR lets everyone in."}</p>
              {tier?.team && (
                <div className={s.names}>
                  <label className={f.label}>
                    Team name
                    <input className={f.input} value={team} onChange={(e) => setTeam(e.target.value)} maxLength={TEAM_NAME_MAX} autoComplete="off" required readOnly={busy || !!wait} />
                  </label>
                </div>
              )}
              {asks > 0 && (
                <div role="group" aria-label="Who’s coming with you" aria-describedby="names-note" className={s.names}>
                  {Array.from({ length: asks }, (_, i) => (
                    <label key={i} className={f.label}>
                      <span>
                        Person <span className="num">{i + 2}</span>
                      </span>
                      <input
                        className={f.input}
                        value={typed[i] ?? ""}
                        onChange={(e) => setTyped(Array.from({ length: Math.max(typed.length, i + 1) }, (_, k) => (k === i ? e.target.value : (typed[k] ?? ""))))}
                        maxLength={MAX_NAME}
                        autoComplete="off"
                        required
                        readOnly={busy || !!wait}
                      />
                    </label>
                  ))}
                  <p id="names-note" className={s.line}>
                    <Figures text="The host sees these names. They’re deleted 30 days after the event." />
                  </p>
                </div>
              )}
              {asked.length > 0 && (
                <div role="group" aria-label={`${p.host}’s questions`} aria-describedby="asks-note" className={s.names}>
                  {asked.map((q) => (
                    <Ask key={q.id} q={q} answer={answerTo(q, told)} onChange={(to) => setTold((all) => withAnswer(all, q, to))} off={busy || !!wait} />
                  ))}
                  <p id="asks-note" className={s.line}>
                    <Figures text={`Only ${p.host}’s team sees this. Deleted 30 days after the event.`} />
                  </p>
                </div>
              )}
              {one && <ul className={`${s.list} ${s.who}`}>{who}</ul>}
            </section>
          ) : (
            <section aria-label="Your booking">
              <ul className={s.list}>
                <li className={s.fact}>
                  <span className={s.name}>
                    {n} {tier?.name} {n === 1 ? "ticket" : "tickets"}
                  </span>
                  <span className={s.line}>{tier?.team ? "Your QR gets you in. Each teammate claims their own ticket." : n === 1 ? "One QR gets you in" : n === 2 ? "One QR lets both of you in" : `One QR lets all ${n} of you in`}</span>
                  {asks > 0 && names && <span className={`${s.line} ${s.with}`}>With {names.join(", ")}</span>}
                  {teamName && <span className={`${s.line} ${s.with}`}>Your team: {teamName}</span>}
                </li>
                {who}
              </ul>
            </section>
          )}
        </div>

        <aside ref={col} className={`${one ? `${s.col} ${s.one}` : step === "tickets" ? `${s.col} ${s.picking}` : s.col}${mine ? ` ${s.mine}` : ""}`} aria-label="Your order">
          {said(s.said)}
          {mine ? (
            theirs(s.cta, "See your ticket")
          ) : one ? (
            <>
              <div className={pick ? `num ${s.big}` : `num ${s.big} ${s.mute}`}>Free</div>
              <p className={s.sub}>{pick ? (missing ?? count) : "Pick a ticket"}</p>
              {button(s.cta, "Register")}
              {!wait && (
                <p className={s.terms}>
                  By registering you agree to Orbit’s <Link href="/terms">Terms</Link>.
                </p>
              )}
            </>
          ) : step === "tickets" ? (
            <>
              <div className={pick ? `num ${s.big}` : `num ${s.big} ${s.mute}`}>{pick ? formatPrice(price) : "₹0"}</div>
              <p className={s.sub}>{pick ? (missing ?? picks) : "Pick a ticket"}</p>
              {button(s.cta, "Continue")}
            </>
          ) : (
            <>
              <div className={s.statement}>
                <Line label="Tickets" math={free ? undefined : `${n} × ${formatPrice(unit)}`} amount={formatPrice(price)} />
                {paying &&
                  (paying.breakdown.feeIncluded ? (
                    <Line label="Booking fee" note="Nothing on top" amount="Included" mute />
                  ) : (
                    fee !== null && <Line label="Booking fee" math={pct !== null ? `${pct}% of ${formatPrice(price)}` : undefined} amount={formatPrice(fee)} mute />
                  ))}
                <div className={s.total}>
                  <span>Total</span>
                  <span className="num">{formatPrice(total)}</span>
                </div>
              </div>
              {!free && p.refunds && (
                <p className={s.terms}>
                  <Figures text={p.refunds} />
                </p>
              )}
              {button(s.cta, free ? "Register" : <span>Pay <span className="num">{formatPrice(total)}</span></span>)}
              {!wait && (
                <p className={s.terms}>
                  {free ? "By booking you agree to Orbit’s " : "Paid through Razorpay. By paying you agree to Orbit’s "}
                  <Link href="/terms">Terms</Link>.
                </p>
              )}
            </>
          )}
        </aside>
      </div>

      <BuyBar
        region="Order total"
        price={step === "review" ? formatPrice(total) : pick ? formatPrice(price) : <span className={s.mute}>{one ? "Free" : "₹0"}</span>}
        when={step === "review" ? `Total · ${count}` : pick ? (missing ? <span className={s.why}>{missing}</span> : picks) : "Pick a ticket"}
        act={button(barGo, one || (step === "review" && free) ? "Register" : step === "tickets" ? "Continue" : "Pay")}
        {...(mine && { price: "Already yours", when: `${mine.name} ticket`, act: theirs(barGo, "See ticket") })}
      />
    </div>
  );
}

// One of the host's questions (EVENT18): a field, or its choices as pills, where the picked one again clears it. The
// choices are real radios, so arrow keys (a click too, to a browser) and screen readers work as on any. All on click: one
// picked before the page woke up is checked already, so it never changes again.
function Ask({ q, answer, onChange, off }: { q: Asked; answer: string; onChange: (to: string) => void; off: boolean }) {
  const choices = choicesOf(q);
  if (!choices)
    return (
      <label className={f.label}>
        <span className={s.ask}>{q.ask}</span>
        <input className={f.input} value={answer} onChange={(e) => onChange(e.target.value)} maxLength={ANSWER_MAX} placeholder={q.must ? undefined : "Optional"} autoComplete="off" required={q.must} readOnly={off} />
      </label>
    );
  return (
    <div role="radiogroup" aria-labelledby={`ask-${q.id}`} aria-required={q.must} className={f.label}>
      <span id={`ask-${q.id}`} className={s.ask}>
        {q.ask}
        {!q.must && <span className={s.optional}> Optional</span>}
      </span>
      <div className={s.choices}>
        {choices.map((c) => (
          <label key={c} className={`button ${s.choice}`}>
            <input type="radio" className="sr-only" name={q.id} checked={c === answer} onChange={() => {}} onClick={() => onChange(c === answer ? "" : c)} disabled={off} />
            {q.kind === "yesno" ? (c === "yes" ? "Yes" : "No") : c}
          </label>
        ))}
      </div>
    </div>
  );
}

// A step on the rail: its number in .num over its name.
const Step = ({ n, name }: { n: number; name: string }) => (
  <>
    <span className="num">{n}</span>
    <span>{name}</span>
  </>
);

// (Line and Status are the slot's hold page's too, h/[slug]/book.)
// A statement line: what, its maths (amounts, so .num) or a note under it, and the amount.
export function Line({ label, math, note, amount, mute }: { label: string; math?: string; note?: string; amount: string; mute?: boolean }) {
  return (
    <div className={mute ? `${s.row} ${s.mute}` : s.row}>
      <span>
        {label}
        {(math || note) && <span className={math ? `num ${s.math}` : s.math}>{math ?? note}</span>}
      </span>
      <span className={amount.startsWith("₹") ? `num ${s.amount}` : s.amount}>{amount}</span>
    </div>
  );
}

// The status line (W29): the bold line, the quiet one under it, and a ticket they already hold. Always in the page, so a
// screen reader hears each new line; empty, it takes no space. New words come into view if they're off screen (on a
// phone the line is above the steps, and Pay is in the bar at the bottom); the copy CSS hides has no box and stays put.
export function Status({ className, text, link }: { className: string; text?: Said; link?: string }) {
  const [bold, quiet] = typeof text === "string" ? [text] : (text ?? []);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (bold && ref.current?.offsetParent) ref.current.scrollIntoView({ block: "nearest" });
  }, [bold, quiet]);
  return (
    <div ref={ref} role="status" className={className}>
      {bold && <p className={s.bold}>{bold}</p>}
      {(quiet || link) && (
        <p className={s.quiet}>
          {quiet}
          {quiet && link && " "}
          {link && (
            <Link href={`/t/${link}`} prefetch={false} className={s.u}>
              See your ticket
            </Link>
          )}
        </p>
      )}
    </div>
  );
}
