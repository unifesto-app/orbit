// Event Partner's ticket scanner, the Door (X6), in the new look (EVENT9, plan NB31; boards Scan, Find, DoorCamera,
// DoorOffline and DoorOfflineGroup on the Event Partner canvas, approved 23 Dec 2026) on the X5 check-in API
// (api/src/checkin.ts). Opened from an open event's Scan or Find someone on Events, with the host and the event.
// - The camera full screen: the X, the event and "20 of 33 in" (with " · No signal" while the last request couldn't
//   reach Orbit), and the sound switch on top; Find someone and Add a walk-in at the foot.
// - One result at a time rises over the camera, its colour a dot and a glow from the foot (door.ts toneOf): in and How
//   many are here? in Lilac (the accent), Already in, Too early and no signal in amber, a refusal in red. A haptic on
//   every result.
// - A ticket for one is in on the scan, with Undo for 5 seconds. A group asks how many are here and lets nobody in until
//   the tap. If another door moved the count meanwhile (409 `changed`), the card shows the fresh count and asks again.
// - An 18+ or 21+ event's In and How many are here? say to check ID, in the card's big words (APP17). A fest booking's cards
//   and its row in Find name who the booker is bringing (APP18).
// - The same code, seen again within 2.5 seconds, is ignored (station/day.ts seenRecently), and the card's own ticket
//   stays ignored while it's still in view after Scan next; no new ticket replaces the card while it's counting heads,
//   Undo is up or a request is out. A scan that gets no answer is "Couldn't check this ticket" with Scan again; an admit
//   or undo that fails keeps its card, with a line, for a safe retry.
// - Camera off: Allow camera, or Open Settings once iOS won't ask again.
// - Find: name, or a whole phone number, email or the code, from 2 characters; a row lets them in (a group asks how
//   many) or undoes one.
// - Add a walk-in (EVENT15; doorWalkIn.tsx, launch/doorSale.ts): their ticket and how many, then a Pay now QR in the
//   camera's place, with the X closing that and not the Door. Paid, everyone on it is let in by the same admit, and the
//   In card says what they paid; money that went back is a red card.
// ponytail: no sound yet (the switch is kept; the sounds come with expo-audio), and no offline list (owner Q1): the
// door needs the API. Guests in the count (EVENT22) come later.
// Admins open it from Events, an Event lead from their event's Door (EVENT13), and either from Account when they're
// Crew on another host's event. Crew and nothing more land here (board CrewDoor): the Door alone, their initials
// (Account) in place of the X, and the push ask. With no title given, it's the door's own read's (DoorGuests.title). For
// anyone but this host's Admins, a door that refuses its guests read (API1 not deployed, or the seat ended) shows "Couldn't
// open this door" with no camera; Try again reads it again, or lands them anew once it's no longer one of their seats.
// A door no longer theirs (its seat gone from /me) lands them anew too.
import type { DoorGuest, DoorGuests, ScanResult, TeamEvent } from '@orbit/contract';
import type { Result } from '@orbit/mobile/api';
import { useLoad } from '@orbit/mobile/load';
import { markOf } from '@orbit/mobile/mark';
import { OrbitSays } from '@orbit/mobile/orbitSays';
import { color, figures, font, stoneAt } from '@orbit/mobile/theme';
import { type BarcodeScanningResult, CameraView } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { Image, Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DoorSheet, useWalkIn, WalkIn } from '../doorWalkIn';
import { admitBody, afterFail, bump, cardText, countLine, type Failure, fresh, fromScan, idLine, left, nameOf, offlineAfter, rowLine, scanFailed, type Shown, toneOf, tooLong, withLine } from '../launch/door';
import { type Over, paidSays, sold, wentBack } from '../launch/doorSale';
import { adminHosts, crewOnly, eventSeats } from '../launch/hosts';
import { clearDoor, showDoor } from '../launch/widgets';
import { PushAsk } from '../push';
import { Btn, Circle, feel, Finder, Glow, HowMany, ICON, ResultCard, SAME_MS, styles as parts, useCamera, Word } from '../scanner';
import { api, useSession } from '../session';
import { seenRecently, timeLabel } from '../station/day';
import { figs, Pill } from '../station/ui';

