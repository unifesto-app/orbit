// Documents (Documents3; Galaxy's /documents): a chip per audience the person manages (Staff papers for Staff holders,
// host papers for Hosts holders, DOC_PAGE), each paper's published version, waiting and signed, and Draft while one is
// open. GET /galaxy/documents on opening, on a pull, and once after a write on a document page (Galaxy's refresh()).
// New opens an empty editor (new-document.tsx). Rows and rules are documents.ts's.
import type { DocList } from '@orbit/contract';
import { useLoad } from '@orbit/mobile/load';
import { Header, layout, Pill, styles as ui } from '@orbit/mobile/parts';
import { color, space } from '@orbit/mobile/theme';
import { router } from 'expo-router';
import { useState, useSyncExternalStore } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { docChips, docEdits, docRow, docsIn } from '../../../../documents';
import { Chips } from '../../../../edit';
import { ListRow } from '../../../../lines';
import { Page } from '../../../../page';
import { api, useSession } from '../../../../session';
import { Empty, Failed, Loading } from '../../../../states';

const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

export default function Documents() {
  return (
    <Page web="/documents" title="Documents">
      <List />
    </Page>
  );
}

function List() {
  const insets = useSafeAreaInsets();
  const staff = useSession()?.me.staff ?? null;
  const edits = useSyncExternalStore(docEdits.listen, docEdits.get);
  const [pulled, setPulled] = useState(false);
  const load = useLoad<DocList>(`documents|${edits}`, () =>
    api.authed<DocList>('GET', '/galaxy/documents').then((r) => {
      setPulled(false);
      return r;
    }),
    { keep: true },
  );
  const chips = docChips(staff);
  const [picked, setChip] = useState<string>();
  const chip = picked ?? chips[0]?.key ?? '';
  const pull = () => {
    setPulled(true);
    load.reload();
  };
  const head = <Header title="Documents" onBack={back} right={<Pill label="New" onPress={() => router.push({ pathname: '/new-document', params: { audience: chip } })} />} />;

  if (!load.data)
    return (
      <View style={[ui.page, { paddingTop: insets.top + space.big }]}>
        {head}
        {load.error ? <Failed text="Couldn’t load documents." error={load.error} onRetry={pull} /> : <Loading />}
      </View>
    );

  const shown = docsIn(load.data.documents, chip, staff);
  return (
    <FlatList
      style={ui.page}
      contentContainerStyle={{ paddingTop: insets.top + space.big, paddingBottom: insets.bottom + layout.block }}
      data={shown}
      keyExtractor={(d) => d.slug}
      ListHeaderComponent={
        <>
          {head}
          {chips.length > 1 && <Chips options={chips} value={chip} onChange={setChip} spoken="Documents" />}
          {load.error && !pulled && <Text style={ui.note}>Couldn’t refresh. Pull down to try again.</Text>}
          <View style={s.gap} />
          {shown.length === 0 && <Empty text="None yet." />}
        </>
      }
      renderItem={({ item }) => {
        const r = docRow(item);
        return (
          <View style={s.row}>
            <ListRow title={r.title} sub={r.sub} tag={r.tag} onPress={() => router.push({ pathname: '/documents/[slug]', params: { slug: item.slug } })} />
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
