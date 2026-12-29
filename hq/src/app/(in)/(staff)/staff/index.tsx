// Staff (Staff3; Galaxy's /staff): People, Roles and Invites. GET /galaxy/staff, /galaxy/staff/roles and
// /galaxy/staff/invites together, on open and on a pull only (the people and invites reads are each logged), and again
// after a role is saved on the role screen, as Galaxy's page reads again after a write; a sent invite comes back as its
// row (staff.ts onStaffSaved), with no read. A tap on a waiting role offers what the API allows them (staff.ts): Confirm
// and Cancel access, with a reason (POST /galaxy/staff/grants/:id/confirm, DELETE /galaxy/staff/grants/:id). A tap on a
// person opens Change roles, which adds and ends in one save (contract's saveRoles); if that
// finds the roles aren't how the list has them, the lists are read again. An open invite offers Withdraw (POST …/invites/:id/withdraw), and for a phone Share
// link. Roles open the role editor for the platform owner only.
import { type ApiError, chooseRole, ONBOARDING_LINK, roleChangeLine, roleChanges, rolePages, saveRoles, type StaffGrant, type StaffInvite, type StaffMember, type StaffRole, tickedRoles } from '@orbit/contract';
import type { Result } from '@orbit/mobile/api';
import { useLoad } from '@orbit/mobile/load';
import { Header, layout, Pill, Section, styles as ui } from '@orbit/mobile/parts';
import { color, font, space, stoneAt } from '@orbit/mobile/theme';
import { router } from 'expo-router';
import { Fragment, useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { initials } from '../../../../account';
import { Chips, Tick } from '../../../../edit';
import { BAD, Button, Buttons, Face, Line, ListRow } from '../../../../lines';
import { Page } from '../../../../page';
import { api, useSession } from '../../../../session';
import { ReasonSheet } from '../../../../sheet';
import {
  afterConfirm,
  afterEnd,
  afterGrant,
  afterInvite,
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

// The row tapped, as it was: its sheet holds this snapshot, so a write that changes the lists doesn't unmount it and a
// refusal stays up in it (slot-holds.tsx does the same).
type Picked = { kind: 'grant'; grant: StaffGrant } | { kind: 'member'; member: StaffMember } | { kind: 'invite'; invite: StaffInvite };

function Staff() {
  const insets = useSafeAreaInsets();
  const me = useSession()?.me;
  const staff = me?.staff ?? null;
  const self = me?.id ?? '';
  const [chip, setChip] = useState('people');
  const [pulled, setPulled] = useState(false);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [edits, setEdits] = useState<{ base: StaffLists; now: StaffLists } | null>(null);
  const read = useLoad<StaffLists>(me ? `staff|${me.id}` : null, () =>
    readAll().then((r) => {
      setPulled(false);
      return r;
    }),
  );
  const { reload, data: base } = read;
  // A change on the lists the screen shows: against the edits made since the last read, or that read itself.
  const change = useCallback(
    (done: (l: StaffLists) => StaffLists) => {
      if (base) setEdits((e) => ({ base, now: done(e?.base === base ? e.now : base) }));
    },
    [base],
  );
  // A sent invite comes in as its row; a role saved reads again.
  useEffect(() => onStaffSaved((invite) => (invite ? change((l) => afterInvite(l, invite)) : reload())), [change, reload]);
  const lists = base && (edits?.base === base ? edits.now : base); // a new read drops the edits
  const pull = () => {
    setPulled(true);
    reload();
  };
  const owner = canEditRoles(staff);
  // A grant already ended (another holder got there first) shows as gone, and the sheet stays up with the API's words.
  // Any other refusal changes nothing here: "no longer waiting" may be a confirm or a cancel.
  const write =
    (method: 'POST' | 'DELETE', path: string, done: (l: StaffLists) => StaffLists, already?: string) =>
    async (reason: string): Promise<ApiError | null> => {
      const r = await api.authed(method, path, { reason });
      if (r.ok || (!!already && r.error.error === already)) change(done);
      return r.ok ? null : r.error;
    };
  const share = () => void Share.share({ message: ONBOARDING_LINK }).catch(() => {});

  const grant = picked?.kind === 'grant' ? picked.grant : undefined;
  const member = picked?.kind === 'member' ? picked.member : undefined;
  const invite = picked?.kind === 'invite' ? picked.invite : undefined;
  const acts = grant ? grantActs(staff, self, grant) : null;
  const gPath = grant && `/galaxy/staff/grants/${encodeURIComponent(grant.id)}`;
  const close = () => setPicked(null);

  const v = lists && people(lists.grants, staff, self);

  return (
    <View style={ui.page}>
      <ScrollView
        contentContainerStyle={{ paddingTop: insets.top + space.big, paddingBottom: insets.bottom + layout.block }}
        refreshControl={<RefreshControl refreshing={pulled} onRefresh={pull} tintColor={color.secondary} />}
      >
        <Header title="Staff" onBack={back} right={<Pill label="Invite" onPress={() => router.push('/staff/invite')} />} />
        {!lists || !v ? (
          read.error && !pulled ? <Failed text="Couldn’t load staff." error={read.error} onRetry={pull} /> : <Loading />
        ) : (
          <>
            <Chips
              options={[
                { key: 'people', label: 'People', count: v.members.length },
                { key: 'roles', label: 'Roles', count: lists.roles.length },
                { key: 'invites', label: 'Invites', count: lists.invites.length },
              ]}
              value={chip}
              onChange={setChip}
            />
            {read.error && !pulled && <Text style={ui.note}>Couldn’t refresh. Pull down to try again.</Text>}
            {chip === 'people' && <People {...v} onPick={setPicked} />}
            {chip === 'roles' &&
              (lists.roles.length === 0 ? (
                <Empty text="No roles yet." />
              ) : (
                <View style={[s.list, s.first]}>
                  {lists.roles.map((r) => {
                    const row = roleRow(r);
                    return <ListRow key={r.id} title={row.title} sub={row.sub} side={row.side} wrap chevron={owner} onPress={owner ? () => router.push({ pathname: '/staff/role', params: { id: r.id } }) : undefined} />;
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
                    return <ListRow key={i.id} title={row.title} sub={row.sub} tag={row.tag} wrap onPress={canWithdraw(staff, self, i) ? () => setPicked({ kind: 'invite', invite: i }) : undefined} />;
                  })}
                </View>
              ))}
          </>
        )}
      </ScrollView>
      {grant && acts && gPath && (acts.confirm || acts.end) && (
        <ReasonSheet
          key={grant.id}
          open
          onClose={close}
          title={grant.name ?? 'No name yet'}
          line={grant.role.name}
          placeholder={acts.told}
          {...(acts.confirm
            ? {
                confirm: 'Confirm',
                onConfirm: write('POST', `${gPath}/confirm`, (l) => afterConfirm(l, grant.id, Date.now())),
                other: acts.end ? { label: CANCEL, bad: true, onConfirm: write('DELETE', gPath, (l) => afterEnd(l, grant.id), 'notOpen') } : undefined,
              }
            : { confirm: CANCEL, bad: true, onConfirm: write('DELETE', gPath, (l) => afterEnd(l, grant.id), 'notOpen') })}
        />
      )}
      {member && lists && (
        <ChangeRoles
          key={member.userId}
          member={member}
          grants={lists.grants}
          roles={lists.roles}
          owner={owner}
          onClose={close}
          onSave={async ({ add, end }, reason) => {
            const r = await saveRoles(api.authed, member.userId, add.map((x) => x.id), end.map((g) => g.id), reason);
            change((l) => afterGrant(r.ended.reduce(afterEnd, l), r.given, member, self, Date.now()));
            // What landed shows at once. Stale: someone else changed them too, so this once the lists are read again, the
            // sheet staying up over them if it was refused.
            if (r.stale) reload();
            return r.error;
          }}
        />
      )}
      {invite && (
        <ReasonSheet
          key={invite.id}
          open
          onClose={close}
          title={inviteRow(invite, self).title}
          line="Papers they haven’t signed are withdrawn with it."
          placeholder="Reason · kept in the history"
          confirm="Withdraw"
          bad
          onConfirm={write('POST', `/galaxy/staff/invites/${encodeURIComponent(invite.id)}/withdraw`, (l) => afterWithdraw(l, invite.id))}
        >
          {/* A phone isn't sent HQ's link by the API: send it again from here. */}
          {invite.contact.startsWith('+') && <Button label="Share link" dark onPress={share} />}
        </ReasonSheet>
      )}
    </View>
  );
}

const CANCEL = 'Cancel access';

function People({ waiting, members, onPick }: ReturnType<typeof people> & { onPick: (p: Picked) => void }) {
  const me = useSession()?.me;
  if (!waiting.length && !members.length) return <Empty text="Nobody on staff yet." />;
  return (
    <>
      {waiting.length > 0 && (
        <>
          <Section title="Waiting" />
          <View style={s.list}>
            {waiting.map((r) => {
              const a = grantActs(me?.staff ?? null, me?.id ?? '', r.grant);
              return <ListRow key={r.grant.id} lead={<Face initials={initials(r.grant.name)} />} title={r.title} sub={r.sub} tag={r.tag} onPress={a.confirm || a.end ? () => onPick({ kind: 'grant', grant: r.grant }) : undefined} />;
            })}
          </View>
        </>
      )}
      {members.length > 0 && (
        <>
          <Section title="People" />
          <View style={s.list}>
            {members.map((r) => (
              // Your own does nothing: the API refuses changing your own roles.
              <ListRow
                key={r.member.userId}
                lead={<Face initials={initials(r.member.name)} />}
                title={r.title}
                sub={r.sub}
                wrap
                chevron={!r.mine}
                onPress={r.mine ? undefined : () => onPick({ kind: 'member', member: r.member })}
              />
            ))}
          </View>
        </>
      )}
    </>
  );
}

// Change roles: the roles ticked as they hold them now, waiting ones too, and one save of what was changed. The ticks are
// kept here, above the sheet, so locking the app loses none of them; after a save that stopped halfway the lists have
// moved on, and it shows only what's left.
function ChangeRoles({
  member,
  grants,
  roles,
  owner,
  onClose,
  onSave,
}: {
  member: StaffMember;
  grants: StaffGrant[]; // everyone's
  roles: StaffRole[];
  owner: boolean;
  onClose: () => void;
  onSave: (changes: ReturnType<typeof roleChanges>, reason: string) => Promise<ApiError | null>;
}) {
  const [chosen, setChosen] = useState<Record<string, boolean>>({});
  const theirs = grants.filter((g) => g.userId === member.userId);
  const ticked = tickedRoles(theirs, chosen);
  const changes = roleChanges(theirs, ticked, roles);
  return (
    <ReasonSheet
      open
      onClose={onClose}
      title={member.name ? `${member.name}’s roles` : 'Their roles'}
      placeholder="Why this changes"
      confirm="Save roles"
      ready={changes.add.length + changes.end.length > 0}
      onConfirm={(reason) => onSave(changes, reason)}
      under={roleChangeLine({ who: member, grants, owner, ...changes })}
      minHeight={52}
      shrink
    >
      <ScrollView style={s.roles} keyboardShouldPersistTaps="handled">
        {roles.map((r, i) => {
          const held = theirs.find((g) => g.role.id === r.id);
          const on = ticked.includes(r.id);
          const word = on && !held ? 'Adding' : !on && held ? 'Taking away' : held && held.status !== 'active' ? 'Waiting' : '';
          return (
            <Fragment key={r.id}>
              {i > 0 && <View style={s.rule} />}
              <Line
                label={r.name}
                sub={rolePages(r.permissions)}
                lead={<Tick on={on} />}
                right={!!word && <Text style={[s.word, word === 'Adding' && s.adding, word === 'Taking away' && s.ending]}>{word}</Text>}
                checked={on}
                chevron={false}
                onPress={() => setChosen(chooseRole(theirs, chosen, r.id, !on))}
              />
            </Fragment>
          );
        })}
      </ScrollView>
    </ReasonSheet>
  );
}

const s = StyleSheet.create({
  list: { marginHorizontal: layout.side, gap: 20 },
  first: { marginTop: layout.block },
  roles: { flexGrow: 0, marginHorizontal: -16 }, // a Line's own margin, so the lines run the sheet's width
  rule: { marginHorizontal: 16, height: 1, backgroundColor: stoneAt(0.12) },
  word: { fontFamily: font.text, fontSize: 14, lineHeight: 20, color: color.secondary },
  adding: { color: color.accent },
  ending: { color: BAD },
});
