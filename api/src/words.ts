import type { Context } from "hono";
import { fail } from "./http.ts";

// Apple 1.2 asks for a way to filter objectionable content. The only text one person writes that others read is a
// room card (line, reach) and the account name, so those are refused, never masked, here on the server: the list
// changes with a deploy, not an app build.
// ponytail: a word list, Latin script only. Hindi and Telugu abuse is caught typed in Latin letters ("chutiya",
// "lanja"); Devanagari and Telugu script pass unchecked. It also misses spaced-out ("f u c k"), split ("f*ck") and
// novel spellings. Upgrade path: a moderation API on the same three routes.

// Whole words, lowercase, letters only. Nothing that's also a name or an everyday word: "dick", "cock", "ass", "randi"
// (a name), "lauda" and "lund" (surnames), "munda" (a people), "gudda" (Kannada for hill).
const WORDS = new Set([
  // English: abuse and sexual
  "fuck", "fucks", "fucker", "fuckers", "fucking", "fuckin", "fucked", "fuk", "fck", "motherfucker", "motherfuckers",
  "fuckyou", "fucku", "fuckoff",
  "shit", "shits", "shitty", "bullshit", "cunt", "cunts", "pussy", "bitch", "bitches", "bastard", "asshole", "arsehole",
  "dumbass", "jackass", "dickhead", "cocksucker", "whore", "slut", "sluts", "wank", "wanker", "twat", "porn", "nudes",
  "boobs", "tits", "dildo", "blowjob", "handjob", "jizz", "milf", "rape", "rapist",
  // English: slurs
  "nigger", "niggers", "nigga", "niggas", "faggot", "faggots", "fag", "fags", "retard", "retarded", "tranny", "chink",
  "spic", "kike", "paki",
  // Hindi / Hinglish
  "chutiya", "chutiye", "chutia", "chutiyas", "chutiyapa", "chut", "choot", "madarchod", "maderchod", "madherchod",
  "madrchod", "behenchod", "bhenchod", "benchod", "bhosdike", "bhosdika", "bhosdi", "bhosda", "bsdk", "gaand", "gaandu",
  "gandu", "lavda", "lawda", "lodu", "jhatu", "jhaatu", "harami", "haramkhor", "chodu", "randwa", "bhadwa", "bhadwe",
  "kutiya",
  // Telugu / Tenglish
  "dengu", "dengey", "denga", "dengudu", "dengichuko", "lanja", "lanjakoduka", "lanjakodaka", "lanjakoduku", "lanjodka",
  "modda", "puku", "pooku", "sulli", "kojja", "erripuka", "erripooka",
]);

const LEET: Record<string, string> = { "0": "o", "3": "e", "4": "a", "5": "s", "7": "t", $: "s", "!": "i" };

// The ways one token could be read: 1 as i or l; @ as a ("@sshole"), a handle's mark ("@lanja") or where an email
// splits ("fuck@gmail"); and runs of 3+ of a letter squeezed to one ("fuuuck") or two ("asss"). Runs of two stay, so
// "Poorn" and "Pakki" aren't read as listed words ("shiit" gets through).
const readings = (token: string) =>
  [token, ...token.split("@")].flatMap((part) =>
    ["i", "l"].flatMap((one) =>
      ["a", ""].flatMap((at) => {
        const w = part.replace(/[013457@$!]/g, (ch) => (ch === "1" ? one : ch === "@" ? at : LEET[ch]!)).replace(/[^\p{L}]+/gu, "");
        return [w, w.replace(/(\p{L})\1{2,}/gu, "$1"), w.replace(/(\p{L})\1{2,}/gu, "$1$1")];
      }),
    ),
  );

export const objectionable = (text: string) =>
  text
    .normalize("NFKD")
    .replace(/[\p{M}\p{Cf}]/gu, "") // accents off ("fück" is "fuck"), and zero-width characters can't split a word
    .toLowerCase()
    .split(/[^\p{L}\p{N}@$!]+/u) // "." splits too, so "lanja.com" is two words
    .filter((t) => /\p{L}/u.test(t)) // a token with no letter is a number (a phone in reach), never leetspeak
    .some((t) => readings(t).some((w) => WORDS.has(w)));

export const notAllowed = (c: Context) => fail(c, 400, "notAllowed", "That wording isn't allowed on Orbit.");


