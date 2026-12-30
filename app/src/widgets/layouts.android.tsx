// The widgets on Android, drawn with Glance: the phone's own font, and what each function may use as layouts.tsx says.
// The next ticket is three widgets, 2 x 2, 4 x 2 and 2 x 1, as a layout can't tell its size. Glance knows only a few
// modifiers (expo-widgets' ExpoWidgetEmittableTree.kt) and skips the rest: no weights, so words at the foot sit in a
// second layer over the first, and no gradient, so words on a picture have a flat band behind them.
import { Box, Column, Image, Row, Spacer, Text } from '@expo/ui/jetpack-compose';
import { background, cornerRadius, fillMaxHeight, fillMaxSize, fillMaxWidth, height, openURL, padding, paddingAll, size, width } from '@expo/ui/jetpack-compose/modifiers';

import type { TicketProps, WeekProps } from './layouts';

export type { LockProps, TicketProps, WeekProps } from './layouts';

export const ticketLayout = ({ look, card }: TicketProps) => {
  'widget';
  const bold = (text: string, sp: number, color: string, lines = 2) => <Text color={color} maxLines={lines} style={{ fontSize: sp, fontWeight: 'bold' }}>{text}</Text>;
  const word = (text: string, color: string) => <Text color={color} maxLines={2} style={{ fontSize: 13 }}>{text}</Text>;
  const root = (ground: string, to: string) => [fillMaxSize(), background(ground), cornerRadius(28), openURL(to)];
  const button = (text: string, fill: string) => (
    <Box contentAlignment="center" modifiers={[fillMaxWidth(), height(36), background(fill), cornerRadius(18)]}>
      {bold(text, 14, look.text, 1)}
    </Box>
  );
  if (!card) {
    return (
      <Column modifiers={[...root(look.ground, 'heyorbit://'), paddingAll(16)]}>
        <Spacer modifiers={[size(72, 34), background(look.bar), cornerRadius(17)]} />
        <Spacer modifiers={[height(10)]} />
        <Spacer modifiers={[size(100, 12), background(look.bar), cornerRadius(6)]} />
      </Column>
    );
  }
  if (card.is === 'plan' && !card.also) {
    return (
      <Box modifiers={root(look.ground, card.link)}>
        {card.photo ? <Image source={{ uri: card.photo }} contentScale="crop" contentDescription={null} modifiers={[fillMaxSize()]} /> : null}
        <Column verticalAlignment="bottom" modifiers={[fillMaxSize()]}>
          <Column modifiers={[fillMaxWidth(), ...(card.photo ? [background(look.shade)] : []), padding(16, 12, 16, 16)]}>
            {bold(card.title, 17, look.text)}
            <Spacer modifiers={[height(3)]} />
            {bold(card.when, 14, look.text, 1)}
          </Column>
        </Column>
      </Box>
    );
  }
  const paper = card.is === 'plan' || (card.is === 'note' && !!card.paper);
  const ink = paper ? look.ink : look.text;
  const dim = paper ? look.inkDim : look.dim;
  const label = card.is === 'none' ? 'Explore' : card.is === 'note' ? card.button : undefined;
  return (
    <Box modifiers={[...root(paper ? look.paper : look.ground, card.link), paddingAll(16)]}>
      {card.is === 'none' ? (
        <Column modifiers={[fillMaxSize()]}>
          {card.n ? bold(card.n, 44, ink, 1) : bold(card.line, 18, ink, 3)}
          {card.n ? word(card.line, dim) : null}
        </Column>
      ) : (
        <Column modifiers={[fillMaxSize()]}>
          {bold(card.title, 17, ink)}
          <Spacer modifiers={[height(3)]} />
          {card.is === 'note' ? word(card.line, dim) : bold(card.when, 13, dim, 1)}
          {card.is === 'note' && card.when ? <Spacer modifiers={[height(8)]} /> : null}
          {card.is === 'note' && card.when ? bold(card.when, 15, ink) : null}
        </Column>
      )}
      <Column verticalAlignment="bottom" modifiers={[fillMaxSize()]}>
        {card.is === 'plan' && card.also ? bold(card.also.title, 16, ink) : null}
        {card.is === 'plan' && card.also ? bold(card.also.when, 13, dim, 1) : null}
        {label ? button(label, paper ? look.inkFill : look.fill) : null}
      </Column>
    </Box>
  );
};

