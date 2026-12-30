// Invite (StaffInvite3; Galaxy's Staff › Invite): a phone or email, the roles it gives, the staff papers they sign first
// and a reason. Reads GET /galaxy/staff/roles and GET /galaxy/documents on open (a documents read that fails says so,
// with Try again). POST /galaxy/staff/invites with Galaxy's body (staff.ts inviteBody). A refusal shows the API's words
// and keeps what was typed. Sent, the invite's row goes back to the Staff page (staff.ts newInvite); to a phone, the
// share sheet first offers HQ's onboarding link to send them, as Galaxy's page says to ("Invited by phone? Send them this
// link"); an email is sent it by the API. The platform owner alone gets Edit roles, which opens a role in the editor.
import { type ApiError, type DocList, ONBOARDING_LINK, rolePages, type StaffRole } from '@orbit/contract';
import type { Result } from '@orbit/mobile/api';
import { useLoad } from '@orbit/mobile/load';
import { Header, layout, Pill, Section, styles as ui } from '@orbit/mobile/parts';
import { functional } from '@orbit/tokens';
import { font, space } from '@orbit/mobile/theme';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Stack, TextArea, TextLine, Tick, TickLine } from '../../../../edit';
import { ActionBar, BAR_SPACE, Button, Group, Line } from '../../../../lines';
import { REASON_MAX } from '../../../../lists';
import { isShut } from '../../../../lock';
import { Page } from '../../../../page';
import { api, useSession } from '../../../../session';
import { PickerSheet } from '../../../../sheet';
import { canEditRoles, inviteBody, inviteReady, newInvite, onStaffSaved, staffSaved, staffPapers, toggle } from '../../../../staff';
import { Failed, Loading } from '../../../../states';

const back = () => (router.canGoBack() ? router.back() : router.replace('/staff'));

export default function InviteScreen() {
  return (
    <Page web="/staff" title="Invite">
      <Invite />
    </Page>
  );
}

type Got = { roles: StaffRole[]; docs: DocList | null };
async function readAll(): Promise<Result<Got>> {
  const [roles, docs] = await Promise.all([api.authed<StaffRole[]>('GET', '/galaxy/staff/roles'), api.authed<DocList>('GET', '/galaxy/documents')]);
  return roles.ok ? { ok: true, data: { roles: roles.data, docs: docs.ok ? docs.data : null } } : roles;
}

