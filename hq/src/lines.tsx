// The HQ pages' rows and lines, as the take-3 boards draw them (hq-canvas/take3: Users3, User3, Support3, Events3,
// Payment3, AppContent3): list rows with a face, detail lines in outlined groups under a heading, status tags, and the
// glass buttons of the bottom bar. Every digit is Inverter (Figures), as the boards' Figures face has it.
import { DARK_TINT, Glass } from '@orbit/mobile/glass';
import { Figures, layout, Section } from '@orbit/mobile/parts';
import { color, figures, font, stoneAt } from '@orbit/mobile/theme';
import { functional, palette } from '@orbit/tokens';
import { Children, Fragment, isValidElement, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import type { Tone } from './status';

/** Red, for a harmful button's label and a bad tag (iOS's dark red, the boards' .bad). */
export const BAD = functional.love;
/** Room for the bottom bar under a page's last line. */
export const BAR_SPACE = 96;

/** The › on anything that opens. */
export function Chevron() {
  return (
    <Svg width={16} height={16} viewBox="0 0 16 16">
      <Path d="M6 3.5L10.5 8 6 12.5" fill="none" stroke={color.secondary} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

/** A status or role tag: outlined, filled Lilac for what waits on staff (`act`), red for what ended badly. */
export function Tag({ text, tone = 'plain' }: { text: string; tone?: Tone }) {
  return (
    <View style={[s.tag, tone === 'act' && s.tagAct, tone === 'bad' && s.tagBad]}>
      <Text style={[s.tagText, tone === 'act' && s.tagTextAct, tone === 'bad' && s.tagTextBad]}>
        <Figures>{text}</Figures>
      </Text>
    </View>
  );
}

/** The tags under a page's title. */
export function Tags({ children }: { children: ReactNode }) {
  return <View style={s.tags}>{children}</View>;
}

/** A row's initials: a circle for a person, a rounded square for a host, a squarer one for a thing (an event). */
export function Face({ initials, shape = 'person' }: { initials: string; shape?: 'person' | 'host' | 'thing' }) {
  return (
    <View style={[s.face, shape === 'host' && s.faceHost, shape === 'thing' && s.faceThing]}>
      <Text style={s.faceText}>{initials}</Text>
    </View>
  );
}

/** One row of a list: a face (or a thumbnail) as `lead`, a title and its line, and on the right a number with its
 * word ("86 sold", or a bare "₹610"), a tag under it, or a time. `chevron`: a › (the boards draw it on editor lists,
 * EventPeople3 and Slides3). `wrap`: the line under the title in full (a ticket's note). `plain`: that line holds an address,
 * so it's one font, digits too. `spoken`: read out in place of what's drawn. `onLongPress`: a second act on
 * a long press, named for VoiceOver (a ticket's Change status). */
export function ListRow({
  lead,
  title,
  sub,
  tag,
  figure,
  side,
  chevron = false,
  wrap = false,
  plain = false,
  spoken,
  onPress,
  onLongPress,
}: {
  lead?: ReactNode;
  title: string;
  sub?: string;
  tag?: { text: string; tone?: Tone };
  figure?: { value: string; label?: string };
  side?: string;
  chevron?: boolean;
  wrap?: boolean;
  plain?: boolean;
  spoken?: string;
  onPress?: () => void;
  onLongPress?: { label: string; run: () => void };
}) {
  const inner = (
    <>
      {lead}
      <View style={s.tx}>
        <Text style={s.t} numberOfLines={1}>
          <Figures>{title}</Figures>
        </Text>
        {!!sub && (
          <Text style={s.u} numberOfLines={wrap ? undefined : 1}>
            {plain ? sub : <Figures>{sub}</Figures>}
          </Text>
        )}
      </View>
      {(tag || figure || side) && (
        <View style={s.r}>
          {figure && <Text style={s.rNum}>{figure.value}</Text>}
          {!!figure?.label && <Text style={s.rText}>{figure.label}</Text>}
          {tag && <Tag {...tag} />}
          {!!side && (
            <Text style={s.rText}>
              <Figures>{side}</Figures>
            </Text>
          )}
        </View>
      )}
      {chevron && <Chevron />}
    </>
  );
  // Without onPress (a DragList row, whose list takes the taps) a plain row, never read as "dimmed".
  if (!onPress)
    return (
      <View style={s.it} accessible accessibilityLabel={spoken}>
        {inner}
      </View>
    );
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress?.run}
      accessibilityRole="button"
      accessibilityLabel={spoken}
      accessibilityActions={onLongPress && [{ name: 'longpress', label: onLongPress.label }]}
      onAccessibilityAction={onLongPress && ((e) => e.nativeEvent.actionName === 'longpress' && onLongPress.run())}
      style={({ pressed }) => [s.it, pressed && s.pressed]}
    >
      {inner}
    </Pressable>
  );
}

/** Detail lines in a group, under a heading when given (40 above it, 16 to the group); hairlines between, a brighter one
 * above a total. With no title, `style` places it (the first group on a page: { marginTop: 24 }). */
export function Group({ title, style, children }: { title?: string; style?: ViewStyle; children: ReactNode }) {
  const lines = Children.toArray(children); // drops the false and null of lines shown only sometimes
  return (
    <>
      {title && <Section title={title} />}
      <View style={[s.grp, style]}>
        {lines.map((line, i) => (
          // toArray's own key, set by each line's place in the source, so a line shown only sometimes doesn't remount
          // the lines after it (closing an open PickLine or DateLine sheet).
          <Fragment key={isValidElement(line) && line.key !== null ? line.key : i}>
            {i > 0 && <View style={[s.rule, isValidElement<{ total?: boolean }>(line) && line.props.total && s.ruleTotal]} />}
            {line}
          </Fragment>
        ))}
      </View>
    </>
  );
}

/** One line in a Group: its label (and a smaller line under it), and its value on the right. `figure`: the value is a
 * number or money, in Inverter and full white. `total`: the sum a statement adds up to. `lead`: a tick before the label;
 * `right`: a switch in place of the value. `onPress` adds the ›. `checked`: a tick line, read as a checkbox. `link`: its press
 * leaves the app, so it's read as a link. `plain`: its smaller line and value are an address, in one font, digits too. */
export function Line({
  label,
  sub,
  value,
  figure = false,
  total = false,
  muted = false,
  lead,
  right,
  onPress,
  chevron = !!onPress,
  checked,
  link = false,
  plain = false,
  spoken,
}: {
  label: string;
  sub?: string;
  value?: string;
  figure?: boolean;
  total?: boolean;
  muted?: boolean;
  lead?: ReactNode;
  right?: ReactNode;
  onPress?: () => void;
  chevron?: boolean;
  checked?: boolean;
  link?: boolean;
  plain?: boolean;
  spoken?: string;
}) {
  const inner = (
    <>
      {lead}
      <View style={s.k}>
        <Text style={[s.kText, total && s.kTotal, muted && s.muted]}>
          <Figures>{label}</Figures>
        </Text>
        {!!sub && (
          <Text style={s.kSub}>
            {plain ? sub : <Figures>{sub}</Figures>}
          </Text>
        )}
      </View>
      {!!value &&
        (figure ? (
          <Text style={s.vNum}>{value}</Text>
        ) : (
          <Text style={s.v}>
            {plain ? value : <Figures>{value}</Figures>}
          </Text>
        ))}
      {right}
      {chevron && <Chevron />}
    </>
  );
  // A line that does nothing is a plain row, read as one (not "dimmed"); with a control in `right` (a switch) the row
  // steps aside so VoiceOver reaches the control.
  if (!onPress)
    return (
      <View style={s.ln} accessible={!right} accessibilityLabel={spoken}>
        {inner}
      </View>
    );
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={checked !== undefined ? 'checkbox' : link ? 'link' : 'button'}
      accessibilityState={checked !== undefined ? { checked } : undefined}
      accessibilityLabel={spoken}
      style={({ pressed }) => [s.ln, pressed && s.pressed]}
    >
      {inner}
    </Pressable>
  );
}