const UNDO_S = 5;
type Counts = Pick<DoorGuests, 'booked' | 'in' | 'minAge'> & { at?: number }; // `at`: when the API gave them; none once moved here
const countsOf = ({ booked, in: inside, minAge }: DoorGuests): Counts => ({ booked, in: inside, minAge, at: Date.now() });
const at = (iso: string) => timeLabel(Date.parse(iso));

const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

/** Keyed by event: a link to another door (src/links.ts) starts afresh, never on the last one's counts and card. */
export default function Scan() {
  const { eventId } = useLocalSearchParams<{ eventId: string }>();
  return <Scanner key={eventId} />;
}

function Scanner() {
  const p = useLocalSearchParams<{ hostId: string; eventId: string; title?: string; find?: string }>();
  const base = `/hosts/${p.hostId}`;
  const me = useSession()?.me;
  const mine = me ? eventSeats(me).filter((x) => x.eventId === p.eventId) : [];
  const crew = !!me && crewOnly(me); // the Door is their whole app, so no X
  const notAdmin = !!me && !adminHosts(me).some((h) => h.id === p.hostId); // an Admin elsewhere may be Crew here
  const insets = useSafeAreaInsets();
  const [perm, ask] = useCamera();
  const [shown, setShown] = useState<(Shown & { text?: string; seq: number }) | null>(null);
  const [n, setN] = useState(1);
  const [undo, setUndo] = useState<number | null>(null);
  const [finding, setFinding] = useState(!!p.find);
  const [sound, setSound] = useState(true);
  const [error, setError] = useState<string | null>(null); // an admit or undo to try again
  const [offline, setOffline] = useState(false); // the last request got no answer
  const heard = <T,>(r: Result<T>) => setOffline(offlineAfter(r));
  const seen = useRef(new Map<string, number>());
  const busy = useRef(false);
  const seq = useRef(0);

  // The counts, and the event's age: read on open and with every Find, moved by each admit and undo here in between.
  const load = useLoad<DoorGuests>(p.eventId ? `door|${p.eventId}` : null, () =>
    api.authed<DoorGuests>('GET', `${base}/events/${p.eventId}/guests`).then((r) => (heard(r), r)),
  );
  const [counts, setCounts] = useState<Counts | null>(null);
  useEffect(() => {
    if (load.data) setCounts(countsOf(load.data));
  }, [load.data]);
  const moved = (from: number, to: number) => setCounts((c) => c && { ...bump(c, from, to), at: undefined });
  // The same count on the Door widget and Live Activity (launch/widgets.ts).
  const title = p.title || load.data?.title;
  const inside = counts?.in;
  const booked = counts?.booked;
  const countedAt = counts?.at;
  useEffect(() => {
    if (!title || inside === undefined || booked === undefined) return;
    void showDoor({ hostId: p.hostId, eventId: p.eventId, title }, { in: inside, booked, at: countedAt }, () =>
      api.authed<TeamEvent>('GET', `/events/${p.eventId}`),
    );
  }, [p.hostId, p.eventId, title, inside, booked, countedAt]);

  useEffect(() => {
    if (undo === null) return;
    const tick = setTimeout(() => setUndo((u) => (u !== null && u > 1 ? u - 1 : null)), 1000);
    return () => clearTimeout(tick);
  }, [undo]);

  // One request at a time: a second scan or tap while one is out is dropped.
  const once = async <T,>(f: () => Promise<Result<T>>) => {
    if (busy.current) return null;
    busy.current = true;
    try {
      const r = await f();
      heard(r);
      return r;
    } finally {
      busy.current = false;
    }
  };
  const present = (s: Shown, text?: string) => {
    feel(toneOf(s));
    setFinding(false);
    walk.close();
    setError(null);
    setUndo(s.kind === 'in' ? UNDO_S : null);
    if (s.kind === 'ask') setN(left(s.guest));
    if (text) seen.current.set(text, Date.now());
    setShown({ ...s, text, seq: ++seq.current });
  };
  // A failed admit or undo (door.ts afterFail): a new card, or this one kept, same from and total, with a line to retry.
  const failed = (e: Failure, action: 'admit' | 'undo', g: DoorGuest, paid?: string) => {
    const next = afterFail(e, action);
    if ('show' in next) {
      load.reload();
      return present(next.show, shown?.text);
    }
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    const card = fresh(g);
    if (!shown) present(card.kind === 'ask' ? { ...card, paid } : card); // from Find or a walk-in: the card to retry on
    if (action === 'undo') setUndo(UNDO_S);
    setError(next.retry);
  };

  const onCode = async ({ data }: BarcodeScanningResult) => {
    if (busy.current || walk.up.current) return; // not stamped: seen once the request can start
    if (seenRecently(seen.current, data, Date.now(), SAME_MS)) return;
    if (shown?.text === data) return; // the ticket on the card, seen again
    const long = tooLong(data);
    if (long) return present(long, data);
    const r = await once(() => api.authed<ScanResult>('POST', `${base}/check-in/scan`, { eventId: p.eventId, text: data }));
    if (!r) return;
    if (!r.ok) return present(scanFailed(r.error), data);
    if (r.data.result === 'ended') clearDoor();
    const s = fromScan(r.data);
    if (s.kind === 'in') {
      moved(s.before, s.guest.admitted);
      load.reload();
    } else if (!counts) load.reload(); // the read on open got no answer: without it the card can't say to check ID
    present(s, data);
  };
  // Have `count` more of a ticket in, from the count the door last saw.
  const admit = async (g: DoorGuest, count: number, paid?: string) => {
    const r = await once(() => api.authed<DoorGuest>('POST', `${base}/check-in/${g.id}/admit`, admitBody(g, count)));
    if (!r) return;
    if (!r.ok) return failed(r.error, 'admit', g, paid);
    moved(g.admitted, r.data.admitted);
    load.reload();
    present({ kind: 'in', guest: r.data, before: g.admitted, paid }, shown?.text);
  };
  const undoIn = async (s: Extract<Shown, { kind: 'in' }>) => {
    const r = await once(() => api.authed<DoorGuest>('POST', `${base}/check-in/${s.guest.id}/undo`, { from: s.guest.admitted, total: s.before }));
    if (!r) return;
    if (!r.ok) return failed(r.error, 'undo', s.guest);
    moved(s.guest.admitted, r.data.admitted);
    load.reload();
    setUndo(null);
    setError(null);
    setShown(null);
  };
  // A walk-in's sale is over, told once (doorSale.ts follower): everyone on it is in, or their money went back. Their QR's
  // screen stays up until the card is.
  const walk = useWalkIn({
    base,
    eventId: p.eventId,
    onHeard: heard,
    onOver: async (s: Over) => {
      if (s.state === 'refunded') return present(wentBack(s.reason));
      setCounts((c) => c && { ...sold(c, s.guest), at: undefined });
      if (left(s.guest) > 0) return admit(s.guest, left(s.guest), paidSays(s));
      load.reload();
      present(fresh(s.guest)); // in already, at another door
    },
  });
  // Find, then a ticket: the one for one is let in, a group asked how many, a full one Already in.
  const pick = (g: DoorGuest) => (g.quantity === 1 && g.admitted === 0 ? void admit(g, 1) : present(fresh(g)));
  // The ticket on the card, still in view, stays ignored after Scan next (unless its scan can be tried again).
  const next = () => {
    if (shown?.text && !(shown.kind === 'no' && shown.retry)) seen.current.set(shown.text, Date.now());
    setUndo(null);
    setError(null);
    setShown(null);
  };
  // Find and Add a walk-in from a settled card only: never while a request is out, a group is being counted or Undo is up.
  const settled = shown?.kind !== 'ask' && undo === null;
  const from = (open: () => void) => () => {
    if (busy.current || !settled || walk.justClosed()) return;
    next();
    open();
  };
  const find = from(() => setFinding(true));
  // Find asked for by a link while the scanner is up, each ask its own value (src/linkHost.tsx): opened once the card
  // settles. A walk-in's sheet makes way; one at their QR doesn't, and the ask is dropped.
  const askedFind = useRef(p.find);
  useEffect(() => {
    if (p.find === askedFind.current) return;
    const paying = walk.at?.on === 'sale';
    if (p.find && !paying && (busy.current || !settled)) return; // looked at again on the next render
    askedFind.current = p.find;
    if (!p.find || paying) return;
    walk.close();
    next();
    setFinding(true);
  });

  const listening = !finding && !walk.at && shown?.kind !== 'ask' && undo === null;
  // A lead's or Crew's door that answered with a refusal (not just no signal): nothing to scan against.
  const shut = notAdmin && !!load.error && !load.data && load.status !== 0;
  const paying = walk.at?.on === 'sale'; // their QR, or how it's going, in the camera's place
  const camOn = !!perm?.granted && !shut && !paying;
  const foot = Math.max(insets.bottom, 22);
  const [footTall, setFootTall] = useState(52); // two rows when the text is large: a card stays above them
  const head = countLine(counts, offline);
  // This seat ended but another is held (the guard stays open): index picks where they land now. A host's Admin came from
  // Account, over their tabs, and goes back there: index would open the tabs a second time.
  const ended = notAdmin && !mine.length;
  const toAccount = ended && adminHosts(me).length > 0;
  useEffect(() => {
    if (toAccount) close();
  }, [toAccount]);
  useEffect(() => {
    if (ended) walk.close(); // the seat went: nothing more is read, or let in, from it
  });
  if (ended) return toAccount ? null : <Redirect href="/" />;

  return (
    <View style={[styles.root, !camOn && styles.dark]}>
      <StatusBar style="light" />
      {camOn && <CameraView style={StyleSheet.absoluteFill} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={listening ? onCode : undefined} />}
      {shown && !finding && !walk.at && <Glow tone={toneOf(shown)} />}
      <View style={[styles.top, { paddingTop: insets.top + 8 }]}>
        {paying ? (
          <Circle label="Close" onPress={walk.close}>
            <Image source={ICON.close} style={styles.close} />
          </Circle>
        ) : crew && me ? (
          <Circle label={`${me.name ? `${me.name}, ` : ''}Crew. Account`} onPress={() => walk.justClosed() || router.push('/account')}>
            <Text style={styles.initials}>{markOf({ id: me.id, name: me.name ?? '' }).initials}</Text>
          </Circle>
        ) : (
          <Circle label="Close" onPress={() => walk.justClosed() || close()}>
            <Image source={ICON.close} style={styles.close} />
          </Circle>
        )}
        <View style={styles.mid}>
          <Text style={styles.title} numberOfLines={1}>
            {title || 'Scan a ticket'}
          </Text>
          {!!head && (
            <Text style={styles.sub} accessibilityLiveRegion="polite">
              {figs(head)}
            </Text>
          )}
        </View>
        <Circle label="Sound" selected={sound} onPress={() => setSound(!sound)}>
          <Image source={sound ? ICON.sound : ICON.mute} style={styles.mark} />
        </Circle>
      </View>

      {!paying && (shut || (perm && !perm.granted) || crew) && (
        <View style={[styles.ask, { top: insets.top + 84 }]}>
          {shut ? (
            <OrbitSays
              top={0}
              title="Couldn’t open this door"
              text={load.error!.message}
              answers={[{ label: 'Try again', onPress: () => (mine.length ? load.reload() : router.replace('/')) }]}
            />
          ) : (
            perm &&
            !perm.granted && (
              <OrbitSays
                top={0}
                title="The camera’s off"
                text="Scanning needs it. Find someone works without it."
                answers={[perm.canAskAgain ? { label: 'Allow camera', onPress: () => void ask() } : { label: 'Open Settings', onPress: () => void Linking.openSettings() }]}
              />
            )
          )}
          {crew && <PushAsk />}
        </View>
      )}
      {paying || shut || (perm && !perm.granted) ? null : <Finder hint={!shown} />}

      {!shut && !finding && !walk.at && settled && (
        <View style={[styles.doorFoot, { bottom: foot }]} onLayout={(e) => setFootTall(e.nativeEvent.layout.height)}>
          <Btn label="Find someone" big onPress={find} />
          <Btn label="Add a walk-in" big onPress={from(walk.open)} />
        </View>
      )}

      {finding ? (
        <Find
          top={insets.top + 64}
          path={`${base}/events/${p.eventId}/guests`}
          undoPath={(id) => `${base}/check-in/${id}/undo`}
          onCounts={setCounts}
          onHeard={heard}
          onPick={pick}
          onClose={() => setFinding(false)}
        />
      ) : walk.at ? (
        <WalkIn walk={walk} path={`${base}/events/${p.eventId}/door-tickets`} top={insets.top + 64} foot={foot} onHeard={heard} />
      ) : (
        shown && (
          <Card
            key={shown.seq}
            bottom={foot + footTall + 18}
            shown={shown}
            minAge={counts?.minAge}
            n={n}
            onN={setN}
            undo={undo ?? undefined}
            error={error}
            onUndo={() => shown.kind === 'in' && void undoIn(shown)}
            onLetIn={() => shown.kind === 'ask' && void admit(shown.guest, n, shown.paid)}
            onNext={next}
            onFind={find}
          />
        )
      )}
    </View>
  );
}

