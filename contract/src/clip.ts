import { z } from "zod";

// Hear them first (APP24): one Spotify track, YouTube video or Instagram post on a performer's page, a person's or an
// act host's. Stored as its plain link; the app opens it there, the website plays it in the service's own player.

export const CLIP_ON = { spotify: "Spotify", youtube: "YouTube", instagram: "Instagram" } as const;
export type ClipKind = keyof typeof CLIP_ON;
export type ReadClip = { kind: ClipKind; id: string; url: string; embed: string };

const SPOTIFY = /^\/(?:intl-[a-z]{2,5}\/)?track\/([A-Za-z0-9]{22})\/?$/;
const YT = /^[A-Za-z0-9_-]{11}$/;
const INSTAGRAM = /^\/(?:[A-Za-z0-9._]{1,30}\/)?(p|reels?)\/([A-Za-z0-9_-]{5,40})\/?$/;

const spotify = (id: string): ReadClip => ({ kind: "spotify", id, url: `https://open.spotify.com/track/${id}`, embed: `https://open.spotify.com/embed/track/${id}` });
const youtube = (id: string | null | undefined): ReadClip | null =>
  id && YT.test(id) ? { kind: "youtube", id, url: `https://www.youtube.com/watch?v=${id}`, embed: `https://www.youtube-nocookie.com/embed/${id}` } : null;

/** The clip a link names, or null for anything else. Both links are made from its id alone, so nothing else in what was
 * pasted (tracking, a playlist) reaches a page. */
export function readClip(text: string | null | undefined): ReadClip | null {
  let u: URL;
  try {
    u = new URL((text ?? "").trim());
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || u.username || u.password || u.port) return null;
  switch (u.hostname) {
    case "open.spotify.com": {
      const id = SPOTIFY.exec(u.pathname)?.[1];
      return id ? spotify(id) : null;
    }
    case "youtu.be":
      return youtube(/^\/([^/]+)\/?$/.exec(u.pathname)?.[1]);
    case "youtube.com":
    case "www.youtube.com":
    case "m.youtube.com":
    case "music.youtube.com":
      return youtube(/^\/watch\/?$/.test(u.pathname) ? u.searchParams.get("v") : /^\/shorts\/([^/]+)\/?$/.exec(u.pathname)?.[1]);
    case "instagram.com":
    case "www.instagram.com": {
      const [, at, id] = INSTAGRAM.exec(u.pathname) ?? [];
      if (!at || !id) return null;
      const url = `https://www.instagram.com/${at === "p" ? "p" : "reel"}/${id}/`;
      return { kind: "instagram", id, url, embed: `${url}embed/` };
    }
    default:
      return null;
  }
}

export const CLIP_WHY = "Paste a link to a Spotify track, a YouTube video or an Instagram post";
/** A clip as it's sent: kept as its plain link. */
export const Clip = z
  .string()
  .max(500, CLIP_WHY)
  .transform((s, ctx) => {
    const c = readClip(s);
    if (c) return c.url;
    ctx.addIssue({ code: "custom", message: CLIP_WHY });
    return z.NEVER;
  });

/** What an editor's field holds, as it's sent: null when blank (cleared), undefined when it isn't a clip (CLIP_WHY). */
export const typedClip = (text: string): string | null | undefined => (text.trim() ? readClip(text)?.url : null);

/** The host kinds that perform, so whose page has a clip. */
export const ACT_KINDS = ["performer", "comedy-group", "jam-circle"] as const;
export const hasClip = (kind: string) => (ACT_KINDS as readonly string[]).includes(kind);
