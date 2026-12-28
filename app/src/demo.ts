// Orbit's App Review account (me.demo; api/src/auth/review.ts seesDemo): the API answers its lists with made-up events,
// so its public reads go out signed in. Everyone else's never say who's asking (src/events.ts). On its own, so
// demo.test.ts runs it on Node.
/** Whether a request goes with the account's sign-in though the caller sent none. */
export const asDemo = (demo: boolean | undefined, method: string, path: string, access?: string) => !!demo && !access && method === 'GET' && path.startsWith('/public/');
