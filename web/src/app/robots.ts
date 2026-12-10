import type { MetadataRoute } from "next";
import { SITE } from "./site";

// Every page open to every crawler (owner, 18 Nov 2026: "google indexing should happen", "llms, chatgpt, claude, gemini
// optimizations") but the personal ones: sign-in, the account and booking. A ticket's page (/t/<link>) is left open so
// a crawler that finds a forwarded link reads its noindex header (next.config.ts) and drops it; disallowed, the bare
// link could still be listed. The AI crawlers are named too, so a reader sees they are welcome on purpose. Cloudflare's "Block AI
// bots" and "Managed robots.txt" settings override this file; both must stay off for heyorbit.in.
const AI = [
  "GPTBot",
  "OAI-SearchBot",
  "ChatGPT-User",
  "ClaudeBot",
  "Claude-SearchBot",
  "Claude-User",
  "anthropic-ai",
  "Google-Extended",
  "PerplexityBot",
  "Perplexity-User",
  "Applebot-Extended",
  "meta-externalagent",
];

// /explore-next: the new Explore while it's built (11 Dec 2026), not a page to list.
const PERSONAL = ["/login", "/account", "/event/*/book", "/explore-next"];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: "*", allow: "/", disallow: PERSONAL },
      { userAgent: AI, allow: "/", disallow: PERSONAL },
    ],
    sitemap: `${SITE}/sitemap.xml`,
  };
}
