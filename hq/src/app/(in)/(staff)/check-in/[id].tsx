// A door (CheckInEvent3, CheckInUndo3; Galaxy's /check-in/[id], GET /galaxy/check-in/:eventId, which writes an audit
// row: read on open and on a pull only). How many are in, then who, latest first; a tap opens Undo: how many stay in (0
// to the number let in) and a reason, POST /galaxy/check-in/:bookingId/undo {from, total, reason}. `from` is the count
// the sheet shows, taken when it opened; the API refuses (409) if it has moved since, and the door is read again so the
// sheet shows the new count beside the API's message (Undo stays off until that read lands). A made undo changes the
// page in place from the API's answer. Rows are inert while a door read is on its way, so no write races it.
import type { ApiError, CheckedIn, CheckInEventPage, DoorGuest } from '@orbit/contract';
import { useLoad } from '@orbit/mobile/load';
import { BOX, Figures, Header, layout, Pill, Section, styles as ui } from '@orbit/mobile/parts';
import { color, figures, font, space } from '@orbit/mobile/theme';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { initials } from '../../../../account';
import { afterUndo, doorHead, guestSub, isUuid, seenAgain, shownDoor, stayIn, stayOf, undoBody, undoLabel, undoLine, undoReady } from '../../../../checkin';
import { Face, ListRow } from '../../../../lines';
import { Page } from '../../../../page';
import { api } from '../../../../session';
import { ReasonSheet } from '../../../../sheet';
import { Empty, Failed, Loading } from '../../../../states';

const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

export default function DoorScreen() {
  return (
    <Page web="/check-in/[id]" title="Check-in">
      <Door />
    </Page>
  );
}

function Door() {
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [pulled, setPulled] = useState(false);
  const [picked, setPicked] = useState<CheckedIn | null>(null); // the guest tapped; the sheet shows them as the door has them now
  const [stay, setStay] = useState(0); // how many stay in; Galaxy starts at 0 (everyone out)
  const [edits, setEdits] = useState<{ base: CheckInEventPage; now: CheckInEventPage } | null>(null);
  const read = useLoad<CheckInEventPage>(isUuid(id) ? `door|${id}` : null, () =>
    api.authed<CheckInEventPage>('GET', `/galaxy/check-in/${id}`).then((r) => {
      setPulled(false);
      return r;
    }),
  );

  if (!isUuid(id)) {
    return (
      <View style={[ui.page, { paddingTop: insets.top + space.big }]}>
        <Header title="Check-in" onBack={back} />
        <Empty text="That event isn’t here." />
      </View>
    );
  }
  const door = shownDoor(read.data, edits);
  const guest = picked && seenAgain(picked, door); // null: no longer checked in
  const pull = () => {
    setPulled(true);
    read.reload();
  };
  const undo = async (reason: string): Promise<ApiError | null> => {
    if (!guest) return { error: 'gone', message: 'No longer checked in.' };
    const r = await api.authed<DoorGuest>('POST', `/galaxy/check-in/${encodeURIComponent(guest.id)}/undo`, undoBody(guest.admitted, stay, reason));
    if (!r.ok) {
      if (r.status === 409) pull(); // the count moved: read the door again (Undo is off until it lands)
      return r.error;
    }
    if (read.data && door) setEdits({ base: read.data, now: afterUndo(door, r.data) });
    return null;
  };
  const head = door && doorHead(door.event);

  return (
    <View style={ui.page}>
      <ScrollView
        contentContainerStyle={{ paddingTop: insets.top + space.big, paddingBottom: insets.bottom + layout.block }}
        refreshControl={<RefreshControl refreshing={pulled} onRefresh={pull} tintColor={color.secondary} />}
      >
        <Header title={door?.event.title ?? 'Check-in'} onBack={back} />
        {!door || !head ? (
          read.error && !pulled ? <Failed text="Couldn’t load this door." error={read.error} onRetry={pull} /> : <Loading />
        ) : (
          <>
            {read.error && !pulled && <Text style={ui.note}>Couldn’t refresh. Pull down to try again.</Text>}
            <View accessible>
              <Text style={s.big}>{head.big}</Text>
              <Text style={s.sub}>
                <Figures>{head.sub}</Figures>
              </Text>
            </View>
            <Section title="Checked in" />
            {door.guests.length === 0 ? (
              <Empty text="Nobody’s checked in yet." />
            ) : (
              <View style={s.list}>
                {door.guests.map((g) => (
                  <ListRow
                    key={g.id}
                    lead={<Face initials={initials(g.name)} />}
                    title={g.name ?? 'No name yet'}
                    sub={guestSub(g, door.event.startsAt)}
                    onPress={
                      pulled
                        ? undefined
                        : () => {
                            setStay(0);
                            setPicked(g);
                          }
                    }
                  />
                ))}
              </View>
            )}
          </>
        )}
      </ScrollView>
      {picked && door && (
        <ReasonSheet
          key={picked.id}
          open
          onClose={() => setPicked(null)}
          title={`Undo for ${picked.name ?? 'No name yet'}`}
          line={guest ? undoLine(guest, door.event.startsAt) : 'No longer checked in.'}
          placeholder="Reason · staff see this; the host doesn’t"
          confirm={guest ? undoLabel(guest.admitted, stay) : 'Undo'}
          ready={!!guest && undoReady(guest.admitted, stay) && !pulled}
          onConfirm={undo}
        >
          {guest && <StayIn from={guest.admitted} value={stay} onChange={setStay} />}
        </ReasonSheet>
      )}
    </View>
  );
}

/** Stay in: − the number + of the number let in; typed or stepped, always 0 to `from`. */
function StayIn({ from, value, onChange }: { from: number; value: number; onChange: (n: number) => void }) {
  const n = stayIn(value, from);
  const [cleared, setCleared] = useState(false); // the box emptied while typing; the number kept (and sent) is still n
  return (
    <View style={s.field}>
      <Text style={s.label}>Stay in</Text>
      <View style={s.fill} />
      <Pill label="−" spoken="One fewer" onPress={n > 0 ? () => (setCleared(false), onChange(n - 1)) : undefined} />
      <TextInput
        value={cleared ? '' : String(n)}
        onChangeText={(t) => {
          setCleared(t === '');
          if (t !== '') onChange(stayOf(t, from, n));
        }}
        onBlur={() => setCleared(false)}
        keyboardType="number-pad"
        selectTextOnFocus
        accessibilityLabel="Stay in"
        selectionColor={color.accent}
        style={s.num}
      />
      <Pill label="+" spoken="One more" onPress={n < from ? () => (setCleared(false), onChange(n + 1)) : undefined} />
      <Text style={s.label}>
        <Figures>{`of ${from}`}</Figures>
      </Text>
    </View>
  );
}

const s = StyleSheet.create({
  big: { marginTop: layout.block, marginHorizontal: layout.side, ...figures, fontSize: 52, lineHeight: 56, letterSpacing: -1.5, color: color.text },
  sub: { marginTop: 8, marginHorizontal: layout.side, fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  list: { marginHorizontal: layout.side, gap: 20 },
  field: { ...BOX, minHeight: layout.button, paddingHorizontal: 20, borderRadius: layout.button / 2, flexDirection: 'row', alignItems: 'center', gap: 12 },
  label: { fontFamily: font.text, fontSize: 16, color: color.secondary },
  fill: { flex: 1 },
  num: { minWidth: 28, ...figures, fontSize: 16, color: color.text, textAlign: 'center' },
});
