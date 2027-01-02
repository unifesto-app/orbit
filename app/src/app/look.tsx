// The look page (APP53 S01): every shared part of the redrawn app on one page, for trying them on a real phone. Only a
// development build opens it: `heyorbit://look`. It's a workbench, never a copy of a screen.
import { Redirect } from 'expo-router';
import { type ReactNode, useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { type Ask, Bar } from '../look/Bar';
import { Button, Round } from '../look/Button';
import { LyingTicket } from '../look/Lying';
import { Page, usePage } from '../look/Page';
import { Panel } from '../look/Panel';
import { Pass } from '../look/Pass';
import { EventPhoto, FadedPhoto, Photo, type Picture } from '../look/Photo';
import { Receipt } from '../look/Receipt';
import { corner, gap, type Hour, text, type TextSize, type Tone, tone } from '../look/sizes';
import { CodeSlip, Stub } from '../look/Stub';
import { T } from '../look/T';
import { type Part as Piece, StubQr, StubRow, Ticket } from '../look/Ticket';
import { qrStub, STUB } from '../look/ticketSums';
import { Track } from '../look/Track';
import { color, font } from '../theme';

// Inside __DEV__, so a store build drops the pictures with the page.
const PICTURES: Record<'white' | 'yellow' | 'bright' | 'dark', Picture> | null = __DEV__
  ? {
      white: { source: require('../../assets/look/white.webp'), shape: 'tall', initials: 'wp' },
      yellow: { source: require('../../assets/look/yellow.webp'), shape: 'tall', initials: 'yp' },
      bright: { source: require('../../assets/look/bright.webp'), shape: 'wide', initials: 'br' },
      dark: { source: require('../../assets/look/dark.webp'), shape: 'wide', initials: 'dk' },
    }
  : null;
const NONE: Picture = { source: null, initials: 'gb' };
const LONG = 'Anantharamakrishnan’s Evening of Improvised Carnatic Music, Poetry and Very Long Introductions';
const DAY = 'Sat 2 Jan, 8 PM';
const PLACE = 'The Courtyard, Jubilee Hills';
const HOURS: Hour[] = ['pearl', 'lilac', 'iris', 'indigo', 'ink'];

export default function Look() {
  return PICTURES ? <Workbench pictures={PICTURES} /> : <Redirect href="/" />;
}

const qr = (on: Tone, size: number): Piece => ({ key: 'qr', height: qrStub(size), body: <StubQr value="THE-LOOK-PAGE-IS-NOT-A-TICKET-00" size={size} line="Lets both of you in" on={on} /> });
const bought = (on: Tone, name: string, end: string): Piece => ({ key: name, height: STUB.bought, body: <StubRow name={name} end={end} on={on} /> });

type Says = 'plain' | 'two' | 'busy' | 'trouble' | 'ask';
const SAYS: Record<Says, string> = { plain: 'One button', two: 'Two buttons', busy: 'On its way', trouble: 'Something’s wrong', ask: 'Are you sure?' };

function Workbench({ pictures: p }: { pictures: NonNullable<typeof PICTURES> }) {
  const { width, inner, left, row } = usePage();
  const [says, setSays] = useState<Says>('plain');
  const [stay, setStay] = useState(false);
  const wide = Math.min(426, inner); // a ticket is never wider
  const all = [p.white, p.yellow, p.bright, p.dark, NONE];
  const reset = () => setSays('plain');
  const ask: Ask = { title: 'Remove With Anya?', line: 'Its 2 events stay saved.', no: { label: 'Keep it', onPress: reset }, yes: { label: 'Remove', onPress: reset } };
  const next = { label: 'Next', onPress: () => setSays('two'), main: true };
  return (
    <Page
      over
      title="The look page"
      titleAt={Math.round(width * 0.75)}
      stay={stay}
      right={<Round icon="save" label="Save" onPress={() => {}} />}
      bar={
        <Bar
          big={says === 'busy' ? 'Saving your photo' : says === 'two' ? 'After Dark' : says === 'trouble' ? 'Can’t reach Orbit' : '₹299'}
          small={says === 'busy' ? undefined : says === 'two' ? 'Stays saved' : '1 ticket'}
          trouble={says === 'trouble' ? 'It’s all kept here' : undefined}
          busy={says === 'busy'}
          ask={says === 'ask' ? ask : undefined}
          acts={says === 'two' ? [{ label: 'Take out', onPress: reset }, { label: 'Lists', onPress: reset, main: true }] : says === 'trouble' ? [{ label: 'Try again', onPress: reset }] : [next]}
        />
      }>
      <EventPhoto picture={p.bright} width={width} top={row + 18} label="A bright photo, whole, its edges running on" />
      <View style={{ paddingHorizontal: left }}>
        <T size="display">The look page</T>
      </View>

      <Part name="The bar: what it says, and riding on the keyboard" inset>
        <View style={styles.row}>
          {(Object.keys(SAYS) as Says[]).map((s) => (
            <Button key={s} label={SAYS[s]} main={s === says} onPress={() => setSays(s)} />
          ))}
        </View>
        <TextInput placeholder="Tap here for the keyboard" placeholderTextColor={color.secondary} accessibilityLabel="A field" style={styles.field} />
        <Button label={stay ? 'No way back: on' : 'No way back: off'} onPress={() => setStay(!stay)} />
      </Part>
      <Part name="Buttons, on every colour" inset>
        {HOURS.map((h) => (
          <View key={h} style={[styles.colour, { backgroundColor: tone[h].fill }]}>
            <T size="big" ink={tone[h].text}>
              {h}
            </T>
            <T ink={tone[h].soft}>The quieter words</T>
            <View style={styles.row}>
              <Button label="Book ₹999" main on={h} onPress={() => {}} />
              <Button label="Save" on={h} onPress={() => {}} />
              <Button label="Off" on={h} disabled onPress={() => {}} />
            </View>
          </View>
        ))}
      </Part>
      <Part name="Words on glass, over a white poster: do they read?" inset>
        <View>
          <Photo picture={p.white} />
          <Panel style={styles.panel}>
            <T size="name">Hear when they post next?</T>
            <T quiet>Punchline Collective, on your phone.</T>
          </Panel>
          <View style={styles.corner}>
            <Round icon="close" label="Close" onPress={() => {}} />
            <Button label="Directions" onPress={() => {}} />
          </View>
        </View>
      </Part>

      <Part name="The Event photo: a white poster, a yellow one, a dark photo, none">
        {[p.white, p.yellow, p.dark, NONE].map((x, i) => (
          <EventPhoto key={i} picture={x} width={width} top={40} label="A trial picture" />
        ))}
      </Part>
      <Part name="Narrower than the page, and over">
        <EventPhoto picture={p.dark} width={Math.round(inner * 0.6)} page={width} top={40} label="A trial picture" />
        <EventPhoto picture={p.yellow} width={Math.round(inner * 0.5)} page={width} left={0} top={40} label="A trial picture" />
        <EventPhoto picture={p.bright} width={width} top={40} over label="A trial picture, without colour" />
      </Part>
      <Part name="Into a pass or a ticket" inset>
        {HOURS.map((h, i) => (
          <Faded key={h} picture={all[i]} on={h} width={inner} />
        ))}
      </Part>
      <Part name="Without colour: is every one of these truly grey?" inset>
        {all.map((x, i) => (
          <Faded key={i} picture={x} on="over" width={inner} />
        ))}
      </Part>
      <Part name="The ticket: the corners, the holes, and does its QR scan?" inset>
        <Ticket picture={p.bright} name="Friday Night Stand-up" when={DAY} place={PLACE} on="indigo" width={wide} parts={[qr('indigo', 168)]} />
        <Ticket picture={p.white} name={LONG} when={DAY} place={PLACE} on="lilac" width={wide} parts={[bought('lilac', 'Early bird', '₹299'), bought('lilac', 'Front row', '₹499')]} />
        <Ticket picture={p.yellow} name="Musi Fest 2027" when={DAY} place={PLACE} on="iris" width={wide} parts={[qr('iris', 200)]} />
        <Ticket picture={NONE} name="Green Box Arena" when={DAY} place="5-a-side, Gachibowli" on="ink" width={wide} tear={256} parts={[qr('ink', 176)]} />
        <Ticket picture={p.yellow} name="Friday Night Stand-up" when={DAY} place={PLACE} on="over" width={wide} tear={276} torn />
        <View style={styles.torn}>
          <Ticket picture={p.dark} name="Friday Night Stand-up" when="Tonight, 8 PM" place={PLACE} on="indigo" width={wide} torn />
          <Stub name="You’re both in" say="7:12 PM" on="lilac" width={wide} />
        </View>
      </Part>
      <Part name="Lying down, and what comes off it" inset>
        <LyingTicket picture={p.bright} name="Friday Night Stand-up" when={DAY} on="indigo" width={wide} parts={[bought('indigo', '2 Early bird', '₹598')]} />
        <LyingTicket picture={p.white} name="Musi Fest 2027" when="Sat 23 Jan, 10 AM" on="iris" width={wide} end={{ big: '3', small: 'tickets' }} />
        <LyingTicket deck picture={p.yellow} name="Late Laughs: year-end open mic" when="Tonight, 9 PM to 11 PM" place={PLACE} on="ink" width={wide} parts={[qr('ink', 200)]} />
        <Receipt
          under={<LyingTicket picture={p.dark} name="Friday Night Stand-up" when={DAY} on="indigo" width={wide} />}
          lines={[{ name: '2 Early bird, ₹299 each', amount: '₹598' }, { name: '20% off, ₹59.80 each', amount: '− ₹119.60' }, { name: 'Booking fee, 3%', amount: '₹14.35' }]}
          total={{ name: 'Total', amount: '₹492.75' }}
          width={wide}
        />
        <CodeSlip code="LAUGH20" onRemove={() => {}} width={wide} />
        <View style={styles.seats}>
          <Stub name="You" say="Your QR" on="indigo" width={wide} />
          <Stub name="An open seat" on={null} act={<Button label="Share" on="indigo" steady onPress={() => {}} />} width={wide} />
          <Stub name="Asha" on="indigo" act={<Button label="Take back" on="indigo" steady onPress={() => {}} />} width={wide} />
        </View>
        <Track steps={['You paid', 'Sent back', 'With your bank']} done={1} />
      </Part>
      <Part name="Photos in their own shapes" inset>
        <View style={styles.row}>
          {all.map((x, i) => (
            <Photo key={i} picture={x} style={styles.cell} />
          ))}
          {all.map((x, i) => (
            <Photo key={`over ${i}`} picture={x} over shape="square" style={styles.cell} />
          ))}
        </View>
      </Part>
      <Part name="A pass, in each hour's colour, with a white poster, a yellow one, a bright photo, a dark one and none" inset>
        {(['pearl', 'lilac', 'iris', 'indigo', 'ink'] as const).map((on, i) => {
          const pictures = PICTURES ? [...Object.values(PICTURES), NONE] : [NONE];
          return (
            <ScrollView key={on} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.torn}>
              {pictures.map((p, k) => (
                <Pass key={k} picture={p} on={on} width={Math.min(width, 378)} height={490} name={k === 2 ? LONG : 'Friday Night Stand-up'} start="Sat 2 Jan, 8 PM" until="to 10 PM" place="The Courtyard, Jubilee Hills" km="6.4 km" by={{ name: 'Punchline Collective' }} note={['Filling fast', '2 seats left', 'Promoted', '21+', 'On now'][(i + k) % 5]} acts={[{ label: 'Book ₹299', main: true, onPress: () => {} }, { label: 'Save', onPress: () => {} }]} />
              ))}
            </ScrollView>
          );
        })}
      </Part>
      <Part name="Text sizes" inset>
        {(Object.keys(text) as TextSize[]).map((s) => (
          <T key={s} size={s}>
            {s} {text[s].size}
          </T>
        ))}
      </Part>
    </Page>
  );
}

