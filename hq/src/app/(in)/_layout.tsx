import { color } from '@orbit/mobile/theme';
import { Stack } from 'expo-router';

// Any signed-in account, staff or not (the root layout guards this group and puts the lock over it). Account lives here,
// so an account with no staff access can reach it; Delete account is beside this group (app/delete.tsx), so the lock can
// open it too. The staff screens sit one level in, behind (staff)'s gate.
// A cold deep link to a screen here (say /account) gets the staff screens beneath it to go Back to.
export const unstable_settings = { anchor: '(staff)' };

export default function SignedIn() {
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.ground } }} />;
}
