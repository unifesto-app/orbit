// Appearance: what the app actually supports. Orbit is dark only (app.json's userInterfaceStyle, the Theme board), and
// no flow asks for a light theme, so Dark is the one choice. Two of the phone's accessibility settings change how Orbit
// looks, and Orbit follows them: Reduce Transparency swaps the glass for a solid fill (src/glass.tsx), Reduce Motion
// stops the Home carousel (src/home/Carousel.tsx). Each is also Orbit's own switch (owner, 27 Nov 2026), for Orbit
// alone; when the phone's is on, the row just says On. Titles only, no descriptions (owner, 15 Nov 2026).
// The app icon: the main one or an alternate (the owner's ten, 30 Dec 2026; Vivid is the main one).
import { requireOptionalNativeModule } from 'expo';
import { useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';

import { Row, Rows, Toggle } from '../../account/kit';
import { AccountPage } from '../../account/page';
import { setReduce, useForcedAccessibility, usePhoneAccessibility } from '../../glass';
import { color } from '../../theme';

// expo-alternate-app-icons' own import throws on a build made before it was added, so its native module is looked up
// here instead: null on such a build, and the App icon group is left out, as it is where the phone can't change icons.
type IconModule = {
  supportsAlternateIcons: boolean;
  getAppIconName(): string | null;
  setAlternateAppIcon(name: string | null): Promise<string | null>;
};
const native = requireOptionalNativeModule<IconModule>('ExpoAlternateAppIcons');
const icons = native?.supportsAlternateIcons ? native : null;
// null is the main icon. The other names are app.json's expo-alternate-app-icons entry. Each row shows the icon itself
// (owner, 19 Nov 2026: "allow to see in appearance screen").
// Never remove or rename a name that has shipped: Android keeps the picked icon switched on by that name, so an update
// without it leaves the app with no launcher icon. Heart, Ticket, Glass, Hologram and InOrbit are the first set's names
// (live on Play since 7 Dec 2026), now carrying new art.
const ICONS = [
  { name: null, label: 'Vivid', thumb: require('../../../assets/icons/orbit-thumb.png') },
  { name: 'Heart', label: 'Clean', thumb: require('../../../assets/icons/clean-thumb.png') },
  { name: 'Ticket', label: 'Soft gradient', thumb: require('../../../assets/icons/soft-thumb.png') },
  { name: 'Glass', label: 'Pressed in', thumb: require('../../../assets/icons/pressed-thumb.png') },
  { name: 'Hologram', label: 'Repeat', thumb: require('../../../assets/icons/repeat-thumb.png') },
  { name: 'InOrbit', label: 'Logo', thumb: require('../../../assets/icons/logo-thumb.png') },
  { name: 'VividLine', label: 'Vivid, one line', thumb: require('../../../assets/icons/vivid-line-thumb.png') },
  { name: 'CleanLine', label: 'Clean, one line', thumb: require('../../../assets/icons/clean-line-thumb.png') },
  { name: 'SoftLine', label: 'Soft gradient, one line', thumb: require('../../../assets/icons/soft-line-thumb.png') },
  { name: 'PressedLine', label: 'Pressed in, one line', thumb: require('../../../assets/icons/pressed-line-thumb.png') },
] as const;

export default function Appearance() {
  const selected = <View style={styles.dot} accessibilityLabel="Selected" />;
  const phone = { transparency: usePhoneAccessibility('reduceTransparencyChanged'), motion: usePhoneAccessibility('reduceMotionChanged') };
  const own = { transparency: useForcedAccessibility('reduceTransparencyChanged'), motion: useForcedAccessibility('reduceMotionChanged') };
  const [icon, setIcon] = useState(() => icons?.getAppIconName() ?? null);
  // The dot follows what the phone reports afterwards, so a change the phone refused leaves it where it was.
  const pick = (name: string | null) => {
    if (!icons) return;
    icons
      .setAlternateAppIcon(name)
      .catch(() => {})
      .finally(() => setIcon(icons.getAppIconName()));
  };
  return (
    <AccountPage at="/account/appearance" title="Appearance">
      <Rows title="Theme">
        <Row label="Dark" right={selected} />
      </Rows>

      {icons && (
        <Rows title="App icon" indent={52}>
          {ICONS.map((i) => (
            <Row
              key={i.label}
              lead={<Image source={i.thumb} style={styles.thumb} accessibilityIgnoresInvertColors />}
              label={i.label}
              right={i.name === icon ? selected : undefined}
              onPress={i.name === icon ? undefined : () => pick(i.name)}
            />
          ))}
        </Rows>
      )}

      <Rows title="Accessibility">
        <Row
          label="Reduce transparency"
          value={phone.transparency ? 'On' : undefined}
          right={phone.transparency ? undefined : <Toggle label="Reduce transparency" value={own.transparency} onChange={(on) => setReduce('reduceTransparencyChanged', on)} />}
        />
        <Row
          label="Reduce motion"
          value={phone.motion ? 'On' : undefined}
          right={phone.motion ? undefined : <Toggle label="Reduce motion" value={own.motion} onChange={(on) => setReduce('reduceMotionChanged', on)} />}
        />
      </Rows>
    </AccountPage>
  );
}

const styles = StyleSheet.create({
  // The pick, as on Search's chips: the accent on a dot, never on text.
  dot: { width: 8, height: 8, borderCurve: 'continuous', borderRadius: 4, marginRight: 4, backgroundColor: color.accent },
  // The icon as the home screen rounds it, with an outline so the Charcoal ones keep their edge.
  thumb: { width: 40, height: 40, borderRadius: 9, borderCurve: 'continuous', borderWidth: 1, borderColor: color.border, marginRight: 4 },
});
