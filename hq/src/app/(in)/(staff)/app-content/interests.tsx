// Interests (no board of its own: Slides3's list, plan Q6; Galaxy's InterestsEditor): the kinds of event offered on
// Account › Interests and Home's one ask, in this order. Every category is listed, shown ones first; a tap shows or hides
// one, a hold moves it. Saved whole with PUT /galaxy/app-content/interests { value, at }, the shown ones in order.
import { flipInterest, type Interest, interestRow, interestRows, interestsStop, VALUE } from '../../../../content';
import { ListEditor } from '../../../../contentEditor';
import { Tick } from '../../../../edit';
import { ListRow } from '../../../../lines';
import { Page } from '../../../../page';

export default function InterestsScreen() {
  return (
    <Page web="/app-content" title="Interests">
      <ListEditor<Interest>
        k="interests"
        title="Interests"
        empty="None."
        toValue={VALUE.interests}
        rowsFrom={interestRows}
        row={(r) => {
          const l = interestRow(r);
          return <ListRow lead={<Tick on={r.shown} />} title={l.title} sub={l.sub} />;
        }}
        tap={flipInterest}
        stop={interestsStop}
      />
    </Page>
  );
}
