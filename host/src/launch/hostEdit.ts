// Edit host's form (src/app/host.tsx) as PATCH /hosts/:id takes it: only what changed, blank about and website cleared
// (null), and a website without a scheme read as https:// (the API takes https only, so http:// is refused here first).
// The link (slug) is checked against HostSlug before it goes; the kind is one of kindsFor's.
import { CLIP_WHY, hasClip, HOST_KINDS, HostSlug, typedClip } from '@orbit/contract';

export type HostKind = keyof typeof HOST_KINDS;

export type HostForm = { name: string; about: string; website: string; city: string; visibility: 'public' | 'private'; slug: string; kind: HostKind; clip: string };

/** The kinds an event host may pick: every one but Venue (Play Partner's; its kind is locked by its counter), which
 * stays on the list only for a host that is one already (the API says when it can't move off it). */
export const kindsFor = (now: HostKind) => (Object.keys(HOST_KINDS) as HostKind[]).filter((k) => k !== 'venue' || now === 'venue');

export const SLUG_SHORT = 'Make the link at least 3 characters.';
/** Why a link can't be sent, in HostSlug's words; undefined when it can. */
export function slugWhy(slug: string): string | undefined {
  const r = HostSlug.safeParse(slug);
  if (r.success) return undefined;
  const i = r.error.issues[0]!;
  return i.code === 'too_small' ? SLUG_SHORT : i.code === 'too_big' ? 'Keep the link under 100 characters.' : i.message;
}

/** Leave this host: anyone on its team but the owner (the API refuses the owner). */
export const canLeave = (p: { owner: boolean }) => !p.owner;

export const HTTP_REFUSED = 'Use the https:// address of your website.';

/** The website to send: '' clears it, "example.com" becomes "https://example.com"; `why` when it can't be sent. */
export function siteOf(raw: string): { site: string; why?: undefined } | { site?: undefined; why: string } {
  const t = raw.trim();
  if (!t) return { site: '' };
  if (/^http:\/\//i.test(t)) return { why: HTTP_REFUSED };
  return { site: /^[a-z][a-z0-9+.-]*:\/\//i.test(t) ? t : `https://${t}` };
}

/** What changed between the form as loaded and as it stands, ready for PATCH. */
export function hostChanges(was: HostForm, f: HostForm) {
  const changes: Record<string, unknown> = {};
  const site = siteOf(f.website);
  if (f.name.trim() !== was.name.trim()) changes.name = f.name.trim();
  if (f.about.trim() !== was.about.trim()) changes.about = f.about.trim() || null;
  if (site.site !== undefined && site.site !== was.website.trim()) changes.website = site.site || null;
  if (f.city !== was.city) changes.city = f.city;
  if (f.visibility !== was.visibility) changes.visibility = f.visibility;
  if (f.kind !== was.kind) changes.kind = f.kind;
  const slug = f.slug.trim();
  const linkWhy = slug !== was.slug ? slugWhy(slug) : undefined;
  if (slug !== was.slug && !linkWhy) changes.slug = slug;
  // The clip, on a kind that has one (its field shows for no other): the same clip pasted another way is no change.
  const clip = hasClip(f.kind) ? typedClip(f.clip) : was.clip || null;
  if (clip !== undefined && clip !== (was.clip || null)) changes.clip = clip;
  return { changes, why: site.why, linkWhy, clipWhy: clip === undefined ? CLIP_WHY : undefined };
}

export const NAME_TICK = 'A new name loses the verified tick till Orbit checks it again.';

/**
 * Play Partner's venue page (NewPage): name, about and website only. What Orbit's bubble says: what's wrong, else, on
 * a verified venue's new name, that the tick goes.
 */
export function pageSays(was: HostForm, f: HostForm, verified: boolean) {
  const { changes, why } = hostChanges(was, f);
  const wrong = !f.name.trim() ? 'Give it a name.' : (why ?? null);
  return { changes, wrong, says: wrong ?? (changes.name !== undefined && verified ? NAME_TICK : null) };
}
