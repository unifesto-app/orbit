import { Redirect } from 'expo-router';

// An unknown link (orbithq://x) goes to the root, where the guards pick Sign in or Home.
export default function NotFound() {
  return <Redirect href="/" />;
}
