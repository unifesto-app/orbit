import type { Context } from "hono";
import { fail } from "./http.ts";

// Apple 1.2 asks for a way to filter objectionable content. The only text one person writes that others read is a
// room card (line, reach) and the account name, so those are refused, never masked, here on the server: the list
// changes with a deploy, not an app build.
// ponytail: a word list only. It misses spaced-out ("f u c k"), split ("f*ck") and novel spellings, and any other
// language. Upgrade path: a moderation API on the same three routes.

// Whole words, lowercase, letters only. Nothing that's also a name or an everyday word: "dick", "cock", "ass", "randi"
// (a name), "lauda" and "lund" (surnames), "munda" (a people), "gudda" (Kannada for hill).
const WORDS = new Set([
  // English: abuse and sexual
  "fuck", "fucks", "fucker", "fuckers", "fucking", "fuckin", "fucked", "fuk", "fck", "motherfucker", "motherfuckers",
  "shit", "shits", "shitty", "bullshit", "cunt", "cunts", "pussy", "bitch", "bitches", "bastard", "asshole", "arsehole",
  "dumbass", "jackass", "dickhead", "cocksucker", "whore", "slut", "sluts", "wank", "wanker", "twat", "porn", "nudes",
  "boobs", "tits", "dildo", "blowjob", "handjob", "jizz", "milf", "rape", "rapist",
  // English: slurs
  "nigger", "niggers", "nigga", "niggas", "faggot", "faggots", "fag", "fags", "retard", "retarded", "tranny", "chink",
  "spic", "kike", "paki",
  // Hindi / Hinglish
  "chutiya", "chutiye", "chutia", "chut", "choot", "madarchod", "maderchod", "behenchod", "bhenchod", "benchod",
  "bhosdike", "bhosdi", "bhosda", "bsdk", "gaand", "gaandu", "gandu", "lavda", "lawda", "lodu", "jhatu", "jhaatu",
  "harami", "haramkhor", "chodu", "randwa",
  // Telugu / Tenglish
  "dengu", "dengey", "denga", "dengudu", "dengichuko", "lanja", "lanjakoduka", "lanjakodaka", "lanjodka", "modda",
  "puku", "pooku", "sulli", "kojja", "erripuka", "erripooka",
]);

const LEET: Record<string, string> = { "0": "o", "3": "e", "4": "a", "5": "s", "7": "t", $: "s" };

// The ways one token could be read: 1 as i or l, @ as a or a handle's mark ("@sshole", "@lanja"), and runs of a
// letter squeezed to one ("fuuuck") or two ("asss").
const readings = (token: string) =>
  ["i", "l"].flatMap((one) =>
    ["a", ""].flatMap((at) => {
      const w = token.replace(/[013457@$]/g, (ch) => (ch === "1" ? one : ch === "@" ? at : LEET[ch]!)).replace(/[^\p{L}]+/gu, "");
      return [w, w.replace(/(\p{L})\1+/gu, "$1"), w.replace(/(\p{L})\1{2,}/gu, "$1$1")];
    }),
  );

export const objectionable = (text: string) =>
  text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "") // accents off: "fück" is "fuck"
    .toLowerCase()
    .split(/[^\p{L}\p{N}@$]+/u)
    .filter((t) => /\p{L}/u.test(t)) // a token with no letter is a number (a phone in reach), never leetspeak
    .some((t) => readings(t).some((w) => WORDS.has(w)));

export const notAllowed = (c: Context) => fail(c, 400, "notAllowed", "That wording isn't allowed on Orbit.");
