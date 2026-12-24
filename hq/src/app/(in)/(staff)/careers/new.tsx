// The opening's form (Galaxy's OpeningForm, on /careers/new and under /careers/[id]; no board draws it, so it's the
// editor pattern of Ticket3, plan Q6). With no `id` a new opening: POST /galaxy/openings, then its page. With `id`
// (Opening3's Edit) the held opening: PUT /galaxy/openings/:id, then back. Every field Galaxy sends, its limits and words
// (careers.ts openingBody). A refusal shows as the API words it and keeps what was typed. Delete opening, for one nobody
// applied to, asks once more as Galaxy does: DELETE /galaxy/openings/:id.
import type { ApiError, OpeningAdmin, OpeningKind, OpeningStatus } from '@orbit/contract';
import { Header, layout, Pill, Section, styles as ui } from '@orbit/mobile/parts';
import { color, font, space } from '@orbit/mobile/theme';
import { functional } from '@orbit/tokens';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  ABOUT_MAX,
  afterOpening,
  afterOpeningGone,
  afterSave,
  CANT_DELETE,
  careers,
  DELETE_OPENING,
  type Draft,
  draftOf,
  draftReady,
  KIND_OPTIONS,
  made,
  OPENING_STATUS_OPTIONS,
  openingBody,
  PAY_MAX,
  PLACE_MAX,
  TEAM_MAX,
  TITLE_MAX,
} from '../../../../careers';
import { Stack, TextArea, TextLine } from '../../../../edit';
import { Button, Buttons, Group } from '../../../../lines';
import { Page } from '../../../../page';
import { isUuid } from '../../../../reports';
import { api } from '../../../../session';
import { PickLine, Sheet, SheetLine } from '../../../../sheet';
import { Empty, Failed, Loading } from '../../../../states';

const back = () => (router.canGoBack() ? router.back() : router.replace('/careers'));

export default function OpeningForm() {
  return (
    <Page web="/careers/new" title="New opening">
      <Body />
    </Page>
  );
}

