// A list page, as Users3, Support3 and Events3 draw it: the title, a search box, status chips, then rows 20 apart, the
// next page as the end shows, and pull to refresh. Reads run on opening, on a new chip or search, on a pull and for the
// next page only: never on focus, never ahead. The paging rules are lists.ts's.
import type { ApiError } from '@orbit/contract';
import type { Result } from '@orbit/mobile/api';
import { DARK_TINT, Glass } from '@orbit/mobile/glass';
import { Header, layout, Pill, styles as ui } from '@orbit/mobile/parts';
import { color, font, space, stoneAt } from '@orbit/mobile/theme';
import { type ReactElement, type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';

import { type ChipOption, Chips } from './edit';
import { listKey, mergePage, nextPage, type PageIn, type Paged, queryOf, restore, unsearched } from './lists';
import { Empty, Failed, Loading } from './states';

export type ReadPage<T> = (at: { page: number; chip?: string; q: string }) => Promise<Result<PageIn<T>>>;

/**
 * A paged list page. `read` asks the API for one page of the chosen chip and query (q is '' for the whole list) and
 * hands its rows over as PageIn: GET /galaxy/people answers { people, total, page, pageSize }, so it's
 * `{ items: d.people, total: d.total, page: d.page, pageSize: d.pageSize }`; a list without paging is `{ items }`.
 * `chips`: status tabs, the first chosen at opening. `search`: the box's placeholder; it reads on Return, at 3 characters
 * or more, and an empty box goes back to the whole list. `head` goes under the title (a "Saved 2 Dec" line). `onFail`
 * sees each failed read (a 404 is access ended: read the account again).
 */
export function PagedList<T extends { id: string }>({
  title,
  onBack,
  right,
  head,
  chips,
  search,
  chipSearchOnly = false,
  min,
  read,
  row,
  empty,
  failed,
  onFail,
}: {
  title: string;
  onBack?: () => void;
  right?: ReactNode;
  head?: ReactNode;
  chips?: readonly ChipOption[];
  search?: string | ((chip: string | undefined) => string); // by chip when the chip changes what's searched (Bookings)
  chipSearchOnly?: boolean; // the chips choose only what a search looks in (Bookings): with no search, a chip reads nothing
  min?: number; // the search's shortest query (queryOf), 3 unless the API takes fewer
  read: ReadPage<T>;
  row: (item: T) => ReactElement;
  empty: string | ((q: string) => string);
  failed: string;
  onFail?: (status: number, error: ApiError) => void;
}) {
  const insets = useSafeAreaInsets();
  const [picked, setChip] = useState<string>();
  // The chosen chip, or the first while none is chosen (chips that arrive after the first render too).
  const chip = picked !== undefined && chips?.some((c) => c.key === picked) ? picked : chips?.[0]?.key;
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [short, setShort] = useState(false); // Return on under 3 characters
  const [paged, setPaged] = useState<Paged<T> | null>(null);
  const [error, setError] = useState<{ key: string; error: ApiError } | null>(null); // the first page's
  const [more, setMore] = useState<'idle' | 'loading' | 'failed'>('idle');
  const [pulled, setPulled] = useState(false);
  const asked = chipSearchOnly && !q ? undefined : chip; // the chip the read goes with
  const key = listKey(asked, q);
  const epoch = useRef(0); // bumped by each first-page read, so an answer for a list left behind is dropped
  const moreOn = useRef<number | null>(null); // the epoch a next page's read started under, while it's on its way
  const live = useRef({ read, onFail });
  live.current = { read, onFail };

  const kept = useRef<Paged<T> | null>(null); // the last unsearched list shown, for clearing a search without a read
  const from = useRef<string | null>(null); // the key of the list shown last
  useEffect(() => {
    from.current = paged?.key ?? null;
    if (paged && unsearched(paged.key)) kept.current = paged;
  }, [paged]);

  // `again`: a pull or Try again reads, even where a kept list could show. A kept list shows only when a search is
  // cleared (lists.ts restore); a chip changed, there and back, reads.
  const first = useCallback(async (again = false) => {
    const at = ++epoch.current;
    setError(null); // a read of this list again: an old failure isn't this read's answer
    setMore('idle'); // a next page on its way belongs to the list before; its answer is dropped
    const back = again ? null : restore(kept.current, key, from.current);
    if (back) return setPaged(back); // the search cleared: the list it covered, as it was
    const r = await live.current.read({ page: 1, chip: asked, q });
    if (at !== epoch.current) return;
    if (!r.ok) {
      live.current.onFail?.(r.status, r.error);
      return setError({ key, error: r.error });
    }
    setPaged((p) => mergePage(p, key, r.data));
  }, [asked, q, key]);
  useEffect(() => void first(), [first]);

  const pull = () => {
    setPulled(true);
    void first(true).finally(() => setPulled(false));
  };
  const shown = paged?.key === key ? paged : null;
  const loadMore = async () => {
    const page = nextPage(shown);
    const at = epoch.current;
    if (page === null || moreOn.current === at) return;
    moreOn.current = at;
    setMore('loading');
    const r = await live.current.read({ page, chip: asked, q });
    if (at !== epoch.current) return; // the list was read again meanwhile; that read set `more` back
    moreOn.current = null;
    if (!r.ok) live.current.onFail?.(r.status, r.error);
    setMore(r.ok ? 'idle' : 'failed');
    if (r.ok) setPaged((p) => p && mergePage(p, key, r.data));
  };
  const submit = (t: string) => {
    const next = queryOf(t, min);
    setShort(next === null);
    if (next !== null) setQ(next);
  };

  const err = error?.key === key ? error.error : null;
  const hint = typeof search === 'function' ? search(chip) : search;
  const top = (
    <>
      <Header title={title} onBack={onBack} right={right} />
      {head}
      {search !== undefined && (
        <Glass tint={DARK_TINT} style={s.search}>
          <Svg width={18} height={18} viewBox="0 0 18 18" style={s.lens}>
            <Circle cx={8} cy={8} r={5.5} fill="none" stroke={color.text} strokeWidth={1.6} />
            <Path d="M12.2 12.2L16 16" stroke={color.text} strokeWidth={1.6} strokeLinecap="round" />
          </Svg>
          <TextInput
            value={text}
            onChangeText={(t) => {
              setText(t);
              setShort(false);
              if (!t.trim()) setQ(''); // cleared: the whole list again
            }}
            onSubmitEditing={(e) => submit(e.nativeEvent.text)}
            placeholder={hint}
            placeholderTextColor={color.secondary}
            selectionColor={color.accent}
            returnKeyType="search"
            autoCapitalize="none"
            autoCorrect={false}
            clearButtonMode="while-editing"
            accessibilityLabel={hint}
            style={s.input}
          />
        </Glass>
      )}
      {short && <Text style={ui.note}>{`Type at least ${min ?? 3} characters.`}</Text>}
      {chips && chip !== undefined && <Chips options={chips} value={chip} onChange={setChip} spoken={title} />}
      <View style={s.gap} />
      {!shown && (err && !pulled ? <Failed text={failed} error={err} onRetry={pull} /> : <Loading />)}
      {shown && err && !pulled && <Text style={ui.note}>Couldn’t refresh. Pull down to try again.</Text>}
      {shown?.items.length === 0 && <Empty text={typeof empty === 'function' ? empty(q) : empty} />}
    </>
  );

  return (
    <FlatList
      style={ui.page}
      contentContainerStyle={{ paddingTop: insets.top + space.big, paddingBottom: insets.bottom + layout.block }}
      data={shown?.items ?? []}
      keyExtractor={(x) => x.id}
      ListHeaderComponent={top}
      renderItem={({ item }) => <View style={s.row}>{row(item)}</View>}
      ItemSeparatorComponent={Gap}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      onEndReached={() => more === 'idle' && void loadMore()}
      ListFooterComponent={
        more === 'loading' ? (
          <ActivityIndicator style={s.foot} color={color.secondary} />
        ) : more === 'failed' ? (
          <View style={[s.foot, s.retry]}>
            <Pill label="Couldn’t load more" spoken="Couldn’t load more. Try again" onPress={() => void loadMore()} />
          </View>
        ) : undefined
      }
      refreshControl={<RefreshControl refreshing={pulled} onRefresh={pull} tintColor={color.secondary} />}
    />
  );
}

const Gap = () => <View style={s.between} />;

const s = StyleSheet.create({
  search: { marginTop: layout.block, marginHorizontal: layout.side, height: 48, paddingHorizontal: 16, borderRadius: 24, borderWidth: 1, borderColor: stoneAt(0.24), flexDirection: 'row', alignItems: 'center', gap: 10, overflow: 'hidden' },
  lens: { opacity: 0.64 },
  input: { flex: 1, height: '100%', fontFamily: font.text, fontSize: 16, color: color.text },
  gap: { height: layout.block }, // the last of the header to the first row
  row: { marginHorizontal: layout.side },
  between: { height: 20 },
  foot: { marginTop: layout.block },
  retry: { marginHorizontal: layout.side, flexDirection: 'row', justifyContent: 'center' },
});
