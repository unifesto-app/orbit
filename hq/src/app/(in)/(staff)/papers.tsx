// My papers (Galaxy's /papers; Account's My papers): what this account has been asked to sign, and what it has signed,
// from GET /me/papers on open and on a pull. A paper opens the signing screen, (in)/paper/[id], which shows a signed
// one's PDF. Rows as the invite's papers (invite.tsx), in the HQ list look.
import type { MyPapers } from '@orbit/contract';
import { useLoad } from '@orbit/mobile/load';
import { Header, layout, Section, styles as ui } from '@orbit/mobile/parts';
import { color, space } from '@orbit/mobile/theme';
import { router } from 'expo-router';
import { useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ListRow } from '../../../lines';
import { Page } from '../../../page';
import { api, useSession } from '../../../session';
import { myPapers } from '../../../staff';
import { Empty, Failed, Loading } from '../../../states';
import { usePapersSeen } from '../../../widgets/host';

const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

export default function PapersScreen() {
  return (
    <Page web="/papers" title="My papers">
      <Papers />
    </Page>
  );
}

function Papers() {
  const insets = useSafeAreaInsets();
  const me = useSession()?.me;
  const [pulled, setPulled] = useState(false);
  const read = useLoad<MyPapers>(me ? `papers|${me.id}` : null, () =>
    api.authed<MyPapers>('GET', '/me/papers').then((r) => {
      setPulled(false);
      return r;
    }),
  );
  usePapersSeen(read);
  const pull = () => {
    setPulled(true);
    read.reload();
  };
  const v = read.data && myPapers(read.data);
  const rows = (list: { id: string; title: string; sub: string }[]) => (
    <View style={s.list}>
      {list.map((p) => (
        <ListRow key={p.id} title={p.title} sub={p.sub} chevron onPress={() => router.push(`/paper/${p.id}`)} />
      ))}
    </View>
  );
  return (
    <ScrollView
      style={ui.page}
      contentContainerStyle={{ paddingTop: insets.top + space.big, paddingBottom: insets.bottom + layout.block }}
      refreshControl={<RefreshControl refreshing={pulled} onRefresh={pull} tintColor={color.secondary} />}
    >
      <Header title="My papers" onBack={back} />
      {!v ? (
        read.error && !pulled ? <Failed text="Couldn’t load your papers." error={read.error} onRetry={pull} /> : <Loading />
      ) : (
        <>
          {read.error && !pulled && <Text style={ui.note}>Couldn’t refresh. Pull down to try again.</Text>}
          <Section title="To sign" />
          {v.open.length ? rows(v.open) : <Empty text="Nothing to sign." />}
          <Section title="Signed" />
          {v.signed.length ? rows(v.signed) : <Empty text="Nothing signed yet." />}
        </>
      )}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  list: { marginHorizontal: layout.side, gap: 20 },
});
