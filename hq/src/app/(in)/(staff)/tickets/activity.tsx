// Tickets' Activity (Galaxy's /tickets/activity): every change to the board and every note, newest first, from HQ and
// from Claude Code alike. GET /galaxy/pm/activity on opening and on a pull. No board draws it: Ticket3's thread rows, as
// a list. Messages are partly Claude's, so they're plain text.
import type { PmActivity } from '@orbit/contract';
import { useLoad } from '@orbit/mobile/load';
import { Header, layout, styles as ui } from '@orbit/mobile/parts';
import { color, space } from '@orbit/mobile/theme';
import { router } from 'expo-router';
import { useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Face, ListRow } from '../../../../lines';
import { Page } from '../../../../page';
import { api, useSession } from '../../../../session';
import { Empty, Failed, Loading } from '../../../../states';
import { noteRow } from '../../../../tickets';

const back = () => (router.canGoBack() ? router.back() : router.replace('/tickets'));

export default function TicketsActivity() {
  return (
    <Page web="/tickets/activity" title="Activity">
      <List />
    </Page>
  );
}

function List() {
  const insets = useSafeAreaInsets();
  const myName = useSession()?.me.name ?? null;
  const [pulled, setPulled] = useState(false);
  const load = useLoad<PmActivity[]>('pm-activity', () =>
    api.authed<PmActivity[]>('GET', '/galaxy/pm/activity').then((r) => {
      setPulled(false);
      return r;
    }),
  );
  const pull = () => {
    setPulled(true);
    load.reload();
  };
  const now = Date.now();
  return (
    <FlatList
      style={ui.page}
      contentContainerStyle={{ paddingTop: insets.top + space.big, paddingBottom: insets.bottom + layout.block }}
      data={load.data ?? []}
      keyExtractor={(a) => a.id}
      ListHeaderComponent={
        <>
          <Header title="Activity" onBack={back} />
          <View style={s.gap} />
          {!load.data && (load.error ? <Failed text="Couldn’t load activity." error={load.error} onRetry={pull} /> : <Loading />)}
          {load.data && load.error && !pulled && <Text style={ui.note}>Couldn’t refresh. Pull down to try again.</Text>}
          {load.data?.length === 0 && <Empty text="Nothing yet." />}
        </>
      }
      renderItem={({ item }) => {
        const r = noteRow(item, myName, now);
        return (
          <View style={s.row}>
            <ListRow lead={<Face initials={r.face} />} title={r.title} sub={r.sub} wrap />
          </View>
        );
      }}
      ItemSeparatorComponent={Gap}
      refreshControl={<RefreshControl refreshing={pulled} onRefresh={pull} tintColor={color.secondary} />}
    />
  );
}

const Gap = () => <View style={s.between} />;

const s = StyleSheet.create({
  gap: { height: layout.block },
  row: { marginHorizontal: layout.side },
  between: { height: 20 },
});
