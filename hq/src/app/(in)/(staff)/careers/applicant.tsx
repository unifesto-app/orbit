// An application (Applicant3; a row of Galaxy's /careers/[id] table): status, résumé, links, note. No read of its own:
// the row comes from the opening's list (careers.ts holds it). The résumé is GET /galaxy/applications/:id/resume
// (audited), on a tap only, through openFile. Status is PUT /galaxy/applications/:id {status}, from its picker or the
// bar's Move to; a refusal keeps the status shown. Delete asks once more, as Galaxy does, then DELETE
// /galaxy/applications/:id. Nothing here goes to a log, Search's Recent or a push.
import { type ApiError, APPLICATION_STATUSES, type ApplicationStatus } from '@orbit/contract';
import { Header, layout, Section, styles as ui } from '@orbit/mobile/parts';
import { color, font, space } from '@orbit/mobile/theme';
import { functional } from '@orbit/tokens';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { afterDelete, afterStatus, applicantLines, careers, DELETE_APPLICATION, nextStatus, resumeName, resumePath, STATUS_OPTIONS } from '../../../../careers';
import { openFile } from '../../../../files';
import { ActionBar, BAR_SPACE, Button, Group, Line } from '../../../../lines';
import { Page } from '../../../../page';
import { api } from '../../../../session';
import { PickerSheet, Sheet, SheetLine } from '../../../../sheet';
import { Empty } from '../../../../states';

const back = () => (router.canGoBack() ? router.back() : router.replace('/careers'));
const open = (url: string | null) => url && void Linking.openURL(url).catch(() => {});

export default function Applicant() {
  return (
    <Page web="/careers/[id]" title="Application">
      <Body />
    </Page>
  );
}

function Body() {
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const h = useSyncExternalStore(careers.listen, careers.get);
  const found = h.apps?.items.find((x) => x.id === id) ?? null;
  const last = useRef(found);
  if (found) last.current = found;
  const a = found ?? last.current; // the last one shown, so a delete's pop doesn't flash "isn't here"
  const [error, setError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState<'status' | 'delete' | 'resume' | null>(null);
  const [asking, setAsking] = useState<'status' | 'delete' | null>(null);
  const flying = useRef(false);
  const live = useRef(true); // false once left (a swipe or Android Back mid-delete): then the answer doesn't navigate
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);

  if (!a)
    return (
      <View style={[ui.page, { paddingTop: insets.top + space.big }]}>
        <Header title="Application" onBack={back} />
        <Empty text="That application isn’t here." />
      </View>
    );

  const run = async (what: 'status' | 'delete' | 'resume', go: () => Promise<{ ok: true } | { ok: false; error: ApiError }>) => {
    if (flying.current) return false;
    flying.current = true;
    setBusy(what);
    setError(null);
    const r = await go();
    flying.current = false;
    setBusy(null);
    if (!r.ok) setError(r.error);
    return r.ok;
  };
  const setStatus = (status: ApplicationStatus) =>
    status !== a.status &&
    void run('status', async () => {
      const r = await api.authed<null>('PUT', `/galaxy/applications/${encodeURIComponent(a.id)}`, { status });
      if (r.ok) careers.set(afterStatus(careers.get(), a.id, status));
      return r;
    });
  const remove = async () => {
    const done = await run('delete', () => api.authed<null>('DELETE', `/galaxy/applications/${encodeURIComponent(a.id)}`));
    if (!done) return;
    setAsking(null);
    if (live.current) back();
    careers.set(afterDelete(careers.get(), a.id));
  };
  const resume = () => void run('resume', () => openFile(resumePath(a.id), resumeName(a.name)));

  const l = applicantLines(a, Date.now());
  const next = nextStatus(a.status);
  return (
    <View style={ui.page}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + space.big, paddingBottom: insets.bottom + BAR_SPACE }}>
        <Header title={a.name} onBack={back} />
        <Group style={s.first}>
          <Line label="Status" value={l.status} onPress={busy ? undefined : () => setAsking('status')} chevron right={busy === 'status' ? <ActivityIndicator color={color.secondary} /> : undefined} />
          <Line label="Applied" value={l.applied} />
          <Line label="Email" value={l.email} onPress={() => open(`mailto:${l.email}`)} chevron={false} />
          {!!l.phone && <Line label="Phone" value={l.phone} />}
          {!!l.linkedin && <Line label="LinkedIn" onPress={() => open(l.linkedin)} />}
          {!!l.work && <Line label="Work" onPress={() => open(l.work)} />}
          <Line label="Résumé" value="PDF" onPress={busy ? undefined : resume} chevron right={busy === 'resume' ? <ActivityIndicator color={color.secondary} /> : undefined} />
        </Group>
        {error && asking !== 'delete' && (
          <Text style={s.error} accessibilityRole="alert">
            {error.message}
          </Text>
        )}
        {!!l.note && (
          <>
            <Section title="Their note" />
            <Text style={s.body} selectable>
              {l.note}
            </Text>
          </>
        )}
      </ScrollView>
      <ActionBar>
        <Button label="Delete" bad dark disabled={!!busy} onPress={() => setAsking('delete')} />
        {next && <Button label={`Move to ${APPLICATION_STATUSES[next]}`} dark busy={busy === 'status'} disabled={!!busy} onPress={() => setStatus(next)} />}
      </ActionBar>
      <PickerSheet open={asking === 'status'} onClose={() => setAsking(null)} title="Status" options={STATUS_OPTIONS} value={a.status} onPick={(v) => setStatus(v as ApplicationStatus)} />
      <Sheet
        open={asking === 'delete'}
        onClose={() => {
          setAsking(null);
          setError(null);
        }}
        title="Delete"
        locked={busy === 'delete'}
      >
        <SheetLine>{DELETE_APPLICATION(a.name)}</SheetLine>
        {error && (
          <Text style={s.sheetError} accessibilityRole="alert">
            {error.message}
          </Text>
        )}
        <View style={s.foot}>
          <Button label="Delete for good" bad busy={busy === 'delete'} onPress={() => void remove()} />
        </View>
      </Sheet>
    </View>
  );
}

const s = StyleSheet.create({
  first: { marginTop: layout.block },
  body: { marginHorizontal: layout.side, fontFamily: font.text, fontSize: 15, lineHeight: 24, color: color.text },
  error: { marginTop: 8, marginHorizontal: layout.side, fontFamily: font.text, fontSize: 13, lineHeight: 18, color: functional.amber },
  sheetError: { marginTop: 12, fontFamily: font.text, fontSize: 13, lineHeight: 18, color: functional.amber },
  foot: { marginTop: layout.block, flexDirection: 'row', gap: 8 },
});
