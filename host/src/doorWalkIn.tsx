// Add a walk-in at an event's Door (EVENT15, Take 28; boards DoorWalkIn and DoorPay): the sheet that picks their ticket,
// the Pay now QR in the camera's place, and how it's going until they've paid. The rules and words are launch/doorSale.ts;
// scan.tsx has the Door round it and lets them in. It all stays inside the Door, as the link must never be in a route.
import type { DoorSale, DoorTickets } from '@orbit/contract';
import type { Result } from '@orbit/mobile/api';
import { useLoad } from '@orbit/mobile/load';
import { color, figures, font, stoneAt } from '@orbit/mobile/theme';
import { palette } from '@orbit/tokens';
import { useKeepAwake } from 'expo-keep-awake';
import { useIsFocused } from 'expo-router';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, BackHandler, Image, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { buzzes, closes, doorQr, fewest, type Follower, follower, most, type Over, type Picked, pickNow, refusedSale, saysOf, type Seen, seenSale, setPick, sumOf, totalOf, typeLine } from './launch/doorSale';
import { Btn, Circle, feel, Glow, ICON, styles as parts, TONE, Word } from './scanner';
import { api } from './session';
import { figs, whatFigs } from './station/ui';

type At = { on: 'sheet'; pick: Picked | null; why: string | null } | { on: 'sale'; seen: Seen };
type Refused = { why: string; reread: boolean };
const DOUBLE_MS = 350; // the second half of a double tap on what just went

/** The walk-in on this Door, if there is one. `onOver` hears once that it's paid or went back, and closes it. */
export function useWalkIn(p: { base: string; eventId: string; onHeard: (r: Result<unknown>) => void; onOver: (s: Over) => void }) {
  const [at, setAt] = useState<At | null>(null);
  const run = useRef<Follower | null>(null);
  const visit = useRef(0); // moves on at every open and close, so an answer from before is known
  const up = useRef(false); // from the tap, before it's drawn: the scanner reads nothing from then
  const shutAt = useRef(0);
  const making = useRef(false);
  const latest = useRef(p);
  useEffect(() => void (latest.current = p));

  const focused = useIsFocused();
  const [front, setFront] = useState(AppState.currentState === 'active');
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => setFront(s === 'active'));
    return () => sub.remove();
  }, []);

  // One that fails is fine: a QR runs out by itself.
  const shut = (id: string) => void api.authed('DELETE', `${p.base}/door-sales/${id}`);
  const leave = () => {
    const r = run.current;
    run.current = null;
    up.current = false;
    making.current = false;
    visit.current++;
    r?.drop();
    if (r && closes(r.last())) shut(r.last().id);
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- leaving the Door: `leave` has only refs and the host's path
  useEffect(() => leave, []);
  const close = () => {
    if (!up.current) return;
    shutAt.current = Date.now();
    leave();
    setAt(null);
  };
  const open = () => {
    visit.current++;
    up.current = true;
    setAt({ on: 'sheet', pick: null, why: null });
  };

  /** Makes the QR and shows it, or says why not. One at a time; one that comes after this was closed is closed too. */
  const make = async (pick: Picked): Promise<Refused | null> => {
    if (making.current) return null;
    making.current = true;
    const mine = visit.current;
    const r = await api.authed<DoorSale>('POST', `${p.base}/events/${p.eventId}/door-sales`, { ticketTypeId: pick.id, quantity: pick.n });
    if (mine !== visit.current) {
      if (r.ok) shut(r.data.id);
      return null;
    }
    making.current = false;
    latest.current.onHeard(r);
    if (!r.ok) return refusedSale(r);
    run.current?.drop();
    const sale = r.data;
    run.current = follower(sale, () => api.authed<DoorSale>('GET', `${p.base}/door-sales/${sale.id}`), (a, was) => {
      latest.current.onHeard(a);
      if (a.ok && (a.data.state === 'paid' || a.data.state === 'refunded')) return latest.current.onOver(a.data);
      if (a.ok && buzzes(was, a.data)) feel('amber');
      setAt((x) => (x?.on === 'sale' ? { on: 'sale', seen: seenSale(x.seen, a, Date.now())! } : x));
    });
    setAt({ on: 'sale', seen: seenSale(null, r, Date.now())! });
    return null;
  };
  // New QR, for the same ticket and count; refused, it's back to the sheet with why.
  const again = async ({ ticketType, quantity }: DoorSale) => {
    const pick = { id: ticketType.id, n: quantity };
    const no = await make(pick);
    if (no) {
      run.current = null;
      setAt({ on: 'sheet', pick, why: no.why });
    }
  };

  const id = at?.on === 'sale' ? at.seen.sale.id : null;
  useEffect(() => {
    if (!id || !focused || !front) return;
    const r = run.current;
    r?.start();
    return () => r?.stop();
  }, [id, focused, front]);
  const isOpen = at !== null;
  useEffect(() => {
    if (!isOpen || !focused) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => (close(), true));
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `close` has only refs and setState
  }, [isOpen, focused]);

  return { at, up, open, close, make, again, justClosed: () => Date.now() - shutAt.current < DOUBLE_MS };
}
type Walk = ReturnType<typeof useWalkIn>;

