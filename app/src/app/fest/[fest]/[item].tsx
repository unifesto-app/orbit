// One thing inside a fest (owner, 19 Nov 2026: "Events inside fests"): a competition, a performance, a workshop or the
// food, from the fest page's Inside the fest. A sheet over the fest: when and where, what it is, a competition's team
// size and prize, and the act on stage, whose page it opens. It comes with the fest's own booking: no ticket of its own.
// Since 19 Nov 2026 (owner approved Take 3 of the detail pages mockup) the act is a host row with Follow under On stage,
// as Hosted by on the event page, rather than a fact in the card.
// `fest` is the event's slug and the item comes from its public read (orbit-pm X14), with the act's host only while it's
// public and live.
import { router, useLocalSearchParams } from 'expo-router';
import { ScrollView, StyleSheet, Text } from 'react-native';

import { Fact, FactCard } from '../../../fact';
import { toHost } from '../../../events';
import { Block, FollowRow, NotFound, Sheet } from '../../../rows';
import { useEvent } from '../../../useEvent';
import { color, font, space } from '../../../theme';

export default function FestItem() {
  const { fest, item } = useLocalSearchParams<{ fest: string; item: string }>();
  const found = useEvent(fest);
  if (!found.e) return found.screen;
  const e = found.e;
  const it = e.festItems?.find((x) => x.id === item);
  if (!it) return <NotFound what="part of a fest" />;
  const act = it.act && toHost(it.act);
  return (
    <Sheet title={it.title} note={`${it.kind} · ${e.title}`} offline={found.offline} full>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.list}>
        <Text style={styles.about}>{it.about}</Text>
        <FactCard flush>
          <Fact label="When" value={`${it.when}, ${e.when.split(' · ')[0]}`} />
          <Fact label="Where" value={it.where} note={e.venue.name} />
          {it.team && <Fact label="Teams" value={it.team} />}
          {it.prize && <Fact label="Prize" value={it.prize} />}
          <Fact label="Entry" value={`Included with ${e.title}`} />
        </FactCard>
        {act && (
          <Block title="On stage">
            {/* Closes this sheet on the way, as the person sheet does, so the act's page doesn't open under it. */}
            <FollowRow host={act} line={act.about} onPress={() => router.dismissTo(`/host/${act.slug}`)} />
          </Block>
        )}
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  list: { gap: space.big },
  about: { fontFamily: font.text, fontSize: 15, lineHeight: 22, color: color.secondary },
});
