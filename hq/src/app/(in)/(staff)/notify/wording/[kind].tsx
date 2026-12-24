// A kind's wording (Wording3; Galaxy's /notifications/wording/[kind], GET /galaxy/notifications/templates/:kind), for
// holders of Notifications: a chip per channel; the channel's switch (Sends); its editor with the code's wording as the
// placeholder, variable pills that go in where the cursor was, and a preview with the samples; Save (with readAt, as
// Galaxy), Send me a test and Use default. A stale save is refused with the typed text kept, and Reload reads it again.
// Read on open (and the kinds, for the switch) and on Reload only: an editor keeps what's typed. Rules in notify.ts.
import { type ApiError, type Channel, CHANNEL_WORDS, type GalaxyKinds, type GalaxyWording, kindName } from '@orbit/contract';
import { useLoad } from '@orbit/mobile/load';
import { Header, layout, Pill, Section, styles as ui } from '@orbit/mobile/parts';
import { color, font, space, stoneAt } from '@orbit/mobile/theme';
import { functional } from '@orbit/tokens';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Chips, Stack, SwitchLine, TextArea, TextLine } from '../../../../../edit';
import { Button, Buttons, Group, Line } from '../../../../../lines';
import {
  BOARD_CHANNELS, CODE_ONLY, afterReset, afterSave, type Ed, editorOf, emptyDraft, type Field, FIELDS, insertVar, kindOk, NO_VARS, offLine, preview, reloaded, RESET, SAVED, saveBody, sentOf, stale,
  switchOf, templatePath, testNote, unknownLine, unknownOf,
} from '../../../../../notify';
import { type Flip, SwitchSheet } from '../../../../../notifyParts';
import { Page } from '../../../../../page';
import { api, useSession } from '../../../../../session';
import { Empty, Failed, Loading, Refused } from '../../../../../states';

const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

export default function WordingScreen() {
  return (
    <Page web="/notifications/wording/[kind]" title="Wording">
      <Load />
    </Page>
  );
}

function Load() {
  const insets = useSafeAreaInsets();
  const { kind } = useLocalSearchParams<{ kind: string }>();
  const me = useSession()?.me;
  const ok = kindOk(kind);
  const tmpl = useLoad<GalaxyWording>(ok && me ? `wording|${kind}|${me.id}` : null, () => api.authed<GalaxyWording>('GET', templatePath(kind!)));
  const kinds = useLoad<GalaxyKinds>(ok && me ? `kinds|${me.id}` : null, () => api.authed<GalaxyKinds>('GET', '/galaxy/notifications/kinds'));
  if (!ok || !tmpl.data)
    return (
      <View style={[ui.page, { paddingTop: insets.top + space.big }]}>
        <Header title={ok ? kindName(kind) : 'Wording'} onBack={back} />
        {!ok ? <Empty text="That message isn’t here." /> : tmpl.error ? <Failed text="Couldn’t load the wording." error={tmpl.error} onRetry={tmpl.reload} /> : <Loading />}
      </View>
    );
  return <Editors w={tmpl.data} kinds={kinds} />;
}

type Said = { error?: ApiError; note?: string };

