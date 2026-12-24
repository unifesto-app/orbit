// Promoted (no board: Slides3 and Slide3's pattern, plan Q6; Galaxy's PromotedEditor): events marked Promoted, by
// their link, each with optional times, saved whole with PUT /galaxy/app-content/promoted { value, at }, as Promote on
// an event saves it (events.ts promoteBody, through content.ts's path and at).
import type { Promotion } from '@orbit/contract';

import { BLANK, MAX, PROBLEM, promotedRow, VALUE } from '../../../../content';
import { ListEditor, TimeLines } from '../../../../contentEditor';
import { TextLine } from '../../../../edit';
import { ListRow } from '../../../../lines';
import { Page } from '../../../../page';

export default function PromotedScreen() {
  return (
    <Page web="/app-content" title="Promoted">
      <ListEditor<Promotion>
        k="promoted"
        title="Promoted"
        sheetTitle="Event"
        add="Add an event"
        empty="None. The app shows nothing here."
        max={MAX.promoted}
        blank={BLANK.promoted}
        toValue={VALUE.promoted}
        problem={PROBLEM.promoted}
        row={(p) => {
          const r = promotedRow(p, Date.now());
          return <ListRow title={r.title} sub={r.sub} chevron />;
        }}
        fields={(p, { set }) => (
          <>
            <TextLine label="Event" value={p.href} onChangeText={(href) => set({ href })} maxLength={100} placeholder="/event/…" autoCapitalize="none" autoCorrect={false} />
            <TimeLines item={p} set={set} />
          </>
        )}
      />
    </Page>
  );
}
