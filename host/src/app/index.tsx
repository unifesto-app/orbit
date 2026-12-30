import { Redirect } from 'expo-router';

import { landing } from '../launch/hosts';
import { kept, PICKED_HOST, useSession } from '../session';
import { seats } from '../station/seats';
import { isStation } from '../variant';

// Both host apps open on Sign in. Then Play Partner opens on Today, and Event Partner on Events (the picker first with
// several hosts and none picked; an Event lead on their event, Crew on its Scan, an ended seat on welcome:
// launch/hosts.ts landing, EVENT13). Signed in on no venue's team, or with no host or event, it shows the invites screen
// (welcome) instead.
export default function Index() {
  const session = useSession();
  if (!session) return <Redirect href="/signin" />;
  if (isStation) return <Redirect href={!seats(session.me).length ? '/welcome' : '/today'} />;
  return <Redirect href={landing(session.me, kept.get(PICKED_HOST))} />;
}