// What a host may not ask buyers (EVENT18), as Orbit promises to keep it from them: contacts, passwords and money details,
// ID numbers, religion, caste, politics, sexuality, health conditions, gender and age. Whole words, on a question and
// its choices. Allergies, medical and access needs pass until the lawyer has answered, as food does ("Jain").
// ponytail: English in Latin letters, never complete, and it can be got round ("your digits"); reports and HQ's remove
// back it. Where a harmless wording can't be told from a refused one, it's refused.
const any = (...l: string[]) => new RegExp(`\\b(?:${l.join("|")})\\b`, "g");
const NET = "(?:e ?mail|whats ?app|instagram|insta|ig|facebook|fb|twitter|snapchat|telegram|linked ?in|discord|social media)";
const NEVER = any(
  // Contacts, in words that ask for them
  "(?:phone|ph|mobile|mob|cell|tel|telephone|contact|whats ?app) (?:number|no|num|details|info)", "(?:alternate|alternative) (?:number|no)", "emergency contact", "mail (?:id|address)", "e ?mail (?:id|address)", "g ?mail",
  `(?:${NET}|x|social) (?:handle|id|username|user name|account|profile|link|page)s?`,
  // Passwords and codes, card, bank and UPI details
  "pass ?words?", "passcodes?", "otps?", "(?:atm|upi) pin", "pin number", "(?:verification|login|sign in) code",
  "cards? (?:number|no|details)", "(?:credit|debit) cards?", "cvv", "bank (?:account|details)", "account (?:number|no)", "ifsc", "your upi", "upi (?:id|address|handle|details|number)", "(?:gpay|google pay|phone ?pe|paytm) (?:id|number|no)",
  // ID numbers. Having a passport can be asked, what's in it can't
  "a?adhaa?r", "aadaar", "pan (?:card|number|no)", "what ?s your pan", "passport (?:number|no|num|details|copy)", "(?<!\\bhave an? (?:valid )?)passports?", "voter id", "(?:driving|driver s|drivers) licen[cs]e", "ration card",
  "id (?:card )?(?:number|no|proof)", "(?:government|govt) id", "ssn", "social security", "gstin", "gst (?:number|no)",
  // Religion, caste, politics. Jain is a food too, so only as what someone is
  "religions?", "religious", "your faith", "(?<!the )hindus?", "muslims?", "islam", "sikhs?", "christians?", "christianity", "buddhis(?:ts?|m)", "are you (?:a )?jain", "jainism", "(?:which|what|your) community",
  "castes?", "gotra(?:m|s)?", "brahmins?", "dalits?", "obc",
  "politics", "political(?! (?:comedy|satire|humou?r|quiz|debate))", "(?:did|do|will|would) you vote", "you voted", "party do you (?:support|back|follow)", "bjp",
  // Sexuality, health conditions
  "sex", "sexual", "sexuality", "gay", "lesbian", "bisexual", "transgender", "lgbt\\w*", "queer",
  "(?:health|medical) (?:conditions?|issues?|problems?|history|details)", "mental health", "diseases?", "illness(?:es)?", "disabilit(?:y|ies)(?! (?:access|parking|seating))", "disabled(?! (?:access|parking|seating|entry|toilets?))",
  "diabetes", "pregnant", "pregnancy", "hiv", "covid", "asthma", "epilepsy", "medications?", "blood (?:group|type)",
  // Gender and age. "How many under 18" counts guests; a singer's isn't the buyer's
  "genders?", "pronouns?", "(?:fe)?males?(?! (?:vocal\\w*|singers?|voices?))", "non binary", "m f", "boys? or girls?", "girls? or boys?", "(?:man|men) or (?:woman|women)",
  "(?<!\\b(?:golden|new|ice|stone|bronze|middle|space|digital) )age(?! of (?:empires|mythology|sigmar|ultron))", "ages", "how old", "(?:date|year) of birth", "d ?o ?b", "birth ?da(?:te|y)s?", "birth year",
  "(?<!\\bhow many .*)(?:over|above|under|below) (?:1[3-9]|21)(?! (?:k|kms?|miles?|min\\w*|hours?))", "(?:1[3-9]|21) (?:or|and) (?:over|older|above|under|younger)", "are you (?:1[3-9]|21|(?:a )?minor)",
);
const PLUS = /\b(?:16|18|21) ?\+/; // "18+", whose + the plain words lose
// A contact's bare name asks for it in a question, but not as a choice, nor where it's plainly something else: how they
// heard of the event, where updates go, a phone to play on.
const CONTACT = any(NET, "phone", "telephone", "socials", "(?<!\\bgame )username", "your handle", "your number(?! of)", "mobile(?! (?:game|games|gaming|app|apps|photography))");
const HEARD = any("hear", "heard", "(?:find|found) (?:us|out)", "(?:see|saw|seen) (?:us|our)", "follow us", "br(?:ing|ought) you");
const YOURS = any(`your ${NET}`);
const FINE = any(
  `(?:${NET} (?:or|and) )?${NET} updates?`, `updates? (?:on|by|over|via) ${NET}(?: (?:or|and) ${NET})?`,
  "phone or (?:laptop|tablet|computer|pc)", "(?:laptop|tablet|computer|pc) or phone", "(?:which|what) phone do you (?:use|have|own)",
);

const has = (words: RegExp, s: string) => s.search(words) >= 0; // search, as test keeps its place on a "g"
export const cantAsk = (ask: string, choices: readonly string[] = []) => {
  const plain = (s: string) => s.normalize("NFKD").replace(/[\p{M}\p{Cf}]/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const q = plain(ask);
  return (
    [ask, ...choices].some((s) => PLUS.test(s) || has(NEVER, plain(s))) ||
    /\bPAN\b(?!.(?:India|INDIA|Asia))/.test(ask) ||
    (has(HEARD, q) ? has(YOURS, q) : has(CONTACT, q.replace(FINE, " ")))
  );
};
