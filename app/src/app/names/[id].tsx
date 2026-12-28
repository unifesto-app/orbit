// Who's coming on a fest booking (APP18), from its ticket's Edit (src/app/ticket/[id].tsx): each name but the booker's to
// change, and on a free ticket people to remove, whose seats go back at once. Until the start, and before anyone on it is
// in (src/tickets.ts namesOn). On a hackathon team's ticket it's the team's name instead, its lead's to change until the
// start (APP23). A full modal with room for the keyboard, as Ask for a refund's.
import type { Ticket } from '@orbit/contract';
import { router, useLocalSearchParams } from 'expo-router';
import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Pill, SignInNote } from '../../account/kit';
import { cleanNames, namesReady, teamNameOf } from '../../booking';
import { useLoad } from '../../load';
import { NameFields } from '../../nameFields';
import { Failed, Figures, NotFound, Sheet, SheetSays, Waiting } from '../../rows';
import { api, ticketsChanged, useSession } from '../../session';
import { color, font, space } from '../../theme';
import { canRenameTeam, namesOn, ticketsApi } from '../../tickets';

const TITLE = 'Coming with you';
const giving = (n: number) => `Saving gives ${n} ${n === 1 ? 'seat' : 'seats'} back. You can’t add people again.`;

export default function NamesSheet() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useSession()?.me.id;
  // Read fresh, never the phone's copy: someone may be in already.
  const page = useLoad(me ? `names|${me}|${id}` : null, () => ticketsApi(api).one(id));
  if (!me)
    return (
      <Sheet title={TITLE} full>
        <SignInNote>Sign in to change the names.</SignInNote>
      </Sheet>
    );
  if (page.data) return <Edit t={page.data} />;
  return page.status === 404 ? <NotFound what="ticket" /> : page.error ? <Failed message={page.error.message} retry={page.reload} /> : <Waiting />;
}

function Edit({ t }: { t: Ticket }) {
  const team = !!t.team;
  const [can] = useState(() => (t.team ? { names: [t.team.name], edit: canRenameTeam(t, Date.now()), remove: false } : namesOn(t, Date.now())));
  const [names, setNames] = useState<readonly string[]>(can.names);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string>();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const sent = useRef(false); // one save, even from a second tap in the same frame
  // Closed by its X or a swipe while the save was out: its answer mustn't close the page under it as well.
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);

  const next = cleanNames(names);
  const gone = can.names.length - next.length;
  const ready = (team ? !!teamNameOf(names[0]!) : namesReady(names)) && JSON.stringify(next) !== JSON.stringify(can.names);
  const remove = (i: number) => {
    setNames((all) => all.filter((_, j) => j !== i));
    AccessibilityInfo.announceForAccessibility(giving(gone + 1));
  };
  const save = async () => {
    if (sent.current) return;
    sent.current = true;
    setBusy(true);
    setSaid(undefined);
    const r = await (team ? ticketsApi(api).renameTeam(t.id, next[0]!) : ticketsApi(api).rename(t.id, next));
    if (r.ok) {
      ticketsChanged(r.data);
      if (open.current) router.back();
      return;
    }
    sent.current = false;
    setBusy(false);
    setSaid(r.error.message);
    AccessibilityInfo.announceForAccessibility(r.error.message);
  };

  return (
    <Sheet title={team ? 'Your team' : TITLE} note={t.event.title} full>
      <ScrollView ref={scroll} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" automaticallyAdjustKeyboardInsets contentContainerStyle={styles.list}>
        {!can.edit ? (
          <SheetSays text={`The ${team ? 'name' : 'names'} can’t be changed now.`} />
        ) : (
          <>
            <NameFields
              team={team}
              names={names}
              onChange={(i, text) => setNames((all) => all.map((n, j) => (j === i ? text : n)))}
              onRemove={can.remove && !busy ? remove : undefined}
              scroll={scroll}
            />
            {gone > 0 && (
              <Text style={styles.text}>
                <Figures text={giving(gone)} />
              </Text>
            )}
          </>
        )}
        {said && <SheetSays text={said} />}
        {can.edit && (
          // A wide pill brings its own page margins; the sheet already has them.
          <View style={styles.bleed}>
            <Pill label={busy ? 'Saving…' : 'Save'} size="wide" disabled={!ready || busy} onPress={() => void save()} />
          </View>
        )}
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  list: { gap: space.big },
  text: { fontFamily: font.text, fontSize: 15, lineHeight: 21, color: color.secondary },
  bleed: { marginHorizontal: -20 },
});