/** The sheet, or the QR and how it's going. `top` is where the Door's head ends, `foot` the room under its buttons. */
export function WalkIn({ walk, path, top, foot, onHeard }: { walk: Walk; path: string; top: number; foot: number; onHeard: (r: Result<unknown>) => void }) {
  const { at } = walk;
  if (!at) return null;
  if (at.on === 'sale') return <Paying key={at.seen.sale.id} seen={at.seen} top={top} foot={foot} onAgain={() => walk.again(at.seen.sale)} onOthers={walk.close} />;
  return <PickSheet path={path} top={top} first={at} onHeard={onHeard} onMake={walk.make} onClose={walk.close} />;
}

/** The Door's sheet: Find someone's, `tall` to the head, and a walk-in's, as tall as what's in it. */
export function DoorSheet({ title, top, tall, onClose, children }: { title: string; top: number; tall?: boolean; onClose: () => void; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  return (
    <>
      <Pressable style={[StyleSheet.absoluteFill, styles.dim]} onPress={onClose} accessible={false} importantForAccessibility="no" />
      <View accessibilityViewIsModal style={[styles.sheet, tall ? { top, paddingBottom: insets.bottom } : { maxHeight: height - top, paddingBottom: Math.max(insets.bottom, 22) }]}>
        <View style={[StyleSheet.absoluteFill, styles.face]} />
        <View style={styles.grabber} />
        <View style={styles.sheetHead}>
          <Text style={styles.sheetTitle} accessibilityRole="header">
            {title}
          </Text>
          <Circle label="Close" onPress={onClose}>
            <Image source={ICON.close} style={parts.close} />
          </Circle>
        </View>
        {children}
      </View>
    </>
  );
}

function PickSheet({ path, top, first, onHeard, onMake, onClose }: { path: string; top: number; first: { pick: Picked | null; why: string | null }; onHeard: (r: Result<unknown>) => void; onMake: (pick: Picked) => Promise<Refused | null>; onClose: () => void }) {
  const load = useLoad<DoorTickets>(path, () => api.authed<DoorTickets>('GET', path).then((r) => (onHeard(r), r)));
  const [picked, setPicked] = useState(first.pick);
  const [why, setWhy] = useState(first.why);
  const [busy, setBusy] = useState(false);
  const d = load.data;
  const types = d?.tickets ?? [];
  const pick = pickNow(types, picked);
  const t = types.find((x) => x.id === pick?.id);
  const sum = d && t && pick ? sumOf(d, t, pick.n) : null;
  const shut = !d && load.error ? refusedSale({ status: load.status, error: load.error }).why : null;
  const says = shut ?? why;
  useEffect(() => {
    if (says) AccessibilityInfo.announceForAccessibility(says);
  }, [says]);
  const step = (x: DoorTickets['tickets'][number], n: number) => {
    const to = setPick(types, x, n);
    setPicked(to);
    setWhy(null);
    const cost = to && d ? sumOf(d, x, to.n) : null;
    AccessibilityInfo.announceForAccessibility(to ? `${to.n} ${x.name}${cost ? `. They pay ${cost.total}` : ''}` : 'Nothing picked');
  };
  const show = async () => {
    if (!pick || busy) return;
    setBusy(true);
    setWhy(null);
    const no = await onMake(pick);
    if (!no) return; // the QR is up in its place
    setBusy(false);
    setPicked(pick);
    setWhy(no.why);
    if (no.reread) load.reload();
  };
  return (
    <DoorSheet title="Add a walk-in" top={top} onClose={onClose}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.body} bounces={false}>
        {!d && !shut && <Text style={styles.quiet}>Loading tickets…</Text>}
        {d && !types.length && <Text style={styles.quiet}>No tickets to sell at the door.</Text>}
        {types.map((x, i) => {
          const n = pick?.id === x.id ? pick.n : 0;
          return (
            <View key={x.id} style={[styles.row, i > 0 && styles.rule]}>
              <View style={styles.rowText}>
                <Text style={styles.name}>{x.name}</Text>
                <Text style={styles.meta}>{figs(typeLine(x), true)}</Text>
              </View>
              {most(x) > 0 && (
                <View style={styles.stepper}>
                  <Circle label={`One fewer ${x.name}`} disabled={busy || n <= fewest(types)} onPress={() => step(x, n - 1)}>
                    <Text style={parts.glyph}>−</Text>
                  </Circle>
                  <Text style={styles.count}>{n}</Text>
                  <Circle label={`One more ${x.name}`} disabled={busy || n >= most(x)} onPress={() => step(x, n + 1)}>
                    <Text style={parts.glyph}>+</Text>
                  </Circle>
                </View>
              )}
            </View>
          );
        })}
        {sum && d && (
          <View style={styles.sums}>
            <Sum label="Tickets" aside={sum.math} amount={sum.price} />
            {sum.fee ? <Sum label="Booking fee" aside={sum.fee.rate} amount={sum.fee.amount} quiet /> : <Text style={[styles.name, styles.grey]}>Booking fee included</Text>}
            <View style={[styles.sum, styles.total]} accessible>
              <Text style={styles.pay}>They pay</Text>
              <Text style={styles.payAmount}>{figs(sum.total, true)}</Text>
            </View>
          </View>
        )}
      </ScrollView>
      {/* Under the scroll, so the button is there at any text size. */}
      <View style={styles.sheetFoot}>
        {d?.minAge && types.length > 0 && <Word tone="amber">{figs(`${d.minAge}+ · check ID`)}</Word>}
        {says && (
          <View style={styles.why} accessibilityRole="alert">
            <View style={[styles.whyDot, { backgroundColor: TONE.amber }]} />
            <Text style={styles.whyText}>{figs(says, true)}</Text>
          </View>
        )}
        {shut ? <Btn main big label="Try again" onPress={load.reload} /> : types.length > 0 && <Btn main big label="Show QR" disabled={!pick || busy} onPress={() => void show()} />}
      </View>
    </DoorSheet>
  );
}

