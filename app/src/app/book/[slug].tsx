// Booking an event (owner, 19 Nov 2026: "Booking screens"; Booking doc), from the event page's Book ticket, Register or
// Join waitlist. One sheet, its steps in a capsule under the title (owner approved Take 4 of the detail pages mockup,
// https://claude.ai/artifact/5dDmrmZ6soDjoe8kro1xAq):
// - Tickets: each ticket type with how many (Booking 17: sold-out types say so), one type per booking, up to its
//   per-person limit and the seats left.
// - Names, only at a fest that asks (`askNames`, APP18) and for more than one: a name for everyone but you, all at once.
// - Questions, only where the picked type is asked any (EVENT18): one that needs an answer keeps Review off.
// - Review: what you're getting, who's coming and the total. Paying, the way you pay sits on the bar's left as in
//   Unifesto's pay bar (owner: "move paywith to cta, check unifesto app for ref"): a tap changes it, and the button says Pay.
// - Sold out with a waitlist: Join the waitlist, for how many, with no prices (Booking 17); on it, how many and Leave
//   waitlist (Waitlist below, src/waitlist.ts; plan NB26).
// The rules and notes are Orbit's bubbles, and what a tap can't do yet Orbit says in the sheet, not in an alert.
// It books for real (the API's, P10.1), then its ticket opens. A free type registers; a paid one (X3) gets its order from
// the API on Review, so the server's price, fee and total show before Pay (a failed request is made again by Pay),
// Razorpay's checkout opens on it (the native SDK, so UPI apps open from Orbit) on the way you picked, and the API confirms
// it; what each answer does is paidNext/orderNext (src/pay.ts).
// A host's coupon (EVENT19) goes on at Review: Apply asks for the order again with the code. A refused one leaves the order
// there as it was, and one that makes the tickets free is booked with no payment. One that stops fitting comes off, with why.
// 18+ and 21+ events are one ticket each; a 21+ one has nothing to pick for someone under 21 (APP17).
// A hackathon's team ticket (APP23) books a whole team: from its smallest size up, at 18+ and 21+ too, with the team's name
// typed under the types. Teammates claim their seats from the ticket.
import { type Answer, formatPrice, hiddenFrom, type PublicEvent, questionsFor, refundLine, tooYoungSays } from '@orbit/contract';
import { type Href, router, useLocalSearchParams } from 'expo-router';
import { type ComponentRef, type RefObject, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';

import { BookBar } from '../../bookBar';
import { answered, answersOf, cleanNames, fixAt, held, liveTiers, nameSlots, namesReady, stepTo, teamLine, teamNameOf } from '../../booking';
import { CodeField } from '../../codeField';
import { FactCard, MoneyLine } from '../../fact';
import { type Event, eventsApi, toEvent } from '../../events';
import { useLoad } from '../../load';
import { bookRefused, checkAfter, checkFirst, checkoutCancelled, codeOf, codeReady, couponMath, feeMath, feeSays, firstNext, type Opened, orderNext, PAY_SAYS, type PayDone, paidNext, payLabel, paymentsApi, payReady, prefillOf, type Priced, RAZORPAY_KEY, remember, replaceNext } from '../../pay';
import { NameFields } from '../../nameFields';
import { QuestionFields } from '../../questionFields';
import { openCheckout, razorpay } from '../../checkout';
import { PayMark } from '../../payChoices';
import { Stepper, Steps } from '../../pickers';
import { Failed, Figures, NotFound, Sheet, SheetSays, Waiting } from '../../rows';
import { api, loadTickets, meNow, needsAccount, ticketsChanged, usePayWith, useSession } from '../../session';
import { eventStatus } from '../../status';
import { ticketsApi } from '../../tickets';
import { color, figures, font, space } from '../../theme';
import { leastWanted, mostWanted, movedOn, type Spot, spotAfter, spotIn, spotOf, waitlistApi } from '../../waitlist';

type Step = 'pick' | 'names' | 'questions' | 'review';
const UNREAD = 'Couldn’t check whether you’re on the waitlist.';

// The API's event (an old slug too).
export default function Book() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const page = useLoad(`book|${slug}`, () => eventsApi(api).event(slug));
  if (page.data) return <Booking e={toEvent(page.data)} live={page.data} now={Date.now()} reload={page.reload} />;
  return page.status === 404 ? <NotFound what="event" /> : page.error ? <Failed message={page.error.message} retry={page.reload} /> : <Waiting />;
}

