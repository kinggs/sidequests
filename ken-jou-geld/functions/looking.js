// The tools that only read: briefing, queue, find, summarise (SPEC.md §9).

import { KIND, gapId, gaps, holds, isNew, kindOf, lensTag, likeness, money, question, standing, tagName, totals, transfers } from "./engine.js";
import { accountName, accountsOf, answer, currenciesOf, everything, inForce, lensesOf, mapOf, named, pickAccounts, priced, stop, typesOf } from "./common.js";
import { notesOf, starting } from "./notes.js";
import { byMatch, count, day, dayOf, daysBefore, describe, describeGap, flat, say, sayGap } from "./words.js";

const PAGE = 200;            // documents asked for at a time when walking back through the days
const LOOK_BACK = 365;       // days a search goes back when it isn't told how far
const STALE = 2;             // days before a statement feed counts as gone quiet, as in the app

const KINDS = {
  line: { coll: "lines", date: "posted", text: l => [l.merchant, l.desc] },
  email: { coll: "emails", date: "date", text: e => [e.from, e.subject, e.snippet] }
};
const newer = kind => (a, b) => {
  const d = KINDS[kind].date;
  return a[d] < b[d] ? 1 : a[d] > b[d] ? -1 : (b.seq || 0) - (a.seq || 0);   // seq counts from the oldest in its day
};
const newest = (a, b) => a.on < b.on ? 1 : a.on > b.on ? -1 : 0;
const has = (o, k) => Object.hasOwn(o || {}, k);
const cap = t => t.charAt(0).toUpperCase() + t.slice(1);
const each = (rows, fn) => rows.map(fn).join(", ");   // one figure per currency, never one for all

// Lines or emails, newest first, a page at a time, so nobody reads years to see this morning. The
// database orders by day only (day and seq together would need an index), so the last day of a full
// page waits for the next page.
async function* backwards(store, kind, where = []){
  const { coll, date } = KINDS[kind];
  for (let after = null, held = [];;){
    const page = await store.list(coll, { where, orderBy: date, limit: PAGE, ...(after && { after }) });
    const all = [...held, ...page], full = page.length === PAGE, last = full ? page.at(-1)[date] : null;
    held = all.filter(x => full && x[date] === last);
    yield all.filter(x => !full || x[date] !== last).sort(newer(kind));
    if (!full) return;
    after = page.at(-1);
  }
}
// The annotations of some items: by name for a few, and all of them once that is the shorter way.
const annsOf = async (store, ids) => ids.length > 500 ? mapOf(await store.list("annotations")) : store.loadMany("annotations", ids);

// ---- queue ----

// What waits, newest first: lines, emails, and the differences between balances, each of those before
// the lines of the day it showed up on. As the app's queue has it.
function waiting(all){
  const { accounts, lines, emails, balances, annOf } = all;
  const open = [...accounts.keys()].flatMap(id => gaps(id, lines, balances)).filter(g => isNew(annOf(gapId(g))));
  const left = rows => rows.filter(x => isNew(annOf(x.id)));
  const own = { gaps: open, lines: left(lines).sort(newer("line")), emails: left(emails).sort(newer("email")) };
  const list = [...own.gaps.map(gap => ({ gap, on: gap.to })), ...own.lines.map(line => ({ line, on: line.posted })), ...own.emails.map(email => ({ email, on: email.date }))].sort(newest);
  return { list, left: list.length, lines: own.lines.length, emails: own.emails.length, gaps: open.length };
}
const waitingSay = w => [count(w.lines, "bank line"), w.emails && count(w.emails, "email"), w.gaps && count(w.gaps, "difference") + " between balances"].filter(Boolean).join(", ");

