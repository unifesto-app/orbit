// Orbit HQ's widgets on iPhone (boards orbit-widgets, 30 Dec 2026): Your work, Needs you and Orbit today on the home
// screen, one layout drawing whichever card it's given, and Needs you on the lock screen. layouts.android.tsx is Android's.
// expo-widgets turns each 'widget' function into text and runs it in the extension, where only @expo/ui's own names
// exist: no hooks, no imports of ours, nothing from this file's scope, so each has its own small parts. All else, the
// words, colours and font, comes in props (widgetPlan.ts, look.ts). No card yet: the first look, before anything is read.
// On a tinted or clear home screen iOS drops the ground and paints everything one colour but keeps how solid each part
// is, so the words stand alone, a button is a faint pill, and today's bar still stands out.
import { AccessoryWidgetBackground, HStack, Link, Rectangle, RoundedRectangle, Spacer, Text, VStack, ZStack } from '@expo/ui/swift-ui';
import { background, containerBackground, font, foregroundStyle, frame, lineLimit, minimumScaleFactor, padding, shapes, widgetURL } from '@expo/ui/swift-ui/modifiers';
import type { WidgetEnvironment } from 'expo-widgets';

import type { Card, Cell, LockCard, Today } from '../widgetPlan';
import type { Look } from './look';

export type HomeProps = { look: Look; card?: Card };
export type LockProps = { look: Look; card?: LockCard };

export const homeLayout = ({ look, card }: HomeProps, env: WidgetEnvironment) => {
  'widget';
  const small = env.widgetFamily === 'systemSmall';
  const large = env.widgetFamily === 'systemLarge';
  const num = (text: string, size: number, lines = 1) => (
    <Text modifiers={[font({ family: look.face, size }), foregroundStyle(look.text), lineLimit(lines), minimumScaleFactor(0.6)]}>{text}</Text>
  );
  const word = (text: string, size = 13) => <Text modifiers={[font({ size }), foregroundStyle(look.dim), lineLimit(1), minimumScaleFactor(0.7)]}>{text}</Text>;
  // iOS 16 has no container background; nor does it say its margins, which tells it apart.
  const root = (to: string) => [
    padding({ all: small ? 14 : 16 }),
    frame({ minWidth: 0, maxWidth: 9999, minHeight: 0, maxHeight: 9999, alignment: 'topLeading' as const }),
    containerBackground(look.ground, 'widget'),
    ...(env.widgetContentMargins ? [] : [background(look.ground)]),
    widgetURL(to),
  ];
  if (!card) {
    const bar = (width: number, height: number) => <RoundedRectangle cornerRadius={height / 2} modifiers={[foregroundStyle(look.line), frame({ width, height })]} />;
    return (
      <VStack alignment="leading" spacing={10} modifiers={root('orbithq://')}>
        {bar(72, 34)}
        {bar(100, 12)}
        <Spacer />
        {bar(112, 14)}
        {bar(80, 12)}
      </VStack>
    );
  }

  const pill = (text?: string) =>
    text ? <Text modifiers={[font({ family: look.face, size: 12 }), foregroundStyle(look.text), lineLimit(1), padding({ horizontal: 8, vertical: 2 }), background(look.pill, shapes.capsule())]}>{text}</Text> : null;
  const figure = (n: string, words: string, up?: string) => (
    <VStack alignment="leading" spacing={1} modifiers={[frame({ minWidth: 0, maxWidth: 9999, alignment: 'leading' })]}>
      <HStack alignment="center" spacing={8}>
        {num(n, 28)}
        {pill(up)}
      </HStack>
      {word(words)}
    </VStack>
  );
  const chart = (t: Today, high: number) => (
    <VStack alignment="leading" spacing={large ? 14 : 8}>
      <HStack alignment="top" spacing={12}>
        {figure(t.active, t.activeWords, t.activeUp)}
        {figure(t.joined, t.joinedWords, t.joinedUp)}
      </HStack>
      <HStack alignment="bottom" spacing={5} modifiers={[frame({ minHeight: high, maxHeight: high, alignment: 'bottom' })]}>
        {t.bars.map((share, i) => {
          const tall = Math.max(share * high, 3);
          return <RoundedRectangle key={String(i)} cornerRadius={3} modifiers={[foregroundStyle(i === t.bars.length - 1 ? look.on : look.off), frame({ minWidth: 0, maxWidth: 9999, minHeight: tall, maxHeight: tall })]} />;
        })}
      </HStack>
    </VStack>
  );
  if (card.is === 'today') {
    return (
      <VStack alignment="leading" spacing={0} modifiers={root(card.link)}>
        {chart(card.today, 44)}
        <Spacer />
        {word(card.checked, 12)}
      </VStack>
    );
  }
  const top = large && card.today ? card.today : null;
  const above = top ? (
    <VStack alignment="leading" spacing={8} modifiers={[padding({ bottom: 14 })]}>
      {chart(top, 92)}
      {word(top.days, 12)}
      <Rectangle modifiers={[foregroundStyle(look.line), frame({ minWidth: 0, maxWidth: 9999, minHeight: 1, maxHeight: 1 })]} />
    </VStack>
  ) : null;
  const seen = card.checked ? word(card.checked, 12) : null;
  if (card.is === 'note') {
    return (
      <VStack alignment="leading" spacing={0} modifiers={root(card.link)}>
        {above}
        <VStack alignment="leading" spacing={3}>
          {num(card.title, 18, 2)}
          {card.line ? word(card.line) : null}
          {seen}
        </VStack>
        <Spacer />
        {card.button ? (
          <Text
            modifiers={[
              font({ family: look.face, size: 14 }),
              foregroundStyle(look.text),
              lineLimit(1),
              padding({ horizontal: 12 }),
              frame({ minWidth: small ? 0 : 140, ...(small && { maxWidth: 9999 }), minHeight: 34, maxHeight: 34 }),
              background(look.fill, shapes.capsule()),
            ]}>
            {card.button}
          </Text>
        ) : null}
      </VStack>
    );
  }
  if (small) {
    return (
      <VStack alignment="leading" spacing={0} modifiers={root(card.link)}>
        {num(card.n, 40)}
        {word(card.words)}
        <Spacer />
        {card.first ? num(card.first, 15) : null}
        {card.then ? word(card.then) : null}
        {seen}
      </VStack>
    );
  }
  // Each list opens its own page.
  const cell = (c?: Cell) =>
    c ? (
      <Link destination={c.link}>
        <HStack alignment="center" spacing={10} modifiers={[frame({ minWidth: 0, maxWidth: 9999, alignment: 'leading' })]}>
          {num(c.n, 24)}
          {word(c.words)}
        </HStack>
      </Link>
    ) : (
      <Spacer />
    );
  const pairs = card.cells.length > 1 || top ? [card.cells.slice(0, 2), card.cells.slice(2)].filter((p) => p.length) : [];
  return (
    <VStack alignment="leading" spacing={0} modifiers={root(card.link)}>
      {above}
      {top ? null : (
        <HStack alignment="firstTextBaseline" spacing={10}>
          {num(card.n, 38)}
          {word(card.words, 15)}
        </HStack>
      )}
      {top ? null : <Spacer />}
      <VStack alignment="leading" spacing={large ? 10 : 4}>
        {pairs.map((p, i) => (
          <HStack key={String(i)} alignment="center" spacing={12}>
            {cell(p[0])}
            {cell(p[1])}
          </HStack>
        ))}
      </VStack>
      <Spacer />
      {seen}
    </VStack>
  );
};

