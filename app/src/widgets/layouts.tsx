// The widgets on iPhone (boards orbit-widgets, 30 Dec 2026): the next ticket on the home screen in three sizes and on
// the lock screen in three shapes, and near you this week. layouts.android.tsx is Android's.
// expo-widgets turns each 'widget' function into text and runs it in the extension, where only @expo/ui's own names
// exist: no hooks, no imports of ours, nothing from this file's scope, so each has its own small parts. All else, the
// words, colours and font, comes in props (plan.ts, look.ts). No card yet: the first look, before anything is read.
// On a tinted or clear home screen (`accented`) iOS drops the ground and paints everything one colour, so there the
// words stand alone, a button is a faint pill, and a picture goes grey or away.
import { AccessoryWidgetBackground, Gauge, HStack, Image, Link, ProgressView, Rectangle, RoundedRectangle, Spacer, Text, VStack, ZStack } from '@expo/ui/swift-ui';
import {
  aspectRatio,
  background,
  clipped,
  clipShape,
  containerBackground,
  font,
  foregroundStyle,
  frame,
  gaugeStyle,
  lineLimit,
  minimumScaleFactor,
  padding,
  progressViewStyle,
  resizable,
  shapes,
  tint,
  widgetAccentedRenderingMode,
  widgetURL,
} from '@expo/ui/swift-ui/modifiers';
import type { WidgetEnvironment } from 'expo-widgets';

import type { Look } from './look';
import type { Line, LockCard, TicketCard, WeekCard } from './plan';

export type TicketProps = { look: Look; card?: TicketCard };
export type LockProps = { look: Look; card?: LockCard };
export type WeekProps = { look: Look; card?: WeekCard };