/** The bar floating at the foot of a page: one or two Buttons side by side. Leave BAR_SPACE under the page's content. */
export function ActionBar({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return <View style={[s.bar, { bottom: Math.max(22, insets.bottom) }]}>{children}</View>;
}

/** A wide glass button, 52 tall: in the bottom bar, a sheet's foot, or alone under a list ("Add a person", `dark`). `bad`:
 * the red label of a harmful act (Suspend). Off while `disabled`; `busy` holds it off with a spinner for its label. */
export function Button({
  label,
  onPress,
  bad = false,
  dark = false,
  disabled = false,
  busy = false,
}: {
  label: string;
  onPress: () => void;
  bad?: boolean;
  dark?: boolean;
  disabled?: boolean;
  busy?: boolean;
}) {
  const off = disabled || busy;
  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: off, busy }}
      style={({ pressed }) => [s.btnWrap, disabled && s.off, pressed && s.pressed]}
    >
      <Glass tint={dark ? DARK_TINT : undefined} style={s.btn}>
        {busy ? (
          <ActivityIndicator color={color.text} />
        ) : (
          <Text style={[s.btnText, bad && s.badText]}>
            <Figures>{label}</Figures>
          </Text>
        )}
      </Glass>
    </Pressable>
  );
}

/** A button (or two) on its own under a list, 32 below it. */
export function Buttons({ children }: { children: ReactNode }) {
  return <View style={s.under}>{children}</View>;
}

