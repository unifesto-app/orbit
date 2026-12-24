// A support thread and its reply bar, as SupportThread3 draws them: messages oldest to newest, the person's on the left
// in a faint bubble, staff's on the right in Ink, each with its time (and who answered) under it; a reply field and Send
// at the foot. Lay the page out as <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding"> with <Thread> then
// <ReplyBar> inside, so the bar rides above the keyboard.
import { type ApiError, SUPPORT_BODY_MAX, type SupportMessage } from '@orbit/contract';
import { Glass } from '@orbit/mobile/glass';
import { BOX, Figures, layout, styles as ui } from '@orbit/mobile/parts';
import { color, font, space, stoneAt } from '@orbit/mobile/theme';
import { functional } from '@orbit/tokens';
import { type ComponentRef, type ReactElement, type ReactNode, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, type RefreshControlProps, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { dayLabel, timeLabel } from './inbox';

/** "9:52 · Karthik M.", or "Yesterday · 9:52" before today (India's days). */
const whenOf = (m: SupportMessage, now: number) => {
  const day = dayLabel(m.at, now);
  return [day === 'Today' ? '' : day, timeLabel(m.at), m.from === 'staff' ? (m.name ?? 'Orbit') : ''].filter(Boolean).join(' · ');
};

/** The page's scroll: `head` (the header, tags and contact line), then the messages, opened at the newest. */
export function Thread({ head, messages, refresh }: { head: ReactNode; messages: readonly SupportMessage[]; refresh?: ReactElement<RefreshControlProps> }) {
  const insets = useSafeAreaInsets();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const now = Date.now();
  return (
    <ScrollView
      ref={scroll}
      style={ui.page}
      contentContainerStyle={{ paddingTop: insets.top + space.big, paddingBottom: layout.block }}
      keyboardDismissMode="interactive"
      onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}
      refreshControl={refresh}
    >
      {head}
      <View style={s.msgs}>
        {messages.map((m) => (
          <View key={m.id} style={s.one} accessible accessibilityLabel={`${m.from === 'staff' ? (m.name ?? 'Orbit') : 'They'} said: ${m.body}. ${whenOf(m, now)}`}>
            <View style={[s.msg, m.from === 'staff' && s.me]}>
              <Text style={s.body}>{m.body}</Text>
            </View>
            <Text style={s.when}>
              <Figures>{whenOf(m, now)}</Figures>
            </Text>
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

/** The reply field and Send. `onSend` gets the trimmed reply and answers the API's error, or null once sent: the field
 * then empties. `send` and `max`: the button's word and the longest text (a ticket's note: Add, 2000). `onText` hears what's typed (a ticket keeps its page open while a note waits). A failed send keeps what was typed and shows the API's message as it came. */
export function ReplyBar({ onSend, placeholder = 'Reply', send: sendLabel = 'Send', max = SUPPORT_BODY_MAX, onText }: { onSend: (body: string) => Promise<ApiError | null>; placeholder?: string; send?: string; max?: number; onText?: (text: string) => void }) {
  const insets = useSafeAreaInsets();
  const [text, setTextNow] = useState('');
  const setText = (t: string) => {
    setTextNow(t);
    onText?.(t);
  };
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const off = busy || !text.trim();
  const flying = useRef(false); // a send on its way: a second tap before the button turns off sends nothing
  const send = async () => {
    if (flying.current) return;
    flying.current = true;
    setBusy(true);
    setError(null);
    const e = await onSend(text.trim()).catch((): ApiError => ({ error: 'server', message: 'Something went wrong. Try again.' }));
    flying.current = false;
    setBusy(false);
    if (e) setError(e);
    else setText('');
  };
  return (
    <View style={[s.foot, { paddingBottom: Math.max(insets.bottom, 22) }]}>
      {error && (
        <Text style={s.error} accessibilityRole="alert">
          {error.message}
        </Text>
      )}
      <View style={s.bar}>
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder={placeholder}
          accessibilityLabel={placeholder}
          placeholderTextColor={color.secondary}
          selectionColor={color.accent}
          maxLength={max}
          editable={!busy}
          multiline
          style={s.field}
        />
        <Pressable onPress={send} disabled={off} accessibilityRole="button" accessibilityLabel={sendLabel} accessibilityState={{ disabled: off, busy }} style={({ pressed }) => [!text.trim() && s.offBtn, pressed && s.pressed]}>
          <Glass style={s.send}>{busy ? <ActivityIndicator color={color.text} /> : <Text style={s.sendText}>{sendLabel}</Text>}</Glass>
        </Pressable>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  msgs: { marginTop: layout.block, marginHorizontal: layout.side, gap: 12 },
  one: { gap: 4 },
  msg: { maxWidth: '80%', paddingHorizontal: 14, paddingVertical: 10, borderRadius: 20, alignSelf: 'flex-start', backgroundColor: stoneAt(0.08) },
  me: { alignSelf: 'flex-end', backgroundColor: color.fill },
  body: { fontFamily: font.text, fontSize: 15, lineHeight: 21, color: color.text },
  when: { alignSelf: 'center', fontFamily: font.text, fontSize: 12, lineHeight: 16, color: color.secondary },
  foot: { paddingTop: 8, paddingHorizontal: layout.float, backgroundColor: color.ground },
  error: { marginBottom: 8, marginHorizontal: 4, fontFamily: font.text, fontSize: 13, lineHeight: 18, color: functional.amber },
  bar: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  field: { ...BOX, flex: 1, minHeight: layout.button, maxHeight: 140, paddingHorizontal: 18, paddingTop: 15, paddingBottom: 13, borderRadius: 26, fontFamily: font.text, fontSize: 16, lineHeight: 22, color: color.text },
  send: { height: layout.button, paddingHorizontal: 22, borderRadius: layout.button / 2, justifyContent: 'center', alignItems: 'center', overflow: 'hidden' },
  sendText: { fontFamily: font.title, fontSize: 16, color: color.text },
  offBtn: { opacity: 0.4 },
  pressed: { opacity: 0.7 },
});
