// Play Partner's Scan (PLAY14, Take 20, approved 29 Dec 2026): a player's slot ticket, by its QR or its 8-character code, on
// POST /venues/:hostId/check-in/scan. Opened from Today by an Admin or Desk, for the venue they're on. It looks and acts as
// Event Partner's Door (scan.tsx; the shared parts are in scanner.tsx); what a card says is station/checkin.ts.
// - One, or a pitch or court booked whole, is in on the scan. Several ask how many are here and let nobody in until the tap.
// - One request at a time; the same QR is ignored for 2.5 seconds and while it's the card's own; no scan replaces the card
//   while it's asking. A Let in that fails keeps its card and count, so the retry sends the same total.
// - Type the code: the same scan, on a card high enough to clear the keyboard. One refused or not sent stays typed.
// - The seat ending or the venue changing closes it, so nothing is scanned for another venue.
// ponytail: no Undo (the API has none for slots), and no sound yet (the switch is kept, as the Door's is).
import type { Result } from '@orbit/mobile/api';
import { OrbitSays } from '@orbit/mobile/orbitSays';
import { color, font, stoneAt } from '@orbit/mobile/theme';
import { type BarcodeScanningResult, CameraView } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { Redirect, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, Image, Linking, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { offlineAfter } from '../launch/door';
import { Btn, CardFace, Circle, feel, Finder, Glow, HowMany, ICON, ResultCard, SAME_MS, styles, useCamera } from '../scanner';
import { api } from '../session';
import { admitFailed, admitTotal, cardText, codeOf, codeReady, fromScan, left, letIn, scanFailed, type Shown, tooLong, toneOf } from '../station/checkin';
import { counter } from '../station/counter';
import { seenRecently } from '../station/day';
import { useStation } from '../station/state';
import { close, figs } from '../station/ui';

export default function CheckIn() {
  const { seat, load } = useStation();
  const [hostId] = useState(seat?.hostId); // the venue it opened on
  const moved = seat?.hostId !== hostId;
  useFocusEffect(
    useCallback(() => {
      if (moved) close();
    }, [moved]),
  );
  const insets = useSafeAreaInsets();
  const [perm, ask] = useCamera();
  const [shown, setShown] = useState<(Shown & { text?: string; seq: number }) | null>(null);
  const [n, setN] = useState(1);
  const [typing, setTyping] = useState(false);
  const [code, setCode] = useState('');
  const [sending, setSending] = useState(false);
  const [sound, setSound] = useState(true);
  const [error, setError] = useState<string | null>(null); // a Let in to try again
  const [offline, setOffline] = useState(false); // the last request got no answer
  const seen = useRef(new Map<string, number>());
  const busy = useRef(false);
  const seq = useRef(0);
  // Android's back on the code card is its Cancel, not the way out.
  useEffect(() => {
    if (!typing) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => (setTyping(false), setCode(''), true));
    return () => sub.remove();
  }, [typing]);
  if (!seat) return <Redirect href="/" />;
  if (moved) return null;
  const desk = counter(seat.hostId, api.authed);

  // One request at a time: a second scan or tap while one is out is dropped.
  const once = async <T,>(f: () => Promise<Result<T>>) => {
    if (busy.current) return null;
    busy.current = true;
    setSending(true);
    try {
      const r = await f();
      setOffline(offlineAfter(r));
      return r;
    } finally {
      busy.current = false;
      setSending(false);
    }
  };
  const present = (s: Shown, text?: string) => {
    feel(toneOf(s));
    setTyping(false);
    setError(null);
    if (s.kind === 'ask') setN(left(s.claim));
    if (text) seen.current.set(text, Date.now());
    setShown({ ...s, text, seq: ++seq.current });
  };
  // A QR's text or a typed code, checked; null when another request was out.
  const check = async (text: string, typed = false) => {
    const r = await once(() => desk.scan(text));
    if (!r) return null;
    const s = r.ok ? fromScan(r.data, Date.now()) : scanFailed(r, typed);
    // Today's rows, once someone is in; the day too while it hasn't loaded (it names the stations), or when the seat may
    // have ended (state.tsx reads the account again on its 404).
    if (s.kind === 'in' || !load.data || (!r.ok && r.status === 404)) load.reload();
    return s;
  };
  const onQr = async ({ data }: BarcodeScanningResult) => {
    if (busy.current) return; // not stamped: seen once the request can start
    if (seenRecently(seen.current, data, Date.now(), SAME_MS)) return;
    if (shown?.text === data) return; // the ticket on the card, seen again
    const s = tooLong(data) ?? (await check(data));
    if (s) present(s, data);
  };
  const onCode = async () => {
    if (!codeReady(code)) return;
    const s = await check(codeOf(code), true);
    if (!s) return;
    if (s.kind !== 'no') setCode(''); // refused or not sent: it's still there to fix, selected so the next one types over it
    present(s);
  };
  const admit = async () => {
    if (shown?.kind !== 'ask') return;
    const { claim, text } = shown;
    const total = admitTotal(claim, n);
    const r = await once(() => desk.admit(claim.id, { total }));
    if (!r) return;
    load.reload(); // refused or failed too: the booking may have changed under this card
    if (r.ok) return present(letIn(claim, total, r.data), text);
    const f = admitFailed(r, Date.now());
    if ('show' in f) return present(f.show, text);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    setError(f.retry);
  };
  // The ticket on the card, still in view, stays ignored after Scan next (unless its scan can be tried again).
  const next = () => {
    if (shown?.text && !(shown.kind === 'no' && shown.retry)) seen.current.set(shown.text, Date.now());
    setShown(null);
  };
  const openCode = () => {
    if (busy.current) return;
    next();
    setTyping(true);
  };

  const asking = shown?.kind === 'ask';
  const camOff = !!perm && !perm.granted;
  const foot = Math.max(insets.bottom, 22);
  const text = shown && cardText(shown, load.data?.stations ?? []);
  return (
    <View style={[styles.root, !perm?.granted && styles.dark]}>
      <StatusBar style="light" />
      {perm?.granted && <CameraView style={StyleSheet.absoluteFill} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={typing || asking ? undefined : onQr} />}
      {shown && <Glow tone={toneOf(shown)} />}
      <View style={[styles.top, { paddingTop: insets.top + 8 }]}>
        <Circle label="Close" onPress={close}>
          <Image source={ICON.close} style={styles.close} />
        </Circle>
        <View style={styles.mid}>
          <Text style={styles.title} numberOfLines={1} accessibilityRole="header">
            {seat.name}
          </Text>
          {offline && (
            <Text style={styles.sub} accessibilityLiveRegion="polite">
              No signal
            </Text>
          )}
        </View>
        <Circle label="Sound" selected={sound} onPress={() => setSound(!sound)}>
          <Image source={sound ? ICON.sound : ICON.mute} style={styles.mark} />
        </Circle>
      </View>

      {!camOff && !typing && <Finder hint={!shown} />}
      {camOff && !typing && !shown && (
        <View style={[styles.ask, { top: insets.top + 84 }]}>
          <OrbitSays
            top={0}
            title="The camera’s off"
            text="Scanning needs it. Typing the code works without it."
            answers={[perm.canAskAgain ? { label: 'Allow camera', onPress: () => void ask() } : { label: 'Open Settings', onPress: () => void Linking.openSettings() }]}
          />
        </View>
      )}

      {typing && (
        <View style={[styles.card, own.typed, { top: insets.top + 82 }]}>
          <CardFace />
          <Text style={styles.word} accessibilityRole="header">
            Type their code
          </Text>
          <TextInput
            value={code}
            onChangeText={setCode}
            onSubmitEditing={() => void onCode()}
            submitBehavior="submit"
            autoFocus
            selectTextOnFocus
            autoCorrect={false}
            spellCheck={false}
            autoComplete="off"
            autoCapitalize="characters"
            returnKeyType="done"
            maxLength={16}
            placeholder="8 characters"
            placeholderTextColor={stoneAt(0.64)}
            accessibilityLabel="Type their code"
            style={own.code}
          />
          <View style={own.buttons}>
            <Btn big label="Cancel" onPress={() => (setTyping(false), setCode(''))} />
            <Btn main big grow label="Check in" disabled={!codeReady(code) || sending} onPress={() => void onCode()} />
          </View>
        </View>
      )}

      {shown && text && (
        <ResultCard key={shown.seq} bottom={foot + 70} tone={toneOf(shown)} word={figs(text.word)} spoken={[text.word, text.line].filter(Boolean).join('. ')} error={error}>
          {(tap) => (
            <>
              {text.line && <Text style={styles.line}>{figs(text.line)}</Text>}
              {shown.kind === 'ask' ? (
                <HowMany n={n} max={left(shown.claim)} onN={setN} label={figs(`Let ${n} in`)} onLetIn={() => void admit()} tap={tap} />
              ) : (
                <View style={styles.actions}>
                  {/* A typed code that wasn't sent goes back to its field, not the camera. */}
                  {shown.kind === 'no' && shown.retry && !shown.text ? (
                    <Btn main big grow label="Try again" onPress={tap(openCode)} />
                  ) : (
                    <Btn main big grow label={shown.kind === 'no' && shown.retry ? 'Scan again' : 'Scan next'} onPress={tap(next)} />
                  )}
                </View>
              )}
            </>
          )}
        </ResultCard>
      )}

      {!typing && !asking && (
        <View style={[styles.foot, { bottom: foot }]}>
          <Btn label="Type the code" big disabled={sending} onPress={openCode} />
        </View>
      )}
    </View>
  );
}

const own = StyleSheet.create({
  typed: { gap: 14 },
  buttons: { flexDirection: 'row', gap: 8 },
  code: { height: 56, borderRadius: 28, paddingHorizontal: 20, borderWidth: StyleSheet.hairlineWidth, borderColor: stoneAt(0.24), backgroundColor: stoneAt(0.08), color: color.text, fontFamily: font.headline, fontSize: 22, letterSpacing: 3 },
});
