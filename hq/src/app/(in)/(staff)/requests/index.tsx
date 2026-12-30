// Requests (Requests3; Galaxy's /requests): people asking to host, and with ?kind=verify hosts asking to be verified
// (EVENT23) or ?kind=owner changes of a host's owner (EVENT27), oldest first, by status. GET /galaxy/event-requests?kind=&status=&page=. Rows and words are requests.ts's.
import type { RequestKind, StaffRequest } from '@orbit/contract';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { Chips } from '../../../../edit';
import { Face, ListRow } from '../../../../lines';
import { PagedList } from '../../../../list';
import { openPage, Page } from '../../../../page';
import { kindChips, kindUnknown, REQUEST_CHIPS, requestRow, requestsIn, type RequestsPage, requestsPath, unbroken } from '../../../../requests';
import { api } from '../../../../session';

const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

const readPage = async (kind: RequestKind, chip: string, page: number) => {
  const r = await api.authed<RequestsPage>('GET', requestsPath(chip, page));
  if (!r.ok) return kindUnknown(kind, r.status) ? { ok: true as const, data: { items: [], total: 0 } } : r;
  return { ok: true as const, data: requestsIn(kind, r.data) };
};

export default function Requests() {
  const asked = useLocalSearchParams<{ kind?: string }>().kind;
  const [kind, setKind] = useState<RequestKind>(asked === 'verify' || asked === 'owner' ? asked : 'host');
  const [open, setOpen] = useState<Partial<Record<RequestKind, number>>>({});
  // The switch's counts are the open lists' totals: this one's as it's read, the others' with it.
  const count = (k: RequestKind, r: Awaited<ReturnType<typeof readPage>>) => r.ok && setOpen((o) => ({ ...o, [k]: r.data.total }));
  return (
    <Page web="/requests" title="Requests">
      <PagedList<StaffRequest>
        title="Requests"
        onBack={back}
        head={<Chips options={kindChips(open)} value={kind} onChange={(k) => setKind(k as RequestKind)} spoken="Which requests" />}
        chips={REQUEST_CHIPS[kind]}
        read={async ({ page, chip = REQUEST_CHIPS[kind][0]!.key }) => {
          const first = chip.endsWith(':open') && page === 1;
          if (first)
            for (const other of (['host', 'verify', 'owner'] as const).filter((k) => k !== kind)) void readPage(other, REQUEST_CHIPS[other][0]!.key, 1).then((r) => count(other, r));
          const r = await readPage(kind, chip, page);
          if (first) count(kind, r);
          return r;
        }}
        row={(q) => {
          const r = requestRow(q);
          // A verify ask's line in full and in one font: a site cut short could read as another's. Read out without the joiners it's drawn with.
          const site = q.kind === 'verify' && { sub: unbroken(r.sub), wrap: true, plain: true, spoken: [r.title, r.sub, r.side].join(', ') };
          return <ListRow lead={<Face initials={r.face} shape="host" />} title={r.title} sub={r.sub} side={r.side} wrap={q.kind === 'owner'} {...site} onPress={() => openPage(`/requests/${q.id}`)} />;
        }}
        empty="No requests here."
        failed="Couldn’t load requests."
      />
    </Page>
  );
}
