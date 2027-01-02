// A stub torn off its ticket (APP53 S08): a seat and whose it is, or "You're both in". Half the holes are along its top, as
// the other half are on the ticket it came from. And the code slip, a code that's on a booking, in Lilac.
import { alpha, palette } from '@orbit/tokens';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { useLargeText } from '../useLayout';
import { Button } from './Button';
import { curve, gap, type Tone, tone } from './sizes';
import { T } from './T';
import { STUB, ticketCorner } from './ticketSums';
import { Tear } from './Ticket';

/** `say` is its quieter end ("7:12 PM", "Your QR"); `act` is a button there instead. `on` null is an empty seat, which
 * is hardly there. With large text the end goes under the name. */
export function Stub({ name, line, say, act, on, width, ground }: { name: string; line?: string; say?: string; act?: ReactNode; on: Tone | null; width: number; ground?: string }) {
  const large = useLargeText();
  const c = on ? tone[on] : { fill: alpha(palette.pearl, 0.1), text: palette.pearl, soft: alpha(palette.pearl, 0.76) };
  const round = ticketCorner(STUB.off);
  return (
    <View style={[styles.stub, { width, backgroundColor: c.fill, borderBottomLeftRadius: round, borderBottomRightRadius: round }, act !== undefined && styles.acted, large && styles.large]}>
      <View style={large ? styles.full : styles.grow}>
        <T size="name" ink={c.text} numberOfLines={large ? 2 : 1}>
          {name}
        </T>
        {line !== undefined && (
          <T size="small" ink={c.soft} numberOfLines={1}>
            {line}
          </T>
        )}
      </View>
      {act ?? (say !== undefined && (
        <T strong line={1.12} ink={c.text}>
          {say}
        </T>
      ))}
      <Tear at={0} length={width} ground={ground} />
    </View>
  );
}

/** A code that's on: the code, and Remove. */
export function CodeSlip({ code, onRemove, width, busy = false }: { code: string; onRemove: () => void; width: number; busy?: boolean }) {
  return (
    <View style={[styles.slip, { width }]}>
      <T size="name" line={1.12} ink={tone.lilac.text} numberOfLines={1} style={styles.grow}>
        {code}
      </T>
      <Button label="Remove" says={`Remove the code ${code}`} on="lilac" main steady disabled={busy} onPress={onRemove} />
      {[{ left: -NOTCH }, { right: -NOTCH }].map((side, i) => (
        <View key={i} style={[styles.notch, side]} />
      ))}
    </View>
  );
}

const SLIP = 60;
const NOTCH = 8;
const styles = StyleSheet.create({
  stub: { minHeight: STUB.off, overflow: 'hidden', borderCurve: 'continuous', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: gap.row, paddingTop: 4, paddingHorizontal: gap.wide },
  acted: { paddingRight: 10 },
  large: { flexWrap: 'wrap', paddingTop: gap.part, paddingBottom: gap.row, rowGap: gap.small },
  grow: { flex: 1 },
  full: { width: '100%' },
  slip: { height: SLIP, overflow: 'hidden', borderCurve: 'continuous', borderRadius: curve(SLIP * 0.46), flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: gap.part, paddingLeft: 22, paddingRight: 10, backgroundColor: tone.lilac.fill },
  notch: { position: 'absolute', top: SLIP / 2 - NOTCH, width: 2 * NOTCH, height: 2 * NOTCH, borderRadius: NOTCH, backgroundColor: palette.charcoal },
});
