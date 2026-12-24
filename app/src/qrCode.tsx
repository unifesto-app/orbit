import { qr } from '@orbit/contract';
import { useMemo } from 'react';
import Svg, { Path } from 'react-native-svg';

const QUIET = 2; // modules of margin round the QR; what it sits on makes up the rest of the standard's four

// A ticket's QR as one path, a rectangle per run of dark modules in a row: the ticket's own page, and Home's ticket.
export function QrCode({ value, size, ink = '#000' }: { value: string; size: number; ink?: string }) {
  const { d, n } = useMemo(() => {
    const m = qr(value);
    let path = '';
    m.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        if (!row[x]) continue;
        let run = 1;
        while (row[x + run]) run++;
        path += `M${x} ${y}h${run}v1h${-run}z`;
        x += run - 1;
      }
    });
    return { d: path, n: m.length };
  }, [value]);
  return (
    <Svg width={size} height={size} viewBox={`${-QUIET} ${-QUIET} ${n + 2 * QUIET} ${n + 2 * QUIET}`} accessibilityLabel="Ticket QR code">
      <Path d={d} fill={ink} />
    </Svg>
  );
}
