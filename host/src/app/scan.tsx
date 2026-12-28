// Event Partner's ticket scanner, the Door (X6), in the new look (EVENT9, plan NB31; boards Scan, Find, DoorCamera,
// DoorOffline and DoorOfflineGroup on the Event Partner canvas, approved 23 Dec 2026) on the X5 check-in API
// (api/src/checkin.ts). Opened from an open event's Scan or Find someone on Events, with the host and the event.
// - The camera full screen: the X, the event and "20 of 33 in" (with " · No signal" while the last request couldn't
//   reach Orbit), and the sound switch on top; Find someone at the foot.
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
// ponytail: no sound yet (the switch is kept; the sounds come with expo-audio), and no offline list (owner Q1): the
// door needs the API. Add a walk-in (EVENT15) and guests in the count (EVENT22) come later.
// Admins open it from Events, an Event lead from their event's Door (EVENT13). Crew land here (board CrewDoor): the Door
// alone, their initials (Account) in place of the X, the title from the door's own read (DoorGuests.title), and the push
// ask. For a lead or Crew, a door that refuses its guests read (API1 not deployed, or the seat ended) shows "Couldn't
// open this door" with no camera; Try again reads it again, or lands them anew once it's no longer one of their seats.
// A door no longer theirs (its seat gone from /me) lands them anew too: the next Crew door, or Crew's name screen.
import type { DoorGuest, DoorGuests, ScanResult } from '@orbit/contract';
import type { Result } from '@orbit/mobile/api';
import { DARK_TINT as DARK, Glass, useAccessibility } from '@orbit/mobile/glass';
import { useLoad } from '@orbit/mobile/load';
import { markOf } from '@orbit/mobile/mark';
import { OrbitSays } from '@orbit/mobile/orbitSays';
import { color, figures, font, groundAt, stoneAt } from '@orbit/mobile/theme';
import { alpha, functional } from '@orbit/tokens';
import { type BarcodeScanningResult, CameraView, useCameraPermissions } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, AppState, Image, Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { admitBody, afterFail, bump, cardText, countLine, type Failure, fresh, fromScan, idLine, left, nameOf, offlineAfter, rowLine, scanFailed, type Shown, type Tone, toneOf, tooLong, withLine } from '../launch/door';
import { adminHosts, eventSeats } from '../launch/hosts';
import { PushAsk } from '../push';
import { api, useSession } from '../session';
import { seenRecently, timeLabel } from '../station/day';
import { figs, Pill } from '../station/ui';
import { isCrew } from '../variant';

// A card's dot, and its glow from the foot of the screen (Lilac a little stronger, as the board has it).
const TONE: Record<Tone, string> = { in: color.accent, amber: functional.amber, red: functional.love };
const GLOW: Record<Tone, number> = { in: 0.5, amber: 0.32, red: 0.32 };
const SAME_MS = 2500;
const UNDO_S = 5;
const ICON = {
  close: require('../../assets/tabs/close.png'),
  sound: require('../../assets/tabs/sound.png'),
  mute: require('../../assets/tabs/mute.png'),
};
type Counts = Pick<DoorGuests, 'booked' | 'in' | 'minAge'>;
const countsOf = ({ booked, in: inside, minAge }: DoorGuests): Counts => ({ booked, in: inside, minAge });
const at = (iso: string) => timeLabel(Date.parse(iso));

const feel = (s: Shown) => {
  const t = toneOf(s);
  void Haptics.notificationAsync(t === 'in' ? Haptics.NotificationFeedbackType.Success : t === 'amber' ? Haptics.NotificationFeedbackType.Warning : Haptics.NotificationFeedbackType.Error);
};
const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

