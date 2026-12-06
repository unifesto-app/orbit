# Orbit

New app, API, website and contract for Orbit. Plan: see `docs/context/artifacts/orbit-rebuild-plan.md` (draft, not yet approved).

- `api/` - Node 24, Hono, Drizzle on Postgres
- `app/` - Expo (TypeScript)
- `web/` - Next.js (TypeScript), the public site at heyorbit.in
- `galaxy/` - Next.js (TypeScript), the platform admin (Orbit admin)
- `hq/` - Expo (TypeScript), the Orbit HQ staff phone app
- `contract/` - zod schemas and types shared by the API, the app and the web
- `tokens/` - brand and design tokens (colour, corners, gaps, type, glass, 3D) shared by the website, the app and Galaxy; `pnpm --filter @orbit/tokens build` regenerates `tokens.css` and `tokens.json`

## Develop

Requires Node 24 (see `.nvmrc`) and pnpm 10.13.1.

```bash
pnpm install
pnpm typecheck
pnpm test
pnpm build
pnpm --filter @orbit/api dev
```

The API's tests need a Postgres: `createdb orbit_test` locally, or set `TEST_DATABASE_URL`. Running the API needs `DATABASE_URL` and `AUTH_SECRET` (32+ characters); off production, sign-in codes print to its log instead of being sent. Schema changes go in `api/src/db/schema.ts`, then `pnpm --filter @orbit/api db:generate` writes the SQL migration, which the API applies when it starts.

## Deploy

- `api/Dockerfile`, `web/Dockerfile` and `galaxy/Dockerfile` build from the repo root.
- CI (`.github/workflows/ci.yml`) runs typecheck, tests, build and both Docker builds on every push and PR.
- `deploy/deploy.sh` copies the repo to Orbit's own server, `orbit-server` (ap-south-1, its own VPC, nothing shared), and builds and starts `deploy/docker-compose.yml` there: the API, web, Galaxy, Valkey and Caddy. Deploy from a worktree at `origin/main`. It needs `aws login --profile orbit` and `~/.ssh/orbit-key`; port 22 is closed and SSH goes through Session Manager.
- Caddy (`deploy/Caddyfile`) serves heyorbit.in, www., api. and galaxy. behind Cloudflare (Full strict, Authenticated Origin Pulls) with the origin cert in `~/orbit/certs` on the server.
- On the server, `~/orbit/api.env` holds `DATABASE_URL` (database `orbit`, login `orbit_app`, on Orbit's own RDS `orbit-db`), `AUTH_SECRET` and `REDIS_URL=redis://orbit-redis:6379`, Orbit's own Valkey container.
- Sign-in codes (`api/src/auth/senders.ts`), each channel switched on by its own settings in `api.env`:
  - WhatsApp: `WHATSAPP_PHONE_NUMBER_ID` and `WHATSAPP_ACCESS_TOKEN` (the approved `otp` template).
  - Email by Amazon SES: `SES_REGION`, with AWS credentials from the usual chain (on the server, the `orbit-box` instance role, allowed to send only as `@heyorbit.in`); `EMAIL_FROM` defaults to `Orbit <no-reply@updates.heyorbit.in>`.
  - `OPEN_TO`: the opening gate. `*` for everyone, or a comma-separated list of numbers and emails. Unset, nobody gets a code wherever codes really go out.
  - Proof that a code send or Google's start comes from Orbit (`api/src/auth/proof.ts`): App Attest on iPhones (`APP_BUNDLE_ID`: the apps' bundle ids, comma-separated, the Orbit app first; they're also the Android packages Play Integrity takes, each proof naming its own, and one naming none being the first's; unset, the Orbit app, the host apps Orbit Event Partner, Play Partner and Crew, and Orbit HQ; the API's `[proof] … App Attest for …` line at startup shows the list it took), Play Integrity on Android with `PLAY_INTEGRITY_KEY` (a Google Cloud service account's JSON key, its project linked to each app in Play Console's App integrity; list in `APP_BUNDLE_ID` only packages Orbit holds on Play, since a verdict trusts whoever publishes under a listed name) and `PLAY_CERTS` (comma-separated signing-certificate digests that pass without a Play install, copied from the API's `[proof]` log; only keys Orbit alone holds, never a debug keystore's), Turnstile on Galaxy's login with `TURNSTILE_SECRET` (and `TURNSTILE_SITE_KEY` in `galaxy.env`; the Cloudflare widget "Orbit (heyorbit.in)" covers heyorbit.in and its subdomains). `PROOF=enforce` refuses requests without one; unset, failures are only logged.
  - `CODE_DAILY_CAP` (default 500): at this many codes in a day (from midnight IST) on a channel, the API logs an alert, and WhatsApp codes stop until midnight; email codes go on.
  - `REVIEW_CODE` and `REVIEW_EMAILS`: App Store and Play reviewers' sign-in (api/src/auth/review.ts). A 6-digit code and up to four emails, in order Orbit's, Event Partner's, Play Partner's, HQ's reviewer. Those emails take that code and nothing is sent; the API makes their accounts (Event Partner's with a private demo host, Play Partner's with a private demo venue, HQ's with sample answers and no staff access) at every start. Unset both to turn it off.
  - Off production, a channel without its settings prints codes to the API's log instead.

