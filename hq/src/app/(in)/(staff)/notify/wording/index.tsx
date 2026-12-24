// Galaxy's Notifications › Wording list is its kinds by group; here Kinds is that list (NotifKinds3: each kind opens its
// wording), so this path goes there. Notifications' holders only, as Galaxy.
import { Redirect } from 'expo-router';

import { Page } from '../../../../../page';

export default function WordingList() {
  return (
    <Page web="/notifications/wording" title="Wording">
      <Redirect href="/notify" />
    </Page>
  );
}