// The question the app would ask of it, and the same words where there is one.
function asking(item, { lenses, rules, annOf, accounts }, alike, halves){
  // As in the app, what could be half of a transfer is asked about that first.
  if (halves) return { ask: `Is it the same money as ${halves.map(o => `${flat(o.merchant || o.desc) || "no description"} on ${accountName(accounts)(o.account)}, ${day(o.posted)}, id ${o.id}`).join("; or as ")}? Then it is a transfer between the person's own accounts`,
    lens: "", likely: "", because: "transfer", tags: [], halves: halves.map(o => o.id) };
  const q = question(item, annOf(item.id), { lenses, rules, alike, annOf });
  if (!q) return { ask: "Does it look right?", lens: "", likely: "", because: "", tags: [] };
  const why = { guess: "that is a guess", alike: q.count === 1 ? "one like it was" : `${q.count} like it were`, rule: q.rule && `the rule for ${flat(q.rule.name)} nearly fits` }[q.because];
  const two = q.lens.tags.length === 2;
  return { ask: q.tag ? `${cap(q.tag)}${two ? ` or ${q.lens.tags.find(t => t !== q.tag)}` : ""}? (${why})` : two ? `${cap(q.lens.tags[0])} or ${q.lens.tags[1]}?` : `Which tag of ${flat(q.lens.name)}?`,
    lens: q.lens.id, likely: q.tag, because: q.because, tags: q.lens.tags };
}

export async function queue(store, { limit }){
  const all = await everything(store), { list, ...left } = waiting(all), kin = new Map(), { sides } = transfers(all.lines, all.annOf, typesOf(all.accounts));
  for (const l of all.lines){ const k = likeness(l); kin.has(k) ? kin.get(k).push(l) : kin.set(k, [l]); }
  const items = list.slice(0, limit).map(({ gap, line, email }) => gap ? describeGap(gap, gapId(gap), all.annOf(gapId(gap)), all.accounts)
    : { ...describe(line ? "line" : "email", line || email, all.annOf((line || email).id), all.accounts), question: asking(line || email, all, line ? kin.get(likeness(line)) : [], line && sides.get(line.id)) });
  const facts = { ...left, items };
  if (!items.length) return answer("The queue is clear: nothing is waiting.", facts);
  const asked = [...new Set(items.map(x => x.question?.lens).filter(Boolean))].map(id => all.lenses.find(l => l.id === id));
  return answer([`${count(left.left, "thing")} to look at: ${waitingSay(left)}. ${items.length < left.left ? `The newest ${items.length}:` : "All of them, newest first:"}`,
    ...items.map(x => x.kind === "gap" ? sayGap(x) : `${say(x)}; ask: ${x.question.ask}`),
    ...asked.map(l => `The tags of ${flat(l.name)}: ${l.tags.join(", ")}.`)].join("\n"), facts);
}

// ---- find ----

// The filter find and summarise share: words, days, account.
async function filterFor(store, { text, from, to, account }, start){
  if (from && to && from > to) stop("The first day is after the last one.");
  const accounts = await accountsOf(store), only = account ? new Set(pickAccounts(accounts, account).map(a => a.id)) : null, words = flat(text).toLowerCase();
  // Only something with a note has one to search, so those are asked for and nothing else is.
  const noted = words ? new Map((await store.list("annotations", { where: [["note", ">", ""]] })).map(a => [a.id, a.note])) : new Map();
  const fits = kind => x => (!start || x[KINDS[kind].date] >= start) && (!to || x[KINDS[kind].date] <= to) && (!only || only.has(x.account))
    && (!words || [...KINDS[kind].text(x), noted.get(x.id)].some(t => flat(t).toLowerCase().includes(words)));
  return { accounts, only, fits };
}
const yearBack = to => daysBefore(to || dayOf(Date.now()), LOOK_BACK);
const spanSay = (start, to) => start || to ? ` ${start ? `from ${day(start)}` : "up to"}${to ? `${start ? " to" : ""} ${day(to)}` : " to now"}` : "";

