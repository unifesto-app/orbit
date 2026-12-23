// Hosts (HostList3; Galaxy's /hosts): the newest 50, or a search by name or link on Return. GET /galaxy/hosts[?q=].
// A host's page is read (and audited) only once its row is tapped. Rows are hosts.ts's.
import type { GalaxyHostRow } from '@orbit/contract';
import { router } from 'expo-router';

import { HOST_MIN, hostRow, hostSearch } from '../../../../hosts';
import { Face, ListRow } from '../../../../lines';
import { PagedList } from '../../../../list';
import { openPage, Page } from '../../../../page';
import { api } from '../../../../session';

const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

export default function Hosts() {
  return (
    <Page web="/hosts" title="Hosts">
      <PagedList<GalaxyHostRow>
        title="Hosts"
        onBack={back}
        search="Name or link"
        min={HOST_MIN}
        read={async ({ q }) => {
          const r = await api.authed<GalaxyHostRow[]>('GET', q ? hostSearch(q) : '/galaxy/hosts');
          return r.ok ? { ok: true, data: { items: r.data } } : r;
        }}
        row={(h) => {
          const r = hostRow(h);
          return <ListRow lead={<Face initials={r.face} shape="host" />} title={r.title} sub={r.sub} tag={r.tag} onPress={() => openPage(`/hosts/${h.id}`)} />;
        }}
        empty="No hosts here."
        failed="Couldn’t load hosts."
      />
    </Page>
  );
}
