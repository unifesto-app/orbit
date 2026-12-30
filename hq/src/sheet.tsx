// Sheets on React Native's Modal, as UserSuspend3, PaymentRefund3 and Slide3 draw them: the page dimmed, a sheet from
// the foot with a grab bar, its title, and its button at the foot. The reason sheet guards every risky staff write; the
// picker sheet chooses one from a list. The fields that open a sheet (PickLine, DateLine) live here too.
import { type ApiError, fromBox, indiaDay, indiaWhen } from '@orbit/contract';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Figures, layout } from '@orbit/mobile/parts';
import { color, font } from '@orbit/mobile/theme';
import { alpha, functional, palette } from '@orbit/tokens';
import { useIsFocused } from 'expo-router';
import { createContext, type ReactNode, useContext, useRef, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TextArea, TickLine } from './edit';
import { Button, Group, Line } from './lines';
import { boxMoment, momentBox, NOTE_MAX, REASON_MAX, reasonOk } from './lists';

const SHEET = '#1b1a21'; // the boards' sheet, a step up from the Charcoal page

/** True while the app is locked or out of front (_layout.tsx). A Modal is its own native window above the lock and the
 * app switcher's cover, so every sheet hides while this is true, at once, with no fade. `Sheet` stays mounted but the
 * Modal drops what's inside it: what a sheet must keep (typed text, a write on its way) lives above `<Sheet>`, as
 * ReasonSheet's does. Signed out it's always true, so no sheet ever opens on the sign-in or Delete account screens. */
export const SheetsHidden = createContext(false);

/** A sheet over the dimmed page, and over no other: a widget or the icon's menu can open a page above an open sheet, so
 * it hides until its own page is back in front. A tap on the dim or Back closes it, unless `locked` (a write on its way). `shrink`: a
 * tall sheet whose fields scroll inside (a ScrollView) gives way to the keyboard, below the status bar. */
