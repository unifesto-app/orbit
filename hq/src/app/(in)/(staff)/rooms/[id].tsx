// A room (Room3, RoomCard3; Galaxy's /rooms/[id], GET /galaxy/rooms/:eventId, which writes an audit row: read on open and
// on a pull only). Its facts, then every card put up; a tap opens the card's sheet: Remove card takes it down for good,
// Bar from rooms keeps the person out of every room (holders of Rooms only), each with a reason they see (POST
// …/members/:memberId/remove | bar {reason}). A write changes the page in place, never by reading the room again.
// ?member (a report's Room line) opens that card's sheet.
import type { ApiError, StaffRoom } from '@orbit/contract';
import { useLoad } from '@orbit/mobile/load';
import { Figures, Header, layout, Section, styles as ui } from '@orbit/mobile/parts';
import { color, figures, font, space } from '@orbit/mobile/theme';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Face, ListRow } from '../../../../lines';
import { Page } from '../../../../page';
import { afterBar, afterRemove, cardActs, cardSub, cardTag, isUuid, roomFacts, sheetLine } from '../../../../reports';
import { api, useSession } from '../../../../session';
import { ReasonSheet } from '../../../../sheet';
import { initials } from '../../../../account';
import { Empty, Failed, Loading } from '../../../../states';

const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

export default function RoomScreen() {
  return (
    <Page web="/rooms/[id]" title="Room">
      <Room />
    </Page>
  );
}

function Room() {
  const insets = useSafeAreaInsets();
  const me = useSession()?.me;
  const staff = me?.staff ?? null;
  const { id, member } = useLocalSearchParams<{ id: string; member?: string }>();
  const [pulled, setPulled] = useState(false); // a pull, until its answer lands
  const [picked, setPicked] = useState<string | null>(member ?? null); // the last card tapped: its sheet stays mounted
  const [open, setOpen] = useState(!!member);
  const [edits, setEdits] = useState<{ base: StaffRoom; now: StaffRoom } | null>(null); // the writes made since the last read
  const read = useLoad<StaffRoom>(isUuid(id) ? `room|${id}` : null, () =>
    api.authed<StaffRoom>('GET', `/galaxy/rooms/${id}`).then((r) => {
      setPulled(false);
      return r;
    }),
  );
  if (!isUuid(id)) {
    return (
      <View style={[ui.page, { paddingTop: insets.top + space.big }]}>
        <Header title="Room" onBack={back} />
        <Empty text="That room isn’t here." />
      </View>
    );
  }
  const room = read.data && (edits?.base === read.data ? edits.now : read.data); // a new read drops the edits
  const write = (kind: 'remove' | 'bar', memberId: string) => async (reason: string): Promise<ApiError | null> => {
    const r = await api.authed('POST', `/galaxy/rooms/${id}/members/${encodeURIComponent(memberId)}/${kind}`, { reason });
    // A 409 says it's already so (someone else, or a retry of a write that landed): show it so, then the API's words.
    const done = r.ok || r.error.error === (kind === 'remove' ? 'removed' : 'barred');
    if (done && read.data && room)
      setEdits({ base: read.data, now: kind === 'remove' ? afterRemove(room, memberId, r.ok ? (me?.name ?? null) : null, Date.now()) : afterBar(room, memberId) });
    return r.ok ? null : r.error;
  };
  const pull = () => {
    setPulled(true);
    read.reload();
  };
  const now = Date.now();
  const card = room?.members.find((m) => m.id === picked);
  const acts = card ? cardActs(staff, card) : null;

  return (
    <View style={ui.page}>
      <ScrollView
        contentContainerStyle={{ paddingTop: insets.top + space.big, paddingBottom: insets.bottom + layout.block }}
        refreshControl={<RefreshControl refreshing={pulled} onRefresh={pull} tintColor={color.secondary} />}
      >
        <Header title={room?.room.title ?? 'Room'} onBack={back} />
        {!room ? (
          read.error && !pulled ? <Failed text="Couldn’t load this room." error={read.error} onRetry={pull} /> : <Loading />
        ) : (
          <>
            {read.error && !pulled && <Text style={ui.note}>Couldn’t refresh. Pull down to try again.</Text>}
            <View style={s.facts}>
              {roomFacts(room.room, now).map((f) => (
                <View key={f.key} style={s.fact} accessible>
                  <Text style={s.value}>{f.value}</Text>
                  <Text style={s.words}>
                    <Text style={s.key}>{f.label}</Text>
                    {f.day ? <Figures>{` · ${f.day}`}</Figures> : null}
                  </Text>
                </View>
              ))}
            </View>
            <Section title="Cards" />
            {room.members.length === 0 ? (
              <Empty text="Nobody has joined yet." />
            ) : (
              <View style={s.list}>
                {room.members.map((m) => {
                  const a = cardActs(staff, m);
                  return (
                    <ListRow
                      key={m.id}
                      lead={<Face initials={initials(m.name)} />}
                      title={m.name ?? 'No name yet'}
                      sub={cardSub(m)}
                      tag={cardTag(m)}
                      onPress={
                        a.remove || a.bar
                          ? () => {
                              setPicked(m.id);
                              setOpen(true);
                            }
                          : undefined
                      }
                    />
                  );
                })}
              </View>
            )}
          </>
        )}
      </ScrollView>
      {card && acts && (
        <ReasonSheet
          key={card.id}
          open={open && (acts.remove || acts.bar)}
          onClose={() => setOpen(false)}
          title={card.name ?? 'No name yet'}
          line={sheetLine(card, now)}
          // Not RoomCard3's "kept in their history": the API emails them the reason word for word (Galaxy: "They see this").
          placeholder="Reason · they see this"
          {...(acts.remove
            ? { confirm: 'Remove card', onConfirm: write('remove', card.id), other: acts.bar ? { label: 'Bar from rooms', bad: true, onConfirm: write('bar', card.id) } : undefined }
            : { confirm: 'Bar from rooms', bad: true, onConfirm: write('bar', card.id) })}
        />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  facts: { marginTop: layout.block, marginHorizontal: layout.side, flexDirection: 'row', flexWrap: 'wrap', rowGap: layout.block, columnGap: 16 },
  fact: { width: '47%' },
  value: { ...figures, fontSize: 22, lineHeight: 28, color: color.text },
  words: { marginTop: 4, fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  key: { fontFamily: font.medium, color: color.text },
  list: { marginHorizontal: layout.side, gap: 20 },
});
