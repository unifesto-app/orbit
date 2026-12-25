// What Account › Saved and a list's screen are made of (Saved events and lists doc): saved event rows as Home's and
// Search's, words only with the star, whose sheet has its lists and Remove from saved (owner, 24 Dec 2026; they had a ⋯
// for the same until then); and Past, folded, its rows with the ⋯, as a past event has no star.
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';

import { Columns } from '../columns';
import { Icon } from '../icons';
import { type Event, toHost } from '../events';
import { EventRow, type MenuAction } from '../rows';
import { addToList, removeSaves, tickList } from '../session';
import { color, figures, font, space } from '../theme';
import { Pill } from './kit';
import { columnWidth } from './rules';
import type { List } from './saves';
import { cardOf } from './seen';

// The host of a saved event, from the card the API sent with it (only events with a card are drawn).
const hostOf = (e: Event) => toHost(cardOf(e.id)!.host);

// A past row's ⋯. On a list's screen it can also take the event out of that list, leaving it saved.
function menuFor(e: Event, list?: List): MenuAction[] {
  const actions: MenuAction[] = [{ label: 'Add to a list', icon: 'listPlus', onPress: () => addToList(e.id) }];
  if (list) actions.push({ label: 'Take out of this list', icon: 'takeOut', onPress: () => void tickList(list.id, e.id, false) });
  actions.push({ label: 'Remove from saved', icon: 'trash', onPress: () => removeSaves([e.id]) });
  return actions;
}

export function SavedRows({ events }: { events: readonly Event[] }) {
  const { width } = useWindowDimensions();
  return (
    <View style={styles.rows}>
      <Columns width={columnWidth(width)} across={1} row={20} ruled>
        {events.map((e) => (
          <EventRow key={e.id} event={e} host={hostOf(e)} now={Date.now()} found bare kicker={hostOf(e).name} />
        ))}
      </Columns>
    </View>
  );
}

// Past saves stay, folded, until removed (doc, decision 10): each row's ⋯ removes it, and in All saved Remove all past
// clears them all, with Undo.
export function PastFold({ events, list }: { events: readonly Event[]; list?: List }) {
  const [open, setOpen] = useState(false);
  if (events.length === 0) return null;
  return (
    <>
      <Pressable
        onPress={() => setOpen(!open)}
        accessibilityRole="button"
        accessibilityLabel={`Past, ${events.length}`}
        accessibilityState={{ expanded: open }}
        style={styles.fold}>
        <Text style={styles.h2}>Past</Text>
        <Text style={styles.count}>{events.length}</Text>
        <Icon name={open ? 'chevronDown' : 'chevron'} size={14} color={color.secondary} />
      </Pressable>
      {open && events.map((e) => <EventRow key={e.id} event={e} host={hostOf(e)} now={Date.now()} past menu={menuFor(e, list)} />)}
      {open && !list && <Pill label="Remove all past" size="wide" dark muted onPress={() => removeSaves(events.map((e) => e.id))} />}
    </>
  );
}

const styles = StyleSheet.create({
  rows: { marginHorizontal: 20 },
  // Section's heading (src/rows.tsx), pressable, with its count and a caret.
  fold: { minHeight: 44, marginTop: space.big, marginHorizontal: 20, flexDirection: 'row', alignItems: 'center', gap: space.small },
  h2: { fontFamily: font.headline, fontSize: 20, lineHeight: 26, color: color.text },
  count: { ...figures, fontSize: 15, color: color.secondary },
});