export default function Scanner() {
  const p = useLocalSearchParams<{ hostId: string; eventId: string; title?: string; find?: string }>();
  const base = `/hosts/${p.hostId}`;
  const me = useSession()?.me;
  // Crew on this event: the Door is their whole app, so no X.
  const mine = me ? eventSeats(me).filter((x) => x.eventId === p.eventId) : [];
  const crew = mine.some((x) => x.role === 'crew');
  const notAdmin = !!me && !adminHosts(me).length;
  const insets = useSafeAreaInsets();
  // Asked on the first open, so Scan goes straight to the camera; read again on coming back from Settings.
  const [perm, ask, get] = useCameraPermissions({ request: true });
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => s === 'active' && void get());
    return () => sub.remove();
  }, [get]);
  const [shown, setShown] = useState<(Shown & { text?: string; seq: number }) | null>(null);
  const [n, setN] = useState(1);
  const [undo, setUndo] = useState<number | null>(null);
  const [finding, setFinding] = useState(p.find === '1');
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
  const moved = (from: number, to: number) => setCounts((c) => c && bump(c, from, to));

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
    feel(s);
    setFinding(false);
    setError(null);
    setUndo(s.kind === 'in' ? UNDO_S : null);
    if (s.kind === 'ask') setN(left(s.guest));
    if (text) seen.current.set(text, Date.now());
    setShown({ ...s, text, seq: ++seq.current });
  };
  // A failed admit or undo (door.ts afterFail): a new card, or this one kept, same from and total, with a line to retry.
  const failed = (e: Failure, action: 'admit' | 'undo', g: DoorGuest) => {
    const next = afterFail(e, action);
    if ('show' in next) {
      load.reload();
      return present(next.show, shown?.text);
    }
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    if (!shown) present(fresh(g)); // from Find: the card to retry on
    if (action === 'undo') setUndo(UNDO_S);
    setError(next.retry);
  };

  const onCode = async ({ data }: BarcodeScanningResult) => {
    if (busy.current) return; // not stamped: seen once the request can start
    if (seenRecently(seen.current, data, Date.now(), SAME_MS)) return;
    if (shown?.text === data) return; // the ticket on the card, seen again
    const long = tooLong(data);
    if (long) return present(long, data);
    const r = await once(() => api.authed<ScanResult>('POST', `${base}/check-in/scan`, { eventId: p.eventId, text: data }));
    if (!r) return;
    if (!r.ok) return present(scanFailed(r.error), data);
    const s = fromScan(r.data);
    if (s.kind === 'in') {
      moved(s.before, s.guest.admitted);
      load.reload();
    } else if (!counts) load.reload(); // the read on open got no answer: without it the card can't say to check ID
    present(s, data);
  };
  // Have `count` more of a ticket in, from the count the door last saw.
  const admit = async (g: DoorGuest, count: number) => {
    const r = await once(() => api.authed<DoorGuest>('POST', `${base}/check-in/${g.id}/admit`, admitBody(g, count)));
    if (!r) return;
    if (!r.ok) return failed(r.error, 'admit', g);
    moved(g.admitted, r.data.admitted);
    load.reload();
    present({ kind: 'in', guest: r.data, before: g.admitted }, shown?.text);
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
  // Find, then a ticket: the one for one is let in, a group asked how many, a full one Already in.
  const pick = (g: DoorGuest) => (g.quantity === 1 && g.admitted === 0 ? void admit(g, 1) : present(fresh(g)));
  // The ticket on the card, still in view, stays ignored after Scan next (unless its scan can be tried again).
  const next = () => {
    if (shown?.text && !(shown.kind === 'no' && shown.retry)) seen.current.set(shown.text, Date.now());
    setUndo(null);
    setError(null);
    setShown(null);
  };
  // Find from a settled card only: never while a request is out, a group is being counted or Undo is up.
  const settled = shown?.kind !== 'ask' && undo === null;
  const find = () => {
    if (busy.current || !settled) return;
    next();
    setFinding(true);
  };

  const listening = !finding && shown?.kind !== 'ask' && undo === null;
  // A lead's or Crew's door that answered with a refusal (not just no signal): nothing to scan against.
  const shut = (isCrew || notAdmin) && !!load.error && !load.data && load.status !== 0;
  const camOn = !!perm?.granted && !shut;
  const foot = Math.max(insets.bottom, 22);
  const head = countLine(counts, offline);
  const glow = shown && !finding ? alpha(TONE[toneOf(shown)], GLOW[toneOf(shown)]) : null;
  // This seat ended but another is held (the guard stays open): index picks the next door, or the name screen with none.
  if (me && (isCrew || notAdmin) && !mine.length) return <Redirect href="/" />;

  return (
    <View style={[styles.root, !camOn && styles.dark]}>
      <StatusBar style="light" />
      {camOn && <CameraView style={StyleSheet.absoluteFill} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={listening ? onCode : undefined} />}
      {glow && <View pointerEvents="none" style={[styles.glow, { backgroundImage: `radial-gradient(90% 75% at 50% 100%, ${glow} 0%, transparent 72%)` }]} />}
      <View style={[styles.top, { paddingTop: insets.top + 8 }]}>
        {crew && me ? (
          <Circle label={`${me.name ? `${me.name}, ` : ''}Crew. Account`} onPress={() => router.push('/account')}>
            <Text style={styles.initials}>{markOf({ id: me.id, name: me.name ?? '' }).initials}</Text>
          </Circle>
        ) : (
          <Circle label="Close" onPress={close}>
            <Image source={ICON.close} style={styles.close} />
          </Circle>
        )}
        <View style={styles.mid}>
          <Text style={styles.title} numberOfLines={1}>
            {p.title || load.data?.title || 'Scan a ticket'}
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

      {(shut || (perm && !perm.granted) || crew) && (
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
      {shut || (perm && !perm.granted) ? null : (
        <>
          <View style={styles.finder} pointerEvents="none">
            <View style={[styles.corner, styles.tl]} />
            <View style={[styles.corner, styles.tr]} />
            <View style={[styles.corner, styles.br]} />
            <View style={[styles.corner, styles.bl]} />
          </View>
          {!shown && <Text style={styles.hint}>Point at the QR on their ticket</Text>}
        </>
      )}

      {!shut && !finding && settled && (
        <View style={[styles.findAt, { bottom: foot }]}>
          <Btn label="Find someone" big onPress={find} />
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
      ) : (
        shown && (
          <Card
            key={shown.seq}
            bottom={foot + 70}
            shown={shown}
            minAge={counts?.minAge}
            n={n}
            onN={setN}
            undo={undo ?? undefined}
            error={error}
            onUndo={() => shown.kind === 'in' && void undoIn(shown)}
            onLetIn={() => shown.kind === 'ask' && void admit(shown.guest, n)}
            onNext={next}
            onFind={find}
          />
        )
      )}
    </View>
  );
}

function Circle({ label, selected, disabled, onPress, children }: { label: string; selected?: boolean; disabled?: boolean; onPress: () => void; children: ReactNode }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled }}
      hitSlop={4}
      style={({ pressed }) => [disabled && styles.off, pressed && styles.pressed]}
    >
      <Glass tint={DARK} style={styles.circle}>
        {children}
      </Glass>
    </Pressable>
  );
}

