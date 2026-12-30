import type { GalaxyPeople, GalaxyPerson } from '@orbit/contract';
import { router } from 'expo-router';

import { Face, ListRow } from '../../../../lines';
import { PagedList } from '../../../../list';
import { openPage, Page } from '../../../../page';
import { pageOf, peopleRead, personRow } from '../../../../people';
import { api } from '../../../../session';

// Users (Users3; Galaxy's users page), for holders of Users: everyone a page at a time (GET /galaxy/people?page=, each page
// logged) and a search by name, phone or email; a row opens the person. Reads run on opening, on Return and on a pull only
// (PagedList).
export default function Users() {
  return (
    <Page web="/users" title="Users">
      <List />
    </Page>
  );
}

const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

function List() {
  return (
    <PagedList<GalaxyPerson>
      title="Users"
      onBack={back}
      search="Name, phone or email"
      read={async ({ page, q }) => {
        const got = await api.authed<GalaxyPeople | GalaxyPerson[]>('GET', peopleRead(q, page));
        return got.ok ? { ok: true, data: pageOf(got.data) } : got;
      }}
      row={(p) => {
        const row = personRow(p);
        return <ListRow lead={<Face initials={row.face} />} title={row.title} sub={row.sub} tag={row.tag} onPress={() => openPage(`/users/${encodeURIComponent(p.id)}`)} />;
      }}
      empty="Nobody matches."
      failed="Couldn’t load users."
    />
  );
}
