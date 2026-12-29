// What the booker told the host (EVENT18), from its ticket's Your answers (src/app/ticket/[id].tsx): each question asked of
// their ticket type now, to answer or change until the start. A full modal with room for the keyboard, as the names'.
import { type Answer, questionsFor, type Ticket } from '@orbit/contract';
import { router, useLocalSearchParams } from 'expo-router';
import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Pill, SignInNote } from '../../account/kit';
import { type Asked, answered, answersOf } from '../../booking';
import { eventsApi } from '../../events';
import { useLoad } from '../../load';
import { QuestionFields } from '../../questionFields';
import { Failed, NotFound, Sheet, SheetSays, Waiting } from '../../rows';
import { api, ticketsChanged, useSession } from '../../session';
import { color, font, space } from '../../theme';
import { canAnswer, ticketsApi } from '../../tickets';

const TITLE = 'Your answers';

export default function AnswersSheet() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useSession()?.me.id;
  // Both read fresh: the ticket has the answers, its event the questions.
  const page = useLoad(me ? `answers|${me}|${id}` : null, async () => {
    const t = await ticketsApi(api).one(id);
    if (!t.ok) return t;
    const e = await eventsApi(api).event(t.data.event.slug);
    return e.ok ? { ...e, data: { t: t.data, asked: questionsFor(e.data.questions ?? [], t.data.ticketType.id) } } : e;
  });
  if (!me)
    return (
      <Sheet title={TITLE} full>
        <SignInNote>Sign in to change your answers.</SignInNote>
      </Sheet>
    );
  if (page.data) return <Edit {...page.data} reload={page.reload} />;
  return page.status === 404 ? <NotFound what="ticket" /> : page.error ? <Failed message={page.error.message} retry={page.reload} /> : <Waiting />;
}

// `reload` reads both again, after the API refused answers to questions the host has since changed.
function Edit({ t, asked, reload }: { t: Ticket; asked: Asked[]; reload: () => void }) {
  const [now] = useState(Date.now);
  const [typed, setTyped] = useState<Answer[]>(t.answers ?? []);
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

  const edit = canAnswer(t, now) && asked.length > 0;
  const answers = answersOf(asked, typed);
  const ready = answered(asked, typed) && JSON.stringify(answers) !== JSON.stringify(answersOf(asked, t.answers ?? []));
  const save = async () => {
    if (sent.current) return;
    sent.current = true;
    setBusy(true);
    setSaid(undefined);
    const r = await ticketsApi(api).answer(t.id, answers);
    if (r.ok) {
      ticketsChanged(r.data);
      if (open.current) router.back();
      return;
    }
    sent.current = false;
    setBusy(false);
    if (r.error.error === 'answers') reload();
    setSaid(r.error.message);
    AccessibilityInfo.announceForAccessibility(r.error.message);
  };

  return (
    <Sheet title={TITLE} note={t.event.title} full>
      <ScrollView ref={scroll} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" automaticallyAdjustKeyboardInsets contentContainerStyle={styles.list}>
        {edit ? (
          <>
            <QuestionFields asked={asked} typed={typed} onChange={setTyped} scroll={scroll} />
            <Text style={styles.text}>You can change these until the event starts.</Text>
          </>
        ) : (
          <SheetSays text="Your answers can’t be changed now." />
        )}
        {said && <SheetSays text={said} />}
        {edit && (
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
  list: { gap: space.big, paddingBottom: space.big },
  text: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  bleed: { marginHorizontal: -20 },
});