// `reload` reads the event again, after the API refused a booking on what this sheet showed.
function Booking({ e, live, now, reload }: { e: Event; live: PublicEvent; now: number; reload: () => void }) {
  const me = useSession()?.me;
  const tiers = liveTiers(live.tiers, now, live.minAge);
  const [qty, setQty] = useState<number[]>(() => {
    const first = tiers.findIndex((t) => !t.off);
    return tiers.map((_, i) => (i === first ? held(1, tiers[i]!) : 0));
  });
  const [stepped, setStep] = useState<Step>('pick');
  const [typed, setTyped] = useState<(string | undefined)[]>([]); // every name typed, kept when the count changes or a booking is refused
  const [teamTyped, setTeamTyped] = useState(''); // kept the same way
  const [told, setTold] = useState<Answer[]>([]); // every answer to the host's questions, too
  const [said, setSaid] = useState<string>();
  const pay = usePayWith(); // the way you usually pay (Account › Payment methods), changed from the bar
  const [bar, setBar] = useState(140);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const [sending, setSending] = useState(false); // draws the bar's button as off
  const [order, setOrder] = useState<{ key: string; who?: string; o: Priced }>(); // a paid type's last order, for the pick and coupon it was made for, and whose it is
  const [code, setCode] = useState<string>(); // the coupon that's on, kept when the pick changes
  const [codeTyped, setCodeTyped] = useState('');
  const [codeSaid, setCodeSaid] = useState<string>(); // why a code didn't go on, or came off
  const ours = useRef(new Set<string>()); // orders this sheet made: reused without "You're already paying"
  const opened = useRef<Opened>(undefined); // the last order money may be on its way on
  const [confirming, setConfirming] = useState(false); // paid, Razorpay still confirming: the bar goes to the tickets
  const sendingNow = useRef(false); // the guard itself: a second tap in the same frame sees it at once
  const open = useRef(true); // the sheet's still up: a late answer after it closes asks and says nothing
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);
  const totalLine = useRef<ComponentRef<typeof View>>(null);
  const toTotal = useRef(false); // Apply or Remove was tapped, and is gone from Review: a screen reader goes to the total
  useEffect(() => {
    if (!order || !toTotal.current) return;
    toTotal.current = false;
    if (totalLine.current) AccessibilityInfo.sendAccessibilityEvent(totalLine.current, 'focus');
  }, [order]);
  const [ordering, setOrdering] = useState(false); // Review's order is being asked for: draws the steps and Pay as off
  const orderingNow = useRef(false); // the guard itself
  // The event read again (after a refusal): each pick held to what its type takes now, so the stepper matches the
  // server. Same tiers by index, as liveTiers keeps the API's order.
  useEffect(() => {
    setQty((q) => tiers.map((t, i) => held(q[i] ?? 0, t)));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `tiers` is drawn from `live`
  }, [live]);

  const lines = tiers.map((t, i) => ({ name: t.name, count: qty[i]!, pricePaise: t.pricePaise })).filter((l) => l.count > 0);
  const count = lines.reduce((n, l) => n + l.count, 0);
  const total = lines.reduce((n, l) => n + l.count * l.pricePaise, 0);
  // A booking is one type: free when that type is (or, nothing picked yet, when every type is).
  const free = count > 0 ? total === 0 : tiers.every((t) => t.pricePaise === 0);
  // The people you're bringing, only where the event asks: `names` is what's sent, nothing at any other event.
  const asks = !!live.askNames && count > 1;
  const slots = nameSlots(typed, count);
  const names = asks ? cleanNames(slots) : undefined;
  // A team ticket's name, sent with nothing else.
  const at = qty.findIndex((q) => q > 0);
  const team = !!tiers[at]?.team;
  const teamName = team ? teamNameOf(teamTyped) : undefined;
  const named = (!asks || namesReady(slots)) && (!team || !!teamName);
  // What the host asks of this ticket type. An event that asks is always told, [] too; one that doesn't, never.
  const asked = tiers[at] ? questionsFor(live.questions ?? [], tiers[at]!.id) : [];
  const answers = live.questions?.length ? answersOf(asked, told) : undefined;
  const step = stepped === 'questions' && !asked.length ? 'pick' : stepped; // the host stopped asking
  // A paid pick on Review: its order, made once per pick (the same pick again reuses it). Its names, or its
  // team's, and its answers are part of the pick: a changed one asks again, for the same order with them as they are now.
  const keyWith = (coupon?: string) => JSON.stringify([tiers[at]?.id, qty[at], names, teamName, answers, coupon]);
  const pickWith = (coupon?: string) => JSON.stringify([tiers[at]?.id, qty[at], coupon]); // what /pay gives one order for, whatever the names
  const orderKey = !free && step === 'review' && tiers[at] ? keyWith(code) : null;
  const ready = me && order?.who === me.id && order.key === orderKey ? order.o : undefined;
  const gratis = !!ready && 'free' in ready; // the coupon made it free: booked, not paid for
  const full = ready && (ready.breakdown.fullPaise ?? ready.breakdown.pricePaise); // the tickets, before a coupon
  // A paid event with nothing picked shows ₹0, not Free.
  const price = ready ? formatPrice(ready.breakdown.amountPaise) : !free && total === 0 ? '₹0' : formatPrice(total);
  const note = <><Text style={styles.num}>{count}</Text> {count === 1 ? 'ticket' : 'tickets'}</>;
  // Orbit answers in the sheet, at the bottom, scrolled to, and spoken to screen readers (focus stays on the bar).
  const say = (text: string) => {
    if (!open.current) return;
    setSaid(text);
    AccessibilityInfo.announceForAccessibility(text);
    requestAnimationFrame(() => scroll.current?.scrollToEnd());
  };
  // About the coupon: under its field, and spoken.
  const sayCode = (text: string) => {
    if (!open.current) return;
    setCodeSaid(text);
    AccessibilityInfo.announceForAccessibility(text);
  };
  const go = (s: Step) => {
    // Paid: the pick stays what was paid for. And while an order or a booking is out: a pick, a name or an answer changed
    // under it could be paid for as it was.
    if (confirming || orderingNow.current || sendingNow.current) return;
    setSaid(undefined);
    setCodeSaid(undefined);
    setStep(s);
  };
  const refunds = free || gratis ? null : refundLine(live, live.host.name, now); // EVENT21: who decides a refund, said before paying
  const fix = (error: string) => setStep(fixAt(error, asked, answers, !!names || !!teamName));
  // The API's refusal, in its words; seats or the sales window changed since this sheet read the event, so it's read
  // again and the pick shown, where the stepper now matches and a name can be changed. Paying off on the server keeps
  // today's line.
  const refused = (r: { status: number; error: { error: string; message: string } }) => {
    if (r.status === 503 && r.error.error === 'paymentsOff') return say(PAY_SAYS.off);
    if (r.status === 409 || r.error.error === 'notAllowed' || r.error.error === 'free') {
      reload();
      fix(r.error.error);
    }
    say(r.error.message);
  };

  // Paying's next step (src/pay.ts): the ticket, confirming (the bar goes to the tickets, checkout never reopens), money
  // back with why, the event read again, or a line and Pay again.
  const act = (n: PayDone) => {
    if (n.next === 'ticket') {
      void loadTickets();
      router.dismiss();
      router.push(`/ticket/${n.bookingId}`);
      return;
    }
    if (n.next === 'confirming') {
      void loadTickets();
      setConfirming(true);
    }
    if (n.next === 'refunded') {
      opened.current = undefined; // done
      setOrder(undefined);
      reload();
      setStep('pick'); // what was picked may be gone, and Review with nothing picked has nothing to pay
    }
    if (n.next === 'reread') {
      reload();
      fix(n.error);
    }
    say(n.say);
  };
  // The pick's order from the API, kept for Review's lines and Pay. One this sheet made never says "already paying"; one
  // from before is said once and then used. A refusal is said and Pay asks again.
  // One at a time, and Review stays up until it's answered (go).
  // `coupon` goes with it. `by` Apply: it was just typed, so the order without it stays until this one is in.
  // Another pick, Apply and Remove replace the order, so one checkout was opened on is checked first (checkFirst), and while it
  // may still be paid, nothing new is made. The same pick again gets its own order back; if it's another, the old one is
  // checked before that one shows (checkAfter).
  const getOrder = async (coupon: string | undefined, by?: 'apply' | 'remove'): Promise<void> => {
    if (orderingNow.current || !open.current) return;
    const trying = by === 'apply';
    const who = meNow();
    orderingNow.current = true;
    setOrdering(true);
    let r;
    try {
      const was = opened.current;
      let clear = false; // read, with nothing taken on it
      if (checkFirst(was, pickWith(coupon), who)) {
        const instead = firstNext(was, await paymentsApi(api).status(was.orderId));
        if (!open.current) return;
        if (instead && instead !== 'ask') return act(instead);
        clear = !instead;
      }
      if (by === 'remove') setCode(undefined);
      if (!trying) setOrder(undefined); // the last pick's: gone before the server takes this one's names
      r = await paymentsApi(api).order(live.id, tiers[at]!.id, qty[at]!, names, teamName, answers, coupon);
      if (r.ok && checkAfter(was, clear, r.data, who)) {
        const instead = replaceNext(await paymentsApi(api).status(was.orderId));
        if (!open.current) return;
        if (instead) {
          if (!('free' in r.data) && !r.data.already) ours.current.add(r.data.orderId); // made, not shown: the next ask gets it back
          setOrder(undefined);
          return act(instead);
        }
      }
    } finally {
      orderingNow.current = false;
      setOrdering(false);
    }
    if (!open.current) return;
    opened.current = remember(opened.current, r, ours.current, pickWith(coupon), who);
    const got = orderNext(r, ours.current, trying);
    if (got.next === 'kept') return sayCode(got.say);
    if (got.next === 'code') return codeOff(coupon, got.say);
    if (got.next !== 'open' && got.next !== 'already') {
      setOrder(undefined);
      return act(got);
    }
    toTotal.current = !!by;
    setOrder({ key: keyWith(coupon), who, o: got.order });
    if (trying) {
      setCode(coupon);
      setCodeTyped('');
    }
    if (!('free' in got.order)) ours.current.add(got.order.orderId);
    if (got.next === 'already') say(got.say);
    // The new total, after anything still being said; a screen reader sent to it (toTotal) reads it there.
    const news = trying ? `${coupon} applied` : !by && (live.coupons || coupon) ? `Total ${formatPrice(got.order.breakdown.amountPaise)}` : undefined;
    if (news) AccessibilityInfo.announceForAccessibilityWithOptions(news, { queue: true });
  };
  // The coupon doesn't fit any more: off, back in its field with why, and the order at full price.
  const codeOff = (coupon: string | undefined, why: string): Promise<void> => {
    setCode(undefined);
    setCodeTyped(coupon ?? '');
    sayCode(why);
    return getOrder(undefined);
  };

  // Review's order. A hook, so above the waitlist's early return.
  useEffect(() => {
    if (!orderKey || !me || ready) return;
    void getOrder(code);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `orderKey` says when
  }, [orderKey]);

  // Over, cancelled or closed (a seat's alert tapped late, or a refusal that read it again): why, and no tickets to pick.
  // Never in the middle of a payment.
  const status = eventStatus(e, now);
  if (step === 'pick' && !sending && !confirming && ['cancelled', 'ended', 'closed'].includes(status.kind)) {
    return (
      <Sheet title={status.label} note={<>{e.title} · <Text style={styles.num}>{e.when}</Text></>} full>
        <SheetSays text={said ?? 'There’s nothing to book here any more.'} />
      </Sheet>
    );
  }
  // Under 21 at a 21+ event, signed in here or before: the API refuses their booking and their waitlist spot too.
  if (hiddenFrom(e, me, now) && !sending && !confirming) {
    return (
      <Sheet title={free ? 'Register' : 'Tickets'} note={<>{e.title} · <Text style={styles.num}>{e.when}</Text></>} full>
        <SheetSays text={tooYoungSays(21)} />
      </Sheet>
    );
  }
  if (status.kind === 'waitlist') return <Waitlist e={e} live={live} now={now} free={free} reload={reload} said={said} setSaid={setSaid} say={say} scroll={scroll} />;

  const stay = confirming || ordering || sending; // as go has it
  const steps = [
    { key: 'pick' as Step, label: free ? 'Register' : 'Tickets', ready: !stay },
    ...(asks ? [{ key: 'names' as Step, label: 'Names', ready: !stay }] : []),
    ...(asked.length ? [{ key: 'questions' as Step, label: 'Questions', ready: !stay && count > 0 && named }] : []),
    { key: 'review' as Step, label: 'Review', ready: count > 0 && named && answered(asked, told) },
  ];
  const next = steps[steps.findIndex((s) => s.key === step) + 1]; // the bar's, none on Review
  // The one type picked, booked through the API (signed out, the sign-in sheet first, keeping the pick),
  // then its ticket opens in place of this sheet. A refusal is said in the sheet in the API's words.
  // One a coupon made free goes the same way, with its code; if the code can't do that now, Review shows what it costs.
  const register = () => {
    const i = qty.findIndex((q) => q > 0);
    const t = tiers[i];
    if (!t || sendingNow.current || orderingNow.current) return;
    const n = qty[i]!;
    const coupon = gratis ? code : undefined;
    needsAccount(async () => {
      if (sendingNow.current) return;
      sendingNow.current = true;
      setSending(true);
      const r = await ticketsApi(api).book(live.id, t.id, n, names, teamName, answers, coupon);
      sendingNow.current = false;
      setSending(false);
      if (!r.ok) {
        const then = bookRefused(r.error.error, coupon);
        if (then === 'other') return refused(r);
        if (then === 'off') return void codeOff(coupon, r.error.message);
        sayCode(r.error.message);
        return void getOrder(coupon);
      }
      ticketsChanged(r.data);
      router.dismiss();
      router.push(`/ticket/${r.data.id}`);
    });
  };
  // Pay: Razorpay's checkout on the order Review shows (none yet: it's asked for again, to show before paying), then
  // the API's word: verify when checkout says paid, the order's status when it closed without (closed, or failed).
  // Not while an order is out: a code being applied leaves the last one on Review, about to be replaced.
  const checkout = () => {
    if (!orderKey || sendingNow.current || orderingNow.current) return;
    const key = orderKey;
    needsAccount(async () => {
      if (sendingNow.current || orderingNow.current) return;
      const rp = razorpay();
      if (!rp) return say(PAY_SAYS.off);
      sendingNow.current = true;
      setSending(true);
      try {
        const o = order?.key === key && order.who === meNow() ? order.o : undefined; // whoever just signed in may not be who it was made for
        if (!o || 'free' in o) return void (await getOrder(code));
        opened.current = { orderId: o.orderId, pick: pickWith(code), who: order?.who };
        let paid;
        let closed: 'dismissed' | 'failed' | undefined;
        try {
          paid = await openCheckout(rp, {
            key: o.keyId || RAZORPAY_KEY,
            order_id: o.orderId,
            amount: o.amountPaise,
            currency: 'INR',
            name: 'Orbit',
            description: e.title,
            prefill: { name: me?.name ?? undefined, email: me?.email ?? undefined, contact: me?.phone ?? undefined, ...prefillOf(pay) },
            theme: { color: color.accent },
          }, pay);
        } catch (err) {
          closed = checkoutCancelled(err, Platform.OS) ? 'dismissed' : 'failed';
        }
        const r = paid ? await paymentsApi(api).verify(o.orderId, paid.razorpay_payment_id, paid.razorpay_signature ?? '') : await paymentsApi(api).status(o.orderId);
        act(paidNext(r, closed));
      } finally {
        sendingNow.current = false;
        setSending(false);
      }
    });
  };

  // Apply (signed out, the sign-in sheet first, keeping what's typed), and Remove.
  const apply = () => {
    const typedCode = codeOf(codeTyped);
    if (!codeReady(typedCode) || confirming || sendingNow.current || orderingNow.current) return;
    needsAccount(() => {
      setSaid(undefined);
      setCodeSaid(undefined);
      void getOrder(typedCode, 'apply');
    });
  };
  const onCode = (text: string) => {
    setCodeTyped(text);
    setCodeSaid(undefined);
  };
  const remove = () => {
    if (confirming || sendingNow.current || orderingNow.current) return;
    setSaid(undefined);
    setCodeSaid(undefined);
    void getOrder(undefined, 'remove');
  };

  return (
    <Sheet title={free ? 'Register' : 'Tickets'} note={<>{e.title} · <Text style={styles.num}>{e.when}</Text></>} full>
      <ScrollView
        ref={scroll}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={[styles.list, { paddingBottom: bar }]}>
        <Steps steps={steps} at={step} onPick={go} />

        {step === 'pick' && (
          <FactCard flush>
            {tiers.map((t, i) => (
              <View key={t.name} style={styles.line}>
                <View style={styles.grow}>
                  <Text style={styles.name}>{t.name}</Text>
                  <Text style={[styles.meta, styles.num]}>
                    {formatPrice(t.pricePaise)}
                    {t.team && t.pricePaise > 0 && <Text style={styles.meta}> a person</Text>}
                  </Text>
                  {t.team && <Text style={styles.meta}><Figures text={teamLine(t.team)} /></Text>}
                </View>
                {t.off ? (
                  <Text style={styles.meta}>{t.off}</Text>
                ) : (
                  <Stepper
                    value={qty[i]!}
                    max={t.max}
                    label={`${t.name} tickets`}
                    // A booking is one ticket type (Booking doc): picking one clears the others.
                    onChange={(n) => {
                      setStep('pick'); // not on to Questions, if a refusal left it there
                      setQty((q) => q.map((v, j) => (j === i ? stepTo(v, n, t.min) : n > 0 ? 0 : v)));
                    }}
                  />
                )}
              </View>
            ))}
          </FactCard>
        )}
        {step === 'pick' && team && <NameFields team names={[teamTyped]} onChange={(_, text) => setTeamTyped(text)} scroll={scroll} />}

        {step === 'names' && (
          <>
            <SheetSays text="The host sees these names. They’re deleted 30 days after the event." />
            <NameFields names={slots} onChange={(i, text) => setTyped((t) => Object.assign([...t], { [i]: text }))} scroll={scroll} />
          </>
        )}

        {step === 'questions' && (
          <>
            <QuestionFields asked={asked} typed={told} onChange={setTold} scroll={scroll} />
            <Text style={styles.meta}><Figures text={`Only ${live.host.name}’s team sees this. Deleted 30 days after the event.`} /></Text>
          </>
        )}

        {step === 'review' && (
          // The statement: each ticket's math, the fee's, and the total they add up to, from the order once it's in.
          <FactCard flush>
            {lines.map((l) => (
              <MoneyLine
                key={l.name}
                label={l.name}
                sub={`${l.count} × ${formatPrice(full === undefined ? l.pricePaise : full / l.count)}`}
                amount={formatPrice(full ?? l.count * l.pricePaise)}
              />
            ))}
            {ready?.breakdown.coupon && <MoneyLine label={ready.breakdown.coupon.code} sub={couponMath(ready.breakdown, count)} amount={`− ${formatPrice(ready.breakdown.coupon.offPaise)}`} />}
            {ready && !gratis && (ready.breakdown.feeIncluded || ready.breakdown.feePaise > 0) && (
              <MoneyLine label="Booking fee" sub={feeMath(ready.breakdown, count, live.feePlan)} amount={feeSays(ready.breakdown)} />
            )}
            <MoneyLine ref={totalLine} label="Total" sub={ready || free ? undefined : code ? 'Your code and any fees show when you pay' : 'Fees, if any, show when you pay'} amount={price} big />
          </FactCard>
        )}

        {step === 'review' && !free && (
          <CodeField show={!!live.coupons} typed={codeTyped} onType={onCode} on={code} onApply={apply} onRemove={remove} said={codeSaid} busy={stay} scroll={scroll} />
        )}

        {step === 'review' && refunds && <Text style={styles.meta}><Figures text={refunds} /></Text>}

        {step === 'review' && names && <Text style={styles.meta}><Figures text={`With ${names.join(', ')}`} /></Text>}

        {step === 'review' && teamName && <Text style={styles.meta}>Your team: {teamName}</Text>}

        {said && <SheetSays text={said} />}
      </ScrollView>
      <BookBar
        price={price}
        from={false}
        note={note}
        action={confirming ? 'Your tickets' : step === 'review' ? (free || gratis ? 'Register' : 'Pay') : (next?.label ?? 'Review')}
        onAction={
          confirming
            ? () => {
                router.dismiss();
                router.push('/account/tickets');
              }
            : step === 'review'
            ? sending || ordering
              ? undefined
              : free || gratis || payReady(pay)
                ? (free || gratis ? register : checkout)
                : () => router.push('/pay')
            : next?.ready
              ? () => go(next.key)
              : undefined
        }
        // Paying, the way you pay on the bar's left; a tap opens How to pay (src/app/pay.tsx). Not once it's paid.
        pay={step === 'review' && !free && !gratis && !confirming ? { mark: <PayMark pay={pay} />, label: payLabel(pay), onPress: () => router.push('/pay') } : undefined}
        onHeight={setBar}
      />
    </Sheet>
  );
}

