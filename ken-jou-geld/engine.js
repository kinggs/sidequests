// ken-jou-geld/engine.js — everything that sits on top of the raw facts (SPEC.md §4 to §7).
//
// Pure: no imports, no page, no cloud, no clock. Nothing passed in is ever changed. The app and
// the connector run this same file.
//
//   money(cents, currency, show)                       // an amount as it is written; the one formatter
//   decimals(currency), signOf(currency), currencyIn(cond)   // its decimals; its sign; an amount condition's
//   withCurrency(lines, currencyOf)                    // stored lines, each with its account's currency
//   addTag(ann, tag, lenses), dropTag(ann, tag)        // the person's decisions
//   setTag(ann, tag, by, lenses)                       // the same for "rule:<id>" or "guess"
//   kindOf(line, ann), totals(lines, annOf, currencies)   // the built-in lens; out and in, per currency
//   matches(when, item, ann)                           // does a rule's `when` hold?
//   annotate(item, ann, rules, lenses)                 // one item on arrival: its annotation
//   rerun(items, annOf, rules, lenses)                 // over history: [{ id, ann }] that changed
//   dryRun(rule, items, annOf, rules, lenses)          // { count, examples: [id] } before saving it
//   lensTag(lens, ann), unsettled(lens, items, annOf)  // its one tag; items holding two or more
//   totalsBy(lens, lines, annOf, currencies)           // spending by a lens, with `none` yet, per currency
//   standing(account, lines, balances)                 // what an account holds, or not known
//   holds(type, cents)                                 // the same as it is said: a card's is what is owed
//   transfers(lines, annOf, typeOf)                    // two lines that are one transfer: { pairs, sides }
//   pairUp(a, b, annOf, by), unpair(a, b, annOf), refuse(id, ids, annOf)   // link two; undo it; none of these
//   partner(id, annOf), otherSides(line, lines, annOf, typeOf)   // its other half; what could be
//   edited(id, ann, annOf)                             // a hand edit, and what it undoes on the other half
//   gaps(account, lines, balances)                     // balances its lines don't explain
//   matchExpected(line, ann, expected)                 // ids of the expected items it looks like
//   withStarters(records)                              // the stored lenses over the starting ones, in order
//   question(item, ann, { lenses, rules, alike, annOf })  // what the queue asks about it
//   toName(lenses, q)                                 // the asked lens with no tags yet, if it comes first
//   draftRule(item, tags)                              // a hand tag as a proposed rule
//   inWords(rule, accountName)                         // { when, then }: every rule can be said
//   touchedBy(ruleId, ann), dealtWith(items, rules, lenses)   // what rules did; what they'd do alone
//   likeness(item), gapId(gap)                         // a key for lines alike; a gap's annotation id
//   alikes(items, limit)                               // items one rule would settle, together, the most first
//   tagsOf(items, annOf, lenses)                       // every tag, its lens and how many items carry it
//   clashes(lens, items, annOf)                        // which two of its tags sit together, and on how many
//   mail({ emails, lines, balances, accounts, annOf, rules, lenses })   // what every email is, and its line
//   sortOf(email, ann), accountOf(item, accounts), mightBe(item, accounts), addressOf(from)   // the parts of it
//   tieUp(email, line, annOf), untie(email, line, annOf)   // an email and a line, said to belong together or not
//
// `annOf` is a function from an item's id to its annotation, or to nothing when it has none.
//
// Money in two currencies is never added together (SPEC.md §7). A stored line doesn't carry its
// currency, its account does, so every line handed to this file goes through withCurrency first. A
// line without one is in no currency: it totals apart and no amount condition fits it.
//
// Records, as SPEC.md §7 has them, each with its `id` (cloud.list gives it):
//   line     { id, account, posted, cents, desc, n, merchant, card, bought, balance }, and `seq`,
//            its place in the day from the oldest, where the parser gives one; `currency`, from withCurrency
//   email    { id, gmailId, from, subject, date, at, kind, what, cents, currency, tail, merchant, on, due }: having a
//            gmailId is what makes it one. kind is "notice" (the bank's, with its what, tail and on) or "unsorted"
//   account  { name, type, currency, notices: [{ from, tail }] }: whose notices, by which number, are about it
//   balance  { id, account, on, cents, source: "upload" | "email" | "me", after }: `after`, where there
//            is one, is the last line it covers, which places it inside its day. One whose what is "available"
//            is of another kind, names its account by from and tail, and is held against nothing
//   ann      { of, tags: { <tag>: "me" | "rule:<id>" | "guess" }, not, note, status, statusBy, links,
//            expected, expectedBy }. On the two halves of a transfer, `transfer` is by "link" (it was
//            matched) or "me:link" (the person said they are one), and `not` can hold "link:<id>"
//   lens     { id, tags, state }
//   rule     { id, on: "line" | "email", when, then, enabled, order }
//   when     { merchant, desc, from, subject: each { is | starts | has: text },
//            cents: { min, max, currency }, dir: "in" | "out", weekday: [0 to 6, Sunday 0],
//            days: { from, to }, account, card, tag }
//   then     { tags: [tag], review: true, expected: <id> }
//   expected { id, when, account, cents: { min, max }, active }
//
// Where the spec was silent, and what this does:
//   - Weekday and day of month are of the day it happened: `bought`, else `posted`, else an
//     email's `date`. Days that run backwards (25 to 3) go over the month's end.
//   - `cents` in a condition is a size, never negative ("between R 100 and R 200"); `dir` says which way.
//     It fits only its own currency; one that names none was made before there were two, in rand.
//   - An expected item's amount is in its account's currency; with no account it names one, as a rule does.
//   - A rule that says nothing (an empty `when`), or something this file doesn't know, matches
//     nothing. The other way round, one slip would tag every line there is.
//   - `when.tag` sees the person's tags, rules' tags and the kind, but not guesses. Otherwise a rule
//     could turn a guess into a certainty, and one that replaced its own guess would undo itself
//     on the next rerun.
//   - Two rules giving the same tag: the first keeps the credit.
//   - A guess does not change an item's kind: §5 says only a rule or the person does.
//   - A lens on trial excludes like a kept one; a retired one excludes nothing.
//   - `expectedBy` is new, and there only when a link was made ("me" or "rule:<id>"): without it a
//     rerun can't tell a rule's link from the person's. A link with none is taken as the person's.
//   - Status "new" with statusBy "me" is the person putting it back in the queue: rules leave it.
//   - A balance is as at the end of its day, unless the account held that amount during the day.
//   - `seq` orders a day only while no two lines share one: two files that each brought half a day
//     both count from 1, and then the balances give the order.
//   - A transfer's two halves are matched on the amount and the days alone: a bank's words for one
//     differ from bank to bank. So three kinds of line are never matched: a card purchase, money out
//     of a credit account (a purchase too, whatever its words), and one a rule or the person has
//     given another kind.
//   - A match outranks a rule, or a rule changed later would leave half a transfer behind.
//   - A rule never touches a bank's notice: a rule about the bank's address would hide money not yet posted.
//   - The bank's balance (a line's own, or an upload's) is the one that counts. An email's or a
//     typed one is compared with it, and stands only while the bank has given none.

// ---- money (§7) ----

