// What the host asks (EVENT18), one under another: at checkout (src/app/book/[slug].tsx) and on the ticket's Edit sheet
// (src/app/answers/[id].tsx). A short answer is a field; Pick one and Yes or no are chips, where a tap on the picked one
// clears it. One that can be left says Optional. `typed` is everything answered so far (src/booking.ts answerTo). It sits
// straight in the page's scroll view, as the name fields do.
import { ANSWER_MAX, type Answer } from '@orbit/contract';
import type { ComponentRef, RefObject } from 'react';
import { type ScrollView, StyleSheet, Text, View } from 'react-native';

import { Field } from './account/kit';
import { type Asked, answerSaid, answerTo, choicesOf, withAnswer } from './booking';
import { useFieldInView } from './nameFields';
import { Chip } from './pickers';
import { color, font, space } from './theme';

export function QuestionFields({ asked, typed, onChange, scroll }: {
  asked: readonly Asked[];
  typed: readonly Answer[];
  onChange: (typed: Answer[]) => void;
  scroll: RefObject<ComponentRef<typeof ScrollView> | null>;
}) {
  const { block, row, focus, blur } = useFieldInView(scroll);
  return (
    <View style={styles.list} onLayout={block}>
      {asked.map((q, i) => {
        const answer = answerTo(q, typed);
        const choices = choicesOf(q);
        const set = (to: string) => onChange(withAnswer(typed, q, to));
        return (
          <View key={q.id} style={styles.one} onLayout={(e) => row(i, e)}>
            <View>
              <Text style={styles.ask}>{q.ask}</Text>
              {choices && !q.must && <Text style={styles.quiet}>Optional</Text>}
            </View>
            {choices ? (
              <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel={q.ask}>
                {choices.map((c) => (
                  <Chip key={c} radio hint={q.ask} label={answerSaid(c)} picked={c === answer} onPress={() => set(c === answer ? '' : c)} />
                ))}
              </View>
            ) : (
              <Field
                label=""
                accessibilityLabel={q.ask}
                value={answer}
                onChangeText={set}
                maxLength={ANSWER_MAX}
                placeholder={q.must ? undefined : 'Optional'}
                autoComplete="off"
                returnKeyType="done"
                onFocus={() => focus(i)}
                onBlur={() => blur(i)}
              />
            )}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 28 },
  one: { gap: 12 },
  ask: { fontFamily: font.title, fontSize: 17, lineHeight: 22, color: color.text },
  quiet: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.small },
});
