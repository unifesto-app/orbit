import * as Application from 'expo-application';

import { variants } from '../variants';

// The native bundle id picks the app, never Constants.expoConfig: one Metro serves both apps' JS, and once a dev
// client is added the config comes from Metro, so it would be whichever variant Metro started with.
const variant = Object.values(variants).find((x) => x.id === Application.applicationId);
export const isStation = variant?.id === variants.station.id;
// An unknown bundle id (neither of the two) is Orbit Event Partner, names and all.
export const isLaunch = !isStation;
export const thisApp = variant ?? variants.launch;
// Orbit Play Partner's Money tab: on hides it (Today and Venue only); off, as since X10, shows it to Admins, fed by
// GET /hosts/:id/money (X4). The one place that toggles it. The walk-in's Pay now QR isn't in the app at all: it
// comes back with its own API, not with this flag. A plain constant: flip it and ship a new build.
export const ONE_0 = false;
