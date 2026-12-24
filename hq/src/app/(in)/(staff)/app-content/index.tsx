// App content (AppContent3; Galaxy's /app-content): each list as a line with its count, opening its editor, then the
// Ask Orbit group: its switch, Model key, Cost today and Latest questions. GET /galaxy/app-content and GET /galaxy/ask
// on opening and on a pull only (the second writes an audit row), each kept for the screens it opens (content.ts),
// whose saves come back here.
import type { ApiError, AskAdmin, ContentAdmin } from '@orbit/contract';
import { useLoad } from '@orbit/mobile/load';
import { Header, layout, styles as ui } from '@orbit/mobile/parts';
import { color, space } from '@orbit/mobile/theme';
import { router } from 'expo-router';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { RefreshControl, ScrollView, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  ASK_PATH,
  ASK_SWITCH_PATH,
  askLines,
  askNow,
  askVersionNow,
  CONTENT_PATH,
  contentLines,
  contentNow,
  contentVersion,
  dropAsk,
  dropContent,
  maySwitchAsk,
  putAsk,
  putAskOn,
  putContent,
  subscribeContent,
} from '../../../../content';
import { SwitchLine } from '../../../../edit';
import { back } from '../../../../eventEditors';
import { Group, Line } from '../../../../lines';
import { Page } from '../../../../page';
import { api, useSession } from '../../../../session';
import { Failed, Loading, Refused } from '../../../../states';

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
  const askLoad = useLoad<AskAdmin>('app-content|ask', () => {
    const from = askVersionNow();
    return api.authed<AskAdmin>('GET', ASK_PATH).then((r) => {
      if (r.ok) putAsk(r.data, from);
      return r;
    });
  });
  useEffect(
    () => () => {
      dropContent();
      dropAsk();
    },
    [],
  );
  const c = useSyncExternalStore(subscribeContent, contentNow);
  const asked = useSyncExternalStore(subscribeContent, askNow);
  const pull = () => {
    setPulled(true);
    load.reload();
    askLoad.reload();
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
          {(load.error || (askLoad.error && asked)) && !pulled && <Text style={ui.note}>Couldn’t refresh. Pull down to try again.</Text>}
          <Group style={{ marginTop: layout.block }}>
            {contentLines(c, Date.now()).map((l) => (
              <Line key={l.key} label={l.label} value={l.value} onPress={() => router.push(l.route as never)} />
            ))}
          </Group>
          <Ask error={askLoad.error} onRetry={pull} />
        </>
      )}
    </ScrollView>
  );
}

/** AppContent3's Ask Orbit group, from the page's read of GET /galaxy/ask. */
function Ask({ error, onRetry }: { error: ApiError | null; onRetry: () => void }) {
  const a = useSyncExternalStore(subscribeContent, askNow);
  const may = maySwitchAsk(useSession()?.me.staff);
  const [flipping, setFlipping] = useState<boolean | null>(null); // the value asked for while the PUT is out
  const [refused, setRefused] = useState<ApiError | null>(null);
  if (!a) return error ? <Failed text="Couldn’t load Ask Orbit." error={error} onRetry={onRetry} /> : <Loading />;
  const flip = async (on: boolean) => {
    setFlipping(on);
    setRefused(null);
    const r = await api.authed<{ on: boolean }>('PUT', ASK_SWITCH_PATH, { on });
    setFlipping(null);
    if (r.ok) putAskOn(r.data.on);
    else setRefused(r.error);
  };
  const l = askLines(a, Date.now());
  return (
    <>
      <Group title="Ask Orbit">
        {may ? (
          <SwitchLine label="On" value={flipping ?? a.on} onValueChange={(on) => void flip(on)} disabled={flipping !== null} />
        ) : (
          <Line label="On" value={a.on ? 'On' : 'Off'} />
        )}
        <Line label="Model key" value={l.key} />
        <Line label="Cost today" value={l.today} figure />
        <Line label="Latest questions" value={l.latest} onPress={() => router.push('/app-content/questions' as never)} />
      </Group>
      {refused && <Refused error={refused} />}
    </>
  );
}
