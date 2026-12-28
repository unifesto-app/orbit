// A saved list's screen, and All saved in full (Account › Saved's See all, id "all"): upcoming soonest first, then
// Past, folded. A list's ⋯ renames or deletes it; deleting keeps its events saved (Saved events and lists doc).
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, View } from 'react-native';

import { Note, SignInNote } from '../../../account/kit';
import { AccountPage } from '../../../account/page';
import { PastFold, SavedRows } from '../../../account/saved';
import { split } from '../../../account/saves';
import { drawn } from '../../../account/savesApi';
import { DARK_TINT } from '../../../glass';
import { Failed, MenuButton, NotFound, OfflineNote, Waiting } from '../../../rows';
import { deleteList, reloadSaves, useSavesOffline, useSavesOnFocus, useSavesStatus, useSession, useShown } from '../../../session';
import { space } from '../../../theme';

export default function ListScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const session = useSession();
  const status = useSavesStatus();
  const offline = useSavesOffline();
  useSavesOnFocus();
  const shown = useShown(); // without the 21+ ones for someone under 21
  const [deleted, setDeleted] = useState<string | null>(null); // the name, while the page slides away after Delete
  const list = session?.lists.find((l) => l.id === id);

  if (!session) {
    return (
      <AccountPage at="/account/saved" sub title="Saved">
        <SignInNote>Sign in to see the events you save.</SignInNote>
      </AccountPage>
    );
  }
  if (deleted) return <AccountPage at="/account/saved" sub title={deleted}>{null}</AccountPage>;
  // Not read yet: a wait, never "Not found" or "Nothing saved yet".
  if (status !== 'ready')
    return (
      <AccountPage at="/account/saved" sub title="Saved">
        {status === 'failed' ? <Failed message="Can’t load your saved events. Check your connection and try again." retry={reloadSaves} /> : <Waiting />}
      </AccountPage>
    );
  if (id !== 'all' && !list) return <NotFound what="list" />;

  const ids = list ? list.events : session.saved.map((x) => x.id);
  const { upcoming, past } = split(ids, shown(drawn(ids)), Date.now());
  const remove = (l: NonNullable<typeof list>) =>
    Alert.alert(`Delete ${l.name}?`, 'Its events stay saved.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete list',
        style: 'destructive',
        onPress: () => {
          setDeleted(l.name);
          deleteList(l.id);
          if (router.canGoBack()) router.back();
          else router.replace('/account/saved');
        },
      },
    ]);

  return (
    <AccountPage at="/account/saved" sub
      title={list ? list.name : 'All saved'}
      bar={
        list && (
          <MenuButton
            tint={DARK_TINT}
            label={`More for ${list.name}`}
            actions={[
              { label: 'Rename list', icon: 'rename', onPress: () => router.push(`/list-name?list=${list.id}`) },
              { label: 'Delete list', icon: 'trash', onPress: () => remove(list) },
            ]}
          />
        )
      }>
      {offline && <View style={{ marginHorizontal: 20 }}><OfflineNote at={offline} /></View>}
      {upcoming.length + past.length === 0 && <Note>{list ? 'Nothing in this list yet.' : 'Nothing saved yet.'}</Note>}
      <View style={{ marginTop: space.big }}>
        <SavedRows events={upcoming} />
      </View>
      <PastFold events={past} list={list} />
    </AccountPage>
  );
}