function Invite() {
  const insets = useSafeAreaInsets();
  const me = useSession()?.me;
  const owner = canEditRoles(me?.staff ?? null);
  const read = useLoad<Got>(me ? `invite|${me.id}` : null, readAll);
  const { reload } = read;
  useEffect(() => onStaffSaved((invite) => !invite && reload()), [reload]); // a role saved from Edit roles, not this screen's own invite
  const [to, setTo] = useState('');
  const [roleIds, setRoleIds] = useState<string[]>([]);
  const [paperIds, setPaperIds] = useState<string[]>([]);
  const [paperRole, setPaperRole] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [editing, setEditing] = useState(false);
  const flying = useRef(false);

  const head = <Header title="Invite" onBack={back} backDisabled={busy} />;
  if (!read.data)
    return (
      <View style={[ui.page, { paddingTop: insets.top + space.big }]}>
        {head}
        {read.error ? <Failed text="Couldn’t load roles." error={read.error} onRetry={reload} /> : <Loading />}
      </View>
    );
  const roles = read.data.roles;
  const papers = staffPapers(read.data.docs);
  // Only what's still offered goes: a role retired or a paper replaced meanwhile drops out of the ticks.
  const shownRoles = roleIds.filter((id) => roles.some((r) => r.id === id));
  const shownPapers = paperIds.filter((id) => papers.some((p) => p.id === id));
  const form = { to, roleIds: shownRoles, paperIds: shownPapers, paperRole, reason };

  const send = async () => {
    const b = inviteBody(form);
    if (!b.body) return setError({ error: 'invalid', message: b.error });
    if (flying.current) return;
    flying.current = true;
    setBusy(true);
    setError(null);
    const r = await api.authed<{ id: string; contact: string; state: string }>('POST', '/galaxy/staff/invites', b.body);
    if (!r.ok) {
      flying.current = false; // sent, it stays held until the screen goes
      setBusy(false);
      return setError(r.error);
    }
    const picked = roles.filter((x) => form.roleIds.includes(x.id)).map((x) => ({ id: x.id, name: x.name }));
    staffSaved(newInvite(r.data, picked, form.paperIds.length, { id: me!.id, name: me!.name ?? null }, Date.now()));
    if (r.data.contact.startsWith('+') && !isShut()) await Share.share({ message: ONBOARDING_LINK }).catch(() => {});
    back();
  };

  return (
    <KeyboardAvoidingView style={ui.page} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + space.big, paddingBottom: insets.bottom + BAR_SPACE }} keyboardShouldPersistTaps="handled">
        {head}
        <View style={s.top} pointerEvents={busy ? 'none' : 'auto'}>
          <Stack>
            <TextLine label="To" placeholder="Phone or email" value={to} onChangeText={setTo} maxLength={254} autoCapitalize="none" autoCorrect={false} autoComplete="off" />
          </Stack>
        </View>
        <View pointerEvents={busy ? 'none' : 'auto'}>
          <Group title="Roles">
            {/* Each role's pages under its name, as Galaxy shows them. */}
            {roles.map((r) => {
              const on = shownRoles.includes(r.id);
              return <Line key={r.id} label={r.name} sub={rolePages(r.permissions)} lead={<Tick on={on} />} checked={on} chevron={false} onPress={() => setRoleIds(toggle(shownRoles, r.id))} />;
            })}
            {owner && <Line key="edit" label="Edit roles" muted onPress={() => setEditing(true)} />}
          </Group>
          {!read.data.docs ? (
            <>
              <Section title="Papers to sign" />
              <Text style={ui.note}>Couldn’t load papers.</Text>
              <View style={ui.out}>
                <Pill label="Try again" onPress={reload} />
              </View>
            </>
          ) : papers.length === 0 ? (
            <>
              <Section title="Papers to sign" />
              <Text style={ui.note}>No published staff papers yet.</Text>
            </>
          ) : (
            <Group title="Papers to sign">
              {papers.map((p) => (
                <TickLine key={p.id} label={p.label} on={shownPapers.includes(p.id)} onPress={() => setPaperIds(toggle(shownPapers, p.id))} />
              ))}
            </Group>
          )}
          {/* Not on StaffInvite3: Galaxy's "Job title on the papers", which fills a paper's {{role}}; the API refuses a paper
              with that blank unfilled. */}
          <View style={s.gap}>
            <Stack>
              <TextLine label="Job title on the papers" value={paperRole} onChangeText={setPaperRole} maxLength={120} />
            </Stack>
          </View>
          <Section title="Reason" />
          <Stack>
            <TextArea value={reason} onChangeText={setReason} placeholder="Everyone with Staff sees this once they sign" maxLength={REASON_MAX} editable={!busy} />
          </Stack>
        </View>
        {error && (
          <Text style={s.error} accessibilityRole="alert">
            {error.message}
          </Text>
        )}
      </ScrollView>
      <ActionBar>
        <Button label="Send invite" onPress={() => void send()} disabled={!inviteReady(form)} busy={busy} />
      </ActionBar>
      {owner && (
        <PickerSheet
          open={editing}
          onClose={() => setEditing(false)}
          title="Edit roles"
          options={roles.map((r) => ({ key: r.id, label: r.name }))}
          onPick={(id) => router.push({ pathname: '/staff/role', params: { id } })}
        />
      )}
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  top: { marginTop: layout.block },
  gap: { marginTop: layout.block },
  error: { marginTop: 12, marginHorizontal: layout.side, fontFamily: font.text, fontSize: 13, lineHeight: 18, color: functional.amber },
});
