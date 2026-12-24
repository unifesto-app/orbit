// App content (AppContent3; Galaxy's /app-content): each list as a line with its count, opening its editor. GET
// /galaxy/app-content on opening and on a pull, kept for the editors (content.ts), whose saves come back here. HQ43a
// draws Featured slides, Promoted and Ad strips; HQ43b adds its lines to contentLines and the Ask Orbit group below.
import type { ContentAdmin } from '@orbit/contract';
import { useLoad } from '@orbit/mobile/load';
import { Header, layout, styles as ui } from '@orbit/mobile/parts';
import { color, space } from '@orbit/mobile/theme';
import { router } from 'expo-router';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { RefreshControl, ScrollView, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CONTENT_PATH, contentLines, contentNow, contentVersion, dropContent, putContent, subscribeContent } from '../../../../content';
import { back } from '../../../../eventEditors';
import { Group, Line } from '../../../../lines';
import { Page } from '../../../../page';
import { api } from '../../../../session';
import { Failed, Loading } from '../../../../states';

export default function AppContentScreen() {
  return (
    <Page web="/app-content" title="App content">
      <AppContent />
    </Page>
  );
}

function AppContent() {
  const insets = useSafeAreaInsets();
  const [pulled, setPulled] = useState(false);
  const load = useLoad<ContentAdmin>('app-content', () => {
    const from = contentVersion();
    return api.authed<ContentAdmin>('GET', CONTENT_PATH).then((r) => {
      setPulled(false);
      if (r.ok) putContent(r.data, from);
      return r;
    });
  });
  useEffect(() => dropContent, []);
  const c = useSyncExternalStore(subscribeContent, contentNow);
  const pull = () => {
    setPulled(true);
    load.reload();
  };
  return (
    <ScrollView
      style={ui.page}
      contentContainerStyle={{ paddingTop: insets.top + space.big, paddingBottom: insets.bottom + layout.block }}
      refreshControl={<RefreshControl refreshing={pulled} onRefresh={pull} tintColor={color.secondary} />}
    >
      <Header title="App content" onBack={back} />
      {!c ? (
        load.error ? (
          <Failed text="Couldn’t load App content." error={load.error} onRetry={pull} />
        ) : (
          <Loading />
        )
      ) : (
        <>
          {load.error && !pulled && <Text style={ui.note}>Couldn’t refresh. Pull down to try again.</Text>}
          <Group style={{ marginTop: layout.block }}>
            {contentLines(c, Date.now()).map((l) => (
              <Line key={l.key} label={l.label} value={l.value} onPress={() => router.push(l.route as never)} />
            ))}
          </Group>
        </>
      )}
    </ScrollView>
  );
}
