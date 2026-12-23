// Requests (Requests3; Galaxy's /requests): people asking to host, oldest first, by status. GET
// /galaxy/event-requests?status=&page=. Rows and words are requests.ts's.
import type { StaffEventRequest } from '@orbit/contract';
import { router } from 'expo-router';

import { Face, ListRow } from '../../../../lines';
import { PagedList } from '../../../../list';
import { openPage, Page } from '../../../../page';
import { REQUEST_CHIPS, requestRow } from '../../../../requests';
import { api } from '../../../../session';

type List = { requests: StaffEventRequest[]; total: number; page: number; pageSize: number };

const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

export default function Requests() {
  return (
    <Page web="/requests" title="Requests">
      <PagedList<StaffEventRequest>
        title="Requests"
        onBack={back}
        chips={REQUEST_CHIPS}
        read={async ({ page, chip }) => {
          const r = await api.authed<List>('GET', `/galaxy/event-requests?status=${chip ?? 'open'}&page=${page}`);
          return r.ok ? { ok: true, data: { items: r.data.requests, total: r.data.total, page: r.data.page, pageSize: r.data.pageSize } } : r;
        }}
        row={(q) => {
          const r = requestRow(q);
          return <ListRow lead={<Face initials={r.face} shape="host" />} title={r.title} sub={r.sub} side={r.side} onPress={() => openPage(`/requests/${q.id}`)} />;
        }}
        empty="No requests here."
        failed="Couldn’t load requests."
      />
    </Page>
  );
}
