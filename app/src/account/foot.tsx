// What ends Account, on the phone and in a tablet's menu: Log out, then Orbit's logo over the version (owner, 15 Nov
// 2026: "at the bottom add orbit logo"; the 3D word until 24 Dec).
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { Alert, Image, StyleSheet, Text, View } from 'react-native';

import { Figures } from '../rows';
import { signOut } from '../session';
import { color, font, space } from '../theme';
import { Pill } from './kit';

export const logOut = () =>
  Alert.alert('Log out of Orbit?', 'You’ll sign back in on this phone with a code or your passkey.', [
    { text: 'Cancel', style: 'cancel' },
    // Back to Home signed out; the API's session ends too.
    {
      text: 'Log out',
      style: 'destructive',
      onPress: () => {
        signOut();
        router.dismissTo('/');
      },
    },
  ]);

export const LogOut = () => <Pill label="Log out" size="wide" dark onPress={logOut} />;

export function AccountFoot() {
  return (
    <View style={styles.foot}>
      <Image source={require('../../assets/splash/logo.png')} style={styles.logo} resizeMode="contain" accessible accessibilityRole="image" accessibilityLabel="Orbit" accessibilityIgnoresInvertColors />
      <Text style={styles.version}>
        <Figures text={`Version ${Constants.expoConfig?.version}`} />
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  foot: { marginTop: 40, alignItems: 'center', gap: space.small },
  logo: { width: 120, height: 40 },
  version: { fontFamily: font.text, fontSize: 12, lineHeight: 17, color: color.secondary },
});
