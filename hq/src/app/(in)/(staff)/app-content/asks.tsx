// Ask Orbit chips (no board of its own: Slides3 and Slide3's pattern, plan Q6; Galaxy's AsksEditor): the chips on the
// chat's welcome and on Search, plain text, saved whole with PUT /galaxy/app-content/asks { value, at }.
import { BLANK, type Chip, chipRows, MAX, PROBLEM, VALUE } from '../../../../content';
import { ListEditor } from '../../../../contentEditor';
import { TextLine } from '../../../../edit';
import { ListRow } from '../../../../lines';
import { Page } from '../../../../page';

export default function AsksScreen() {
  return (
    <Page web="/app-content" title="Ask Orbit chips">
      <ListEditor<Chip>
        k="asks"
        title="Ask Orbit chips"
        sheetTitle="Chip"
        add="Add a chip"
        empty="None. The app shows nothing here."
        max={MAX.asks}
        blank={BLANK.asks}
        toValue={VALUE.asks}
        problem={PROBLEM.asks}
        rowsFrom={chipRows}
        row={(c) => <ListRow title={c.text || 'No words yet'} chevron />}
        fields={(c, { set }) => <TextLine label="Ask" value={c.text} onChangeText={(text) => set({ text })} maxLength={40} />}
      />
    </Page>
  );
}
