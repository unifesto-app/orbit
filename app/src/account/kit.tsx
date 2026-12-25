// The pieces every Account screen is built from. A page is the pushed-page back bar, its title beside Back, over a
// scroll; settings are open rows on the page with hairlines between (Rows; owner, 24 Dec 2026, cards until then). A row
// may lead with an icon in Stone and end with a > when it opens a screen, or a ↗ when it opens the web (owner, 19 Nov
// 2026: "if external then top right direction arrow"). Buttons are frosted pills with white labels, never squared: dark
// ones, and a lighter one for the page's main action. A chip's pick is an accent dot, never accent text.
import { Children, Fragment, type ReactNode, isValidElement, useEffect, useState } from 'react';
import { alpha, palette } from '@orbit/tokens';
import { Animated, Platform, Pressable, RefreshControl, StyleSheet, Switch, Text, TextInput, type TextInputProps, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DARK_TINT, Glass } from '../glass';
import { Icon, type IconName } from '../icons';
import { BackBar, Figures, Section, TOP, Verified } from '../rows';
import { needsAccount } from '../session';
import type { Contact } from '../signin';
import { around, color, figures, font, radius, space, stoneAt } from '../theme';
import { useLayout } from '../useLayout';

// Room in every card (owner, 15 Nov 2026: "add proper spacing and padding to cards"): 16 inside and 16 between rows,
// as the event page's When and where and FAQ cards got for the same words. Corners nest outward: 6 + 16 = 22, rim 24.
export const PAD = 16;
// Account's frosted rim is 1px, half the app's (owner, 15 Nov 2026: "change rim to 1px"), on cards and photos alike.
export const EDGE = 1;
const FACE = around(radius.sm, PAD);
export const RIM = around(FACE, EDGE); // a card's outer corner, also the Account panel's bottom corners
const ROW = 28; // a row's least height; with half the gap above and below as hitSlop, a 44pt tap target
const SLOP = { top: PAD / 2, bottom: PAD / 2 };
const ICON = 22; // a row's icon
const ICON_GAP = 12; // from the icon to its label

const PANE = 640; // the widest a tablet's page is drawn beside the menu
const PANE_PAD = 12; // with a phone's 20 margins, 32 each side

const END = 400; // how near the end a list reads its next page

// Words as they are, their numbers in figures; an email keeps its own face.
const words = (x: ReactNode) => (typeof x === 'string' && !x.includes('@') ? <Figures text={x} /> : x);

// A screen pushed over the tabs: the frosted back circle pinned on top with the title beside it, over the content.
// `pane` is a tablet's Account (src/account/page.tsx), where the menu beside it has Back: the title is bigger and at the
// top of a column down the middle. The content sits at the same place in the tree either way, so nothing typed is lost
// when the window's width changes.
export function Page({
  title,
  bar,
  children,
  refresh,
  onEnd,
  pane = false,
}: {
  title?: string;
  bar?: ReactNode; // at the back bar's right, as a saved list's ⋯ menu
  children: ReactNode;
  refresh?: { refreshing: boolean; onRefresh: () => void }; // pull to refresh
  onEnd?: () => void; // the page's end is near: a list reads its next page
  pane?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const [scrollY] = useState(() => new Animated.Value(0));
  const top = pane ? insets.top + space.small : insets.top + TOP + (title ? space.small : 0);
  return (
    <View style={styles.screen}>
      <Animated.ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets // iOS: the keyboard never covers a field or the button under it
        scrollEventThrottle={16}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], {
          useNativeDriver: true,
          listener: onEnd
            ? ({ nativeEvent: n }: { nativeEvent: { layoutMeasurement: { height: number }; contentOffset: { y: number }; contentSize: { height: number } } }) =>
                n.layoutMeasurement.height + n.contentOffset.y >= n.contentSize.height - END && onEnd()
            : undefined,
        })}
        refreshControl={refresh && <RefreshControl {...refresh} tintColor={color.secondary} progressViewOffset={insets.top + TOP} />}
        contentContainerStyle={[styles.content, { paddingTop: top, paddingBottom: insets.bottom + space.big }, pane && styles.pane]}>
        {pane && (!!title || !!bar) && (
          <View style={styles.paneHead}>
            <Text style={[styles.title, styles.grow]} accessibilityRole="header">
              {title}
            </Text>
            {bar}
          </View>
        )}
        {children}
      </Animated.ScrollView>
      {!pane && (
        <BackBar scrollY={scrollY} title={title} dark>
          {bar}
        </BackBar>
      )}
    </View>
  );
}