export async function find(store, { text, from, to, account, tag, limit }){
  const label = tag ? tagName(tag) : "", kind = KIND.tags.includes(label);
  if (tag && !label) stop("A tag has letters or figures in it.");
  // With no tag to go by, a search has to walk back through the days: a year, unless told. So does
  // a kind, which most lines take from their sign and don't carry as a tag.
  const start = from || (label && !kind ? null : yearBack(to));
  const { accounts, only, fits } = await filterFor(store, { text, from, to, account }, start);
  const kinds = only || kind ? ["line"] : ["line", "email"];   // an email belongs to no account and has no kind
  const hits = [];
  if (label && !kind){
    const tagged = await store.list("annotations", { where: [[["tags", label], ">", ""]] });
    for (const k of kinds){
      const items = await store.loadMany(KINDS[k].coll, tagged.filter(a => a.of === k).map(a => a.id));
      hits.push(...[...items.values()].filter(fits(k)).sort(newer(k)).map(item => ({ kind: k, item })));
    }
  } else for (const k of kinds){
    const { date } = KINDS[k], where = [[date, ">=", start], ...(to ? [[date, "<=", to]] : [])];
    let n = 0;
    for await (const page of backwards(store, k, where)){
      let good = page.filter(fits(k));
      if (kind){ const anns = await annsOf(store, good.map(x => x.id)); good = good.filter(l => kindOf(l, anns.get(l.id)).tag === label); }
      hits.push(...good.map(item => ({ kind: k, item })));
      if ((n += good.length) > limit) break;   // one more than is shown is enough to say there are more
    }
  }
  const dateOf = x => x.item[KINDS[x.kind].date], shown = hits.sort((a, b) => newest({ on: dateOf(a) }, { on: dateOf(b) })).slice(0, limit);
  const anns = await store.loadMany("annotations", shown.map(x => x.item.id));
  const items = shown.map(x => describe(x.kind, x.item, anns.get(x.item.id), accounts)), more = hits.length > shown.length;
  const span = spanSay(start, to), facts = { from: start, to: to || null, more, items };
  if (!items.length) return answer(`Nothing found${span}.`, facts);
  return answer([`${more ? `The newest ${items.length}, and there are more` : `${count(items.length, "thing")} found`}${span}.`, ...items.map(say)].join("\n"), facts);
}

// ---- summarise ----

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const NONE = "none yet";
// What a line counts under, for each way of grouping: a list of { key, label, guess }, since a line can
// hold several tags. A weekday is of the day it happened, as in a rule; a month is of the day it posted, as
// every total is (SPEC.md §7).
const GROUPS = {
  tag: (l, a) => { const t = Object.keys(a?.tags || {}).filter(x => !KIND.tags.includes(x)); return t.length ? t.map(x => ({ key: x, label: x, guess: a.tags[x] === "guess" })) : [{ key: "", label: "no tag" }]; },
  merchant: l => [{ key: likeness(l), label: flat(l.merchant) || flat(l.desc).slice(0, likeness(l).length - "desc:".length) || "no description" }],
  weekday: l => { const d = new Date((l.bought || l.posted) + "T00:00:00Z").getUTCDay(); return [{ key: d, label: DAYS[d] }]; },
  month: l => [{ key: l.posted.slice(0, 7), label: `${MONTHS[Number(l.posted.slice(5, 7)) - 1]} ${l.posted.slice(0, 4)}` }],
  account: (l, a, accounts) => [{ key: l.account, label: accountName(accounts)(l.account) }],
  card: l => [{ key: l.card, label: l.card ? `card ${l.card}` : "no card" }]
};
const byLens = lens => (l, a) => { const t = lens.id === KIND.id ? kindOf(l, a) : lensTag(lens, a); return [t ? { key: t.tag, label: t.tag, guess: t.by === "guess" } : { key: "", label: NONE }]; };

