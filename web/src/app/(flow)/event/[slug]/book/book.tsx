"use client";

import { type Answer, ANSWER_MAX, CODE_MAX, CODE_MIN, codeOf, type EventFees, formatPrice, type FreeByCoupon, MAX_NAME, type PayOrder, questionsFor, TEAM_NAME_MAX } from "@orbit/contract";
import Link from "next/link";
import { unstable_isUnrecognizedActionError, usePathname, useRouter } from "next/navigation";
import Script from "next/script";
import { useEffect, useRef, useState } from "react";
import { Icon } from "../../../../icons";
import { barGo, BuyBar } from "../../../../(home)/detail";
import { Figures } from "../../../../(home)/figures";
import { CHECKOUT_JS, openCheckout } from "../../../checkout";
import f from "../../../../(home)/account/code.module.css";
import { PAYING, payingNote } from "../../../../words";
import { check, fresh, order, other, register, verify } from "./actions";
import s from "./book.module.css";
import { ahead, onePage, review } from "./fee";
import { keepCode, keptCode } from "./kept";
import { answersOf, answerTo, type Asked, choicesOf, namesOf, others, teamNameOf, unanswered, withAnswer } from "./names";
import { codeKept, CONFIRMING, have, moves, type Next, type Opened, openOn, pickOf, RELOAD, remember, type Said, turnsTo, UNREACHED, waitOn } from "./next";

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
// `coupons` (EVENT19; Take 26): a code works on the event now, so a paid pick's Review takes one under its total. Apply
// asks for the order again with it: refused, the order and Pay stay as they were, with why under the field. The one that's
// on goes with every order asked for after it (kept.ts), and if it stops fitting, Review says why, at full price. One that
// makes the tickets free leaves nothing to pay: Register books it.

// `at`: the time a type's sales open, after its line in .num ("Opens Fri 11 Dec, 10 AM").
// `held`: their ticket's link, a type they hold (tiers.ts heldOf).
export type Tier = { id: string; name: string; line: string; at?: string; pricePaise: number; team: boolean; min: number; max: number; off: boolean; held?: string };
type Me = { id: string; name: string | null; email: string | null; phone: string | null };