// A sold-out event's waitlist (plan NB26): Join, or once on it how many and Leave. `said`, `say` and `scroll` are the
// sheet's own, so a refusal that finds tickets on sale again is still there when Tickets takes this one's place.
function Waitlist({ e, live, now, free, reload, said, setSaid, say, scroll }: {
  e: Event;
  live: PublicEvent;
  now: number;
  free: boolean;
  reload: () => void;
  said?: string;
  setSaid: (text?: string) => void;
  say: (text: string) => void;
  scroll: RefObject<ComponentRef<typeof ScrollView> | null>;
}) {
  const me = useSession()?.me;
  const read = useLoad(me ? `waitlist|${me.id}` : null, waitlistApi(api).mine);
  const [kept, setKept] = useState<Spot & { who: string }>(); // as last sent from here
  const [wanted, setWanted] = useState(1); // before joining
  const [bar, setBar] = useState(140);
  const [sending, setSending] = useState(false); // draws the controls as off
  const sendingNow = useRef(false); // the guard itself: a second tap in the same frame sees it at once
  const spot = spotOf(me?.id, kept, read, live.id);
  const known = typeof spot === 'object' ? spot : undefined;
  const on = !!known && known.n > 0;
  const most = mostWanted(live.tiers, now);
  const least = leastWanted(live.tiers, now);
  const n = on ? known.n : Math.max(least, Math.min(wanted, most));
  const line = (s: Spot) => (s.reach ? `We’ll tell you when a seat frees. First to ${free ? 'book' : 'pay'} gets it.` : 'We can’t reach you yet. Turn on notifications or add an email in Account, and we’ll tell you when a seat frees.');
  useEffect(() => {
    if (spot === 'failed') AccessibilityInfo.announceForAccessibility(UNREAD);
  }, [spot, read.error]); // each failure, a retry's too

  // `to` how many, 0 to leave. Signed out, the sign-in sheet first, keeping how many; whoever signs in may be on it
  // already, so it's read before joining and their spot shown as it is.
  const send = (to: number) => {
    if (sendingNow.current) return;
    needsAccount(async () => {
      const who = meNow();
      if (sendingNow.current || !who) return;
      sendingNow.current = true;
      setSending(true);
      setSaid(undefined);
      try {
        if (!known || who !== me?.id) {
          const r = await waitlistApi(api).mine();
          if (!r.ok) return say(r.error.message);
          const had = spotIn(r.data, live.id);
          if (had.n > 0) {
            setKept({ who, ...had });
            return AccessibilityInfo.announceForAccessibility(`You’re on the waitlist. ${line(had)}`);
          }
        }
        const r = await waitlistApi(api).set(live.id, to);
        if (!r.ok) {
          if (movedOn(r.error.error)) reload();
          return say(r.error.message);
        }
        const s = spotAfter(r.data);
        setKept({ who, ...s });
        if (!s.n) return say('You’re off the waitlist.');
        AccessibilityInfo.announceForAccessibility(on ? `${s.n} ${s.n === 1 ? 'ticket' : 'tickets'}` : `You’re on the waitlist. ${line(s)}`);
      } finally {
        sendingNow.current = false;
        setSending(false);
      }
    });
  };
  // Account's screens open under a sheet, so this one closes first, as for Your tickets.
  const leaveFor = (href: Href) => {
    router.dismiss();
    router.push(href);
  };

  return (
    <Sheet title={on ? 'You’re on the waitlist' : known ? 'Join the waitlist' : 'Waitlist'} note={<>{e.title} · <Text style={styles.num}>{e.when}</Text></>} full>
      <ScrollView ref={scroll} showsVerticalScrollIndicator={false} contentContainerStyle={[styles.list, { paddingBottom: bar }]}>
        {on ? (
          <SheetSays
            text={line(known)}
            answers={
              known.reach
                ? []
                : [
                    { label: 'Notifications', onPress: () => leaveFor('/account/notifications') },
                    { label: me?.email ? 'Change email' : 'Add email', onPress: () => leaveFor({ pathname: '/account/contact', params: { way: 'email' } }) },
                  ]
            }
          />
        ) : known ? (
          <SheetSays text="It’s sold out. Join the waitlist and you’ll hear if tickets free up. Nothing is booked or charged by joining." />
        ) : (
          spot === 'failed' && <SheetSays text={UNREAD} />
        )}
        {known && (most > 1 || n > 1) && (
          <FactCard flush>
            <View style={styles.line}>
              <Text style={[styles.grow, styles.name]}>How many</Text>
              {/* While one is sent, both buttons are off. Over the limit (it was lowered since), fewer goes to the limit. */}
              <Stepper value={n} min={sending ? n : least} max={sending ? n : most} label="Tickets wanted" onChange={(to) => (on ? send(Math.min(to, most)) : setWanted(to))} />
            </View>
          </FactCard>
        )}
        {said && <SheetSays text={said} />}
      </ScrollView>
      <BookBar
        price="Sold out"
        from={false}
        note={known && <><Text style={styles.num}>{n}</Text> {n === 1 ? 'ticket' : 'tickets'} wanted</>}
        action={on ? 'Leave waitlist' : spot === 'failed' ? 'Try again' : 'Join waitlist'}
        onAction={spot === 'failed' ? read.reload : !known || sending ? undefined : () => send(on ? 0 : n)}
        onHeight={setBar}
      />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  list: { gap: space.big },
  grow: { flex: 1, minWidth: 0 },
  line: { minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: space.small },
  name: { fontFamily: font.title, fontSize: 15, lineHeight: 20, color: color.text },
  meta: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  num: { ...figures }, // a price, count or date, alone or inside a line of words
});
