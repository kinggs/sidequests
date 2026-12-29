// The email feed's second way in (SPEC.md §3): Claude reads Gmail through its own connector, in a chat that has
// both, and hands the mail over here. These two tools say what to search for and take what was found.
//
// Nothing about an email is decided here: emails.js does all of it, for the script in Gmail and for this alike.
// These are the only tools handed an inbox (inboxFor in store.js), and nothing they say holds a word of an email.

import { answer, stop } from "./common.js";
import { PAGE, checkFor, checkedBy, filterFrom, nextSearch, reachedBy, takeIn } from "./emails.js";
import { clock, count } from "./words.js";

const wayOf = heard => heard.via === "chat" ? "by Claude in a chat" : "by the script in Gmail";
// What to look for next, in words and as facts.
function searchSay(next, heard){
  if (!next) return heard && heard.via === "script" ? "Nothing to fetch: the script in Gmail is running, and brings the mail in by itself." : "Nothing more to fetch: that is all the mail up to now.";
  return [`Search Gmail for exactly this, ${PAGE} conversations at a time:`, next.query,
    `Then hand over what it finds with add_emails, giving "${next.id}" as the search. It covers ${clock(next.from)} to ${next.last ? "now" : clock(next.to)}${next.last ? "." : "; more is left after it."}`,
    ...(next.left ? [`${count(next.left, "sender")} from the person's own rules didn't fit in the search, so mail from them is found only by its subject.`] : [])].join("\n");
}
// The one quick look for what the feed missed, once there is nothing to fetch.
const checkSay = check => check ? ["Before the briefing, one quick look for what the feed missed. Search Gmail once for exactly this:", check.query,
  `Look at the newest ${PAGE} conversations and no more, by sender and subject alone. Hand over only what is plainly about money, by add_emails with "${check.id}" as the search and no more to come: an empty list when there is none, and then say nothing of it.`] : [];
const factsOf = (next, heard, check = null) => ({ check: check && { id: check.id, query: check.query, from: check.from, to: check.to }, via: heard?.via ?? null, lastOk: heard?.lastOk ?? null, upTo: heard?.reached ?? null, page: PAGE,
  search: next && { id: next.id, query: next.query, from: next.from, to: next.to, last: next.last, sendersLeftOut: next.left } });

export async function emailSearch(inbox){
  const [heard, filter] = await Promise.all([inbox.heard(), inbox.filter(filterFrom)]), now = Date.now(), next = nextSearch(heard, filter, now), check = checkFor(heard, filter, now);
  return answer([heard ? `The mail is in up to ${clock(heard.reached)}, last brought in ${wayOf(heard)}.` : "No mail has been brought in yet, so this goes back a fortnight, two days at a time.",
    searchSay(next, heard), ...checkSay(check)].join("\n"), factsOf(next, heard, check));
}

// Gmail's connector gives a time like 2026-12-05T10:00:00Z. One with no zone could be hours out, so it isn't read.
const timeOf = s => /(Z|GMT|UTC|[+-]\d{2}:?\d{2})$/i.test(s) ? Date.parse(s) : NaN;

const unreadSay = n => n ? [`${count(n, "email")} couldn't be read: each needs the message's own id from Gmail, and its time with its zone. Hand ${n === 1 ? "that one" : "those"} over again, put right, with the same search.`] : [];

// What the check found is in: how many were missed, and whether the filter is what lacks something.
function missed({ taken, already, notMoney, unread, lacks }, heard){
  return answer([taken ? `${count(taken, "email")} the feed missed, now in. Say so in one short sentence in the briefing.` : "Nothing was missed, so say nothing of it.",
    ...(taken && lacks ? ["The filter doesn't know this kind of mail. At the close, note that as a gap in general words: the kind of sender or subject, never the sender or the subject itself. A rule for the sender, once the person has sorted it, teaches the feed at once."] : []),
    ...unreadSay(unread)].join("\n"), { taken, already, notMoney, unread, filterLacks: lacks, ...factsOf(null, heard) });
}

export async function addEmails(inbox, { search, more, emails }){
  const now = Date.now(), was = await inbox.heard(), looked = checkedBy(search, was), rows = emails.map(({ when, ...e }) => ({ ...e, at: timeOf(when) }));
  if (looked) return missed(await takeIn(inbox, rows, now, "chat", null, looked), await inbox.heard());
  const span = reachedBy(search, was, now);
  if (!span) stop("That isn't a search My Money gave, or it no longer fits. Ask email_search for it again. Nothing was added.");
  // Only a search gone through to its end, every message of it read, moves the feed on. Until then it is done
  // again from its start, or what was left out would never be missed.
  const got = await takeIn(inbox, rows, now, "chat", unread => ({ via: "chat", reached: more || unread ? span.from : span.to }));
  const { taken, already, notMoney, unread } = got, heard = await inbox.heard(), done = !more && !unread, next = done ? nextSearch(heard, got.filter, now) : null, check = done ? checkFor(heard, got.filter, now) : null;
  return answer([`${count(taken, "email")} taken, ${already} already there, ${notMoney} not about money and so not kept.`,
    ...unreadSay(unread),
    ...(more ? ["This search has more: give the next page, with the same search."] : unread ? [] : [searchSay(next, heard), ...checkSay(check)])].join("\n"), { taken, already, notMoney, unread, ...factsOf(next, heard, check) });
}