// A currency's smallest unit is a hundredth, except in these (ISO 4217). Written out, not asked of
// Intl: stored amounts rest on it, so it may not differ between a phone and a server.
const UNITS = { BIF: 0, CLP: 0, DJF: 0, GNF: 0, ISK: 0, JPY: 0, KMF: 0, KRW: 0, PYG: 0, RWF: 0, UGX: 0, VND: 0, VUV: 0, XAF: 0, XOF: 0, XPF: 0,
  BHD: 3, IQD: 3, JOD: 3, KWD: 3, LYD: 3, OMR: 3, TND: 3 };
export const decimals = currency => Object.hasOwn(UNITS, currency) ? UNITS[currency] : 2;
export const SIGNS = { ZAR: "R", GBP: "£", USD: "$", EUR: "€" };
export const signOf = currency => Object.hasOwn(SIGNS, currency) ? SIGNS[currency] : currency || "";

// An amount as it is written: "R 1 234.50", "−£12.00", "CHF 80.00" (every space a hard one).
// show: "all" the decimals, "round" to whole units, or "short", which leaves out a zero part.
export function money(cents, currency, show = "all"){
  const places = decimals(currency), unit = 10 ** places, sign = signOf(currency);
  const size = show === "round" ? Math.floor((Math.abs(cents) + unit / 2) / unit) * unit : Math.abs(cents), part = size % unit;
  const whole = String(Math.floor(size / unit)).replace(/\B(?=(\d{3})+$)/g, "\u00a0");
  return (cents < 0 ? "−" : "") + sign + (/[A-Z]$/i.test(sign) ? "\u00a0" : "") + whole
    + (places && show !== "round" && (part || show !== "short") ? "." + String(part).padStart(places, "0") : "");
}

// Copies: the currency is never written back onto a raw line. `currencyOf` is from an account's id.
export const withCurrency = (lines, currencyOf) => lines.map(l => ({ ...l, currency: currencyOf(l.account) || "" }));
// The conditions made before there was a second currency don't say theirs.
const FIRST = "ZAR";
export const currencyIn = cond => (cond && cond.currency) || FIRST;
// Items in piles by currency, in the order of their codes, with a pile for each of `also` even when empty.
function perCurrency(items, also){
  const piles = new Map([...also].map(c => [c, []]));
  for (const i of items){ const c = i.currency || ""; piles.has(c) ? piles.get(c).push(i) : piles.set(c, [i]); }
  return [...piles].sort(([a], [b]) => cmp(a, b));
}

// ---- tags and lenses (§5) ----

// Kind decides what counts in a total, so it always has an answer: a tag, or else the sign.
export const KIND = { id: "kind", name: "Kind", tags: ["spending", "income", "transfer", "refund"], builtin: true, state: "kept" };
export const LENSES = [KIND];

// The lenses to start from (§5). They are stored only once changed: a record with the same id takes
// over. "what" has no tags here on purpose: they come from the person's own data, in the app.
export const STARTERS = [
  { id: "what", name: "What", tags: [], asked: true, state: "kept", builtin: false, order: 1 },
  { id: "expected", name: "Expected", tags: ["expected", "surprise"], asked: false, state: "trial", builtin: false, order: 2 },
  { id: "rhythm", name: "Rhythm", tags: ["day to day", "recurring", "once off"], asked: false, state: "trial", builtin: false, order: 3 }
];
export const withStarters = records => [...STARTERS.filter(s => !records.some(r => r.id === s.id)), ...records.filter(r => r.id !== KIND.id)]
  .sort((a, b) => cmp(a.order ?? Infinity, b.order ?? Infinity) || cmp(a.id, b.id));

export const blank = (of = "line") => ({ of, tags: {}, not: [], note: "", status: "new", statusBy: "", links: [], expected: null });
export const isNew = ann => !ann || ann.status === "new";

