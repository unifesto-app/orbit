import { type ApiError, type GalaxyPersonFile, hasPage, type StaffRole } from '@orbit/contract';
import { Header, layout, styles as ui } from '@orbit/mobile/parts';
import { space } from '@orbit/mobile/theme';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshControl, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ActionBar, BAR_SPACE, Button, Group, Line, Tag, Tags } from '../../../../lines';
import { openPage, Page } from '../../../../page';
import { actionsOn, detailLines, deviceLines, historyLines, personTags } from '../../../../people';
import { GiveSheet, LiftSheet, SuspendSheet, UnbarSheet } from '../../../../personSheets';
import { api, useSession } from '../../../../session';
import { Failed, Loading } from '../../../../states';

type Got = { file: GalaxyPersonFile | null; roles: StaffRole[] | null; rolesFailed: boolean; error: ApiError | null };

// A person (User3; Galaxy's users/[id]): Details, Hosts, Devices and History from GET /galaxy/people/:id (each read
// logged: on opening and on a pull only), and the roles Give access offers (GET /galaxy/staff/roles, holders of Staff).
// The bar: Suspend or Lift suspension (Users) and Give access (Staff); Rooms' Lift bar is the Rooms line, for holders of
// Rooms when they're barred. None on one's own account. Each act opens its reason sheet; done, the person is read again.
export default function User() {
  return (
    <Page web="/users/[id]" title="User">
      <Person />
    </Page>
  );
}

type Sheet = 'suspend' | 'lift' | 'give' | 'unbar' | null;

function Person() {
  const insets = useSafeAreaInsets();
  const me = useSession()?.me;
  const staff = me?.staff ?? null;
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const [got, setGot] = useState<Got>({ file: null, roles: null, rolesFailed: false, error: null });
  const [pulled, setPulled] = useState(false);
  const [sheet, setSheet] = useState<Sheet>(null);
  const turn = useRef(0);
  const gives = hasPage(staff, 'staff');

  const read = useCallback(async () => {
    const at = ++turn.current;
    const [r, roles] = await Promise.all([
      api.authed<GalaxyPersonFile>('GET', `/galaxy/people/${encodeURIComponent(id)}`),
      gives ? api.authed<StaffRole[]>('GET', '/galaxy/staff/roles') : null,
    ]);
    if (at !== turn.current) return;
    setGot((g) => ({
      file: r.ok ? r.data : g.file,
      roles: roles?.ok ? roles.data : g.roles,
      rolesFailed: !!roles && !roles.ok,
      error: r.ok ? null : r.error,
    }));
  }, [id, gives]);
  useEffect(() => void read(), [read]);
  const pull = () => {
    setPulled(true);
    void read().finally(() => setPulled(false));
  };

  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const p = got.file;
  if (!p)
    return (
      <View style={[ui.page, { paddingTop: insets.top + space.big }]}>
        <Header title="User" onBack={back} />
        {got.error ? <Failed text="Couldn’t load this person." error={got.error} onRetry={pull} /> : <Loading />}
      </View>
    );

  const can = actionsOn(staff, me?.id ?? null, p);
  const name = p.name ?? 'No name yet';
  const close = () => setSheet(null);
  const done = () => void read();
  const bar = can.suspend || can.lift || can.give;

  return (
    <View style={ui.page}>
      <ScrollView
        contentContainerStyle={{ paddingTop: insets.top + space.big, paddingBottom: insets.bottom + (bar ? BAR_SPACE : layout.block) }}
        refreshControl={<RefreshControl refreshing={pulled} onRefresh={pull} />}
      >
        <Header title={name} onBack={back} />
        {got.error && !pulled && <Text style={ui.note}>Couldn’t refresh. Pull down to try again.</Text>}
        <Tags>
          {personTags(p).map((t) => (
            <Tag key={t.text} {...t} />
          ))}
        </Tags>
        <Group title="Details">
          {detailLines(p).map((l) => (
            <Line key={l.key} label={l.label} value={l.value} />
          ))}
          {can.unbar && <Line key="unbar" label="Lift bar from rooms" onPress={() => setSheet('unbar')} />}
        </Group>
        {p.hosts.length > 0 && (
          <Group title="Hosts">
            {p.hosts.map((h) => (
              <Line
                key={h.id}
                label={h.name}
                value={h.owner ? 'Admin, Owner' : 'Admin'}
                onPress={hasPage(staff, 'hosts') ? () => openPage(`/hosts/${encodeURIComponent(h.id)}`) : undefined}
              />
            ))}
          </Group>
        )}
        {p.devices.length > 0 && (
          <Group title="Devices">
            {deviceLines(p, Date.now()).map((l) => (
              <Line key={l.key} label={l.label} value={l.value} />
            ))}
          </Group>
        )}
        {p.history.length > 0 && (
          <Group title="History">
            {historyLines(p).map((l) => (
              <Line key={l.key} label={l.label} sub={l.sub} value={l.value} />
            ))}
          </Group>
        )}
      </ScrollView>
      {bar && (
        <ActionBar>
          {can.suspend && <Button label="Suspend" bad onPress={() => setSheet('suspend')} />}
          {can.lift && <Button label="Lift suspension" onPress={() => setSheet('lift')} />}
          {can.give && <Button label="Give access" onPress={() => setSheet('give')} />}
        </ActionBar>
      )}
      {can.suspend && <SuspendSheet key={`s${p.id}`} id={p.id} name={name} open={sheet === 'suspend'} onClose={close} onDone={done} />}
      {can.lift && <LiftSheet key={`l${p.id}`} id={p.id} open={sheet === 'lift'} onClose={close} onDone={done} />}
      {can.give && <GiveSheet key={`g${p.id}`} id={p.id} name={name} roles={got.roles} failed={got.rolesFailed} open={sheet === 'give'} onClose={close} onDone={done} />}
      {can.unbar && <UnbarSheet key={`u${p.id}`} id={p.id} open={sheet === 'unbar'} onClose={close} onDone={done} />}
    </View>
  );
}
