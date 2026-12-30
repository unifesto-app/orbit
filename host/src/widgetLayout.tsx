// Every home and lock screen widget of both host apps on iPhone, at every size (boards Event Partner and Play Partner,
// orbit-widgets, approved 30 Dec 2026); widgetLayout.android.tsx is Android's. What it says is worked out beforehand
// (widgetCard.ts); this only draws it.
// expo-widgets turns the 'widget' function into text and runs it in the extension, where only @expo/ui's own names exist:
// no hooks, no imports of ours, nothing from this file's scope. All else, colours and the font too, comes in props.
// - A tap is a link into the app, never a button that acts. A small widget and the lock screen's have one link in all.
// - `bare`: tinted, clear, StandBy and the lock screen take our ground away and draw by how solid a colour is, so
//   there everything is white, solid or see-through.
// maxWidth and maxHeight 9999: as big as the widget.
import { AccessoryWidgetBackground, Gauge, HStack, Link, ProgressView, Rectangle, RoundedRectangle, Spacer, Text, VStack, ZStack } from '@expo/ui/swift-ui';
import {
  accessibilityHidden,
  background,
  containerBackground,
  font,
  foregroundStyle,
  frame,
  gaugeStyle,
  lineLimit,
  minimumScaleFactor,
  progressViewStyle,
  shapes,
  tint,
  widgetURL,
} from '@expo/ui/swift-ui/modifiers';
import type { WidgetEnvironment } from 'expo-widgets';

import type { Act, Card, Kind, Line, WidgetProps } from './widgetCard';

