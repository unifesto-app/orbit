// Orbit HQ's launch splash (approved 30 Dec 2026), played by @orbit/mobile/splash: "hq" on Charcoal, a dark indigo glow
// spreading behind it. The native launch screen is plain Charcoal (app.json), so taking over from it shows no seam.
import { type SplashArt, SplashStill } from '@orbit/mobile/splash';
import { palette } from '@orbit/tokens';

export const LOCKUP = require('../assets/splash/lockup.png'); // Sign in's, 300 by 120 points (scripts/splash.cjs)

export const splashArt: SplashArt = {
  name: 'Orbit HQ',
  width: (200 * 1560) / 1538, // the board's 200 points, and the art's margin
  height: (200 * 728) / 1538,
  logo: require('../assets/splash/logo.png'),
  lit: require('../assets/splash/logo-lit.png'),
  end: require('../assets/splash/logo-end.png'),
  near: require('../assets/splash/bloom-near.png'),
  far: require('../assets/splash/bloom-far.png'),
  room: `radial-gradient(ellipse 92% 50% at 50% 48.58%, #655996 0%, ${palette.indigo} 26%, ${palette.ink} 58%, ${palette.charcoal} 100%)`,
};

// The splash, still, over everything while the app isn't in front (app/_layout.tsx): the app switcher's picture of it.
export function Cover() {
  return <SplashStill art={splashArt} />;
}
