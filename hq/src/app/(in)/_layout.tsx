import { color } from '@orbit/mobile/theme';
import { Stack } from 'expo-router';

// Any signed-in account, staff or not (the root layout guards this group). Account and Delete account live here, so an
// account with no staff access can reach them; the staff screens sit one level in, behind (staff)'s gate.
export default function SignedIn() {
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.ground } }} />;
}