const Sum = ({ label, aside, amount, quiet }: { label: string; aside: string; amount: string; quiet?: boolean }) => (
  <View style={styles.sum} accessible>
    <Text style={[styles.name, quiet && styles.grey]}>
      {label} <Text style={styles.grey}>{figs(aside, true)}</Text>
    </Text>
    <Text style={[styles.name, quiet && styles.grey]}>{figs(amount, true)}</Text>
  </View>
);

// The QR on Pearl, Charcoal on light whatever the theme, with the total under it; once someone has it, what's happening
// in its place. What's above scrolls when the text is large; the buttons stay.
function Paying({ seen, top, foot, onAgain, onOthers }: { seen: Seen; top: number; foot: number; onAgain: () => Promise<void>; onOthers: () => void }) {
  const { width, fontScale } = useWindowDimensions();
  const [busy, setBusy] = useState(false);
  const { sale } = seen;
  const s = saysOf(seen);
  const total = totalOf(sale);
  const what = `${sale.quantity} ${sale.ticketType.name}`;
  const spoken = [s.word, s.line].filter(Boolean).join('. ');
  const wasQr = useRef(false);
  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(s.qr && !wasQr.current ? `Pay now QR. ${total}, ${what}. ${spoken}` : spoken);
    wasQr.current = !!s.qr;
  }, [spoken, s.qr, total, what]);
  const side = Math.min(288, width - 40);
  const stack = fontScale > 1.3;
  const money = (
    <>
      <Text style={styles.big} numberOfLines={1} adjustsFontSizeToFit>
        {figs(total, true)}
      </Text>
      <Text style={styles.what}>{whatFigs(what, sale.quantity)}</Text>
    </>
  );
  return (
    <>
      {!s.qr && <Glow tone={s.tone} />}
      {!s.again && <Awake />}
      <View style={[styles.paying, { top }]}>
        <ScrollView style={styles.fill} contentContainerStyle={[styles.middle, s.qr && styles.high]} bounces={false}>
          {s.qr ? (
            <>
              <View accessible accessibilityRole="image" accessibilityLabel={`Pay now QR for ${what}, ${total}`} accessibilityIgnoresInvertColors style={[styles.plate, { width: side, height: side }]}>
                <Qr link={sale.link} side={side} />
              </View>
              <View style={styles.after}>{money}</View>
            </>
          ) : (
            <>
              <View style={styles.wordRow}>
                <View style={[styles.wordDot, { backgroundColor: TONE[s.tone] }]} />
                <Text style={styles.word} accessibilityRole="header">
                  {s.word}
                </Text>
              </View>
              {s.line && <Text style={styles.line}>{s.line}</Text>}
              <View style={styles.after}>{money}</View>
            </>
          )}
        </ScrollView>
        {s.qr ? (
          <View style={[styles.wait, { marginBottom: foot + 22 }]}>
            <View style={styles.ring} />
            <Text style={styles.waitText}>{s.word}</Text>
          </View>
        ) : (
          <View style={[styles.buttons, stack && styles.stack, { marginBottom: foot }]}>
            <Btn big main={!s.again} grow={!stack} label="Scan others" onPress={onOthers} />
            {s.again && (
              <Btn
                big
                main
                grow={!stack}
                label="New QR"
                disabled={busy}
                onPress={() => {
                  setBusy(true);
                  void onAgain();
                }}
              />
            )}
          </View>
        )}
      </View>
    </>
  );
}

