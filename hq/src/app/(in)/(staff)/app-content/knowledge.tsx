// Knowledge for Ask Orbit (no board of its own: Slides3 and Slide3's pattern, plan Q6; Galaxy's KnowledgeEditor): what
// the assistant knows beyond Help answers, saved whole with PUT /galaxy/app-content/knowledge { value, at }. Never sent
// to phones, but anyone can get it back by asking Orbit.
import type { Knowledge } from '@orbit/contract';

import { BLANK, MAX, PROBLEM, VALUE } from '../../../../content';
import { ListEditor } from '../../../../contentEditor';
import { TextArea, TextLine } from '../../../../edit';
import { ListRow } from '../../../../lines';
import { Page } from '../../../../page';

export default function KnowledgeScreen() {
  return (
    <Page web="/app-content" title="Knowledge">
      <ListEditor<Knowledge>
        k="knowledge"
        title="Knowledge"
        sheetTitle="Entry"
        add="Add an entry"
        empty="None. Ask Orbit knows only the Help answers and what’s on Orbit."
        max={MAX.knowledge}
        blank={BLANK.knowledge}
        toValue={VALUE.knowledge}
        problem={PROBLEM.knowledge}
        row={(e) => <ListRow title={e.title || 'No title yet'} sub={e.body} chevron />}
        fields={(e, { set }) => (
          <>
            <TextLine label="Title" value={e.title} onChangeText={(title) => set({ title })} maxLength={80} />
            <TextArea value={e.body} onChangeText={(body) => set({ body })} placeholder="What it should know" maxLength={2000} minHeight={104} maxHeight={280} />
          </>
        )}
      />
    </Page>
  );
}
