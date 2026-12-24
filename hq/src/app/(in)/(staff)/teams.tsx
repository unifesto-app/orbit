// Team members (Teams3; Galaxy's /teams, GET /galaxy/teams?page=, not logged): everyone on a host's team, newest first.
// A tap opens the person (holders of Users) or else the host (Hosts), as Galaxy links them. Rows are readonly.ts's.
import type { GalaxySeat, GalaxySeats } from '@orbit/contract';
import { router } from 'expo-router';

import { Face, ListRow } from '../../../lines';
import { PagedList } from '../../../list';
import { openPage, Page } from '../../../page';
import { teamOpens, teamRow } from '../../../readonly';
import { api, useSession } from '../../../session';

const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

export default function Teams() {
  const staff = useSession()?.me.staff ?? null;
  return (
    <Page web="/teams" title="Team members">
      <PagedList<GalaxySeat>
        title="Team members"
        onBack={back}
        read={async ({ page }) => {
          const r = await api.authed<GalaxySeats>('GET', `/galaxy/teams?page=${page}`);
          return r.ok ? { ok: true, data: { items: r.data.seats, total: r.data.total, page: r.data.page, pageSize: r.data.pageSize } } : r;
        }}
        row={(seat) => {
          const r = teamRow(seat);
          const href = teamOpens(seat, staff);
          return <ListRow lead={<Face initials={r.face} />} title={r.title} sub={r.sub} tag={r.tag} onPress={href ? () => openPage(href) : undefined} />;
        }}
        empty="No host has a team yet."
        failed="Couldn’t load team members."
      />
    </Page>
  );
}
