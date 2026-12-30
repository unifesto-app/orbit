// Plain TS (no React Native) so app.config.ts and the screen can both import it.
// Renamed 23 Nov 2026 (owner): Launch → Event Partner, Station → Play Partner. The keys, words, ids and schemes keep the
// old codenames on purpose: the App IDs carry App Attest, the API's proof list (api/src/auth/proof.ts) and Galaxy's
// client counts use them, and nobody sees them. Crew is a role in Event Partner, not an app (owner,
// 30 Dec 2026). `label` is the home-screen name (the full name gets cut off there).
export const variants = {
  launch: { name: 'Orbit Event Partner', label: 'Event Partner', word: 'launch', id: 'in.heyorbit.launch', scheme: 'orbitlaunch' },
  station: { name: 'Orbit Play Partner', label: 'Play Partner', word: 'station', id: 'in.heyorbit.station', scheme: 'orbitstation' },
} as const;

export type Variant = keyof typeof variants;
