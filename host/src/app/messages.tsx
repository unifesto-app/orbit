// An event's messages to its ticket holders in the new look (EVENT10, plan NB31; board Messages in
// docs/context/artifacts/event-partner-canvas, approved 23 Dec 2026), from Messages on the event's page (event/[id].tsx):
// the text, who it goes to (Everyone or Not in yet), "Send to 71 people", what's left of today's 3, the switches for the
// three automatic messages, and what was sent with who it reached. From GET /events/:id/announcements; Send is POST, a
// switch is PUT /events/:id/auto-messages. The rules are in launch/messages.ts.
import type { Announcement, Audience, AutoMessages, EventAnnouncements } from '@orbit/contract';
import { Glass } from '@orbit/mobile/glass';
import { useLoad } from '@orbit/mobile/load';
import { Figures, Header, layout, Section, styles as ui } from '@orbit/mobile/parts';
import { Failed, FailedLine, Loading, NoSignal, Skeleton } from '@orbit/mobile/states';
import { color, font, space, stoneAt } from '@orbit/mobile/theme';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AUDIENCE_CHIPS, canSend, flipBack, leftLine, reachOf, refusal, sendLabel, sentMeta } from '../launch/messages';
import { api } from '../session';

const back = () => (router.canGoBack() ? router.back() : router.replace('/events'));
const SWITCHES: { key: keyof AutoMessages; label: string; note: string }[] = [
  { key: 'tomorrow', label: 'A day before', note: 'When and where' },
  { key: 'startingSoon', label: 'An hour before', note: 'Starting soon' },
  { key: 'thanks', label: 'After it ends', note: 'Thanks for coming' },
];

export default function EventMessages() {
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>(); // `title` still comes from old pushes, unread
  const load = useLoad<EventAnnouncements>(id ? `announcements|${id}` : null, () => api.authed<EventAnnouncements>('GET', `/events/${id}/announcements`));
  const [text, setText] = useState('');
  const [audience, setAudience] = useState<Audience>('everyone');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [auto, setAuto] = useState<AutoMessages | null>(null); // shown at once; a refused one goes back (flipBack)
  const sending = useRef(false); // a double tap doesn't send twice
  const d = load.data;

  const send = async () => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    const r = await api.authed<Announcement>('POST', `/events/${id}/announcements`, { text: text.trim(), audience });
    sending.current = false;
    setBusy(false);
    if (r.ok) setText('');
    else setError(refusal(r.status, r.error.message));
    load.reload(); // after a failure too: it may have gone, and `left` moves after a 429
  };
  const flip = async (key: keyof AutoMessages, on: boolean) => {
    const base = d!.autoMessages;
    setError(null);
    setAuto((a) => ({ ...(a ?? base), [key]: on }));
    const r = await api.authed<AutoMessages>('PUT', `/events/${id}/auto-messages`, { [key]: on });
    if (r.ok) return;
    setAuto((a) => flipBack(a ?? base, key, on));
    setError(refusal(r.status, r.error.message, false));
  };

  return (
    <View style={ui.page}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 12, paddingBottom: insets.bottom + space.big }} keyboardShouldPersistTaps="handled">
        <Header title="Messages" onBack={back} />
        {!d ? (
          load.error ? (
            <Failed title="Couldn’t load messages" line={load.error.message} onRetry={load.reload} />
          ) : (
            <Loading label="Loading messages" style={s.skeleton}>
              <Skeleton width="100%" height={120} />
              <Skeleton width={200} height={40} />
              <Skeleton width="100%" height={52} />
            </Loading>
          )
        ) : (
          <>
            {load.error && (load.status === 0 ? <NoSignal asOf={load.asOf} /> : <Failed title="Couldn’t load messages" line={load.error.message} onRetry={load.reload} />)}
            <Compose
              text={text}
              onText={setText}
              audience={audience}
              onAudience={setAudience}
              reach={reachOf(d, audience)}
              left={d.left}
              busy={busy}
              error={error}
              onSend={() => void send()}
            />
            <Section title="Automatic" />
            <View style={s.box}>
              {SWITCHES.map((w, i) => {
                const on = (auto ?? d.autoMessages)[w.key];
                return (
                  // The whole row flips, as the board draws it; VoiceOver reads the Switch, label and note once.
                  <Pressable key={w.key} onPress={() => void flip(w.key, !on)} accessible={false} style={[s.switchRow, i > 0 && s.line]}>
                    <View style={s.words} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                      <Text style={s.label}>{w.label}</Text>
                      <Text style={s.note}>{w.note}</Text>
                    </View>
                    <Switch
                      value={on}
                      onValueChange={(v) => void flip(w.key, v)}
                      accessibilityLabel={`${w.label}, ${w.note}`}
                      trackColor={{ true: color.accent, false: color.track }}
                    />
                  </Pressable>
                );
              })}
            </View>
            {d.items.length > 0 && (
              <>
                <Section title="Sent" />
                <View style={s.sent}>
                  {d.items.map((a) => (
                    <View key={a.id} style={s.sentRow} accessible>
                      <Text style={s.sentText}>
                        <Figures>{a.text}</Figures>
                      </Text>
                      <Text style={s.note}>
                        <Figures>{sentMeta(a)}</Figures>
                      </Text>
                    </View>
                  ))}
                </View>
              </>
            )}
          </>
        )}
      </ScrollView>
    </View>
  );
}

