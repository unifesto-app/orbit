import { useWindowDimensions } from 'react-native';

import { layoutOf } from './window';

/** The window's layout, page margin and content width right now (src/window.ts), following a rotate or a resize. */
export function useLayout() {
  const { width } = useWindowDimensions();
  return { width, ...layoutOf(width) };
}
