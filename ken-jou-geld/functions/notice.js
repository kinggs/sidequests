// Reads what an email says about money from its sender's words alone: subject, snippet and when it
// came (SPEC.md §3). Pure: no imports, no clock, no model. The body is never asked for.
//
//   readEmail({ subject, snippet, at })
//     { kind: "notice", what: "purchase" | "payment" | "received" | "transfer" | "withdrawal" | "reversal",
//       cents, currency, tail, to, card, merchant, on, time, due: "", available, reader }   // a bank's notice
//     { kind: "unsorted", what: "", cents, currency, …, due, available: null, reader }     // anything else
//
// A notice's cents are negative out, as a line's are. Any other email's amount is a size: nothing in
// it says which way. `tail` is the end of the account's number as the bank writes it, `to` that of the
// account a transfer goes to. `available` is a balance, or null. `reader` is the bank whose email it was taken for, even
// where it was not read whole ("FNB notice"), or "none".
//
// One reader per bank, in READERS, each a function that answers null when an email isn't its bank's. A
// reader reads a form of words whole or not at all: an email half understood is kept as unsorted, with
// its link, and nothing in it is guessed.

const DAY = 86400000;
const MON = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const flat = s => String(s ?? "").replace(/\s+/g, " ").trim();
// Gmail gives a snippet with the characters HTML reserves written out.
const ENTITY = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const plain = s => flat(String(s ?? "").replace(/&(?:#(\d{1,6})|#x([0-9a-f]{1,5})|([a-z]{2,4}));/gi, (all, dec, hex, name) =>
  name ? ENTITY[name.toLowerCase()] ?? all : String.fromCodePoint(Math.min(dec ? Number(dec) : parseInt(hex, 16), 0x10ffff))));

const iso = (y, m, d) => { const t = new Date(Date.UTC(y, m, d)); return t.getUTCMonth() === m && t.getUTCDate() === d ? t.toISOString().slice(0, 10) : ""; };
// A day written without its year is the one nearest to when the email came.
function nearest(m, d, at){
  const y = new Date(at).getUTCFullYear();
  return [y - 1, y, y + 1].map(n => iso(n, m, d)).filter(Boolean).sort((a, b) => Math.abs(Date.parse(a) - at) - Math.abs(Date.parse(b) - at))[0] || "";
}
// "R1 234.50", "R1,234" or "R42056" once its currency is off, in hundredths. Every currency a reader here knows has them.
const hundredths = s => { const [whole, part = ""] = s.replace(/[ ,]/g, "").split("."); return Number(whole) * 100 + Number(part.padEnd(2, "0")) || 0; };

// ---- FNB ----
//
// Its notices are one sentence, the subject and the first line of the body alike, after the bank's name
// and a smiley. The name isn't relied on: the bank's own brands put theirs there. In the forms below
// <R> is an amount, <a> an account as "a/c.." and digits, <c> a card as "card.." and digits:
//
//   <R> reserved for purchase @ <shop> from <a> using <c>. 5Dec 13:26
//   <R> paid from <a> @ <how>. Ref.<words>. 5Dec 13:26        <R> paid to <a> @ <how>. Ref.<words>. …
//   <R> t/fer from <a> to <a> @ <how>. …                      <R> withdrawn from <a> using <c> @ <where>. …
//   REVERSAL of <R> for goods purchased from <a> using <c>. …
//
// The body's copy also has "Avail <R>." before the date or the reference, in whole rands, but not on a
// reversal or on money that came in. Debit orders come as "Payments for 05 Dec", a list the snippet cuts off.
const R = String.raw`([A-Z]{1,3})\s?(\d[\d ,]*(?:\.\d{2})?)`, FROM = String.raw`(?:(?! from | to | @ ).)*?a\/c\.\.(\d{3,12})`, CARD = String.raw`(?: using card\.\.(\d{2,6}))?`;
const WHEN = String.raw`\s?(\d{1,2})([A-Z][a-z]{2}) (\d{2}:\d{2})(?: .*)?`;
const FNB = [
  ["purchase", -1, String.raw`${R} reserved for purchase @ (?<shop>.+) from ${FROM}${CARD}\.${WHEN}`, ["cur", "sum", "", "tail", "card", "d", "m", "time"]],
  ["payment", -1, String.raw`${R} paid from ${FROM}${CARD} @ (?<how>.+?)\.(?: Ref\.(?<ref>.+?)\.)?${WHEN}`, ["cur", "sum", "tail", "card", "", "", "d", "m", "time"]],
  ["received", 1, String.raw`${R} paid to ${FROM} @ (?<how>.+?)\.(?: Ref\.(?<ref>.+?)\.)?${WHEN}`, ["cur", "sum", "tail", "", "", "d", "m", "time"]],
  ["transfer", -1, String.raw`${R} t\/fer from ${FROM} to ${FROM} @ (?<how>.+?)\.${WHEN}`, ["cur", "sum", "tail", "to", "", "d", "m", "time"]],
  ["withdrawal", -1, String.raw`${R} withdrawn from ${FROM}${CARD} @ (?<how>.+?)\.${WHEN}`, ["cur", "sum", "tail", "card", "", "d", "m", "time"]],
  ["reversal", 1, String.raw`REVERSAL of ${R} for goods purchased from ${FROM}${CARD}\.${WHEN}`, ["cur", "sum", "tail", "card", "d", "m", "time"]]
].map(([what, sign, words, names]) => ({ what, sign, form: new RegExp(`^${words}$`), names }));
const SMILE = ":-) ", CLOSING = " Please do NOT reply", AVAIL = /\s?\bAvail ([A-Z]{1,3})\s?(-?)(\d[\d ,]*(?:\.\d{2})?)\.(?= |$)/;
const currencyOf = word => word === "R" ? "ZAR" : /^[A-Z]{3}$/.test(word) ? word : "";

function oneNotice(text, at){
  for (const { what, sign, form, names } of FNB){
    const hit = form.exec(text);
    if (!hit) continue;
    const f = Object.fromEntries(names.map((n, i) => [n, hit[i + 1] || ""])), g = hit.groups || {}, m = MON.indexOf(f.m.toLowerCase());
    const currency = currencyOf(f.cur), cents = hundredths(f.sum), on = m < 0 ? "" : nearest(m, Number(f.d), at);
    // Weeks from the day the email came, it isn't the notice of anything happening now.
    if (!currency || !cents || !on || Math.abs(Date.parse(on) - at) > 10 * DAY) return null;
    return { kind: "notice", what, cents: sign * cents, currency, tail: f.tail, to: f.to || "", card: f.card || "", merchant: flat(g.shop || g.ref || g.how), on, time: f.time, due: "" };
  }
  return null;
}
function fnb({ subject, snippet, at }){
  const digest = /^Payments for \d{1,2} [A-Z][a-z]{2}$/.test(subject), cut = subject.indexOf(SMILE), said = snippet.indexOf(SMILE);
  if (digest ? said < 0 : cut < 2 || cut > 40) return null;
  let first = said < 0 ? "" : snippet.slice(said + SMILE.length), avail = AVAIL.exec(first);
  if (digest){
    // A list of one, with the bank's closing words after it, is a notice in full. Any other is cut off
    // somewhere, and what was cut can't be known.
    const end = first.indexOf(CLOSING);
    if (first.includes(SMILE) || end < 0) return {};
    first = first.slice(0, end); avail = AVAIL.exec(first);
  }
  const body = first.replace(AVAIL, ""), text = digest ? body : flat(subject.slice(cut + SMILE.length));
  const notice = oneNotice(text, at);
  if (!notice) return {};
  // The balance is the notice's only where the snippet is of the same sentence.
  const own = avail && currencyOf(avail[1]) === notice.currency && body.startsWith(text.slice(0, body.length)) && body.length >= Math.min(text.length, 40);
  return { ...notice, available: own ? (avail[2] ? -1 : 1) * hundredths(avail[3]) : null };
}
export const READERS = { FNB: fnb };

// ---- any other email: an amount and a due date, where it names just one ----

const SIGN = { R: "ZAR", ZAR: "ZAR", "£": "GBP", GBP: "GBP", $: "USD", USD: "USD", "€": "EUR", EUR: "EUR" };
const SUM = /(?<![\w.$£€])(ZAR|GBP|USD|EUR|R|£|\$|€)\s?(\d{1,3}(?:[ ,]\d{3})+|\d+)(?:\.(\d{2}))?(?![\d,]*\w)/g;
const DUE = /\b(?:due|payable|pay by|payment by|renews|renewal|debited)\b[^\d.]{0,24}(?:(\d{4})-(\d{2})-(\d{2})|(\d{1,2})\/(\d{1,2})\/(\d{4})|(\d{1,2})(?:st|nd|rd|th)? ([a-z]{3})[a-z]*(?:,? (\d{4}))?)/i;
function claim({ subject, snippet, at }){
  const text = `${subject} . ${snippet}`, sums = new Map();
  for (const [, sign, whole, part = "00"] of text.matchAll(SUM)){ const cents = hundredths(`${whole}.${part}`); if (cents) sums.set(SIGN[sign] + cents, { cents, currency: SIGN[sign] }); }
  const [only] = sums.size === 1 ? sums.values() : [], d = DUE.exec(text);
  let due = "";
  if (d) due = d[1] ? iso(Number(d[1]), d[2] - 1, Number(d[3])) : d[4] ? iso(Number(d[6]), d[5] - 1, Number(d[4]))   // day first, as it is written here
    : MON.includes(d[8].toLowerCase()) ? (d[9] ? iso(Number(d[9]), MON.indexOf(d[8].toLowerCase()), Number(d[7])) : nearest(MON.indexOf(d[8].toLowerCase()), Number(d[7]), at)) : "";
  return { cents: only ? only.cents : null, currency: only ? only.currency : "", due };
}

export function readEmail(email){
  const said = { subject: flat(email.subject), snippet: plain(email.snippet), at: email.at };
  const none = { kind: "unsorted", what: "", cents: null, currency: "", tail: "", to: "", card: "", merchant: "", on: "", time: "", due: "", available: null, reader: "none" };
  for (const [bank, read] of Object.entries(READERS)){ const got = read(said); if (got) return { ...none, ...got, reader: bank + " notice" }; }
  return { ...none, ...claim(said) };
}
