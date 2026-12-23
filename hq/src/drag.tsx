// A list put in order by hand, as EventPeople3 and Slides3 draw it ("hold a row to move it"): hold a row, drag it up or
// down, and the rest make room; let go and the new order is the screen's to save. React Native's PanResponder, no new
// module. With VoiceOver or TalkBack, each row has Move up and Move down. The moves are lists.ts's (move, slotOf).
import { type ReactElement, useRef, useState } from 'react';
import { Animated, type LayoutChangeEvent, PanResponder, Pressable, StyleSheet, View } from 'react-native';

import { move, slotOf } from './lists';

const GAP = 20; // between rows, as every list

/**
 * `row` draws a row without its own onPress (ListRow with no onPress); a tap calls `onOpen`. `onChange` gets the new
 * order once a row is let go somewhere new. `onHold` says when a row is held, so the page turns its scroll off
 * (`scrollEnabled`) until it's let go.
 * ponytail: rows are taken as one height (the first row's); measure each row if a list mixes heights.
 */
export function DragList<T>({
  items,
  keyOf,
  row,
  onChange,
  onOpen,
  onHold,
}: {
  items: readonly T[];
  keyOf: (item: T) => string;
  row: (item: T) => ReactElement;
  onChange: (next: T[]) => void;
  onOpen?: (item: T) => void;
  onHold?: (held: boolean) => void;
}) {
  const [held, setHeldState] = useState<{ from: number; to: number } | null>(null);
  const [dy] = useState(() => new Animated.Value(0));
  const step = useRef(0);
  const heldNow = useRef(held); // the held row as of now, ahead of the render
  const panning = useRef(false); // a held row being dragged
  const setHeld = (h: typeof held) => {
    heldNow.current = h;
    setHeldState(h);
  };
  const live = useRef({ items, onChange, onHold, setHeld });
  live.current = { items, onChange, onHold, setHeld };

  const [pan] = useState(() => {
    const end = () => {
      const { items: xs, onChange: change, onHold: hold, setHeld: set } = live.current;
      const h = heldNow.current;
      panning.current = false;
      if (h && h.to !== h.from) change(move(xs, h.from, h.to));
      dy.setValue(0);
      set(null);
      hold?.(false);
    };
    return PanResponder.create({
      onMoveShouldSetPanResponderCapture: () => heldNow.current !== null,
      onPanResponderGrant: () => {
        panning.current = true;
      },
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_, g) => {
        const h = heldNow.current;
        if (!h) return;
        dy.setValue(g.dy);
        const to = slotOf(h.from, g.dy, step.current, live.current.items.length);
        if (to !== h.to) live.current.setHeld({ from: h.from, to });
      },
      onPanResponderRelease: end,
      onPanResponderTerminate: end,
    });
  });

  const hold = (i: number) => {
    setHeld({ from: i, to: i });
    onHold?.(true);
  };
  // A row held and let go without a drag: nothing moved, the page scrolls again. (A drag ends the row's press too, as
  // the list takes the touch; that one ends in the PanResponder.)
  const letGo = () => {
    if (!heldNow.current || panning.current) return;
    setHeld(null);
    onHold?.(false);
  };
  const measure = (e: LayoutChangeEvent) => {
    step.current = e.nativeEvent.layout.height + GAP;
  };

  const order = held ? move(items, held.from, held.to) : [...items];
  return (
    <View style={s.list} {...pan.panHandlers}>
      {order.map((item, i) => {
        const at = items.indexOf(item);
        const lifted = held !== null && at === held.from;
        return (
          <Animated.View
            key={keyOf(item)}
            onLayout={i === 0 ? measure : undefined}
            style={lifted && [s.lifted, { transform: [{ translateY: Animated.subtract(dy, (held.to - held.from) * step.current) }, { scale: 1.02 }] }]}
          >
            <Pressable
              onPress={onOpen && (() => onOpen(item))}
              onLongPress={() => hold(i)}
              onPressOut={letGo}
              delayLongPress={300}
              accessibilityRole={onOpen ? 'button' : undefined}
              accessibilityHint="Hold and drag to move"
              accessibilityActions={[
                { name: 'up', label: 'Move up' },
                { name: 'down', label: 'Move down' },
              ]}
              onAccessibilityAction={(e) => {
                const to = e.nativeEvent.actionName === 'up' ? i - 1 : i + 1;
                if (to >= 0 && to < items.length) onChange(move(items, i, to));
              }}
              style={({ pressed }) => pressed && !held && s.pressed}
            >
              {row(item)}
            </Pressable>
          </Animated.View>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  list: { gap: GAP },
  lifted: { zIndex: 1, opacity: 0.92 },
  pressed: { opacity: 0.7 },
});
