// Notifications › Delivery log (DeliveryLog3; Galaxy's /notifications/log, GET /galaxy/notifications/deliveries[?q=]),
// for holders of Notifications or Users: the latest sends, or one person's by phone, email or account id, and why any
// didn't go. The API writes every read to the audit log, so PagedList reads on open, on Return and on a pull only, never
// per keystroke; what's typed goes nowhere else (no Recent, no log). Rows are notify.ts's.
import type { DeliveryLog, DeliveryRow } from '@orbit/contract';
import { router } from 'expo-router';

import { ListRow } from '../../../../lines';
import { PagedList } from '../../../../list';
import { logEmpty, logPath, logRow, notifyAll } from '../../../../notify';
import { NotifyTabs } from '../../../../notifyParts';
import { Page } from '../../../../page';
import { api, useSession } from '../../../../session';

const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

export default function DeliveryLogScreen() {
  return (
    <Page web="/notifications/log" title="Delivery log">
      <Log />
    </Page>
  );
}

function Log() {
  const all = notifyAll(useSession()?.me.staff ?? null);
  return (
    <PagedList<DeliveryRow>
      title={all ? 'Notifications' : 'Delivery log'}
      onBack={back}
      head={<NotifyTabs current="log" />}
      search="Phone, email or account id"
      read={async ({ q }) => {
        const r = await api.authed<DeliveryLog>('GET', logPath(q));
        return r.ok ? { ok: true, data: { items: r.data.deliveries } } : r;
      }}
      row={(d) => <ListRow {...logRow(d)} wrap />}
      empty={logEmpty}
      failed="Couldn’t load the delivery log."
    />
  );
}
