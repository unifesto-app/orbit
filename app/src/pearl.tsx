// The Pearl ticket (owner, 24 Dec 2026), shared by an event's ticket (src/app/ticket/[id].tsx) and a slot's at a place
// to play (src/app/slot-ticket/[id].tsx): the QR scanned at the door with its code, a dashed tear, and the stub, which
// opens what it's for. And the page round it: on a tablet the ticket is 480 wide in the middle; in landscape the rest
// sits beside it.
import { palette } from '@orbit/tokens';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { spacedCode } from './account/rules';
import { GUTTER, PAGE_TOP } from './page';
import { QrCode } from './qrCode';
import { BackBar, Figures, TOP } from './rows';
import { color, figures, font, groundAt, space } from './theme';
import { useLayout } from './useLayout';

export type Face = {
  qr: string | null; // null once it's cancelled
  code: string | null;
  gives: ReactNode; // under the QR: "Admits 2", a team's "Admits 1 · Bit Happens", "5-a-side football"
  checkIn?: string; // once anyone on it is in: "You’re in · 7:12 PM"
  status?: string; // in the QR's place: "Cancelled"
  // The stub.
  picture: ReactNode; // 60 wide
  host?: string;
  title: string;
  when: string;
  area: string;
  soon: boolean; // "see you soon"
  label: string; // the stub, read out
  hint: string;
  onPress: () => void;
};

// The gate's half and the stub, on Pearl. `w` wide, its QR in proportion.
function PearlTicket({ t, w }: { t: Face; w: number }) {
  return (
    <View style={[styles.ticket, { width: w }]}>
      <View style={styles.gate}>
        {t.qr && t.code ? (
          <>
            <QrCode value={t.qr} size={Math.round((w * 260) / 350)} ink={color.ground} />
            <Text style={styles.admits}>{t.gives}</Text>
            <Text style={styles.code} selectable accessibilityLabel={`Ticket code ${t.code.split('').join(' ')}`}>
              {spacedCode(t.code)}
            </Text>
            {t.checkIn && (
              <Text style={styles.admits}>
                <Figures text={t.checkIn} />
              </Text>
            )}
          </>
        ) : (
          <Text style={styles.status}>{t.status}</Text>
        )}
      </View>
      {/* A dashed box clipped to its top edge: a dashed line on one side alone isn't drawn on both platforms. */}
      <View>
        <View style={styles.tear}>
          <View style={styles.dashes} />
        </View>
        <View style={[styles.notch, { left: -NOTCH / 2 }]} />
        <View style={[styles.notch, { right: -NOTCH / 2 }]} />
      </View>
      <Pressable onPress={t.onPress} accessibilityRole="button" accessibilityLabel={t.label} accessibilityHint={t.hint} style={({ pressed }) => [styles.stub, pressed && styles.pressed]}>
        {t.picture}
        <View style={styles.stubText}>
          {!!t.host && <Text style={styles.host} numberOfLines={1}>{t.host}</Text>}
          <Text style={styles.title} numberOfLines={2}>{t.title}</Text>
          <Text style={styles.when}>{t.when}</Text>
          <View style={styles.foot}>
            <Text style={[styles.area, styles.grow]} numberOfLines={1}>{t.area}</Text>
            {t.soon && (
              <Text style={styles.script} maxFontSizeMultiplier={1.2} accessible={false} importantForAccessibility="no">see you soon</Text>
            )}
          </View>
        </View>
      </Pressable>
    </View>
  );
}

/** The page: `said` (the host's word, Loved it) above the ticket, then the rest under it, or all beside it in landscape. */
export function TicketPage({ face, said, children }: { face: Face; said?: ReactNode; children: ReactNode }) {
  const { width, layout } = useLayout();
  const insets = useSafeAreaInsets();
  const wide = layout === 'landscape';
  const w = layout === 'phone' ? width - 40 : wide ? 460 : 480;
  return (
    <View style={styles.screen}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          { flexGrow: 1, paddingTop: insets.top + (layout === 'phone' ? TOP + space.small : PAGE_TOP), paddingBottom: insets.bottom + space.big },
          wide ? styles.beside : styles.column,
        ]}>
        {wide ? (
          <>
            <PearlTicket t={face} w={w} />
            <View style={styles.side}>
              {said}
              {children}
            </View>
          </>
        ) : (
          <View style={{ width: w, gap: space.big }}>
            {said}
            <PearlTicket t={face} w={w} />
            {children}
          </View>
        )}
      </ScrollView>
      <BackBar dark />
    </View>
  );
}

/** A line of what the booking is, in a FactCard. */
export function Detail({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.detail} accessible>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.value}><Figures text={value} /></Text>
    </View>
  );
}

/** What can be done with it: small pills in a row, small on a phone only. */
export function useActions() {
  const { layout } = useLayout();
  return { size: layout === 'phone' ? ('small' as const) : ('normal' as const), row: [styles.actions, layout === 'landscape' && styles.start] };
}
/** The page's one wide pill, which brings the page's margins. */
export const LastPill = ({ children }: { children: ReactNode }) => <View style={styles.last}>{children}</View>;

export const mapsUrl = (q: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;

const NOTCH = 18;
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.ground },
  grow: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.7 },
  column: { alignItems: 'center' },
  beside: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 40, gap: GUTTER },
  side: { flex: 1, maxWidth: 520, gap: space.big },

  ticket: { borderCurve: 'continuous', borderRadius: 16, backgroundColor: palette.pearl },
  gate: { alignItems: 'center', paddingTop: space.big, paddingHorizontal: 16, paddingBottom: NOTCH },
  admits: { marginTop: 14, textAlign: 'center', fontFamily: font.title, fontSize: 15, lineHeight: 20, color: color.ground },
  // The code in two halves, spaced out so it reads aloud cleanly.
  code: { marginTop: 4, ...figures, fontSize: 20, lineHeight: 26, letterSpacing: 3, color: color.ground },
  status: { marginVertical: space.big, fontFamily: font.title, fontSize: 17, lineHeight: 22, textAlign: 'center', color: color.ground },
  tear: { height: 1.5, marginHorizontal: 14, overflow: 'hidden' },
  dashes: { height: 4, borderWidth: 1.5, borderStyle: 'dashed', borderColor: groundAt(0.22) },
  // Half in and half out of the ticket at each end of its tear.
  notch: { position: 'absolute', top: (1.5 - NOTCH) / 2, width: NOTCH, height: NOTCH, borderRadius: NOTCH / 2, backgroundColor: color.ground },
  stub: { flexDirection: 'row', gap: 14, padding: 14 },
  stubText: { flex: 1, minWidth: 0, gap: 3 },
  host: { fontFamily: font.medium, fontSize: 12, lineHeight: 17, color: groundAt(0.66) },
  title: { fontFamily: font.title, fontSize: 17, lineHeight: 22, color: color.ground },
  when: { ...figures, fontSize: 14, lineHeight: 19, color: color.ground },
  foot: { flexDirection: 'row', alignItems: 'center', gap: space.small },
  area: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: groundAt(0.66) },
  script: { marginVertical: -4, fontFamily: font.script, fontSize: 26, lineHeight: 30, color: groundAt(0.55) },

  detail: { minHeight: 20, flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 16 },
  label: { fontFamily: font.text, fontSize: 14, lineHeight: 20, color: color.secondary },
  value: { flexShrink: 1, textAlign: 'right', fontFamily: font.medium, fontSize: 15, lineHeight: 20, color: color.text },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space.small },
  start: { justifyContent: 'flex-start' },
  last: { marginHorizontal: -20 }, // a wide pill brings the page's margins
});