export function Sheet({ open, onClose, title, locked = false, shrink = false, children }: { open: boolean; onClose: () => void; title: string; locked?: boolean; shrink?: boolean; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const covered = !useIsFocused();
  const hidden = useContext(SheetsHidden) || covered;
  const close = () => {
    if (!locked) onClose();
  };
  return (
    <Modal visible={open && !hidden} transparent animationType={hidden ? 'none' : 'fade'} statusBarTranslucent navigationBarTranslucent onRequestClose={close}>
      {/* Padding on both: Android is edge to edge (RN 0.88), so the window no longer resizes for the keyboard. */}
      <KeyboardAvoidingView style={s.fill} behavior="padding">
        <Pressable style={s.dim} onPress={close} accessibilityRole="button" accessibilityLabel="Close" />
        <View style={[s.sheet, { paddingBottom: Math.max(34, insets.bottom + 8) }, shrink && { flexShrink: 1, marginTop: insets.top }]} accessibilityViewIsModal>
          <View style={s.grab} />
          <Text style={s.title} accessibilityRole="header">
            <Figures>{title}</Figures>
          </Text>
          {children}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** What a sheet says will happen, under its title: "They can’t sign in or book until it ends." */
export function SheetLine({ children }: { children: string }) {
  return (
    <Text style={s.line}>
      <Figures>{children}</Figures>
    </Text>
  );
}

/**
 * The reason a risky write asks for, as Galaxy's Act: the button stays off until the trimmed reason is 3 to 500
 * characters (lists.ts reasonOk), or, `optional`, up to 1000 with none needed. `children` are the act's own fields above
 * the reason (Suspend's end chips, Refund's amount); `ready` says they're filled. `onConfirm` gets the trimmed reason
 * and answers the API's error, or null once the write is made: the sheet then closes and forgets the reason. A refusal
 * shows as the API worded it and keeps what was typed (closing clears the refusal, not the reason). A screen keys each
 * ReasonSheet by its target (`key={person.id}`), so one person's reason never shows for the next. `other`: a second
 * act on the same reason, its dark button first (RoomCard3's Bar from rooms beside Remove card), with its own `ready` when its
 * fields differ (PayoutPaid3's Cancel payout needs no UTR). `shrink`: as Sheet's, with `children` a ScrollView.
 * `under`: what the write will do, under the reason ('' for nothing yet). With it the reason and that line give way after
 * `children` have, scrolling, so on a small phone or with large text the button stays in reach. `minHeight`: the reason's.
 */
export function ReasonSheet({
  open,
  onClose,
  title,
  line,
  placeholder,
  confirm,
  bad = false,
  optional = false,
  ready = true,
  children,
  onConfirm,
  other,
  shrink = false,
  under,
  minHeight = 104,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  line?: string;
  placeholder: string;
  confirm: string;
  bad?: boolean;
  optional?: boolean;
  ready?: boolean;
  children?: ReactNode;
  onConfirm: (reason: string) => Promise<ApiError | null>;
  other?: { label: string; bad?: boolean; ready?: boolean; onConfirm: (reason: string) => Promise<ApiError | null> };
  shrink?: boolean;
  under?: string;
  minHeight?: number;
}) {
  const [text, setText] = useState('');
  const [going, setGoing] = useState<'main' | 'other' | null>(null); // which act's write is on its way
  const busy = going !== null;
  const [error, setError] = useState<ApiError | null>(null);
  const flying = useRef(false); // a write on its way: a second tap before the button turns off sends nothing
  const go = async (which: 'main' | 'other') => {
    const act = which === 'other' && other ? other.onConfirm : onConfirm;
    if (flying.current) return;
    flying.current = true;
    setGoing(which);
    setError(null);
    const e = await act(text.trim()).catch((): ApiError => ({ error: 'server', message: 'Something went wrong. Try again.' }));
    flying.current = false;
    setGoing(null);
    if (e) return setError(e);
    setText('');
    onClose();
  };
  const close = () => {
    setError(null);
    onClose();
  };
  const why = (
    <>
      <View style={s.fields}>
        <TextArea value={text} onChangeText={setText} placeholder={placeholder} maxLength={optional ? NOTE_MAX : REASON_MAX} editable={!busy} minHeight={minHeight} maxHeight={160} />
      </View>
      {!!under && <SheetLine>{under}</SheetLine>}
      {error && (
        <Text style={s.error} accessibilityRole="alert">
          {error.message}
        </Text>
      )}
    </>
  );
  return (
    <Sheet open={open} onClose={close} title={title} locked={busy} shrink={shrink}>
      {!!line && <SheetLine>{line}</SheetLine>}
      {/* Locked with the reason while a write is on its way, so what's shown is what was sent. */}
      {children && (
        <View style={[s.fields, shrink && s.shrink, under !== undefined && s.first]} pointerEvents={busy ? 'none' : 'auto'}>
          {children}
        </View>
      )}
      {under === undefined ? (
        why
      ) : (
        <ScrollView style={s.why} keyboardShouldPersistTaps="handled">
          {why}
        </ScrollView>
      )}
      <View style={s.foot}>
        {other && <Button label={other.label} bad={other.bad} dark onPress={() => go('other')} disabled={!(other.ready ?? ready) || !reasonOk(text, optional) || going === 'main'} busy={going === 'other'} />}
        <Button label={confirm} bad={bad} onPress={() => go('main')} disabled={!ready || !reasonOk(text, optional) || going === 'other'} busy={going === 'main'} />
      </View>
    </Sheet>
  );
}

export type Option = { key: string; label: string };

/** Choose one from a list: tick lines, the chosen one ticked; a tap picks and closes. With a list as `value`, choose
 * several: a tap ticks and the sheet stays until Done. */
export function PickerSheet({ open, onClose, title, options, value, onPick }: { open: boolean; onClose: () => void; title: string; options: readonly Option[]; value?: string | readonly string[]; onPick: (key: string) => void }) {
  const { height } = useWindowDimensions();
  const several = typeof value === 'object';
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <ScrollView style={[s.list, { maxHeight: height * 0.6 }]}>
        <Group style={s.flush}>
          {options.map((o) => (
            <TickLine
              key={o.key}
              label={o.label}
              on={several ? value.includes(o.key) : o.key === value}
              onPress={() => {
                onPick(o.key);
                if (!several) onClose();
              }}
            />
          ))}
        </Group>
      </ScrollView>
      {several && (
        <View style={s.foot}>
          <Button label="Done" onPress={onClose} />
        </View>
      )}
    </Sheet>
  );
}

/** A Group line that opens a PickerSheet: its label, the chosen option's words (`words` when several can be) and a ›. */
export function PickLine({ label, title = label, options, value, words, onPick, empty = 'Choose' }: { label: string; title?: string; options: readonly Option[]; value?: string | readonly string[]; words?: string; onPick: (key: string) => void; empty?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Line label={label} value={words || (options.find((o) => o.key === value)?.label ?? empty)} onPress={() => setOpen(true)} />
      <PickerSheet open={open} onClose={() => setOpen(false)} title={title} options={options} value={value} onPick={onPick} />
    </>
  );
}

const INDIA = 'Asia/Kolkata';

/**
 * A Group line for a date, or a date and time, in India's time whatever the phone's zone. `value` is India's box text,
 * "2026-12-09T18:30" ("2026-12-09" with `day`), "" for none; send fromBox(value) (contract's ist.ts) to the API. iOS
 * opens a sheet with the wheels and Done; Android its own dialogs, the day then the time. `clearable`: a Clear button
 * (Android: the dialog's neutral button) sets it back to none, for an optional date (an end that may be open).
 */
export function DateLine({
  label,
  value,
  onChange,
  day = false,
  empty = 'Not set',
  clearable = false,
}: {
  label: string;
  value: string;
  onChange: (box: string) => void;
  day?: boolean;
  empty?: string;
  clearable?: boolean;
}) {
  const [draft, setDraft] = useState<Date | null>(null);
  const shown = value ? (day ? indiaDay(fromBox(`${value}T00:00`)!) : indiaWhen(fromBox(value)!)) : empty;
  const open = () => {
    const at = boxMoment(value);
    if (Platform.OS === 'ios') return setDraft(at);
    DateTimePickerAndroid.open({
      value: at,
      mode: 'date',
      timeZoneName: INDIA,
      ...(clearable && { neutralButton: { label: 'Clear' }, onNeutralButtonPress: () => onChange('') }),
      onValueChange: (_, d) =>
        day
          ? onChange(momentBox(d, true))
          : DateTimePickerAndroid.open({ value: d, mode: 'time', timeZoneName: INDIA, onValueChange: (__, t) => onChange(momentBox(t, false)) }),
    });
  };
  return (
    <>
      <Line label={label} value={shown} onPress={open} />
      <Sheet open={!!draft} onClose={() => setDraft(null)} title={label}>
        {draft && (
          <DateTimePicker
            value={draft}
            mode={day ? 'date' : 'datetime'}
            display="spinner"
            timeZoneName={INDIA}
            themeVariant="dark"
            textColor={color.text}
            onValueChange={(_, d) => setDraft(d)}
          />
        )}
        <View style={s.foot}>
          {clearable && (
            <Button
              label="Clear"
              dark
              onPress={() => {
                onChange('');
                setDraft(null);
              }}
            />
          )}
          <Button
            label="Done"
            onPress={() => {
              if (draft) onChange(momentBox(draft, day));
              setDraft(null);
            }}
          />
        </View>
      </Sheet>
    </>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1, justifyContent: 'flex-end' },
  dim: { ...StyleSheet.absoluteFill, backgroundColor: alpha(palette.shade, 0.72) },
  sheet: { paddingTop: 12, paddingHorizontal: layout.side, borderTopLeftRadius: 33, borderTopRightRadius: 33, borderCurve: 'continuous', borderTopWidth: 1, borderColor: alpha(palette.stone, 0.16), backgroundColor: SHEET },
  grab: { width: 36, height: 5, borderRadius: 3, marginBottom: 20, alignSelf: 'center', backgroundColor: alpha(palette.stone, 0.24) },
  title: { fontFamily: font.title, fontSize: 20, lineHeight: 26, color: color.text },
  line: { marginTop: 8, fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  fields: { marginTop: 20, gap: 8 },
  shrink: { flexShrink: 1 },
  first: { flexShrink: 1000, minHeight: 96 }, // gives way long before `why` does
  why: { flexGrow: 0, flexShrink: 1 },
  error: { marginTop: 12, fontFamily: font.text, fontSize: 13, lineHeight: 18, color: functional.amber },
  foot: { marginTop: layout.block, flexDirection: 'row', gap: 8 },
  list: { marginTop: 16 },
  flush: { marginHorizontal: 0 },
});
