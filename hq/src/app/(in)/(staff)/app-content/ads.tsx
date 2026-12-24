// Ad strips (no board: Slides3 and Slide3's pattern, plan Q6; Galaxy's AdsEditor): Orbit's own offers, three lines of
// words or an uploaded 4.5:1 image, where each shows and when, saved whole with PUT /galaxy/app-content/ads
// { value, at }. Stored colours keep their old names and draw as Ink and Indigo, as in the app.
import { AD_COLOURS, AD_PLACES, type Ad, type AdPlace } from '@orbit/contract';
import { Pill } from '@orbit/mobile/parts';
import { font } from '@orbit/mobile/theme';
import { palette } from '@orbit/tokens';
import { StyleSheet, Text, View } from 'react-native';

import { adRow, BLANK, MAX, PROBLEM, togglePlace, VALUE } from '../../../../content';
import { flush, ImageBox, ListEditor, Tile, TimeLines } from '../../../../contentEditor';
import { Chips, TextLine, TickLine } from '../../../../edit';
import { Group, ListRow } from '../../../../lines';
import { Page } from '../../../../page';

const FILL: Record<string, string> = { forest: palette.ink, moss: palette.indigo };
const COLOURS = Object.entries(AD_COLOURS).map(([key, label]) => ({ key, label }));
const PLACES = Object.entries(AD_PLACES) as [AdPlace, string][];

export default function AdsScreen() {
  return (
    <Page web="/app-content" title="Ad strips">
      <ListEditor<Ad>
        k="ads"
        title="Ad strips"
        sheetTitle="Ad strip"
        add="Add an ad strip"
        empty="None. The app shows nothing here."
        max={MAX.ads}
        blank={BLANK.ads}
        toValue={VALUE.ads}
        problem={PROBLEM.ads}
        row={(a) => {
          const r = adRow(a, Date.now());
          return <ListRow lead={<Tile image={a.image} fill={FILL[a.colour]} />} title={r.title} sub={r.sub} chevron />;
        }}
        fields={(a, { set, pick, uploading, imageError }) => (
          <>
            <ImageBox
              shape="strip"
              image={a.image}
              fill={FILL[a.colour]}
              inside={
                <View style={s.words}>
                  <Text style={s.small} numberOfLines={1}>
                    {a.kicker || 'Kicker'}
                  </Text>
                  <Text style={s.title} numberOfLines={1}>
                    {a.title || 'Title'}
                  </Text>
                  <Text style={s.small} numberOfLines={1}>
                    {a.line || 'Line'}
                  </Text>
                </View>
              }
              onPick={() => pick('strip', (img) => ({ image: img.url }))}
              uploading={uploading}
              error={imageError}
              extra={!!a.image && !uploading && <Pill label="Use words" onPress={() => set({ image: undefined })} />}
            />
            {!a.image && <TextLine label="Kicker" value={a.kicker ?? ''} onChangeText={(kicker) => set({ kicker })} maxLength={20} />}
            <TextLine label="Title" value={a.title} onChangeText={(title) => set({ title })} maxLength={24} placeholder={a.image ? 'Read aloud' : undefined} />
            {!a.image && <TextLine label="Line" value={a.line ?? ''} onChangeText={(line) => set({ line })} maxLength={32} />}
            <Chips wrap options={COLOURS} value={a.colour} onChange={(colour) => set({ colour: colour as Ad['colour'] })} spoken="Colour" />
            <TextLine label="Opens" value={a.href ?? ''} onChangeText={(href) => set({ href })} maxLength={100} placeholder="/search, /event/…" autoCapitalize="none" autoCorrect={false} />
            <Group style={flush}>
              {PLACES.map(([p, label]) => (
                <TickLine key={p} label={label} on={a.places.includes(p)} onPress={() => set({ places: togglePlace(a.places, p) })} />
              ))}
            </Group>
            <TimeLines item={a} set={set} />
          </>
        )}
      />
    </Page>
  );
}

const s = StyleSheet.create({
  words: { flex: 1, justifyContent: 'center', paddingHorizontal: 16, gap: 1 },
  small: { fontFamily: font.text, fontSize: 11, lineHeight: 14, color: palette.stone },
  title: { fontFamily: font.title, fontSize: 15, lineHeight: 18, color: palette.stone },
});