// One result, in the frame both scanners share (scanner.tsx).
function Card(p: {
  bottom: number;
  shown: Shown;
  minAge?: number | null;
  error: string | null;
  n: number;
  onN: (n: number) => void;
  undo?: number;
  onUndo: () => void;
  onLetIn: () => void;
  onNext: () => void;
  onFind: () => void;
}) {
  const s = p.shown;
  // ponytail: figs() sets every number in the word and line in figures, a digit in a guest's name too; split the name
  // out if that ever shows.
  const { word, line } = cardText(s, at);
  const id = idLine(s, p.minAge);
  const party = withLine(s);
  const retry = s.kind === 'no' && s.retry;
  return (
    <ResultCard bottom={p.bottom} tone={toneOf(s)} word={figs(word)} spoken={[word, id, line].filter(Boolean).join('. ')} error={p.error}>
      {(tap) => (
        <>
          {id && <Word tone="amber">{figs(id)}</Word>}
          {/* What a walk-in just paid shows with Hide amounts on too. */}
          <Text style={styles.line}>{figs(line, s.kind === 'in')}</Text>
          {/* Up to 9 names of 60 letters: past six lines the rest is in Find, and the card stays on a small phone. */}
          {party && <Text style={styles.line} numberOfLines={6}>{figs(party)}</Text>}
          {s.kind === 'ask' ? (
            <HowMany n={p.n} max={left(s.guest)} onN={p.onN} label={figs(`Let ${p.n} in`)} onLetIn={p.onLetIn} tap={tap} />
          ) : (
            <View style={styles.actions}>
              {s.kind === 'in' && <Btn big label="Undo" gone={p.undo === undefined} onPress={tap(p.onUndo)} />}
              {s.kind === 'no' && s.find && <Btn big label="Find someone" onPress={tap(p.onFind)} />}
              <Btn main big grow label={retry ? 'Scan again' : 'Scan next'} onPress={tap(p.onNext)} />
            </View>
          )}
        </>
      )}
    </ResultCard>
  );
}