// The frosted glass panel at the top of Account and the profile (owner, 15 Nov 2026: "add 4:3 glass bg in account
// page", "add radial orbit kind tint to the card of app accent"): edge to edge from the top of the screen, its contents
// under the back bar, Iris glowing up from its bottom centre. `grown` (the profile) has room for the photo grown 72 → 96
// (Take 1, 19 Nov 2026). Native glass rounds every corner alike, so the glass runs STRETCH above the screen, where its
// top corners can't be seen even as the page bounces. Put it first in a Page. No space dots (owner, 19 Nov 2026:
// "remove space dots, completely"). Beside a tablet's menu there's no panel, only its contents.
const STRETCH = 400;
export function Panel({ grown = false, children }: { grown?: boolean; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const { layout } = useLayout();
  if (layout !== 'phone') return <View style={styles.bareHead}>{children}</View>;
  const lift = insets.top + TOP; // how far down Page starts its content; the panel starts above that, at the top
  return (
    <View style={[styles.panel, { minHeight: lift + 200, marginTop: -lift, paddingTop: lift }, grown && { paddingTop: lift + 46, paddingBottom: 16 }]}>
      <Glass style={styles.panelGlass} tint={DARK_TINT} />
      <View style={styles.panelGlow} />
      {children}
    </View>
  );
}

// Rows under a section heading when it has one, a hairline between them, in the middle of the gap (owner, 15 Nov 2026:
// "add hairline"). A card, or `open`: no card, the rows on the page.
// `flush` drops its own margins, for one inside a sheet, which keeps the page's margin already.
// `indent` sets where the hairlines start, for rows whose `lead` isn't an icon (the profile's host logos).
type GroupProps = {
  title?: string;
  right?: ReactNode; // at the heading's right end
  flush?: boolean;
  open?: boolean; // no card (the ways to pay; owner, 24 Dec 2026)
  tall?: boolean; // Account's own open rows (Rows): 44 each, the hairline's gap in that
  indent?: number;
  children: ReactNode;
};
export function Group({ title, right, flush = false, open = false, tall = false, indent: lead, children }: GroupProps) {
  const rows = Children.toArray(children); // drops the false and null of rows shown only sometimes
  // With icons, the hairline starts where the text does, as in iOS Settings.
  const indent = lead ?? (rows.some((r) => isValidElement<{ icon?: IconName }>(r) && !!r.props.icon) ? ICON + ICON_GAP : 0);
  const outer = [!title && !flush && styles.spaced, flush && styles.flush];
  const face = (
    <View style={open ? [styles.open, tall && styles.tall, outer] : styles.face}>
      {rows.map((row, i) => (
        <Fragment key={i}>
          {i > 0 && <View style={[styles.hairline, tall && styles.tallLine, { marginLeft: indent }]} />}
          {tall ? <View style={styles.tallRow}>{row}</View> : row}
        </Fragment>
      ))}
    </View>
  );
  return (
    <>
      {title && <Section title={title} right={right} />}
      {open ? face : <Glass style={[styles.rim, outer]}>{face}</Glass>}
    </>
  );
}

/** Account's rows, open on the page (owner, 24 Dec 2026). */
export const Rows = (props: Omit<GroupProps, 'open' | 'tall'>) => <Group {...props} open tall />;

// One line of a group: an icon on the left, in Stone (each in its own colour until 24 Dec 2026), a label (and a grey
// note under it), a grey value on the right, or a control. A row that opens something is pressable as a whole.
export function Row({
  icon,
  lead,
  label,
  verified,
  note,
  value,
  right,
  chevron = false,
  external = false,
  checked,
  picked,
  disabled = false,
  onPress,
}: {
  icon?: IconName;
  lead?: ReactNode; // a mark in place of the icon, as Google's on the sign-in sheet
  label: string;
  verified?: boolean; // a host's name, on one line, with the tick after it when true (the profile's hosts)
  note?: ReactNode; // a string gets its numbers in figures; in anything else they go in a nested figures Text
  value?: ReactNode; // the same
  right?: ReactNode;
  chevron?: boolean; // a > at the right, saying it opens a screen
  external?: boolean; // a ↗ there instead: it opens the web
  checked?: boolean; // a row that ticks, as a list in the heart's modal: a checkbox to screen readers
  picked?: boolean; // one of a choice, as a way to pay: the accent dot when it's the one, a radio to screen readers
  disabled?: boolean; // faded and not pressable while a request is out, as the sign-in sheet's ways in
  onPress?: () => void;
}) {
  const body = (
    <>
      {icon && !lead && (
        <View style={styles.icon}>
          <Icon name={icon} size={ICON} color={color.text} />
        </View>
      )}
      {lead}
      <View style={[styles.grow, styles.lines]}>
        {verified !== undefined ? (
          <View style={styles.named}>
            <Text style={[styles.label, styles.shrink]} numberOfLines={1}>
              {label}
            </Text>
            {verified && <Verified size={16} />}
          </View>
        ) : (
          <Text style={styles.label}>{label}</Text>
        )}
        {!!note && <Text style={styles.note}>{words(note)}</Text>}
      </View>
      {value !== undefined && (
        <Text style={styles.value} numberOfLines={1}>
          {words(value)}
        </Text>
      )}
      {right}
      {picked && <View style={styles.pickDot} />}
      {(chevron || external) && <Icon name={external ? 'external' : 'chevron'} size={14} color={color.secondary} />}
    </>
  );
  return onPress ? (
    <Pressable
      onPress={onPress}
      accessibilityRole={picked !== undefined ? 'radio' : checked === undefined ? 'button' : 'checkbox'}
      disabled={disabled}
      accessibilityState={picked !== undefined ? { checked: picked, disabled } : checked === undefined ? { disabled } : { checked, disabled }}
      hitSlop={SLOP}
      style={({ pressed }) => [styles.row, pressed && styles.pressed, disabled && styles.disabled]}>
      {body}
    </Pressable>
  ) : (
    <View style={styles.row}>{body}</View>
  );
}

// A switch: the accent on the track when on (an element, never text).
export function Toggle({ value, onChange, label }: { value: boolean; onChange: (on: boolean) => void; label: string }) {
  return (
    <Switch
      value={value}
      onValueChange={onChange}
      accessibilityLabel={label}
      trackColor={{ true: color.accent, false: color.track }}
      ios_backgroundColor={color.track}
      thumbColor={value ? color.onAccent : color.text}
    />
  );
}

// Every button: frosted glass, a white label, fully round. `size` small is the 32pt pill; wide spans the page. The small
// ones are dark; a bigger one is the lighter pill, a page's main action, unless it's `dark` (owner, 24 Dec 2026).
export function Pill({
  label,
  onPress,
  size = 'normal',
  muted = false,
  dark = size === 'small',
  disabled = false,
  accessibilityLabel,
}: {
  label: string;
  onPress?: () => void;
  size?: 'small' | 'normal' | 'wide';
  muted?: boolean; // a grey label, for a state rather than an action ("Following")
  dark?: boolean;
  disabled?: boolean;
  accessibilityLabel?: string; // when the label alone doesn't say what it acts on (a row's "Turn on")
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || !onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      hitSlop={size === 'small' ? 6 : 0}
      style={[size === 'wide' && styles.wideWrap, disabled && styles.disabled]}>
      <Glass style={styles[size]} tint={dark ? DARK_TINT : undefined}>
        <Text style={[size === 'small' ? styles.smallText : styles.pillText, muted && styles.mutedText]}>{label}</Text>
      </Glass>
    </Pressable>
  );
}

// A pick among a few: frosted like every button, its pick shown by an accent dot (as Search's chips).
export function Chips<T extends string>({ options, value, onChange }: { options: readonly T[]; value: T | null; onChange: (v: T) => void }) {
  return (
    <View style={styles.chips}>
      {options.map((o) => (
        <Pressable key={o} onPress={() => onChange(o)} accessibilityRole="button" accessibilityState={{ selected: o === value }}>
          <Glass style={styles.chip} tint={DARK_TINT}>
            {o === value && <View style={styles.dot} />}
            <Text style={styles.chipText}>{o}</Text>
          </Glass>
        </Pressable>
      ))}
    </View>
  );
}

// A text field: its label, then a frosted pill like the search box (owner: "also squared search"). `prefix` is fixed text
// before what's typed, behind a hairline, as +91 on the WhatsApp number (sign-in Take 1, owner, 25 Nov 2026).
// `lead`: a mark before the text, as a UPI ID's app logo.
// `num`: it takes a number or a date, so what's typed is in figures (the placeholder keeps the text face).
export function Field({ label, prefix, lead, num = false, ...input }: TextInputProps & { label: string; prefix?: string; lead?: ReactNode; num?: boolean }) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <Glass style={[styles.input, input.multiline && styles.area, (!!prefix || !!lead) && styles.prefixed]} tint={DARK_TINT}>
        {!!prefix && <Text style={styles.prefix}>{prefix}</Text>}
        {lead}
        <TextInput
          style={[styles.inputText, input.multiline && styles.areaText, (!!prefix || !!lead) && styles.grow, num && !!input.value && styles.inputNum]}
          placeholderTextColor={color.secondary}
          keyboardAppearance="dark"
          accessibilityLabel={label}
          {...input}
        />
      </Glass>
    </View>
  );
}

