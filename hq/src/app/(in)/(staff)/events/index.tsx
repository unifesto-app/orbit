// Events (Events3; Galaxy's /events): every host's events, newest first, by status chip, and one host's alone from the
// "All hosts" pill, a picker that searches GET /galaxy/hosts?q= on Return (for holders of Hosts, whose page that read
// is). GET /galaxy/events?status=&host=&page=. An event is read only once its row is tapped. Rows are events.ts's.
import { type GalaxyHostRow, hasPage, type StaffEvents, type StaffEventRow } from '@orbit/contract';
import { Pill } from '@orbit/mobile/parts';
import { color, font } from '@orbit/mobile/theme';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';

import { TextLine, TickLine } from '../../../../edit';
import { EVENT_CHIPS, eventRow, eventsPath } from '../../../../events';
import { HOST_MIN, hostSearch } from '../../../../hosts';
import { Face, Group, ListRow } from '../../../../lines';
import { PagedList } from '../../../../list';
import { queryOf } from '../../../../lists';
import { openPage, Page } from '../../../../page';
import { api, useSession } from '../../../../session';
import { Sheet } from '../../../../sheet';

const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
type Host = { id: string; name: string };

export default function Events() {
  return (
    <Page web="/events" title="Events">
      <EventList />
    </Page>
  );
}

function EventList() {
  const staff = useSession()?.me.staff ?? null;
  const [host, setHost] = useState<Host | null>(null);
  const [picking, setPicking] = useState(false);
  return (
    <>
      {/* A new host is a new list: keyed, so it reads again from page 1 (the chip goes back to All). */}
      <PagedList<StaffEventRow>
        key={host?.id ?? 'all'}
        title="Events"
        onBack={back}
        right={hasPage(staff, 'hosts') ? <Pill label={host?.name ?? 'All hosts'} onPress={() => setPicking(true)} /> : undefined}
        chips={EVENT_CHIPS}
        read={async ({ page, chip }) => {
          const r = await api.authed<StaffEvents>('GET', eventsPath(chip, host?.id ?? null, page));
          return r.ok ? { ok: true, data: { items: r.data.events, total: r.data.total, page: r.data.page, pageSize: r.data.pageSize } } : r;
        }}
        row={(e) => {
          const r = eventRow(e);
          return <ListRow lead={<Face initials={r.face} shape="thing" />} title={r.title} sub={r.sub} tag={r.tag} figure={r.figure} onPress={() => openPage(`/events/${e.id}`)} />;
        }}
        empty="No events here."
        failed="Couldn’t load events."
      />
      <HostSheet open={picking} onClose={() => setPicking(false)} value={host} onPick={setHost} />
    </>
  );
}

/** All hosts, or one found by name or link on Return. */
function HostSheet({ open, onClose, value, onPick }: { open: boolean; onClose: () => void; value: Host | null; onPick: (h: Host | null) => void }) {
  const [text, setText] = useState('');
  const [found, setFound] = useState<GalaxyHostRow[]>([]);
  const [said, setSaid] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const asked = useRef(0);
  const search = async (t: string) => {
    const q = queryOf(t, HOST_MIN);
    if (!q) return setSaid(q === null ? `Type at least ${HOST_MIN} characters.` : null);
    const at = ++asked.current;
    setBusy(true);
    setSaid(null);
    const r = await api.authed<GalaxyHostRow[]>('GET', hostSearch(q));
    if (at !== asked.current) return;
    setBusy(false);
    if (!r.ok) return setSaid(r.error.message);
    setFound(r.data);
    if (!r.data.length) setSaid('No host matches.');
  };
  const pick = (h: Host | null) => {
    onPick(h);
    onClose();
  };
  return (
    <Sheet open={open} onClose={onClose} title="Host">
      <View style={s.fields}>
        <TextLine
          label="Host"
          value={text}
          onChangeText={setText}
          onSubmitEditing={(e) => void search(e.nativeEvent.text)}
          placeholder="Name or link"
          returnKeyType="search"
          autoCapitalize="none"
          autoCorrect={false}
        />
        {busy && <ActivityIndicator color={color.secondary} />}
        {!!said && <Text style={s.said}>{said}</Text>}
        <ScrollView style={s.found} keyboardShouldPersistTaps="handled">
          <Group style={s.flush}>
            <TickLine label="All hosts" on={value === null} onPress={() => pick(null)} />
            {found.map((h) => (
              <TickLine key={h.id} label={h.name} value={`@${h.slug}`} on={value?.id === h.id} onPress={() => pick({ id: h.id, name: h.name })} />
            ))}
          </Group>
        </ScrollView>
      </View>
    </Sheet>
  );
}

const s = StyleSheet.create({
  fields: { marginTop: 20, gap: 8 },
  said: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  found: { maxHeight: 280 },
  flush: { marginHorizontal: 0 },
});