export function Book(p: { eventId: string; slug: string; title: string; tiers: Tier[]; me: Me; fees: EventFees | null; aged: boolean; askNames: boolean; questions: Asked[]; coupons: boolean; host: string; refunds: string | null; want?: string }) {
  const router = useRouter();
  const path = usePathname();
  const [tiers, setTiers] = useState(p.tiers); // read again when an order ends with nothing booked (actions.ts fresh)
  const [questions, setQuestions] = useState(p.questions); // read again with them, or when the host has changed them
  const [pick, setPick] = useState(openOn(p.tiers, p.want));
  const [step, setStep] = useState<"tickets" | "review">("tickets");
  const [priced, setPriced] = useState<PayOrder | FreeByCoupon | null>(null); // Review's sums, for a paid pick
  const paying = priced && !("free" in priced) ? priced : null; // its order, none when a coupon makes it free
  const gratis = !!priced && !paying;
  const on = priced?.breakdown.coupon?.code; // the coupon on it
  const [takes, setTakes] = useState(p.coupons); // shows the field; a code that's on may hold the event's last use, so `coupons` is gone on a reload
  const [code, setCode] = useState(""); // as typed, cleaned
  const [codeSaid, setCodeSaid] = useState<string | null>(null); // why one didn't go on, or came off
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
    setCodeSaid(null);
    let r: Next;
    try {
      r = await call();
    } catch {
      r = paid ? { wait: CONFIRMING } : { say: UNREACHED };
    }
    if ("out" in r) {
      if (paid) sessionStorage.setItem(PAYING, payingNote(path, Date.now())); // sign-in then says it's about their ticket
      return router.push(`/login?next=${encodeURIComponent(path)}`);
    }
    if ("other" in r) return location.reload(); // the page has the last person's name and order: afresh, for who's here now
    const was = keptCode(p.me.id, p.eventId);
    keepCode(p.me.id, p.eventId, codeKept(r, was));
    opened.current = remember(opened.current, r);
    if ("order" in r) {
      const now = r.order.breakdown.coupon?.code;
      if (r.why) setCodeSaid(r.why);
      setCode((r.why && !now && was) || ""); // the one that came off, back in the field
      if (now) setTakes(true);
      setPriced(r.order);
      setStep("review");
    } else if ("code" in r) {
      setCodeSaid(r.code);
    } else if ("wait" in r) setWait({ text: r.wait, ...waitOn(r, wait, paying) });
    else if ("say" in r) {
      setSay({ text: r.say, link: r.link });
      const { back, reread } = moves(r, !!priced);
      if (back) {
        setPriced(null);
        setStep("tickets");
      }
      // That order is done (the money went back, or none was taken): the Tickets step again, nothing picked, and the
      // types read again, so one that sold out says so (a pick made meanwhile on a type now off goes).
      if (r.restart) {
        setWait(null);
        setCame(pick?.id);
        setPick(null);
      }
      if (reread)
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
    setPriced(null);
    setSay(null);
    setCodeSaid(null);
  };
  // Here again from the event's page with another ticket picked there: Next has kept this page as it was left, so it
  // steps back to Tickets on that one, with the types as they are now (next.ts turnsTo). What it last said stays where it
  // is: a refund can have come while this page was out of sight.
  const [wanted, setWanted] = useState(p.want);
  if (p.want !== wanted) {
    setWanted(p.want);
    if (turnsTo(p.want, wanted, { busy, wait: !!wait })) {
      setTiers(p.tiers);
      setQuestions(p.questions);
      setPick(openOn(p.tiers, p.want));
      setStep("tickets");
      setPriced(null);
      setCodeSaid(null);
    }
  }

  // `coupon`: the code that's on; "apply": the one typed; "remove": none.
  const go = (coupon?: "apply" | "remove") => {
    if (!pick || busy || wait || !names || teamName === null || open) return;
    const send = p.askNames ? names : undefined;
    const answers = questions.length ? answersOf(asked, told) : undefined; // [] too: an event that asks is always told
    // `opened` goes too, to be checked before it's replaced (API39).
    const ask = (c?: string, trying?: boolean) => void act(() => order(p.me.id, p.eventId, pick.id, pick.n, send, teamName, answers, c, trying, opened.current));
    if (coupon) {
      coded.current = true;
      return ask(coupon === "apply" ? code : undefined, true);
    }
    if (step === "tickets" && !one) return free ? setStep("review") : ask(keptCode(p.me.id, p.eventId));
    if (free || gratis) return void act(() => register(p.me.id, p.eventId, pick.id, pick.n, send, teamName, answers, on));
    if (paying) void pay(paying);
  };
  // Checkout, on Review's order, once it's known to be theirs still, and only if they haven't left Book meanwhile.
  const opened = useRef<Opened>(undefined); // the order it was last opened on, or a payOpen named; kept through Back
  const visit = useRef(0); // up by one each time Book goes off screen, even when Next keeps it
  useEffect(() => () => void visit.current++, []);
  const pay = async (o: PayOrder) => {
    setBusy(true);
    setSay(null);
    setCodeSaid(null);
    const here = visit.current;
    const no = await other(p.me.id).catch((e): Next => ({ say: unstable_isUnrecognizedActionError(e) ? RELOAD : UNREACHED }));
    if (visit.current !== here) return setBusy(false);
    if (no) return act(async () => no);
    const not = openCheckout(o, p.title, p.me, {
      paid: (r) => void act(() => verify(o.orderId, r.paymentId, r.signature, o.amountPaise), true),
      closed: () => void act(() => check(o.orderId, true, o.amountPaise)),
    });
    if (!not) return void (opened.current = { orderId: o.orderId, amountPaise: o.amountPaise, pick: pickOf(pick?.id, n, on) });
    setBusy(false);
    setSay({ text: not });
  };

  // Review's statement is the order's own (fee.ts), so its total is what Razorpay is asked for; before an order, the pick.
  const picked = tier ? tier.pricePaise * n : 0;
  const { price, full, coupon, fee, total, unit, pct } = priced ? review(priced, n, p.fees?.feePlan) : { price: picked, full: picked, coupon: null, fee: null, total: picked, unit: tier?.pricePaise ?? 0, pct: null };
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
    if (shown.current !== step) (col.current?.getElementsByClassName(s.cta)[0] as HTMLElement | undefined)?.focus();
    shown.current = step;
  }, [step]);
  // Apply and Remove take each other's place, and are off while busy: once answered, focus goes to the one there now, or
  // the field.
  const coded = useRef(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (busy || !coded.current) return;
    coded.current = false;
    box.current?.querySelector<HTMLElement>("input, button")?.focus();
  }, [busy]);
  // Why a code came off can be off screen, or under a phone's bar, when Review opens.
  const whyCode = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (codeSaid) whyCode.current?.scrollIntoView({ block: "nearest" });
  }, [codeSaid]);
  // Who's booking: on Review, or under the tickets on one page.
  const who = <Who me={p.me} as="Booking" />;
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
      <button type="button" className={`button ${className}`} disabled={!pick || !!missing || busy} onClick={() => go()}>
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
      {!one && !free && <Script src={CHECKOUT_JS} strategy="lazyOnload" />}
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
              <People count={asks} typed={typed} onType={setTyped} off={busy || !!wait} />
              <Asks host={p.host} asked={asked} told={told} onTell={setTold} off={busy || !!wait} />
              {one && <ul className={`${s.list} ${s.who}`}>{who}</ul>}
            </section>
          ) : (
            <section aria-label="Your booking">
              <ul className={s.list}>
                <li className={s.fact}>
                  <span className={s.name}>
                    {n} {tier?.name} {n === 1 ? "ticket" : "tickets"}
                  </span>
                  <span className={s.line}>{tier?.team ? "Your QR gets you in. Each teammate claims their own ticket." : letsIn(n)}</span>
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
          {/* About the code, drawn under its field; here whatever the step, so it stays the same live region. */}
          {!one && (
            <p ref={whyCode} id="code-said" role="status" className={s.codeSaid}>
              {codeSaid && <Figures text={codeSaid} />}
            </p>
          )}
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
              <Statement n={n} sums={{ price, full, coupon, fee, total, unit, pct }} included={paying ? paying.breakdown.feeIncluded : null} free={free} />
              {!free && !wait && (on || takes) && (
                <div ref={box} className={s.code}>
                  {on ? (
                    <button type="button" className="button" disabled={busy} onClick={() => go("remove")}>
                      Remove {on}
                    </button>
                  ) : (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (code.length >= CODE_MIN) go("apply");
                      }}
                    >
                      <input
                        className={f.input}
                        value={code}
                        onChange={(e) => {
                          setCode(codeOf(e.target.value).slice(0, CODE_MAX));
                          setCodeSaid(null);
                        }}
                        placeholder="Coupon code"
                        aria-label="Coupon code"
                        aria-describedby="code-said"
                        autoComplete="off"
                        autoCapitalize="characters"
                        spellCheck={false}
                        readOnly={busy}
                      />
                      <button type="submit" className="button" disabled={busy || code.length < CODE_MIN}>
                        Apply
                      </button>
                    </form>
                  )}
                </div>
              )}
              {!free && !gratis && p.refunds && (
                <p className={s.terms}>
                  <Figures text={p.refunds} />
                </p>
              )}
              {button(s.cta, free || gratis ? "Register" : <span>Pay <span className="num">{formatPrice(total)}</span></span>)}
              {!wait && (
                <p className={s.terms}>
                  {free || gratis ? "By booking you agree to Orbit’s " : "Paid through Razorpay. By paying you agree to Orbit’s "}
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
        act={button(barGo, one || (step === "review" && (free || gratis)) ? "Register" : step === "tickets" ? "Continue" : "Pay")}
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

// (Line and Status are the slot's hold page's too, h/[slug]/book; Status and the five after it the door's page's, door/[link].)
// A statement line: what, its maths (amounts, so .num) or a note under it, and the amount.
export function Line({ label, math, note, amount, mute }: { label: string; math?: string; note?: React.ReactNode; amount: string; mute?: boolean }) {
  return (
    <div className={mute ? `${s.row} ${s.mute}` : s.row}>
      <span>
        {label}
        {(math || note) && <span className={math ? `num ${s.math}` : s.math}>{math ?? note}</span>}
      </span>
      <span className={amount.includes("₹") ? `num ${s.amount}` : s.amount}>{amount}</span>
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

/** What a ticket for `n` does at the door. */
export const letsIn = (n: number) => (n === 1 ? "One QR gets you in" : n === 2 ? "One QR lets both of you in" : `One QR lets all ${n} of you in`);

/** Who's booking, or paying (`as`), and the way out when it isn't them. */
export const Who = ({ me, as }: { me: Pick<Me, "name" | "email" | "phone">; as: "Booking" | "Paying" }) => (
  <li className={s.fact}>
    <span className={s.name}>{me.name ?? "You"}</span>
    <span className={s.line}>
      {as} as you{me.email || me.phone ? ` · ${me.email ?? me.phone}` : ""} ·{" "}
      <Link href="/account" prefetch={false} className={s.u}>
        Not you?
      </Link>
    </span>
  </li>
);

/** A field for each of the `count` others in a fest's group (APP18); nothing when none are asked for. */
export const People = ({ count, typed, onType, off }: { count: number; typed: string[]; onType: (to: string[]) => void; off: boolean }) =>
  count > 0 && (
    <div role="group" aria-label="Who’s coming with you" aria-describedby="names-note" className={s.names}>
      {Array.from({ length: count }, (_, i) => (
        <label key={i} className={f.label}>
          <span>
            Person <span className="num">{i + 2}</span>
          </span>
          <input
            className={f.input}
            value={typed[i] ?? ""}
            onChange={(e) => onType(Array.from({ length: Math.max(typed.length, i + 1) }, (_, k) => (k === i ? e.target.value : (typed[k] ?? ""))))}
            maxLength={MAX_NAME}
            autoComplete="off"
            required
            readOnly={off}
          />
        </label>
      ))}
      <p id="names-note" className={s.line}>
        <Figures text="The host sees these names. They’re deleted 30 days after the event." />
      </p>
    </div>
  );

/** The host's questions (EVENT18); nothing when there are none. */
export const Asks = ({ host, asked, told, onTell, off }: { host: string; asked: Asked[]; told: Answer[]; onTell: (to: (all: Answer[]) => Answer[]) => void; off: boolean }) =>
  asked.length > 0 && (
    <div role="group" aria-label={`${host}’s questions`} aria-describedby="asks-note" className={s.names}>
      {asked.map((q) => (
        <Ask key={q.id} q={q} answer={answerTo(q, told)} onChange={(to) => onTell((all) => withAnswer(all, q, to))} off={off} />
      ))}
      <p id="asks-note" className={s.line}>
        <Figures text={`Only ${host}’s team sees this. Deleted 30 days after the event.`} />
      </p>
    </div>
  );

/** The sums that add up (fee.ts review): the tickets, a coupon, the fee, the total. `included`: whether the fee is in the
 * price; null leaves its line out, as nothing's being paid. */
export const Statement = ({ n, sums, included, free = false }: { n: number; sums: ReturnType<typeof review>; included: boolean | null; free?: boolean }) => (
  <div className={s.statement}>
    <Line label="Tickets" math={free ? undefined : `${n} × ${formatPrice(sums.unit)}`} amount={formatPrice(sums.full)} />
    {sums.coupon && <Line label={sums.coupon.code} note={sums.coupon.math && <Figures text={sums.coupon.math} />} amount={`− ${formatPrice(sums.coupon.offPaise)}`} />}
    {included !== null &&
      (included ? (
        <Line label="Booking fee" note="Nothing on top" amount="Included" mute />
      ) : (
        sums.fee !== null && <Line label="Booking fee" math={sums.pct !== null ? `${sums.pct}% of ${formatPrice(sums.price)}` : undefined} amount={formatPrice(sums.fee)} mute />
      ))}
    <div className={s.total} aria-live="polite">
      <span>Total</span>
      <span className="num">{formatPrice(sums.total)}</span>
    </div>
  </div>
);
