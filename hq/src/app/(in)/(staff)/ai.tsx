import type { AssistantReply } from '@orbit/contract';
import { DARK_TINT, Glass } from '@orbit/mobile/glass';
import { Mine, OrbitSays, Said } from '@orbit/mobile/orbitSays';
import { Header, layout, styles as ui } from '@orbit/mobile/parts';
import { color, font, space, stoneAt } from '@orbit/mobile/theme';
import { router } from 'expo-router';
import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { initials } from '../../../account';
import { ASK_MS, historyOf, type Message, STARTERS, WELCOME } from '../../../ai';
import { api, refreshMe, useSession } from '../../../session';

const FIELD = require('../../../../assets/orb-field.png'); // the people app's chat art (app/assets), 640 square

// Orbit AI (hq-canvas/Ask.dc.html empty, Answer.dc.html answering), from the chat orb on the tab bar: a small chat with
// POST /galaxy/assistant, built from the people app's bubbles (@orbit/mobile/orbitSays). It answers from counts only
// (owner, 7 Dec 2026: no names or contacts go to the model), so the starters never ask who. Orbit's welcome and four
// starters until the first question; then the conversation, the last 20 bubbles sent each time (ai.ts historyOf), a
// refusal shown as Orbit's line and never sent back. A 404 is staff access ended: the account is read again so the staff
// gate shows No access. Left out from the mockups: the photo button, the mic, About this chat and the orb by the title.
export default function OrbitAI() {
  const insets = useSafeAreaInsets();
  const name = useSession()?.me.name ?? null;
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState('');
  const [asking, setAsking] = useState(false);
  const list = useRef<ComponentRef<typeof ScrollView>>(null);
  const out = useRef(false); // a question out, set at once so a double tap can't send twice
  const ids = useRef(0);
  const epoch = useRef(0); // bumped on leaving, so a late reply does nothing
  useEffect(
    () => () => {
      epoch.current++;
    },
    [],
  );

  const send = async (raw: string) => {
    const text = raw.trim();
    if (!text || out.current) return;
    out.current = true;
    setAsking(true);
    const you: Message = { id: ids.current++, from: 'you', text };
    const wait: Message = { id: ids.current++, from: 'orbit', text: '', waiting: true };
    const messagesOut = historyOf([...messages, you]);
    setMessages((m) => [...m, you, wait]);
    setDraft('');
    const at = epoch.current;
    const r = await api.authed<AssistantReply>('POST', '/galaxy/assistant', { messages: messagesOut }, ASK_MS);
    if (at !== epoch.current) return;
    if (!r.ok && r.status === 404) void refreshMe();
    const answer: Message = r.ok ? { id: wait.id, from: 'orbit', text: r.data.reply } : { id: wait.id, from: 'orbit', text: r.error.message, aside: true };
    // A question that got no answer stays on screen but isn't sent again.
    setMessages((m) => m.map((x) => (x.id === wait.id ? answer : !r.ok && x.id === you.id ? { ...x, aside: true } : x)));
    AccessibilityInfo.announceForAccessibility(answer.text); // the screen reader hears the reply, or why not
    out.current = false;
    setAsking(false);
  };

  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const face = (
    <View style={s.face} accessible={false} importantForAccessibility="no-hide-descendants">
      <Text style={s.faceText}>{initials(name)}</Text>
    </View>
  );
  const typed = !!draft.trim();

  return (
    <View style={ui.page}>
      <Image source={FIELD} style={s.art} accessible={false} />
      <View style={s.veil} pointerEvents="none" />
      <View style={{ paddingTop: insets.top + space.big }}>
        <Header title="Orbit" onBack={back} />
      </View>
      <KeyboardAvoidingView style={s.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          ref={list}
          style={s.flex}
          contentContainerStyle={s.list}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          onContentSizeChange={() => list.current?.scrollToEnd({ animated: true })}
        >
          {messages.length === 0 && <OrbitSays title={WELCOME.title} text={WELCOME.text} answers={STARTERS.map((q) => ({ label: q, onPress: () => void send(q) }))} top={0} />}
          {messages.map((m) => (
            <View key={m.id} style={s.side}>
              {m.from === 'you' ? (
                <Mine text={m.text} face={face} />
              ) : (
                <Said>{m.waiting ? <ActivityIndicator size="small" color={color.secondary} accessibilityLabel="Orbit is answering" /> : <Text style={[s.text, m.aside && s.aside]} selectable>{m.text}</Text>}</Said>
              )}
            </View>
          ))}
        </ScrollView>
        <View style={[s.bar, { paddingBottom: Math.max(insets.bottom, space.small) }]}>
          <Glass tint={DARK_TINT} style={[s.field, typed && s.fieldOn]}>
            <TextInput
              value={draft}
              onChangeText={setDraft}
              onSubmitEditing={() => void send(draft)}
              returnKeyType="send"
              submitBehavior="submit"
              maxLength={1000}
              placeholder="Ask Orbit"
              placeholderTextColor={color.secondary}
              selectionColor={color.accent}
              accessibilityLabel="Ask Orbit"
              style={s.input}
            />
            {typed && (
              <Pressable
                onPress={() => void send(draft)}
                disabled={asking}
                accessibilityRole="button"
                accessibilityLabel="Send"
                accessibilityState={{ disabled: asking }}
                hitSlop={6}
                style={({ pressed }) => [s.send, asking && s.off, pressed && ui.pressed]}
              >
                <Svg width={16} height={16} viewBox="0 0 16 16">
                  <Path d="M8 13V3.5M4 7.5l4-4 4 4" fill="none" stroke={color.ground} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
                </Svg>
              </Pressable>
            )}
          </Glass>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1 },
  // The mockup's art: 1400 square at left -352, top 96, under the ground at 0.55.
  art: { position: 'absolute', left: -352, top: 96, width: 1400, height: 1400 },
  veil: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(18,18,21,0.55)' },
  // Bubbles from the bottom, 12 apart; OrbitSays keeps its own 20 margins, the rest take them here.
  list: { flexGrow: 1, justifyContent: 'flex-end', paddingTop: layout.block, paddingBottom: 12, gap: 12 },
  side: { marginHorizontal: layout.side },
  text: { fontFamily: font.text, fontSize: 16, lineHeight: 22, color: color.text },
  aside: { color: color.secondary },
  face: { width: 28, height: 28, borderRadius: 14, backgroundColor: color.fill, justifyContent: 'center', alignItems: 'center' },
  faceText: { fontFamily: font.title, fontSize: 12, color: color.text },
  bar: { paddingHorizontal: layout.float, paddingTop: space.small },
  field: { height: 44, paddingLeft: 16, paddingRight: 6, borderRadius: 22, borderWidth: 1, borderColor: stoneAt(0.24), flexDirection: 'row', alignItems: 'center', gap: space.small, overflow: 'hidden' },
  fieldOn: { borderColor: stoneAt(0.56) },
  input: { flex: 1, minWidth: 0, height: '100%', fontFamily: font.text, fontSize: 16, color: color.text },
  send: { width: 32, height: 32, borderRadius: 16, backgroundColor: color.accent, justifyContent: 'center', alignItems: 'center' },
  off: { opacity: 0.4 },
});
