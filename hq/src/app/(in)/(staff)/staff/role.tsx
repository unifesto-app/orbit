// A role (StaffRole3; Galaxy's Staff › New role / Edit): its name and the pages it opens, ticked one by one under each
// section, and a reason. The platform owner's alone, as the API's roleRule: anyone else sees No access. ?id edits that
// role (GET /galaxy/staff/roles on open, PATCH /galaxy/staff/roles/:id {name, permissions, reason}); none makes one
// (POST /galaxy/staff/roles). Retire, once nobody holds it, is PATCH {retire: true, reason}. A refusal shows the API's
// words and keeps what was typed; a save tells the Staff page to read again (staff.ts staffSaved).
import { type ApiError, pageGroups, type StaffPage, type StaffRole } from '@orbit/contract';
import { useLoad } from '@orbit/mobile/load';
import { Header, layout, Pill, Section, styles as ui } from '@orbit/mobile/parts';
import { font, space } from '@orbit/mobile/theme';
import { functional } from '@orbit/tokens';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Stack, TextArea, TextLine, TickLine } from '../../../../edit';
import { Button, Buttons, Group } from '../../../../lines';
import { REASON_MAX } from '../../../../lists';
import { Page } from '../../../../page';
import { isUuid } from '../../../../reports';
import { api, useSession } from '../../../../session';
import { ReasonSheet } from '../../../../sheet';
import { canEditRoles, canRetire, ROLE_NAME_MAX, roleBody, roleMissing, roleTold, staffSaved, toggle } from '../../../../staff';
import { Empty, Failed, Loading, NoAccess } from '../../../../states';

const back = () => (router.canGoBack() ? router.back() : router.replace('/staff'));

export default function RoleScreen() {
  return (
    <Page web="/staff" title="Role">
      <Role />
    </Page>
  );
}

function Role() {
  const insets = useSafeAreaInsets();
  const staff = useSession()?.me.staff ?? null;
  const { id } = useLocalSearchParams<{ id?: string }>();
  const owner = canEditRoles(staff);
  const editing = id !== undefined;
  const read = useLoad<StaffRole[]>(owner && editing && isUuid(id) ? 'staff|roles' : null, () => api.authed<StaffRole[]>('GET', '/galaxy/staff/roles'));
  const top = { paddingTop: insets.top + space.big };
  if (!owner)
    return (
      <View style={[ui.page, top]}>
        <Header title="Role" onBack={back} />
        <NoAccess />
      </View>
    );
  if (editing && !isUuid(id))
    return (
      <View style={[ui.page, top]}>
        <Header title="Role" onBack={back} />
        <Empty text="That role isn’t here." />
      </View>
    );
  if (editing && !read.data)
    return (
      <View style={[ui.page, top]}>
        <Header title="Role" onBack={back} />
        {read.error ? <Failed text="Couldn’t load the role." error={read.error} onRetry={read.reload} /> : <Loading />}
      </View>
    );
  const role = editing ? read.data?.find((r) => r.id === id) : undefined;
  if (editing && !role)
    return (
      <View style={[ui.page, top]}>
        <Header title="Role" onBack={back} />
        <Empty text="That role isn’t here." />
      </View>
    );
  return <Editor key={role?.id ?? 'new'} role={role} />;
}

function Editor({ role }: { role?: StaffRole }) {
  const insets = useSafeAreaInsets();
  const staff = useSession()?.me.staff ?? null;
  const [name, setName] = useState(role?.name ?? '');
  const [pages, setPages] = useState<readonly StaffPage[]>(role?.permissions ?? []);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [retiring, setRetiring] = useState(false);
  const flying = useRef(false);
  const path = role ? `/galaxy/staff/roles/${encodeURIComponent(role.id)}` : '/galaxy/staff/roles';
  const form = { name, pages, reason };

  const missing = roleMissing(form);
  const save = async () => {
    if (missing) return setError({ error: 'invalid', message: missing });
    const b = roleBody(form);
    if (!b.body) return setError({ error: 'invalid', message: b.error });
    if (flying.current) return;
    flying.current = true;
    setBusy(true);
    setError(null);
    const r = await api.authed(role ? 'PATCH' : 'POST', path, b.body);
    flying.current = false;
    setBusy(false);
    if (!r.ok) return setError(r.error);
    staffSaved();
    back();
  };
  const retire = async (why: string): Promise<ApiError | null> => {
    const r = await api.authed('PATCH', path, { retire: true, reason: why });
    if (!r.ok) return r.error;
    setRetiring(false);
    staffSaved();
    back();
    return null;
  };

  return (
    <KeyboardAvoidingView style={ui.page} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + space.big, paddingBottom: insets.bottom + layout.block }} keyboardShouldPersistTaps="handled">
        <Header title={role?.name ?? 'New role'} onBack={back} backDisabled={busy} right={<Pill label="Save" muted={!!missing} onPress={busy ? undefined : () => void save()} />} />
        {error && (
          <Text style={s.error} accessibilityRole="alert">
            {error.message}
          </Text>
        )}
        <View pointerEvents={busy ? 'none' : 'auto'}>
          <View style={s.top}>
            <Stack>
              <TextLine label="Name" value={name} onChangeText={setName} maxLength={ROLE_NAME_MAX} />
            </Stack>
          </View>
          {pageGroups.map((g) => (
            <Group key={g.title} title={g.title}>
              {g.pages.map((p) => (
                <TickLine key={p.page} label={p.label} on={pages.includes(p.page as StaffPage)} onPress={() => setPages(toggle(pages, p.page as StaffPage))} />
              ))}
            </Group>
          ))}
          <Section title="Reason" />
          <Stack>
            <TextArea value={reason} onChangeText={setReason} placeholder={roleTold(!!role)} maxLength={REASON_MAX} editable={!busy} />
          </Stack>
        </View>
        {role && canRetire(staff, role) && (
          <Buttons>
            <Button label="Retire role" bad dark onPress={() => setRetiring(true)} disabled={busy} />
          </Buttons>
        )}
      </ScrollView>
      {role && canRetire(staff, role) && (
        <ReasonSheet key={role.id} open={retiring} onClose={() => setRetiring(false)} title={`Retire ${role.name}`} placeholder="Reason · everyone with Staff sees this" confirm="Retire" bad onConfirm={retire} />
      )}
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  top: { marginTop: layout.block },
  error: { marginTop: 12, marginHorizontal: layout.side, fontFamily: font.text, fontSize: 13, lineHeight: 18, color: functional.amber },
});