function Editors({ w, kinds }: { w: GalaxyWording; kinds: { data: GalaxyKinds | null; error: ApiError | null; reload: () => void } }) {
  const insets = useSafeAreaInsets();
  const channels = BOARD_CHANNELS.filter((c) => w.channels.some((x) => x.channel === c));
  const [ch, setCh] = useState<Channel>(channels[0]!);
  const [eds, setEds] = useState(() => Object.fromEntries(w.channels.map((c) => [c.channel, editorOf(c)])) as Record<Channel, Ed>);
  const [said, setSaid] = useState<Said>({});
  const [busy, setBusy] = useState(false);
  const flying = useRef(false); // a write on its way: a second tap in the same frame sends nothing
  const [flip, setFlip] = useState<Flip | null>(null);
  const last = useRef<{ ch: Channel; field: Field; sel: { start: number; end: number } } | null>(null);

  const c = w.channels.find((x) => x.channel === ch)!;
  const ed = eds[ch];
  const k = kinds.data?.kinds.find((x) => x.kind === w.kind);
  const sends = k && kinds.data ? switchOf(k, ch, kinds.data.all) : null;
  const names = Object.keys(w.vars);
  const empty = emptyDraft(ch, ed.draft);
  const shown = c.editable ? preview(ch, ed.draft, w.vars) : { subject: c.code.subject ?? '–', title: c.code.title ?? '–', body: c.code.body || '–' };
  const unknown = c.editable ? unknownLine(unknownOf(ch, ed.draft, w.vars, w.subjectOff)) : null;

  const set = (field: Field, text: string) => setEds((e) => ({ ...e, [ch]: { ...e[ch], draft: { ...e[ch].draft, [field]: text } } }));
  const pick = (next: string) => {
    if (flying.current) return;
    setCh(next as Channel);
    setSaid({});
  };
  // {name} where the cursor last was in this channel, else at the end of its last field.
  const insert = (name: string) => {
    const at = last.current?.ch === ch ? last.current : null;
    const field = at?.field ?? FIELDS[ch][FIELDS[ch].length - 1]![0];
    const r = insertVar(ed.draft[field], at?.sel ?? null, name);
    set(field, r.text);
    last.current = { ch, field, sel: { start: r.at, end: r.at } };
  };
  const run = async (go: () => Promise<Said & { ed?: Ed }>) => {
    if (flying.current) return;
    flying.current = true;
    setBusy(true);
    setSaid({});
    const r = await go().catch((): Said => ({ error: { error: 'server', message: 'Something went wrong. Try again.' } }));
    flying.current = false;
    setBusy(false);
    setSaid({ error: r.error, note: r.note });
    if ('ed' in r && r.ed) {
      const next = r.ed;
      setEds((e) => ({ ...e, [ch]: next }));
    }
  };
  const path = templatePath(w.kind, ch);
  const save = () =>
    run(async () => {
      const r = await api.authed<{ updatedAt: string }>('PUT', path, saveBody(ch, ed.draft, ed.readAt));
      return r.ok ? { note: SAVED, ed: afterSave(ed.draft, r.data.updatedAt) } : { error: r.error };
    });
  const test = () =>
    run(async () => {
      const r = await api.authed<{ sent: number }>('POST', `${path}/test`, sentOf(ch, ed.draft));
      return r.ok ? { note: testNote(r.data.sent) } : { error: r.error };
    });
  const reset = () =>
    run(async () => {
      const r = await api.authed('DELETE', path);
      return r.ok ? { note: RESET, ed: afterReset() } : { error: r.error };
    });
  // After a stale save: this channel as saved now, read again; the other channels keep what's typed.
  const reload = () =>
    run(async () => {
      const r = await api.authed<GalaxyWording>('GET', templatePath(w.kind));
      if (!r.ok) return { error: r.error };
      const next = reloaded(r.data.channels, ch);
      return next ? { ed: next } : { error: { error: 'notFound', message: 'There’s nothing here.' } };
    });
  const canSave = c.editable && !empty && !busy;

  return (
    <KeyboardAvoidingView style={ui.page} behavior="padding">
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: insets.top + space.big, paddingBottom: insets.bottom + 40 }}>
        <Header
          title={kindName(w.kind)}
          onBack={back}
          backDisabled={busy}
          right={<Pill label="Save" muted={!canSave} onPress={canSave ? save : undefined} />}
        />
        <Chips options={channels.map((x) => ({ key: x, label: CHANNEL_WORDS[x] }))} value={ch} onChange={pick} spoken="Channels" />
        {!kinds.data && kinds.error && (
          <View style={s.retry}>
            <Text style={s.retryText}>Couldn’t load the switch.</Text>
            <Pill label="Try again" onPress={kinds.reload} />
          </View>
        )}
        {sends && (
          <Group style={s.first}>
            {'fixed' in sends ? (
              <Line label="Sends" value={sends.fixed} />
            ) : (
              <SwitchLine label="Sends" sub={offLine(sends.off)} value={sends.on} onValueChange={(on) => setFlip({ kind: w.kind, channel: ch, off: !on })} />
            )}
          </Group>
        )}
        {c.editable ? (
          <>
            <View style={s.block}>
              <Stack>
                {FIELDS[ch].map(([f, label, max]) => {
                  const props = {
                    value: ed.draft[f],
                    maxLength: max,
                    editable: !busy,
                    placeholder: c.code[f] || label,
                    onChangeText: (t: string) => set(f, t),
                    onSelectionChange: (e: { nativeEvent: { selection: { start: number; end: number } } }) => {
                      last.current = { ch, field: f, sel: e.nativeEvent.selection };
                    },
                  };
                  return f === 'body' ? <TextArea key={`${ch}|${f}`} {...props} accessibilityLabel={label} minHeight={104} /> : <TextLine key={`${ch}|${f}`} {...props} label={label} />;
                })}
              </Stack>
            </View>
            {names.length ? (
              <View style={s.vars}>
                {names.map((n) => (
                  <Pill key={n} label={`{${n}}`} spoken={`Put in ${n}`} onPress={busy ? undefined : () => insert(n)} />
                ))}
              </View>
            ) : (
              <Text style={ui.note}>{NO_VARS}</Text>
            )}
            {unknown && (
              <Text style={s.warn} accessibilityRole="alert">
                {unknown}
              </Text>
            )}
          </>
        ) : (
          <Text style={[ui.note, s.block]}>{CODE_ONLY}</Text>
        )}
        <Section title="Preview" />
        <View style={s.preview}>
          <Text style={s.small}>Orbit · now</Text>
          {ch !== 'inbox' && <Text style={s.bold}>{ch === 'email' ? shown.subject : shown.title}</Text>}
          <Text style={s.text}>{shown.body}</Text>
        </View>
        {said.error && <Refused error={said.error} onReload={stale(said.error) ? reload : undefined} />}
        {!!said.note && <Text style={ui.note}>{said.note}</Text>}
        {c.editable && (
          <Buttons>
            <Button label="Send me a test" dark onPress={test} disabled={empty} busy={busy} />
            {ed.readAt !== null && <Button label="Use default" dark onPress={reset} disabled={busy} />}
          </Buttons>
        )}
      </ScrollView>
      {flip && <SwitchSheet key={`${flip.kind}|${flip.channel}`} flip={flip} onClose={() => setFlip(null)} onDone={kinds.reload} />}
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  first: { marginTop: layout.block },
  retry: { marginTop: layout.block, marginHorizontal: layout.side, flexDirection: 'row', alignItems: 'center', gap: 12 },
  retryText: { flex: 1, fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  block: { marginTop: layout.block },
  vars: { marginTop: 12, marginHorizontal: layout.side, flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  warn: { marginTop: 12, marginHorizontal: layout.side, fontFamily: font.text, fontSize: 13, lineHeight: 18, color: functional.amber },
  preview: { marginHorizontal: layout.side, paddingVertical: 14, paddingHorizontal: 16, borderRadius: layout.corner, backgroundColor: stoneAt(0.1), gap: 2 },
  small: { fontFamily: font.text, fontSize: 12, lineHeight: 16, color: color.secondary },
  bold: { fontFamily: font.label, fontSize: 15, lineHeight: 21, color: color.text },
  text: { fontFamily: font.text, fontSize: 15, lineHeight: 21, color: color.text },
});
