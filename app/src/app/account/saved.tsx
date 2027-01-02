// Account › Saved, the one home of saved events (Saved events and lists doc, settled 16 Nov 2026): the lists first,
// folders with how many upcoming events each holds and the next one's date (owner, 24 Dec 2026), and New list; then All
// saved, the next five upcoming with See all, then Past, folded. Signed out, a line and Sign in.
import { router } from 'expo-router';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';

import { Empty, GhostFolder } from '../../account/empty';
import { Folder } from '../../account/folder';
import { Note, Pill, SignInNote } from '../../account/kit';
import { AccountPage } from '../../account/page';
import { columnWidth, foldersAcross } from '../../account/rules';
import { PastFold, SavedRows } from '../../account/saved';
import { MAX_LISTS, MAX_SAVED, byTouched, split } from '../../account/saves';
import { drawn } from '../../account/savesApi';
import { showNote } from '../../note';
import { Columns, columnOf } from '../../columns';
import { Failed, OfflineNote, Section, SECTION, Waiting } from '../../rows';
import { canOpen, reloadSaves, useSavesOffline, useSavesOnFocus, useSavesStatus, useSession, useShown } from '../../session';
import { figures, space } from '../../theme';

const FIRST = 5; // All saved shows the next five upcoming, then See all
const count = new Intl.NumberFormat('en-IN');

export default function Saved() {
  const session = useSession();
  const status = useSavesStatus();
  const offline = useSavesOffline();
  useSavesOnFocus();
  const { width } = useWindowDimensions();
  const shown = useShown(); // without the 21+ ones for someone under 21
  if (!session) {
    return (
      <AccountPage at="/account/saved" title="Saved">
        <SignInNote>Sign in to see the events you save.</SignInNote>
      </AccountPage>
    );
  }
  // Until the saves are read there's nothing to count: a wait, not "Nothing saved yet" (or Failed, with Try again).
  if (status !== 'ready') {
    return (
      <AccountPage at="/account/saved" title="Saved">
        {status === 'failed' ? <Failed message="Can’t load your saved events. Check your connection and try again." retry={reloadSaves} /> : <Waiting />}
      </AccountPage>
    );
  }
  const events = shown(drawn(session.saved.map((x) => x.id)));
  const now = Date.now();
  const { upcoming, past } = split(session.saved.map((x) => x.id), events, now);
  const counted = session.saved.filter((x) => canOpen(x.id)).length; // hidden saves don't count
  const lists = byTouched(session.lists);
  const newList = () => (lists.length >= MAX_LISTS ? showNote({ text: `You have ${MAX_LISTS} lists`, small: 'Delete one first' }) : router.push('/list-name'));

  // Nothing at all: the star is how it starts, and its sheet makes the first list.
  if (lists.length + upcoming.length + past.length === 0)
    return (
      <AccountPage at="/account/saved" title="Saved">
        <Empty art={<GhostFolder />} title="Nothing saved yet" line="Tap the star on any event to keep it here." />
      </AccountPage>
    );
  const column = columnWidth(width);
  const across = foldersAcross(column);

  return (
    <AccountPage at="/account/saved" title="Saved">
      {offline && <View style={styles.offline}><OfflineNote at={offline} /></View>}
      {counted >= MAX_SAVED && (
        <Note>
          <Text style={styles.num}>{count.format(counted)}</Text> of <Text style={styles.num}>{count.format(MAX_SAVED)}</Text>
        </Note>
      )}

      <Section title="Lists" />
      {lists.length > 0 && (
        <View style={styles.folders}>
          <Columns width={column} across={across} gap={space.small} row={space.small}>
            {lists.map((l) => (
              <Folder key={l.id} list={l} width={columnOf(column, across, space.small)} {...split(l.events, events, now)} />
            ))}
          </Columns>
        </View>
      )}
      <View style={[styles.newList, lists.length > 0 && styles.under]}>
        <Pill label="New list" size="small" onPress={newList} />
      </View>

      <Section title="All saved" top={SECTION} />
      {upcoming.length + past.length === 0 && <Note>Nothing saved yet.</Note>}
      <SavedRows events={upcoming.slice(0, FIRST)} />
      {upcoming.length > FIRST && (
        <View style={{ marginTop: space.big }}>
          <Pill label="See all" size="wide" dark onPress={() => router.push('/account/list/all')} />
        </View>
      )}
      <PastFold events={past} />
    </AccountPage>
  );
}

const styles = StyleSheet.create({
  folders: { marginHorizontal: 20 },
  offline: { marginHorizontal: 20 },
  newList: { alignItems: 'center' },
  under: { marginTop: 16 },
  num: { ...figures }, // the counts inside the line
});
