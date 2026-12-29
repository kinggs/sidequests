// How an amount, a day and an item are said, in plain text. Pure.

// ---- money ----
// ken-jou-geld/engine.js has the app's one formatter. This is the same thing, until engine.js is
// copied in here (README.md, Before a deploy): then import `money` from it and delete this one.
// The tests hold the two together. Not asked of Intl: it gives a forint no decimals, and the app two.
const UNITS = { BIF: 0, CLP: 0, DJF: 0, GNF: 0, ISK: 0, JPY: 0, KMF: 0, KRW: 0, PYG: 0, RWF: 0, UGX: 0, VND: 0, VUV: 0, XAF: 0, XOF: 0, XPF: 0,
  BHD: 3, IQD: 3, JOD: 3, KWD: 3, LYD: 3, OMR: 3, TND: 3 };
const SIGNS = { ZAR: "R", GBP: "£", USD: "$", EUR: "€" };
export function money(cents, currency){
  const places = Object.hasOwn(UNITS, currency) ? UNITS[currency] : 2, sign = Object.hasOwn(SIGNS, currency) ? SIGNS[currency] : currency || "";
  const all = String(Math.abs(cents)).padStart(places + 1, "0"), at = all.length - places;
  return (cents < 0 ? "−" : "") + sign + (/[A-Z]$/i.test(sign) ? "\u00a0" : "") + all.slice(0, at).replace(/\B(?=(\d{3})+$)/g, "\u00a0") + (places ? "." + all.slice(at) : "");
}

// ---- days, words and items ----
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function day(iso){
  const [y, m, d] = String(iso).split("-").map(Number);
  return MON[m - 1] ? `${d} ${MON[m - 1]} ${y}` : String(iso || "no date");
}
export const dayOf = ms => new Date(ms).toISOString().slice(0, 10);
export const flat = s => String(s ?? "").replace(/\s+/g, " ").trim();
export const count = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;

const BY = by => by === "me" ? "decided" : by === "guess" ? "a guess" : "by a rule";
const STATUS = { new: "not reviewed", auto: "dealt with by a rule", reviewed: "reviewed" };

// One line or email as the tools hand it over: the raw facts, then what sits on top.
export function describe(kind, item, ann, accounts){
  const account = accounts.get(item.account), tags = (ann && ann.tags) || {};
  const out = { id: item.id, kind, on: kind === "line" ? item.posted : item.date, cents: item.cents ?? null };
  if (kind === "line"){
    Object.assign(out, { currency: account?.currency || "", name: flat(item.merchant || item.desc) || "No description", desc: flat(item.desc),
      account: account?.name || "", bought: item.bought || null, card: item.card || "" });
  } else {
    Object.assign(out, { name: flat(item.subject) || "No subject", from: flat(item.from), snippet: flat(item.snippet), due: item.due || null, sort: item.kind || "" });
  }
  return { ...out, tags, note: flat(ann && ann.note), status: (ann && ann.status) || "new" };
}
export function say(x){
  const parts = [`${day(x.on)}: ${x.name}`];
  // An email doesn't say which currency its amount is in, so none is claimed for it.
  if (x.cents !== null) parts.push(x.kind === "line" ? `${money(Math.abs(x.cents), x.currency)} ${x.cents < 0 ? "out" : "in"}` : `about ${money(Math.abs(x.cents), "")}, currency not known`);
  if (x.kind === "line"){
    if (x.desc !== x.name) parts.push(`bank's text "${x.desc}"`);
    if (x.account) parts.push(x.account);
    if (x.bought) parts.push(`bought ${day(x.bought)}`);
  } else {
    parts.push(`email from ${x.from || "no sender"}`);
    if (x.due) parts.push(`due ${day(x.due)}`);
    if (x.snippet) parts.push(`says "${x.snippet}"`);
  }
  const tags = Object.entries(x.tags).map(([t, by]) => `${t} (${BY(by)})`);
  parts.push(tags.length ? "tags: " + tags.join(", ") : "no tags");
  if (x.note) parts.push(`note: ${x.note}`);
  parts.push(STATUS[x.status] || x.status, `id ${x.id}`);
  return "- " + parts.join("; ");
}