export const ticketLayout = ({ look, card }: TicketProps, env: WidgetEnvironment) => {
  'widget';
  const small = env.widgetFamily === 'systemSmall';
  const large = env.widgetFamily === 'systemLarge';
  const flat = env.widgetRenderingMode === 'accented';
  const all = { minWidth: 0, maxWidth: 9999, minHeight: 0, maxHeight: 9999 };
  const title = (text: string, size: number, color: string, lines = 2) => (
    <Text modifiers={[font({ family: look.face, size }), foregroundStyle(color), lineLimit(lines), minimumScaleFactor(0.8)]}>{text}</Text>
  );
  const num = (text: string, size: number, color: string) => (
    <Text modifiers={[font({ family: look.face, size }), foregroundStyle(color), lineLimit(1), minimumScaleFactor(0.6)]}>{text}</Text>
  );
  const word = (text: string, color: string, size = 13, lines = 2) => <Text modifiers={[font({ size }), foregroundStyle(color), lineLimit(lines), minimumScaleFactor(0.8)]}>{text}</Text>;
  const button = (text: string, paper: boolean) => (
    <Text
      modifiers={[
        font({ family: look.face, size: 14 }),
        foregroundStyle(look.text),
        lineLimit(1),
        padding({ horizontal: 12 }),
        frame({ minWidth: small ? 0 : 140, ...(small && { maxWidth: 9999 }), minHeight: 34, maxHeight: 34 }),
        background(paper && !flat ? look.inkFill : look.fill, shapes.capsule()),
      ]}>
      {text}
    </Text>
  );
  const picture = (uri: string, size: { minWidth: number; maxWidth: number; minHeight: number; maxHeight: number }) => (
    <Image uiImage={uri} modifiers={[resizable(), widgetAccentedRenderingMode('desaturated'), aspectRatio({ contentMode: 'fill' }), frame(size), clipped()]} />
  );
  // iOS 16 has no container background; nor does it say its margins, which tells it apart.
  const before17 = (ground: string) => (env.widgetContentMargins ? [] : [background(ground)]);
  const root = (ground: string, to: string, pad = 16) => [padding({ all: pad }), frame({ ...all, alignment: 'topLeading' as const }), containerBackground(ground, 'widget'), ...before17(ground), widgetURL(to)];

  if (!card) {
    const bar = (width: number, height: number) => <RoundedRectangle cornerRadius={height / 2} modifiers={[foregroundStyle(look.bar), frame({ width, height })]} />;
    return (
      <VStack alignment="leading" spacing={0} modifiers={root(look.ground, 'heyorbit://')}>
        <VStack alignment="leading" spacing={10}>
          {bar(72, 34)}
          {bar(100, 12)}
        </VStack>
        <Spacer />
        <VStack alignment="leading" spacing={8}>
          {bar(112, 14)}
          {bar(80, 12)}
        </VStack>
      </VStack>
    );
  }
  if (card.is === 'none') {
    return (
      <VStack alignment="leading" spacing={0} modifiers={root(look.ground, card.link)}>
        {card.n ? num(card.n, 44, look.text) : title(card.line, 18, look.text, 3)}
        {card.n ? word(card.line, look.dim) : null}
        <Spacer />
        {button('Explore', false)}
      </VStack>
    );
  }

  // The plans after this one, on the large size: each opens its own.
  const paper = card.is === 'plan' || !!card.paper;
  const [ink, dim, ground] = paper ? [look.ink, look.inkDim, look.paper] : [look.text, look.dim, look.ground];
  const after = card.next.map((e) => (
    <Link key={e.link} destination={e.link}>
      <HStack alignment="center" spacing={12}>
        {e.photo ? <ZStack modifiers={[clipShape('roundedRectangle', 6)]}>{picture(e.photo, { minWidth: 52, maxWidth: 52, minHeight: 52, maxHeight: 52 })}</ZStack> : null}
        <VStack alignment="leading" spacing={2}>
          {title(e.title, 15, ink, 1)}
          {num(e.when, 13, dim)}
        </VStack>
        <Spacer />
      </HStack>
    </Link>
  ));
  const tear = (
    <HStack spacing={5} modifiers={[frame({ minWidth: 0, maxWidth: 9999 }), clipped()]}>
      {Array.from({ length: 30 }, (_, i) => (
        <Rectangle key={String(i)} modifiers={[foregroundStyle(paper ? look.tear : look.fill), frame({ width: 5, height: 1.5 })]} />
      ))}
    </HStack>
  );

  if (card.is === 'note') {
    return (
      <VStack alignment="leading" spacing={large ? 14 : 0} modifiers={root(ground, card.link)}>
        <VStack alignment="leading" spacing={3}>
          {title(card.title, 17, ink)}
          {word(card.line, dim)}
        </VStack>
        {large ? null : <Spacer />}
        {card.when ? num(card.when, 16, ink) : null}
        {card.button ? (large ? null : <Spacer />) : null}
        {card.button ? button(card.button, paper) : null}
        {large ? <Spacer /> : null}
        {large && after.length ? tear : null}
        {large ? after : null}
      </VStack>
    );
  }
  if (small && card.also) {
    return (
      <VStack alignment="leading" spacing={0} modifiers={root(look.paper, card.link)}>
        <VStack alignment="leading" spacing={2}>
          {title(card.title, 16, ink)}
          {num(card.when, 13, dim)}
        </VStack>
        <Spacer />
        {tear}
        <Spacer />
        <VStack alignment="leading" spacing={2}>
          {title(card.also.title, 16, ink)}
          {num(card.also.when, 13, dim)}
        </VStack>
      </VStack>
    );
  }
  if (small && flat) {
    return (
      <VStack alignment="leading" spacing={0} modifiers={root(look.ground, card.link)}>
        {num(card.big, 40, look.text)}
        {word(card.small, look.text, 13, 1)}
        <Spacer />
        {title(card.title, 15, look.text)}
        {card.place ? num(card.place, 13, look.text) : null}
      </VStack>
    );
  }
  if (small) {
    return (
      <ZStack alignment="bottomLeading" modifiers={root(look.ground, card.link, 0)}>
        {card.photo ? picture(card.photo, all) : null}
        {card.photo ? (
          <Rectangle modifiers={[foregroundStyle({ type: 'linearGradient', colors: [look.clear, look.shade], startPoint: { x: 0.5, y: 0.3 }, endPoint: { x: 0.5, y: 0.78 } }), frame(all)]} />
        ) : null}
        <VStack alignment="leading" spacing={3} modifiers={[padding({ all: 16 }), frame({ ...all, alignment: 'bottomLeading' })]}>
          {title(card.title, 17, look.text)}
          {num(card.when, 14, look.text)}
        </VStack>
      </ZStack>
    );
  }
  const admits = (size: number) =>
    card.n ? (
      <VStack alignment="center" spacing={0}>
        {num(String(card.n), size, ink)}
        {word(card.of ?? '', dim, 12, 1)}
      </VStack>
    ) : null;
  if (large) {
    return (
      <VStack alignment="leading" spacing={0} modifiers={root(look.paper, card.link, 0)}>
        {card.photo ? picture(card.photo, { minWidth: 0, maxWidth: 9999, minHeight: 158, maxHeight: 158 }) : null}
        <VStack alignment="leading" spacing={12} modifiers={[padding({ all: 16 }), frame({ ...all, alignment: 'topLeading' })]}>
          <HStack alignment="center" spacing={12}>
            <VStack alignment="leading" spacing={2}>
              {title(card.title, 20, ink, card.photo ? 1 : 2)}
              {!card.photo && card.place ? word(card.place, dim) : null}
              {num(card.when, 15, ink)}
            </VStack>
            <Spacer />
            {admits(24)}
          </HStack>
          {after.length ? tear : null}
          {after}
        </VStack>
      </VStack>
    );
  }
  return (
    <HStack alignment="center" spacing={0} modifiers={root(look.paper, card.link, 0)}>
      {card.photo ? picture(card.photo, { minWidth: 122, maxWidth: 122, minHeight: 0, maxHeight: 9999 }) : null}
      <VStack alignment="leading" spacing={4} modifiers={[padding({ top: 16, bottom: 16, leading: 14, trailing: 8 }), frame({ ...all, alignment: 'topLeading' })]}>
        {title(card.title, 20, ink)}
        {card.place ? word(card.place, dim) : null}
        <Spacer />
        {num(card.when, 17, ink)}
        {card.till ? word(card.till, dim, 13, 1) : null}
      </VStack>
      {card.n ? (
        <VStack spacing={5} modifiers={[padding({ vertical: 16 }), frame({ minWidth: 2, maxWidth: 2, minHeight: 0, maxHeight: 9999 }), clipped()]}>
          {Array.from({ length: 13 }, (_, i) => (
            <Rectangle key={String(i)} modifiers={[foregroundStyle(look.tear), frame({ width: 1.5, height: 5 })]} />
          ))}
        </VStack>
      ) : null}
      {card.n ? <VStack modifiers={[frame({ width: 66 })]}>{admits(36)}</VStack> : null}
    </HStack>
  );
};