// The 6-digit code (the sign-in sheet, and changing your number or email): it goes on by itself once the sixth digit is
// in; iOS offers an emailed or texted code above the keyboard (not a WhatsApp one). A wrong one clears for another try.
// Resend waits as long as the API says (30 seconds, User doc). `onChange` shows Change number or Change email.
// A code that didn't go (refused, or typed while a resend was out) clears for another try.
// Six cells (sign-in Take 1, owner, 25 Nov 2026: "Build Take 1"), each digit in its own frosted pill, the next one
// ringed in the accent with a caret. One field lies over all six, its text and caret hidden, so autofill, paste and the
// keyboard work as on any field; the cells only show what it holds.
// ponytail: the caret is steady; it could blink (with Reduce Motion respected) if it reads as stuck.
const CODE = 6;
const CELL = 48; // at most: 6 cells and 5 small gaps make 328, inside a 390 phone's margins; a narrower one shrinks them
export function Code({
  to,
  wait,
  onCode,
  onResend,
  onChange,
}: {
  to: Contact;
  wait: number;
  onCode: (code: string) => Promise<boolean | null>;
  onResend: () => Promise<number | null>;
  onChange?: () => void;
}) {
  const [code, setCode] = useState('');
  const [focused, setFocused] = useState(true); // autoFocus: the next cell is ringed while the keyboard is up
  // Counted against the clock, not ticks: timers stop while they're in WhatsApp reading the code.
  const [until, setUntil] = useState(() => Date.now() + wait * 1000);
  const [now, setNow] = useState(Date.now);
  const left = Math.max(0, Math.ceil((until - now) / 1000));
  useEffect(() => {
    if (!left) return;
    const t = setTimeout(() => setNow(Date.now()), 1000);
    return () => clearTimeout(t);
  }, [left, now]);
  const waitFor = (s: number) => {
    setUntil(Date.now() + s * 1000);
    setNow(Date.now());
  };
  return (
    <View style={styles.code}>
      <View style={styles.cells}>
        {Array.from({ length: CODE }, (_, i) => (
          // Hidden from screen readers: the field over them says the code.
          <Glass key={i} style={styles.cell} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {code[i] !== undefined ? <Text style={styles.cellText}>{code[i]}</Text> : focused && i === code.length && <View style={styles.caret} />}
            {focused && i === code.length && <View style={styles.cellOn} />}
          </Glass>
        ))}
        <TextInput
          value={code}
          onChangeText={(t) => {
            const digits = t.replace(/\D/g, '').slice(0, CODE);
            setCode(digits);
            if (digits.length === CODE) void onCode(digits).then((ok) => ok !== true && setCode('')); // refused, or another request was out
          }}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={styles.codeInput}
          // Android hides the cursor by colour: caretHidden there also takes away long-press Paste.
          caretHidden={Platform.OS === 'ios'}
          cursorColor="transparent"
          selectionHandleColor="transparent"
          selectionColor="transparent"
          keyboardType="number-pad"
          textContentType="oneTimeCode"
          autoComplete="one-time-code"
          keyboardAppearance="dark"
          maxLength={CODE}
          autoFocus
          accessibilityLabel={`${CODE}-digit code`}
        />
      </View>
      <View style={styles.codePair}>
        <Pill
          label={left ? `Resend in ${left}s` : 'Resend code'}
          size="small"
          disabled={left > 0}
          onPress={() => void onResend().then((s) => s !== null && waitFor(s))}
        />
        {onChange && <Pill label={to.kind === 'phone' ? 'Change number' : 'Change email'} size="small" onPress={onChange} />}
      </View>
    </View>
  );
}

