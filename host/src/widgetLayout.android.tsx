// The widgets on Android, drawn with Glance: the phone's own font, and the day chart in words. The rules are
// widgetLayout.tsx's. Each size is a widget of its own (widgets.ts), as a layout here isn't told its size. Glance knows
// only a few modifiers (expo-widgets' ExpoWidgetEmittableTree.kt) and skips the rest: no weight, so what sits at an end
// or the foot is a second layer over the first.
import { Box, Column, LinearProgressIndicator, Row, Spacer, Text } from '@expo/ui/jetpack-compose';
import { background, cornerRadius, fillMaxSize, fillMaxWidth, height, openURL, padding, paddingAll, width } from '@expo/ui/jetpack-compose/modifiers';

import type { Act, Line, WidgetProps } from './widgetCard';

export const cardWidget = (props: WidgetProps) => {
  'widget';
  const look = props.look;
  const c = props.hosts[props.picked] || props.none;
  const card = props.size === 'medium' ? c.medium : c.small;

  const title = (text: string, size: number, color: string, lines: number) => (
    <Text color={color} maxLines={lines} style={{ fontSize: size, fontWeight: 'bold' }}>
      {text}
    </Text>
  );
  const words = (text: string, size: number, color: string) => (
    <Text color={color} maxLines={size > 12 ? 2 : 1} style={{ fontSize: size }}>
      {text}
    </Text>
  );
  const gap = (size: number) => <Spacer modifiers={[height(size)]} />;
  const age = card.old ? words(card.old, 12, look.dim) : null;
  const pill = (act: Act) => (
    <Box contentAlignment="center" modifiers={[fillMaxWidth(), height(40), background(look.button), cornerRadius(20), openURL(act.link)]}>
      {title(act.label, 14, look.label, 1)}
    </Box>
  );
  const bar = (share: number) => <LinearProgressIndicator progress={share} color={look.fill} trackColor={look.track} modifiers={[fillMaxWidth(), height(6)]} />;
  const row = (l: Line, i: number) => (
    <Column key={i} modifiers={[fillMaxWidth(), openURL(l.link)]}>
      {i ? gap(10) : null}
      <Box modifiers={[fillMaxWidth()]}>
        <Row verticalAlignment="bottom" modifiers={[fillMaxWidth(), padding(0, 0, 96, 0)]}>
          {title(l.name, 15, look.ink, 1)}
          {l.when ? <Spacer modifiers={[width(8)]} /> : null}
          {l.when ? words(l.when, 12, look.dim) : null}
        </Row>
        <Box contentAlignment="bottomEnd" modifiers={[fillMaxWidth()]}>
          <Row>
            {title(l.value, 14, look.ink, 1)}
            {l.of ? <Text color={look.dim} maxLines={1} style={{ fontSize: 14 }}>{l.of}</Text> : null}
          </Row>
        </Box>
      </Box>
      {l.share !== undefined ? gap(5) : null}
      {l.share !== undefined ? bar(l.share) : null}
    </Column>
  );

  if (props.size === 'short') {
    return (
      <Column verticalAlignment="center" modifiers={[fillMaxSize(), background(look.ground), cornerRadius(28), openURL((c.small.act || c.small).link), padding(16, 8, 16, 8)]}>
        {title(c.short.title || 'Orbit', 16, look.ink, 1)}
        {c.short.line ? <Text color={look.dim} maxLines={1} style={{ fontSize: 13 }}>{c.short.line}</Text> : null}
        {c.small.old ? words(c.small.old, 11, look.dim) : null}
      </Column>
    );
  }

  const top = () => {
    if (card.is === 'load') {
      return [
        [72, 34],
        [100, 12],
        [112, 14],
        [80, 12],
      ].map((b, i) => (
        <Column key={i}>
          <Box modifiers={[width(b[0]!), height(b[1]!), background(look.track), cornerRadius(b[1]! / 2)]} />
          {gap(10)}
        </Column>
      ));
    }
    if (card.is === 'say') {
      return (
        <Column>
          {title(card.title, 18, look.ink, 3)}
          {gap(4)}
          {card.line ? words(card.line, 13, look.dim) : null}
        </Column>
      );
    }
    if (card.is === 'big') {
      return (
        <Column>
          {card.beside ? (
            <Row verticalAlignment="bottom">
              {title(card.big, 40, look.ink, 1)}
              <Spacer modifiers={[width(8)]} />
              {words(card.line, 13, look.dim)}
            </Row>
          ) : (
            title(card.big, 36, look.ink, 1)
          )}
          {card.beside ? title(card.name, 15, look.ink, 1) : words(card.line, 13, look.dim)}
        </Column>
      );
    }
    if (card.is === 'door') {
      return (
        <Column modifiers={[fillMaxWidth()]}>
          <Row verticalAlignment="center">
            {title(card.big, 44, look.ink, 1)}
            <Spacer modifiers={[width(14)]} />
            <Column>
              {words(card.line, 13, look.dim)}
              {title(card.name, 17, look.ink, 1)}
              {age}
            </Column>
          </Row>
          {gap(8)}
          {bar(card.share)}
        </Column>
      );
    }
    if (card.is === 'lines') return card.lines.map(row);
    if (card.is === 'day') {
      return card.lines.length ? (
        card.lines.map(row)
      ) : (
        <Column>
          {card.kinds.map((k, i) => (
            <Column key={i}>
              {i ? gap(12) : null}
              {title(k.name, 16, look.ink, 1)}
              {words(k.line, 14, look.dim)}
            </Column>
          ))}
        </Column>
      );
    }
    return null; // the large one is iPhone's alone
  };

  // The foot: what a big number is of, how old it all is, and the button.
  const foot = () => {
    if (card.is === 'load') return null;
    if (card.is === 'door') {
      return (
        <Row modifiers={[fillMaxWidth()]}>
          <Box contentAlignment="center" modifiers={[width(150), height(40), background(look.button), cornerRadius(20), openURL(card.find.link)]}>
            {title(card.find.label, 14, look.label, 1)}
          </Box>
          <Spacer modifiers={[width(8)]} />
          {card.act ? pill(card.act) : null}
        </Row>
      );
    }
    return (
      <Column modifiers={[fillMaxWidth()]}>
        {card.is === 'big' && !card.beside ? title(card.name, 15, look.ink, 1) : null}
        {card.is === 'big' && card.when ? words(card.when, 13, look.dim) : null}
        {age}
        {card.act ? gap(6) : null}
        {card.act ? pill(card.act) : null}
      </Column>
    );
  };

  return (
    <Box modifiers={[fillMaxSize(), background(look.ground), cornerRadius(28), openURL(card.is === 'say' || card.is === 'big' ? (card.act || card).link : card.link), paddingAll(16)]}>
      <Column modifiers={[fillMaxSize()]}>{top()}</Column>
      <Box contentAlignment="bottomStart" modifiers={[fillMaxSize()]}>
        {foot()}
      </Box>
    </Box>
  );
};
