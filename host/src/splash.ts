import type { SplashArt } from '@orbit/mobile/splash';
import { palette } from '@orbit/tokens';

import { isLaunch, thisApp } from './variant';

// Each app's launch splash (approved 30 Dec 2026), played by @orbit/mobile/splash: Event Partner ends Charcoal on Iris,
// Play Partner Ink on Pearl. The rooms are the bloom art's own ramps.
const SIZE = { width: (312 * 760) / 1024, height: (312 * 780) / 1024 }; // the art's crop of the board's 312 square
export const splashArt: SplashArt = isLaunch
  ? {
      name: thisApp.name,
      ...SIZE,
      logo: require('../assets/splash/launch/logo.png'),
      lit: require('../assets/splash/launch/logo-lit.png'),
      end: require('../assets/splash/launch/logo-end.png'),
      near: require('../assets/splash/launch/bloom-near.png'),
      far: require('../assets/splash/launch/bloom-far.png'),
      room: `radial-gradient(ellipse 95% 62% at 50% 48.58%, #ddd5f0 0%, ${palette.lilac} 22%, ${palette.iris} 62%, #6a5bb0 100%)`,
    }
  : {
      name: thisApp.name,
      ...SIZE,
      logo: require('../assets/splash/station/logo.png'),
      lit: require('../assets/splash/station/logo-lit.png'),
      end: require('../assets/splash/station/logo-end.png'),
      near: require('../assets/splash/station/bloom-near.png'),
      far: require('../assets/splash/station/bloom-far.png'),
      room: `radial-gradient(ellipse 105% 70% at 50% 48.58%, #fffdf8 0%, ${palette.pearl} 42%, #e4dcf0 72%, ${palette.lilac} 100%)`,
    };
