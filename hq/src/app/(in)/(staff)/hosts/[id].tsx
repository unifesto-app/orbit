// A host (Host3; Galaxy's /hosts/[id]): its details, team and clubs, Suspend or Lift and Verify or Unverify in the bar,
// Parent's picker and the signed agreement's PDF. GET /galaxy/hosts/:id writes an audit row, so it's read on opening and
// on a pull only; a write patches the page from its answer (hosts.ts). The API refuses staff on the host's team.
import type { GalaxyHostFile, GalaxyHostRow } from '@orbit/contract';
import { useLoad } from '@orbit/mobile/load';
import { Header, styles as ui } from '@orbit/mobile/parts';
import { color, font, space } from '@orbit/mobile/theme';
import { functional } from '@orbit/tokens';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TextLine, TickLine } from '../../../../edit';
import { openFile } from '../../../../files';
import {
  afterAct,
  afterParent,
  AGREEMENT_FILE,
  HOST_ACT,
  HOST_MIN,
  type HostAct,
  hostActs,
  hostFile,
  hostSearch,
  hostWho,
  hostWrite,
  NO_PARENT,
  parentChoices,
  parentReady,
  parentWrite,
} from '../../../../hosts';
import { ActionBar, BAR_SPACE, Button, Group, Line, Tag, Tags } from '../../../../lines';
import { queryOf } from '../../../../lists';
import { openPage, Page } from '../../../../page';
import { isId } from '../../../../requests';
import { api } from '../../../../session';
import { ReasonSheet } from '../../../../sheet';
import { Empty, Failed, Loading } from '../../../../states';

const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

export default function HostScreen() {
  return (
    <Page web="/hosts/[id]" title="Host">
      <HostPage />
    </Page>
  );
}

function HostPage() {
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const ok = isId(id);
  const [patched, setPatched] = useState<GalaxyHostFile | null>(null); // the page after a write, from its answer
  const [pulled, setPulled] = useState(false);
  const [asking, setAsking] = useState<HostAct | 'parent' | null>(null);
  const [pdf, setPdf] = useState<{ busy: boolean; error: string | null }>({ busy: false, error: null });
  const opening = useRef(false);
  const load = useLoad<GalaxyHostFile>(ok ? `host|${id}` : null, () =>
    api.authed<GalaxyHostFile>('GET', `/galaxy/hosts/${id}`).then((r) => {
      setPulled(false);
      if (r.ok) setPatched(null);
      return r;
    }),
  );
  const h = patched?.id === id ? patched : load.data;

  const pull = () => {
    setPulled(true);
    load.reload();
  };

  const head = <Header title={h?.name ?? 'Host'} onBack={back} />;
  if (!ok || !h)
    return (
      <View style={[ui.page, { paddingTop: insets.top + space.big }]}>
        {head}
        {!ok ? <Empty text="That host isn’t here." /> : load.error ? <Failed text="Couldn’t load the host." error={load.error} onRetry={load.reload} /> : <Loading />}
      </View>
    );

  const f = hostFile(h);
  const d = f.details;
  const agreement = async () => {
    if (!d.pdf || opening.current) return;
    opening.current = true;
    setPdf({ busy: true, error: null });
    const r = await openFile(d.pdf, AGREEMENT_FILE);
    opening.current = false;
    setPdf({ busy: false, error: r.ok ? null : r.error.message });
  };
  const acts = hostActs(h);
  return (
    <View style={ui.page}>
      <ScrollView
        contentContainerStyle={{ paddingTop: insets.top + space.big, paddingBottom: insets.bottom + BAR_SPACE }}
        refreshControl={<RefreshControl refreshing={pulled} onRefresh={pull} tintColor={color.secondary} />}
      >
        {head}
        <Tags>
          {f.tags.map((t) => (
            <Tag key={t.text} text={t.text} tone={t.tone} />
          ))}
        </Tags>
        {load.error && !pulled && <Text style={ui.note}>Couldn’t refresh. Pull down to try again.</Text>}
        <Group title="Details">
          <Line label="Verified" value={d.verified} />
          <Line label="City" value={d.city} />
          <Line label="Followers" value={d.followers} figure />
          <Line label="Shown" value={d.shown} />
          {!!d.website && <Line label="Website" value={d.website} />}
          <Line label="Parent" value={d.parent} onPress={() => setAsking('parent')} />
          <Line label="Owner" value={d.owner} />
          {d.agreement !== null && (
            <Line
              label="Agreement"
              value={d.agreement}
              onPress={d.pdf ? () => void agreement() : undefined}
              right={pdf.busy ? <ActivityIndicator color={color.secondary} /> : undefined}
            />
          )}
          {!!d.suspendedFor && <Line label="Suspended for" value={d.suspendedFor} />}
        </Group>
        {!!pdf.error && (
          <Text style={s.error} accessibilityRole="alert">
            {pdf.error}
          </Text>
        )}
        <Group title="Team">
          {f.team.map((m) => (
            <Line key={m.key} label={m.name} value={m.role} />
          ))}
        </Group>
        {f.clubs.length > 0 && (
          <Group title="Clubs">
            {f.clubs.map((c) => (
              <Line key={c.id} label={c.name} onPress={() => openPage(c.href)} />
            ))}
          </Group>
        )}
      </ScrollView>
      <ActionBar>
        {acts.map((a) => (
          <Button key={a} label={HOST_ACT[a].button} bad={HOST_ACT[a].bad} dark onPress={() => setAsking(a)} />
        ))}
      </ActionBar>
      {acts.map((a) => (
        <ReasonSheet
          key={`${h.id}|${a}`}
          open={asking === a}
          onClose={() => setAsking(null)}
          title={HOST_ACT[a].title}
          placeholder={hostWho(h)}
          confirm={HOST_ACT[a].button}
          bad={HOST_ACT[a].bad}
          onConfirm={async (reason) => {
            const w = hostWrite(h, a, reason);
            const r = await api.authed<{ status?: GalaxyHostFile['status'] }>(w.method, w.path, w.body);
            if (!r.ok) return r.error;
            setPatched(afterAct(h, a, reason, r.data, new Date().toISOString()));
            return null;
          }}
        />
      ))}
      <ParentSheet key={h.id} host={h} open={asking === 'parent'} onClose={() => setAsking(null)} onSet={setPatched} />
    </View>
  );
}

