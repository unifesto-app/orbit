// The redraw's line icons (docs/design/app), 24 by 24 in the drawings' own strokes. Each slice adds the ones it needs.
import Svg, { Circle, Path } from 'react-native-svg';

const LINES = {
  back: 'm15 5-7 7 7 7',
  close: 'M6 6l12 12M18 6 6 18',
  save: 'm12 3.8 2.5 5.2 5.7.8-4.1 4 1 5.7L12 16.8l-5.1 2.7 1-5.7-4.1-4 5.7-.8z',
  fewer: 'M5 12h14',
  more: 'M12 5v14M5 12h14',
  home: 'M4.5 11 12 4.5 19.5 11v7.5a1 1 0 0 1-1 1h-4.2v-5h-4.6v5H5.5a1 1 0 0 1-1-1z',
  bell: 'M6.2 16.5V11a5.8 5.8 0 0 1 11.6 0v5.5l1.4 1.8H4.8zM10.2 20.6h3.6',
  person: 'M12 12.2a3.7 3.7 0 1 0 0-7.4 3.7 3.7 0 0 0 0 7.4zM4.8 19.6c1.2-3 4-4.6 7.2-4.6s6 1.6 7.2 4.6',
  search: 'M17.5 11a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0zM16 16l4 4',
  tick: 'm5 12.5 4.5 4.5L19 7.5',
  locate: 'M18.5 12a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0zM12 2.8v2.7M12 18.5v2.7M2.8 12h2.7M18.5 12h2.7M13.2 12a1.2 1.2 0 1 1-2.4 0 1.2 1.2 0 0 1 2.4 0z',
} as const;
export type LineName = keyof typeof LINES | 'dots';

export function Line({ name, size = 21, color, full = false, weight = 1.8 }: { name: LineName; size?: number; color: string; full?: boolean; weight?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill={full ? color : 'none'}>
      {name === 'dots' ? (
        [5.5, 12, 18.5].map((x) => <Circle key={x} cx={x} cy={12} r={1.9} fill={color} />)
      ) : (
        <Path d={LINES[name]} stroke={color} strokeWidth={weight} strokeLinecap="round" strokeLinejoin="round" />
      )}
    </Svg>
  );
}
