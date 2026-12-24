// A document (Document3, DocPublish3; Galaxy's /documents/[slug]). GET /galaxy/documents/:slug?page= on opening and on a
// pull (it writes no audit row; it's read again after a publish, an ask or a void, as Galaxy's refresh(), since those
// change who was asked). Chips: Draft (the editor: Save draft PUT …/:slug {title, body}, which starts the next version
// when every one is published; Publish POST …/:slug/publish {resign}, off until the sign-again choice is made),
// Signatures (who was asked, a page at a time: a signed one's PDF on a tap, audit-logged; a waiting one's Void with a
// reason; Ask to sign POST /galaxy/signatures), and Versions (each published one, its text on a tap). Ask to sign and
// Void are drawn by no board: Galaxy's fields in the sheet pattern. A refusal shows as the API words it and keeps what
// was typed. Rules are documents.ts's.
import type { ApiError, DocDetail, DocSignature, DocVersion } from '@orbit/contract';
import { Header, layout, styles as ui } from '@orbit/mobile/parts';
import { color, font, space } from '@orbit/mobile/theme';
import { functional } from '@orbit/tokens';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  type AskForm,
  askBody,
  askOk,
  canPublish,
  DOC_BODY_MAX,
  DOC_TITLE_MAX,
  docEdits,
  docPage,
  docTabs,
  detailPath,
  draftLine,
  emptyAsk,
  FIELD_MAX,
  nextTyped,
  PDF_FILE,
  pdfPath,
  publishBody,
  type Resign,
  saveBody,
  saveOk,
  sigRow,
  slugOk,
  type Typed,
  typedOf,
  versionLines,
} from '../../../../documents';
import { Chips, Stack, TextArea, TextLine, Tick } from '../../../../edit';
import { openFile } from '../../../../files';
import { ActionBar, BAR_SPACE, Button, Buttons, Group, Line, ListRow } from '../../../../lines';
import { mergePage, nextPage, type Paged } from '../../../../lists';
import { Page } from '../../../../page';
import { api } from '../../../../session';
import { ReasonSheet, Sheet, SheetLine } from '../../../../sheet';
import { Empty, Failed, Loading } from '../../../../states';
import { SheetBody, SheetError } from '../../../../eventEditors';

const back = () => (router.canGoBack() ? router.back() : router.replace('/documents'));
const SIGS = 'signatures';
const pageOf = (d: DocDetail) => ({ items: d.signatures, total: d.total, page: d.page, pageSize: d.pageSize });

export default function DocumentScreen() {
  return (
    <Page web="/documents/[slug]" title="Document">
      <Body />
    </Page>
  );
}

