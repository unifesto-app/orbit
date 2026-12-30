// The widgets on Android, drawn with Glance: the phone's own font, and what each function may use as layouts.tsx says. A
// widget a size, as a layout can't tell its own. Glance knows only a few modifiers (expo-widgets'
// ExpoWidgetEmittableTree.kt) and skips the rest: no weights, so words at the foot sit in a second layer over the first.
// A row or column holds ten at most, so the 14 days are two rows of seven.
import { Box, Column, Row, Spacer, Text } from '@expo/ui/jetpack-compose';
import { background, cornerRadius, fillMaxSize, fillMaxWidth, height, openURL, padding, paddingAll, size, width } from '@expo/ui/jetpack-compose/modifiers';

import type { HomeProps, LockProps } from './layouts';

export type { HomeProps, LockProps } from './layouts';

export const smallLayout = ({ look, card }: HomeProps) => {
  'widget';
  const bold = (text: string, sp: number, lines = 1) => <Text color={look.text} maxLines={lines} style={{ fontSize: sp, fontWeight: 'bold' }}>{text}</Text>;
  const word = (text: string, sp = 13) => <Text color={look.dim} maxLines={1} style={{ fontSize: sp }}>{text}</Text>;
  const root = (to: string) => [fillMaxSize(), background(look.ground), cornerRadius(28), openURL(to), paddingAll(16)];
  if (!card || card.is === 'today') {
    return (
      <Column modifiers={root('orbithq://')}>
        <Spacer modifiers={[size(72, 34), background(look.line), cornerRadius(17)]} />
        <Spacer modifiers={[height(10)]} />
        <Spacer modifiers={[size(100, 12), background(look.line), cornerRadius(6)]} />
      </Column>
    );
  }
  if (card.is === 'note') {
    return (
      <Box modifiers={root(card.link)}>
        <Column modifiers={[fillMaxSize()]}>
          {bold(card.title, 18, 2)}
          {card.line ? word(card.line) : null}
          {card.checked ? word(card.checked, 11) : null}
        </Column>
        {card.button ? (
          <Column verticalAlignment="bottom" modifiers={[fillMaxSize()]}>
            <Box contentAlignment="center" modifiers={[fillMaxWidth(), height(36), background(look.fill), cornerRadius(18)]}>
              {bold(card.button, 14)}
            </Box>
          </Column>
        ) : null}
      </Box>
    );
  }
  return (
    <Box modifiers={root(card.link)}>
      <Column modifiers={[fillMaxSize()]}>
        {bold(card.n, 38)}
        {word(card.words)}
      </Column>
      <Column verticalAlignment="bottom" modifiers={[fillMaxSize()]}>
        {card.first ? bold(card.first, 14) : null}
        {card.then ? word(card.then) : null}
        {word(card.checked, 11)}
      </Column>
    </Box>
  );
};

// Needs you, and Orbit today.
export const wideLayout = ({ look, card }: HomeProps) => {
  'widget';
  const bold = (text: string, sp: number, lines = 1) => <Text color={look.text} maxLines={lines} style={{ fontSize: sp, fontWeight: 'bold' }}>{text}</Text>;
  const word = (text: string, sp = 13) => <Text color={look.dim} maxLines={1} style={{ fontSize: sp }}>{text}</Text>;
  const root = (to: string) => [fillMaxSize(), background(look.ground), cornerRadius(28), openURL(to), paddingAll(16)];
  if (!card) {
    return (
      <Column modifiers={root('orbithq://')}>
        <Spacer modifiers={[size(160, 34), background(look.line), cornerRadius(17)]} />
        <Spacer modifiers={[height(10)]} />
        <Spacer modifiers={[size(120, 12), background(look.line), cornerRadius(6)]} />
      </Column>
    );
  }
  const foot = card.checked ? word(card.checked, 11) : null;
  if (card.is === 'note') {
    return (
      <Box modifiers={root(card.link)}>
        <Column modifiers={[fillMaxSize()]}>
          {bold(card.title, 19)}
          {card.line ? word(card.line) : null}
          {foot}
        </Column>
        {card.button ? (
          <Column verticalAlignment="bottom" modifiers={[fillMaxSize()]}>
            <Box contentAlignment="center" modifiers={[width(150), height(36), background(look.fill), cornerRadius(18)]}>
              {bold(card.button, 14)}
            </Box>
          </Column>
        ) : null}
      </Box>
    );
  }
  if (card.is === 'today') {
    const t = card.today;
    const figure = (n: string, words: string, up?: string) => (
      <Column modifiers={[width(130)]}>
        <Row verticalAlignment="center">
          {bold(n, 26)}
          <Spacer modifiers={[width(8)]} />
          {up ? (
            <Box modifiers={[background(look.pill), cornerRadius(10), padding(8, 2, 8, 2)]}>
              {bold(up, 12)}
            </Box>
          ) : null}
        </Row>
        {word(words)}
      </Column>
    );
    const HIGH = 40;
    const week = (from: number) => (
      <Row verticalAlignment="bottom">
        {t.bars.slice(from, from + 7).map((share, i) => (
          <Row key={String(i)}>
            <Spacer modifiers={[size(12, Math.max(share * HIGH, 3)), background(from + i === t.bars.length - 1 ? look.on : look.off), cornerRadius(3)]} />
            <Spacer modifiers={[width(6)]} />
          </Row>
        ))}
      </Row>
    );
    return (
      <Box modifiers={root(card.link)}>
        <Row modifiers={[fillMaxSize()]}>
          {figure(t.active, t.activeWords, t.activeUp)}
          {figure(t.joined, t.joinedWords, t.joinedUp)}
        </Row>
        <Column verticalAlignment="bottom" modifiers={[fillMaxSize()]}>
          <Row verticalAlignment="bottom" modifiers={[height(HIGH)]}>
            {week(0)}
            {week(7)}
          </Row>
          <Spacer modifiers={[height(4)]} />
          {foot}
        </Column>
      </Box>
    );
  }
  const pairs = card.cells.length > 1 ? [card.cells.slice(0, 2), card.cells.slice(2)] : [];
  return (
    <Box modifiers={root(card.link)}>
      <Row verticalAlignment="bottom">
        {bold(card.n, 36)}
        <Spacer modifiers={[width(10)]} />
        {word(card.words, 15)}
      </Row>
      <Column verticalAlignment="bottom" modifiers={[fillMaxSize()]}>
        {pairs.map((p, i) => (
          <Row key={String(i)}>
            {p.map((c) => (
              <Row key={c.link + c.words} verticalAlignment="center" modifiers={[width(140), openURL(c.link)]}>
                {bold(c.n, 20)}
                <Spacer modifiers={[width(8)]} />
                {word(c.words)}
              </Row>
            ))}
          </Row>
        ))}
        {foot}
      </Column>
    </Box>
  );
};

export const shortLayout = ({ look, card }: LockProps) => {
  'widget';
  const word = (text: string, sp: number) => <Text color={look.dim} maxLines={1} style={{ fontSize: sp }}>{text}</Text>;
  return (
    <Column verticalAlignment="center" modifiers={[fillMaxSize(), background(look.ground), cornerRadius(28), openURL(card ? card.link : 'orbithq://'), padding(16, 6, 16, 6)]}>
      <Text color={look.text} maxLines={1} style={{ fontSize: 15, fontWeight: 'bold' }}>{card ? card.title : 'Orbit HQ'}</Text>
      {card?.tickets ? word(`${card.tickets.n} ${card.tickets.words} for you`, 12) : null}
      {card?.checked ? word(card.checked, 11) : null}
    </Column>
  );
};