function Body() {
  const insets = useSafeAreaInsets();
  const { id: param } = useLocalSearchParams<{ id?: string }>();
  const id = typeof param === 'string' && param ? param : null; // null: a new opening
  const ok = id === null || isUuid(id);
  const h = useSyncExternalStore(careers.listen, careers.get);
  const found = id && h.opening?.id === id ? h.opening : null;
  const last = useRef(found);
  if (found) last.current = found;
  const held = found ?? (id ? last.current : null); // the last one shown, so a delete's pop doesn't flash Loading
  const [draft, setDraft] = useState<Draft | null>(id ? (held ? draftOf(held) : null) : draftOf());
  const [readError, setReadError] = useState<ApiError | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'save' | 'delete' | null>(null);
  const [asking, setAsking] = useState(false);
  const flying = useRef(false);
  const live = useRef(true); // false once left (a swipe or Android Back mid-save): then a save's answer doesn't navigate
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);

  // Opened without its opening held (a link): read it, not audited.
  const read = async () => {
    if (!id || !ok) return;
    setReadError(null);
    const r = await api.authed<OpeningAdmin>('GET', `/galaxy/openings/${encodeURIComponent(id)}`);
    if (!r.ok) return setReadError(r.error);
    careers.set({ opening: r.data });
    setDraft((d) => d ?? draftOf(r.data));
  };
  useEffect(() => {
    if (id && !draft) void read();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on opening
  }, []);

  const title = id ? (held?.title ?? 'Opening') : 'New opening';
  if (!ok || !draft || (id && !held))
    return (
      <View style={[ui.page, { paddingTop: insets.top + space.big }]}>
        <Header title={title} onBack={back} />
        {!ok ? <Empty text="That opening isn’t here." /> : readError ? <Failed text="Couldn’t load the opening." error={readError} onRetry={() => void read()} /> : <Loading />}
      </View>
    );

  const set = (patch: Partial<Draft>) => {
    setDraft((d) => d && { ...d, ...patch });
    setError(null);
  };
  const save = async () => {
    if (flying.current) return;
    const b = openingBody(draft);
    if ('error' in b) return setError(b.error);
    flying.current = true;
    setBusy('save');
    setError(null);
    if (!held) {
      const r = await api.authed<{ id: string; slug: string }>('POST', '/galaxy/openings', b.body);
      flying.current = false;
      setBusy(null);
      if (!r.ok) return setError(r.error.message);
      careers.set(afterOpening(careers.get(), made(b.body, r.data, new Date().toISOString())));
      if (live.current) router.replace({ pathname: '/careers/[id]', params: { id: r.data.id } });
      return;
    }
    const r = await api.authed<{ at: string }>('PUT', `/galaxy/openings/${encodeURIComponent(held.id)}`, b.body);
    flying.current = false;
    setBusy(null);
    if (!r.ok) return setError(r.error.message);
    careers.set(afterOpening(careers.get(), afterSave(held, b.body, r.data.at)));
    if (live.current) back();
  };
  const remove = async () => {
    if (!held || flying.current) return;
    flying.current = true;
    setBusy('delete');
    setError(null);
    const r = await api.authed<null>('DELETE', `/galaxy/openings/${encodeURIComponent(held.id)}`);
    flying.current = false;
    setBusy(null);
    if (!r.ok) return setError(r.error.message);
    setAsking(false);
    if (live.current) router.dismissTo('/careers');
    careers.set(afterOpeningGone(careers.get(), held.id));
  };

  const ready = draftReady(draft) && !busy;
  return (
    <>
      <KeyboardAvoidingView style={ui.page} behavior="padding">
        <ScrollView
          style={ui.page}
          contentContainerStyle={{ paddingTop: insets.top + space.big, paddingBottom: insets.bottom + layout.block }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
        >
          <Header title={title} onBack={back} backDisabled={!!busy} right={<Pill label={held ? 'Save' : 'Create opening'} muted={!ready} onPress={ready ? () => void save() : undefined} />} />
          {error && !asking && (
            <Text style={s.error} accessibilityRole="alert">
              {error}
            </Text>
          )}
          {/* Locked while a save is on its way, so what's shown is what was sent. */}
          <View pointerEvents={busy ? 'none' : 'auto'}>
            <View style={s.top}>
              <Stack>
                <TextLine label="Title" value={draft.title} onChangeText={(v) => set({ title: v })} placeholder="Product designer" maxLength={TITLE_MAX} />
                <TextLine label="Team" value={draft.team} onChangeText={(v) => set({ team: v })} placeholder="Design" maxLength={TEAM_MAX} />
                <TextLine label="Where" value={draft.place} onChangeText={(v) => set({ place: v })} placeholder="Remote in India" maxLength={PLACE_MAX} />
                <TextLine label="Pay" value={draft.pay} onChangeText={(v) => set({ pay: v })} placeholder="Optional" maxLength={PAY_MAX} />
              </Stack>
            </View>
            <Group style={s.lines}>
              <PickLine label="Kind" options={KIND_OPTIONS} value={draft.kind} onPick={(v) => set({ kind: v as OpeningKind })} />
              <PickLine label="Status" options={OPENING_STATUS_OPTIONS} value={draft.status} onPick={(v) => set({ status: v as OpeningStatus })} />
            </Group>
            <Section title="About the role" />
            <Stack>
              <TextArea value={draft.about} onChangeText={(v) => set({ about: v })} placeholder="A blank line starts a new paragraph" maxLength={ABOUT_MAX} minHeight={120} maxHeight={320} />
            </Stack>
            <Section title="What you’ll do" />
            <Stack>
              <TextArea value={draft.does} onChangeText={(v) => set({ does: v })} placeholder="One a line, up to 12" minHeight={96} maxHeight={280} />
            </Stack>
            <Section title="What we’re looking for" />
            <Stack>
              <TextArea value={draft.needs} onChangeText={(v) => set({ needs: v })} placeholder="One a line, up to 12" minHeight={96} maxHeight={280} />
            </Stack>
          </View>
          {held &&
            (held.applications === 0 ? (
              <Buttons>
                <Button label="Delete opening" bad dark disabled={!!busy} onPress={() => setAsking(true)} />
              </Buttons>
            ) : (
              <Text style={[ui.note, s.cant]}>{CANT_DELETE}</Text>
            ))}
        </ScrollView>
      </KeyboardAvoidingView>
      <Sheet
        open={asking}
        onClose={() => {
          setAsking(false);
          setError(null);
        }}
        title="Delete opening"
        locked={busy === 'delete'}
      >
        <SheetLine>{DELETE_OPENING}</SheetLine>
        {!!error && (
          <Text style={s.sheetError} accessibilityRole="alert">
            {error}
          </Text>
        )}
        <View style={s.foot}>
          <Button label="Delete for good" bad busy={busy === 'delete'} onPress={() => void remove()} />
        </View>
      </Sheet>
    </>
  );
}

const s = StyleSheet.create({
  error: { marginTop: 16, marginHorizontal: layout.side, fontFamily: font.text, fontSize: 13, lineHeight: 18, color: functional.amber },
  top: { marginTop: layout.block },
  lines: { marginTop: 16 },
  cant: { marginTop: layout.section },
  sheetError: { marginTop: 12, fontFamily: font.text, fontSize: 13, lineHeight: 18, color: functional.amber },
  foot: { marginTop: layout.block, flexDirection: 'row', gap: 8 },
});