export const ticketWide = ({ look, card }: TicketProps) => {
  'widget';
  const bold = (text: string, sp: number, color: string, lines = 2) => <Text color={color} maxLines={lines} style={{ fontSize: sp, fontWeight: 'bold' }}>{text}</Text>;
  const word = (text: string, color: string, sp = 13) => <Text color={color} maxLines={2} style={{ fontSize: sp }}>{text}</Text>;
  const root = (ground: string, to: string) => [fillMaxSize(), background(ground), cornerRadius(28), openURL(to)];
  if (!card) {
    return (
      <Column modifiers={[...root(look.ground, 'heyorbit://'), paddingAll(16)]}>
        <Spacer modifiers={[size(160, 34), background(look.bar), cornerRadius(17)]} />
        <Spacer modifiers={[height(10)]} />
        <Spacer modifiers={[size(120, 12), background(look.bar), cornerRadius(6)]} />
      </Column>
    );
  }
  if (card.is === 'plan') {
    return (
      <Box modifiers={root(look.paper, card.link)}>
        <Row modifiers={[fillMaxSize()]}>
          {card.photo ? <Image source={{ uri: card.photo }} contentScale="crop" contentDescription={null} modifiers={[width(122), fillMaxHeight()]} /> : null}
          <Box modifiers={[fillMaxSize(), padding(14, 16, card.n ? 76 : 14, 16)]}>
            <Column modifiers={[fillMaxSize()]}>
              {bold(card.title, 19, look.ink)}
              <Spacer modifiers={[height(4)]} />
              {card.place ? word(card.place, look.inkDim) : null}
            </Column>
            <Column verticalAlignment="bottom" modifiers={[fillMaxSize()]}>
              {bold(card.when, 16, look.ink, 1)}
              {card.till ? word(card.till, look.inkDim) : null}
            </Column>
          </Box>
        </Row>
        {card.n ? (
          <Row horizontalAlignment="end" verticalAlignment="center" modifiers={[fillMaxSize()]}>
            <Spacer modifiers={[width(1), height(120), background(look.tear)]} />
            <Column horizontalAlignment="center" modifiers={[width(66)]}>
              {bold(String(card.n), 36, look.ink, 1)}
              {word(card.of ?? '', look.inkDim, 12)}
            </Column>
          </Row>
        ) : null}
      </Box>
    );
  }
  const paper = card.is === 'note' && !!card.paper;
  const ink = paper ? look.ink : look.text;
  const dim = paper ? look.inkDim : look.dim;
  const label = card.is === 'none' ? 'Explore' : card.button;
  return (
    <Box modifiers={[...root(paper ? look.paper : look.ground, card.link), paddingAll(16)]}>
      <Column modifiers={[fillMaxSize()]}>
        {card.is === 'none' ? bold(card.n ?? card.line, card.n ? 44 : 18, ink) : bold(card.title, 19, ink)}
        <Spacer modifiers={[height(3)]} />
        {card.is === 'none' && !card.n ? null : word(card.line, dim)}
        {card.is === 'note' && card.when ? <Spacer modifiers={[height(8)]} /> : null}
        {card.is === 'note' && card.when ? bold(card.when, 16, ink) : null}
      </Column>
      {label ? (
        <Column verticalAlignment="bottom" modifiers={[fillMaxSize()]}>
          <Box contentAlignment="center" modifiers={[width(150), height(36), background(paper ? look.inkFill : look.fill), cornerRadius(18)]}>
            {bold(label, 14, look.text, 1)}
          </Box>
        </Column>
      ) : null}
    </Box>
  );
};

export const ticketShort = ({ look, card }: TicketProps) => {
  'widget';
  const paper = card?.is === 'plan' || (card?.is === 'note' && !!card.paper);
  const top = !card ? 'Orbit' : card.is === 'none' ? (card.n ? `${card.n} near you` : card.line) : card.is === 'note' ? (card.when ?? card.line) : card.when;
  const under = !card ? '' : card.is === 'none' ? (card.n ? 'this week' : '') : card.title;
  return (
    <Column
      verticalAlignment="center"
      modifiers={[fillMaxSize(), background(paper ? look.paper : look.ground), cornerRadius(28), openURL(card ? card.link : 'heyorbit://'), padding(16, 8, 16, 8)]}>
      <Text color={paper ? look.ink : look.text} maxLines={under ? 1 : 2} style={{ fontSize: 16, fontWeight: 'bold' }}>{top}</Text>
      {under ? <Text color={paper ? look.inkDim : look.dim} maxLines={1} style={{ fontSize: 13 }}>{under}</Text> : null}
    </Column>
  );
};

export const weekLayout = ({ look, card }: WeekProps) => {
  'widget';
  const bold = (text: string, sp: number, color: string, lines = 1) => <Text color={color} maxLines={lines} style={{ fontSize: sp, fontWeight: 'bold' }}>{text}</Text>;
  if (card?.is === 'none') {
    return (
      <Box modifiers={[fillMaxSize(), background(look.ground), cornerRadius(28), openURL(card.link), paddingAll(16)]}>
        {bold(card.line, 18, look.text, 2)}
        <Column verticalAlignment="bottom" modifiers={[fillMaxSize()]}>
          <Box contentAlignment="center" modifiers={[width(150), height(36), background(look.fill), cornerRadius(18)]}>
            {bold('Explore', 14, look.text)}
          </Box>
        </Column>
      </Box>
    );
  }
  const events = card ? card.events : [null, null, null];
  return (
    <Row horizontalAlignment="center" verticalAlignment="center" modifiers={[fillMaxSize(), background(look.ground), cornerRadius(28), openURL('heyorbit://'), paddingAll(12)]}>
      {events.map((e, i) => (
        <Row key={e ? e.link : String(i)}>
          {i ? <Spacer modifiers={[width(8)]} /> : null}
          <Column modifiers={[width(100), ...(e ? [openURL(e.link)] : [])]}>
            {e?.photo ? (
              <Image source={{ uri: e.photo }} contentScale="crop" contentDescription={null} modifiers={[size(100, 78), cornerRadius(6)]} />
            ) : (
              <Spacer modifiers={[size(100, 78), background(look.bar), cornerRadius(6)]} />
            )}
            <Spacer modifiers={[height(8)]} />
            {e ? bold(e.title, 14, look.text) : null}
            {e ? bold(e.when, 12, look.dim, 2) : null}
          </Column>
        </Row>
      ))}
    </Row>
  );
};
