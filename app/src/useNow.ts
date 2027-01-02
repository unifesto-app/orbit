// The time, for a screen that says how long till something or whether it's on: afresh every half minute, when its page comes
// back into view, and when the app comes back to the front.
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { AppState } from 'react-native';

const EVERY = 30_000;

export function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useFocusEffect(
    useCallback(() => {
      const tick = () => setNow(Date.now());
      tick();
      const timer = setInterval(tick, EVERY);
      const sub = AppState.addEventListener('change', (s) => s === 'active' && tick());
      return () => {
        clearInterval(timer);
        sub.remove();
      };
    }, []),
  );
  return now;
}
