import type { GalaxyPeople, GalaxyPerson, StaffRole } from '@orbit/contract';
import { useLoad } from '@orbit/mobile/load';
import { router } from 'expo-router';
import { useState } from 'react';

import { Face, ListRow } from '../../../../lines';
import { PagedList } from '../../../../list';
import { openPage, Page } from '../../../../page';
import { pageOf, peopleEmpty, peopleRead, personRow, usersAccess } from '../../../../people';
import { GiveSheet } from '../../../../personSheets';
import { api, useSession } from '../../../../session';

// Users (Users3; Galaxy's users page): holders of Users get everyone a page at a time (GET /galaxy/people?page=, each
// page logged) and search by name, phone or email; a row opens the person. A holder of Staff alone gets no list: they
// search by an exact phone or email (contacts come masked) and a row opens Give access, as Galaxy's row does. Reads run
// on opening, on Return and on a pull only (PagedList). The gates are people.ts's.
export default function Users() {
  return (
    <Page web="/users" title="Users">
      <List />
    </Page>
  );
}

function List() {
  const me = useSession()?.me;
  const staff = me?.staff ?? null;
  const access = usersAccess(staff);
  // The person Give access is for: kept after the sheet closes, so reopening it for them keeps the typed reason.
  const [giving, setGiving] = useState<GalaxyPerson | null>(null);
  const [open, setOpen] = useState(false);
  // What Give access offers, for a holder of Staff alone (a holder of Users gives it from the person's page).
  const giveHere = access.give && !access.list;
  const roles = useLoad(giveHere && me ? `roles|${me.id}` : null, () => api.authed<StaffRole[]>('GET', '/galaxy/staff/roles'));
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

  return (
    <>
      <PagedList<GalaxyPerson>
        key={access.list ? 'list' : 'exact'} // losing Users mid-session drops the kept list
        title="Users"
        onBack={back}
        search={access.list ? 'Name, phone or email' : 'Exact phone or email'}
        read={async ({ page, q }) => {
          const r = peopleRead(staff, q, page);
          // Nothing to read, or a search the API would refuse: no rows, and the empty state says why (peopleEmpty).
          if (!('path' in r)) return { ok: true, data: { items: [] } };
          const got = await api.authed<GalaxyPeople | GalaxyPerson[]>('GET', r.path);
          return got.ok ? { ok: true, data: pageOf(got.data) } : got;
        }}
        row={(p) => {
          const row = personRow(p);
          const mine = p.id === me?.id;
          const give = () => {
            if (roles.error) roles.reload(); // the roles' read failed: again, on this tap
            setGiving(p);
            setOpen(true);
          };
          const onPress = access.open ? () => openPage(`/users/${encodeURIComponent(p.id)}`) : giveHere && !mine ? give : undefined;
          return <ListRow lead={<Face initials={row.face} />} title={row.title} sub={row.sub} tag={row.tag} side={mine && !access.open ? 'You' : undefined} onPress={onPress} />;
        }}
        empty={(q) => peopleEmpty(staff, q)}
        failed="Couldn’t load users."
      />
      {giving && (
        <GiveSheet
          key={giving.id}
          id={giving.id}
          name={giving.name ?? 'them'}
          roles={roles.data}
          failed={!!roles.error}
          open={open}
          onClose={() => setOpen(false)}
          onDone={() => setOpen(false)}
        />
      )}
    </>
  );
}
