"use client";

import { formatPrice, type PayOrder } from "@orbit/contract";
import { palette } from "@orbit/tokens";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import Script from "next/script";
import { useState } from "react";
import ev from "../../../../(site)/event/[slug]/event.module.css";
import seg from "../../../../(site)/explore/explore.module.css";
import { check, order, register, verify } from "./actions";
import s from "./book.module.css";
import { CONFIRMING, type Next } from "./next";

// Book's two steps, Tickets then Review (the artboard's Details step has nothing to ask yet: no host questions in the
// API), with the order beside them, or along the bottom on a phone. One ticket type a booking, as the API books: a + on
// another type moves the pick there. A paid pick's order is made on Continue, so Review shows the fee and total before
// Pay opens Razorpay's checkout on it; the API's word on the payment decides what comes next (next.ts). Free ones book
// on Register. Either way the ticket's own page opens, /t/<link>.

export type Tier = { id: string; name: string; line: string; pricePaise: number; max: number; off: boolean };
type Me = { name: string | null; email: string | null; phone: string | null };
type Rzp = { open(): void };
declare global {
  interface Window {
    Razorpay?: new (o: object) => Rzp;
  }
}

export function Book(p: { eventId: string; title: string; when: string; where: string; tiers: Tier[]; me: Me; head: React.ReactNode }) {
  const router = useRouter();
  const path = usePathname();
  const first = p.tiers.find((t) => !t.off);
  const [pick, setPick] = useState(first ? { id: first.id, n: 1 } : null);
  const [step, setStep] = useState<"tickets" | "review">("tickets");
  const [paying, setPaying] = useState<PayOrder | null>(null); // Review's order, for a paid pick
  const [say, setSay] = useState<{ text: string; link?: string } | null>(null);
  const [wait, setWait] = useState<{ text: string; orderId?: string } | null>(null); // paid, being confirmed: Pay never opens again
  const [busy, setBusy] = useState(false);
  const tier = p.tiers.find((t) => t.id === pick?.id);
  const n = pick?.n ?? 0;
  const free = tier?.pricePaise === 0;

  // What an action answered: the ticket, Review's order, a line to say, or a wait. `paid`: Razorpay said the money
  // went, so if Orbit can't be reached it's a wait (Check again), never Pay again.
  const act = async (call: () => Promise<Next>, paid = false) => {
    setBusy(true);
    setSay(null);
    let r: Next;
    try {
      r = await call();
    } catch {
      r = paid ? { wait: CONFIRMING } : { say: "Can’t reach Orbit right now. Try again in a minute." };
    }
    if ("out" in r) return router.push(`/login?next=${encodeURIComponent(path)}`);
    if ("order" in r) {
      setPaying(r.order);
      setStep("review");
    } else if ("wait" in r) setWait({ text: r.wait, orderId: r.orderId ?? paying?.orderId });
    else if ("say" in r) {
      setSay({ text: r.say, link: r.link });
      // That order is done (the money went back, or none was taken): the Tickets step again, for a new pick.
      if (r.restart) {
        setWait(null);
        setPaying(null);
        setStep("tickets");
      }
    }
    // A full load, not the router: Razorpay's checkout goes with this page, and the ticket's no-referrer header
    // (next.config.ts) holds from the start. Stays busy while it opens.
    else return location.assign(new URL(`/t/${r.link}`, location.origin));
    setBusy(false);
  };

  const more = (t: Tier) => setPick(pick?.id === t.id ? { id: t.id, n: Math.min(n + 1, t.max) } : { id: t.id, n: 1 });
  const less = (t: Tier) => pick?.id === t.id && setPick(n > 1 ? { id: t.id, n: n - 1 } : null);
  const back = () => {
    setStep("tickets");
    setPaying(null);
    setSay(null);
  };

  const go = () => {
    if (!pick || busy || wait) return;
    if (step === "tickets") return free ? setStep("review") : void act(() => order(p.eventId, pick.id, pick.n));
    if (free) return void act(() => register(p.eventId, pick.id, pick.n));
    if (!paying) return;
    if (!window.Razorpay) return setSay({ text: "Razorpay’s checkout hasn’t loaded. Check your connection and try again." });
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
      theme: { color: palette.sage },
      handler: (r: { razorpay_payment_id: string; razorpay_signature: string }) => void act(() => verify(o.orderId, r.razorpay_payment_id, r.razorpay_signature), true),
      modal: { ondismiss: () => void act(() => check(o.orderId, true)) },
    });
    try {
      checkout.open();
    } catch {
      setBusy(false);
      setSay({ text: "Razorpay’s checkout didn’t open. Try again in a minute." });
    }
  };

  const price = paying?.breakdown.pricePaise ?? (tier ? tier.pricePaise * n : 0);
  const fee = paying && paying.breakdown.feePaise > 0 ? paying.breakdown.feePaise : null;
  const total = paying?.amountPaise ?? price;
  const cta = step === "tickets" ? "Continue" : free ? "Register" : `Pay ${formatPrice(total)}`;
  const count = `${n} ${n === 1 ? "ticket" : "tickets"}`;
  const feeLine = free ? "" : paying ? (paying.breakdown.feeIncluded ? " · fee included" : "") : " · fee at Review";
  const button = (className: string) =>
    wait ? (
      <button type="button" className={`button ${className}`} disabled={busy} onClick={() => wait.orderId && void act(() => check(wait.orderId!, false), true)}>
        Check again
      </button>
    ) : (
      <button type="button" className={`button ${className}`} disabled={!pick || busy} onClick={go}>
        {cta}
      </button>
    );

  return (
    <div className={s.bk}>
      {!free && <Script src="https://checkout.razorpay.com/v1/checkout.js" strategy="lazyOnload" />}
      <div className={s.main}>
        {p.head}
        <nav className={`${seg.seg} ${s.steps}`} aria-label="Booking steps">
          <button type="button" className={`${seg.chip} ${step === "tickets" ? seg.on : ""}`} aria-current={step === "tickets" ? "step" : undefined} disabled={step === "tickets" || busy || !!wait} onClick={back}>
            Tickets
          </button>
          <span className={`${seg.chip} ${step === "review" ? seg.on : ""}`} aria-current={step === "review" ? "step" : undefined}>
            Review
          </span>
        </nav>

        {step === "tickets" ? (
          <section className={`${s.section} ${s.tickets}`}>
            <h2>Tickets</h2>
            {p.tiers.map((t) => {
              const has = pick?.id === t.id ? n : 0;
              return (
                <div key={t.id} className={s.tier}>
                  <span className={ev.fact}>
                    <span className={ev.value}>{t.name}</span>
                    {t.line && <span className={ev.label}>{t.line}</span>}
                  </span>
                  <span className={s.price}>{formatPrice(t.pricePaise)}</span>
                  <span className={s.stepper}>
                    <button type="button" className={`button ${s.round}`} aria-label={`One less ${t.name}`} disabled={!has} onClick={() => less(t)}>
                      −
                    </button>
                    <span className={s.n} aria-live="polite">
                      {has}
                    </span>
                    <button type="button" className={`button ${s.round}`} aria-label={`One more ${t.name}`} disabled={t.off || has >= t.max} onClick={() => more(t)}>
                      +
                    </button>
                  </span>
                </div>
              );
            })}
            <p className={s.small}>One ticket type a booking, up to 10. One QR lets everyone in.</p>
          </section>
        ) : (
          <section className={s.section}>
            <h2>Your booking</h2>
            <Fact value={`${n} ${tier?.name} ${n === 1 ? "ticket" : "tickets"}`} label={n === 1 ? "One QR gets you in" : n === 2 ? "One QR lets both of you in" : `One QR lets all ${n} of you in`} />
            <Fact value={p.when} label={p.where} />
            <span className={ev.fact}>
              <span className={ev.value}>{p.me.name ?? "You"}</span>
              <span className={ev.label}>
                Booking as you{p.me.email || p.me.phone ? ` · ${p.me.email ?? p.me.phone}` : ""} ·{" "}
                <Link href="/account" prefetch={false} className={s.u}>
                  Not you?
                </Link>
              </span>
            </span>
            <div className={s.notes}>
              {free ? (
                <p>
                  By booking you agree to Orbit’s{" "}
                  <Link href="/terms" className={s.u}>
                    Terms
                  </Link>
                  .
                </p>
              ) : (
                <p>
                  Payments go through Razorpay. By paying you agree to Orbit’s{" "}
                  <Link href="/terms" className={s.u}>
                    Terms
                  </Link>
                  .
                </p>
              )}
            </div>
          </section>
        )}
        {(say || wait) && (
          <p role="status" className={s.say}>
            {wait?.text ?? say?.text}
            {say?.link && (
              <>
                {" "}
                <Link href={`/t/${say.link}`} prefetch={false} className={s.u}>
                  See your ticket
                </Link>
              </>
            )}
          </p>
        )}
      </div>

      <aside className={s.sum} aria-label="Your order">
        {tier && (
          <div className={s.line}>
            <span>
              {tier.name} × {n}
            </span>
            <span>{formatPrice(price)}</span>
          </div>
        )}
        {fee !== null && (
          <div className={`${s.line} ${s.dim}`}>
            <span>Booking fee</span>
            <span>{formatPrice(fee)}</span>
          </div>
        )}
        <div className={s.total}>
          <span>Total</span>
          <span>{formatPrice(total)}</span>
        </div>
        {!free && !paying && <p className={s.small}>Any booking fee shows at Review, before you pay</p>}
        {button(s.cta)}
        {!free && <p className={s.small}>Your ticket opens here once you’ve paid</p>}
      </aside>

      <div className={s.buy} role="region" aria-label="Order total">
        <span className={ev.fact}>
          <span className={s.buyTotal}>{formatPrice(total)}</span>
          <span className={s.buyLine}>{pick ? `${count}${feeLine}` : "Pick your tickets"}</span>
        </span>
        {button(s.buyCta)}
      </div>
    </div>
  );
}

function Fact({ value, label }: { value: string; label: string }) {
  return (
    <span className={ev.fact}>
      <span className={ev.value}>{value}</span>
      <span className={ev.label}>{label}</span>
    </span>
  );
}
