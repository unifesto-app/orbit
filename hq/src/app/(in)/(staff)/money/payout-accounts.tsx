// Payout accounts (PayoutAccounts3, PayoutAccount3; Galaxy's /money/payout-accounts): where each host is paid, those to
// check first. GET /galaxy/money/payout-accounts writes an audit row, so it runs on opening, on a pull and after a
// refused or repeated check only; the chips filter that one read. A row opens the account in full in a sheet, the one
// place its number shows, with Verify and Reject (POST …/:hostId/verify | reject {reason, seen}). Rules: accounts.ts.
import type { ApiError, StaffPayoutAccount } from '@orbit/contract';
import { useLoad } from '@orbit/mobile/load';
import { Header, layout, styles as ui } from '@orbit/mobile/parts';
import { color, space } from '@orbit/mobile/theme';
import { router } from 'expo-router';
import { useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { accountChips, accountLines, accountRow, accountsIn, checkAfter, checked, checkWrite, swapped, verdicts } from '../../../../accounts';
import { Chips } from '../../../../edit';
import { Face, Group, Line, ListRow } from '../../../../lines';
import { Page } from '../../../../page';
import { api, refreshMe, useSession } from '../../../../session';
import { ReasonSheet } from '../../../../sheet';
import { Empty, Failed, Loading } from '../../../../states';

const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

export default function PayoutAccountsScreen() {
  return (
    <Page web="/money/payout-accounts" title="Payout accounts">
      <PayoutAccounts />
    </Page>
  );
}

function PayoutAccounts() {
  const insets = useSafeAreaInsets();
  const me = useSession()?.me;
  const [pulled, setPulled] = useState(false);
  const [chip, setChip] = useState('checking');
  const [picked, setPicked] = useState<{ hostId: string; first: string } | null>(null); // the open account, and its updatedAt as opened
  const [mine, setMine] = useState<Record<string, StaffPayoutAccount>>({}); // rows checked here since the last read
  const read = useLoad<StaffPayoutAccount[]>(me ? `accounts|${me.id}` : null, () =>
    api.authed<StaffPayoutAccount[]>('GET', '/galaxy/money/payout-accounts').then((r) => {
      setPulled(false);
      if (r.ok) {
        setMine({});
        setPicked((p) => (p && r.data.some((a) => a.hostId === p.hostId) ? p : null)); // a row gone never reopens later
      } else if (r.status === 404) void refreshMe(); // access ended: No access shows
      return r;
    }),
  );
  const pull = () => {
    setPulled(true);
    read.reload();
  };
  const all = (read.data ?? []).map((a) => mine[a.hostId] ?? a);
  const open = all.find((a) => a.hostId === picked?.hostId) ?? null;

  const check = (a: StaffPayoutAccount, verdict: 'verify' | 'reject') => async (reason: string): Promise<ApiError | null> => {
    const w = checkWrite(a, verdict, reason);
    if (!w) return { error: 'notFound', message: 'There’s nothing here.' };
    const r = await api.authed(w.method, w.path, w.body);
    if (!r.ok && r.status === 404) void refreshMe(); // access ended shows No access; an account gone reads the same
    const next = checkAfter(r);
    if (next === 'done') setMine((m) => ({ ...m, [a.hostId]: checked(a, verdict, reason, me?.name ?? null, new Date().toISOString()) }));
    if (next === 'already' || next === 'reread') read.reload();
    return r.ok || next === 'already' ? null : r.error;
  };

  const d = read.data;
  const shown = accountsIn(all, chip);
  return (
    <View style={ui.page}>
      <ScrollView
        contentContainerStyle={{ paddingTop: insets.top + space.big, paddingBottom: insets.bottom + layout.block }}
        refreshControl={<RefreshControl refreshing={pulled} onRefresh={pull} tintColor={color.secondary} />}
      >
        <Header title="Payout accounts" onBack={back} />
        {!d ? (
          read.error && !pulled ? <Failed text="Couldn’t load payout accounts." error={read.error} onRetry={pull} /> : <Loading />
        ) : (
          <>
            {read.error && !pulled && <Text style={ui.note}>Couldn’t refresh. Pull down to try again.</Text>}
            <Chips options={accountChips(all)} value={chip} onChange={setChip} spoken="Payout accounts" />
            {d.length === 0 ? (
              <Empty text="No host has added one yet." />
            ) : shown.length === 0 ? (
              <Empty text="None here." />
            ) : (
              <View style={s.list}>
                {shown.map((a) => {
                  const x = accountRow(a);
                  return <ListRow key={a.hostId} lead={<Face initials={x.face} shape="host" />} title={x.title} sub={x.sub} tag={x.tag} onPress={() => setPicked({ hostId: a.hostId, first: a.updatedAt })} />;
                })}
              </View>
            )}
          </>
        )}
      </ScrollView>
      {/* Keyed by the details too: a read that swaps them clears the reason typed for the old ones, and the sheet says so. */}
      {open && picked && (
        <AccountSheet
          key={`${open.hostId}|${open.updatedAt}`}
          account={open}
          line={swapped(picked.first, open) ? 'Changed since you opened it. Check it again.' : undefined}
          onClose={() => setPicked(null)}
          check={check}
        />
      )}
    </View>
  );
}

/** PayoutAccount3: the account in full, a reason, then Reject and Verify (each only where Galaxy offers it). */
function AccountSheet({
  account: a,
  line,
  onClose,
  check,
}: {
  account: StaffPayoutAccount;
  line?: string;
  onClose: () => void;
  check: (a: StaffPayoutAccount, v: 'verify' | 'reject') => (reason: string) => Promise<ApiError | null>;
}) {
  const acts = verdicts(a);
  const label = (v: 'verify' | 'reject') => (v === 'verify' ? 'Verify' : 'Reject');
  const main = acts[acts.length - 1]!;
  const other = acts.length > 1 ? acts[0]! : null;
  return (
    <ReasonSheet
      open
      onClose={onClose}
      title={a.hostName}
      line={line}
      placeholder="Reason"
      confirm={label(main)}
      bad={main === 'reject'}
      onConfirm={check(a, main)}
      other={other ? { label: label(other), bad: other === 'reject', onConfirm: check(a, other) } : undefined}
      shrink
    >
      <ScrollView keyboardShouldPersistTaps="handled">
        <Group style={s.flush}>
          {accountLines(a).map((l) => (
            <Line key={l.label} label={l.label} value={l.value} figure={l.figure} />
          ))}
        </Group>
      </ScrollView>
    </ReasonSheet>
  );
}

const s = StyleSheet.create({
  list: { marginTop: layout.block, marginHorizontal: layout.side, gap: 20 },
  flush: { marginHorizontal: 0 },
});
