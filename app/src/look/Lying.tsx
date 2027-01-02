// The ticket lying down (APP53 S08): its photo small at the left, its name and day beside it. It has stubs under it as the
// standing one has, or `end`, a stub at its right saying how many. `deck` is the taller one Home opens, with its place too.
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { Photo, type Picture } from './Photo';
import { corner, gap, grownBy, type Tone, tone } from './sizes';
import { T } from './T';
import { deckHeight, endWidth, HEAD, ticketCorner } from './ticketSums';
import { type Part, Sheet, Tear } from './Ticket';

export function LyingTicket({ picture, name, when, place, on, width, deck = false, end, height = HEAD.lying, parts, torn, ground, label }: {
  picture: Picture;
  name: string;
  when: string;
  place?: string;
  on: Tone;
  width: number;
  deck?: boolean;
  end?: { big: string; small?: string }; // one word alone is smaller, and has more room: "See all"
  height?: number; // with `end` only: 72 in Home's deck, 84 in Tickets
  parts?: readonly Part[];
  torn?: boolean;
  ground?: string;
  label?: string;
}) {
  const c = tone[on];
  const grown = grownBy(useWindowDimensions().fontScale);
  const stub = endWidth(grown) + (end && end.small === undefined ? gap.part : 0);
  const words = (
    <View style={[styles.top, deck && styles.deck, end && { paddingRight: stub + 14 }]}>
      <Photo picture={picture} shape="wide" over={on === 'over'} round={deck ? corner.deck : corner.lying} mark={deck ? 34 : 21} style={deck ? styles.photoDeck : styles.photo} />
      <View style={styles.words}>
        <T size="name" line={deck ? 1.12 : 1.15} ink={c.text} numberOfLines={deck ? 2 : 1}>
          {name}
        </T>
        <T line={deck ? 1.25 : 1.3} ink={deck ? c.text : c.soft} numberOfLines={1} style={deck ? styles.whenDeck : styles.when}>
          {when}
        </T>
        {deck && place !== undefined && (
          <T size="small" line={1.3} ink={c.soft} numberOfLines={1} style={styles.place}>
            {place}
          </T>
        )}
      </View>
      {end && (
        <View style={[styles.end, { width: stub }]}>
          <T size={end.small === undefined ? 'body' : 'big'} strong line={1} ink={c.text}>
            {end.big}
          </T>
          {end.small !== undefined && (
            <T size="small" line={1.2} ink={c.soft} numberOfLines={1}>
              {end.small}
            </T>
          )}
        </View>
      )}
    </View>
  );
  if (end)
    return (
      <View accessible={label !== undefined} accessibilityLabel={label} style={[styles.sheet, { width, height, backgroundColor: c.fill, borderRadius: ticketCorner(height, 40) }]}>
        {words}
        <Tear down at={width - stub} length={height} inset={14} ground={ground} />
      </View>
    );
  return (
    <Sheet on={on} width={width} top={deck ? deckHeight(grown) : HEAD.lying} parts={parts} torn={torn} ground={ground} label={label}>
      {words}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  sheet: { overflow: 'hidden', borderCurve: 'continuous' },
  top: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 14, paddingLeft: gap.part, paddingRight: 22 },
  deck: { gap: gap.part, paddingLeft: 18 },
  photo: { width: 60 },
  photoDeck: { width: 96 },
  words: { flex: 1 },
  when: { marginTop: 2 },
  whenDeck: { marginTop: 4 },
  place: { marginTop: 1 },
  end: { position: 'absolute', right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', gap: 2 },
});
