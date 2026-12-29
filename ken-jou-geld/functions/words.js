// How a day and an item are said, in plain text. Pure. An amount is said by engine.js, as in the app.

import { money } from "./engine.js";

// ---- days, words and items ----
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function day(iso){
  const [y, m, d] = String(iso).split("-").map(Number);
  return MON[m - 1] ? `${d} ${MON[m - 1]} ${y}` : String(iso || "no date");
}
// The day it is for the person, not for the server: the function's clock is UTC, two hours behind
// Johannesburg, and a session before breakfast would open on the day before.
const ZONED = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Johannesburg", year: "numeric", month: "2-digit", day: "2-digit" });
export const dayOf = ms => ZONED.format(ms);
const TIMED = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Johannesburg", hour: "2-digit", minute: "2-digit" });
export const clock = ms => `${day(dayOf(ms))} at ${TIMED.format(ms)}`;
export const daysBefore = (iso, n) => new Date(Date.parse(iso) - n * 86400000).toISOString().slice(0, 10);
export const flat = s => String(s ?? "").replace(/\s+/g, " ").trim();
export const count = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;

const BY = by => by === "me" ? "decided" : by === "guess" ? "a guess" : by === "link" ? "matched with its other half" : by === "me:link" ? "decided, with its other half" : `by rule ${String(by).replace(/^rule:/, "")}`;
const STATUS = { new: "not reviewed", auto: "dealt with by a rule", reviewed: "reviewed" };
export const byMatch = ann => Boolean(ann) && ann.status === "auto" && ann.statusBy === "link";

// Where an email has got to (engine.js, mail), as it is said.
const GOT_TO = { linked: x => `its line is ${x.line}`, waiting: x => x.sort === "notice" ? "not posted yet" : "no line for it yet", reversed: () => "let go again before it posted, so nothing was spent",
  before: () => "from before the statements begin", apart: () => "for an account nobody has named yet", ask: () => "waiting for an answer", done: x => x.ann.status === "auto" ? "dealt with by a rule" : "reviewed" };

// One line or email as the tools hand it over: the raw facts, then what sits on top. `post` is what the
// engine makes of an email.
export function describe(kind, item, ann, accounts, post = null){
  const account = accounts.get(item.account), tags = (ann && ann.tags) || {};
  const out = { id: item.id, kind, on: kind === "line" ? item.posted : item.on || item.date, cents: item.cents ?? null };
  if (kind === "line"){
    Object.assign(out, { currency: account?.currency || "", name: flat(item.merchant || item.desc) || "No description", desc: flat(item.desc),
      account: account?.name || "", bought: item.bought || null, card: item.card || "" });
  } else {
    Object.assign(out, { name: flat(item.subject) || "No subject", from: flat(item.from), snippet: flat(item.snippet), due: item.due || null, sort: post ? post.sort : item.kind || "",
      currency: item.currency || "", account: account?.name || "", got: post ? GOT_TO[post.state](post) : "", line: post?.line || "", open: `https://mail.google.com/mail/#all/${item.gmailId}` });
  }
  return { ...out, tags, links: (ann && ann.links) || [], note: flat(ann && ann.note), status: byMatch(ann) ? "matched" : (ann && ann.status) || "new" };
}
export function say(x){
  const parts = [`${day(x.on)}: ${x.name}`];
  // Only a bank's notice says which way its money went, and an email that names no currency is given none.
  if (x.cents !== null) parts.push(x.kind === "line" || x.sort === "notice" ? `${money(Math.abs(x.cents), x.currency)} ${x.cents < 0 ? "out" : "in"}` : `about ${money(Math.abs(x.cents), x.currency)}${x.currency ? "" : ", currency not known"}`);
  if (x.kind === "line"){
    if (x.desc !== x.name) parts.push(`bank's text "${x.desc}"`);
    if (x.account) parts.push(x.account);
    if (x.bought) parts.push(`bought ${day(x.bought)}`);
  } else {
    parts.push(`${x.sort === "notice" ? "the bank's notice" : x.sort && x.sort !== "unsorted" ? x.sort : "email, not sorted yet"}, from ${x.from || "no sender"}`);
    if (x.account) parts.push(x.account);
    if (x.due) parts.push(`due ${day(x.due)}`);
    if (x.snippet) parts.push(`says "${x.snippet}"`);
  }
  const tags = Object.entries(x.tags).map(([t, by]) => `${t} (${BY(by)})`);
  parts.push(tags.length ? "tags: " + tags.join(", ") : "no tags");
  if (x.links.length) parts.push(`linked to ${x.links.join(", ")}`);
  if (x.note) parts.push(`note: ${x.note}`);
  if (x.kind === "email" && x.got) parts.push(x.got, `id ${x.id}`);
  else parts.push(x.status === "matched" ? "dealt with: matched as a transfer" : STATUS[x.status] || x.status, `id ${x.id}`);
  return "- " + parts.join("; ");
}

// A difference between balances (engine.js, gaps). It sits on the day it showed up.
export function describeGap(g, id, ann, accounts){
  const a = accounts.get(g.account);
  return { id, kind: "gap", on: g.to, from: g.from, to: g.to, cents: g.cents, currency: a?.currency || "", account: a?.name || "", note: flat(ann && ann.note), status: (ann && ann.status) || "new" };
}
export const sayGap = x => `- ${x.from === x.to ? day(x.to) : `${day(x.from)} to ${day(x.to)}`}: ${money(Math.abs(x.cents), x.currency)} unexplained on ${x.account || "an account"}: `
  + `the balance doesn't follow from one line to the next. A statement covering those days should settle it, or a note saying what it was; id ${x.id}`;
