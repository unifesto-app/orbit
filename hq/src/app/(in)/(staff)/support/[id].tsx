import { type ApiError, hasPage, type StaffSupportThread } from '@orbit/contract';
import { Figures, Header, layout, Pill, styles as ui } from '@orbit/mobile/parts';
import { color, font, space } from '@orbit/mobile/theme';
import { functional } from '@orbit/tokens';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Tag, Tags } from '../../../../lines';
import { openPage, Page } from '../../../../page';
import { api, useSession } from '../../../../session';
import { Failed, Loading } from '../../../../states';
import { ReplyBar, Thread } from '../../../../thread';
import { statusAction, threadHead } from '../../../../threads';

// A support thread (SupportThread3; Galaxy's support/[id]): GET /galaxy/support/:id on opening and on a pull. Reply
// (POST …/reply {body}) and Close or Reopen (POST …/status {status}) each answer the thread as the API now has it, and
// that answer is what shows: a reply marks it Answered because the API says so. The contact line opens the person for
// holders of Users, as Galaxy's From link.
export default function SupportThread() {
  return (
    <Page web="/support/[id]" title="Support">
      <Body />
    </Page>
  );
}

function Body() {
  const insets = useSafeAreaInsets();
  const staff = useSession()?.me.staff ?? null;
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const path = `/galaxy/support/${encodeURIComponent(id)}`;
  const [t, setT] = useState<StaffSupportThread | null>(null);
  const [error, setError] = useState<ApiError | null>(null); // the last read's
  const [acted, setActed] = useState<ApiError | null>(null); // Close or Reopen's refusal
  const [pulled, setPulled] = useState(false);
  const busy = useRef(false);
  const turn = useRef(0); // each read and write's number, in the order they started
  const applied = useRef(0); // the number of the answer shown: an older one coming in late is dropped
  const apply = (at: number, data: StaffSupportThread) => {
    if (at < applied.current) return;
    applied.current = at;
    setT(data);
    setError(null); // fresh: an older failed pull no longer stands
  };

  const read = useCallback(async () => {
    const at = ++turn.current;
    const r = await api.authed<StaffSupportThread>('GET', path);
    if (r.ok) apply(at, r.data);
    if (at === turn.current) setError(r.ok ? null : r.error);
  }, [path]);
  useEffect(() => void read(), [read]);
  const pull = () => {
    setPulled(true);
    void read().finally(() => setPulled(false));
  };
  // A write: the API's thread back, shown as it is.
  const write = async (to: string, body: unknown): Promise<ApiError | null> => {
    const at = ++turn.current;
    const r = await api.authed<StaffSupportThread>('POST', `${path}/${to}`, body);
    if (!r.ok) return r.error;
    // A pull overtook this write: what it read may predate the write, so read again rather than drop it.
    if (at < applied.current) void read();
    else apply(at, r.data);
    setActed(null); // done: an older refusal no longer stands
    return null;
  };
  const setStatus = async (status: 'open' | 'closed') => {
    if (busy.current) return; // one send per tap
    busy.current = true;
    const e = await write('status', { status });
    if (e) setActed(e);
    busy.current = false;
  };

  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  if (!t)
    return (
      <View style={[ui.page, { paddingTop: insets.top + space.big }]}>
        <Header title="Support" onBack={back} />
        {error ? <Failed text="Couldn’t load this thread." error={error} onRetry={pull} /> : <Loading />}
      </View>
    );

  const head = threadHead(t, Date.now());
  const act = statusAction(t);
  const person = hasPage(staff, 'users');
  const contact = (
    <Text style={s.contact}>
      <Figures>{head.contact}</Figures>
    </Text>
  );
  return (
    <KeyboardAvoidingView style={ui.page} behavior="padding">
      <Thread
        head={
          <>
            <Header title={head.title} onBack={back} right={<Pill label={act.label} onPress={() => void setStatus(act.status)} />} />
            <Tags>
              {head.tags.map((x) => (
                <Tag key={x.text} {...x} />
              ))}
            </Tags>
            {person ? (
              <Pressable onPress={() => openPage(`/users/${encodeURIComponent(t.person.id)}`)} accessibilityRole="link" accessibilityHint="Opens their page">
                {contact}
              </Pressable>
            ) : (
              contact
            )}
            {error && !pulled && <Text style={ui.note}>Couldn’t refresh. Pull down to try again.</Text>}
          </>
        }
        messages={t.messages}
        refresh={<RefreshControl refreshing={pulled} onRefresh={pull} />}
      />
      {/* Close or Reopen's refusal, outside the scroll so the thread opening at its newest can't hide it. */}
      {acted && (
        <Text style={s.error} accessibilityRole="alert">
          {acted.message}
        </Text>
      )}
      <ReplyBar onSend={(body) => write('reply', { body })} />
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  contact: { marginTop: 8, marginHorizontal: layout.side, fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  error: { marginTop: 8, marginHorizontal: layout.side, fontFamily: font.text, fontSize: 13, lineHeight: 18, color: functional.amber },
});