function Qr({ link, side }: { link: string; side: number }) {
  const [q] = useState(() => doorQr(link));
  return (
    <Svg width={side} height={side} viewBox={`${-q.at} ${-q.at} ${q.size} ${q.size}`}>
      <Path d={q.path} fill={palette.charcoal} />
    </Svg>
  );
}

/** The phone stays awake while this is up. */
function Awake() {
  useKeepAwake();
  return null;
}

const styles = StyleSheet.create({
  dim: { backgroundColor: 'rgba(0,0,0,0.55)', zIndex: 3 },
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, zIndex: 4, borderTopLeftRadius: 33, borderTopRightRadius: 33, overflow: 'hidden', paddingTop: 10, paddingHorizontal: 20, borderTopWidth: StyleSheet.hairlineWidth, borderColor: stoneAt(0.14), backgroundColor: color.ground },
  face: { backgroundColor: stoneAt(0.04) },
  grabber: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3, backgroundColor: stoneAt(0.3) },
  sheetHead: { marginTop: 14, flexDirection: 'row', alignItems: 'center', gap: 12 },
  sheetTitle: { flex: 1, fontFamily: font.headline, fontSize: 20, lineHeight: 26, color: color.text },
  scroll: { flexGrow: 0, flexShrink: 1 },
  body: { paddingTop: 12, paddingBottom: 8 },
  quiet: { marginTop: 8, fontFamily: font.text, fontSize: 15, lineHeight: 22, color: stoneAt(0.64) },
  row: { minHeight: 68, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 12 },
  rule: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: stoneAt(0.12) },
  rowText: { flex: 1, minWidth: 0, gap: 2 },
  name: { flexShrink: 1, fontFamily: font.text, fontSize: 16, lineHeight: 22, color: color.text },
  meta: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: stoneAt(0.64) },
  grey: { color: stoneAt(0.64) },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  count: { minWidth: 28, textAlign: 'center', ...figures, fontSize: 24, color: color.text },
  sums: { marginTop: 20, paddingTop: 24, gap: 16, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: stoneAt(0.12) },
  sum: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', columnGap: 16 },
  total: { paddingTop: 16, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: stoneAt(0.4) },
  pay: { fontFamily: font.headline, fontSize: 18, lineHeight: 24, color: color.text },
  payAmount: { fontFamily: font.headline, fontSize: 28, color: color.text },
  sheetFoot: { paddingTop: 16, gap: 16 },
  why: { flexDirection: 'row', gap: 10 },
  whyDot: { marginTop: 7, width: 8, height: 8, borderRadius: 4 },
  whyText: { flex: 1, fontFamily: font.text, fontSize: 15, lineHeight: 22, color: color.text },
  paying: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  fill: { flex: 1 },
  middle: { flexGrow: 1, paddingHorizontal: 20, paddingVertical: 24, alignItems: 'center', justifyContent: 'center' },
  high: { justifyContent: 'flex-start' },
  plate: { borderRadius: 33, overflow: 'hidden', backgroundColor: palette.pearl },
  after: { marginTop: 40, alignItems: 'center', gap: 8 },
  big: { fontFamily: font.headline, fontSize: 44, letterSpacing: -0.88, color: color.text },
  what: { fontFamily: font.text, fontSize: 15, lineHeight: 22, textAlign: 'center', color: color.secondary },
  wordRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12 },
  wordDot: { width: 14, height: 14, borderRadius: 7 },
  word: { flexShrink: 1, fontFamily: font.headline, fontSize: 32, lineHeight: 38, color: color.text },
  line: { marginTop: 12, maxWidth: 270, fontFamily: font.text, fontSize: 16, lineHeight: 23, textAlign: 'center', color: color.secondary },
  wait: { marginHorizontal: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  ring: { width: 10, height: 10, borderRadius: 5, borderWidth: 2, borderColor: color.accent },
  waitText: { flexShrink: 1, fontFamily: font.text, fontSize: 16, lineHeight: 22, color: color.text },
  buttons: { marginHorizontal: 16, flexDirection: 'row', gap: 8 },
  stack: { flexDirection: 'column-reverse' },
});