// iOS paints it all white, or the person's tint, over their picture.
export const lockLayout = ({ look, card }: LockProps, env: WidgetEnvironment) => {
  'widget';
  const it = card ?? { link: 'heyorbit://', title: 'Orbit', line: '', brief: 'Orbit' };
  const num = (text: string, size: number) => <Text modifiers={[font({ family: look.face, size }), lineLimit(1), minimumScaleFactor(0.5)]}>{text}</Text>;
  if (env.widgetFamily === 'accessoryInline') return <Text modifiers={[widgetURL(it.link)]}>{it.brief}</Text>;
  if (env.widgetFamily === 'accessoryRectangular') {
    return (
      <VStack alignment="leading" spacing={1} modifiers={[frame({ maxWidth: 9999, maxHeight: 9999, alignment: 'leading' }), containerBackground(look.clear, 'widget'), widgetURL(it.link)]}>
        {num(it.title, 16)}
        {it.line ? num(it.line, 14) : null}
        {it.share === undefined ? null : <ProgressView value={it.share} modifiers={[progressViewStyle('linear'), tint('#ffffff')]} />}
      </VStack>
    );
  }
  const words = it.big ? (
    <VStack alignment="center" spacing={0} modifiers={[padding({ all: 6 })]}>
      {num(it.big, it.share === undefined ? 24 : 18)}
      <Text modifiers={[font({ size: 11 }), lineLimit(1), minimumScaleFactor(0.6)]}>{it.small ?? ''}</Text>
    </VStack>
  ) : (
    <Image systemName="ticket" size={24} />
  );
  return (
    <ZStack alignment="center" modifiers={[containerBackground(look.clear, 'widget'), widgetURL(it.link)]}>
      {it.share === undefined ? <AccessoryWidgetBackground /> : <Gauge value={it.share} modifiers={[gaugeStyle('circularCapacity'), tint('#ffffff')]} />}
      {words}
    </ZStack>
  );
};

