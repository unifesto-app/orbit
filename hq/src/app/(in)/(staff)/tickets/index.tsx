// Tickets (Tickets3; Galaxy's /tickets): the staff's own work tickets on the PM board, Mine first, then a chip per
// status. GET /galaxy/pm/board on opening and on a pull, held in tickets.ts so a ticket opened from here shares it. A tap
// opens the ticket; a long press picks a new status, PUT /galaxy/pm/tasks {key, status} (Galaxy's card picker). New
// opens an empty ticket; New track is a sheet (no board draws it: Galaxy's two fields, in the sheet pattern). Rows and
// rules are tickets.ts's.
import type { ApiError, PmBoard, PmStatus, PmTaskRow, PmTrack } from '@orbit/contract';
import { Header, layout, Pill, styles as ui } from '@orbit/mobile/parts';
import { color, font, space } from '@orbit/mobile/theme';
import { functional } from '@orbit/tokens';
import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Chips, TextLine } from '../../../../edit';
import { Button, Buttons, ListRow } from '../../../../lines';
import { Page } from '../../../../page';
import { api, useSession } from '../../../../session';
import { PickerSheet, Sheet, SheetLine } from '../../../../sheet';
import { Empty, Failed, Loading } from '../../../../states';
import { board, indiaToday, moveBody, STATUS_NAMES, STATUS_OPTIONS, trackButton, ticketChips, ticketRow, ticketsIn, TRACK_KEY_MAX, TRACK_NAME_MAX, trackOk, withTask, withTrack } from '../../../../tickets';

const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
const openTicket = (key?: string) => router.push({ pathname: '/tickets/task', params: key ? { key } : {} });

export default function Tickets() {
  return (
    <Page web="/tickets" title="Tickets">
      <List />
    </Page>
  );
}

function List() {
  const insets = useSafeAreaInsets();
  const me = useSession()?.me.id ?? '';
  const b = useSyncExternalStore(board.listen, board.get);
  const [error, setError] = useState<ApiError | null>(null);
  const [pulled, setPulled] = useState(false);
  const [chip, setChip] = useState('mine');
  const [moving, setMoving] = useState<PmTaskRow | null>(null);
  const [moveError, setMoveError] = useState<ApiError | null>(null);
  const [going, setGoing] = useState<string | null>(null); // a move on its way: no other till it lands
  const [tracking, setTracking] = useState(false);
  const turn = useRef(0);
  const flying = useRef(false);

  const read = useCallback(async () => {
    const at = ++turn.current;
    const r = await api.authed<PmBoard>('GET', '/galaxy/pm/board');
    if (at !== turn.current) return;
    setError(r.ok ? null : r.error);
    if (r.ok) board.read(r.data);
  }, []);
  useEffect(() => void read(), [read]);
  const pull = () => {
    setPulled(true);
    setMoveError(null);
    void read().finally(() => setPulled(false));
  };

  const move = async (t: PmTaskRow, status: PmStatus) => {
    if (flying.current || t.status === status) return;
    flying.current = true;
    setGoing(`Moving ${t.key} to ${STATUS_NAMES[status]}.`);
    setMoveError(null);
    const r = await api.authed<PmTaskRow>('PUT', '/galaxy/pm/tasks', moveBody(t.key, status));
    flying.current = false;
    setGoing(null);
    const now = board.get();
    if (!r.ok) setMoveError(r.error);
    else if (now) board.set(withTask(now, r.data));
  };

  if (!b)
    return (
      <View style={[ui.page, { paddingTop: insets.top + space.big }]}>
        <Header title="Tickets" onBack={back} />
        {error ? <Failed text="Couldn’t load tickets." error={error} onRetry={pull} /> : <Loading />}
      </View>
    );

  const today = indiaToday(Date.now());
  const shown = ticketsIn(b, chip, me);
  return (
    <>
      <FlatList
        style={ui.page}
        contentContainerStyle={{ paddingTop: insets.top + space.big, paddingBottom: insets.bottom + layout.block }}
        data={shown}
        keyExtractor={(t) => t.key}
        ListHeaderComponent={
          <>
            <Header title="Tickets" onBack={back} right={<Pill label="New" onPress={() => openTicket()} />} />
            <Chips options={ticketChips(b.tasks)} value={chip} onChange={setChip} spoken="Tickets" />
            {error && !pulled && <Text style={ui.note}>Couldn’t refresh. Pull down to try again.</Text>}
            {!!going && <Text style={ui.note}>{going}</Text>}
            {moveError && (
              <Text style={s.error} accessibilityRole="alert">
                {moveError.message}
              </Text>
            )}
            <View style={s.gap} />
            {shown.length === 0 && <Empty text="Nothing here." />}
          </>
        }
        renderItem={({ item }) => {
          const r = ticketRow(item, me, today);
          return (
            <View style={s.row}>
              <ListRow title={r.title} sub={r.sub} tag={r.tag} onPress={() => openTicket(item.key)} onLongPress={going ? undefined : { label: 'Change status', run: () => setMoving(item) }} />
            </View>
          );
        }}
        ItemSeparatorComponent={Gap}
        ListFooterComponent={
          <Buttons>
            <Button label="Activity" dark onPress={() => router.push('/tickets/activity')} />
            <Button label="New track" dark onPress={() => setTracking(true)} />
          </Buttons>
        }
        refreshControl={<RefreshControl refreshing={pulled} onRefresh={pull} tintColor={color.secondary} />}
      />
      <PickerSheet
        open={!!moving}
        onClose={() => setMoving(null)}
        title={moving ? `Status of ${moving.key}` : 'Status'}
        options={STATUS_OPTIONS}
        value={moving?.status}
        onPick={(status) => moving && void move(moving, status as PmStatus)}
      />
      <TrackSheet open={tracking} onClose={() => setTracking(false)} tracks={b.tracks} />
    </>
  );
}