/** A glass pill, 44 tall, or 52 and wide (`big`); `main` is the lighter one: Scan next, Let in. */
function Btn({ label, onPress, main, big, grow, spoken, gone }: { label: ReactNode; onPress: () => void; main?: boolean; big?: boolean; grow?: boolean; spoken?: string; gone?: boolean }) {
  // `gone`: kept in place, invisible and dead, so the button beside it doesn't slide under a late tap.
  return (
    <Pressable
      onPress={onPress}
      disabled={gone}
      accessibilityRole="button"
      accessibilityLabel={spoken}
      accessibilityElementsHidden={gone}
      importantForAccessibility={gone ? 'no-hide-descendants' : 'auto'}
      hitSlop={4}
      style={({ pressed }) => [grow && styles.grow, gone && styles.gone, pressed && styles.pressed]}
    >
      <Glass tint={main ? stoneAt(0.14) : DARK} style={[styles.btn, big && styles.big, main && styles.main]}>
        <Text style={[styles.btnText, big && styles.bigText]}>{label}</Text>
      </Glass>
    </Pressable>
  );
}

// One result, rising over the camera with its colour as a dot; the glow is the screen's.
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
  const still = useAccessibility('reduceMotionChanged');
  const [rise] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (still) rise.setValue(1);
    else Animated.timing(rise, { toValue: 1, duration: 260, useNativeDriver: true }).start();
  }, [rise, still]);
  // A card's buttons wait a moment, so the second half of a double tap on the last card's button lands on nothing.
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setArmed(true), 350);
    return () => clearTimeout(t);
  }, []);
  const tap = (f: () => void) => () => armed && f();
  const s = p.shown;
  // ponytail: figs() sets every number in the word and line in figures, a digit in a guest's name too; split the name
  // out if that ever shows.
  const { word, line } = cardText(s, at);
  const id = idLine(s, p.minAge);
  const party = withLine(s);
  useEffect(() => AccessibilityInfo.announceForAccessibility([word, id, line].filter(Boolean).join('. ')), [word, id, line]); // VoiceOver; TalkBack has the live region
  const retry = s.kind === 'no' && s.retry;
  return (
    <Animated.View
      accessibilityLiveRegion="assertive"
      style={[styles.card, { bottom: p.bottom }, { opacity: rise, transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) }] }]}
    >
      <Glass style={StyleSheet.absoluteFill} />
      <View style={[StyleSheet.absoluteFill, styles.cardShade]} />
      <View style={styles.wordRow}>
        <View style={[styles.dot, { backgroundColor: TONE[toneOf(s)] }]} />
        <Text style={styles.word} accessibilityRole="header">
          {figs(word)}
        </Text>
      </View>
      {id && (
        <View style={styles.wordRow}>
          <View style={[styles.dot, { backgroundColor: TONE.amber }]} />
          <Text style={styles.word}>{figs(id)}</Text>
        </View>
      )}
      <Text style={styles.line}>{figs(line)}</Text>
      {/* Up to 9 names of 60 letters: past six lines the rest is in Find, and the card stays on a small phone. */}
      {party && <Text style={styles.line} numberOfLines={6}>{figs(party)}</Text>}
      {s.kind === 'ask' ? (
        <View style={styles.actions}>
          <Circle label="Fewer here" disabled={p.n <= 1} onPress={tap(() => p.onN(p.n - 1))}>
            <Text style={styles.glyph}>−</Text>
          </Circle>
          <Text style={styles.count}>{p.n}</Text>
          <Circle label="More here" disabled={p.n >= left(s.guest)} onPress={tap(() => p.onN(p.n + 1))}>
            <Text style={styles.glyph}>+</Text>
          </Circle>
          <Btn main big grow label={figs(`Let ${p.n} in`)} spoken={`Let ${p.n} in`} onPress={tap(p.onLetIn)} />
        </View>
      ) : (
        <View style={styles.actions}>
          {s.kind === 'in' && <Btn big label="Undo" gone={p.undo === undefined} onPress={tap(p.onUndo)} />}
          {s.kind === 'no' && s.find && <Btn big label="Find someone" onPress={tap(p.onFind)} />}
          <Btn main big grow label={retry ? 'Scan again' : 'Scan next'} onPress={tap(p.onNext)} />
        </View>
      )}
      {p.error && (
        <Text style={styles.err} accessibilityRole="alert">
          {p.error}
        </Text>
      )}
    </Animated.View>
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
  const insets = useSafeAreaInsets();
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
    <>
      <Pressable style={[StyleSheet.absoluteFill, styles.dim]} onPress={p.onClose} accessible={false} importantForAccessibility="no" />
      <View accessibilityViewIsModal style={[styles.find, { top: p.top, paddingBottom: insets.bottom }]}>
        <View style={[StyleSheet.absoluteFill, styles.findFace]} />
        <View style={styles.grabber} />
        <View style={styles.findHead}>
          <Text style={styles.findTitle} accessibilityRole="header">
            Find someone
          </Text>
          <Circle label="Close" onPress={p.onClose}>
            <Image source={ICON.close} style={styles.close} />
          </Circle>
        </View>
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
      </View>
    </>
  );
}

