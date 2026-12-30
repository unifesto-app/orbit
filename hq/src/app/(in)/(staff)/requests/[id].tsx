// A request (Request3; Galaxy's /requests/[id]): who sent it, the host and its first event, and the answers in the bar,
// each with a reason (POST /galaxy/event-requests/:id/approve, changes or decline). Read on opening and on a pull; an
// answer shows the request the API sends back. No answers on your own request (requests.ts's `decisions`). A host's ask to
// be verified (HQAppVerify, EVENT23) is the same page with its link and host: Verify is POST /galaxy/hosts/:id/verify,
// which answers with the host, so the ask is read again. A change of its
// owner (HQAppOwner, EVENT27) is the page too, its groups from ownerFile. An answer refused because the request moved on (`outdated`)
// takes what was shown off the page until it's read again, and says why.
import { type ApiError, hasPage, type StaffEventRequest, type StaffOwnerRequest, type StaffRequest, type StaffVerifyRequest } from '@orbit/contract';
import { useLoad } from '@orbit/mobile/load';
import { Header, styles as ui } from '@orbit/mobile/parts';
import { color, space } from '@orbit/mobile/theme';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { AccessibilityInfo, Linking, RefreshControl, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { hostWrite } from '../../../../hosts';
import { ActionBar, BAR_SPACE, Button, Group, Line, Tag, Tags } from '../../../../lines';
import { openPage, Page } from '../../../../page';
import { afterVerify, barButton, type Decision, DECISION, decisions, decisionWrite, isId, outdated, ownerFile, reasonHint, requestFile, undoSheet, verifyFile } from '../../../../requests';
import { api, useSession } from '../../../../session';
import { ReasonSheet } from '../../../../sheet';
import { Empty, Failed, Loading } from '../../../../states';

const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

export default function RequestScreen() {
  return (
    <Page web="/requests/[id]" title="Request">
      <RequestPage />
    </Page>
  );
}

function RequestPage() {
  const insets = useSafeAreaInsets();
  const me = useSession()?.me;
  const staff = me?.staff ?? null;
  const { id } = useLocalSearchParams<{ id: string }>();
  const ok = isId(id);
  const [answered, setAnswered] = useState<StaffRequest | null>(null); // the API's answer to a decision
  const [pulled, setPulled] = useState(false);
  const [asking, setAsking] = useState<Decision | null>(null);
  const [refused, setRefused] = useState<string | null>(null); // why the last answer didn't go, the request having moved on
  const [stale, setStale] = useState(false); // and what was shown isn't so any more, till the next good read
  const load = useLoad<StaffRequest>(ok ? `request|${id}` : null, () =>
    api.authed<StaffRequest>('GET', `/galaxy/event-requests/${id}`).then((r) => {
      setPulled(false);
      if (r.ok) {
        setAnswered(null); // a fresh read outdates the answer
        setStale(false);
      }
      return r;
    }),
  );
  const q = stale ? null : answered?.id === id ? answered : load.data;

  const pull = () => {
    setPulled(true);
    setRefused(null);
    load.reload();
  };
  // A refusal for its sheet to show, or null once the page has it: the sheet goes with the old request.
  const refuse = (e: ApiError) => {
    if (!outdated(e.error)) return e;
    setAsking(null);
    setRefused(e.message);
    AccessibilityInfo.announceForAccessibility(e.message);
    setStale(true);
    load.reload();
    return null;
  };

  const head = <Header title={q?.host.name ?? 'Request'} onBack={back} />;
  const said = refused && (
    <Text style={[ui.note, { color: color.text }]} accessibilityRole="alert">
      {refused}
    </Text>
  );
  if (!ok || !q)
    return (
      <View style={[ui.page, { paddingTop: insets.top + space.big }]}>
        {head}
        {said}
        {!ok ? <Empty text="That request isn’t here." /> : load.error ? <Failed text="Couldn’t load the request." error={load.error} onRetry={load.reload} /> : <Loading />}
      </View>
    );

  const can = { people: hasPage(staff, 'users'), hosts: hasPage(staff, 'hosts') };
  const tags = q.kind === 'verify' ? verifyFile(q, can).tags : q.kind === 'owner' ? ownerFile(q, can).tags : requestFile(q, can).tags;
  const acts = decisions(me, q);
  return (
    <View style={ui.page}>
      <ScrollView
        contentContainerStyle={{ paddingTop: insets.top + space.big, paddingBottom: insets.bottom + (acts.length ? BAR_SPACE : space.big) }}
        refreshControl={<RefreshControl refreshing={pulled} onRefresh={pull} tintColor={color.secondary} />}
      >
        {head}
        <Tags>
          {tags.map((t) => (
            <Tag key={t.text} text={t.text} tone={t.tone} />
          ))}
        </Tags>
        {said}
        {load.error && !pulled && <Text style={ui.note}>Couldn’t refresh. Pull down to try again.</Text>}
        {q.kind === 'verify' ? <VerifyGroups q={q} can={can} /> : q.kind === 'owner' ? <OwnerGroups q={q} can={can} /> : <HostGroups q={q} can={can} />}
      </ScrollView>
      {acts.length > 0 && (
        <ActionBar>
          {acts.map((d) => {
            const b = barButton(q, d);
            return <Button key={d} label={b.label} disabled={b.off} bad={DECISION[d].bad} dark={d !== 'approve' && d !== 'verify' && d !== 'owner'} onPress={() => (setRefused(null), setAsking(d))} />;
          })}
        </ActionBar>
      )}
      {acts.map((d) => (
        <ReasonSheet
          key={`${q.id}|${d}`}
          open={asking === d}
          onClose={() => setAsking(null)}
          title={DECISION[d].title}
          placeholder={reasonHint(q, d)}
          confirm={undoSheet(q, d)?.confirm ?? DECISION[d].button}
          line={undoSheet(q, d)?.line}
          bad={DECISION[d].bad}
          onConfirm={async (reason) => {
            if (d === 'verify') {
              if (q.kind !== 'verify') return null; // never: only its asks have the button
              const w = hostWrite(q.host, 'verify', reason, q.id); // the name and the ask shown: a change to either since refuses it
              const r = await api.authed(w.method, w.path, w.body);
              if (!r.ok) return refuse(r.error);
              setAnswered(afterVerify(q, new Date().toISOString()));
              load.reload();
              return null;
            }
            const w = decisionWrite(q.id, d, reason);
            const r = await api.authed<StaffRequest>(w.method, w.path, w.body);
            if (!r.ok) return refuse(r.error);
            setAnswered(r.data);
            return null;
          }}
        />
      ))}
    </View>
  );
}

type Can = { people: boolean; hosts: boolean };

/** A person asking to host: who sent it, the host and its first event. */
function HostGroups({ q, can }: { q: StaffEventRequest; can: Can }) {
  const f = requestFile(q, can);
  return (
    <>
      <Group title="Request">
        {f.request.map((l) => (
          <Line key={l.label} label={l.label} sub={l.sub} value={l.value} onPress={l.open ? () => openPage(l.open!) : undefined} />
        ))}
      </Group>
      <Group title="Host">
        {f.host.map((l) => (
          <Line key={l.label} label={l.label} muted={l.muted} />
        ))}
      </Group>
      <Group title="First event">
        {f.event.map((l) => (
          <Line key={l.label} label={l.label} value={l.value} muted={l.muted} />
        ))}
      </Group>
    </>
  );
}

/** A host asking to be verified: Orbit's answer, its link (the site in full, opened in the browser only when it's https)
 * and the Orbit link that must be on that page, then the host as it is now. */
function VerifyGroups({ q, can }: { q: StaffVerifyRequest; can: Can }) {
  const f = verifyFile(q, can);
  const { link } = f;
  return (
    <>
      {f.answer.length > 0 && (
        <Group title="Answer">
          {f.answer.map((l) => (
            <Line key={l.label} label={l.label} sub={l.sub} value={l.value} />
          ))}
        </Group>
      )}
      <Group title="Is it theirs?">
        <Line label="Their link" sub={f.site.drawn} spoken={`Their link, ${f.site.spoken}`} plain link onPress={link ? () => void Linking.openURL(link.href).catch(() => {}) : undefined} />
        <Line label="Must be on it" value={f.must} plain />
      </Group>
      {link && <Text style={ui.note}>Check the address bar once it opens.</Text>}
      <Group title="Host">
        {f.host.map((l) => (
          <Line key={l.label} label={l.label} value={l.value} onPress={l.open ? () => openPage(l.open!) : undefined} />
        ))}
      </Group>
    </>
  );
}

/** A change of a host's owner: what became of it, whose it is, who it's for and the host. */
function OwnerGroups({ q, can }: { q: StaffOwnerRequest; can: Can }) {
  return ownerFile(q, can).groups.map((g) => (
    <Group key={g.title} title={g.title}>
      {g.lines.map((l, i) => (
        <Line key={i} label={l.label} sub={l.sub} value={l.value} onPress={l.open ? () => openPage(l.open!) : undefined} />
      ))}
    </Group>
  ));
}