// iOS paints it all white, or the person's tint, over their picture. The round one is their tickets, as the board has it.
export const lockLayout = ({ look, card }: LockProps, env: WidgetEnvironment) => {
  'widget';
  const num = (text: string, size: number) => <Text modifiers={[font({ family: look.face, size }), lineLimit(1), minimumScaleFactor(0.5)]}>{text}</Text>;
  const word = (text: string, size: number) => <Text modifiers={[font({ size }), lineLimit(1), minimumScaleFactor(0.6)]}>{text}</Text>;
  const link = card ? card.link : 'orbithq://';
  if (env.widgetFamily === 'accessoryInline') return <Text modifiers={[widgetURL(link)]}>{card ? card.brief : 'Orbit HQ'}</Text>;
  if (env.widgetFamily === 'accessoryRectangular') {
    return (
      <VStack alignment="leading" spacing={1} modifiers={[frame({ maxWidth: 9999, maxHeight: 9999, alignment: 'leading' }), containerBackground(look.clear, 'widget'), widgetURL(link)]}>
        {num(card ? card.title : 'Orbit HQ', 16)}
        {card?.line ? num(card.line, 14) : null}
        {card?.checked ? word(card.checked, 12) : null}
      </VStack>
    );
  }
  const mine = card?.tickets;
  return (
    <ZStack alignment="center" modifiers={[containerBackground(look.clear, 'widget'), widgetURL(mine ? mine.link : link)]}>
      <AccessoryWidgetBackground />
      {mine ? (
        <VStack alignment="center" spacing={0} modifiers={[padding({ all: 6 })]}>
          {num(mine.n, 20)}
          {word(mine.words, 11)}
          {word(mine.at, 10)}
        </VStack>
      ) : (
        num('HQ', 20)
      )}
    </ZStack>
  );
};
