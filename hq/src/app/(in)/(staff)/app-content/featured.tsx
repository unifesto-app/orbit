// Featured slides (Slides3, with Slide3's sheet; Galaxy's FeaturedEditor): Home's carousel, in this order, saved whole
// with PUT /galaxy/app-content/featured { value, at }. A slide is a pick (an event's or host's link, drawn with its own
// 4:3 picture) or Orbit's own image slide (a 4:3 upload, its label, an optional button and where it opens).
import { SLIDE_KINDS, type Slide } from '@orbit/contract';

import { BLANK, MAX, PROBLEM, slideRow, VALUE } from '../../../../content';
import { ImageBox, ListEditor, Tile, TimeLines } from '../../../../contentEditor';
import { Chips, TextLine } from '../../../../edit';
import { ListRow } from '../../../../lines';
import { Page } from '../../../../page';

const KINDS = Object.entries(SLIDE_KINDS).map(([key, label]) => ({ key, label }));

export default function FeaturedScreen() {
  return (
    <Page web="/app-content" title="Featured slides">
      <ListEditor<Slide>
        k="featured"
        title="Featured slides"
        sheetTitle="Slide"
        add="Add a slide"
        empty="None. The carousel picks all its slides itself."
        max={MAX.featured}
        blank={BLANK.featured}
        toValue={VALUE.featured}
        problem={PROBLEM.featured}
        row={(sl) => {
          const r = slideRow(sl, Date.now());
          return <ListRow lead={<Tile image={sl.kind === 'image' ? sl.image : undefined} fill={sl.kind === 'image' ? sl.edge : undefined} />} title={r.title} sub={r.sub} chevron />;
        }}
        fields={(sl, { set, pick, uploading, imageError }) => (
          <>
            {sl.kind === 'image' && (
              <ImageBox shape="wide" image={sl.image} fill={sl.edge} onPick={() => pick('wide', (img) => ({ image: img.url, edge: img.edge }))} uploading={uploading} error={imageError} />
            )}
            <Chips wrap options={KINDS} value={sl.kind} onChange={(kind) => set({ kind: kind as Slide['kind'] })} spoken="Kind" />
            {sl.kind === 'pick' ? (
              <TextLine label="Link" value={sl.href ?? ''} onChangeText={(href) => set({ href })} maxLength={100} placeholder="/event/… or /host/…" autoCapitalize="none" autoCorrect={false} />
            ) : (
              <>
                <TextLine label="Label" value={sl.label ?? ''} onChangeText={(label) => set({ label })} maxLength={80} placeholder="Read aloud" />
                <TextLine label="Button" value={sl.action ?? ''} onChangeText={(action) => set({ action })} maxLength={16} placeholder="Open" />
                <TextLine label="Link" value={sl.href ?? ''} onChangeText={(href) => set({ href })} maxLength={100} placeholder="/search, /event/…" autoCapitalize="none" autoCorrect={false} />
              </>
            )}
            <TimeLines item={sl} set={set} />
          </>
        )}
      />
    </Page>
  );
}