const FACE = 44;

const s = StyleSheet.create({
  pressed: { opacity: 0.7 },
  off: { opacity: 0.4 },
  muted: { color: color.secondary },
  tag: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, borderWidth: 1, borderColor: stoneAt(0.24) },
  tagAct: { backgroundColor: color.accent, borderColor: color.accent },
  tagBad: { borderColor: `${BAD}80` },
  tagText: { fontFamily: font.label, fontSize: 12, lineHeight: 16, color: color.text },
  tagTextAct: { color: color.onAccent },
  tagTextBad: { color: BAD },
  tags: { marginTop: layout.heading, marginHorizontal: layout.side, flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  face: { width: FACE, height: FACE, borderRadius: FACE / 2, backgroundColor: color.fill, justifyContent: 'center', alignItems: 'center' },
  faceHost: { borderRadius: 12, backgroundColor: palette.indigo },
  faceThing: { borderRadius: 6, backgroundColor: palette.indigo },
  faceText: { fontFamily: font.title, fontSize: 15, color: color.text },
  it: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  tx: { flex: 1, minWidth: 0, gap: 4 },
  t: { fontFamily: font.text, fontSize: 16, lineHeight: 22, color: color.text },
  u: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  r: { flexShrink: 0, alignItems: 'flex-end', gap: 6 },
  rNum: { ...figures, fontSize: 16, lineHeight: 20, color: color.text },
  rText: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  grp: { marginHorizontal: layout.side, paddingVertical: 2, borderWidth: 1, borderColor: stoneAt(0.12), borderRadius: 33, borderCurve: 'continuous' },
  rule: { marginHorizontal: 16, height: 1, backgroundColor: stoneAt(0.12) },
  ruleTotal: { backgroundColor: stoneAt(0.4) },
  ln: { marginHorizontal: 16, minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12 },
  k: { flex: 1, minWidth: 0, paddingVertical: 14 },
  kText: { fontFamily: font.text, fontSize: 16, lineHeight: 22, color: color.text },
  kTotal: { fontFamily: font.label },
  kSub: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  v: { maxWidth: '60%', fontFamily: font.text, fontSize: 14, lineHeight: 20, color: color.secondary, textAlign: 'right' },
  vNum: { maxWidth: '60%', ...figures, fontSize: 16, lineHeight: 20, color: color.text, textAlign: 'right' },
  bar: { position: 'absolute', left: layout.float, right: layout.float, flexDirection: 'row', gap: 8 },
  btnWrap: { flex: 1 },
  btn: { height: layout.button, borderRadius: layout.button / 2, justifyContent: 'center', alignItems: 'center', overflow: 'hidden' },
  btnText: { fontFamily: font.title, fontSize: 16, color: color.text },
  badText: { color: BAD },
  under: { marginTop: 32, marginHorizontal: layout.side, flexDirection: 'row', gap: 8 },
});
