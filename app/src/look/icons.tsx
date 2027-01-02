// The redraw's line icons (docs/design/app), 24 by 24 in the drawings' own strokes. Each slice adds the ones it needs.
import Svg, { Circle, Path } from 'react-native-svg';

const LINES = {
  back: 'm15 5-7 7 7 7',
  close: 'M6 6l12 12M18 6 6 18',
  save: 'm12 3.8 2.5 5.2 5.7.8-4.1 4 1 5.7L12 16.8l-5.1 2.7 1-5.7-4.1-4 5.7-.8z',
  fewer: 'M5 12h14',
  more: 'M12 5v14M5 12h14',
} as const;
export type LineName = keyof typeof LINES | 'dots';

export function Line({ name, size = 21, color, full = false }: { name: LineName; size?: number; color: string; full?: boolean }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill={full ? color : 'none'}>
      {name === 'dots' ? (
        [5.5, 12, 18.5].map((x) => <Circle key={x} cx={x} cy={12} r={1.9} fill={color} />)
      ) : (
        <Path d={LINES[name]} stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
      )}
    </Svg>
  );
}
