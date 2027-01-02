// The public pages as last loaded, kept on the phone and drawn with no signal (Mobile app flow, decision 6): Home,
// Search, an event, a host, a person. Tickets have their own copies (src/session.ts). Never for what sells, or money or
// security: those read the API with useLoad, so a kept price or seat count can't sell anything.
import * as Application from 'expo-application';
import { useFocusEffect } from 'expo-router';
import Storage from 'expo-sqlite/kv-store';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';

import type { Result } from './api';
import { type Answer, drawnOf, keeper } from './keptRules';
import { useLoad } from './load';

const store = keeper(Storage, Application.nativeBuildVersion ?? '');
let epoch = 0; // bumped by a sign-out: an answer still on its way then isn't kept

/** At sign-out: a host's page may say what the account that left follows. */
export function forgetKept() {
  epoch++;
  store.clear();
}

/** When the phone's copy of that answer came, if it has one. */
export const keptAt = (as: string) => store.get(as)?.at ?? null;

const SLOW_MS = 3000; // no answer for this long: the kept one while it's awaited
const AGAIN_MS = 30_000; // with no signal and the page in view, how often it's asked for again

/**
 * useLoad for a public read whose answer is kept on the phone. The kept one is drawn once a request gets no answer, or
 * after 3 seconds without one, never at once: something staff took down mustn't flash. A refusal never draws it, and a
 * 404 or 410 deletes it. `offline` is when what's drawn came, once the last request got no answer. `as` is the key it's
 * kept under, where `key` has the phone's position, which is never written down (src/place.ts).
 */
export function useKept<T>(key: string | null, run: () => Promise<Result<T>>, { keep = false, as = key }: { keep?: boolean; as?: string | null } = {}) {
  const got = useLoad<Answer<T>>(
    key,
    async () => {
      const name = as ?? '';
      const began = epoch;
      const r = await run();
      if (!r.ok) {
        if (r.status === 404 || r.status === 410) store.drop(name);
        return r;
      }
      if (began === epoch) store.put(name, r.data);
      return { ok: true, data: { as: name, at: new Date(), data: r.data } };
    },
    { keep },
  );
  const { loading, reload } = got;
  const noSignal = !!got.error && got.status === 0;

  const [slow, setSlow] = useState<string | null>(null);
  useEffect(() => {
    if (!loading) return;
    const t = setTimeout(() => setSlow(key), SLOW_MS);
    return () => {
      clearTimeout(t);
      setSlow(null);
    };
  }, [key, loading]);

  // The phone's copy, read once when it may be needed: drawnOf says whether it's drawn.
  const wanted = noSignal || (loading && slow === key) ? as : null;
  const kept = useMemo(() => {
    const k = wanted === null ? null : store.get(wanted);
    return k && wanted !== null ? { as: wanted, at: k.at, data: k.data as T } : null;
  }, [wanted]);

  // The signal may be back when the page comes into view again or the app to the front, or while it's being looked at.
  // ponytail: asked every 30 seconds, as nothing in the app says when the network returns (that needs netinfo).
  const again = useRef(false);
  useEffect(() => {
    again.current = noSignal;
  }, [noSignal]);
  useFocusEffect(
    useCallback(() => {
      const retry = () => {
        if (again.current && AppState.currentState === 'active') reload();
      };
      retry();
      const sub = AppState.addEventListener('change', retry);
      const timer = setInterval(retry, AGAIN_MS);
      return () => {
        sub.remove();
        clearInterval(timer);
      };
    }, [reload]),
  );

  return { ...got, ...drawnOf(as, got, slow === key, () => kept) };
}
