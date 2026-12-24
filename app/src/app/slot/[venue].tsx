// Booking a slot at a place to play (owner, 19 Nov 2026: "Booking screens"; Play doc), from its page's Book a slot.
// Pick the kind of station, the day (today and the next 13), the start, how long, and for gaming how many or two on
// one; then it's held for you for 10 minutes while you pay (Play 17). If the hold runs out you can ask to hear if that
// time frees up, once (Play 18). The rules are in src/booking.ts. Days and free times follow the app's clock (the mock's
// `now`); the hold counts down on the real one.
// Since 19 Nov 2026 in the Tickets sheet's language (owner approved Take 5 of the detail pages mockup,
// https://claude.ai/artifact/5dDmrmZ6soDjoe8kro1xAq): Slot and Pay as a capsule, the picks in outlined cards, the way
// you pay on the dark bar's left, and Orbit saying what a hold means, that it ended, and what isn't on yet.
// A real venue books on the API (LiveSlots below, X8). The mock's venues keep the mock: Pay says payments aren't on and
// charges nothing, and free stations are a made-up pattern.
// Since 23 Dec 2026 (APP29, owner-approved pattern 10, "Glass hold timer") a live hold shows as a slab: the venue's
// picture with the countdown, a draining line and Let go on Orbit's glass (HoldSlab, below).
import { formatPrice, type NewHold, type SlotHold } from '@orbit/contract';
import { router, useLocalSearchParams } from 'expo-router';
import { type ComponentRef, type ReactNode, useEffect, useReducer, useRef, useState } from 'react';
import { AccessibilityInfo, Image, type ImageSourcePropType, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { BookBar } from '../../bookBar';
import { bookingDays, freeAt, HOLD_MS, holdLeft, MAX_HOURS, mmss, holdSaid, slotLine, slotPrice, slotWhat, slotWhen, startTimes, timeLabel } from '../../booking';
import { Fact, FactCard } from '../../fact';
import { Glass } from '../../glass';
import { markOf } from '../../hosts';
import { perHour, startsLine, venues } from '../../kinds';
import { hosts, now } from '../../mock';
import { checkoutCancelled, PAY_SAYS, payLabel, paymentsApi, payReady, prefillOf, RAZORPAY_KEY } from '../../pay';
import { PayMark } from '../../payChoices';
import { Chip, Stepper, Steps } from '../../pickers';
import { openCheckout, razorpay } from '../../checkout';
import { answerPush } from '../../push';
import { FaceWash, Failed, NotFound, Sheet, SheetSays, Waiting } from '../../rows';
import { api, needsAccount, real, usePayWith, useSession } from '../../session';
import { confirmed, holdLapsed, holdMsLeft, holdSheet, NO_HOLD, PAYS, payForHold, payWord, slotDays, slotMessage, slotsApi, startsFor } from '../../slots';
import { useLoad } from '../../load';
import { around, color, figures, font, radius, space } from '../../theme';


const NOT_PAYING = 'Orbit isn’t taking payments yet, so nothing was charged.';
const NOT_YET = 'Paying in the app is coming soon, so it can’t be held yet. Free slots book now.';

// A real venue (a host's uuid, the "UUID = real, else mock" rule since #43) books on the API; a mock one's id draws the
// mock's sheet below, as it was.
export default function SlotSheet() {
  const { venue: id, name } = useLocalSearchParams<{ venue: string; name?: string }>();
  return real(id) ? <LiveSlots id={id} name={name} /> : <MockSlots id={id} />;
}

function MockSlots({ id }: { id: string }) {
  const v = venues[id];
  const host = hosts.find((h) => h.id === id);
  const [si, setSi] = useState(0);
  const [day, setDay] = useState(0);
  const [hours, setHours] = useState(1);
  const [start, setStart] = useState<number | null>(null);
  const [count, setCount] = useState(1);
  const [coop, setCoop] = useState(false);
  const [heldAt, setHeldAt] = useState<number | null>(null);
  const [clock, setClock] = useState(() => Date.now());
  const [asked, setAsked] = useState(false);
  const [said, setSaid] = useState(false); // Pay tapped: Orbit says payments aren't on yet
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const pay = usePayWith(); // the way you usually pay, changed from Pay with (src/app/pay.tsx)
  const [bar, setBar] = useState(140);
  // While held, the countdown ticks every second, and stops itself once the hold has run out.
  useEffect(() => {
    if (heldAt === null) return;
    const t = setInterval(() => {
      const at = Date.now();
      setClock(at);
      if (at - heldAt >= HOLD_MS) clearInterval(t);
    }, 1000);
    return () => clearInterval(t);
  }, [heldAt]);
  if (!v || !host) return <NotFound what="place to play" />;
  const days = bookingDays(now); // the app's clock, read each time, so the days move with it

  const s = v.stations[si]!;
  const whole = v.kind !== 'gaming'; // a pitch or court is booked whole, for the group
  const need = whole || coop ? 1 : count; // stations a time needs free
  const times = startTimes(v, days[day]!.start, now, hours);
  const chosen = start !== null && times.includes(start) && freeAt(s, start, hours) >= need ? start : null;
  const free = chosen !== null ? freeAt(s, chosen, hours) : s.count;
  const price = chosen !== null ? slotPrice(s, chosen, hours, need, coop) : 0;
  const shown = chosen !== null ? <>{slotWhat(v, s, need)}, <Text style={styles.num}>{slotWhen(chosen, hours)}</Text></> : undefined; // slotLine, its when in figures
  const left = heldAt === null ? 0 : holdLeft(heldAt, clock);
  const lapsed = heldAt !== null && left === 0;
  const unitHours = <><Text style={styles.num}>{hours}</Text> {hours === 1 ? 'hour' : 'hours'}</>;

  const pick = (fn: () => void) => {
    fn();
    setHeldAt(null);
    setSaid(false);
  };
  const hold = () => {
    setHeldAt(Date.now());
    setClock(Date.now());
    setAsked(false);
    setSaid(false);
  };
  const steps = [
    { key: 'pick' as const, label: 'Slot', ready: true },
    { key: 'pay' as const, label: 'Pay', ready: heldAt !== null && !lapsed },
  ];

  return (
    <Sheet title={heldAt === null ? 'Book a slot' : lapsed ? 'Hold ended' : 'Held for you'} note={host.name} full>
      <ScrollView ref={scroll} showsVerticalScrollIndicator={false} contentContainerStyle={[styles.list, { paddingBottom: bar }]}>
        {/* Tap Slot while a time is held to pick again (the hold lets go). */}
        <Steps steps={steps} at={heldAt === null ? 'pick' : 'pay'} onPick={(k) => k === 'pick' && pick(() => undefined)} />
        {heldAt === null ? (
          <>
            <FactCard flush>
              <View style={styles.group}>
                <Text style={styles.label}>What</Text>
                <View style={styles.wrap}>
                  {v.stations.map((x, i) => (
                    <Chip key={x.name} label={x.name} tail={perHour(x.pricePaise)} tailNum picked={i === si} onPress={() => pick(() => { setSi(i); setCoop(false); setCount(1); })} />
                  ))}
                </View>
              </View>
            </FactCard>

            <FactCard flush>
              <View style={styles.group}>
                <Text style={styles.label}>Day</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
                  {days.map((d, i) => (
                    <Chip key={d.start} label={d.label} num={i > 1} picked={i === day} onPress={() => pick(() => setDay(i))} />
                  ))}
                </ScrollView>
              </View>
              <View style={styles.group}>
                <Text style={styles.label}>Start</Text>
                {times.length > 0 && (
                  <View style={styles.wrap}>
                    {times.map((t) => (
                      <Chip key={t} label={timeLabel(t)} num picked={t === chosen} disabled={freeAt(s, t, hours) < need} onPress={() => pick(() => setStart(t))} />
                    ))}
                  </View>
                )}
                <Text style={styles.note}>{startsLine(v)}</Text>
              </View>
            </FactCard>
            {times.length === 0 && <SheetSays text="Nothing’s left that day. Try another." />}

            <FactCard flush>
              <View style={styles.line}>
                <Text style={[styles.grow, styles.value]}>For {unitHours}</Text>
                <Stepper value={hours} min={1} max={MAX_HOURS} label="Hours" onChange={(n) => pick(() => setHours(n))} />
              </View>
              {!whole && (
                <>
                  <View style={styles.line}>
                    <Text style={[styles.grow, styles.value]}>
                      {coop ? <><Text style={styles.num}>1</Text> {s.unit[0]}, two playing</> : <><Text style={styles.num}>{count}</Text> {count === 1 ? s.unit[0] : s.unit[1]}</>}
                    </Text>
                    {!coop && <Stepper value={count} min={1} max={Math.max(Math.min(free, s.count), 1)} label={s.unit[1]} onChange={(n) => pick(() => setCount(n))} />}
                  </View>
                  {s.coopPaise && (
                    <View style={styles.wrap}>
                      <Chip label="Two on one" tail={perHour(s.coopPaise)} tailNum picked={coop} onPress={() => pick(() => setCoop(!coop))} />
                    </View>
                  )}
                </>
              )}
            </FactCard>
          </>
        ) : lapsed ? (
          <>
            <FactCard flush>
              <Fact label="Was held for you" value={shown ?? ''} note={<Text style={styles.num}>{formatPrice(price)}</Text>} />
            </FactCard>
            {/* Ask once to hear if it frees up (Play 18); the tap is the yes to the phone's push prompt (src/push.tsx). */}
            <SheetSays
              text="Your hold ended, so someone else can book this time now."
              then={asked ? { mine: 'Hear if it frees up', reply: 'I’ll tell you once if it frees up.' } : undefined}
              answers={
                asked
                  ? []
                  : [
                      {
                        label: 'Hear if it frees up',
                        onPress: () => {
                          setAsked(true);
                          void answerPush(true); // the tap says it already: the phone's push prompt, if never asked (src/push.tsx)
                        },
                      },
                    ]
              }
            />
          </>
        ) : (
          <>
            <HoldSlab left={left} word="pay" shown={shown} line={chosen !== null ? slotLine(v, s, chosen, hours, need) : ''} picture={host.banner?.source} tint={host.bg} onLetGo={() => pick(() => undefined)} />
            <SheetSays text="It’s yours if you pay before the time’s up. You can cancel up to 2 hours before the start." />
            {said && <SheetSays text={NOT_PAYING} />}
          </>
        )}
      </ScrollView>
      <BookBar
        // Before a start is picked, the station's cheapest hour (its off-peak where it has one), as the venue page's from.
        price={chosen !== null ? formatPrice(price) : perHour(Math.min(s.pricePaise, s.offPeak?.pricePaise ?? Infinity))}
        from={chosen === null}
        note={shown ?? 'Pick a start time'}
        action={heldAt === null ? 'Hold for 10 minutes' : lapsed ? 'Pick again' : 'Pay'}
        onAction={
          heldAt === null
            ? chosen === null
              ? undefined
              : hold
            : lapsed
              ? () => setHeldAt(null)
              : payReady(pay)
                ? () => {
                    setSaid(true);
                    AccessibilityInfo.announceForAccessibility(NOT_PAYING); // focus stays on the bar
                    requestAnimationFrame(() => scroll.current?.scrollToEnd());
                  }
                : () => router.push('/pay')
        }
        // Held, the way you pay on the bar's left, as on the Tickets sheet; a tap opens How to pay.
        pay={heldAt !== null && !lapsed ? { mark: <PayMark pay={pay} />, label: payLabel(pay), onPress: () => router.push('/pay') } : undefined}
        onHeight={setBar}
      />
    </Sheet>
  );
}

// Booking a real venue's slot (X8, on X7's API through src/slots.ts), in the mock's look. The days and each station's
// free starts are the API's; a hold is the server's, counted down for its 10 minutes from when it came back. A ₹0 slot
// is confirmed with a tap and shows its code; a priced one shows its price and can't be held until payments land
// (PAYS and payForHold, src/slots.ts: the one seam). A full time can still be tried (the API lets the player's own other
// hold here go first) or asked to hear if it frees up, as can a hold that ran out. Leaving the sheet lets a live hold go.
// ponytail: a hold doesn't carry co-op yet (the API prices it solo), so no Two on one here; and a booked slot's code
// shows on this sheet only, until slot bookings join Tickets.
const HOUR = 3_600_000;
function LiveSlots({ id, name }: { id: string; name?: string }) {
  const [di, setDi] = useState(0);
  const [si, setSi] = useState(0);
  const [hours, setHours] = useState(1);
  const [count, setCount] = useState(1);
  const [start, setStart] = useState<number | null>(null);
  const [st, step] = useReducer(holdSheet, NO_HOLD);
  const [clock, setClock] = useState(() => Date.now());
  const [bar, setBar] = useState(140);
  const pay = usePayWith();
  const me = useSession()?.me;
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const first = useLoad(`slots|${id}`, () => slotsApi(api).publicSlots(id));
  const days = first.data ? slotDays(first.data.day, clock) : [];
  const dayText = di > 0 ? (days[di]?.day ?? null) : null;
  const other = useLoad(dayText && `slots|${id}|${dayText}`, () => slotsApi(api).publicSlots(id, dayText ?? undefined));
  const page = di === 0 ? first : other;
  const { held, booked, busy, said, asked, paying } = st;
  // A call out (a ref, so a second tap before the next render is caught too).
  const flying = useRef(false);
  // Leaving the sheet lets go of a live hold; so does a hold that comes back after it's gone.
  const mounted = useRef(true);
  const live = useRef<string | null>(null);
  useEffect(() => {
    // One that's run out answers 404 to a let go: harmless. One being paid for is never let go.
    live.current = held && !booked && !paying ? held.id : null;
  }, [held, booked, paying]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (live.current) void slotsApi(api).letGo(id, live.current);
    };
  }, [id]);
  // While held, the countdown ticks every second, and stops itself once it's run out.
  const ticking = held && !booked && !paying ? st.heldAt : null;
  useEffect(() => {
    if (ticking === null) return;
    const t = setInterval(() => {
      const at = Date.now();
      setClock(at);
      if (at >= ticking + HOLD_MS) clearInterval(t);
    }, 1000);
    return () => clearInterval(t);
  }, [ticking]);
  // Money may have gone: the order's status every 5 seconds until it settles (booked, or refunded and said).
  useEffect(() => {
    if (!paying || !held) return;
    let stop = false;
    const t = setInterval(async () => {
      const v = await paymentsApi(api).status(paying);
      if (stop || !v.ok) return;
      const gone = v.data.status === 'expired' || v.data.status === 'failed'; // nothing was taken after all
      const c = await payWord(api, id, held.id, paying, v, gone ? 'dismissed' : undefined);
      if (stop || 'confirming' in c) return;
      stop = true;
      clearInterval(t);
      if ('booked' in c) step({ t: 'booked', hold: c.booked });
      else {
        step({ t: 'unpaid' });
        step({ t: 'said', text: c.no });
      }
    }, 5000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [paying, held, id]);

  if (!first.data) return first.status === 404 ? <NotFound what="place to play" /> : first.error ? <Failed message={first.error.message} retry={first.reload} /> : <Waiting />;
  const stations = page.data?.stations ?? first.data.stations;
  // Held, the hold's own station (the list may have moved under it); otherwise the one picked.
  const s = (held && stations.find((x) => x.id === held.stationId)) || stations[Math.min(si, stations.length - 1)];
  if (!s) return <NotFound what="place to play" />;

  const kind = { kind: s.whole ? ('turf' as const) : ('gaming' as const) }; // a pitch or court is booked whole, for the group
  const unit = { name: s.name, unit: [s.unit] };
  const need = s.whole ? 1 : count;
  const times = page.data ? startsFor(s, hours) : [];
  const chosen = times.find((t) => t.at === start) ?? null;
  const full = chosen !== null && chosen.free < need;
  const ofHold = (h: SlotHold) => ({ at: Date.parse(h.start), hours: (Date.parse(h.end) - Date.parse(h.start)) / HOUR, count: h.count });
  const was = held && ofHold(held);
  const line = was ? slotLine(kind, unit, was.at, was.hours, was.count) : chosen ? slotLine(kind, unit, chosen.at, hours, need) : undefined;
  // `line` as drawn, its when in figures; `line` stays a string for checkout's description.
  const shown = was ? <>{slotWhat(kind, unit, was.count)}, <Text style={styles.num}>{slotWhen(was.at, was.hours)}</Text></> : chosen ? <>{slotWhat(kind, unit, need)}, <Text style={styles.num}>{slotWhen(chosen.at, hours)}</Text></> : undefined;
  // The price on the phone, by the API's own rule (contract slotPrice); the API charges the same.
  const cost = was ? slotPrice(s, was.at, was.hours, was.count) : chosen ? slotPrice(s, chosen.at, hours, need) : null;
  const priced = cost !== null && cost > 0;
  const holdable = !!chosen && (PAYS || !priced); // a priced slot waits for payments (X2): never held to sit unpaid
  const left = holdMsLeft(st, clock);
  const lapsed = holdLapsed(st, clock);
  const unitHours = <><Text style={styles.num}>{hours}</Text> {hours === 1 ? 'hour' : 'hours'}</>;

  const say = (text: string) => {
    step({ t: 'said', text });
    AccessibilityInfo.announceForAccessibility(text); // focus stays on the bar
    requestAnimationFrame(() => scroll.current?.scrollToEnd());
  };
  // Every call needs an account: signed out, the sign-in sheet first, then the tap goes on (src/session.ts). One at a
  // time: while one's out, taps and picks are ignored.
  const run = (fn: () => Promise<void>) =>
    needsAccount(async () => {
      if (flying.current) return;
      flying.current = true;
      step({ t: 'busy' });
      try {
        await fn();
      } finally {
        flying.current = false;
        if (mounted.current) step({ t: 'done' });
      }
    });
  // A new pick lets go of a live hold, so the time is free for others at once. Ignored while a call is out.
  const pick = (fn: () => void) => {
    if (flying.current || busy || paying) return;
    fn();
    if (live.current) void slotsApi(api).letGo(id, live.current);
    step({ t: 'pick' });
  };
  const asNew = (): NewHold => ({ stationId: s.id, start: new Date(chosen!.at).toISOString(), hours, count: need });
  const hold = () =>
    run(async () => {
      const r = await slotsApi(api).hold(id, asNew());
      if (!mounted.current) {
        if (r.ok) void slotsApi(api).letGo(id, r.data.id); // the sheet's gone: nobody's there to book it
        return;
      }
      if (!r.ok) {
        if (r.error.error === 'full' || r.error.error === 'badTime') page.reload();
        return say(slotMessage(r.error));
      }
      step({ t: 'held', hold: r.data, at: Date.now() });
      setClock(Date.now());
    });
  const confirm = () =>
    run(async () => {
      const c = confirmed(await slotsApi(api).confirm(id, held!.id));
      if ('booked' in c) step({ t: 'booked', hold: c.booked });
      else if ('no' in c) say(c.no);
    });
  // Pay: the API's order, Razorpay's checkout on the way you picked, then the API's word (payForHold, src/slots.ts).
  const payNow = () =>
    run(async () => {
      const rp = razorpay();
      if (!rp) return say(PAY_SAYS.off);
      const c = await payForHold(api, id, held!.id, async (o) => {
        try {
          const p = await openCheckout(rp, {
            key: o.keyId || RAZORPAY_KEY,
            order_id: o.orderId,
            amount: o.amountPaise,
            currency: 'INR',
            name: 'Orbit',
            description: line ?? name ?? 'Slot',
            prefill: { name: me?.name ?? undefined, email: me?.email ?? undefined, contact: me?.phone ?? undefined, ...prefillOf(pay) },
            theme: { color: color.accent },
          }, pay);
          return { paid: { id: p.razorpay_payment_id, signature: p.razorpay_signature ?? '' } };
        } catch (err) {
          return { closed: checkoutCancelled(err, Platform.OS) ? 'dismissed' : 'failed' };
        }
      });
      if (!mounted.current) return;
      if ('booked' in c) step({ t: 'booked', hold: c.booked });
      else if ('confirming' in c) {
        step({ t: 'paying', orderId: c.orderId });
        say(c.confirming);
      } else say(c.no);
    });
  const letGo = () =>
    run(async () => {
      await slotsApi(api).letGo(id, held!.id); // a hold already ended answers 404: let go all the same
      step({ t: 'done' }); // so the pick isn't ignored as busy
      step({ t: 'pick' });
      page.reload();
    });
  // Hear if it frees up (Play 18): once; the tap is also the yes to the phone's push prompt (src/push.tsx). If it's free
  // again already, the times are read again so it shows.
  const ask = (what: NewHold) =>
    run(async () => {
      const r = await slotsApi(api).askAlert(id, what);
      if (!r.ok) {
        if (r.error.error === 'notFull') page.reload();
        return say(slotMessage(r.error));
      }
      step({ t: 'asked' });
      void answerPush(true);
    });
  // What "Hear if it frees up" asks about: the hold that ran out, or the full time picked.
  const what: (() => NewHold) | null = lapsed && held ? () => ({ stationId: held.stationId, start: held.start, hours: was!.hours, count: held.count }) : full ? asNew : null;
  const hear = what && (
    <SheetSays
      text={held ? 'Your hold ended, so someone else can book this time now.' : 'That time’s full. Try holding it anyway, or hear if it frees up.'}
      then={asked ? { mine: 'Hear if it frees up', reply: 'I’ll tell you once if it frees up.' } : undefined}
      answers={asked ? [] : [{ label: 'Hear if it frees up', onPress: () => ask(what()) }]}
    />
  );
  const steps = [
    { key: 'pick' as const, label: 'Slot', ready: !booked },
    { key: 'pay' as const, label: priced ? 'Pay' : 'Confirm', ready: !!held && !lapsed },
  ];
  const from = Math.min(...stations.map((x) => Math.min(x.pricePaise, x.offPeak?.pricePaise ?? Infinity)));

  return (
    <Sheet title={booked ? 'Booked' : !held ? 'Book a slot' : lapsed ? 'Hold ended' : 'Held for you'} note={name} full>
      <ScrollView ref={scroll} showsVerticalScrollIndicator={false} contentContainerStyle={[styles.list, { paddingBottom: bar }]}>
        <Steps steps={steps} at={held ? 'pay' : 'pick'} onPick={(k) => k === 'pick' && !booked && pick(() => undefined)} />
        {booked ? (
          <>
            <FactCard flush>
              <Fact label="Booked" value={shown ?? ''} note={booked.code ? <>Code <Text style={styles.num}>{booked.code}</Text></> : undefined} />
            </FactCard>
            <SheetSays text="Show this code at the desk when you get there." />
          </>
        ) : !held ? (
          <>
            <FactCard flush>
              <View style={styles.group}>
                <Text style={styles.label}>What</Text>
                <View style={styles.wrap}>
                  {stations.map((x, i) => (
                    <Chip
                      key={x.id}
                      label={x.name}
                      tail={perHour(x.pricePaise)}
                      tailNum
                      picked={x.id === s.id}
                      onPress={() => pick(() => { setSi(i); setCount(1); })}
                    />
                  ))}
                </View>
              </View>
            </FactCard>

            <FactCard flush>
              <View style={styles.group}>
                <Text style={styles.label}>Day</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
                  {days.map((d, i) => (
                    <Chip key={d.day} label={d.label} num={/\d/.test(d.label)} picked={i === di} onPress={() => pick(() => setDi(i))} />
                  ))}
                </ScrollView>
              </View>
              <View style={styles.group}>
                <Text style={styles.label}>Start</Text>
                {times.length > 0 && (
                  <View style={styles.wrap}>
                    {/* A full time stays pickable, to try anyway or hear if it frees up. */}
                    {times.map((t) => (
                      <Chip key={t.at} label={timeLabel(t.at)} tail={t.free < need ? 'Full' : undefined} num picked={t.at === chosen?.at} onPress={() => pick(() => setStart(t.at))} />
                    ))}
                  </View>
                )}
                <Text style={styles.note}>{startsLine(kind)}</Text>
              </View>
            </FactCard>
            {page.data && times.length === 0 && <SheetSays text={page.data.opening ? 'Nothing’s left that day. Try another.' : 'Closed that day. Try another.'} />}
            {!page.data && page.error && <SheetSays text={slotMessage(page.error)} answers={[{ label: 'Try again', onPress: page.reload }]} />}

            <FactCard flush>
              <View style={styles.line}>
                <Text style={[styles.grow, styles.value]}>For {unitHours}</Text>
                <Stepper value={hours} min={1} max={MAX_HOURS} label="Hours" onChange={(n) => pick(() => setHours(n))} />
              </View>
              {!s.whole && (
                <View style={styles.line}>
                  <Text style={[styles.grow, styles.value]}><Text style={styles.num}>{count}</Text> × {s.unit}</Text>
                  <Stepper value={count} min={1} max={s.count} label={s.unit} onChange={(n) => pick(() => setCount(n))} />
                </View>
              )}
            </FactCard>
            {chosen && priced && !PAYS && <SheetSays text={`This one is ${formatPrice(cost)}. ${NOT_YET}`} />}
            {hear}
          </>
        ) : lapsed ? (
          <>
            <FactCard flush>
              <Fact label="Was held for you" value={shown ?? ''} note={cost !== null ? <Text style={styles.num}>{formatPrice(cost)}</Text> : undefined} />
            </FactCard>
            {hear}
          </>
        ) : (
          <>
            {paying ? (
              <FactCard flush>
                <Fact label="Confirming your payment" value={shown ?? ''} note={cost !== null ? <Text style={styles.num}>{formatPrice(cost)}</Text> : undefined} />
              </FactCard>
            ) : (
              <>
                {/* No picture uploads yet: a real venue glows in its monogram's colour, as on its host page. Let go
                    moved from Orbit's answers onto the slab. */}
                <HoldSlab left={left} word={priced ? 'pay' : 'confirm'} shown={shown} line={line ?? ''} tint={markOf({ id, name: name ?? '' }).bg} onLetGo={letGo} />
                <SheetSays text={priced ? 'It’s yours if you pay before the time’s up. Fees, if any, show when you pay.' : 'It’s yours once you confirm, before the time’s up.'} />
              </>
            )}
          </>
        )}
        {said && <SheetSays text={said} />}
      </ScrollView>
      <BookBar
        price={cost !== null ? formatPrice(cost) : perHour(from)}
        from={cost === null}
        note={shown ?? 'Pick a start time'}
        action={
          busy || paying
            ? 'One moment'
            : booked
              ? 'Done'
              : !held
                ? chosen && !holdable
                  ? 'Paying soon'
                  : 'Hold for 10 minutes'
                : lapsed
                  ? 'Pick again'
                  : priced
                    ? 'Pay'
                    : 'Confirm'
        }
        onAction={
          busy || paying
            ? undefined
            : booked
              ? () => router.back()
              : !held
                ? holdable
                  ? hold
                  : undefined
                : lapsed
                  ? () => pick(() => undefined)
                  : priced
                    ? payReady(pay)
                      ? payNow
                      : () => router.push('/pay')
                    : confirm
        }
        pay={held && !lapsed && !booked && !paying && priced ? { mark: <PayMark pay={pay} />, label: payLabel(pay), onPress: () => router.push('/pay') } : undefined}
        onHeight={setBar}
      />
    </Sheet>
  );
}

// A live hold (pattern 10): the venue's 4:3 banner fills the slab (cover, so a 4:3 banner shows whole); without one, its
// colour glows up from the bottom, as a host card with no picture (FaceWash). On it, Orbit's glass with the clock, the
// slot held (the bar's pay row takes the place its note had), a Lilac line draining over the 10 minutes, and Let go.
// Screen readers get one label, rounded up to the minute so it's always true and changes only once a minute, not every
// second. The line steps with the once-a-second clock, so there's no animation for Reduce Motion to stop. The clock's
// size is capped (as Orbit's ads are) so the largest text sizes can't clip it in the fixed slab.
const PAD = 16; // a text card's room (src/fact.tsx)
const PANEL = around(radius.sm, PAD);
const SLAB = around(PANEL, space.small);
const MAX_CLOCK = 1.3;
function HoldSlab({ left, word, shown, line, picture, tint, onLetGo }: { left: number; word: 'pay' | 'confirm'; shown: ReactNode; line: string; picture?: ImageSourcePropType; tint: string; onLetGo: () => void }) {
  return (
    <View style={styles.slab}>
      {picture ? <Image source={picture} style={StyleSheet.absoluteFill} resizeMode="cover" /> : <FaceWash tint={tint} corner={SLAB} />}
      <Glass style={styles.panel}>
        <View accessible accessibilityLabel={`Held for you, ${line}, ${holdSaid(left)} left to ${word}`} style={styles.panelLines}>
          <Text style={styles.clock} maxFontSizeMultiplier={MAX_CLOCK}>{mmss(left)}</Text>
          <View>
            <Text style={styles.heldFor}>Held for you</Text>
            <Text style={styles.note}>{shown}</Text>
          </View>
          <View style={styles.track}>
            <View style={[styles.drain, { width: `${(left / HOLD_MS) * 100}%` }]} />
          </View>
        </View>
        <Pressable onPress={onLetGo} accessibilityRole="button" hitSlop={6} style={styles.letGo}>
          <Glass style={styles.pill}>
            <Text style={styles.pillText}>Let go</Text>
          </Glass>
        </Pressable>
      </Glass>
    </View>
  );
}

const styles = StyleSheet.create({
  slab: { aspectRatio: 4 / 3, justifyContent: 'flex-end', padding: space.small, overflow: 'hidden', borderCurve: 'continuous', borderRadius: SLAB, backgroundColor: color.card },
  panel: { padding: PAD, gap: space.small, borderCurve: 'continuous', borderRadius: PANEL, overflow: 'hidden' },
  panelLines: { gap: space.small },
  clock: { ...figures, fontSize: 40, lineHeight: 44, color: color.text },
  heldFor: { fontFamily: font.text, fontSize: 15, lineHeight: 20, color: color.text },
  track: { height: 4, borderRadius: 2, overflow: 'hidden', backgroundColor: color.track },
  drain: { height: 4, backgroundColor: color.accent },
  letGo: { alignSelf: 'flex-start' },
  // Fully round, as every action pill (the 32pt small one, src/rows.tsx).
  pill: { height: 32, paddingHorizontal: 12, borderCurve: 'continuous', borderRadius: 16, justifyContent: 'center' },
  pillText: { fontFamily: font.title, fontSize: 13, color: color.text },
  list: { gap: space.big },
  grow: { flex: 1, minWidth: 0 },
  group: { gap: space.small },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.small },
  row: { gap: space.small },
  line: { minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: space.small },
  label: { fontFamily: font.title, fontSize: 15, lineHeight: 20, color: color.text }, // over its chips (owner, 24 Dec 2026)
  value: { fontFamily: font.title, fontSize: 15, color: color.text },
  note: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  num: { ...figures }, // a count, time, price or code inside a line of words
});
