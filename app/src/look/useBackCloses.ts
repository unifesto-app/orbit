import { useNavigation } from 'expo-router';
import { useEffect, useRef } from 'react';
import { BackHandler } from 'react-native';

/** Android's back button closes what's open over the page before it does anything else, while this page is the one in view. */
export function useBackCloses(open: boolean, close: () => void) {
  const navigation = useNavigation();
  const now = useRef(close);
  useEffect(() => {
    now.current = close;
  });
  useEffect(() => {
    if (!open) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!navigation.isFocused()) return false;
      now.current();
      return true;
    });
    return () => sub.remove();
  }, [navigation, open]);
}