function Body() {
  const insets = useSafeAreaInsets();
  const { slug: param } = useLocalSearchParams<{ slug: string }>();
  const slug = typeof param === 'string' ? param : '';
  const ok = slugOk(slug);
  const [d, setD] = useState<DocDetail | null>(null);
  const [sigs, setSigs] = useState<Paged<DocSignature> | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [pulled, setPulled] = useState(false);
  const [tab, setTab] = useState('draft');
  const [typed, setTyped] = useState<Typed | null>(null);
  const [busy, setBusy] = useState(false); // a save on its way
  const [saveError, setSaveError] = useState<ApiError | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [asking, setAsking] = useState(false);
  const [voiding, setVoiding] = useState<DocSignature | null>(null);
  const [more, setMore] = useState<'idle' | 'loading' | 'failed'>('idle');
  const [pdf, setPdf] = useState<{ id: string | null; error: string | null }>({ id: null, error: null });
  const [reading, setReading] = useState<string | null>(null); // the version whose text shows
  const base = useRef<DocVersion | null>(null); // the newest version the editor started from
  const typedNow = useRef<Typed | null>(null);
  typedNow.current = typed;
  const turn = useRef(0);
  const flying = useRef(false);

  // The page as read: the editor keeps what was typed over it (documents.ts nextTyped).
  const apply = useCallback((data: DocDetail) => {
    const top = data.versions[0]!;
    setTyped(nextTyped(base.current, typedNow.current, top));
    base.current = top;
    setD(data);
    setSigs(mergePage<DocSignature>(null, SIGS, pageOf(data)));
    setMore('idle');
  }, []);
  const inFlight = useRef(false); // a read on its way, for a save to start again once it drops it
  const read = useCallback(async () => {
    const at = ++turn.current;
    inFlight.current = true;
    const r = await api.authed<DocDetail>('GET', detailPath(slug));
    if (at !== turn.current) return;
    inFlight.current = false;
    setError(r.ok ? null : r.error);
    if (r.ok) apply(r.data);
  }, [slug, apply]);
  useEffect(() => {
    if (ok) void read();
  }, [ok, read]);
  const pull = () => {
    setPulled(true);
    setSaveError(null);
    void read().finally(() => setPulled(false));
  };
  // After a publish, an ask or a void: who was asked has changed, and so has the list's tally.
  const changed = () => {
    docEdits.bump();
    void read();
  };

  if (!ok || !d || !typed)
    return (
      <View style={[ui.page, { paddingTop: insets.top + space.big }]}>
        <Header title="Document" onBack={back} />
        {!ok ? <Empty text="That document isn’t here." /> : error ? <Failed text="Couldn’t load the document." error={error} onRetry={pull} /> : <Loading />}
      </View>
    );

  const p = docPage(d);
  const { top, latest } = p;
  const first = !latest;
  const now = Date.now();

  const save = async () => {
    if (flying.current || !saveOk(top, typed)) return;
    flying.current = true;
    setBusy(true);
    setSaveError(null);
    const r = await api.authed<DocVersion>('PUT', `/galaxy/documents/${encodeURIComponent(top.slug)}`, saveBody(typed));
    flying.current = false;
    setBusy(false);
    if (!r.ok) return setSaveError(r.error); // what was typed stays
    const again = inFlight.current; // a read after a void or an ask: started again below, after this save
    turn.current++; // a read started before this save lands after it: dropped, so it can't put the old text back
    setMore('idle');
    const v = r.data;
    base.current = v;
    setTyped(typedOf(v));
    setD((x) => x && { ...x, versions: [v, ...(x.versions[0]?.id === v.id ? x.versions.slice(1) : x.versions)] });
    docEdits.bump();
    if (again) void read();
  };
  const loadMore = async () => {
    const page = nextPage(sigs);
    if (page === null || more === 'loading') return;
    const at = turn.current;
    setMore('loading');
    const r = await api.authed<DocDetail>('GET', detailPath(top.slug, page));
    if (at !== turn.current) return; // read again meanwhile
    setMore(r.ok ? 'idle' : 'failed');
    if (r.ok) setSigs((x) => x && mergePage(x, SIGS, pageOf(r.data)));
  };
  const openPdf = async (id: string) => {
    if (pdf.id) return;
    setPdf({ id, error: null });
    const r = await openFile(pdfPath(id), PDF_FILE);
    setPdf({ id: null, error: r.ok ? null : r.error.message });
  };
  const voidIt = async (s: DocSignature, reason: string): Promise<ApiError | null> => {
    const r = await api.authed<null>('POST', `/galaxy/signatures/${encodeURIComponent(s.id)}/void`, { reason });
    if (!r.ok) return r.error;
    changed();
    return null;
  };

  const shown = sigs?.items ?? [];
  return (
    <>
      <KeyboardAvoidingView style={ui.page} behavior="padding">
        <ScrollView
          style={ui.page}
          contentContainerStyle={{ paddingTop: insets.top + space.big, paddingBottom: insets.bottom + (tab === 'draft' ? BAR_SPACE : layout.block) }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          refreshControl={<RefreshControl refreshing={pulled} onRefresh={pull} tintColor={color.secondary} />}
        >
          <Header title={top.title} onBack={back} backDisabled={busy} />
          <Chips options={docTabs(d.total, p.published.length)} value={tab} onChange={setTab} spoken={top.title} />
          {error && !pulled && <Text style={ui.note}>Couldn’t refresh. Pull down to try again.</Text>}

          {tab === 'draft' && (
            <>
              <View style={s.top} pointerEvents={busy ? 'none' : 'auto'}>
                <Stack>
                  <TextLine label="Title" value={typed.title} onChangeText={(t) => setTyped({ ...typed, title: t })} maxLength={DOC_TITLE_MAX} editable={!busy} />
                  <TextArea value={typed.body} onChangeText={(b) => setTyped({ ...typed, body: b })} placeholder="Text" maxLength={DOC_BODY_MAX} minHeight={420} maxHeight={560} editable={!busy} />
                </Stack>
              </View>
              <Text style={s.line}>{draftLine(top)}</Text>
            </>
          )}

          {tab === 'signatures' && (
            <>
              {!!pdf.error && (
                <Text style={s.error} accessibilityRole="alert">
                  {pdf.error}
                </Text>
              )}
              <View style={s.list}>
                {shown.length === 0 && <Empty text="Nobody asked yet." />}
                {shown.map((x) => {
                  const r = sigRow(x, now);
                  const tap = r.act === 'pdf' ? () => void openPdf(x.id) : r.act === 'void' ? () => setVoiding(x) : undefined;
                  return (
                    <View key={x.id} style={s.sig}>
                      <View style={s.grow}>
                        <ListRow title={r.title} sub={r.sub} tag={r.tag} onPress={tap} wrap />
                      </View>
                      {pdf.id === x.id && <ActivityIndicator color={color.secondary} />}
                    </View>
                  );
                })}
              </View>
              <Buttons>
                {latest && <Button label="Ask to sign" dark onPress={() => setAsking(true)} />}
                {nextPage(sigs) !== null && <Button label={more === 'failed' ? 'Couldn’t load more' : 'More'} dark onPress={() => void loadMore()} busy={more === 'loading'} />}
              </Buttons>
            </>
          )}

          {tab === 'versions' &&
            (p.published.length === 0 ? (
              <Empty text="Nothing published yet." />
            ) : (
              p.published.map((v) => {
                const l = versionLines(v, now);
                const open = reading === v.id;
                return (
                  <View key={v.id}>
                    <Group title={`Version ${v.version}`}>
                      <Line label="Published" value={l.published} />
                      <Line label="Title" value={l.title} />
                      <Line label="Who signs again" value={l.again} />
                      <Line label={open ? 'Hide text' : `Read version ${v.version}`} onPress={() => setReading(open ? null : v.id)} />
                    </Group>
                    {open && (
                      <Text style={s.body} selectable>
                        {v.body}
                      </Text>
                    )}
                  </View>
                );
              })
            ))}
        </ScrollView>
        {tab === 'draft' && saveError && (
          <Text style={[s.error, { marginBottom: Math.max(22, insets.bottom) + 60 }]} accessibilityRole="alert">
            {saveError.message}
          </Text>
        )}
        {tab === 'draft' && (
          <ActionBar>
            <Button label="Save draft" dark onPress={() => void save()} disabled={!saveOk(top, typed)} busy={busy} />
            {!top.publishedAt && <Button label={`Publish v${p.next}`} onPress={() => setPublishing(true)} disabled={busy || !canPublish(top, typed)} />}
          </ActionBar>
        )}
      </KeyboardAvoidingView>
      <PublishSheet key={top.id} open={publishing} onClose={() => setPublishing(false)} slug={top.slug} version={p.next} first={first} onDone={(v) => {
          setD((x) => (x && x.versions[0]?.id === v.id ? { ...x, versions: [v, ...x.versions.slice(1)] } : x));
          changed();
        }} />
      {latest && <AskSheet key={latest.id} open={asking} onClose={() => setAsking(false)} version={latest} onDone={changed} />}
      {voiding && (
        <ReasonSheet
          key={voiding.id}
          open
          onClose={() => setVoiding(null)}
          title={`Void ${voiding.user.name ?? 'this paper'}`}
          line="Logged. It goes from their papers."
          placeholder="Why it's withdrawn"
          confirm="Void"
          bad
          onConfirm={(reason) => voidIt(voiding, reason)}
        />
      )}
    </>
  );
}

/** DocPublish3: Publish version N, with the sign-again choice for any version after the first (Galaxy's Publish form). */
function PublishSheet({ open, onClose, slug, version, first, onDone }: { open: boolean; onClose: () => void; slug: string; version: number; first: boolean; onDone: (v: DocVersion) => void }) {
  const [choice, setChoice] = useState<Resign | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const flying = useRef(false);
  const body = publishBody(first, choice);
  const go = async () => {
    if (flying.current || !body) return;
    flying.current = true;
    setBusy(true);
    setError(null);
    const r = await api.authed<DocVersion>('POST', `/galaxy/documents/${encodeURIComponent(slug)}/publish`, body);
    flying.current = false;
    setBusy(false);
    if (!r.ok) return setError(r.error);
    onClose();
    onDone(r.data);
  };
  const close = () => {
    setError(null);
    onClose();
  };
  return (
    <Sheet open={open} onClose={close} title={`Publish version ${version}`} locked={busy}>
      <SheetLine>Logged. A published version never changes; the next save starts a new one.</SheetLine>
      {!first && (
        <View style={s.fields} pointerEvents={busy ? 'none' : 'auto'}>
          <Group style={s.flush}>
            <Line label="Everyone signs again" sub="Earlier signatures stop counting" lead={<Tick on={choice === 'yes'} />} onPress={() => setChoice('yes')} chevron={false} checked={choice === 'yes'} />
            <Line label="Only new people sign it" sub="A wording fix, earlier signatures stay current" lead={<Tick on={choice === 'no'} />} onPress={() => setChoice('no')} chevron={false} checked={choice === 'no'} />
          </Group>
        </View>
      )}
      {error && (
        <Text style={s.sheetError} accessibilityRole="alert">
          {error.message}
        </Text>
      )}
      <View style={s.foot}>
        <Button label={`Publish v${version}`} onPress={() => void go()} disabled={!body} busy={busy} />
      </View>
    </Sheet>
  );
}

/** Ask someone to sign the latest published version: Galaxy's Ask form in a sheet. Ids are pasted, as on the web. */
function AskSheet({ open, onClose, version, onDone }: { open: boolean; onClose: () => void; version: DocVersion; onDone: () => void }) {
  const host = version.audience === 'host';
  const [f, setF] = useState<AskForm>(emptyAsk);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const flying = useRef(false);
  const set = (patch: Partial<AskForm>) => setF((x) => ({ ...x, ...patch }));
  const go = async () => {
    if (flying.current || !askOk(f, host)) return;
    flying.current = true;
    setBusy(true);
    setError(null);
    const r = await api.authed<unknown>('POST', '/galaxy/signatures', askBody(version.id, f));
    flying.current = false;
    setBusy(false);
    if (!r.ok) return setError(r.error); // what was typed stays
    setF(emptyAsk);
    onClose();
    onDone();
  };
  const close = () => {
    setError(null);
    onClose();
  };
  const id = { autoCapitalize: 'none', autoCorrect: false, editable: !busy } as const;
  return (
    <Sheet open={open} onClose={close} title={`Ask to sign version ${version.version}`} locked={busy} shrink>
      <SheetLine>Logged. They find it in My papers.</SheetLine>
      <SheetBody>
        <TextLine label="Their user id" value={f.userId} onChangeText={(userId) => set({ userId })} placeholder="From their page in Users" {...id} />
        {host && <TextLine label="Host id" value={f.hostId} onChangeText={(hostId) => set({ hostId })} placeholder="From the host's page" {...id} />}
        <TextLine label="Name on the paper" value={f.name} onChangeText={(name) => set({ name })} placeholder="The name on their account" maxLength={FIELD_MAX} editable={!busy} />
        <TextLine label="Role" value={f.role} onChangeText={(role) => set({ role })} placeholder="Fills {{role}}" maxLength={FIELD_MAX} editable={!busy} />
        {host && <TextLine label="Host's name on the paper" value={f.host} onChangeText={(h) => set({ host: h })} placeholder="The host's name, or one in Latin letters" maxLength={FIELD_MAX} editable={!busy} />}
      </SheetBody>
      <SheetError error={error} />
      <View style={s.foot}>
        <Button label="Ask to sign" onPress={() => void go()} disabled={!askOk(f, host)} busy={busy} />
      </View>
    </Sheet>
  );
}

const s = StyleSheet.create({
  top: { marginTop: layout.block },
  line: { marginTop: 16, marginHorizontal: layout.side, fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  error: { marginTop: 16, marginHorizontal: layout.side, fontFamily: font.text, fontSize: 13, lineHeight: 18, color: functional.amber },
  list: { marginTop: layout.block, marginHorizontal: layout.side, gap: 20 },
  sig: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  grow: { flex: 1 },
  body: { marginTop: 16, marginHorizontal: layout.side, fontFamily: font.text, fontSize: 15, lineHeight: 24, color: color.text },
  fields: { marginTop: 20, gap: 8 },
  flush: { marginHorizontal: 0 },
  sheetError: { marginTop: 12, fontFamily: font.text, fontSize: 13, lineHeight: 18, color: functional.amber },
  foot: { marginTop: layout.block, flexDirection: 'row', gap: 8 },
});
