// Slot holds (SlotHolds3; Galaxy's /slot-holds, GET /galaxy/slot-holds, not logged): players' 10-minute holds running
// now, soonest to end first, and the freed-slot alerts of the last 7 days. A tap on a hold opens Release with a reason
// (POST /galaxy/slot-holds/:claimId/release {reason}, as Galaxy's releaseHold); it answers 204, so the page is read once
// again. Read on open, on a pull and after a release only.
import type { ApiError, StaffSlotHold, StaffSlotHolds } from '@orbit/contract';
import { useLoad } from '@orbit/mobile/load';
import { Header, layout, Section, styles as ui } from '@orbit/mobile/parts';
import { color, space } from '@orbit/mobile/theme';
import { router } from 'expo-router';
import { useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { initials } from '../../../account';
import { alertTag, holdFigure, isUuid, releaseBody, slotSub } from '../../../checkin';
import { Face, ListRow } from '../../../lines';
import { Page } from '../../../page';
import { api, useSession } from '../../../session';
import { ReasonSheet } from '../../../sheet';
import { Empty, Failed, Loading } from '../../../states';

const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

export default function SlotHoldsScreen() {
  return (
    <Page web="/slot-holds" title="Slot holds">
      <SlotHolds />
    </Page>
  );
}

function SlotHolds() {
  const insets = useSafeAreaInsets();
  const me = useSession()?.me;
  const [pulled, setPulled] = useState(false);
  const [picked, setPicked] = useState<StaffSlotHold | null>(null);
  const read = useLoad<StaffSlotHolds>(me ? `holds|${me.id}` : null, () =>
    api.authed<StaffSlotHolds>('GET', '/galaxy/slot-holds').then((r) => {
      setPulled(false);
      return r;
    }),
  );
  const pull = () => {
    setPulled(true);
    read.reload();
  };
  const release = async (reason: string): Promise<ApiError | null> => {
    if (!picked || !isUuid(picked.id)) return { error: 'notFound', message: 'That hold isn’t here.' };
    const r = await api.authed('POST', `/galaxy/slot-holds/${picked.id}/release`, releaseBody(reason));
    if (!r.ok) {
      if (r.status === 404) read.reload(); // it has already ended: the list again (this read isn't logged)
      return r.error;
    }
    read.reload();
    return null;
  };
  const d = read.data;

  return (
    <View style={ui.page}>
      <ScrollView
        contentContainerStyle={{ paddingTop: insets.top + space.big, paddingBottom: insets.bottom + layout.block }}
        refreshControl={<RefreshControl refreshing={pulled} onRefresh={pull} tintColor={color.secondary} />}
      >
        <Header title="Slot holds" onBack={back} />
        {!d ? (
          read.error && !pulled ? <Failed text="Couldn’t load slot holds." error={read.error} onRetry={pull} /> : <Loading />
        ) : (
          <>
            {read.error && !pulled && <Text style={ui.note}>Couldn’t refresh. Pull down to try again.</Text>}
            <Section title="Held now" />
            {d.holds.length === 0 ? (
              <Empty text="No holds running." />
            ) : (
              <View style={s.list}>
                {d.holds.map((h) => (
                  <ListRow key={h.id} lead={<Face initials={initials(h.person)} />} title={h.person ?? 'No name yet'} sub={slotSub(h)} figure={holdFigure(h)} onPress={() => setPicked(h)} />
                ))}
              </View>
            )}
            <Section title="Freed-slot alerts" />
            {d.alerts.length === 0 ? (
              <Empty text="No alerts in the last 7 days." />
            ) : (
              <View style={s.list}>
                {d.alerts.map((a) => (
                  <ListRow key={a.id} lead={<Face initials={initials(a.person)} />} title={a.person ?? 'No name yet'} sub={slotSub(a)} tag={alertTag(a)} />
                ))}
              </View>
            )}
          </>
        )}
      </ScrollView>
      {picked && (
        <ReasonSheet
          key={picked.id}
          open
          onClose={() => setPicked(null)}
          title={picked.person ?? 'No name yet'}
          line={slotSub(picked)}
          placeholder="Reason · staff see this; the player doesn’t"
          confirm="Release"
          onConfirm={release}
        />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  list: { marginHorizontal: layout.side, gap: 20 },
});
