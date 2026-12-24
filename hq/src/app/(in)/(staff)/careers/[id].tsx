// An opening (Opening3; Galaxy's /careers/[id]): its applications by status, newest first, a tap opening one. GET
// /galaxy/openings/:id and GET …/applications?page=1 (audited) on opening and on a pull; a next page only on More, never
// ahead. The chips sort what's read, with no read of their own. Edit opens the opening's form. Rules are careers.ts's.
import type { ApiError, ApplicationList, ApplicationStatus, OpeningAdmin } from '@orbit/contract';
import { Header, layout, Pill, styles as ui } from '@orbit/mobile/parts';
import { color, space } from '@orbit/mobile/theme';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { initials } from '../../../../account';
import { appChips, appRow, careers, withPage } from '../../../../careers';
import { Chips } from '../../../../edit';
import { Face, ListRow } from '../../../../lines';
import { nextPage } from '../../../../lists';
import { Page } from '../../../../page';
import { isUuid } from '../../../../reports';
import { api } from '../../../../session';
import { Empty, Failed, Loading } from '../../../../states';

const back = () => (router.canGoBack() ? router.back() : router.replace('/careers'));
const appsPath = (id: string, page: number) => `/galaxy/openings/${encodeURIComponent(id)}/applications?page=${page}`;

export default function OpeningScreen() {
  return (
    <Page web="/careers/[id]" title="Opening">
      <Body />
    </Page>
  );
}

function Body() {
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const ok = isUuid(id);
  const h = useSyncExternalStore(careers.listen, careers.get);
  const o = h.opening?.id === id ? h.opening : null;
  const apps = h.apps?.key === id ? h.apps : null;
  const [error, setError] = useState<ApiError | null>(null);
  const [pulled, setPulled] = useState(false);
  const [more, setMore] = useState<'idle' | 'loading' | 'failed'>('idle');
  const [chip, setChip] = useState<ApplicationStatus>('new');
  const turn = useRef(0);

  const read = useCallback(async () => {
    if (!ok) return;
    const at = ++turn.current;
    setMore('idle');
    const [a, b] = await Promise.all([api.authed<OpeningAdmin>('GET', `/galaxy/openings/${encodeURIComponent(id)}`), api.authed<ApplicationList>('GET', appsPath(id, 1))]);
    if (at !== turn.current) return;
    const now = careers.get();
    careers.set({
      ...(a.ok ? { opening: a.data, list: now.list && now.list.map((x) => (x.id === a.data.id ? a.data : x)) } : {}),
      ...(b.ok ? { apps: withPage(now, id, { items: b.data.applications, total: b.data.total, page: b.data.page, pageSize: b.data.pageSize }) } : {}),
    });
    setError((!a.ok && a.error) || (!b.ok && b.error) || null);
  }, [id, ok]);
  useEffect(() => void read(), [read]);
  const pull = () => {
    setPulled(true);
    void read().finally(() => setPulled(false));
  };
  const loadMore = async () => {
    const page = nextPage(apps);
    if (page === null || more === 'loading') return;
    const at = turn.current;
    setMore('loading');
    const r = await api.authed<ApplicationList>('GET', appsPath(id, page));
    if (at !== turn.current) return; // read again meanwhile
    setMore(r.ok ? 'idle' : 'failed');
    if (r.ok) careers.set({ apps: withPage(careers.get(), id, { items: r.data.applications, total: r.data.total, page: r.data.page, pageSize: r.data.pageSize }) });
  };

  if (!ok || !o || !apps)
    return (
      <View style={[ui.page, { paddingTop: insets.top + space.big }]}>
        <Header title={o?.title ?? 'Opening'} onBack={back} />
        {!ok ? <Empty text="That opening isn’t here." /> : error ? <Failed text="Couldn’t load the opening." error={error} onRetry={pull} /> : <Loading />}
      </View>
    );

  const now = Date.now();
  const shown = apps.items.filter((a) => a.status === chip);
  const next = nextPage(apps) !== null;
  return (
    <FlatList
      style={ui.page}
      contentContainerStyle={{ paddingTop: insets.top + space.big, paddingBottom: insets.bottom + layout.block }}
      data={shown}
      keyExtractor={(a) => a.id}
      ListHeaderComponent={
        <>
          <Header title={o.title} onBack={back} right={<Pill label="Edit" onPress={() => router.push({ pathname: '/careers/new', params: { id: o.id } })} />} />
          <Chips options={appChips(o, apps)} value={chip} onChange={(c) => setChip(c as ApplicationStatus)} spoken="Applications" />
          {error && !pulled && <Text style={ui.note}>Couldn’t refresh. Pull down to try again.</Text>}
          <View style={s.gap} />
          {shown.length === 0 && <Empty text={next ? 'None in what’s loaded.' : 'Nobody here.'} />}
        </>
      }
      renderItem={({ item }) => {
        const r = appRow(item, now);
        return (
          <View style={s.row}>
            <ListRow lead={<Face initials={initials(item.name)} />} title={r.title} sub={r.sub} chevron onPress={() => router.push({ pathname: '/careers/applicant', params: { id: item.id } })} />
          </View>
        );
      }}
      ItemSeparatorComponent={Gap}
      ListFooterComponent={
        next ? (
          <View style={s.foot}>
            <Pill label={more === 'failed' ? 'Couldn’t load more' : 'More'} muted={more === 'loading'} onPress={more === 'loading' ? undefined : () => void loadMore()} />
          </View>
        ) : undefined
      }
      refreshControl={<RefreshControl refreshing={pulled} onRefresh={pull} tintColor={color.secondary} />}
    />
  );
}

const Gap = () => <View style={s.between} />;

const s = StyleSheet.create({
  gap: { height: layout.block },
  row: { marginHorizontal: layout.side },
  between: { height: 20 },
  foot: { marginTop: layout.block, alignItems: 'center' },
});