export async function summarise(store, { by, kind, tag, limit, ...rest }){
  const start = rest.from || yearBack(rest.to), lenses = [...(await lensesOf(store)), KIND];
  const groups = by.map(b => {
    const word = flat(b).toLowerCase(), lens = !has(GROUPS, word) && named(lenses, b);
    if (!lens && !has(GROUPS, word)) stop(`There is no lens called "${flat(b)}". Group by ${Object.keys(GROUPS).join(", ")}, or a lens: ${lenses.map(l => flat(l.name)).join(", ")}.`);
    return lens ? { name: flat(lens.name), of: byLens(lens) } : { name: word, of: GROUPS[word] };
  });
  if (groups.length === 2 && groups[0].name === groups[1].name) stop("Those are the same thing twice. Group by one, or by two that differ.");
  const label = tag ? tagName(tag) : "", { accounts, only, fits } = await filterFor(store, rest, start);
  const found = priced((await store.list("lines", { where: [["posted", ">=", start], ...(rest.to ? [["posted", "<=", rest.to]] : [])] })).filter(fits("line")), accounts);
  const anns = await annsOf(store, found.map(l => l.id));
  const lines = found.filter(l => (kind === "all" || kindOf(l, anns.get(l.id)).tag === kind) && (!label || (KIND.tags.includes(label) ? kindOf(l, anns.get(l.id)).tag === label : has(anns.get(l.id)?.tags, label))));

  const piles = new Map((only ? [...only].map(id => accounts.get(id).currency) : currenciesOf(accounts)).sort().map(c => [c || "", { cents: 0, count: 0, rows: new Map() }]));
  for (const l of lines){
    if (!piles.has(l.currency)) piles.set(l.currency, { cents: 0, count: 0, rows: new Map() });
    const pile = piles.get(l.currency), ann = anns.get(l.id);
    pile.cents += l.cents; pile.count++;
    let combos = [[]];
    for (const g of groups) combos = combos.flatMap(c => g.of(l, ann, accounts).map(x => [...c, x]));
    for (const c of combos){
      const key = JSON.stringify(c.map(x => x.key)), r = pile.rows.get(key) || { keys: c.map(x => x.key), groups: c.map(x => x.label), cents: 0, count: 0, guessed: 0 };
      r.cents += l.cents; r.count++; if (c.some(x => x.guess)) r.guessed += l.cents;
      pile.rows.set(key, r);
    }
  }
  const inTime = groups.length === 1 && ["month", "weekday"].includes(groups[0].name);
  const facts = { from: start, to: rest.to || null, kind, by: groups.map(g => g.name), currencies: [...piles].map(([currency, { cents, count, rows }]) => {
    const all = [...rows.values()].sort((a, b) => inTime ? (a.keys[0] < b.keys[0] ? -1 : 1) : Math.abs(b.cents) - Math.abs(a.cents)).map(({ keys, ...r }) => r), over = all.slice(limit);
    return { currency, cents, count, rows: all.slice(0, limit), more: { rows: over.length, cents: over.reduce((s, r) => s + r.cents, 0), count: over.reduce((s, r) => s + r.count, 0) } };
  }) };
  // Out is said as a plain amount when only spending is asked for; a mix is a net, where minus is out.
  const net = ["all", "transfer"].includes(kind), sum = (c, currency) => money(kind === "spending" ? -c || 0 : c, currency);
  const severalTags = groups.some(g => g.name === "tag") && lines.some(l => Object.keys(anns.get(l.id)?.tags || {}).filter(t => !KIND.tags.includes(t)).length > 1);
  const title = `${{ all: "Everything", spending: "Spending", income: "Income", transfer: "Transfers", refund: "Refunds" }[kind]}${spanSay(start, rest.to)}, by ${facts.by.join(" and ")}${net ? ". Each figure is what came in less what went out" : ""}.`;
  if (!lines.length) return answer(`${title} There is nothing to add up.`, facts);
  return answer([title, ...facts.currencies.flatMap(t => [`${sum(t.cents, t.currency)} over ${count(t.count, "line")}${t.count ? ":" : "."}`,
    ...t.rows.map(r => `- ${r.groups.join(", ")}: ${sum(r.cents, t.currency)}, ${count(r.count, "line")}${r.guessed ? `, of which ${sum(r.guessed, t.currency)} rests on guesses` : ""}`),
    ...(t.more.rows ? [`- and ${count(t.more.rows, "smaller group")}: ${sum(t.more.cents, t.currency)}, ${count(t.more.count, "line")}`] : [])]),
    ...(severalTags ? ["A line with several tags counts under each, so these add up to more than the total."] : [])].join("\n"), facts);
}

// ---- briefing ----

