// Staff (Staff3; Galaxy's /staff): People, Roles and Invites. GET /galaxy/staff, /galaxy/staff/roles and
// /galaxy/staff/invites together, on open and on a pull only (the people and invites reads are each logged), and again
// after a save on the invite or role screen (staff.ts onStaffSaved), as Galaxy's page reads again after a write. A tap on
// a person offers what the API allows them (staff.ts): Confirm and Cancel on a waiting grant, Take away on a started
// one, each with a reason (POST /galaxy/staff/grants/:id/confirm, DELETE /galaxy/staff/grants/:id). An open invite
// offers Withdraw (POST …/invites/:id/withdraw). Roles open the role editor for the platform owner only.
import { type ApiError, type StaffGrant, type StaffInvite, type StaffRole } from '@orbit/contract';
import type { Result } from '@orbit/mobile/api';
import { useLoad } from '@orbit/mobile/load';
import { Header, layout, Pill, Section, styles as ui } from '@orbit/mobile/parts';
import { color, space } from '@orbit/mobile/theme';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { initials } from '../../../../account';
import { Chips } from '../../../../edit';
import { Button, Buttons, Face, ListRow } from '../../../../lines';
import { Page } from '../../../../page';
import { api, useSession } from '../../../../session';
import { ReasonSheet } from '../../../../sheet';
import {
  afterConfirm,
  afterEnd,
  afterWithdraw,
  canEditRoles,
  canWithdraw,
  grantActs,
  inviteRow,
  onStaffSaved,
  people,
  roleRow,
  type StaffLists,
} from '../../../../staff';
import { Empty, Failed, Loading } from '../../../../states';

const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
const TOLD = 'Reason · everyone with Staff sees this';

export default function StaffScreen() {
  return (
    <Page web="/staff" title="Staff">
      <Staff />
    </Page>
  );
}

async function readAll(): Promise<Result<StaffLists>> {
  const [grants, roles, invites] = await Promise.all([
    api.authed<StaffGrant[]>('GET', '/galaxy/staff'),
    api.authed<StaffRole[]>('GET', '/galaxy/staff/roles'),
    api.authed<StaffInvite[]>('GET', '/galaxy/staff/invites'),
  ]);
  if (!grants.ok) return grants;
  if (!roles.ok) return roles;
  if (!invites.ok) return invites;
  return { ok: true, data: { grants: grants.data, roles: roles.data, invites: invites.data } };
}

type Picked = { kind: 'grant'; id: string } | { kind: 'invite'; id: string };

