// Help answers (no board of its own: Slides3 and Slide3's pattern, plan Q6; Galaxy's HelpEditor): Account › Help and
// support's questions, each answer opening under it, saved whole with PUT /galaxy/app-content/help { value, at }.
import type { HelpAnswer } from '@orbit/contract';

import { BLANK, MAX, PROBLEM, VALUE } from '../../../../content';
import { ListEditor } from '../../../../contentEditor';
import { TextArea, TextLine } from '../../../../edit';
import { ListRow } from '../../../../lines';
import { Page } from '../../../../page';

export default function HelpScreen() {
  return (
    <Page web="/app-content" title="Help answers">
      <ListEditor<HelpAnswer>
        k="help"
        title="Help answers"
        sheetTitle="Question"
        add="Add a question"
        empty="None. The app shows nothing here."
        max={MAX.help}
        blank={BLANK.help}
        toValue={VALUE.help}
        problem={PROBLEM.help}
        row={(h) => <ListRow title={h.q || 'No question yet'} sub={h.a} chevron />}
        fields={(h, { set }) => (
          <>
            <TextLine label="Question" value={h.q} onChangeText={(q) => set({ q })} maxLength={80} />
            <TextArea value={h.a} onChangeText={(a) => set({ a })} placeholder="Answer" maxLength={400} minHeight={104} maxHeight={280} />
          </>
        )}
      />
    </Page>
  );
}
