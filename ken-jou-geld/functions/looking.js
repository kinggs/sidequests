// The tools that only read: briefing, queue, find, summarise (SPEC.md §9).

import { KIND, MAIL, NUDGE, accountOf, alikes, cameFrom, clashes, gapId, gaps, holds, inWords, isNew, kindOf, lensTag, likeness, mailFeed, money, question, readSay, routeSay, standing, tagName, tagsOf, totals, transfers } from "./engine.js";
import { accountName, accountsOf, answer, currenciesOf, everything, inForce, lensesOf, mapOf, named, pickAccounts, priced, stop, typesOf } from "./common.js";
import { isOpen, notesOf, starting, written } from "./notes.js";
import { byMatch, clock, count, day, dayOf, daysBefore, describe, describeGap, flat, say, sayGap } from "./words.js";

const PAGE = 200;            // documents asked for at a time when walking back through the days
const LOOK_BACK = 365;       // days a search goes back when it isn't told how far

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
  const { accounts, lines, balances, annOf, post } = all;
  const open = [...accounts.keys()].flatMap(id => gaps(id, lines, balances)).filter(g => isNew(annOf(gapId(g))));
  const left = rows => rows.filter(x => isNew(annOf(x.id)));
  const own = { gaps: open, lines: left(lines).sort(newer("line")), emails: post.queue.map(x => x.email) };
  const list = [...own.gaps.map(gap => ({ gap, on: gap.to })), ...own.lines.map(line => ({ line, on: line.posted })), ...own.emails.map(email => ({ email, on: email.date }))].sort(newest);
  return { list, left: list.length, lines: own.lines.length, emails: own.emails.length, gaps: open.length };
}
// Of those, what came after the last session was saved, by when it reached the store. With no session yet, nothing is
// new: everything waiting is the backlog.
async function sinceLast(store, all, list){
  const [last] = await store.list("sessions", { orderBy: "at", limit: 1 });
  if (!last) return { since: null, fresh: [] };
  const uploads = await store.loadMany("uploads", list.flatMap(x => x.line && !x.line.seenAt && x.line.upload ? [x.line.upload] : [])), facts = new Map([...all.lines, ...all.balances].map(x => [x.id, x]));
  const came = x => x?.seenAt ?? uploads.get(x?.upload)?.at ?? 0;
  return { since: last.at, fresh: list.filter(({ gap, line, email }) => came(gap ? facts.get(gap.before) : line || email) > last.at) };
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

// An email's question. What it may be linked to is named by id, for review's `links`.
function askingOf(x, { rules, annOf, accounts }, alike){
  const line = l => `${flat(l.merchant || l.desc) || "no description"}, ${money(Math.abs(l.cents), l.currency)}, on ${accountName(accounts)(l.account)}, ${day(l.bought || l.posted)}, id ${l.id}`;
  const out = (ask, over = {}) => ({ ask, lens: "", likely: "", because: "email", tags: [], lines: [...x.fits, ...x.near].map(l => l.id), ...over });
  if (x.sort === "unsorted"){
    const q = question(x.email, x.ann, { lenses: [MAIL], rules, alike, annOf });
    return out(`What is it: ${MAIL.tags.join(", ")}, or nothing to do with money?${q.tag ? ` Perhaps a ${q.tag}.` : ""} Then offer to do the same for this sender from now on`, { lens: MAIL.id, likely: q.tag, tags: MAIL.tags });
  }
  if (x.fits.length > 1) return out(`Which line is it: ${x.fits.map(line).join("; or ")}? Link it to that one`);
  if (x.near.length) return out(`No line came for this amount. Is it ${x.near.map(line).join("; or ")}, which the bank took at another amount? Then link the two: both figures are kept`);
  if (x.sort === "notice") return out("The statements are a week past it and no line has come. Did it fall away?");
  return out(x.sort === "receipt" ? "No line fits it. Is it right?" : "Expected, and is it right?");
}

export async function queue(store, { limit, show }){
  const all = await everything(store), { list, ...left } = waiting(all), { since, fresh } = await sinceLast(store, all, list), kin = new Map(), { sides } = transfers(all.lines, all.annOf, typesOf(all.accounts));
  for (const l of all.lines){ const k = likeness(l); kin.has(k) ? kin.get(k).push(l) : kin.set(k, [l]); }
  const ofEmail = e => { const x = all.post.of.get(e.id), like = all.emails.filter(o => likeness(o) === likeness(e)); return { ...describe("email", x.email, x.ann, all.accounts, x), question: askingOf(x, all, like) }; };
  const ofLine = line => ({ ...describe("line", line, all.annOf(line.id), all.accounts), question: asking(line, all, kin.get(likeness(line)), sides.get(line.id)) });
  const facts = { ...left, new: fresh.length, lastSession: since };
  if (!left.left) return answer("The queue is clear: nothing is waiting.", { ...facts, items: [] });
  const tagsSay = items => [...new Set(items.map(x => x.question?.lens).filter(Boolean))].map(id => all.lenses.find(l => l.id === id)).filter(Boolean).map(l => `The tags of ${flat(l.name)}: ${l.tags.join(", ")}.`);
  const total = `${count(left.left, "thing")} to look at: ${waitingSay(left)}.`;
  if (show === "groups") return inGroups();

  const from = show === "new" ? fresh : list, items = from.slice(0, limit).map(({ gap, line, email }) => gap ? describeGap(gap, gapId(gap), all.annOf(gapId(gap)), all.accounts) : email ? ofEmail(email) : ofLine(line));
  const start = show === "new" ? since === null ? "There has been no session yet, so nothing counts as new. Go through it in groups." : `${fresh.length ? `${fresh.length} came` : "Nothing came"} since the last session, saved on ${clock(since)}.` : "";
  return answer([[total, start, !items.length ? "" : items.length < from.length ? `The newest ${items.length}:` : "All of them, newest first:"].filter(Boolean).join(" "),
    ...items.map(x => x.kind === "gap" ? sayGap(x) : `${say(x)}; ask: ${x.question.ask}`), ...tagsSay(items)].join("\n"), { ...facts, items });

  // What one rule would settle, together (engine.js, alikes): so one answer does for all of it. A rule leaves alone what the
  // person put back, a notice, and an email that is sorted already, so those are for looking at one by one.
  function inGroups(){
    const could = list.flatMap(({ line, email }) => line ? all.annOf(line.id)?.statusBy === "me" ? [] : [line] : email && all.post.of.get(email.id).sort === "unsorted" && all.annOf(email.id)?.statusBy !== "me" ? [email] : []);
    const { groups, more, alone } = alikes(could, limit), byId = new Map(could.map(x => [x.id, x]));
    const rows = groups.map(g => {
      const own = g.ids.map(id => byId.get(id)), example = own[0], halves = own.filter(x => sides.has(x.id)).length;
      const x = g.on === "email" ? ofEmail(example) : { ...describe("line", example, all.annOf(example.id), all.accounts), question: asking(example, all, kin.get(likeness(example)), null) };
      return { name: flat(g.name), on: g.on, count: own.length, sums: g.sums, when: g.when, alsoTakes: g.also, maybeTransfers: halves, question: x.question, example: x };
    });
    const single = left.left - could.length + alone;
    const sums = g => g.sums.flatMap(s => [s.out && `${money(s.out, s.currency)} out`, s.in && `${money(s.in, s.currency)} in`]).filter(Boolean).join(", ");
    return answer([`${total} ${rows.length ? `In groups that one rule each would settle, the biggest first:` : "No two of them are alike, so go one by one."}`,
      ...rows.map(g => `- ${g.count} ${g.on === "email" ? "emails from" : "like"} ${g.name}${g.sums.length ? `: ${sums(g)}` : ""}; ask: ${g.question.ask}; the rule: when ${inWords({ when: g.when }).when}${g.alsoTakes ? `, which would take ${count(g.alsoTakes, "other")} too` : ""}${g.maybeTransfers ? `; ${g.maybeTransfers} of them could be half of a transfer, so ask about those first` : ""}; the newest: ${say(g.example).slice(2)}`),
      ...(more.groups ? [`- and ${count(more.groups, "smaller group")}, ${count(more.items, "item")}`] : []), ...(single ? [`${count(single, "thing")} with no other like it${rows.length ? ", or for looking at one by one" : ""}.`] : []), ...tagsSay(rows)].join("\n"),
      { ...facts, groups: rows, more, single });
  }
}

// ---- tags ----

// Every tag with its lens. What the loose ones would do to the What lens is worked out too, since that is the question
// that follows: which of them move in, and which wins where an item would hold two.
export async function tags(store){
  const all = await everything(store), { lenses, items, post } = all, annOf = id => post.of.get(id)?.ann || all.annOf(id), rows = tagsOf(items, annOf, lenses);
  const homes = [...inForce(lenses).filter(l => l.id !== KIND.id), MAIL], used = r => r.lines + r.emails, tell = r => `${r.tag} ${used(r)}${r.guessed ? ` (${r.guessed} guessed)` : ""}`;
  const loose = rows.filter(r => !r.lens), what = lenses.find(l => l.id === "what" && l.state !== "retired"), both = what && loose.length ? clashes({ ...what, tags: [...what.tags, ...loose.map(r => r.tag)] }, items, annOf) : [];
  const was = r => lenses.filter(l => l.state === "retired" && l.tags.includes(r.tag)).map(l => flat(l.name))[0];
  return answer([`${count(rows.length, "tag")}, each with how many items carry it.`,
    ...homes.map(l => { const own = rows.filter(r => r.lens === l.id); return `- ${flat(l.name)}${l.id === MAIL.id ? " (how emails are sorted)" : l.state === "trial" ? " (on trial)" : l.asked ? " (asked in the queue)" : ""}: ${own.map(tell).join(", ") || "no tags yet"}.`; }),
    loose.length ? `In no lens: ${loose.map(r => tell(r) + (was(r) ? ` (was in ${was(r)}, retired)` : "")).join(", ")}.` : "Every tag is in a lens.",
    ...(loose.length && what ? [both.length ? `If all of those joined ${flat(what.name)}, some items would hold two of its tags: ${both.map(c => `${c.tags.join(" and ")} on ${c.count}`).join("; ")}. Ask which wins.` : `All of those could join ${flat(what.name)} with no item holding two of its tags.`] : []),
    "Spending, income, transfer and refund are Kind's, and not counted here."].join("\n"),
    { lenses: homes.map(l => ({ lens: l.id, name: flat(l.name), state: l.state, asked: Boolean(l.asked), tags: rows.filter(r => r.lens === l.id).map(({ lens, ...r }) => r) })), loose: loose.map(({ lens, ...r }) => r), clashesInWhat: both });
}

// ---- find ----

// The filter find and summarise share: words, days, account.
async function filterFor(store, { text, from, to, account }, start){
  if (from && to && from > to) stop("The first day is after the last one.");
  const accounts = await accountsOf(store), only = account ? new Set(pickAccounts(accounts, account).map(a => a.id)) : null, words = flat(text).toLowerCase();
  // Only something with a note has one to search, so those are asked for and nothing else is.
  const noted = words ? new Map((await store.list("annotations", { where: [["note", ">", ""]] })).map(a => [a.id, a.note])) : new Map();
  const fits = kind => x => (!start || x[KINDS[kind].date] >= start) && (!to || x[KINDS[kind].date] <= to) && (!only || only.has(kind === "email" ? accountOf(x, accounts) : x.account))
    && (!words || [...KINDS[kind].text(x), noted.get(x.id)].some(t => flat(t).toLowerCase().includes(words)));
  return { accounts, only, fits };
}
// Where it came from, for "where did this come from?": the route, both clocks, and what read it.
const cameSay = ({ kind, came: c }) => `came: ${routeSay(c)}${c.seenAt ? `, stored ${clock(c.seenAt)}` : ""}; ${kind === "email" ? `sent ${c.source ? clock(c.source) : "at a time not known"}` : `posted by the bank ${day(c.source)}`}; read by: ${readSay(c)}`;
const yearBack = to => daysBefore(to || dayOf(Date.now()), LOOK_BACK);
const spanSay = (start, to) => start || to ? ` ${start ? `from ${day(start)}` : "up to"}${to ? `${start ? " to" : ""} ${day(to)}` : " to now"}` : "";

export async function find(store, { text, from, to, account, tag, limit }){
  const label = tag ? tagName(tag) : "", kind = KIND.tags.includes(label);
  if (tag && !label) stop("A tag has letters or figures in it.");
  // With no tag to go by, a search has to walk back through the days: a year, unless told. So does
  // a kind, which most lines take from their sign and don't carry as a tag.
  const start = from || (label && !kind ? null : yearBack(to));
  const { accounts, only, fits } = await filterFor(store, { text, from, to, account }, start);
  const kinds = kind ? ["line"] : ["line", "email"];   // an email has no kind: it is a claim, not spending
  const hits = [];
  if (label && !kind){
    const tagged = await store.list("annotations", { where: [[["tags", label], ">", ""]] });
    for (const k of kinds){
      const items = await store.loadMany(KINDS[k].coll, tagged.filter(a => a.of === k).map(a => a.id));
      hits.push(...[...items.values()].filter(fits(k)).sort(newer(k)).map(item => ({ kind: k, item })));
    }
    // An email a rule sorted as it arrived carries nothing yet: how it is sorted is worked out, not stored.
    if (MAIL.tags.includes(label)){
      const { post } = await everything(store), here = new Set(hits.map(h => h.item.id));
      hits.push(...[...post.of.values()].filter(x => x.sort === label && !here.has(x.email.id) && fits("email")(x.email)).map(x => ({ kind: "email", item: x.email })));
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
  // What became of an email rests on every line there is, so that is asked for only when one is shown.
  const post = shown.some(x => x.kind === "email") ? (await everything(store)).post.of : new Map();
  const uploads = await store.loadMany("uploads", shown.filter(x => x.kind === "line" && x.item.upload).map(x => x.item.upload));
  const items = shown.map(x => { const p = post.get(x.item.id), came = cameFrom(x.item, uploads.get(x.item.upload)); return { ...(p ? describe("email", p.email, p.ann, accounts, p) : describe(x.kind, x.item, anns.get(x.item.id), accounts)), came: { ...came, upload: x.item.upload || null } }; }), more = hits.length > shown.length;
  const span = spanSay(start, to), facts = { from: start, to: to || null, more, items };
  if (!items.length) return answer(`Nothing found${span}.`, facts);
  return answer([`${more ? `The newest ${items.length}, and there are more` : `${count(items.length, "thing")} found`}${span}.`, ...items.map(x => `${say(x)}; ${cameSay(x)}`)].join("\n"), facts);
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
  const [all, feeds, notes, sessions, gapsNoted] = await Promise.all([everything(store), store.list("feeds"), notesOf(store).then(written), store.list("sessions", { orderBy: "at", limit: 60 }), store.list("gaps")]);
  const { accounts, lines, balances, annOf, lenses, rules, post } = all, { list, ...left } = waiting(all), { since: savedAt, fresh } = await sinceLast(store, all, list), openGaps = gapsNoted.filter(isOpen).length, loose = tagsOf(all.items, annOf, lenses).filter(r => !r.lens).length, name = accountName(accounts), now = Date.now();
  const from = daysBefore(dayOf(now), 1), since = lines.filter(l => l.posted >= from).sort(newer("line")), byMatched = since.filter(l => byMatch(annOf(l.id))).length, byRule = since.filter(l => annOf(l.id)?.status === "auto").length - byMatched;
  const moved = totals(since, annOf, currenciesOf(accounts)), last = lines.reduce((d, l) => l.posted > d ? l.posted : d, "");
  const stands = [...accounts.keys()].map(id => ({ account: name(id), type: typesOf(accounts)(id), currency: accounts.get(id).currency || "", ...standing(id, lines, balances),
    // Two more figures, each under its own name and in no total: neither is ever added to the balance.
    posting: post.posting.has(id) ? (({ spent, moved, in: into, count }) => ({ spent, moved, in: into, count }))(post.posting.get(id)) : null, available: post.available.has(id) ? (({ cents, on, time }) => ({ cents, on, time }))(post.available.get(id)) : null }));
  const postingSay = s => { const { spent, moved, in: into, count: n } = s.posting, m = c => money(c, s.currency); return `Not yet posted on ${s.account}, by ${count(n, "notice")} from the bank: ${[spent && `${m(spent)} spent`, moved && `${m(moved)} moved to another account`, into && `${m(into)} coming in`].filter(Boolean).join(", ")}. It is in no balance or total yet, and what posts can differ.`; };
  const availableSay = s => `Available on ${s.account}: ${money(s.available.cents, s.currency, "short")}, by the bank's notice of ${day(s.available.on)}${s.available.time ? ` at ${s.available.time}` : ""}. That is what can still be spent, and another figure than the balance.`;
  const apart = post.apart.map(g => ({ number: g.tail, notices: g.count, newest: g.newest.on }));
  const standSay = s => { const { cents, word } = holds(s.type, s.cents), sum = money(cents, s.currency); return word === "owed" ? `${sum} is owed on ${s.account}` : word === "in credit" ? `${s.account} is ${sum} in credit` : word ? `Nothing is owed on ${s.account}` : `${s.account} stands at ${sum}`; };
  const health = feeds.map(f => ({ feed: f.kind, account: f.account ? name(f.account) : "", lastOk: f.lastOk || null, days: f.lastOk ? Math.round((Date.parse(dayOf(now)) - Date.parse(dayOf(f.lastOk))) / 86400000) : null, error: flat(f.lastError) }))
    .map((f, i) => { if (f.feed !== "gmail") return { ...f, stale: !f.lastOk || f.days >= NUDGE }; const { chat, quiet, upTo } = mailFeed(feeds[i], now); return { ...f, via: chat ? "chat" : "script", upTo, stale: quiet || chat && (f.days > 0 || upTo !== null) }; });
  const matters = notes.find(n => n.id === "what-matters-now"), on = inForce(lenses).map(l => ({ lens: l.id, name: flat(l.name), state: l.state, asked: Boolean(l.asked), tags: l.tags }));
  const met = sessions[0] ? dayOf(sessions[0].at) : null, reflected = sessions.find(s => flat(s.reflection)), thought = reflected ? dayOf(reflected.at) : null;
  const facts = { today: dayOf(now), queue: { ...left, new: fresh.length }, since: { from, lines: since.length, byRule, matched: byMatched, moved, newestLine: last || null }, accounts: stands, unnamedAccounts: apart, feeds: health,
    whatMattersNow: matters?.markdown || "", notes: notes.map(n => ({ note: n.id, title: flat(n.title) })), notWritten: starting(notes), lenses: on, looseTags: loose, rules: rules.length, openGaps, lastSession: met, lastReflection: thought };

  const old = health.filter(f => f.stale || f.error);
  // A statement a few days old is the plan and not a fault, so it is said as a reminder.
  const toFetch = "With Gmail in this chat, email_search says what to fetch.", healthSay = f => f.via === "chat" ? (f.stale ? `The mail was last brought in on ${day(dayOf(f.lastOk))}, by Claude${f.upTo ? `, and is in only up to ${clock(f.upTo)}` : ""}, so spending since then may be missing. ${toFetch}` : "The mail is in.")
    : f.feed === "gmail" ? (f.stale ? `The email feed ${f.lastOk ? `was last heard from on ${day(dayOf(f.lastOk))}` : "has never got through"}, so spending since then may be missing. ${toFetch}` : "The email feed is running, though its last look had trouble.")
    : f.days === null ? `No statement for ${f.account || f.feed} has come in yet.` : f.stale ? `It's been ${count(f.days, "day")} since a statement for ${f.account || f.feed}. When there is a moment, a new one confirms what the emails say.` : `The statement for ${f.account || f.feed} is up to date.`;
  return answer([
    ...(lines.length ? [] : ["No statement has been uploaded yet: that is done in the app."]),
    ...old.map(f => `${healthSay(f)}${f.error ? ` The last try failed: ${f.error}` : ""}`),
    `The queue: ${left.left ? `${count(left.left, "thing")} to look at: ${waitingSay(left)}.${savedAt === null ? "" : ` ${fresh.length || "None"} of them came since the last session.`}` : "clear."}`,
    ...(!lines.length ? [] : since.length ? [`Since ${day(from)}: ${count(since.length, "line")}, ${byRule} dealt with by rules${byMatched ? `, ${byMatched} matched as transfers between accounts` : ""}. ${each(moved, t => `${money(t.out, t.currency)} out and ${money(t.in, t.currency)} in`)}.`,
      ...since.slice(0, 8).map(l => say(describe("line", l, annOf(l.id), accounts))), ...(since.length > 8 ? [`- and ${since.length - 8} more`] : [])]
      : [`No line has been posted since ${day(from)}. The newest is of ${day(last)}.`]),
    ...stands.map(s => s.known ? `${standSay(s)}, as of ${day(s.on)}${s.after ? ` and ${count(s.after, "line")} since` : ""}${s.source === "upload" ? "" : ", not from the bank"}.` : `${s.account}: no balance has come in yet.`),
    ...stands.filter(s => s.posting).map(postingSay), ...stands.filter(s => s.available).map(availableSay),
    ...apart.map(g => `${count(g.notices, "notice")} from the bank, the newest of ${day(g.newest)}, ${g.notices === 1 ? "is" : "are"} for an account nobody has named, whose number ends ${g.number.slice(-4)}. The app asks which it is, on Today.`),
    matters?.markdown ? `What matters now says:\n${matters.markdown}` : "What matters now is not written yet.",
    `Other notes: ${facts.notes.filter(n => n.note !== "what-matters-now").map(n => n.title).join(", ") || "none yet"}.`,
    `Lenses: ${on.map(l => `${l.name}${l.state === "trial" ? " (on trial)" : ""}`).join(", ")}. ${count(rules.length, "rule")}.${loose ? ` ${count(loose, "tag is", "tags are")} in no lens.` : ""}`,
    openGaps ? `${count(openGaps, "gap")} noted for the tool ${openGaps === 1 ? "is" : "are"} open.` : "No gap noted for the tool is open.",
    met ? `The last session was on ${day(met)}. ${thought ? `The last weekly reflection was on ${day(thought)}.` : "There has been no weekly reflection yet."}` : "There has been no session yet."
  ].join("\n"), facts);
}