/** Parent's picker: a search on Return (GET /galaxy/hosts?q=), a tick on the chosen host (no read for it), then the
 * reason. None, while it has a parent, takes it out from under one. */
function ParentSheet({ host, open, onClose, onSet }: { host: GalaxyHostFile; open: boolean; onClose: () => void; onSet: (h: GalaxyHostFile) => void }) {
  const [text, setText] = useState('');
  const [found, setFound] = useState<GalaxyHostRow[]>([]);
  const [said, setSaid] = useState<string | null>(null); // too short, nothing found, or the API's refusal
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const asked = useRef(0);
  const search = async (t: string) => {
    const q = queryOf(t, HOST_MIN);
    if (!q) return setSaid(q === null ? `Type at least ${HOST_MIN} characters.` : null);
    const at = ++asked.current;
    setBusy(true);
    setSaid(null);
    const r = await api.authed<GalaxyHostRow[]>('GET', hostSearch(q));
    if (at !== asked.current) return;
    setBusy(false);
    if (!r.ok) return setSaid(r.error.message);
    setFound(r.data);
    setPicked((p) => (p === NO_PARENT || r.data.some((x) => x.id === p) ? p : null)); // a pick the new list lacks goes
    if (!parentChoices(host, r.data).some((c) => c.key !== NO_PARENT)) setSaid(host.clubs.length ? 'A host with clubs can’t go under another.' : 'No host matches.');
  };
  const choices = parentChoices(host, found);
  return (
    <ReasonSheet
      open={open}
      onClose={onClose}
      title="Parent"
      placeholder={hostWho(host)}
      confirm="Set parent"
      ready={parentReady(host, picked)}
      onConfirm={async (reason) => {
        const w = parentWrite(host, picked!, reason);
        const r = await api.authed<unknown>(w.method, w.path, w.body);
        if (!r.ok) return r.error;
        onSet(afterParent(host, picked!, found));
        setPicked(null);
        return null;
      }}
    >
      <TextLine
        label="Host"
        value={text}
        onChangeText={setText}
        onSubmitEditing={(e) => void search(e.nativeEvent.text)}
        placeholder="Name or link"
        returnKeyType="search"
        autoCapitalize="none"
        autoCorrect={false}
      />
      {busy && <ActivityIndicator color={color.secondary} />}
      {!!said && <Text style={s.said}>{said}</Text>}
      {choices.length > 0 && (
        <ScrollView style={s.found} keyboardShouldPersistTaps="handled">
          <Group style={s.flush}>
            {choices.map((c) => (
              <TickLine key={c.key || 'none'} label={c.label} value={c.value} on={picked === c.key} onPress={() => setPicked(c.key)} />
            ))}
          </Group>
        </ScrollView>
      )}
    </ReasonSheet>
  );
}

const s = StyleSheet.create({
  error: { marginTop: 8, marginHorizontal: 20, fontFamily: font.text, fontSize: 13, lineHeight: 18, color: functional.amber },
  said: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  found: { maxHeight: 160 }, // the title and search stay on a small phone with the keyboard up
  flush: { marginHorizontal: 0 },
});
