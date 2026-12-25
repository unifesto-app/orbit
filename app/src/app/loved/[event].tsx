// You loved it, then why (APP40; board A8Loved, approved 24 Dec 2026): after a Loved it (loveIt in src/rows.tsx), what was
// good, from a fixed few. The tap has already saved the love, so closing this loses nothing but the picks; Send adds
// them, replacing what was sent before, which shows when it's opened again from the thanks (What was good?).
// The board's "A word for the host" is left out on purpose: nobody can read or report one yet.
import { LOVE_TAGS, type LoveTag } from '@orbit/contract';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Chips, Pill } from '../../account/kit';
import { cardOf } from '../../account/seen';
import { toEvent } from '../../events';
import { Icon } from '../../icons';
import { events as mockEvents } from '../../mock';
import { CloseButton, FILL, GlassFill, goBack, NotFound, offerFollow, Poster } from '../../rows';
import { lovedNow, loveTagsNow, setLoved, useLoved, useTickets } from '../../session';
import { color, font, space } from '../../theme';

const LABELS = LOVE_TAGS.map((t) => t.label);

export default function Loved() {
  const { event, first } = useLocalSearchParams<{ event: string; first?: string }>();
  const insets = useSafeAreaInsets();
  const mine = useTickets().data;
  // From a page read, else its ticket's own copy (Home's thanks and History), which stays under upcoming until the
  // tickets are read again after it ends; a mock event's from the mock.
  const card = cardOf(event) ?? [...(mine?.past ?? []), ...(mine?.upcoming ?? [])].find((t) => t.event.id === event)?.event;
  const e = card ? toEvent(card) : mockEvents.find((x) => x.id === event);
  const still = useLoved(event);
  // As it opened: a link to an event you haven't loved says nothing about it.
  const [loved] = useState(() => lovedNow().includes(event));
  const [sent] = useState(() => loveTagsNow(event));
  const [picked, setPicked] = useState<readonly LoveTag[]>(sent);
  const done = useRef(false); // one send, even from a second tap as it closes

  // The tap's offer to follow the acts, once this is out of the way.
  const offer = useRef(first && e);
  useEffect(() => {
    const after = offer.current;
    return () => {
      if (after) void offerFollow(after);
    };
  }, []);

  // The love was taken back, or refused: there's nothing left to say why about.
  useEffect(() => {
    if (loved && !still && !done.current) goBack();
  }, [loved, still]);

  if (!e || !loved) return <NotFound what="event" />;

  const same = picked.length === sent.length && picked.every((t) => sent.includes(t));
  const toggle = (label: (typeof LABELS)[number]) => {
    const { id } = LOVE_TAGS.find((t) => t.label === label)!;
    setPicked(picked.includes(id) ? picked.filter((t) => t !== id) : [...picked, id]);
  };
  const send = () => {
    if (done.current) return;
    done.current = true;
    setLoved(event, true, picked);
    goBack();
  };
  const top = Platform.OS === 'ios' ? space.big : insets.top + space.small; // as Frame's (src/sheet.tsx)
  return (
    <View style={FILL}>
      <GlassFill />
      <View style={[styles.close, { top }]}>
        <CloseButton />
      </View>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[styles.content, { paddingTop: top + 32, paddingBottom: insets.bottom + space.big }]}>
        <View style={styles.head}>
          <View>
            <Poster media={e.poster} width={96} label={e.title} />
            <View style={styles.heart} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <Icon name="heartFill" size={40} color={color.love} />
            </View>
          </View>
          <Text style={styles.title} accessibilityRole="header">{`You loved\n${e.title}`}</Text>
        </View>
        <View style={styles.why}>
          <Text style={styles.ask} accessibilityRole="header">What was good?</Text>
          <Chips center options={LABELS} value={LOVE_TAGS.filter((t) => picked.includes(t.id)).map((t) => t.label)} onChange={toggle} />
        </View>
        <Pill label="Send" size="wide" disabled={same} onPress={send} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  close: { position: 'absolute', right: 20, zIndex: 4 },
  content: { gap: 28 },
  head: { marginHorizontal: 20, alignItems: 'center', gap: 28 },
  // On the poster's corner, a disc of the ground cutting it out.
  heart: { position: 'absolute', right: -38, bottom: -26, width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center', backgroundColor: color.ground },
  title: { fontFamily: font.headline, fontSize: 24, lineHeight: 30, color: color.text, textAlign: 'center' },
  why: { marginHorizontal: 20, gap: 16 },
  ask: { fontFamily: font.title, fontSize: 18, lineHeight: 24, color: color.text, textAlign: 'center' },
});
