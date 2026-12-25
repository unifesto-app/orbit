// Account › Interests (owner, 19 Nov 2026: "add interest cards for events", all four): the kinds of event you like, as
// Explore's old boxes (src/categories.tsx). A tap picks or unpicks at once; Home's near-you list then puts those kinds first
// (src/home/layout.ts). Kept by the API (src/session.ts); the kinds offered are staff's (Galaxy App content, orbit-pm X13).
import { View, useWindowDimensions } from 'react-native';

import { SignInNote } from '../../account/kit';
import { AccountPage } from '../../account/page';
import { columnWidth } from '../../account/rules';
import { CategoryGrid } from '../../categories';
import { useOffered } from '../../content';
import { Failed, Waiting } from '../../rows';
import { reloadInterests, setInterest, useInterestsStatus, useSession } from '../../session';
import { space } from '../../theme';

export default function Interests() {
  const s = useSession();
  const { width } = useWindowDimensions();
  const offered = useOffered();
  const status = useInterestsStatus();
  if (!s)
    return (
      <AccountPage at="/account/interests" title="Interests">
        <SignInNote>Sign in to pick what you like.</SignInNote>
      </AccountPage>
    );
  const picked = s.interests ?? [];
  // A kind staff have since hidden still shows while it's picked, so it can be unpicked.
  const shown = [...offered, ...picked.filter((slug) => !offered.includes(slug))];
  return (
    <AccountPage at="/account/interests" title="Interests">
      <View style={{ marginTop: space.big }}>
        {status === 'ready' ? (
          <CategoryGrid width={columnWidth(width)} only={shown} picked={picked} onPress={(slug) => setInterest(slug, !picked.includes(slug))} />
        ) : status === 'failed' ? (
          <Failed message="Can’t load your interests. Check your connection and try again." retry={() => void reloadInterests()} />
        ) : (
          <Waiting />
        )}
      </View>
    </AccountPage>
  );
}
