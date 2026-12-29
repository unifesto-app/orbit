// A name for each person on a fest booking but the booker (APP18): at checkout (src/app/book/[slug].tsx) and on the ticket's
// Edit sheet (src/app/names/[id].tsx), which can also remove one. Next goes to the next field, and the focused one is
// scrolled to the top, clear of the keyboard and of a bar floating over it. It sits straight in the page's scroll view.
// `team`: the one field is a hackathon team's name instead (APP23).
import { MAX_NAME, TEAM_NAME_MAX } from '@orbit/contract';
import { type ComponentRef, type RefObject, useCallback, useEffect, useRef } from 'react';
import { Keyboard, type LayoutChangeEvent, type ScrollView, StyleSheet, type TextInput, View } from 'react-native';

import { Field, Pill } from './account/kit';
import { space } from './theme';

/** Keeps the field typed in at the top of its page, clear of the keyboard and the bar: `block` is the fields' own layout,
 * `row` each one's inside it. */
export function useFieldInView(scroll: RefObject<ComponentRef<typeof ScrollView> | null>) {
  const top = useRef(0); // the block's, in the page
  const tops = useRef<number[]>([]); // each field's, in the block
  const at = useRef<number | null>(null); // the field typed in
  const show = useCallback(() => {
    if (at.current !== null) scroll.current?.scrollTo({ y: Math.max(top.current + (tops.current[at.current] ?? 0) - space.small, 0) });
  }, [scroll]);
  // Again once the keyboard is up: only then is there room to scroll the last ones.
  useEffect(() => {
    const sub = Keyboard.addListener('keyboardDidShow', show);
    return () => sub.remove();
  }, [show]);
  return {
    block: (e: LayoutChangeEvent) => {
      top.current = e.nativeEvent.layout.y;
    },
    row: (i: number, e: LayoutChangeEvent) => {
      tops.current[i] = e.nativeEvent.layout.y;
    },
    focus: (i: number) => {
      at.current = i;
      show();
    },
    blur: (i: number) => {
      if (at.current === i) at.current = null;
    },
  };
}

export function NameFields({ names, onChange, onRemove, scroll, team = false }: {
  names: readonly string[];
  onChange: (i: number, name: string) => void;
  onRemove?: (i: number) => void;
  scroll: RefObject<ComponentRef<typeof ScrollView> | null>;
  team?: boolean;
}) {
  const inputs = useRef<(ComponentRef<typeof TextInput> | null)[]>([]);
  const { block, row, focus, blur } = useFieldInView(scroll);
  return (
    <View style={styles.fields} onLayout={block}>
      {names.map((name, i) => {
        const last = i === names.length - 1;
        return (
          <View key={i} style={styles.row} onLayout={(e) => row(i, e)}>
            <View style={styles.grow}>
              <Field
                ref={(el) => {
                  inputs.current[i] = el;
                }}
                label={team ? 'Team name' : `Person ${i + 2}`}
                accessibilityLabel={team ? 'Team name' : `Name of person ${i + 2}`}
                value={name}
                onChangeText={(text) => onChange(i, text)}
                maxLength={team ? TEAM_NAME_MAX : MAX_NAME}
                autoCapitalize="words"
                autoCorrect={false}
                autoComplete="off"
                returnKeyType={last ? 'done' : 'next'}
                submitBehavior={last ? 'blurAndSubmit' : 'submit'}
                onSubmitEditing={last ? undefined : () => inputs.current[i + 1]?.focus()}
                onFocus={() => focus(i)}
                onBlur={() => blur(i)}
              />
            </View>
            {onRemove && (
              <View style={styles.remove}>
                <Pill label="Remove" size="small" onPress={() => onRemove(i)} accessibilityLabel={`Remove ${name.trim() || `person ${i + 2}`}`} />
              </View>
            )}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  fields: { gap: 16 },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: 12 },
  grow: { flex: 1, minWidth: 0 },
  remove: { height: 44, justifyContent: 'center' }, // the field's height, beside it
});
