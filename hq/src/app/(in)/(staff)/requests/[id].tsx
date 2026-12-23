// A request (Request3; Galaxy's /requests/[id]): who sent it, the host and its first event, and the answers in the bar,
// each with a reason (POST /galaxy/event-requests/:id/approve, changes or decline). Read on opening and on a pull; an
// answer shows the request the API sends back. No answers on your own request (requests.ts's `decisions`).
import { hasPage, type StaffEventRequest } from '@orbit/contract';
import { useLoad } from '@orbit/mobile/load';
import { Header, styles as ui } from '@orbit/mobile/parts';
import { color, space } from '@orbit/mobile/theme';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { RefreshControl, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ActionBar, BAR_SPACE, Button, Group, Line, Tag, Tags } from '../../../../lines';
import { openPage, Page } from '../../../../page';
import { type Decision, DECISION, decisions, decisionWrite, isId, requestFile } from '../../../../requests';
import { api, useSession } from '../../../../session';
import { ReasonSheet } from '../../../../sheet';
import { Empty, Failed, Loading } from '../../../../states';

const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

export default function RequestScreen() {
  return (
    <Page web="/requests/[id]" title="Request">
      <RequestPage />
    </Page>
  );
}

function RequestPage() {
  const insets = useSafeAreaInsets();
  const me = useSession()?.me;
  const staff = me?.staff ?? null;
  const { id } = useLocalSearchParams<{ id: string }>();
  const ok = isId(id);
  const [answered, setAnswered] = useState<StaffEventRequest | null>(null); // the API's answer to a decision
  const [pulled, setPulled] = useState(false);
  const [asking, setAsking] = useState<Decision | null>(null);
  const load = useLoad<StaffEventRequest>(ok ? `request|${id}` : null, () =>
    api.authed<StaffEventRequest>('GET', `/galaxy/event-requests/${id}`).then((r) => {
      setPulled(false);
      if (r.ok) setAnswered(null); // a fresh read outdates the answer
      return r;
    }),
  );
  const q = answered?.id === id ? answered : load.data;

  const pull = () => {
    setPulled(true);
    load.reload();
  };

  const head = <Header title={q?.host.name ?? 'Request'} onBack={back} />;
  if (!ok || !q)
    return (
      <View style={[ui.page, { paddingTop: insets.top + space.big }]}>
        {head}
        {!ok ? <Empty text="That request isn’t here." /> : load.error ? <Failed text="Couldn’t load the request." error={load.error} onRetry={load.reload} /> : <Loading />}
      </View>
    );

  const f = requestFile(q, { people: hasPage(staff, 'users'), hosts: hasPage(staff, 'hosts') });
  const acts = decisions(me, q);
  return (
    <View style={ui.page}>
      <ScrollView
        contentContainerStyle={{ paddingTop: insets.top + space.big, paddingBottom: insets.bottom + (acts.length ? BAR_SPACE : space.big) }}
        refreshControl={<RefreshControl refreshing={pulled} onRefresh={pull} tintColor={color.secondary} />}
      >
        {head}
        <Tags>
          {f.tags.map((t) => (
            <Tag key={t.text} text={t.text} tone={t.tone} />
          ))}
        </Tags>
        {load.error && !pulled && <Text style={ui.note}>Couldn’t refresh. Pull down to try again.</Text>}
        <Group title="Request">
          {f.request.map((l) => (
            <Line key={l.label} label={l.label} sub={l.sub} value={l.value} onPress={l.open ? () => openPage(l.open!) : undefined} />
          ))}
        </Group>
        <Group title="Host">
          {f.host.map((l) => (
            <Line key={l.label} label={l.label} muted={l.muted} />
          ))}
        </Group>
        <Group title="First event">
          {f.event.map((l) => (
            <Line key={l.label} label={l.label} value={l.value} muted={l.muted} />
          ))}
        </Group>
      </ScrollView>
      {acts.length > 0 && (
        <ActionBar>
          {acts.map((d) => (
            <Button key={d} label={DECISION[d].button} bad={DECISION[d].bad} dark={d !== 'approve'} onPress={() => setAsking(d)} />
          ))}
        </ActionBar>
      )}
      {acts.map((d) => (
        <ReasonSheet
          key={`${q.id}|${d}`}
          open={asking === d}
          onClose={() => setAsking(null)}
          title={DECISION[d].title}
          placeholder={DECISION[d].placeholder}
          confirm={DECISION[d].button}
          bad={DECISION[d].bad}
          onConfirm={async (reason) => {
            const w = decisionWrite(q.id, d, reason);
            const r = await api.authed<StaffEventRequest>(w.method, w.path, w.body);
            if (!r.ok) return r.error;
            setAnswered(r.data);
            return null;
          }}
        />
      ))}
    </View>
  );
}