const CORNER = 36;
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  dark: { backgroundColor: color.ground },
  grow: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.75 },
  off: { opacity: 0.4 },
  gone: { opacity: 0 },
  glow: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 460 },
  top: { position: 'absolute', top: 0, left: 20, right: 20, zIndex: 2, flexDirection: 'row', alignItems: 'center', gap: 12 },
  mid: { flex: 1, minWidth: 0, alignItems: 'center', gap: 2 },
  title: { fontFamily: font.headline, fontSize: 17, lineHeight: 22, color: color.text },
  sub: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  circle: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  close: { width: 14, height: 14, tintColor: color.text },
  initials: { ...figures, fontSize: 14, color: color.text },
  mark: { width: 20, height: 20, tintColor: color.text },
  glyph: { fontFamily: font.label, fontSize: 20, lineHeight: 24, color: color.text },
  ask: { position: 'absolute', left: 0, right: 0 },
  finder: { position: 'absolute', alignSelf: 'center', top: '23%', width: 240, height: 240 },
  corner: { position: 'absolute', width: CORNER, height: CORNER, borderColor: color.text },
  tl: { top: 0, left: 0, borderTopWidth: 3, borderLeftWidth: 3, borderTopLeftRadius: 22 },
  tr: { top: 0, right: 0, borderTopWidth: 3, borderRightWidth: 3, borderTopRightRadius: 22 },
  br: { bottom: 0, right: 0, borderBottomWidth: 3, borderRightWidth: 3, borderBottomRightRadius: 22 },
  bl: { bottom: 0, left: 0, borderBottomWidth: 3, borderLeftWidth: 3, borderBottomLeftRadius: 22 },
  hint: { position: 'absolute', top: '23%', marginTop: 264, left: 20, right: 20, textAlign: 'center', fontFamily: font.text, fontSize: 15, lineHeight: 22, color: color.text },
  findAt: { position: 'absolute', alignSelf: 'center' },
  btn: { height: 44, paddingHorizontal: 18, borderRadius: 22, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: stoneAt(0.22) },
  big: { height: 52, paddingHorizontal: 22, borderRadius: 26 },
  main: { borderColor: stoneAt(0.24) },
  btnText: { fontFamily: font.label, fontSize: 15, color: color.text },
  bigText: { fontSize: 16 },
  card: { position: 'absolute', left: 16, right: 16, zIndex: 3, borderRadius: 33, overflow: 'hidden', padding: 20, gap: 6, borderWidth: StyleSheet.hairlineWidth, borderColor: stoneAt(0.16) },
  cardShade: { backgroundColor: groundAt(0.86) },
  wordRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  dot: { width: 12, height: 12, borderRadius: 6 },
  word: { flexShrink: 1, fontFamily: font.headline, fontSize: 24, lineHeight: 30, color: color.text },
  line: { marginLeft: 22, fontFamily: font.text, fontSize: 15, lineHeight: 22, color: color.secondary },
  count: { minWidth: 28, textAlign: 'center', ...figures, fontSize: 28, color: color.text },
  actions: { marginTop: 14, flexDirection: 'row', alignItems: 'center', gap: 8 },
  err: { marginTop: 6, fontFamily: font.text, fontSize: 14, lineHeight: 20, color: color.text },
  dim: { backgroundColor: 'rgba(0,0,0,0.55)', zIndex: 3 },
  find: { position: 'absolute', left: 0, right: 0, bottom: 0, zIndex: 4, borderTopLeftRadius: 33, borderTopRightRadius: 33, overflow: 'hidden', paddingTop: 10, paddingHorizontal: 20, borderTopWidth: StyleSheet.hairlineWidth, borderColor: stoneAt(0.14), backgroundColor: color.ground },
  findFace: { backgroundColor: stoneAt(0.04) },
  grabber: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3, backgroundColor: stoneAt(0.3) },
  findHead: { marginTop: 14, flexDirection: 'row', alignItems: 'center', gap: 12 },
  findTitle: { flex: 1, fontFamily: font.headline, fontSize: 20, lineHeight: 26, color: color.text },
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