export const cardWidget = (props: WidgetProps, env: WidgetEnvironment<{ host?: string } | undefined>) => {
  'widget';
  const look = props.look;
  const family = env.widgetFamily;
  const bare = env.widgetRenderingMode !== 'fullColor' || (env as { showsContainerBackground?: boolean }).showsContainerBackground === false;
  const ink = bare ? '#FFFFFF' : look.ink;
  const dim = bare ? '#FFFFFFD9' : look.dim;
  const fill = bare ? '#FFFFFF' : look.fill;
  const track = bare ? '#FFFFFF47' : look.track;
  const cell = bare ? { b: '#FFFFFF', w: '#FFFFFF99', x: '#FFFFFF59', f: '#FFFFFF26' } : { b: look.fill, w: look.walkin, x: look.blocked, f: look.free };

  // Edit Widget's pick while it's still theirs, else the one the app is on, else signed out or which one.
  const chosen = env.configuration ? env.configuration.host : undefined;
  const c = (chosen ? props.hosts[chosen] : undefined) || props.hosts[props.picked] || props.none;
  const link = (c.small.act || c.small).link;
  const old = c.small.old;

  const title = (text: string, size: number, color: string, lines: number) => (
    <Text modifiers={[font({ family: look.face, size }), foregroundStyle(color), lineLimit(lines), minimumScaleFactor(0.6)]}>{text}</Text>
  );
  // A line of words in the phone's font, its numbers in Inverter.
  const words = (text: string, size: number, color: string) => (
    <Text modifiers={[font({ size }), foregroundStyle(color), lineLimit(1), minimumScaleFactor(0.7)]}>
      {text.split(/(\d+(?::\d+)?(?: [AP]M)?)/).map((part, i) =>
        i % 2 ? (
          <Text key={i} modifiers={[font({ family: look.face, size })]}>
            {part}
          </Text>
        ) : (
          part
        ),
      )}
    </Text>
  );

  if (family === 'accessoryInline') return <Text modifiers={[widgetURL(link), containerBackground('#00000000', 'widget')]}>{old ? `${c.inline}, ${old}` : c.inline}</Text>;
  if (family === 'accessoryRectangular') {
    return (
      <VStack alignment="leading" spacing={1} modifiers={[frame({ maxWidth: 9999, maxHeight: 9999, alignment: 'leading' }), containerBackground('#00000000', 'widget'), widgetURL(link)]}>
        {title(c.rect.title, 16, ink, 1)}
        {c.rect.line ? words(c.rect.line, 14, ink) : null}
        {old ? words(old, 12, dim) : c.rect.share !== undefined ? <ProgressView value={c.rect.share} modifiers={[progressViewStyle('linear'), tint(ink)]} /> : null}
      </VStack>
    );
  }
  if (family === 'accessoryCircular') {
    const inside = (
      <VStack spacing={0}>
        {c.round.big ? title(c.round.big, 20, ink, 1) : null}
        {words(old && c.round.big ? old.replace('as of ', '') : c.round.small, 11, ink)}
      </VStack>
    );
    if (c.round.share !== undefined) return <Gauge value={c.round.share} currentValueLabel={inside} modifiers={[gaugeStyle('circularCapacity'), tint(ink), containerBackground('#00000000', 'widget'), widgetURL(link)]} />;
    return (
      <ZStack modifiers={[containerBackground('#00000000', 'widget'), widgetURL(link)]}>
        <AccessoryWidgetBackground />
        {inside}
      </ZStack>
    );
  }

  const card: Card = family === 'systemLarge' ? c.large : family === 'systemMedium' ? c.medium : c.small;
  const small = family === 'systemSmall';
  const age = card.old ? words(card.old, 12, dim) : null;
  const bar = (share: number) => <ProgressView value={share} modifiers={[progressViewStyle('linear'), tint(fill)]} />;
  const pill = (label: string) => (
    <Text modifiers={[font({ family: look.face, size: 14 }), foregroundStyle(bare ? '#FFFFFF' : look.label), lineLimit(1), minimumScaleFactor(0.8), frame({ maxWidth: 9999, minHeight: 36 }), background(bare ? '#FFFFFF33' : look.button, shapes.capsule())]}>
      {label}
    </Text>
  );
  const tap = (act: Act) => <Link destination={act.link}>{pill(act.label)}</Link>;
  // A small widget's pill is only drawn: the whole of it is one link.
  const foot = card.act ? (small ? pill(card.act.label) : tap(card.act)) : null;

  const row = (l: Line, i: number) => (
    <Link key={i} destination={l.link}>
      <VStack alignment="leading" spacing={5}>
        <HStack alignment="firstTextBaseline" spacing={8}>
          {title(l.name, 15, ink, 1)}
          {l.when ? title(l.when, 12, dim, 1) : null}
          <Spacer minLength={0} />
          <HStack alignment="firstTextBaseline" spacing={0}>
            {title(l.value, 14, ink, 1)}
            {l.of ? words(l.of, 13, dim) : null}
          </HStack>
        </HStack>
        {l.share !== undefined ? bar(l.share) : null}
      </VStack>
    </Link>
  );

  const chart = (k: Kind, i: number, height: number) => {
    const at = Math.floor(k.now * k.steps.length);
    return (
      <VStack key={i} alignment="leading" spacing={0} modifiers={[frame({ maxWidth: 9999, alignment: 'leading' })]}>
        {title(k.name, 15, ink, 1)}
        {words(k.line, 13, ink)}
        <Spacer minLength={4} />
        <HStack alignment="bottom" spacing={3} modifiers={[frame({ height: height + 6 }), accessibilityHidden(true)]}>
          {k.steps.map((step, s) => {
            const units = step.reduce((n, part) => n + part.n, 0) || 1;
            const room = height - 2 * (step.length - 1);
            return (
              <ZStack key={s}>
                <VStack spacing={2}>
                  {step
                    .slice()
                    .reverse()
                    .map((part, p) => (
                      <RoundedRectangle key={p} cornerRadius={3} modifiers={[foregroundStyle(cell[part.k]), frame({ maxWidth: 9999 }), frame({ height: Math.max((room * part.n) / units, 1) })]} />
                    ))}
                </VStack>
                {s === at ? <Rectangle modifiers={[foregroundStyle(ink), frame({ width: 2, height: height + 6 })]} /> : null}
              </ZStack>
            );
          })}
        </HStack>
        <HStack spacing={0} modifiers={[accessibilityHidden(true)]}>
          {k.ticks.map((tick, n) => (
            <HStack key={n} modifiers={[frame({ maxWidth: 9999, alignment: 'leading' })]}>
              {title(tick, 11, dim, 1)}
            </HStack>
          ))}
        </HStack>
      </VStack>
    );
  };

  const body = () => {
    if (card.is === 'load') {
      return [
        [72, 34],
        [100, 12],
        [0, 0],
        [112, 14],
        [80, 12],
      ].map((b, i) => (b[1] ? <RoundedRectangle key={i} cornerRadius={b[1]! / 2} modifiers={[foregroundStyle(track), frame({ width: b[0], height: b[1] })]} /> : <Spacer key={i} />));
    }
    if (card.is === 'say') {
      return (
        <VStack alignment="leading" spacing={4}>
          {title(card.title, 18, ink, 3)}
          {card.line ? words(card.line, 13, dim) : null}
          <Spacer minLength={4} />
          {age}
          {foot}
        </VStack>
      );
    }
    if (card.is === 'big') {
      return (
        <VStack alignment="leading" spacing={2}>
          {card.beside ? (
            <HStack alignment="firstTextBaseline" spacing={8}>
              {title(card.big, 44, ink, 1)}
              {words(card.line, 13, dim)}
            </HStack>
          ) : (
            title(card.big, 40, ink, 1)
          )}
          {card.beside ? null : words(card.line, 13, dim)}
          {card.beside ? title(card.name, 15, ink, 1) : null}
          <Spacer minLength={4} />
          {card.beside ? null : title(card.name, 15, ink, 2)}
          {card.when ? words(card.when, 13, dim) : null}
          {age}
          {foot}
        </VStack>
      );
    }
    if (card.is === 'door') {
      return (
        <VStack alignment="leading" spacing={8}>
          <HStack alignment="center" spacing={14}>
            {title(card.big, 48, ink, 1)}
            <VStack alignment="leading" spacing={1}>
              {words(card.line, 13, dim)}
              {title(card.name, 17, ink, 1)}
              {age}
            </VStack>
            <Spacer minLength={0} />
          </HStack>
          {bar(card.share)}
          <Spacer minLength={0} />
          <HStack spacing={8}>
            {tap(card.find)}
            {foot}
          </HStack>
        </VStack>
      );
    }
    if (card.is === 'lines') {
      return (
        <VStack alignment="leading" spacing={10}>
          {card.lines.map(row)}
          <Spacer minLength={0} />
          {age}
        </VStack>
      );
    }
    if (card.is === 'sales') {
      return (
        <VStack alignment="leading" spacing={12}>
          <HStack alignment="top" spacing={8}>
            <VStack alignment="leading" spacing={2}>
              {title(card.name, 20, ink, 1)}
              {words(card.when, 13, dim)}
              {age}
            </VStack>
            <Spacer minLength={0} />
            <VStack alignment="trailing" spacing={0}>
              {title(card.big, 32, ink, 1)}
              {words(card.line, 12, dim)}
            </VStack>
          </HStack>
          {card.bars.length ? (
            <VStack alignment="leading" spacing={6}>
              <HStack alignment="bottom" spacing={5} modifiers={[frame({ height: 96, alignment: 'bottom' }), accessibilityHidden(true)]}>
                {card.bars.map((share, i) => (
                  <RoundedRectangle key={i} cornerRadius={3} modifiers={[foregroundStyle(i === card.bars.length - 1 ? fill : bare ? '#FFFFFF73' : look.walkin), frame({ maxWidth: 9999 }), frame({ height: Math.max(96 * share, 2) })]} />
                ))}
              </HStack>
              <HStack spacing={8}>
                {words(card.days, 12, dim)}
                <Spacer minLength={0} />
                {card.today ? words(card.today, 12, dim) : null}
              </HStack>
            </VStack>
          ) : null}
          {card.lines.map(row)}
          <Spacer minLength={0} />
        </VStack>
      );
    }
    const due = card.due;
    return (
      <VStack alignment="leading" spacing={due ? 10 : 4}>
        {card.lines.length ? card.lines.map(row) : <HStack spacing={20}>{card.kinds.map((k, i) => chart(k, i, due ? 58 : card.old ? 44 : 56))}</HStack>}
        {due
          ? due.map((d, i) => (
              <HStack key={i} alignment="firstTextBaseline" spacing={8}>
                <HStack modifiers={[frame({ width: 62, alignment: 'leading' })]}>{title(d.at, 15, ink, 1)}</HStack>
                {title(d.what, 15, ink, 1)}
                <Spacer minLength={0} />
                {words(d.line, 13, d.on ? ink : dim)}
              </HStack>
            ))
          : null}
        {due || card.lines.length ? <Spacer minLength={0} /> : null}
        {age}
        {foot}
      </VStack>
    );
  };

  return (
    <VStack
      alignment="leading"
      spacing={8}
      modifiers={[frame({ maxWidth: 9999, maxHeight: 9999, alignment: 'topLeading' }), containerBackground(look.ground, 'widget'), widgetURL(card.is === 'say' || card.is === 'big' ? (card.act || card).link : card.link)]}>
      {body()}
    </VStack>
  );
};