// A tag as it is stored: small letters, single spaces, no character Firestore reads as a path.
export const tagName = s => String(s).toLowerCase().replace(/[^\p{L}\p{N}&' -]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 30).trim();

const typeOf = item => item.gmailId ? "email" : "line";
const whole = (item, ann) => ({ ...blank(typeOf(item)), ...ann });
const isRule = by => String(by).startsWith("rule:");
const rank = by => by === "me" || by === "me:link" ? 3 : by === "link" ? 2.5 : isRule(by) ? 2 : 1;
const cmp = (a, b) => a < b ? -1 : a > b ? 1 : 0;
// The lenses that exclude: whatever is not retired, and always kind.
const inForce = lenses => [...lenses.filter(l => l.id !== KIND.id && l.state !== "retired"), KIND];

// One tag, set by "me", "rule:<id>", "guess" or a link (pairUp). It replaces any other tag of the same lens, unless
// the item refused it or holds something stronger there: then the annotation comes back as it was.
export function setTag(ann, tag, by, lenses = LENSES){
  const force = ann.of === "email" ? [...inForce(lenses), MAIL] : inForce(lenses);
  const mine = rank(by) === 3, rivals = new Set(force.filter(l => l.tags.includes(tag)).flatMap(l => l.tags));
  rivals.delete(tag);
  if (!mine){
    if (ann.not.includes(tag)) return ann;
    if (Object.hasOwn(ann.tags, tag) && rank(ann.tags[tag]) >= rank(by)) return ann;
    if (Object.entries(ann.tags).some(([t, b]) => rivals.has(t) && rank(b) > rank(by))) return ann;
  }
  const tags = Object.fromEntries(Object.entries(ann.tags).filter(([t]) => !rivals.has(t)));
  return { ...ann, tags: { ...tags, [tag]: by }, not: ann.not.filter(t => t !== tag) };
}
// Set by hand: it always lands, and lifts an earlier refusal.
export const addTag = (ann, tag, lenses = LENSES) => setTag(ann, tag, "me", lenses);
// Taken off by hand: it stays off, so the item remembers the refusal.
export function dropTag(ann, tag){
  const { [tag]: gone, ...tags } = ann.tags;
  return { ...ann, tags, not: ann.not.includes(tag) ? ann.not : [...ann.not, tag] };
}

// The item's kind and who says so: "me", a rule, a link to its other half, or "sign" when none has.
export function kindOf(line, ann){
  const held = ann ? KIND.tags.filter(t => Object.hasOwn(ann.tags, t) && rank(ann.tags[t]) > 1) : [];
  const tag = held.sort((a, b) => rank(ann.tags[b]) - rank(ann.tags[a]))[0];
  return tag ? { tag, by: ann.tags[tag] } : { tag: line.cents < 0 ? "spending" : "income", by: "sign" };
}

// What went out and came in, a row for each currency: [{ currency, out, in }]. A transfer is neither,
// and a refund comes off what went out. `currencies` are answered for even when nothing moved.
export const totals = (lines, annOf, currencies = []) => perCurrency(lines, currencies).map(([currency, own]) => {
  let out = 0, into = 0;
  for (const l of own){
    const { tag } = kindOf(l, annOf(l.id));
    if (tag === "income") into += l.cents;
    else if (tag !== "transfer") out -= l.cents;
  }
  return { currency, out: out || 0, in: into };
});

const tagsIn = (lens, ann) => ann ? lens.tags.filter(t => Object.hasOwn(ann.tags, t)) : [];

// The one tag an item has from a lens, and who says so. Where two still sit together the stronger
// one is it; two as strong as each other are no answer yet.
export function lensTag(lens, ann){
  const held = tagsIn(lens, ann).sort((a, b) => rank(ann.tags[b]) - rank(ann.tags[a]));
  if (!held.length || held.length > 1 && rank(ann.tags[held[0]]) === rank(ann.tags[held[1]])) return null;
  return { tag: held[0], by: ann.tags[held[0]] };
}

// What must be settled before a lens is saved: the items already holding two or more of its tags.
export const unsettled = (lens, items, annOf) =>
  items.map(i => ({ id: i.id, tags: tagsIn(lens, annOf(i.id)) })).filter(i => i.tags.length > 1);

// The same as pairs of tags, for asking once and not item by item: [{ tags: [a, b], count }], the most first.
// An item holding three counts under each of its pairs.
export function clashes(lens, items, annOf){
  const found = new Map();
  for (const { tags } of unsettled(lens, items, annOf)) tags.forEach((a, i) => tags.slice(i + 1).forEach(b => {
    const k = JSON.stringify([a, b]); found.set(k, (found.get(k) || 0) + 1);
  }));
  return [...found].map(([k, count]) => ({ tags: JSON.parse(k), count })).sort((a, b) => b.count - a.count || cmp(a.tags.join(), b.tags.join()));
}

// Every tag there is, those on items and those only in a lens: [{ tag, lens, lines, emails, guessed }]. `lens` is the
// id of the lens in force that holds it, or "" when none does; the four that sort an email are in MAIL on an email, so
// "bill" can be there twice. Kind is left out: most lines have theirs from the sign and carry no tag. In the lenses'
// order and each lens's own; those in no lens last, the most used first.
export function tagsOf(items, annOf, lenses){
  const rows = new Map(), own = [...inForce(lenses).filter(l => l.id !== KIND.id), MAIL];
  const row = (tag, lens) => { const k = JSON.stringify([lens, tag]); return rows.get(k) || rows.set(k, { tag, lens, lines: 0, emails: 0, guessed: 0 }).get(k); };
  for (const l of own) for (const t of l.tags) row(t, l.id);
  for (const i of items) for (const [tag, by] of Object.entries((annOf(i.id) || {}).tags || {})){
    if (KIND.tags.includes(tag)) continue;
    const mail = typeOf(i) === "email", home = mail && MAIL.tags.includes(tag) ? MAIL : own.find(l => l.id !== MAIL.id && l.tags.includes(tag));
    const r = row(tag, home ? home.id : "");
    r[mail ? "emails" : "lines"]++; if (by === "guess") r.guessed++;
  }
  const all = [...rows.values()], used = r => r.lines + r.emails;
  return [...all.filter(r => r.lens), ...all.filter(r => !r.lens).sort((a, b) => used(b) - used(a) || cmp(a.tag, b.tag))];
}

// Spending by a lens, for each currency: [{ currency, rows, none, cents }]. A row for each of the
// lens's tags, in its order, and `none` for the rest, so that the rows and `none` always add up to
// `cents`. `guessed` is the part of a row that rests on guesses.
export const totalsBy = (lens, lines, annOf, currencies = []) =>
  perCurrency(lines.filter(l => typeOf(l) === "line"), currencies).map(([currency, own]) => ({ currency, ...spentBy(lens, own, annOf) }));
function spentBy(lens, lines, annOf){
  const rows = lens.tags.map(tag => ({ tag, cents: 0, count: 0, guessed: 0 })), none = { cents: 0, count: 0 };
  let cents = 0;
  for (const l of lines){
    const ann = annOf(l.id), kind = kindOf(l, ann);
    if (kind.tag !== "spending") continue;
    const has = lens.id === KIND.id ? kind : lensTag(lens, ann), row = has ? rows.find(r => r.tag === has.tag) : none;
    row.cents += l.cents; row.count++; cents += l.cents;
    if (has && has.by === "guess") row.guessed += l.cents;
  }
  return { rows, none, cents };
}

// ---- rules (§4) ----

const tidy = s => String(s ?? "").replace(/\s+/g, " ").trim().toLowerCase();
const given = o => Object.entries(o || {}).filter(([, v]) => v !== null && v !== undefined);
// Gmail's connector for Claude leaves the dots before an address's @ out, and the script in Gmail gives them
// (§3). So they are never what tells two senders apart. functions/filter.js does the same.
const undot = s => s.replace(/[^\s<>"@]+(?=@)/g, name => name.replace(/\./g, ""));
const TEXT = { is: (s, t) => s === t, starts: (s, t) => s.startsWith(t), has: (s, t) => s.includes(t) };
function says(cond, value){
  const asked = given(cond), s = tidy(value);
  return asked.length > 0 && asked.every(([op, t]) => Object.hasOwn(TEXT, op) && tidy(t) !== "" && TEXT[op](s, tidy(t)));
}
function sized({ min, max }, cents){
  if (!Number.isFinite(cents) || (min ?? max ?? -1) < 0 || (max ?? 0) < 0) return false;
  const size = Math.abs(cents);
  return size >= (min ?? 0) && size <= (max ?? Infinity);
}

const happened = item => item.bought || item.posted || item.date || "";
const dayOfMonth = date => Number(date.slice(8, 10));
// UTC on both sides, so the phone's own time zone never moves a date.
const weekdayOf = date => new Date(date.slice(0, 10) + "T00:00:00Z").getUTCDay();
const within = ({ from, to }, day) => from <= to ? day >= from && day <= to : day >= from || day <= to;

const CONDITIONS = {
  merchant: (c, i) => says(c, i.merchant),
  desc: (c, i) => says(c, i.desc),
  from: (c, i) => says(c, i.from) || says(Object.fromEntries(given(c).map(([op, t]) => [op, undot(tidy(t))])), undot(tidy(i.from))),
  subject: (c, i) => says(c, i.subject),
  cents: (c, i) => i.currency === currencyIn(c) && sized(c, i.cents),
  dir: (c, i) => c === "out" ? i.cents < 0 : c === "in" && i.cents > 0,
  weekday: (c, i) => [].concat(c).includes(weekdayOf(happened(i))),
  days: (c, i) => happened(i) !== "" && within(c, dayOfMonth(happened(i))),
  account: (c, i) => c === i.account,
  card: (c, i) => tidy(c) !== "" && tidy(c) === tidy(i.card),
  tag: (c, i, ann) => Boolean(ann) && Object.hasOwn(ann.tags, c) && rank(ann.tags[c]) > 1
    || typeOf(i) === "line" && kindOf(i, ann).tag === c
};
export function matches(when, item, ann){
  const asked = given(when);
  return asked.length > 0 && asked.every(([k, c]) => Object.hasOwn(CONDITIONS, k) && CONDITIONS[k](c, item, ann));
}

const inOrder = rules => [...rules].sort((a, b) => cmp(a.order ?? Infinity, b.order ?? Infinity) || cmp(a.id, b.id));

function apply(rule, ann, lenses){
  const by = "rule:" + rule.id, then = rule.then || {};
  let out = ann;
  for (const tag of then.tags || []) out = setTag(out, tag, by, lenses);
  if (then.review && out.status === "new" && out.statusBy !== "me") out = { ...out, status: "auto", statusBy: by };
  const linkedByHand = out.expectedBy === "me" || out.expected && !isRule(out.expectedBy);
  if (then.expected && !linkedByHand) out = { ...out, expected: then.expected, expectedBy: by };
  return out;
}

// One item on arrival. Each rule sees what the rules before it did.
export function annotate(item, ann, rules, lenses = LENSES){
  let out = whole(item, ann);
  if (isNotice(item)) return out;
  for (const r of inOrder(rules))
    if (r.enabled !== false && (r.on || "line") === typeOf(item) && matches(r.when, item, out)) out = apply(r, out, lenses);
  return out;
}

// An annotation with everything any rule did taken off it.
function withoutRules(ann){
  const out = { ...ann, tags: Object.fromEntries(Object.entries(ann.tags).filter(([, by]) => !isRule(by))) };
  if (out.status === "auto" && out.statusBy !== "link") Object.assign(out, { status: "new", statusBy: "" });
  if (isRule(out.expectedBy)){ out.expected = null; delete out.expectedBy; }   // out is a copy
  return out;
}
const afresh = (item, ann, rules, lenses) => annotate(item, withoutRules(whole(item, ann)), rules, lenses);

const sorted = o => Object.fromEntries(Object.entries(o).sort(([a], [b]) => cmp(a, b)));
const print = ann => JSON.stringify(sorted({ ...ann, tags: sorted(ann.tags) }));

// Over history: what any rule did before goes, and today's rules run afresh. Only the annotations
// that come out different are returned, so only they need writing.
export function rerun(items, annOf, rules, lenses = LENSES){
  return items.map(i => ({ id: i.id, was: whole(i, annOf(i.id)), ann: afresh(i, annOf(i.id), rules, lenses) }))
    .filter(x => print(x.was) !== print(x.ann)).map(({ id, ann }) => ({ id, ann }));
}

// What a new or changed rule would do on its own account: a rerun with it against a rerun without
// it. Another rule getting the credit for the same result is not a change. A rule with no `order`
// runs last. To see what deleting one would do, pass it with `enabled: false`.
export function dryRun(rule, items, annOf, rules, lenses = LENSES){
  const draft = { ...rule, id: rule.id || "new" }, next = [...rules.filter(r => r.id !== draft.id), draft];
  const anyRule = by => isRule(by) ? "rule" : by;
  const seen = ann => print({ ...ann, statusBy: anyRule(ann.statusBy), expectedBy: anyRule(ann.expectedBy),
    tags: Object.fromEntries(Object.entries(ann.tags).map(([t, by]) => [t, anyRule(by)])) });
  const hit = items.filter(i => seen(afresh(i, annOf(i.id), rules, lenses)) !== seen(afresh(i, annOf(i.id), next, lenses)));
  const newest = [...hit].sort((a, b) => cmp(b.posted || b.date, a.posted || a.date) || cmp(a.id, b.id));
  return { count: hit.length, examples: newest.slice(0, 3).map(i => i.id) };
}

// Did this rule leave anything on the item?
export const touchedBy = (id, ann) => Boolean(ann) && [...Object.values(ann.tags), ann.statusBy, ann.expectedBy].includes("rule:" + id);

// How many items the rules would review with no help: the first loop's score (§8). Worked out as if
// each had just arrived, so lines the person cleared before there was a rule count for the rule too.
export const dealtWith = (items, rules, lenses = LENSES) => items.filter(i => annotate(i, null, rules, lenses).status === "auto").length;

// What a line is called, for finding others like it: its merchant, or its description without the
// references on the end, which change from month to month while the name does not.
function called(item){
  if (typeOf(item) === "email") return { field: "from", text: addressOf(item.from) };
  if (item.merchant) return { field: "merchant", text: item.merchant.trim() };
  const words = String(item.desc ?? "").trim().split(/\s+/);
  while (words.length > 1 && /\d/.test(words[words.length - 1])) words.pop();
  return { field: "desc", text: words.join(" ") };
}
export const likeness = item => { const { field, text } = called(item); return field + ":" + (field === "from" ? undot : String)(tidy(text)); };

// What a rule for things like this one looks for, or null when it has no words to go by.
function lookFor(item){
  const { field, text } = called(item);
  return text ? { [field]: typeOf(item) === "email" ? { has: text } : { starts: text } } : null;
}

// Items that one rule would settle, together, so that one answer does: { groups, more, alone }. A group is two or more
// that are alike: { on, name, when, ids, sums, also }. `ids` are the newest first; `sums`, for lines only, is what went
// out and came in, [{ currency, out, in }], never one less the other; `when` is the rule's. `also` is how many of the
// other items given the same words would take too, since "starts with" can reach further than the group. The most
// first; `limit` groups are worked out, `more` is { groups, items } for the rest, and `alone` counts what has no like.
export function alikes(items, limit = Infinity){
  const piles = new Map(), when = i => i.posted || i.date || "";
  for (const i of items) pile(piles, called(i).text ? likeness(i) : "alone:" + i.id, i);
  const all = [...piles.values()].filter(p => p.length > 1).map(p => p.sort((a, b) => cmp(when(b), when(a)) || cmp(a.id, b.id)))
    .sort((a, b) => b.length - a.length || cmp(when(b[0]), when(a[0])) || cmp(a[0].id, b[0].id)), rest = all.slice(limit);
  const groups = all.slice(0, limit).map(own => {
    const on = typeOf(own[0]), look = lookFor(own[0]), ids = own.map(i => i.id), mine = new Set(ids);
    const sums = on === "email" ? [] : perCurrency(own, []).map(([currency, list]) => ({ currency, out: -list.reduce((s, l) => s + Math.min(l.cents, 0), 0) || 0, in: list.reduce((s, l) => s + Math.max(l.cents, 0), 0) }));
    return { on, name: called(own[0]).text, when: look, ids, sums, also: items.filter(i => !mine.has(i.id) && typeOf(i) === on && matches(look, i, null)).length };
  });
  return { groups, more: { groups: rest.length, items: rest.reduce((n, p) => n + p.length, 0) }, alone: items.length - all.reduce((n, p) => n + p.length, 0) };
}

// A tag given by hand as a proposed rule: no id and no order until it is saved, or null when there is
// nothing to propose. It reviews what it tags, or the queue would never shrink. A surprise is
// never proposed: a rule that expects one is a contradiction.
// An email's is about its sender, and leaves a bill or a renewal in the queue: those are for a person to see.
export function draftRule(item, tags){
  const { text } = called(item), give = tags.filter(t => t !== "surprise"), on = typeOf(item);
  return text && give.length ? { name: text, on, when: lookFor(item), then: { tags: give, review: on === "line" || !give.some(t => TOLD.includes(t)) }, enabled: true } : null;
}
export const TOLD = ["bill", "renewal"];

const listed = (list, word) => list.length < 2 ? list.join("") : list.slice(0, -1).join(", ") + ` ${word} ` + list[list.length - 1];
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const OPS = { is: "is", starts: "starts with", has: "contains" };
const texts = name => c => listed(given(c).map(([op, t]) => `${name} ${OPS[op] || op} “${t}”`), "and");
const WORDS = {
  merchant: texts("the merchant"), desc: texts("the description"), from: texts("the sender"), subject: texts("the subject"),
  cents: c => {
    const { min, max } = c, say = n => money(n, currencyIn(c), "short");
    return "the amount is " + (min == null ? `at most ${say(max)}` : max == null ? `at least ${say(min)}` : min === max ? say(min) : `${say(min)} to ${say(max)}`);
  },
  dir: c => `money goes ${c}`,
  weekday: c => `it is a ${listed([].concat(c).map(d => DAYS[d]), "or")}`,
  days: c => c.from === c.to ? `it is day ${c.from} of the month` : `it is day ${c.from} to ${c.to} of the month`,
  account: (c, name) => `the account is ${name(c)}`,
  card: c => `the card ends ${c}`,
  tag: c => `it is tagged ${c}`
};
// A rule as a sentence in two halves. Each condition it doesn't know is said too: such a rule never matches.
export function inWords(rule, accountName = id => id){
  const then = rule.then || {}, tags = then.tags || [];
  return {
    when: listed(given(rule.when).map(([k, c]) => Object.hasOwn(WORDS, k) ? WORDS[k](c, accountName) : `“${k}”, which isn't understood`), "and") || "nothing: it never matches",
    then: listed([tags.length && "tag it " + listed(tags, "and"), then.expected && "link what was expected", then.review && "mark it reviewed"].filter(Boolean), "and") || "do nothing"
  };
}

// ---- the queue's question (§2) ----

// The first kept, asked lens this item has no sure tag from, and the likeliest answer:
//   { lens, tag, because, rule, count }   because: "guess" | "alike" | "rule", or "" with no likely tag
// or null when there is nothing to ask but whether it looks right. `alike` is the other items with the
// same likeness; what the person or a rule said of them counts, guesses don't, and a tie is no
// answer. The nearest rule is one whose words fit when something else about it (the amount, the day) doesn't.
export function question(item, ann, { lenses, rules = [], alike = [], annOf }){
  for (const lens of lenses){
    if (lens.state !== "kept" || !lens.asked || !lens.tags.length) continue;
    const has = lensTag(lens, ann), no = (ann && ann.not) || [];
    if (has && has.by !== "guess") continue;
    const ask = { lens, tag: "", because: "", rule: null, count: 0 };
    if (has) return { ...ask, tag: has.tag, because: "guess" };
    const said = new Map();
    for (const o of alike){
      const t = o.id !== item.id && lensTag(lens, annOf(o.id));
      if (t && t.by !== "guess" && !no.includes(t.tag)) said.set(t.tag, (said.get(t.tag) || 0) + 1);
    }
    const [top, next] = [...said].sort((a, b) => b[1] - a[1]);
    if (top && (!next || top[1] > next[1])) return { ...ask, tag: top[0], because: "alike", count: top[1] };
    for (const rule of inOrder(rules)){
      const when = rule.when || {}, tag = ((rule.then || {}).tags || []).find(t => lens.tags.includes(t) && !no.includes(t));
      const words = Object.fromEntries(["merchant", "desc", "from", "subject"].filter(k => when[k]).map(k => [k, when[k]]));
      if (tag && rule.enabled !== false && (rule.on || "line") === typeOf(item) && matches(words, item, ann)) return { ...ask, tag, because: "rule", rule };
    }
    return ask;
  }
  return null;
}

// An asked lens with no tags has nothing to offer, so question() passes it by. When it comes before the lens
// that `q` (question()'s answer, or null) is about, it is the one to give a first tag to.
export function toName(lenses, q){
  const asked = lenses.filter(l => l.state === "kept" && l.asked), at = q ? asked.findIndex(l => l.id === q.lens.id) : asked.length;
  return asked.slice(0, at).find(l => !l.tags.length) || null;
}

// ---- expected items (§6) ----

// The expected items a line looks like: its `when`, its account and its amount. Not its days: a debit
// order that goes off late is still that debit order. More than one is a question for the queue.
export const matchExpected = (line, ann, expected) => expected.filter(e => e.active !== false
  && (!e.account || e.account === line.account)
  && (!given(e.cents).length || (e.account || line.currency === currencyIn(e.cents)) && sized(e.cents, line.cents))
  && matches(e.when, line, ann)).map(e => e.id);

// ---- one transfer, two lines (§7) ----

// Money moved between two of the person's own accounts is a line on each. Linked, both are of kind
// transfer and no total counts them. The two differ in nothing but the sign, and post within:
export const NEAR = 5;   // days

const noted = (id, annOf) => whole({}, annOf(id));
const isTransfer = ann => Boolean(ann) && ann.of !== "email" && Object.hasOwn(ann.tags, "transfer") && rank(ann.tags.transfer) > 1;
const apart = (a, b) => Math.abs(Date.parse(a.posted) - Date.parse(b.posted)) / 86400000;

// The other half of a transfer, or "". Both must hold the link and the kind.
export function partner(id, annOf){
  const ann = annOf(id);
  return isTransfer(ann) && (ann.links || []).find(o => { const b = annOf(o); return isTransfer(b) && (b.links || []).includes(id); }) || "";
}

// Could this line be half of a transfer nobody has linked yet?
function isFree(line, annOf, typeOf){
  if (typeOf(line.account) === "credit" && line.cents < 0 || line.shape === "card" || !line.cents || !line.currency) return false;
  const ann = annOf(line.id), kind = kindOf(line, ann);
  return (kind.by === "sign" || kind.tag === "transfer") && !((ann && ann.not) || []).includes("transfer") && !partner(line.id, annOf);
}
const refused = (a, b, annOf) => noted(a, annOf).not.includes("link:" + b) || noted(b, annOf).not.includes("link:" + a);

// The lines that could be this one's other half, the nearest day first. `again` gives those refused too.
export function otherSides(line, lines, annOf, typeOf, again = false){
  if (!isFree(line, annOf, typeOf)) return [];
  return lines.filter(o => o.cents === -line.cents && o.account !== line.account && o.currency === line.currency && apart(o, line) <= NEAR
    && isFree(o, annOf, typeOf) && (again || !refused(line.id, o.id, annOf))).sort((a, b) => apart(a, line) - apart(b, line) || cmp(a.id, b.id));
}

// Over all the lines: `sides` is a Map from a line's id to the lines that could be its other half, where
// there are any; `pairs`, [{ out, into }] by id, is where each fits the other and nothing else fits
// either. Those may be linked with no question. Where two fit, only the person can say.
export function transfers(lines, annOf, typeOf){
  const piles = new Map(), sides = new Map(), pairs = [];
  for (const l of lines){ const k = Math.abs(l.cents); piles.has(k) ? piles.get(k).push(l) : piles.set(k, [l]); }
  for (const pile of piles.values()) if (pile.length > 1)
    for (const l of pile){ const fit = otherSides(l, pile, annOf, typeOf); if (fit.length) sides.set(l.id, fit); }
  for (const l of lines){
    const fit = l.cents < 0 && sides.get(l.id);
    if (fit && fit.length === 1 && sides.get(fit[0].id).length === 1) pairs.push({ out: l.id, into: fit[0].id });
  }
  return { pairs, sides };
}

// Two lines become one transfer: both annotations, as [{ id, ann }]. By "link" when it was matched, which
// leaves a review or a tag by hand as it is; by "me:link" when the person said so, which reviews both.
export function pairUp(a, b, annOf, by = "link"){
  const half = (id, other) => {
    const was = noted(id, annOf), ann = { ...was, links: [...new Set([...was.links, other])], not: was.not.filter(x => x !== "link:" + other) };
    const out = ann.tags.transfer === "me" ? ann : setTag(ann, "transfer", by);
    if (by !== "link") return { id, ann: { ...out, status: "reviewed", statusBy: "me" } };
    return { id, ann: out.status === "auto" || out.status === "new" && out.statusBy !== "me" ? { ...out, status: "auto", statusBy: "link" } : out };
  };
  return [half(a, b), half(b, a)];
}

// And undone: both let go, remember it, and go back to the queue unless they are there or are a transfer on
// other grounds (a tag by hand or a rule's stays). They are never matched with each other again.
export function unpair(a, b, annOf){
  const half = (id, other) => {
    const was = noted(id, annOf), { transfer, ...tags } = was.tags, linked = transfer === "link" || transfer === "me:link";
    return { id, ann: { ...was, tags: linked ? tags : was.tags, links: was.links.filter(x => x !== other), not: [...new Set([...was.not, "link:" + other])],
      ...((linked || was.statusBy === "link") && { status: "new", statusBy: "" }) } };
  };
  return [half(a, b), half(b, a)];
}

// None of these is its other half.
export const refuse = (id, others, annOf) => { const ann = noted(id, annOf); return { id, ann: { ...ann, not: [...new Set([...ann.not, ...others.map(o => "link:" + o)])] } }; };

// One item changed by hand: everything to write, as [{ id, ann }]. Half a transfer given another kind, or
// cut loose, is no transfer, so its other half lets go too.
export function edited(id, ann, annOf){
  const other = partner(id, annOf);
  if (!other || isTransfer(ann) && ann.links.includes(other)) return [{ id, ann }];
  const [own, its] = unpair(id, other, x => x === id ? ann : annOf(x));
  return [ann.status === "reviewed" ? { id, ann: { ...own.ann, status: ann.status, statusBy: ann.statusBy } } : own, its];
}

// ---- flows and state (§7) ----

// A statement this many days old is said, kindly; the email feed looks every few minutes, so hours without
// it are worth saying too.
export const NUDGE = 3, QUIET = 3 * 3600000;
// How the email feed is doing. `chat`: Claude brought the mail last, and not the script. Hours of silence are a
// fault of the script's only: between two chats there is nothing to hear. `upTo`: Claude hasn't got to the end
// yet, and the mail is in up to then.
export function mailFeed({ via, lastOk, reached }, now){
  const chat = via === "chat";
  return { chat, quiet: !chat && !(now - lastOk < QUIET), upTo: chat && lastOk - reached > QUIET ? reached : null };
}

// One day's lines as steps, oldest first: { id, on, cents, count, balance }. With `seq` each line is
// a step. Without it the balances give the order: where they form one chain, the day is one step
// ending on the chain's end; where they don't, the day's money still counts but its balances
// can't be placed, so it has none.
function daySteps(day){
  if (day.length === 1 || day.every(l => Number.isFinite(l.seq)) && new Set(day.map(l => l.seq)).size === day.length)
    return [...day].sort((a, b) => a.seq - b.seq).map(l => ({ id: l.id, on: l.posted, cents: l.cents, count: 1, balance: l.balance ?? null }));
  const step = { id: day[0].id, on: day[0].posted, cents: day.reduce((s, l) => s + l.cents, 0), count: day.length, balance: null };
  if (day.some(l => l.balance === null || l.balance === undefined)) return [step];
  // A balance reached once more than it is left is where the day ends.
  const ends = new Map(), add = (b, n) => ends.set(b, (ends.get(b) || 0) + n);
  for (const l of day){ add(l.balance, 1); add(l.balance - l.cents, -1); }
  const odd = [...ends].filter(([, n]) => n);
  const reached = new Set([day[0].balance]);
  for (let grew = true; grew;){
    grew = false;
    for (const l of day){
      const a = l.balance, b = l.balance - l.cents;
      if (reached.has(a) !== reached.has(b)){ reached.add(a).add(b); grew = true; }
    }
  }
  if (reached.size !== ends.size) return [step];                      // in pieces: something is missing
  if (ends.size === 1) return [{ ...step, balance: day[0].balance }];   // only lines of nothing
  if (odd.length !== 2 || odd.some(([, n]) => Math.abs(n) !== 1)) return [step];
  const [end] = odd.find(([, n]) => n === 1);
  return [{ ...step, id: day.find(l => l.balance === end).id, balance: end }];
}

// Walk an account's facts from the oldest: each line moves the balance, each balance is held against
// where the walk has got to. Returns where it ends and every difference on the way.
function walk(account, lines, balances){
  const days = new Map(), dayOf = on => days.get(on) || days.set(on, { lines: [], said: [] }).get(on);
  for (const l of lines) if (l.account === account) dayOf(l.posted).lines.push(l);
  // A balance that names the last line it covers belongs right after it, the rest at the end of their day.
  const placed = new Map(), here = new Map(lines.filter(l => l.account === account).map(l => [l.id, l]));
  for (const b of balances) if (b.account === account && b.what !== "available"){
    if (b.after && here.has(b.after)) placed.set(b.after, [...(placed.get(b.after) || []), b]);
    else dayOf(b.on).said.push(b);
  }
  // `run` is the balance so far, null until something gives one; `rest` is the balance it rests on.
  let run = null, rest = null, last = null, after = 0;
  const found = [];
  const hold = (fact, source) => {
    const bank = source === "upload", differs = run !== null && fact.balance !== run;
    if (differs) found.push({ account, from: last.on, to: fact.on, cents: fact.balance - run, after: last.id, before: fact.id, source });
    if (bank || !rest || rest.source !== "upload"){ run = fact.balance; rest = { on: fact.on, source, id: fact.id }; last = fact; after = 0; }
  };
  for (const [, day] of [...days].sort(([a], [b]) => cmp(a, b))){
    const held = new Set(day.lines.filter(l => Number.isFinite(l.balance)).flatMap(l => [l.balance, l.balance - l.cents]));
    if (run !== null) held.add(run);
    for (const s of day.lines.length ? daySteps(day.lines) : []){
      if (run !== null){ run += s.cents; after += s.count; }
      if (s.balance !== null) hold(s, "upload");
      if (run !== null){ held.add(run); last = s; }
      for (const b of placed.get(s.id) || []){ hold({ id: b.id, on: b.on, balance: b.cents }, b.source); held.add(run); }
      placed.delete(s.id);
    }
    for (const l of day.lines) day.said.push(...(placed.get(l.id) || []));   // a day with no order to place them in
    // The bank's first, so an email or a typed balance is held against it and not the reverse.
    const said = day.said.sort((a, b) => cmp(a.source !== "upload", b.source !== "upload") || cmp(a.id, b.id));
    for (const b of said) if (run === null || b.cents === run || !held.has(b.cents)) hold({ id: b.id, on: b.on, balance: b.cents }, b.source);
  }
  return { run, rest, after, found };
}

// What an account holds: { known: true, cents, on, source, id, after }, where `on`, `source` and `id`
// are of the balance it rests on and `after` counts the lines added since. With no balance at all
// it is { known: false }: a sum of lines is not a balance.
export function standing(account, lines, balances){
  const { run, rest, after } = walk(account, lines, balances);
  return rest ? { known: true, cents: run, ...rest, after } : { known: false };
}

// A balance as it is said: { cents, word }. A credit account's is below zero when money is owed on it, and
// "minus R 900" is not how anyone says that: it is R 900 owed. `word` is "" for any other account.
export const holds = (type, cents) => type !== "credit" ? { cents, word: "" } : { cents: Math.abs(cents), word: cents < 0 ? "owed" : cents > 0 ? "in credit" : "nothing owed" };

// Balances that don't follow from the one before and the lines between: { account, from, to, cents,
// after, before, source }. `cents` is what nobody can explain, negative when money went missing;
// `after` and `before` are the ids either side; `source` is who gave the later balance.
export const gaps = (account, lines, balances) => walk(account, lines, balances).found;

// A gap is worked out, never stored, so what the person says about it is kept under this id. The cents
// are in it: if the difference changes, it is a new question.
export const gapId = g => `gap-${g.before}-${g.cents}`;

// ---- emails (§3, §7) ----

// How an email is sorted. Tags like any other, so a rule, the person or a guess can give one, but only an
// email has them: on a line "bill" is whatever the person means by it.
export const MAIL = { id: "mail", name: "Email", tags: ["bill", "renewal", "receipt", "confirmation"], builtin: true, asked: true, state: "kept" };
export const POSTS = 7, BILLED = 5, REVERSED = 30;   // days: a notice to its line, a bill or receipt to its line, a purchase to its reversal
export const isNotice = item => typeOf(item) === "email" && item.kind === "notice";
// The address alone: the name in front of it changes, and anyone may write any name.
export const addressOf = from => (/<([^<>]+)>\s*$/.exec(String(from ?? "")) || ["", String(from ?? "")])[1].trim().toLowerCase();

// ---- where a raw fact came from (§7) ----

// Every email, balance and upload carries `origin`, written once with it: { route, reader, code }. Its route in, what
// read it ("none" when no bank's reader knew an email) and the version of the code that did. A line's is its upload's.
export const ROUTES = { app: "uploaded in the app", script: "brought in by the script in Gmail", chat: "brought in by Claude in a chat" };
const SINCE = { email: "connector 0.6.0", line: "app 0.9.0" };
// For a line or an email: { route, reader, code, before, source, seenAt }. `source` is the bank's or Gmail's own time and
// `seenAt` when it reached the store. One stored before there was an origin says only what it is older than, in `before`.
export function cameFrom(item, upload = null){
  const mail = typeOf(item) === "email", o = (mail ? item : upload)?.origin;
  return { route: o?.route ?? null, reader: o?.reader ?? null, code: o?.code ?? null, before: o ? null : SINCE[typeOf(item)], source: mail ? item.at ?? null : item.posted, seenAt: item.seenAt ?? (mail ? null : upload?.at) ?? null };
}
export const routeSay = c => ROUTES[c.route] || `not kept before ${c.before}`;
export const readSay = c => c.before ? `not kept before ${c.before}` : `${c.reader === "none" ? "no bank's reader knew it" : `the ${c.reader} reader`}, ${c.code}`;

const sender = from => undot(addressOf(from));
export const sameSender = (a, b) => sender(a) === sender(b);

// Which account a notice is about: the one the person said its sender's number is (`notices` on the account),
// or "". By the sender as well as the number, or an email from anyone could put money on an account.
export function accountOf(item, accounts){
  if (!item.tail) return "";
  for (const [id, a] of accounts) if ((a.notices || []).some(n => n.tail === item.tail && sameSender(n.from, item.from))) return id;
  return "";
}
// The accounts it might be, for asking: those in its currency, one whose name ends in the same four digits first.
export const mightBe = (item, accounts) => [...accounts].filter(([, a]) => a.currency === item.currency)
  .map(([id, a]) => ({ id, likely: item.tail.length > 3 && String(a.name).trim().endsWith(item.tail.slice(-4)) })).sort((a, b) => b.likely - a.likely);

// What an email is: "notice", one of MAIL's tags, or "unsorted".
export const sortOf = (email, ann) => {
  if (isNotice(email)) return "notice";
  const has = lensTag(MAIL, ann);
  return has && has.by !== "guess" ? has.tag : MAIL.tags.includes(email.kind) ? email.kind : "unsorted";
};

const daysFrom = (a, b) => (Date.parse(b) - Date.parse(a)) / 86400000;
const dayOfEmail = e => e.on || e.date;
// A shop's name is cut to a different length in a notice and on a statement, so the start of it has to do: two
// words where both have two, since the first alone is often only "The".
const sameShop = (a, b) => { const [x, y] = [a, b].map(s => tidy(s).split(" ")), n = Math.min(2, x.length, y.length); return x.slice(0, n).join(" ") === y.slice(0, n).join(" "); };
const pile = (map, k, x) => map.has(k) ? map.get(k).push(x) : map.set(k, [x]);

// Everything an email is worked out to be, on reading: nothing here is stored, so a line that arrives, a rule
// that changes or an account put right settles it all again. `accounts` is a Map from an account's id.
//   of       Map: an email's id -> { email, ann, sort, account, state, line, byHand, fits, near, other }
//            email has its account's id and ann what today's rules make of it. state is one of
//              "linked"   its line is here: `line`, by hand or because only that one fits
//              "waiting"  a notice not posted yet; a receipt or confirmation whose line may still come
//              "reversed" a purchase and its reversal, neither posted: `other` is the one it goes with
//              "ask"      in the queue: `fits` are the lines it could be, `near` those that differ in amount
//              "before"   a notice from before the account's first line
//              "apart"    a notice for an account nobody has named
//              "done"     reviewed, by the person or a rule
//   queue    the emails to ask about, newest first
//   posting  Map: an account's id -> { currency, spent, moved, in, count, ids }, for notices with no line. The
//            three are sizes: spent or drawn; sent to another account of the person's; and coming in
//   apart    [{ from, tail, currency, count, newest }], one for each account nobody has named
//   onLine   Map: a line's id -> the emails that go with it
//   available  Map: an account's id -> the newest available balance { cents, currency, on, time, at }
//
// A notice's line is on its account, for its amount to the cent, bought within a day of it, or where the bank
// doesn't say when it was bought, posted up to POSTS days after. It is linked only when that one line fits it and
// no other notice fits that line. It is asked about once the account's statements reach POSTS days past it: before
// that, a line that hasn't come may only be one that hasn't been uploaded.
export function mail({ emails, lines, balances = [], accounts, annOf, rules = [], lenses = LENSES }){
  const of = new Map(), byId = new Map(lines.map(l => [l.id, l])), byCents = new Map(), reach = new Map(), first = new Map(), onLine = new Map();
  for (const l of lines){
    pile(byCents, l.cents, l);
    if (!(reach.get(l.account) >= l.posted)) reach.set(l.account, l.posted);
    if (!(first.get(l.account) <= l.posted)) first.set(l.account, l.posted);
  }
  for (const b of balances) if (b.source === "upload" && !(reach.get(b.account) >= b.on)) reach.set(b.account, b.on);
  const all = emails.map(raw => {
    const email = { ...raw, currency: raw.currency || "", account: accountOf(raw, accounts) }, ann = isNotice(raw) ? whole(raw, annOf(raw.id)) : afresh(raw, annOf(raw.id), rules, lenses);
    const hand = ann.links.find(id => byId.has(id)), x = { email, ann, sort: sortOf(raw, ann), account: email.account, state: "", line: hand || "", byHand: Boolean(hand), fits: [], near: [], other: "" };
    of.set(raw.id, x);
    return x;
  });

  // Lines spoken for by hand are nobody else's; notices and the rest each keep to their own.
  const match = (group, fitting) => {
    const taken = new Set(group.filter(x => x.byHand).map(x => x.line)), wanted = new Map();
    for (const x of group) if (!x.byHand){
      x.fits = fitting(x).filter(l => !taken.has(l.id) && !x.ann.not.includes("link:" + l.id));
      for (const l of x.fits) pile(wanted, l.id, x);
    }
    for (const x of group) if (x.fits.length === 1 && wanted.get(x.fits[0].id).length === 1) x.line = x.fits[0].id;
    for (const x of group) if (x.line) taken.add(x.line);
    for (const x of group) if (!x.line) x.fits = x.fits.filter(l => !taken.has(l.id));
    return taken;
  };
  const notices = all.filter(x => x.sort === "notice"), others = all.filter(x => x.sort !== "notice" && x.sort !== "unsorted");
  const inTime = (e, l) => { const d = l.bought ? Math.abs(daysFrom(dayOfEmail(e), l.bought)) : daysFrom(dayOfEmail(e), l.posted); return d >= 0 && d <= (l.bought ? 1 : POSTS); };
  const taken = match(notices, ({ email: e, account }) => !account ? [] : (byCents.get(e.cents) || []).filter(l => l.account === account && l.currency === e.currency && inTime(e, l)));
  match(others, ({ email: e }) => !e.cents ? [] : (byCents.get(-Math.abs(e.cents)) || []).filter(l => l.currency === e.currency
    && [l.posted, l.bought].some(d => d && Math.abs(daysFrom(e.due || e.date, d)) <= BILLED)));

  // A purchase let go before it posted leaves two notices and no line at all. A reversal names no shop, so it is
  // matched only when a single purchase could be the one.
  const open = notices.filter(x => !x.line && x.ann.status !== "reviewed"), undone = new Map();
  for (const x of open) if (x.email.what === "purchase") pile(undone, `${sender(x.email.from)}|${x.email.tail}|${-x.email.cents}`, x);
  const reversals = new Map();
  for (const r of open) if (r.email.what === "reversal"){
    const could = (undone.get(`${sender(r.email.from)}|${r.email.tail}|${r.email.cents}`) || []).filter(p => { const d = daysFrom(dayOfEmail(p.email), dayOfEmail(r.email)); return d >= 0 && d <= REVERSED && p.email.at <= r.email.at && (!r.email.card || !p.email.card || r.email.card === p.email.card); });
    if (could.length === 1) pile(reversals, could[0].email.id, r);
  }
  for (const [id, rs] of reversals) if (rs.length === 1){ const p = of.get(id); p.state = rs[0].state = "reversed"; p.other = rs[0].email.id; rs[0].other = id; }

  const posting = new Map(), unnamed = new Map(), queue = [], latest = [...reach.values()].sort().at(-1) || "";
  const past = (day, upTo, n) => Boolean(upTo) && daysFrom(day, upTo) >= n;
  for (const x of all){
    const e = x.email, day = dayOfEmail(e);
    if (x.line){ x.state = "linked"; pile(onLine, x.line, e.id); }
    else if (x.state === "reversed"){}
    else if (x.sort === "notice"){
      if (x.ann.status === "reviewed") x.state = "done";
      else if (!x.account) x.state = "apart";
      else if (first.has(x.account) && day < first.get(x.account)) x.state = "before";
      else {
        x.state = past(day, reach.get(x.account), POSTS) ? "ask" : "waiting";
        const row = posting.get(x.account) || posting.set(x.account, { currency: e.currency, spent: 0, moved: 0, in: 0, count: 0, ids: [] }).get(x.account);
        row[e.cents > 0 ? "in" : e.what === "transfer" ? "moved" : "spent"] += Math.abs(e.cents); row.count++; row.ids.push(e.id);
        // The amount that posts can differ from the one reserved: the same shop, a day that fits, no notice of its own.
        if (x.state === "ask" && !x.fits.length && e.merchant) x.near = lines.filter(l => l.account === x.account && Math.sign(l.cents) === Math.sign(e.cents) && inTime(e, l) && !taken.has(l.id)
          && !x.ann.not.includes("link:" + l.id) && sameShop(l.merchant || l.desc, e.merchant));
      }
    }
    else if (!isNew(x.ann)) x.state = "done";
    else if (x.sort === "receipt") x.state = x.fits.length > 1 || e.cents && past(e.date, latest, BILLED) ? "ask" : "waiting";
    else x.state = x.sort === "confirmation" ? "waiting" : "ask";
    if (x.state === "ask") queue.push(x);
    if (x.sort === "notice" && !x.account && x.ann.status !== "reviewed"){
      const k = `${sender(e.from)}|${e.tail}`, g = unnamed.get(k) || unnamed.set(k, { from: addressOf(e.from), tail: e.tail, currency: e.currency, count: 0, newest: e }).get(k);
      g.count++; if (e.at > g.newest.at) g.newest = e;
    }
  }
  const available = new Map();
  for (const b of balances) if (b.what === "available"){ const id = accountOf(b, accounts); if (id && !(available.get(id)?.at >= b.at)) available.set(id, b); }
  const newest = (a, b) => cmp(b.date, a.date) || (b.at || 0) - (a.at || 0) || cmp(a.id, b.id);
  return { of, queue: queue.sort((a, b) => newest(a.email, b.email)), posting, apart: [...unnamed.values()].sort((a, b) => newest(a.newest, b.newest)), onLine, available };
}

// An email and a line said to belong together, or not to: both annotations, or the email's own, as [{ id, ann }].
// Saying so reviews the email and leaves the line's review alone.
export function tieUp(email, line, annOf){
  const own = whole(email, annOf(email.id)), its = noted(line, annOf);
  return [{ id: email.id, ann: { ...own, links: [...new Set([...own.links, line])], not: own.not.filter(x => x !== "link:" + line), status: "reviewed", statusBy: "me" } },
    { id: line, ann: { ...its, links: [...new Set([...its.links, email.id])] } }];
}
export function untie(email, line, annOf){
  const own = whole(email, annOf(email.id)), its = annOf(line), linked = own.links.includes(line);
  return [{ id: email.id, ann: { ...own, links: own.links.filter(x => x !== line), not: [...new Set([...own.not, "link:" + line])], ...(linked && { status: "new", statusBy: "" }) } },
    ...(its && its.links.includes(email.id) ? [{ id: line, ann: { ...its, links: its.links.filter(x => x !== email.id) } }] : [])];
}
