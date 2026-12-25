# WEB28: hosts' own domains

`www.myclub.com` opens a host's page. Built and **off**: the API answers `on: false`, and the Console shows nothing, until
both keys below are set. Written 25 Dec 2026.

## How it works

1. An Admin types the name on Host page. The Console shows two DNS records: a TXT with this host's own code at
   `_orbit.<domain>`, and a CNAME from the domain to `domains.heyorbit.in`.
2. The API looks for the TXT. Only then does it ask Cloudflare for a custom hostname, which makes the certificate.
3. Once Cloudflare says both are active, the domain is live. The web sends `/` on it to `/h/<slug>`, still on their domain.
   Every other address goes to heyorbit.in, so sign-in, booking and paying never run on a domain that isn't Orbit's.

**Why the TXT.** The CNAME is the same for every host. Without the TXT, a domain pointed at Orbit, or left pointing after
its host took it off, could be claimed by any other host, whose page would then show on it.

**The TXT must stay.** It's looked at again every day. Gone two days running, the domain is let go; at once if
another host has proved it, so one that is sold isn't held by its old host. DNS not answering changes nothing.

Subdomains only: Cloudflare supports bare domains (`myclub.com`) on Enterprise plans alone. The host can forward the bare
name to `www` at their registrar.

## Turning it on (owner)

Check each step before the next. None of this is done.

1. **Cloudflare, heyorbit.in zone › SSL/TLS › Custom Hostnames.** Turn it on. 100 names are included, then $0.10 each.
2. **DNS:** a proxied record `domains.heyorbit.in` to the same server as heyorbit.in. Set it as the **fallback origin** and
   wait for Active.
3. **Caddy.** It serves heyorbit.in names only, so a host's domain is refused today. It needs a site for every other name,
   with the same `cf_tls`, to `orbit-web:3000`, and a certificate to offer for names it has none for (`fallback_sni`).
   **Not answered by Cloudflare's docs, so try it with one test domain first:** whether Full (strict) accepts our origin
   certificate for these names (Cloudflare sends the host's domain as both Host and SNI), and whether Authenticated Origin
   Pulls presents its client certificate for them. If either fails, don't loosen `cf_tls`: put a small Worker on the custom
   hostnames that fetches from heyorbit.in and passes the name on, which needs `proxy.ts` to trust a signed header.
4. **Token:** "SSL and Certificates Write" on the heyorbit.in zone and nothing else. In `api.env`: `CLOUDFLARE_ZONE_ID` and
   `CLOUDFLARE_DOMAINS_TOKEN`. The API's start line then says `[domains] hosts' own domains on`.
5. Add a domain you own to a test host in the Console, and open it: `/`, an event link, `/login`.

Off again: remove the two keys and restart the API. Every domain then goes to heyorbit.in.

## Known limits

- Taking a domain off and adding one again skips the 15 seconds between looks, so a script could make extra lookups.
- Every waiting domain is due at every sweep, 50 at a time. One account with many of them would slow the others going live
  with nobody on the page. Fix both before domains are open to every host, not for a trial with a few.

## Files

`api/src/hosts/domains.ts` (routes, Cloudflare, the 10-minute sweep), `contract/src/hosts.ts` (OwnDomain, HostDomain),
`web/src/domain.ts` and `web/src/proxy.ts`, `console/src/app/(console)/[host]/page-settings/domain.tsx`. Table
`host_domains`.
