// A claim link someone sent (heyorbit.in/claim/<link>, APP16), which opens here on Android with Orbit installed (app.json's
// intent filter), and on iOS once deploy/Caddyfile's apple-app-site-association lists it: who has a ticket for you and for what, and one button that makes it
// yours, after signing in when signed out. A seat on a hackathon team says which team (APP23). Then the ticket takes this page's place. The web has the same page.
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, Text, View } from 'react-native';

import { Page, Pill } from '../../account/kit';
import { toEvent, toHost } from '../../events';
import { useLoad } from '../../load';
import { EventRow, Failed, Figures, goBack, Missing, SheetSays, Waiting } from '../../rows';
import { api, needsAccount, ticketsChanged } from '../../session';
import { color, font, space } from '../../theme';
import { ticketsApi } from '../../tickets';

export default function Claim() {
  const { link } = useLocalSearchParams<{ link: string }>();
  const page = useLoad(`claim|${link}`, () => ticketsApi(api).offer(link));
  const [now] = useState(Date.now);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string>();
  const sent = useRef(false); // one claim, even from a second tap in the same frame
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);

  if (page.status === 404) return <Missing title="This link isn’t open any more" line="Someone may have claimed it already. Ask your friend for a new one." action="Go back" onPress={goBack} />;
  if (!page.data) return page.error ? <Failed message={page.error.message} retry={page.reload} /> : <Waiting />;
  const o = page.data;
  const who = o.from ?? 'A friend';

  const claim = async () => {
    if (sent.current) return;
    sent.current = true;
    setBusy(true);
    setSaid(undefined);
    const r = await ticketsApi(api).claim(link);
    sent.current = false;
    if (r.ok) {
      ticketsChanged(r.data);
      if (here.current) router.replace(`/ticket/${r.data.id}`);
      return;
    }
    setBusy(false);
    setSaid(r.error.message);
    AccessibilityInfo.announceForAccessibility(r.error.message);
  };

  return (
    <Page>
      <View style={styles.page}>
        <Text style={styles.title} accessibilityRole="header">{o.team ? `Join ${o.team}` : `${who} has a ${o.whole ? 'ticket' : 'seat'} for you`}</Text>
        <EventRow event={toEvent(o.event)} host={toHost(o.event.host)} now={now} found bare kicker past />
        <Text style={styles.line}>
          <Figures text={[o.ticketType.name, o.minAge && `${o.minAge}+ only`].filter(Boolean).join(' · ')} />
        </Text>
        {said && <SheetSays text={said} />}
        <View style={styles.wide}>
          <Pill label={o.team ? (busy ? 'Joining…' : 'Join the team') : busy ? 'Claiming…' : 'Claim my ticket'} size="wide" disabled={busy} onPress={() => needsAccount(() => void claim())} />
        </View>
        <Text style={styles.line}>{`${who}${o.team ? ' and the team' : ''} will see your name.`}</Text>
      </View>
    </Page>
  );
}

const styles = StyleSheet.create({
  page: { marginHorizontal: 20, gap: space.big },
  title: { fontFamily: font.headline, fontSize: 26, lineHeight: 32, color: color.text },
  line: { fontFamily: font.text, fontSize: 14, lineHeight: 20, color: color.secondary },
  wide: { marginHorizontal: -20 }, // a wide pill brings the page's margins
});
