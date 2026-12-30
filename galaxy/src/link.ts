// A link a host typed, as staff may open it (EVENT23, Requests › Verify): null unless it parses as https, with no port or
// sign-in in front of the site ("https://instagram.com@evil.example" is evil.example's). `site` is the hostname in full, a
// name in another script as its punycode, so what staff read is where it goes; `more` is the whole address when it has
// more than the site.
export function linkOf(link: string | null): { href: string; site: string; more: string | null } | null {
  let u: URL;
  try {
    u = new URL(link ?? "");
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || u.username || u.password || u.port) return null;
  return { href: u.href, site: u.hostname, more: u.href === `https://${u.hostname}/` ? null : u.href };
}
