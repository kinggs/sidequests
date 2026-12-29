// The email feed's second way in (SPEC.md §3): Claude reads Gmail through its own connector, in a chat that has
// both, and hands the mail over here. These two tools say what to search for and take what was found.
//
// Nothing about an email is decided here: emails.js does all of it, for the script in Gmail and for this alike.
// These are the only tools handed an inbox (inboxFor in store.js), and nothing they say holds a word of an email.

import { answer, stop } from "./common.js";
import { PAGE, filterFrom, nextSearch, reachedBy, takeIn } from "./emails.js";
import { clock, count } from "./words.js";

const wayOf = heard => heard.via === "chat" ? "by Claude in a chat" : "by the script in Gmail";
// What to look for next, in words and as facts.
function searchSay(next, heard){
  if (!next) return heard && heard.via === "script" ? "Nothing to fetch: the script in Gmail is running, and brings the mail in by itself." : "Nothing more to fetch: that is all the mail up to now.";
  return [`Search Gmail for exactly this, ${PAGE} conversations at a time:`, next.query,
    `Then hand over what it finds with add_emails, giving "${next.id}" as the search. It covers ${clock(next.from)} to ${next.last ? "now" : clock(next.to)}${next.last ? "." : "; more is left after it."}`,
    ...(next.left ? [`${count(next.left, "sender")} from the person's own rules didn't fit in the search, so mail from them is found only by its subject.`] : [])].join("\n");
}
const factsOf = (next, heard) => ({ via: heard?.via ?? null, lastOk: heard?.lastOk ?? null, upTo: heard?.reached ?? null, page: PAGE,
  search: next && { id: next.id, query: next.query, from: next.from, to: next.to, last: next.last, sendersLeftOut: next.left } });

export async function emailSearch(inbox){
  const [heard, filter] = await Promise.all([inbox.heard(), inbox.filter(filterFrom)]), next = nextSearch(heard, filter, Date.now());
  return answer([heard ? `The mail is in up to ${clock(heard.reached)}, last brought in ${wayOf(heard)}.` : "No mail has been brought in yet, so this goes back a fortnight, two days at a time.",
    searchSay(next, heard)].join("\n"), factsOf(next, heard));
}

// Gmail's connector gives a time like 2026-12-05T10:00:00Z. One with no zone could be hours out, so it isn't read.
const timeOf = s => /(Z|GMT|UTC|[+-]\d{2}:?\d{2})$/i.test(s) ? Date.parse(s) : NaN;

export async function addEmails(inbox, { search, more, emails }){
  const now = Date.now(), span = reachedBy(search, await inbox.heard(), now);
  if (!span) stop("That isn't a search My Money gave, or it no longer fits. Ask email_search for it again. Nothing was added.");
  // Only a search gone through to its end, every message of it read, moves the feed on. Until then it is done
  // again from its start, or what was left out would never be missed.
  const got = await takeIn(inbox, emails.map(({ when, ...e }) => ({ ...e, at: timeOf(when) })), now, unread => ({ via: "chat", reached: more || unread ? span.from : span.to }));
  const { taken, already, notMoney, unread } = got, heard = await inbox.heard(), next = more || unread ? null : nextSearch(heard, got.filter, now);
  return answer([`${count(taken, "email")} taken, ${already} already there, ${notMoney} not about money and so not kept.`,
    ...(unread ? [`${count(unread, "email")} couldn't be read: each needs the message's own id from Gmail, and its time with its zone. Hand ${unread === 1 ? "that one" : "those"} over again, put right, with the same search.`] : []),
    ...(more ? ["This search has more: give the next page, with the same search."] : unread ? [] : [searchSay(next, heard)])].join("\n"), { taken, already, notMoney, unread, ...factsOf(next, heard) });
}