// Find by part of a name, or a whole phone number, email or code, from 2 characters, among the event's bookings. A row
// opens as a scan of it would; Undo takes one back out.
function Find(p: {
  top: number;
  path: string;
  undoPath: (id: string) => string;
  onCounts: (c: Counts) => void;
  onHeard: (r: Result<unknown>) => void;
  onPick: (g: DoorGuest) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState('');
  const [term, setTerm] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setTerm(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);
  const load = useLoad<DoorGuests>(
    term.length >= 2 ? `find|${p.path}|${term}` : null,
    () => api.authed<DoorGuests>('GET', `${p.path}?q=${encodeURIComponent(term)}`).then((r) => (p.onHeard(r), r)),
    { keep: true },
  );
  const { onCounts } = p;
  useEffect(() => {
    if (load.data) onCounts(countsOf(load.data));
  }, [load.data, onCounts]);
  // A row undone here shows its new count until the next search.
  const [patch, setPatch] = useState<Record<string, DoorGuest>>({});
  useEffect(() => setPatch({}), [load.data]); // fresh rows replace what was patched
  const [error, setError] = useState<string | null>(null);
  const undoOne = async (g: DoorGuest) => {
    setError(null);
    const r = await api.authed<DoorGuest>('POST', p.undoPath(g.id), { from: g.admitted, total: g.admitted - 1 });
    p.onHeard(r);
    const now = r.ok ? r.data : (r.error as Failure).guest;
    if (now) setPatch((x) => ({ ...x, [g.id]: now }));
    if (!r.ok) setError(r.error.message);
    else load.reload(); // the counts
  };
  const rows = term.length < 2 ? [] : (load.data?.guests ?? []).map((g) => patch[g.id] ?? g);
  const none = q.trim().length < 2 ? 'Type 2 letters or more' : load.data && rows.length === 0 && term === q.trim() ? 'No booking matches. Try a phone number or the ticket code.' : null;
  const err = error ?? (term.length >= 2 ? load.error?.message : null);
  return (
    <DoorSheet title="Find someone" top={p.top} tall onClose={p.onClose}>
      <TextInput
        value={q}
        onChangeText={setQ}
        autoFocus
        autoCorrect={false}
        autoCapitalize="words"
        placeholder="Name, phone, email or ticket code"
        placeholderTextColor={stoneAt(0.64)}
        accessibilityLabel="Find a booking"
        style={styles.search}
      />
      {!!err && <Text style={styles.err}>{err}</Text>}
      <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" automaticallyAdjustKeyboardInsets contentContainerStyle={styles.list}>
        {none ? (
          <Text style={styles.none}>{none}</Text>
        ) : (
          rows.map((g, i) => {
            const first = nameOf(g).split(/\s+/)[0];
            return (
              <View key={g.id} style={[styles.row, i > 0 && styles.rule]}>
                <View style={styles.rowText}>
                  <Text style={styles.rowName}>{nameOf(g)}</Text>
                  <View style={styles.metaRow}>
                    {left(g) === 0 && <View style={styles.inDot} />}
                    <Text style={styles.rowMeta}>{figs(rowLine(g))}</Text>
                  </View>
                </View>
                {g.admitted > 0 && <Pill label="Undo" spoken={`Undo one for ${first}`} onPress={() => void undoOne(g)} />}
                {left(g) > 0 && <Pill label="Let in" spoken={`Let ${first} in`} onPress={() => p.onPick(g)} />}
              </View>
            );
          })
        )}
      </ScrollView>
    </DoorSheet>
  );
}

const own = StyleSheet.create({
  initials: { ...figures, fontSize: 14, color: color.text },
  doorFoot: { position: 'absolute', left: 16, right: 16, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 },
  search: { marginTop: 20, height: 52, borderRadius: 26, paddingHorizontal: 20, borderWidth: StyleSheet.hairlineWidth, borderColor: stoneAt(0.22), backgroundColor: stoneAt(0.06), color: color.text, fontFamily: font.text, fontSize: 16 },
  list: { paddingTop: 16, paddingBottom: 40 },
  none: { marginTop: 8, fontFamily: font.text, fontSize: 15, lineHeight: 22, color: stoneAt(0.64) },
  row: { minHeight: 72, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 12 },
  rule: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: stoneAt(0.12) },
  rowText: { flex: 1, minWidth: 0, gap: 2 },
  rowName: { fontFamily: font.text, fontSize: 16, lineHeight: 22, color: color.text },
  metaRow: { flexDirection: 'row', gap: 6 },
  inDot: { marginTop: 5, width: 8, height: 8, borderRadius: 4, backgroundColor: color.accent },
  rowMeta: { flexShrink: 1, fontFamily: font.text, fontSize: 13, lineHeight: 18, color: stoneAt(0.64) },
});
// The shared parts' styles, and this screen's own.
const styles = { ...parts, ...own };
