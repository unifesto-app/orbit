// Tries each way of opening a link in turn and stops at the first that works; when none does, `fail` says so.
// Sentry ORBIT-APP-2 (28 Nov 2026, Orbit 1.0.0 build 2): iOS refused Linking.openURL('https://heyorbit.in/terms'). The bare
// call's rejection went unhandled, so the tap did nothing. The phone-bound caller is src/openLink.ts.
export type Opener = (url: string) => Promise<unknown>;

export async function openFirst(url: string, openers: readonly Opener[], fail: () => void): Promise<void> {
  for (const open of openers) {
    try {
      await open(url);
      return;
    } catch {
      // the next one
    }
  }
  fail();
}
