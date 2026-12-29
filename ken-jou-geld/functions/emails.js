// Emails on their way in (SPEC.md §3): the one path that both ways take, the script in Gmail (ingest.js) and
// Claude in a chat (fetching.js). What is kept, how it is read, the id it goes under and what is written are
// all decided here, so nothing after this can tell which way an email came.
//
// It is handed a person's inbox (inboxFor in store.js) and never storeFor.

import { EXCEPT, OUTSIDE, WORDS, filterFrom, queryFor, restFor, wants } from "./filter.js";
import { QUIET } from "./engine.js";
import { readEmail } from "./notice.js";
import { VERSION } from "./version.js";
import { dayOf, flat } from "./words.js";

export { EXCEPT, OUTSIDE, WORDS, filterFrom };
export const AT_MOST = 50;                 // emails in one request, or one call
const LONG = { from: 200, subject: 300, snippet: 300, category: 20 };

const text = (v, k) => (typeof v === "string" ? flat(v) : "").slice(0, LONG[k]);
// One email as it is stored, with the balance it carries, or null when it is no email: no id of Gmail's
// or no time. One odd email must not stop the rest, or the feed would stand still behind it for good.
export function rowOf(e, now, route){
  if (!e || typeof e !== "object" || typeof e.id !== "string" || !/^[0-9a-f]{8,32}$/.test(e.id)) return null;
  if (!Number.isInteger(e.at) || e.at < Date.UTC(2004, 3, 1) || e.at > now + 86400000) return null;
  // Not the id Gmail gives alone: an item's annotation goes by its id, and this one must never be a line's.
  const id = "mail-" + e.id, said = { from: text(e.from, "from"), subject: text(e.subject, "subject"), snippet: text(e.snippet, "snippet") };
  const { available, reader, ...read } = readEmail({ ...said, at: e.at }), came = { seenAt: now, origin: { route, reader, code: "connector " + VERSION } };
  return { id, email: { gmailId: e.id, ...said, category: text(e.category, "category").toLowerCase().replace(/^category_/, ""), at: e.at, date: dayOf(e.at), ...read, ...came },
    balance: available === null ? null : { account: "", from: said.from, tail: read.tail, what: "available", on: read.on, time: read.time, at: e.at, cents: available, currency: read.currency, source: "email", ref: id, ...came } };
}

// Takes some emails in and says the feed is alive. `route` is which way they came, "script" or "chat". `beatOf` says what goes on the heartbeat, given how many
// couldn't be read: how far the mail is in (`reached`), or what went wrong. Counts come back, and the filter; no email does.
// `check` is the morning's check (checkFor, below): a person's Claude has looked at these and says they are about money, so
// they are kept though the filter wouldn't, and `lacks` counts those. It says nothing of which way the mail comes.
export async function takeIn(inbox, emails, now, route, beatOf, check = null){
  const rows = emails.map(e => rowOf(e, now, route)).filter(Boolean), filter = await inbox.filter(filterFrom);
  const known = rows.filter(r => wants(r.email, filter)), kept = check ? rows.filter(r => !OUTSIDE.includes(r.email.category)) : known, added = await inbox.add(kept, route, now);
  const unread = emails.length - rows.length;
  if (!check) await inbox.beat(now, beatOf(unread)); else if (!unread) await inbox.looked(check.to);
  return { filter, taken: added, already: kept.length - added, notMoney: rows.length - kept.length, unread, lacks: kept.length - known.length };
}

// ---- what Claude should look for next ----
//
// The mail is gone through from the oldest in pieces, and the feed remembers how far it is in, so stopping at
// any point loses nothing: the next search starts there. Times in a search are in seconds, as Gmail takes them.
const BACK = 14 * 86400000, STEP = 2 * 86400000, OVERLAP = 3600000;   // as in ../gmail/Code.gs
const JUST = 5 * 60000;                    // so near to now that another look would find nothing
export const PAGE = 25;                    // conversations in one page of Gmail's search
const secs = ms => Math.floor(ms / 1000);

// null when there is nothing to fetch: it was just done, or the script is running and does it.
export function nextSearch(heard, filter, now){
  const reached = Math.min(heard?.reached ?? now - BACK, now);
  if (now - reached < JUST || heard && heard.via !== "chat" && now - heard.lastOk < QUIET) return null;
  const from = heard ? reached - OVERLAP : reached, to = Math.min(reached + STEP, now);
  return { id: `${secs(from)}-${secs(to)}`, from, to, last: now - to < JUST, ...queryFor(filter, secs(from), secs(to)) };
}
// How far the mail is in once a search is done, or null when it isn't one this feed could have been given:
// one that starts after what is in would leave a hole that nobody would see.
export function reachedBy(id, heard, now){
  const [from, to] = (/^(\d{9,11})-(\d{9,11})$/.exec(id) || []).slice(1).map(s => Number(s) * 1000);
  if (!from || to <= from || to > now || to - from > STEP + OVERLAP || from > (heard?.reached ?? now - BACK)) return null;
  return { from, to };
}

// ---- the morning's check: what did the feed miss? ----
//
// One search, once the mail is in, for what came since the last check and has none of the filter's words. Claude looks
// at the newest page of it by sender and subject and no further: it has to fit a spoken morning, so it is a sample and no proof.
const FIRST = 86400000, LONGEST = 7 * 86400000, AGAIN = 12 * 3600000;   // the first check's day, the longest, and no second one the same morning
export function checkFor(heard, filter, now){
  if (!heard || nextSearch(heard, filter, now) || heard.checked !== null && now - heard.checked < AGAIN) return null;
  const to = heard.reached, from = Math.max(heard.checked ?? to - FIRST, to - LONGEST);
  return from < to ? { id: `check-${secs(from)}-${secs(to)}`, from, to, query: restFor(filter, secs(from), secs(to)) } : null;
}
// The same check, when it is handed back: it can't go past where the mail is in.
export function checkedBy(id, heard){
  const [from, to] = (/^check-(\d{9,11})-(\d{9,11})$/.exec(id) || []).slice(1).map(s => Number(s) * 1000);
  return from && heard && from < to && to <= heard.reached && to - from <= LONGEST + 1000 ? { from, to } : null;
}
