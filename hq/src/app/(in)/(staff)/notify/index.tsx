// Notifications › Kinds (NotifKinds3; Galaxy's /notifications, GET /galaxy/notifications/kinds, not logged): the
// whole-channel switches, then every kind by group with its channels and what's off; a kind opens its wording. For
// holders of Notifications; a holder of Users alone goes to the Delivery log, their one page here. Read on open, on a
// pull and after a switch only.
import { CHANNEL_WORDS, type GalaxyKinds, KIND_GROUP_WORDS, kindName } from '@orbit/contract';
import { useLoad } from '@orbit/mobile/load';
import { Header, layout, styles as ui } from '@orbit/mobile/parts';
import { color, space } from '@orbit/mobile/theme';
import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { RefreshControl, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SwitchLine } from '../../../../edit';
import { Group, Line } from '../../../../lines';
import { BOARD_CHANNELS, kindCaption, notifyAll, offLine } from '../../../../notify';
import { type Flip, NotifyTabs, SwitchSheet } from '../../../../notifyParts';
import { openPage, Page } from '../../../../page';
import { api, useSession } from '../../../../session';
import { Failed, Loading } from '../../../../states';

const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
const GROUPS = Object.entries(KIND_GROUP_WORDS);

export default function KindsScreen() {
  return (
    <Page web="/notifications" title="Notifications">
      <Gate />
    </Page>
  );
}

function Gate() {
  const me = useSession()?.me;
  if (!me) return null;
  if (!notifyAll(me.staff ?? null)) return <Redirect href="/notify/log" />;
  return <Kinds id={me.id} />;
}

function Kinds({ id }: { id: string }) {
  const insets = useSafeAreaInsets();
  const [pulled, setPulled] = useState(false);
  const [flip, setFlip] = useState<Flip | null>(null);
  const read = useLoad<GalaxyKinds>(`kinds|${id}`, () =>
    api.authed<GalaxyKinds>('GET', '/galaxy/notifications/kinds').then((r) => {
      setPulled(false);
      return r;
    }),
  );
  const pull = () => {
    setPulled(true);
    read.reload();
  };
  const d = read.data;

  return (
    <View style={ui.page}>
      <ScrollView
        contentContainerStyle={{ paddingTop: insets.top + space.big, paddingBottom: insets.bottom + layout.block }}
        refreshControl={<RefreshControl refreshing={pulled} onRefresh={pull} tintColor={color.secondary} />}
      >
        <Header title="Notifications" onBack={back} />
        <NotifyTabs current="kinds" />
        {!d ? (
          read.error && !pulled ? <Failed text="Couldn’t load the kinds." error={read.error} onRetry={pull} /> : <Loading />
        ) : (
          <>
            {read.error && !pulled && <Text style={ui.note}>Couldn’t refresh. Pull down to try again.</Text>}
            <Group title="Whole channel">
              {BOARD_CHANNELS.map((ch) => (
                <SwitchLine
                  key={ch}
                  label={CHANNEL_WORDS[ch]}
                  sub={offLine(d.all[ch])}
                  value={!d.all[ch]}
                  onValueChange={(on) => setFlip({ kind: '*', channel: ch, off: !on })}
                />
              ))}
            </Group>
            {GROUPS.map(([group, title]) => {
              const kinds = d.kinds.filter((k) => k.group === group);
              if (!kinds.length) return null;
              return (
                <Group key={group} title={title}>
                  {kinds.map((k) => (
                    <Line key={k.kind} label={kindName(k.kind)} sub={kindCaption(k, d.all)} onPress={() => openPage(`/notifications/wording/${encodeURIComponent(k.kind)}`)} />
                  ))}
                </Group>
              );
            })}
          </>
        )}
      </ScrollView>
      {flip && (
        <SwitchSheet
          key={`${flip.kind}|${flip.channel}`}
          flip={flip}
          onClose={() => setFlip(null)}
          onDone={read.reload}
        />
      )}
    </View>
  );
}
