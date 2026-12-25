// A new broadcast (BroadcastNew3; Galaxy's /notifications/broadcasts/new): type, who it goes to, Count audience (POST
// …/broadcasts/count {segment}), the title and text, push and email, and when. Save (POST …/broadcasts, Galaxy's body)
// stays off until the audience as it stands is counted, and goes off again when it changes; a later time is India's,
// sent with +05:30. Saved, it waits for a second person on its own page. A refusal keeps what was typed. Every Save on
// one visit sends the same write key (API28) till it's spent (saved, or keyUsed: key.ts), so a Save after a lost answer
// gets the first broadcast back, its page saying so (API33). Rules are broadcasts.ts's.
import { allCities, type ApiError, type Broadcast, BROADCAST_TYPE_WORDS, BROADCAST_TYPES, isRepeat } from '@orbit/contract';
import { Header, layout, Section, styles as ui } from '@orbit/mobile/parts';
import { space } from '@orbit/mobile/theme';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BASE, BLANK, type By, canSave, countBody, saveFailed, type Counted, countFor, type Draft, people, saveBody, segmentKey, TEXT_MAX, TITLE_MAX, WHEN_OPTIONS } from '../../../../../broadcasts';
import { Stack, SwitchLine, TextArea, TextLine, TickLine } from '../../../../../edit';
import { spent, uuid } from '../../../../../key';
import { ActionBar, BAR_SPACE, Button, Group } from '../../../../../lines';
import { Page } from '../../../../../page';
import { api } from '../../../../../session';
import { DateLine, PickerSheet, PickLine } from '../../../../../sheet';
import { Refused } from '../../../../../states';

const back = () => (router.canGoBack() ? router.back() : router.replace('/notify/broadcasts'));
const CITIES = allCities.map((c) => ({ key: c.name, label: `${c.name}, ${c.state}` }));
const AUDIENCES: [By, string][] = [
  ['all', 'Everyone'],
  ['city', 'A city'],
  ['host', 'A host’s followers'],
  ['event', 'An event’s guests'],
];

export default function NewBroadcastScreen() {
  return (
    <Page web="/notifications/broadcasts/new" title="New broadcast">
      <Form />
    </Page>
  );
}

function Form() {
  const insets = useSafeAreaInsets();
  const [d, setD] = useState<Draft>(BLANK);
  const [counted, setCounted] = useState<Counted>(null);
  const [going, setGoing] = useState<'count' | 'save' | null>(null);
  const [error, setError] = useState<{ on: 'count' | 'save'; e: ApiError } | null>(null);
  const [cities, setCities] = useState(false);
  const [idem, setIdem] = useState(uuid);
  const flying = useRef(false);
  const set = (patch: Partial<Draft>) => setD((x) => ({ ...x, ...patch }));
  const n = countFor(d, counted);
  const busy = going !== null;

  const send = async <T,>(on: 'count' | 'save', path: string, body: object, done: (data: T) => void) => {
    if (flying.current) return;
    flying.current = true;
    setGoing(on);
    setError(null);
    const r = await api.authed<T>('POST', path, body);
    flying.current = false;
    setGoing(null);
    if (on === 'save' && spent(r)) setIdem(uuid());
    if (!r.ok) {
      const maybe = on === 'save' ? saveFailed(r.status) : null;
      return setError({ on, e: maybe ? { ...r.error, message: maybe } : r.error });
    }
    done(r.data);
  };
  const count = () => {
    const key = segmentKey(d);
    void send<{ audienceCount: number }>('count', `${BASE}/count`, countBody(d), (r) => setCounted({ key, n: r.audienceCount }));
  };
  const save = () =>
    void send<Broadcast>('save', BASE, { ...saveBody(d), key: idem }, (b) =>
      router.replace({ pathname: '/notify/broadcasts/[id]', params: { id: b.id, ...(isRepeat(b) && { repeat: '1' }) } }),
    );
  const pickAudience = (by: By) => {
    if (by === 'city' && d.by === 'city') return setCities(true);
    set({ by });
  };

  return (
    <KeyboardAvoidingView style={ui.page} behavior="padding">
      <ScrollView
        style={ui.page}
        contentContainerStyle={{ paddingTop: insets.top + space.big, paddingBottom: insets.bottom + BAR_SPACE }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
      >
        <Header title="New broadcast" onBack={back} backDisabled={busy} />
        {/* Locked while a write is on its way, so what's shown is what was sent. */}
        <View pointerEvents={busy ? 'none' : 'auto'}>
          <Group style={s.top}>
            {BROADCAST_TYPES.map((t) => (
              <TickLine key={t} label={BROADCAST_TYPE_WORDS[t]} on={d.type === t} onPress={() => set({ type: t })} />
            ))}
          </Group>
          <Group title="To">
            {AUDIENCES.map(([by, label]) => (
              <TickLine key={by} label={label} on={d.by === by} onPress={() => pickAudience(by)} value={by === 'city' && d.by === 'city' ? d.city : undefined} chevron={by === 'city' && d.by === 'city'} />
            ))}
          </Group>
          {(d.by === 'host' || d.by === 'event') && (
            <View style={s.gap}>
              <Stack>
                {d.by === 'host' ? (
                  <TextLine label="Host id" value={d.hostId} onChangeText={(v) => set({ hostId: v })} autoCapitalize="none" autoCorrect={false} />
                ) : (
                  <TextLine label="Event id" value={d.eventId} onChangeText={(v) => set({ eventId: v })} autoCapitalize="none" autoCorrect={false} />
                )}
              </Stack>
            </View>
          )}
          {n !== null && (
            <View style={s.gap}>
              <Stack>
                <TextLine label="Goes to" value={people(n)} editable={false} figure />
              </Stack>
            </View>
          )}
          <View style={s.count}>
            <Button label={n === null ? 'Count audience' : 'Count again'} dark onPress={count} busy={going === 'count'} />
          </View>
          {error?.on === 'count' && <Refused error={error.e} />}
          <Section title="Message" />
          <Stack>
            <TextLine label="Title" value={d.title} onChangeText={(t) => set({ title: t.replace(/[\r\n]+/g, ' ') })} maxLength={TITLE_MAX} />
            <TextArea value={d.text} onChangeText={(t) => set({ text: t })} placeholder="Text" maxLength={TEXT_MAX} minHeight={96} maxHeight={280} />
          </Stack>
          <Group style={s.gap}>
            <SwitchLine label="Push" value={d.push} onValueChange={(push) => set({ push })} />
            <SwitchLine label="Email" value={d.email} onValueChange={(email) => set({ email })} />
            <PickLine label="When" options={WHEN_OPTIONS} value={d.later ? 'later' : 'now'} onPick={(k) => set({ later: k === 'later' })} />
            {d.later && <DateLine label="At" value={d.at} onChange={(at) => set({ at })} empty="Pick a time" />}
          </Group>
          {error?.on === 'save' && <Refused error={error.e} />}
        </View>
      </ScrollView>
      <ActionBar>
        <Button label="Save" onPress={save} disabled={!canSave(d, counted) || going === 'count'} busy={going === 'save'} />
      </ActionBar>
      <PickerSheet open={cities} onClose={() => setCities(false)} title="City" options={CITIES} value={d.city} onPick={(city) => set({ city })} />
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  top: { marginTop: layout.block },
  gap: { marginTop: 16 },
  count: { marginTop: 8, marginHorizontal: layout.side, flexDirection: 'row' },
});