function Faded({ picture, on, width }: { picture: Picture; on: Tone; width: number }) {
  return (
    <View style={[styles.faded, { backgroundColor: tone[on].fill }]}>
      <FadedPhoto picture={picture} on={on} width={width} height={200} />
      <T size="name" ink={tone[on].text} style={styles.label}>
        {on}
      </T>
    </View>
  );
}

function Part({ name, inset = false, children }: { name: string; inset?: boolean; children: ReactNode }) {
  const { left } = usePage();
  const side = { paddingHorizontal: left };
  return (
    <View style={styles.part}>
      <T quiet style={side}>
        {name}
      </T>
      <View style={[styles.parts, inset && side]}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  part: { marginTop: gap.section, gap: gap.wide },
  parts: { gap: gap.block },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: gap.row, alignItems: 'flex-start' },
  cell: { width: 104 },
  faded: { borderRadius: corner.ticket, borderCurve: 'continuous', overflow: 'hidden' },
  label: { paddingHorizontal: gap.wide, paddingBottom: gap.wide },
  colour: { borderRadius: corner.ticket, borderCurve: 'continuous', padding: gap.wide, gap: gap.row },
  panel: { position: 'absolute', left: gap.part, right: gap.part, bottom: gap.part, padding: gap.block },
  torn: { gap: 10 },
  seats: { gap: gap.small },
  corner: { position: 'absolute', left: gap.part, top: gap.part, flexDirection: 'row', gap: gap.small },
  field: { minHeight: 52, fontFamily: font.text, fontSize: text.body.size, color: color.text, borderBottomWidth: 1, borderBottomColor: color.border },
});