// Grey text under a page's title when the page has nothing to list yet. The only text that isn't a title or a value:
// descriptions are gone from Account (owner, 15 Nov 2026: "keep only titles remove all descriptions").
export function Note({ children }: { children: ReactNode }) {
  return <Text style={styles.pageNote}>{words(children)}</Text>;
}

// Signed out, where your own things would be (Tickets, Saved, Following, Event Request): one line, and Sign in, which
// opens the sign-in sheet over the page; once signed in, the page fills in under it (src/session.ts).
export function SignInNote({ children }: { children: string }) {
  return (
    <View style={styles.signIn}>
      <Note>{children}</Note>
      <Pill label="Sign in" size="wide" onPress={() => needsAccount()} />
    </View>
  );
}

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.ground },
  grow: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.7 },
  content: { flexGrow: 1 }, // an empty page's drawing sits in the middle
  pane: { width: '100%', maxWidth: PANE, alignSelf: 'center', paddingHorizontal: PANE_PAD },
  paneHead: { minHeight: 44, marginBottom: 35, marginRight: 20, flexDirection: 'row', alignItems: 'center' },
  title: { marginHorizontal: 20, fontFamily: font.headline, fontSize: 24, lineHeight: 30, color: color.text },

  panel: { justifyContent: 'center', paddingBottom: 6 },
  bareHead: { paddingTop: 35 },
  panelGlass: { position: 'absolute', top: -STRETCH, left: 0, right: 0, bottom: 0, borderCurve: 'continuous', borderRadius: RIM, borderWidth: 0, borderBottomWidth: 1 },
  panelGlow: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 292,
    maxHeight: '100%',
    pointerEvents: 'none',
    borderCurve: 'continuous',
    borderBottomLeftRadius: RIM,
    borderBottomRightRadius: RIM,
    overflow: 'hidden',
    backgroundImage: `radial-gradient(ellipse 58% 78% at 50% 100%, ${alpha(palette.iris, 0.3)} 0%, ${alpha(palette.indigo, 0.12)} 55%, ${alpha(palette.indigo, 0)} 100%)`,
  },

  rim: { marginHorizontal: 20, padding: EDGE, borderCurve: 'continuous', borderRadius: RIM },
  spaced: { marginTop: space.big },
  flush: { marginHorizontal: 0 },
  pickDot: { width: 8, height: 8, borderCurve: 'continuous', borderRadius: 4, backgroundColor: color.accent }, // a pick is an accent dot, never accent text
  face: { borderCurve: 'continuous', borderRadius: FACE, backgroundColor: color.card, padding: PAD },
  open: { marginHorizontal: 20 },
  tall: { paddingVertical: 4 },
  tallRow: { minHeight: 36, justifyContent: 'center' },
  tallLine: { marginVertical: 4 },
  // Inside the card's padding on both sides (owner: "right side make it full hairline", then "dont use full hairline").
  hairline: { height: StyleSheet.hairlineWidth, marginVertical: PAD / 2, backgroundColor: stoneAt(0.12) },
  row: { minHeight: ROW, flexDirection: 'row', alignItems: 'center', gap: space.small },
  lines: { gap: 2 }, // line spacing between a row's label and its note
  named: { flexDirection: 'row', alignItems: 'center', gap: 4 }, // a label and its tick
  shrink: { flexShrink: 1 },
  icon: { marginRight: ICON_GAP - space.small }, // the row's own gap makes up the rest
  label: { fontFamily: font.title, fontSize: 15, lineHeight: 20, color: color.text },
  note: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  value: { maxWidth: '50%', fontFamily: font.text, fontSize: 14, color: color.secondary },

  normal: { height: 44, paddingHorizontal: 18, borderCurve: 'continuous', borderRadius: 22, justifyContent: 'center', alignItems: 'center' },
  small: { height: 32, paddingHorizontal: 12, borderCurve: 'continuous', borderRadius: 16, justifyContent: 'center', alignItems: 'center' },
  wide: { height: 50, borderCurve: 'continuous', borderRadius: 25, justifyContent: 'center', alignItems: 'center' },
  wideWrap: { marginHorizontal: 20 },
  pillText: { fontFamily: font.title, fontSize: 14, color: color.text },
  smallText: { fontFamily: font.title, fontSize: 13, color: color.text },
  mutedText: { color: color.secondary },
  disabled: { opacity: 0.4 },

  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.small },
  chip: { height: 32, paddingHorizontal: 12, borderCurve: 'continuous', borderRadius: 16, flexDirection: 'row', alignItems: 'center', gap: 6 },
  chipText: { fontFamily: font.medium, fontSize: 13, color: color.text },
  dot: { width: 6, height: 6, borderCurve: 'continuous', borderRadius: 3, backgroundColor: color.accent },

  field: { gap: 6 },
  fieldLabel: { fontFamily: font.medium, fontSize: 12, color: color.secondary },
  input: { height: 44, paddingHorizontal: 16, borderCurve: 'continuous', borderRadius: 22, justifyContent: 'center' },
  inputText: { fontFamily: font.text, fontSize: 15, color: color.text, height: '100%' },
  inputNum: { ...figures, fontSize: 16, letterSpacing: 0.3 },
  prefixed: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  prefix: { paddingRight: 12, borderRightWidth: StyleSheet.hairlineWidth, borderRightColor: stoneAt(0.24), ...figures, fontSize: 16, lineHeight: 20, color: color.text },
  // A few lines (a note, a reason): the card's corner, since a pill can't grow taller.
  area: { height: undefined, minHeight: 96, paddingVertical: 12, borderCurve: 'continuous', borderRadius: RIM, justifyContent: 'flex-start' },
  areaText: { height: undefined, lineHeight: 21, textAlignVertical: 'top' },

  code: { gap: space.small + 4 },
  cells: { marginHorizontal: 20, flexDirection: 'row', justifyContent: 'center', gap: space.small },
  cell: { flex: 1, maxWidth: CELL, height: 56, borderCurve: 'continuous', borderRadius: CELL / 2, alignItems: 'center', justifyContent: 'center' }, // narrower on a narrow screen
  cellText: { ...figures, fontSize: 24, color: color.text },
  cellOn: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderCurve: 'continuous', borderRadius: CELL / 2, borderWidth: 1.5, borderColor: color.accent }, // the next digit: an element, so the accent
  caret: { width: 2, height: 24, borderCurve: 'continuous', borderRadius: 1, backgroundColor: color.text },
  codeInput: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, color: 'transparent', fontSize: 1 }, // over the cells: taps, autofill and paste land here
  codePair: { marginHorizontal: 20, flexDirection: 'row', justifyContent: 'center', gap: space.small },

  pageNote: { marginHorizontal: 20, marginTop: space.small, fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  signIn: { gap: space.big },
});
