// A new document (no board draws it: Galaxy's New document form on /documents, in Document3's editor pattern). Short
// name, who signs it (an audience the person manages, DOC_PAGE), title and text; Save draft is POST /galaxy/documents
// with Galaxy's body, then the document's page opens in its place. A refusal shows as the API words it and keeps what was
// typed. Outside documents/ so no short name can land on this route. Rules are documents.ts's.
import type { ApiError, DocAudience, DocVersion } from '@orbit/contract';
import { Header, layout, styles as ui } from '@orbit/mobile/parts';
import { font, space } from '@orbit/mobile/theme';
import { functional } from '@orbit/tokens';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DOC_BODY_MAX, DOC_TITLE_MAX, docChips, docEdits, type NewForm, newBody, newOk, SLUG_MAX } from '../../../documents';
import { Chips, Stack, TextArea, TextLine } from '../../../edit';
import { ActionBar, BAR_SPACE, Button } from '../../../lines';
import { Page } from '../../../page';
import { api, useSession } from '../../../session';

const back = () => (router.canGoBack() ? router.back() : router.replace('/documents'));

export default function NewDocument() {
  return (
    <Page web="/documents" title="New document">
      <Editor />
    </Page>
  );
}

function Editor() {
  const insets = useSafeAreaInsets();
  const staff = useSession()?.me.staff ?? null;
  const chips = docChips(staff);
  const { audience: asked } = useLocalSearchParams<{ audience?: string }>();
  const first = (chips.find((c) => c.key === asked) ?? chips[0])?.key ?? '';
  const [f, setF] = useState<NewForm>({ slug: '', audience: first as DocAudience | '', title: '', body: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const flying = useRef(false);
  const live = useRef(true); // left by a swipe or Android Back while the save was on its way: no replace then
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  const set = (patch: Partial<NewForm>) => setF((x) => ({ ...x, ...patch }));
  const ready = newOk(f, staff);

  const save = async () => {
    if (flying.current || !newOk(f, staff)) return;
    flying.current = true;
    setBusy(true);
    setError(null);
    const r = await api.authed<DocVersion>('POST', '/galaxy/documents', newBody(f));
    flying.current = false;
    setBusy(false);
    if (!r.ok) return setError(r.error);
    docEdits.bump();
    if (live.current) router.replace({ pathname: '/documents/[slug]', params: { slug: r.data.slug } });
  };

  return (
    <KeyboardAvoidingView style={ui.page} behavior="padding">
      <ScrollView
        style={ui.page}
        contentContainerStyle={{ paddingTop: insets.top + space.big, paddingBottom: insets.bottom + BAR_SPACE }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
      >
        <Header title="New document" onBack={back} backDisabled={busy} />
        {chips.length > 1 && <Chips options={chips} value={f.audience} onChange={(a) => set({ audience: a as DocAudience })} spoken="Signed by" />}
        <View style={s.top} pointerEvents={busy ? 'none' : 'auto'}>
          <Stack>
            <TextLine label="Short name" value={f.slug} onChangeText={(slug) => set({ slug })} placeholder="host-agreement" maxLength={SLUG_MAX} autoCapitalize="none" autoCorrect={false} editable={!busy} />
            <TextLine label="Title" value={f.title} onChangeText={(title) => set({ title })} maxLength={DOC_TITLE_MAX} editable={!busy} />
            <TextArea value={f.body} onChangeText={(body) => set({ body })} placeholder="Text" maxLength={DOC_BODY_MAX} minHeight={420} maxHeight={560} editable={!busy} />
          </Stack>
        </View>
        <Text style={ui.note}>Lowercase letters, digits and hyphens. It never changes.</Text>
      </ScrollView>
      {error && (
        <Text style={[s.error, { marginBottom: Math.max(22, insets.bottom) + 60 }]} accessibilityRole="alert">
          {error.message}
        </Text>
      )}
      <ActionBar>
        <Button label="Save draft" onPress={() => void save()} disabled={!ready} busy={busy} />
      </ActionBar>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  top: { marginTop: layout.block },
  error: { marginTop: 16, marginHorizontal: layout.side, fontFamily: font.text, fontSize: 13, lineHeight: 18, color: functional.amber },
});
