// Notifications › Broadcasts (Broadcasts3; Galaxy's /notifications/broadcasts, GET /galaxy/notifications/broadcasts):
// the latest 100, newest first, for holders of Notifications; New opens the form. Read on open and on a pull only. Rows
// are broadcasts.ts's.
import type { Broadcast, Broadcasts } from '@orbit/contract';
import { Pill } from '@orbit/mobile/parts';
import { router } from 'expo-router';

import { BASE, broadcastRow } from '../../../../../broadcasts';
import { ListRow } from '../../../../../lines';
import { PagedList } from '../../../../../list';
import { NotifyTabs } from '../../../../../notifyParts';
import { Page } from '../../../../../page';
import { api } from '../../../../../session';

const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

export default function BroadcastsScreen() {
  return (
    <Page web="/notifications/broadcasts" title="Notifications">
      <PagedList<Broadcast>
        title="Notifications"
        onBack={back}
        right={<Pill label="New" onPress={() => router.push('/notify/broadcasts/new')} />}
        head={<NotifyTabs current="broadcasts" />}
        read={async () => {
          const r = await api.authed<Broadcasts>('GET', BASE);
          return r.ok ? { ok: true, data: { items: r.data.items } } : r;
        }}
        row={(b) => <ListRow {...broadcastRow(b)} onPress={() => router.push({ pathname: '/notify/broadcasts/[id]', params: { id: b.id } })} />}
        empty="No broadcasts yet."
        failed="Couldn’t load the broadcasts."
      />
    </Page>
  );
}
