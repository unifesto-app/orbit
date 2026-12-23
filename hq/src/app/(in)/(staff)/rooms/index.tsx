// Rooms (Rooms3; Galaxy's /rooms, GET /galaxy/rooms): meetups whose checked-in guests meet in the app, newest first.
// A row opens the room, whose read is logged: only on a tap.
import type { StaffRoomRow, StaffRooms } from '@orbit/contract';
import { router } from 'expo-router';

import { Face, ListRow } from '../../../../lines';
import { PagedList } from '../../../../list';
import { openPage, Page } from '../../../../page';
import { roomRow } from '../../../../reports';
import { api } from '../../../../session';

const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

export default function Rooms() {
  return (
    <Page web="/rooms" title="Rooms">
      <PagedList<StaffRoomRow & { id: string }>
        title="Rooms"
        onBack={back}
        read={async () => {
          const r = await api.authed<StaffRooms>('GET', '/galaxy/rooms');
          return r.ok ? { ok: true, data: { items: r.data.rooms.map((x) => ({ ...x, id: x.eventId })) } } : r;
        }}
        row={(room) => {
          const x = roomRow(room, Date.now());
          return (
            <ListRow
              lead={<Face initials={x.face} shape={x.shape} />}
              title={x.title}
              sub={x.sub}
              figure={{ value: String(x.members), label: 'in' }}
              onPress={() => openPage(`/rooms/${encodeURIComponent(room.eventId)}`)}
            />
          );
        }}
        empty="No meetups with a room yet."
        failed="Couldn’t load rooms."
      />
    </Page>
  );
}
