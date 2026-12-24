// Venues (Venues3; Galaxy's /venues, GET /galaxy/venues, not logged): every Venue host, A to Z, with its state, area and
// stations. The chips filter what's read, never read again; a tap opens the host for holders of Hosts. Rows are readonly.ts's.
import type { StaffVenue, StaffVenues } from '@orbit/contract';
import { layout } from '@orbit/mobile/parts';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ReadPage } from '../../../board';
import { Chips } from '../../../edit';
import { Face, ListRow } from '../../../lines';
import { openPage, Page } from '../../../page';
import { ALL, venueChips, venueOpens, venueRow, venuesIn } from '../../../readonly';
import { useSession } from '../../../session';
import { Empty } from '../../../states';

export default function Venues() {
  return (
    <Page web="/venues" title="Venues">
      <ReadPage<StaffVenues> title="Venues" path="/galaxy/venues" failed="Couldn’t load venues.">
        {(d) => <VenueList venues={d.venues} />}
      </ReadPage>
    </Page>
  );
}

function VenueList({ venues }: { venues: StaffVenue[] }) {
  const staff = useSession()?.me.staff ?? null;
  const [picked, setPicked] = useState(ALL);
  const chips = venueChips(venues);
  const chip = chips.some((c) => c.key === picked) ? picked : ALL; // a state gone after a pull
  const shown = venuesIn(venues, chip);
  return (
    <>
      {venues.length > 0 && <Chips options={chips} value={chip} onChange={setPicked} spoken="Venues" />}
      {shown.length === 0 ? (
        <Empty text="No venues yet." />
      ) : (
        <View style={s.list}>
          {shown.map((v) => {
            const r = venueRow(v);
            const href = venueOpens(v, staff);
            return <ListRow key={v.host.id} lead={<Face initials={r.face} shape="host" />} title={r.title} sub={r.sub} tag={r.tag} onPress={href ? () => openPage(href) : undefined} />;
          })}
        </View>
      )}
    </>
  );
}

const s = StyleSheet.create({
  list: { marginTop: layout.block, marginHorizontal: layout.side, gap: 20 },
});