function Staff() {
  const insets = useSafeAreaInsets();
  const me = useSession()?.me;
  const staff = me?.staff ?? null;
  const self = me?.id ?? '';
  const [chip, setChip] = useState('people');
  const [pulled, setPulled] = useState(false);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [open, setOpen] = useState(false);
  const [edits, setEdits] = useState<{ base: StaffLists; now: StaffLists } | null>(null);
  const read = useLoad<StaffLists>(me ? `staff|${me.id}` : null, () =>
    readAll().then((r) => {
      setPulled(false);
      return r;
    }),
  );
  const { reload } = read;
  useEffect(() => onStaffSaved(reload), [reload]);
  const lists = read.data && (edits?.base === read.data ? edits.now : read.data); // a new read drops the edits
  const pull = () => {
    setPulled(true);
    reload();
  };
  const owner = canEditRoles(staff);
  const pick = (p: Picked) => {
    setPicked(p);
    setOpen(true);
  };
  // A grant already ended (another holder got there first) shows as gone, then the API's words. Any other refusal
  // changes nothing here: "no longer waiting" may be a confirm or a cancel.
  const write =
    (method: 'POST' | 'DELETE', path: string, done: (l: StaffLists) => StaffLists, already?: string) =>
    async (reason: string): Promise<ApiError | null> => {
      const r = await api.authed(method, path, { reason });
      if ((r.ok || (!!already && r.error.error === already)) && read.data && lists) setEdits({ base: read.data, now: done(lists) });
      return r.ok ? null : r.error;
    };

  const grant = picked?.kind === 'grant' ? lists?.grants.find((g) => g.id === picked.id) : undefined;
  const invite = picked?.kind === 'invite' ? lists?.invites.find((i) => i.id === picked.id) : undefined;
  const acts = grant ? grantActs(staff, self, grant) : null;
  const gPath = grant && `/galaxy/staff/grants/${encodeURIComponent(grant.id)}`;

  return (
    <View style={ui.page}>
      <ScrollView
        contentContainerStyle={{ paddingTop: insets.top + space.big, paddingBottom: insets.bottom + layout.block }}
        refreshControl={<RefreshControl refreshing={pulled} onRefresh={pull} tintColor={color.secondary} />}
      >
        <Header title="Staff" onBack={back} right={<Pill label="Invite" onPress={() => router.push('/staff/invite')} />} />
        {!lists ? (
          read.error && !pulled ? <Failed text="Couldn’t load staff." error={read.error} onRetry={pull} /> : <Loading />
        ) : (
          <>
            <Chips
              options={[
                { key: 'people', label: 'People' },
                { key: 'roles', label: 'Roles', count: lists.roles.length },
                { key: 'invites', label: 'Invites', count: lists.invites.length },
              ]}
              value={chip}
              onChange={setChip}
            />
            {read.error && !pulled && <Text style={ui.note}>Couldn’t refresh. Pull down to try again.</Text>}
            {chip === 'people' && <People lists={lists} onPick={(id) => pick({ kind: 'grant', id })} />}
            {chip === 'roles' &&
              (lists.roles.length === 0 ? (
                <Empty text="No roles yet." />
              ) : (
                <View style={[s.list, s.first]}>
                  {lists.roles.map((r) => {
                    const row = roleRow(r);
                    return <ListRow key={r.id} title={row.title} sub={row.sub} side={row.side} chevron={owner} onPress={owner ? () => router.push({ pathname: '/staff/role', params: { id: r.id } }) : undefined} />;
                  })}
                </View>
              ))}
            {chip === 'roles' && owner && (
              <Buttons>
                <Button label="New role" dark onPress={() => router.push('/staff/role')} />
              </Buttons>
            )}
            {chip === 'invites' &&
              (lists.invites.length === 0 ? (
                <Empty text="No invites yet." />
              ) : (
                <View style={[s.list, s.first]}>
                  {lists.invites.map((i) => {
                    const row = inviteRow(i, self);
                    return <ListRow key={i.id} title={row.title} sub={row.sub} tag={row.tag} onPress={canWithdraw(staff, self, i) ? () => pick({ kind: 'invite', id: i.id }) : undefined} />;
                  })}
                </View>
              ))}
          </>
        )}
      </ScrollView>
      {grant && acts && gPath && (acts.confirm || acts.end) && (
        <ReasonSheet
          key={grant.id}
          open={open}
          onClose={() => setOpen(false)}
          title={grant.name ?? 'No name yet'}
          line={grant.role.name}
          placeholder={acts.end === 'Take away' ? 'Reason · they and everyone with Staff see this' : TOLD}
          {...(acts.confirm
            ? {
                confirm: 'Confirm',
                onConfirm: write('POST', `${gPath}/confirm`, (l) => afterConfirm(l, grant.id, Date.now())),
                other: acts.end ? { label: acts.end, bad: true, onConfirm: write('DELETE', gPath, (l) => afterEnd(l, grant.id), 'notOpen') } : undefined,
              }
            : { confirm: acts.end!, bad: true, onConfirm: write('DELETE', gPath, (l) => afterEnd(l, grant.id), 'notOpen') })}
        />
      )}
      {invite && canWithdraw(staff, self, invite) && (
        <ReasonSheet
          key={invite.id}
          open={open}
          onClose={() => setOpen(false)}
          title={inviteRow(invite, self).title}
          line="Papers they haven’t signed are withdrawn with it."
          placeholder={TOLD}
          confirm="Withdraw"
          bad
          onConfirm={write('POST', `/galaxy/staff/invites/${encodeURIComponent(invite.id)}/withdraw`, (l) => afterWithdraw(l, invite.id))}
        />
      )}
    </View>
  );
}

function People({ lists, onPick }: { lists: StaffLists; onPick: (grantId: string) => void }) {
  const me = useSession()?.me;
  const staff = me?.staff ?? null;
  const self = me?.id ?? '';
  const v = people(lists.grants, lists.roles, staff, self);
  if (!v.waiting.length && !v.byRole.length) return <Empty text="Nobody on staff yet." />;
  const row = (r: (typeof v.waiting)[number]) => {
    const a = grantActs(staff, self, r.grant);
    return <ListRow key={r.grant.id} lead={<Face initials={initials(r.grant.name)} />} title={r.title} sub={r.sub} tag={r.tag} onPress={a.confirm || a.end ? () => onPick(r.grant.id) : undefined} />;
  };
  return (
    <>
      {v.waiting.length > 0 && (
        <>
          <Section title="To confirm" />
          <View style={s.list}>{v.waiting.map(row)}</View>
        </>
      )}
      {v.byRole.map(({ role, rows }) => (
        <View key={role.id}>
          <Section title={role.name} />
          <View style={s.list}>{rows.map(row)}</View>
        </View>
      ))}
    </>
  );
}

const s = StyleSheet.create({
  list: { marginHorizontal: layout.side, gap: 20 },
  first: { marginTop: layout.block },
});