type ComposeProps = {
  text: string;
  onText: (t: string) => void;
  audience: Audience;
  onAudience: (a: Audience) => void;
  reach: number;
  left: number;
  busy: boolean;
  error: string | null;
  onSend: () => void;
};

// The box, Everyone or Not in yet, Send with its count, and the line under it.
// ponytail: an ended or cancelled event still shows the composer (the API refuses the send); its own state waits on the
// API saying the event is closed.
function Compose({ text, onText, audience, onAudience, reach, left, busy, error, onSend }: ComposeProps) {
  const off = busy || !canSend(text, left, reach);
  const label = busy ? 'Sending…' : sendLabel(reach);
  return (
    <>
      <TextInput
        value={text}
        onChangeText={onText}
        placeholder="Doors open at 9. Bring your ID."
        placeholderTextColor={stoneAt(0.48)}
        selectionColor={color.accent}
        multiline
        maxLength={500}
        accessibilityLabel="Announcement to ticket holders"
        editable={!busy}
        style={s.input}
      />
      <View style={s.chips} accessibilityRole="radiogroup" accessibilityLabel="Who gets it">
        {AUDIENCE_CHIPS.map((c) => {
          const on = c.key === audience;
          return (
            <Pressable
              key={c.key}
              onPress={() => onAudience(c.key)}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              hitSlop={4}
              style={({ pressed }) => pressed && ui.pressed}
            >
              {on ? (
                <View style={[s.chip, s.chipOn]}>
                  <Text style={[s.chipText, s.chipTextOn]}>{c.label}</Text>
                </View>
              ) : (
                <Glass style={s.chip}>
                  <Text style={s.chipText}>{c.label}</Text>
                </Glass>
              )}
            </Pressable>
          );
        })}
      </View>
      {/* Wide takes its label as a string, not set in figures, so the count's button is drawn here. */}
      <Pressable
        onPress={onSend}
        disabled={off}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled: off, busy }}
        style={({ pressed }) => [s.send, off && s.off, pressed && ui.pressed]}
      >
        <Glass style={s.wide}>
          <Text style={s.wideText}>
            <Figures>{label}</Figures>
          </Text>
        </Glass>
      </Pressable>
      {error ? (
        <View style={s.error}>
          <FailedLine>{error}</FailedLine>
        </View>
      ) : (
        <Text style={s.left} accessibilityLiveRegion="polite">
          <Figures>{leftLine(left)}</Figures>
        </Text>
      )}
    </>
  );
}

const s = StyleSheet.create({
  skeleton: { marginTop: layout.block, marginHorizontal: layout.side, gap: 12 },
  input: {
    marginTop: layout.block,
    marginHorizontal: layout.side,
    minHeight: 120,
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 16,
    borderRadius: 26,
    borderWidth: 1,
    borderColor: stoneAt(0.22),
    backgroundColor: stoneAt(0.06),
    fontFamily: font.text,
    fontSize: 16,
    lineHeight: 22,
    color: color.text,
    textAlignVertical: 'top',
  },
  chips: { marginTop: 12, marginHorizontal: layout.side, flexDirection: 'row', gap: space.small },
  chip: { height: 40, paddingHorizontal: 16, borderRadius: 20, justifyContent: 'center', overflow: 'hidden' },
  chipOn: { backgroundColor: color.text },
  chipText: { fontFamily: font.label, fontSize: 14, color: color.text },
  chipTextOn: { color: color.ground },
  send: { marginTop: 20, marginHorizontal: layout.side },
  off: { opacity: 0.4 },
  wide: { height: layout.button, borderRadius: layout.button / 2, justifyContent: 'center', alignItems: 'center', overflow: 'hidden' },
  wideText: { fontFamily: font.title, fontSize: 16, color: color.text },
  left: { marginTop: 12, marginHorizontal: layout.side, textAlign: 'center', fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  error: { marginTop: 12, marginHorizontal: layout.side },
  box: { marginHorizontal: layout.side, paddingHorizontal: 16, paddingVertical: 2, borderRadius: 33, borderCurve: 'continuous', borderWidth: 1, borderColor: stoneAt(0.12) },
  switchRow: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 12 },
  line: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: stoneAt(0.12) },
  words: { flex: 1, minWidth: 0, gap: 2 },
  label: { fontFamily: font.text, fontSize: 16, lineHeight: 22, color: color.text },
  note: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  sent: { marginHorizontal: layout.side, gap: 20 },
  sentRow: { gap: 4 },
  sentText: { fontFamily: font.text, fontSize: 15, lineHeight: 22, color: color.text },
});