export async function briefing(store){
  const [all, feeds, notes, sessions] = await Promise.all([everything(store), store.list("feeds"), notesOf(store), store.list("sessions", { orderBy: "at", limit: 60 })]);
  const { accounts, lines, balances, annOf, lenses, rules } = all, { list: _, ...left } = waiting(all), name = accountName(accounts), now = Date.now();
  const from = daysBefore(dayOf(now), 1), since = lines.filter(l => l.posted >= from).sort(newer("line")), byMatched = since.filter(l => byMatch(annOf(l.id))).length, byRule = since.filter(l => annOf(l.id)?.status === "auto").length - byMatched;
  const moved = totals(since, annOf, currenciesOf(accounts)), last = lines.reduce((d, l) => l.posted > d ? l.posted : d, "");
  const stands = [...accounts.keys()].map(id => ({ account: name(id), type: typesOf(accounts)(id), currency: accounts.get(id).currency || "", ...standing(id, lines, balances) }));
  const standSay = s => { const { cents, word } = holds(s.type, s.cents), sum = money(cents, s.currency); return word === "owed" ? `${sum} is owed on ${s.account}` : word === "in credit" ? `${s.account} is ${sum} in credit` : word ? `Nothing is owed on ${s.account}` : `${s.account} stands at ${sum}`; };
  const health = feeds.map(f => ({ feed: f.kind, account: f.account ? name(f.account) : "", lastOk: f.lastOk || null, stale: !f.lastOk || now - f.lastOk > STALE * 86400000, error: flat(f.lastError) }));
  const matters = notes.find(n => n.id === "what-matters-now"), on = inForce(lenses).map(l => ({ lens: l.id, name: flat(l.name), state: l.state, asked: Boolean(l.asked), tags: l.tags }));
  const met = sessions[0] ? dayOf(sessions[0].at) : null, reflected = sessions.find(s => flat(s.reflection)), thought = reflected ? dayOf(reflected.at) : null;
  const facts = { today: dayOf(now), queue: left, since: { from, lines: since.length, byRule, matched: byMatched, moved, newestLine: last || null }, accounts: stands, feeds: health,
    whatMattersNow: matters?.markdown || "", notes: notes.map(n => ({ note: n.id, title: flat(n.title) })), notWritten: starting(notes), lenses: on, rules: rules.length, lastSession: met, lastReflection: thought };

  const old = health.filter(f => f.stale || f.error);
  return answer([
    ...(lines.length ? [] : ["No statement has been uploaded yet: that is done in the app."]),
    ...old.map(f => `${f.feed === "statement" ? "The statement" : "The feed"} for ${f.account || f.feed} ${f.lastOk ? `was last brought in on ${day(dayOf(f.lastOk))}${f.stale ? ", so this may be old" : ""}` : "has never come in"}.${f.error ? ` The last try failed: ${f.error}` : ""}`),
    `The queue: ${left.left ? `${count(left.left, "thing")} to look at: ${waitingSay(left)}.` : "clear."}`,
    ...(!lines.length ? [] : since.length ? [`Since ${day(from)}: ${count(since.length, "line")}, ${byRule} dealt with by rules${byMatched ? `, ${byMatched} matched as transfers between accounts` : ""}. ${each(moved, t => `${money(t.out, t.currency)} out and ${money(t.in, t.currency)} in`)}.`,
      ...since.slice(0, 8).map(l => say(describe("line", l, annOf(l.id), accounts))), ...(since.length > 8 ? [`- and ${since.length - 8} more`] : [])]
      : [`No line has been posted since ${day(from)}. The newest is of ${day(last)}.`]),
    ...stands.map(s => s.known ? `${standSay(s)}, as of ${day(s.on)}${s.after ? ` and ${count(s.after, "line")} since` : ""}${s.source === "upload" ? "" : ", not from the bank"}.` : `${s.account}: no balance has come in yet.`),
    matters?.markdown ? `What matters now says:\n${matters.markdown}` : "What matters now is not written yet.",
    `Other notes: ${facts.notes.filter(n => n.note !== "what-matters-now").map(n => n.title).join(", ") || "none yet"}.`,
    `Lenses: ${on.map(l => `${l.name}${l.state === "trial" ? " (on trial)" : ""}`).join(", ")}. ${count(rules.length, "rule")}.`,
    met ? `The last session was on ${day(met)}. ${thought ? `The last weekly reflection was on ${day(thought)}.` : "There has been no weekly reflection yet."}` : "There has been no session yet."
  ].join("\n"), facts);
}
