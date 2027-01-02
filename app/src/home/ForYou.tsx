// For you this week (APP54 S20): the API's own order for them, each with its one true reason, a star to save it, and the row
// to pull aside or hold. What they hide goes at once, and a line stands in its place for ten seconds with Undo.
import { formatPrice } from '@orbit/contract';
import { palette } from '@orbit/tokens';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { ageTag, type Event, type Host } from '../events';
import { Button, Round } from '../look/Button';
import { Photo } from '../look/Photo';
import { gap } from '../look/sizes';
import { T } from '../look/T';
import { pickOpened, tapSave, useSaved } from '../session';
import { Aside, type RowAct } from './Aside';
import { tappedOf } from './EventPass';
import { Section } from './Section';
import type { Gone } from './useGone';
import { startWords } from './words';

export type Pick = { event: Event; host: Host; why: string | null };

/** `picks` still has what was hidden just now, so its line stands where it was; `hidden` is all they've hidden. */
export function ForYou({ picks, hidden, gone, now, onHide, onUndo }: { picks: readonly Pick[]; hidden: { events: readonly string[]; hosts: readonly string[] }; gone: readonly Gone[]; now: number; onHide: (g: Omit<Gone, 'at'>) => void; onUndo: (g: Gone) => void }) {
  const lineOf = (p: Pick) => gone.find((g) => g.pick.event.id === p.event.id);
  const rows = picks.filter((p) => lineOf(p) || (!hidden.events.includes(p.event.id) && !hidden.hosts.includes(p.event.hostId)));
  return (
    <Section title="For you this week">
      <View style={styles.list}>
        {rows.map((p) => {
          const g = lineOf(p);
          if (!g) return <PickRow key={p.event.id} {...p} now={now} onHide={(x) => onHide({ ...x, pick: p })} />;
          return (
            <View key={p.event.id} accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.gone}>
              <T quiet style={styles.grow}>
                {g.says}
              </T>
              <Button label="Undo" onPress={() => onUndo(g)} />
            </View>
          );
        })}
      </View>
    </Section>
  );
}

function PickRow({ event: e, host, why, now, onHide }: Pick & { now: number; onHide: (g: { kind: Gone['kind']; id: string; says: string }) => void }) {
  const saved = useSaved(e.id);
  const save = () => tapSave(e.id, !saved, false, tappedOf(e));
  const acts: RowAct[] = [
    { label: saved ? 'Saved' : 'Save', aside: saved ? 'Saved' : 'Save', onPress: save },
    { label: 'Not for me', aside: 'Not\nfor me', onPress: () => onHide({ kind: 'events', id: e.id, says: 'You won’t see this one here' }) },
    { label: `Hide ${host.name}`, onPress: () => onHide({ kind: 'hosts', id: host.id, says: `${host.name} is hidden here` }) },
  ];
  const when = `${startWords(Date.parse(e.startsAt), now)}, ${e.area}`;
  const what = [host.name, formatPrice(e.pricePaise), ageTag(e)].filter(Boolean).join(', ');
  const open = () => {
    pickOpened(e.id);
    router.push(`/event/${e.slug}`);
  };
  return (
    <Aside acts={acts}>
      {({ onLongPress, a11y }) => (
        <View>
          <Pressable
            onPress={open}
            onLongPress={onLongPress}
            accessibilityRole="button"
            accessibilityLabel={[e.title, when, what, why].filter(Boolean).join(', ')}
            {...a11y}
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
            <Photo picture={{ source: (e.poster.source as { uri?: string }).uri ? e.poster.source : null, shape: 'tall', initials: host.initials }} shape="tall" mark={40} style={styles.poster} />
            <View style={styles.grow}>
              <T size="name" line={1.12} numberOfLines={2} style={styles.title}>
                {e.title}
              </T>
              <T size="small" line={1.4} style={styles.when}>
                {when}
              </T>
              <T size="small" line={1.4} quiet>
                {what}
              </T>
              {!!why && (
                <T size="small" line={1.4} ink={palette.lilac}>
                  {why}
                </T>
              )}
            </View>
          </Pressable>
          <Round icon="save" full={saved} color={saved ? palette.lilac : undefined} label={saved ? `Saved, ${e.title}` : `Save ${e.title}`} onPress={save} style={styles.star} />
        </View>
      )}
    </Aside>
  );
}

const styles = StyleSheet.create({
  list: { gap: gap.wide },
  row: { flexDirection: 'row', alignItems: 'center', gap: gap.part },
  poster: { width: 96 },
  grow: { flex: 1 },
  title: { marginRight: 52 }, // the star's room
  when: { marginTop: gap.hair },
  star: { position: 'absolute', right: 0, top: 0 },
  gone: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: gap.part },
  pressed: { opacity: 0.7 },
});
