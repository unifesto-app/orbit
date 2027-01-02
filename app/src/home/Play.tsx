// Places to play on Home (APP54 S19): on a phone the nearest one large with two under it, three across on a tablet, and as a
// list beside the stack on a wide one, or when nothing's on. Each says what's known of it and no more.
import type { PlaceCard } from '@orbit/contract';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { knownKm, toHost } from '../events';
import { Button } from '../look/Button';
import { Photo, type Picture } from '../look/Photo';
import { gap } from '../look/sizes';
import { T } from '../look/T';
import { needsAccount } from '../session';
import { useLargeText } from '../useLayout';
import { Section } from './Section';
import { type PlacePrice, placeSays, priceAloud } from './sections';

export type PlayAs = 'large' | 'across' | 'list';
const SHOWN = { large: 3, across: 3, list: 4 };

const pictureOf = (p: PlaceCard): Picture => ({ source: p.banner ? { uri: p.banner } : null, shape: 'wide', initials: toHost(p).initials });
const open = (p: PlaceCard) => router.push(`/host/${p.slug}`);
const book = (p: PlaceCard) => needsAccount(() => router.push({ pathname: '/slot/[venue]', params: { venue: p.id, name: p.name } }), { verb: 'hold', name: p.name, photo: p.banner ?? undefined });

export function Play({ places, as, part, now, fresh, width }: { places: readonly PlaceCard[]; as: PlayAs; part: 'tonight' | 'today'; now: number; fresh: boolean; width: number }) {
  const large = useLargeText();
  const says = (p: PlaceCard) => placeSays(p, part, now, fresh, (km) => (knownKm(km) ? km : undefined));
  const shown = places.slice(0, SHOWN[as]);
  const [first, ...rest] = shown;
  if (!first) return null;
  const two = Math.floor((width - gap.row) / 2);
  const three = Math.floor((width - 2 * gap.part) / 3);
  return (
    <Section title={`Play ${part}`}>
      {as === 'large' && (
        <>
          <Lead place={first} says={says(first)} />
          <View style={[styles.pair, large && styles.column, large && styles.apart]}>
            {rest.map((p) => (
              <Small key={p.id} place={p} says={says(p)} width={large ? width : two} />
            ))}
          </View>
        </>
      )}
      {as === 'across' && (
        <View style={styles.across}>
          {shown.map((p) => (
            <Small key={p.id} place={p} says={says(p)} width={three} />
          ))}
        </View>
      )}
      {as === 'list' && (
        <View style={styles.list}>
          {shown.map((p) => (
            <Pressable key={p.id} onPress={() => open(p)} accessibilityRole="button" accessibilityLabel={spoken(p, says(p))} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
              <Photo picture={pictureOf(p)} shape="wide" mark={64} style={styles.thumb} />
              <View style={styles.grow}>
                <Words place={p} says={says(p)} />
              </View>
            </Pressable>
          ))}
        </View>
      )}
      {places.length > shown.length && (
        <View style={styles.all}>
          <Button label={`All ${places.length} places`} onPress={() => router.navigate({ pathname: '/search', params: { when: 'all' } })} />
        </View>
      )}
    </Section>
  );
}
type Says = ReturnType<typeof placeSays>;
const spoken = (p: PlaceCard, s: Says) => [p.name, s.what, s.free, s.price && priceAloud(s.price)].filter(Boolean).join(', ');

function Lead({ place: p, says: s }: { place: PlaceCard; says: Says }) {
  const large = useLargeText();
  return (
    <View>
      <Pressable onPress={() => open(p)} accessibilityRole="button" accessibilityLabel={spoken(p, s)} style={({ pressed }) => pressed && styles.pressed}>
        <Photo picture={pictureOf(p)} shape="wide" mark={110} />
      </Pressable>
      <View style={[styles.lead, large && styles.column]}>
        <View style={!large && styles.grow} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          <T size="big" line={1.1}>
            {p.name}
          </T>
          <T quiet numberOfLines={large ? 3 : 2} style={styles.what}>
            {[s.what, s.free && s.free[0]!.toLowerCase() + s.free.slice(1)].filter(Boolean).join(', ')}
          </T>
          <Price price={s.price} body />
        </View>
        {/* Only a free hour that's known is offered as one to book. */}
        <Button label={s.bookable ? 'Book' : 'See times'} says={`${s.bookable ? 'Book' : 'See times at'} ${p.name}`} onPress={() => book(p)} />
      </View>
    </View>
  );
}

function Small({ place: p, says, width }: { place: PlaceCard; says: Says; width: number }) {
  return (
    <Pressable onPress={() => open(p)} accessibilityRole="button" accessibilityLabel={spoken(p, says)} style={({ pressed }) => [{ width }, pressed && styles.pressed]}>
      <Photo picture={pictureOf(p)} shape="wide" mark={64} style={styles.over} />
      <Words place={p} says={says} />
    </Pressable>
  );
}

function Words({ place: p, says: s }: { place: PlaceCard; says: Says }) {
  return (
    <View>
      <T size="name" numberOfLines={1}>
        {p.name}
      </T>
      <T size="small" line={1.4} quiet numberOfLines={1} style={styles.what}>
        {s.what}
      </T>
      {s.free !== undefined && (
        <T size="small" line={1.4}>
          {s.free}
        </T>
      )}
      <Price price={s.price} />
    </View>
  );
}

function Price({ price, body = false }: { price?: PlacePrice; body?: boolean }) {
  if (price === undefined) return null;
  const size = body ? 'body' : 'small';
  return (
    <View style={[styles.price, body && styles.what]}>
      {price.from && (
        <T size={size} line={1.5} quiet>
          From
        </T>
      )}
      <T strong line={1.2}>
        {price.amount}
      </T>
      {price.hour && (
        <T size={size} line={1.5} quiet>
          an hour
        </T>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  lead: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: gap.part, marginTop: gap.part, marginBottom: gap.far },
  column: { flexDirection: 'column', alignItems: 'flex-start' },
  grow: { flex: 1 },
  what: { marginTop: gap.hair },
  pair: { flexDirection: 'row', alignItems: 'flex-start', gap: gap.row },
  apart: { gap: gap.far },
  across: { flexDirection: 'row', alignItems: 'flex-start', gap: gap.part },
  over: { marginBottom: gap.row },
  list: { gap: gap.wide },
  row: { flexDirection: 'row', alignItems: 'center', gap: gap.part },
  thumb: { width: 128 },
  price: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 5 },
  all: { marginTop: gap.wide, alignItems: 'flex-start' },
  pressed: { opacity: 0.7 },
});