## Orbit HQ app (hq/)

The staff phone app (Expo), shown as Orbit HQ; the code keeps the `galaxy` codename. It signs in with a code (never makes an account), asks for the phone's passcode at launch and after a minute away, and lists the sections the person's staff permissions open (`contract/src/hqNav.ts`, shared with Galaxy's side nav); each row opens its page at hq.heyorbit.in until that section is built in the app. Staff install it from TestFlight and Play's internal testing track.

If `APP_BUNDLE_ID` is set in `~/orbit/api.env`, it must list `in.heyorbit.hq` too, or HQ's sign-in codes are refused under `PROOF=enforce`.

The owner's native steps:

1. Apple Developer: App ID `in.heyorbit.hq` with App Attest on. App Store Connect: a new app "Orbit HQ" (or "Orbit HQ Staff" if the name is taken), bundle `in.heyorbit.hq`. Play Console: create the app `in.heyorbit.hq` and link Play Integrity to the Google Cloud project `heyorbit-app` (App integrity › Play Integrity API), so Orbit holds the package before the API trusts it.
2. `pnpm install` at the repo root, then `cd hq && npx eas init` (writes the EAS project id into `app.json`; commit it).
3. On an iPhone: `cd hq && pnpm ios` (prebuild and a device run, Metro on 8082).
4. Deploy the API with `in.heyorbit.hq` on the proof list (see `APP_BUNDLE_ID` above), and the Orbit HQ rename (hq.heyorbit.in, which the home's rows open, and Analytics leaving "HQ · …" sign-ins out).
5. TestFlight: `eas build -p ios --profile hq`, then `eas submit -p ios --profile hq`. Add staff as internal testers (App Store Connect users, up to 100, no beta review), each with the smallest role and access to Orbit HQ only. A build lasts 90 days.
6. Play: `eas build -p android --profile hq`. Upload the first AAB by hand on the internal testing track (Google's API refuses a new package's first upload); after that `eas submit -p android --profile hq` sends each build there as a draft, which you roll out in Play Console. Add staff Google accounts as internal testers (up to 100).
7. `node hq/scripts/app-icon.cjs` redraws the placeholder icon; replace it with the owner's design when there is one.

## Tickets and Claude Code

Galaxy's Tickets (`/tickets`, once the PM board at `/pm-board`, for any staff member) and Claude Code share one board through the API (`api/src/pm`). Claude Code reaches it as the MCP server `orbit-pm` at `https://api.heyorbit.in/pm/mcp`.

- To connect a computer, the platform owner makes a token in Galaxy, Tickets, Connect Claude, and runs the command shown there once:

  ```bash
  claude mcp add --scope user --transport http orbit-pm https://api.heyorbit.in/pm/mcp --header "Authorization: Bearer <token>"
  ```

- A token works only while the account that made it is the platform owner. When ownership is handed over (by SQL; no route sets `platform_owner`), revoke every token in the same step:

  ```sql
  update pm_tokens set revoked_at = now() where revoked_at is null;
  ```

- After the first deploy, check that Caddy's access log doesn't keep the `Authorization` header (`grep opm_` in it finds nothing), and that Cloudflare lets Claude Code's POSTs to `/pm/mcp` through without a challenge.
