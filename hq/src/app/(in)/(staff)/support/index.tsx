import type { StaffSupportList, StaffSupportRow } from '@orbit/contract';
import { router } from 'expo-router';

import { Face, ListRow } from '../../../../lines';
import { PagedList } from '../../../../list';
import { openPage, Page } from '../../../../page';
import { api } from '../../../../session';
import { STATUS_CHIPS, statusOf, threadRow } from '../../../../threads';

// Support (Support3; Galaxy's support page): threads by status, Open first, the newest message first
// (GET /galaxy/support?status=, one list of up to 200). Read on opening, on a chip and on a pull only. A row opens the thread.
export default function Support() {
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  return (
    <Page web="/support" title="Support">
      <PagedList<StaffSupportRow>
        title="Support"
        onBack={back}
        chips={STATUS_CHIPS}
        read={async ({ chip }) => {
          const r = await api.authed<StaffSupportList>('GET', `/galaxy/support?status=${statusOf(chip)}`);
          return r.ok ? { ok: true, data: { items: r.data.threads } } : r;
        }}
        row={(t) => {
          const row = threadRow(t, Date.now());
          return <ListRow lead={<Face initials={row.face} />} title={row.title} sub={row.sub} side={row.side} onPress={() => openPage(`/support/${encodeURIComponent(t.id)}`)} />;
        }}
        empty="Nothing here."
        failed="Couldn’t load support."
      />
    </Page>
  );
}
