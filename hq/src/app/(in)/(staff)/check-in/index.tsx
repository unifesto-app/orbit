// Check-in (CheckIn3; Galaxy's /check-in, GET /galaxy/check-in?page=): events whose door is open or shut in the last 7
// days, latest start first, 50 a page, each with how many came in of those booked. A row opens its door, whose read is
// logged: only on a tap.
import type { CheckInEvent, CheckInEvents } from '@orbit/contract';
import { router } from 'expo-router';

import { initials } from '../../../../account';
import { doorRow } from '../../../../checkin';
import { Face, ListRow } from '../../../../lines';
import { PagedList } from '../../../../list';
import { openPage, Page } from '../../../../page';
import { api } from '../../../../session';

const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

export default function CheckIn() {
  return (
    <Page web="/check-in" title="Check-in">
      <PagedList<CheckInEvent>
        title="Check-in"
        onBack={back}
        read={async ({ page }) => {
          const r = await api.authed<CheckInEvents>('GET', `/galaxy/check-in?page=${page}`);
          return r.ok ? { ok: true, data: { items: r.data.events, total: r.data.total, page: r.data.page, pageSize: r.data.pageSize } } : r;
        }}
        row={(e) => {
          const x = doorRow(e, Date.now());
          return <ListRow lead={<Face initials={initials(e.title)} shape="thing" />} title={x.title} sub={x.sub} figure={x.figure} onPress={() => openPage(`/check-in/${encodeURIComponent(e.id)}`)} />;
        }}
        empty="No doors open, and none closed this week."
        failed="Couldn’t load check-in."
      />
    </Page>
  );
}