export const weekLayout = ({ look, card }: WeekProps, env: WidgetEnvironment) => {
  'widget';
  const all = { minWidth: 0, maxWidth: 9999, minHeight: 0, maxHeight: 9999 };
  const num = (text: string, size: number, color: string, lines = 1) => (
    <Text modifiers={[font({ family: look.face, size }), foregroundStyle(color), lineLimit(lines), minimumScaleFactor(0.7)]}>{text}</Text>
  );
  const root = (to?: string) => [padding({ all: 16 }), frame({ ...all, alignment: 'leading' as const }), containerBackground(look.ground, 'widget'), ...(env.widgetContentMargins ? [] : [background(look.ground)]), ...(to ? [widgetURL(to)] : [])];
  if (card?.is === 'none') {
    return (
      <VStack alignment="leading" spacing={0} modifiers={root(card.link)}>
        {num(card.line, 18, look.text, 2)}
        <Spacer />
        <Text
          modifiers={[
            font({ family: look.face, size: 14 }), foregroundStyle(look.text), frame({ minWidth: 140, minHeight: 34, maxHeight: 34 }), background(look.fill, shapes.capsule()),
          ]}>
          Explore
        </Text>
      </VStack>
    );
  }
  const events: (Line | null)[] = card ? card.events : [null, null, null];
  return (
    <HStack alignment="top" spacing={8} modifiers={root()}>
      {events.map((e, i) => {
        const cell = (
          <VStack alignment="leading" spacing={8} modifiers={[frame({ minWidth: 0, maxWidth: 9999, alignment: 'leading' })]}>
            <ZStack modifiers={[frame({ minWidth: 0, maxWidth: 9999, minHeight: 78, maxHeight: 78 }), background(look.bar), clipShape('roundedRectangle', 6)]}>
              {e?.photo ? (
                <Image uiImage={e.photo} modifiers={[resizable(), widgetAccentedRenderingMode('desaturated'), aspectRatio({ contentMode: 'fill' }), frame({ minWidth: 0, maxWidth: 9999, minHeight: 78, maxHeight: 78 }), clipped()]} />
              ) : (
                <Rectangle modifiers={[foregroundStyle(look.bar)]} />
              )}
            </ZStack>
            {e ? (
              <VStack alignment="leading" spacing={1}>
                {num(e.title, 14, look.text)}
                {num(e.when, 12, look.dim)}
              </VStack>
            ) : (
              <RoundedRectangle cornerRadius={6} modifiers={[foregroundStyle(look.bar), frame({ width: 72, height: 12 })]} />
            )}
          </VStack>
        );
        return e ? <Link key={e.link} destination={e.link}>{cell}</Link> : <VStack key={String(i)}>{cell}</VStack>;
      })}
    </HStack>
  );
};
