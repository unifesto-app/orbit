// The Door's widget on Android, drawn with Glance: the phone's own font, and no Live Activity. The rules are
// doorLayout.tsx's. Glance knows only a few modifiers (expo-widgets' ExpoWidgetEmittableTree.kt) and skips the rest.
import { Column, Image, Row, Spacer, Text } from '@expo/ui/jetpack-compose';
import { background, cornerRadius, fillMaxSize, height, openURL, paddingAll, size, width } from '@expo/ui/jetpack-compose/modifiers';

import type { DoorProps } from './doorLayout';

export const doorWidget = ({ look, door }: DoorProps) => {
  'widget';
  if (!door) {
    return (
      <Column modifiers={[fillMaxSize(), background(look.ground), cornerRadius(28), openURL('orbitlaunch://'), paddingAll(16)]}>
        <Text color={look.ink} style={{ fontSize: 18, fontWeight: 'bold' }}>Open a door in Event Partner</Text>
      </Column>
    );
  }
  return (
    <Column verticalAlignment="center" modifiers={[fillMaxSize(), background(look.ground), cornerRadius(28), openURL(door.link), paddingAll(16)]}>
      <Row verticalAlignment="bottom">
        <Text color={look.ink} maxLines={1} style={{ fontSize: 44, fontWeight: 'bold' }}>{String(door.in)}</Text>
        <Spacer modifiers={[width(6)]} />
        <Text color={look.ink} maxLines={1} style={{ fontSize: 13 }}>{`in of ${door.of}`}</Text>
      </Row>
      <Spacer modifiers={[height(8)]} />
      <Row verticalAlignment="center">
        {door.photo ? <Image source={{ uri: door.photo }} contentScale="fit" contentDescription={null} modifiers={[size(48, 48)]} /> : null}
        {door.photo ? <Spacer modifiers={[width(8)]} /> : null}
        <Text color={look.ink} maxLines={2} style={{ fontSize: 15, fontWeight: 'bold' }}>{door.title}</Text>
      </Row>
    </Column>
  );
};