/** New track, or a new name for one: PUT /galaxy/pm/tracks {key, name}. A refusal shows as the API words it and keeps
 * what was typed. */
function TrackSheet({ open, onClose, tracks }: { open: boolean; onClose: () => void; tracks: readonly PmTrack[] }) {
  const [key, setKey] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const save = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    const r = await api.authed<PmTrack>('PUT', '/galaxy/pm/tracks', { key: key.trim(), name: name.trim() });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    const now = board.get();
    if (now) board.set(withTrack(now, { key: r.data.key, name: r.data.name, sortOrder: r.data.sortOrder }));
    setKey('');
    setName('');
    onClose();
  };
  return (
    <Sheet open={open} onClose={onClose} title="New track" locked={busy}>
      <SheetLine>An existing key renames it.</SheetLine>
      <View style={s.fields}>
        <TextLine label="Key" value={key} onChangeText={setKey} placeholder="P or WEB" maxLength={TRACK_KEY_MAX} autoCapitalize="characters" autoCorrect={false} editable={!busy} />
        <TextLine label="Name" value={name} onChangeText={setName} maxLength={TRACK_NAME_MAX} editable={!busy} />
      </View>
      {error && (
        <Text style={s.sheetError} accessibilityRole="alert">
          {error.message}
        </Text>
      )}
      <View style={s.foot}>
        <Button label={trackButton(tracks, key)} onPress={() => void save()} disabled={!trackOk(key, name)} busy={busy} />
      </View>
    </Sheet>
  );
}

const Gap = () => <View style={s.between} />;

const s = StyleSheet.create({
  gap: { height: layout.block },
  row: { marginHorizontal: layout.side },
  between: { height: 20 },
  error: { marginTop: 16, marginHorizontal: layout.side, fontFamily: font.text, fontSize: 13, lineHeight: 18, color: functional.amber },
  fields: { marginTop: 20, gap: 8 },
  sheetError: { marginTop: 12, fontFamily: font.text, fontSize: 13, lineHeight: 18, color: functional.amber },
  foot: { marginTop: layout.block, flexDirection: 'row', gap: 8 },
});
