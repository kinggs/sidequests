// The tools that write what sits on top of the raw facts: review, save_rule, save_lens,
// save_expected (SPEC.md §9). The deciding is engine.js's; what may be written is store.js's.
//
// What only adds is saved at once and said after; what replaces or removes something that exists says so and
// writes nothing until it is called again with `save` (SPEC.md §9). Which of the two it is, is decided here and
// not by Claude. Everything goes through a record (store.js), so all of it can be taken back.

import * as logger from "firebase-functions/logger";
import { KIND, MAIL, TOLD, addTag, blank, clashes, currencyIn, dropTag, dryRun, edited, gapId, gaps, inWords, matchExpected, matches, money, pairUp, partner, refuse, rerun, setTag, tagName, unpair, unsettled } from "./engine.js";
import { accountName, accountsOf, answer, anew, currenciesOf, everything, inForce, lensesOf, named, oneAccount, stop, undoSay, waitingIds } from "./common.js";
import { AT_ONCE } from "./store.js";
import { count, day, describe, flat, say } from "./words.js";

const has = (o, k) => Object.hasOwn(o || {}, k);
// How an email is sorted is a lens that only emails have (engine.js, MAIL).
const lensesFor = (about, lenses) => about === "email" ? [...inForce(lenses), MAIL] : inForce(lenses);
const cleanTags = list => [...new Set(list.map(t => tagName(t) || stop(`"${flat(t)}" can't be a tag: it has no letters or figures.`)))];
// A tag is stored in small letters with nothing odd in it (engine.js, tagName). That is said whenever it is not what was asked for.
const savedAs = asked => [...new Set(asked.map(flat))].filter(t => t !== tagName(t)).map(t => ` “${t}” is saved as “${tagName(t)}”.`).join("");
// Two tags of one lens exclude each other, so asking for both is a slip to settle and not to guess at.
function noRivals(tags, lenses, about = "line"){
  for (const l of lensesFor(about, lenses)){ const two = l.tags.filter(t => tags.includes(t)); if (two.length > 1) stop(`${two.join(" and ")} are both in ${flat(l.name)}, and an item has only one of them. Choose one.`); }
}
const newTags = (tags, lenses, about = "line") => { const own = tags.filter(t => !lensesFor(about, lenses).some(l => l.tags.includes(t))); return own.length ? ` In no lens: ${own.join(", ")}.` : ""; };
const quoted = tags => tags.map(t => `“${t}”`).join(" and ");

// Tags given as what something was for join the What lens as they are made: { lenses, joined, says }, the lenses as they
// will be. One that another lens holds stays there, and one that would leave items holding two of What's tags stays out
// until the person has said which wins. `holding(tag)` gives the annotations that carry it, less those being changed.
const WHAT = "what";
async function joinWhat(lenses, tags, holding){
  const what = lenses.find(l => l.id === WHAT), joined = [], says = [];
  for (const t of new Set(tags)){
    const home = inForce(lenses).find(l => l.tags.includes(t));
    if (home && home.id !== WHAT) says.push(`“${t}” stays in ${flat(home.name)}.`);
    if (home) continue;
    if (!what || what.state === "retired"){ says.push(`The lens for what things are is retired, so “${t}” is in no lens.`); continue; }
    const n = (await holding(t)).filter(a => [...what.tags, ...joined].some(o => has(a.tags, o))).length;
    if (n) says.push(`“${t}” is in no lens yet: ${count(n, "other item holds", "other items hold")} it and another tag of ${flat(what.name)}. Ask which wins, then add it with save_lens.`);
    else joined.push(t);
  }
  if (joined.length) says.push(`${quoted(joined)} ${joined.length > 1 ? "join" : "joins"} ${flat(what.name)}.`);
  return { lenses: joined.length ? lenses.map(l => l === what ? { ...l, tags: [...l.tags, ...joined] } : l) : lenses, joined, says: says.map(s => " " + s).join("") };
}
// What with those tags in it, over whatever it says at that moment. A starting lens isn't stored until now.
const withJoined = (now, lenses, joined) => { const l = now || lenses.find(x => x.id === WHAT); return { ...l, tags: [...new Set([...l.tags, ...joined])] }; };

const chunks = list => Array.from({ length: Math.ceil(list.length / AT_ONCE) }, (_, i) => list.slice(i * AT_ONCE, (i + 1) * AT_ONCE));
const nameOf = x => flat(x.merchant || x.desc || x.subject) || "no description";
const suchAs = (ids, items) => { const names = [...new Set(ids.map(id => nameOf(items.find(i => i.id === id))))]; return names.length ? ` Such as ${names.join(", ")}.` : ""; };

// ---- review ----

export async function review(store, { items }){
  const ids = items.map(i => i.id);
  const asked = [];
  if (new Set(ids).size < ids.length) stop("The same item is there twice. Nothing was saved.");
  for (const i of items){
    const tagged = i.tags.length || i.untag.length || i.what, halved = i.other_half || i.not_other_half.length;
    if (halved && i.by !== "person") stop("Only the person can say that two lines are one transfer, or that they aren't: by is person. Nothing was saved.");
    if (halved && (i.links || i.status || i.other_half && (tagged || i.not_other_half.length))) stop("Say the other half of a transfer on its own: it links both lines, makes them a transfer and reviews them. Nothing was saved.");
    if (!tagged && i.note === undefined && !i.status && !i.links && !halved) stop(`There is nothing to do for ${i.id}. Nothing was saved.`);
    if ((tagged || i.status) && !i.by) stop("Say who decided: by is person, or guess when it is your own judgement. Nothing was saved.");
    if (i.by === "guess" && i.status) stop("A guess doesn't review anything: only the person does. Leave status out. Nothing was saved.");
    asked.push(...i.tags, ...(i.what ? [i.what] : []));
    if (i.what){ i.what = cleanTags([i.what])[0]; i.tags.push(i.what); }
    i.tags = cleanTags(i.tags); i.untag = cleanTags(i.untag);
    if (i.tags.some(t => i.untag.includes(t))) stop("The same tag is put on and taken off. Nothing was saved.");
    if (i.by === "guess" && i.tags.some(t => KIND.tags.includes(t))) stop("Spending, income, transfer and refund decide the totals, so they are never guessed. Ask. Nothing was saved.");
  }
  const halves = i => [i.other_half, ...i.not_other_half].filter(Boolean);
  const linked = [...new Set(items.flatMap(i => [...(i.links || []), ...halves(i)]))], wanted = [...ids, ...linked];
  const [lines, emails, before, lensesNow, accounts] = await Promise.all([store.loadMany("lines", wanted), store.loadMany("emails", wanted), store.loadMany("annotations", wanted), lensesOf(store), accountsOf(store)]);
  const kindOfItem = id => lines.has(id) ? "line" : emails.has(id) ? "email" : null, itemOf = id => lines.get(id) || emails.get(id);
  // Only the person's own word makes a tag one of What's: a guess tries it out first.
  const whats = items.filter(i => i.what && i.by === "person").map(i => i.what);
  const { lenses, joined, says } = await joinWhat(lensesNow, whats, async t => (await store.list("annotations", { where: [[["tags", t], ">", ""]] })).filter(a => !ids.includes(a.id)));
  for (const i of items) noRivals(i.tags, lenses, kindOfItem(i.id) || "line");
  const odd = wanted.filter(id => !kindOfItem(id)), open = new Map();
  if (odd.length){
    const all = odd.some(id => id.startsWith("gap-")) ? await everything(store) : null;
    if (all) for (const a of all.accounts.keys()) for (const g of gaps(a, all.lines, all.balances)) open.set(gapId(g), g);
    const unknown = odd.filter(id => !ids.includes(id) || !open.has(id));
    if (unknown.length) stop(`There is no item ${unknown.map(flat).join(", ")}. Use the ids the other tools gave. Nothing was saved.`);
  }
  // A transfer is known by both its halves, so what each item is linked to is looked at too.
  const held = await store.loadMany("annotations", [...before.values()].flatMap(a => a.links || [])), seen = id => before.get(id) || held.get(id);
  const currencyAt = l => accounts.get(l.account)?.currency || "", taken = new Map();
  for (const i of items){
    if (halves(i).some(id => id === i.id || !lines.has(id)) || halves(i).length && !lines.has(i.id)) stop("Both halves of a transfer are bank lines, and two different ones. Nothing was saved.");
    if (!i.other_half) continue;
    const a = lines.get(i.id), b = lines.get(i.other_half);
    if (a.account === b.account || a.cents !== -b.cents || !a.cents || !currencyAt(a) || currencyAt(a) !== currencyAt(b)) stop("The two halves of a transfer are the same amount in the same currency, out of one account and into another. These aren't. To keep two other things together, use links. Nothing was saved.");
    for (const [x, y] of [[i.id, i.other_half], [i.other_half, i.id]]){
      const has = partner(x, seen);
      if (has && has !== y || taken.has(x) && taken.get(x) !== y) stop(`${nameOf(lines.get(x))} is already half of another transfer. Undo that one first, with not_other_half. Nothing was saved.`);
      taken.set(x, y);
    }
  }
  for (const i of items){
    if ((i.links || []).includes(i.id)) stop("An item can't be linked to itself. Nothing was saved.");
    if (!open.has(i.id)) continue;
    if (i.tags.length || i.untag.length || i.links || i.not_other_half.length || i.by === "guess") stop("A difference between balances takes a note saying what it was, from the person, and nothing else. Nothing was saved.");
    if (i.status !== "new" && !flat(i.note)) stop("A difference between balances is settled by a note saying what it was. Nothing was saved.");
  }

  // An email's line is worked out until someone says which it is, so letting go of that one is said too.
  const post = items.some(i => i.links && emails.has(i.id)) ? (await everything(store)).post.of : new Map();
  // Links are kept on both items, so what an item was linked to before may have to let go of it.
  const touched = [...new Set([...ids, ...linked, ...ids.flatMap(id => partner(id, seen) || []), ...items.flatMap(i => i.links ? (before.get(i.id) || {}).links || [] : [])])];
  if (touched.length >= AT_ONCE) stop("That is too much at once. Send fewer items. Nothing was saved.");
  let results = [];
  const rec = store.record("review"), places = [...touched.map(id => ["annotations", id]), ...(joined.length ? [["lenses", WHAT]] : [])];
  await rec.several(places, stored => {
    results = [];
    const was = new Map(touched.flatMap(id => stored.has("annotations/" + id) ? [[id, stored.get("annotations/" + id)]] : []));
    const next = new Map(), at = id => next.get(id) || was.get(id) || blank(kindOfItem(id) || "line");
    for (const i of items){
      if (open.has(i.id)){
        const settled = i.status !== "new", old = was.get(i.id);
        next.set(i.id, { ...blank("gap"), note: i.note ?? old?.note ?? "", status: settled ? "reviewed" : "new", statusBy: "me" });
        results.push({ id: i.id, kind: "gap", reviewed: settled, kept: [] });
        continue;
      }
      const annAt = id => next.get(id) || was.get(id), put = list => { for (const x of list) next.set(x.id, x.ann); };
      if (i.other_half) put(pairUp(i.id, i.other_half, annAt, "me:link"));
      for (const id of i.not_other_half) put(partner(i.id, annAt) === id ? unpair(i.id, id, annAt) : [refuse(i.id, [id], annAt)]);
      const half = partner(i.id, annAt);
      if (half && i.links && !i.links.includes(half)) put(unpair(i.id, half, annAt));
      let a = { ...blank(kindOfItem(i.id)), ...at(i.id) };
      const kept = [], guess = i.by === "guess";
      for (const t of i.untag){
        if (!guess) a = dropTag(a, t);
        // A guess taken back leaves no refusal behind: the person never said no.
        else if (a.tags[t] === "guess"){ const { [t]: _, ...rest } = a.tags; a = { ...a, tags: rest }; }
        else if (has(a.tags, t)) kept.push(t);
      }
      for (const t of i.tags){ a = guess ? setTag(a, t, "guess", lenses) : addTag(a, t, lenses); if (guess && a.tags[t] !== "guess") kept.push(t); }
      if (i.note !== undefined) a = { ...a, note: i.note };
      const status = i.status || (!guess && (i.tags.length || i.untag.length) ? "reviewed" : null);
      if (status) a = { ...a, status, statusBy: "me" };
      if (i.links){
        // An email told a line isn't its own keeps that, or the same line would be found for it again.
        const isEmail = kindOfItem(i.id) === "email", gone = a.links.filter(x => !i.links.includes(x)), found = post.get(i.id)?.line;
        const apart = (o, id) => ({ ...o, not: [...new Set([...o.not, "link:" + id])] }), together = (o, id) => ({ ...o, not: o.not.filter(x => x !== "link:" + id) });
        for (const id of gone) if (was.has(id) || next.has(id)){ const o = { ...at(id), links: at(id).links.filter(x => x !== i.id) }; next.set(id, o.of === "email" && !isEmail ? apart(o, i.id) : o); }
        for (const to of i.links){ const o = { ...blank(kindOfItem(to)), ...at(to) }; next.set(to, together({ ...o, links: [...new Set([...o.links, i.id])] }, i.id)); }
        a = { ...a, links: [...new Set(i.links)] };
        for (const to of i.links) a = together(a, to);
        if (isEmail) for (const id of [...gone, ...(found && !i.links.includes(found) ? [found] : [])]) a = apart(a, id);
      }
      const had = at(i.id);
      put(edited(i.id, a, annAt));
      const now = next.get(i.id), gone = Object.keys(had.tags).filter(t => !has(now.tags, t) && !i.untag.includes(t)), noteGone = i.note !== undefined && had.note && had.note !== i.note ? flat(had.note) : "";
      results.push({ id: i.id, kind: kindOfItem(i.id), reviewed: status === "reviewed" || Boolean(i.other_half), kept, tags: now.tags, ...(gone.length && { inPlaceOf: gone }), ...(noteGone && { noteBefore: noteGone }), ...(i.other_half && { otherHalf: i.other_half }) });
    }
    const reviewed = results.filter(r => r.reviewed);
    rec.about({ said: results.length > 1 ? `${count(results.length, "item")} saved, ${reviewed.length} of them reviewed: ${results.slice(0, 3).map(r => titled(r)).join(", ")}${results.length > 3 ? " and more" : ""}.` : line(results[0]).slice(2), touched: next.size,
      reviewed: reviewed.flatMap(r => [r.id, ...(r.otherHalf ? [r.otherHalf] : [])]), reopened: items.filter(i => i.status === "new").map(i => i.id), joined, lenses: joined.length ? [WHAT] : [] });
    return new Map([...[...next].map(([id, v]) => ["annotations/" + id, v]), ...(joined.length ? [["lenses/" + WHAT, withJoined(stored.get("lenses/" + WHAT), lenses, joined)]] : [])]);
  });
  const reviewed = results.filter(r => r.reviewed).length;
  return answer([`Saved. ${count(reviewed, "item")} reviewed.${says}${newTags([...new Set(items.flatMap(i => i.tags))].filter(t => !whats.includes(t)), lenses, items.some(i => emails.has(i.id)) ? "email" : "line")}${savedAs(asked)}`, ...results.map(line)].join("\n") + undoSay(rec),
    { reviewed, items: results, joinedWhat: joined, change: rec.id });

  function titled(r){ return r.kind === "gap" ? "a difference between balances" : nameOf(itemOf(r.id)); }
  function line(r){
    if (r.kind === "gap") return `- The difference ${r.reviewed ? "is settled with that note" : "is back in the queue"}.`;
    const i = items.find(x => x.id === r.id), x = itemOf(r.id), tags = Object.entries(r.tags).map(([t, by]) => by === "guess" ? `${t} (a guess)` : t);
    if (r.otherHalf) return `- ${nameOf(x)}, ${day(x.posted)}, and ${nameOf(lines.get(r.otherHalf))}, ${day(lines.get(r.otherHalf).posted)}: one transfer, and both are reviewed.`;
    return `- ${nameOf(x)}, ${day(x.posted || x.date)}: ${i.not_other_half.length ? "not the same money as what was asked about; " : ""}${tags.length ? tags.join(", ") : "no tags"}${r.inPlaceOf ? `, in place of ${r.inPlaceOf.join(" and ")}` : ""}${r.reviewed ? "; reviewed" : i.status === "new" ? "; back in the queue" : ""}`
      + `${r.noteBefore ? `; its earlier note, “${r.noteBefore}”, is replaced` : ""}${r.kept.length ? `; left as it was for ${r.kept.join(", ")}, since a decision or a rule beats a guess` : ""}.`;
  }
}

// ---- rules ----

const WEEK = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

// An amount range as it is stored: its currency always said (SPEC.md §7). An account settles it, and so
// does having only one; else it is asked for, never assumed.
function amounts({ min, max, currency }, account, accounts){
  if (min === undefined && max === undefined) stop("An amount needs a least, a most or both.");
  if (min !== undefined && max !== undefined && min > max) stop("The first amount is more than the second.");
  const all = currenciesOf(accounts), code = currency?.toUpperCase(), own = account?.currency;
  if (own && code && code !== own) stop(`${flat(account.name)} is in ${own}, so an amount in ${code} would never fit it.`);
  const use = own || code || (all.length === 1 ? all[0] : stop(`Which currency is the amount in: ${all.join(" or ") || "there are no accounts yet"}?`));
  if (all.length && !all.includes(use)) stop(`No account is in ${use}. There is: ${all.join(", ")}.`);
  return { ...(min !== undefined && { min }), ...(max !== undefined && { max }), currency: use };
}
// What Claude said, as the engine's `when` (its shapes are at the top of engine.js).
function whenOf(said, on, accounts){
  const wrong = Object.keys(said).filter(k => (on === "email" ? ["merchant", "desc", "account", "card", "dir"] : ["from", "subject"]).includes(k));
  if (wrong.length) stop(`${wrong.join(" and ")} can't be asked of ${on === "email" ? "an email" : "a bank line"}, so it would never match.`);
  const when = {}, account = said.account ? oneAccount(accounts, said.account) : null;
  for (const k of ["merchant", "desc", "from", "subject"]) if (said[k]){
    const c = Object.fromEntries(Object.entries(said[k]).map(([op, t]) => [op, flat(t)]));
    if (!Object.values(c).length || Object.values(c).some(t => !t)) stop(`Say what ${k} is, starts with or contains.`);
    when[k] = c;
  }
  if (said.dir) when.dir = said.dir;
  if (said.cents) when.cents = amounts(said.cents, account, accounts);
  if (said.weekday) when.weekday = [...new Set(said.weekday.map(d => WEEK.indexOf(d)))].sort();
  if (said.days) when.days = said.days;
  if (account) when.account = account.id;
  if (said.card) when.card = flat(said.card);
  if (said.tag) when.tag = cleanTags([said.tag])[0];
  if (!Object.keys(when).length) stop("Say what it looks for: with nothing to look for it would never match.");
  return when;
}
const sortKeys = v => Array.isArray(v) ? v.map(sortKeys) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a < b ? -1 : 1).map(([k, x]) => [k, sortKeys(x)])) : v;
const print = v => JSON.stringify(sortKeys(v));

// Today's rules over history. Only what comes out different is written, and each is worked out again
// from what is stored at that moment, so a decision made meanwhile on the phone is never written over.
// Gives what was written: a Map from an item's id to { was, ann }.
async function runRules(rec, all, rules, lenses){
  const changed = rerun(all.items, all.annOf, rules, lenses).map(x => x.id), byId = new Map(all.items.map(i => [i.id, i])), wrote = new Map();
  for (const ids of chunks(changed)){
    let part;
    await rec.changeAll("annotations", ids, was => { part = rerun(ids.map(id => byId.get(id)), id => was.get(id), rules, lenses).map(({ id, ann }) => [id, { was: was.get(id), ann }]); return new Map(part.map(([id, x]) => [id, x.ann])); });
    for (const [id, x] of part) wrote.set(id, x);
  }
  return wrote;
}

export async function saveRule(store, { id, name, on, when, then, enabled, save }){
  const all = await everything(store), { accounts, rules, items, annOf } = all;
  let { lenses } = all, joined = [], says = "";
  const old = id ? rules.find(r => r.id === id) || stop(`There is no rule ${flat(id)}.`) : null;
  if (!old && (!when || !then)) stop("A new rule needs both: when it fits, and then what it does.");
  const about = on || old?.on || "line";
  const next = { ...(old || {}), on: about, when: when ? whenOf(when, about, accounts) : old.when, then: old?.then || {}, enabled: enabled ?? old?.enabled ?? true };
  if (old && about !== (old.on || "line") && !when) stop("A rule for the other kind of item needs its when said again.");
  if (then){
    if (then.what && about === "email") stop("What is for bank lines. An email is sorted by one tag: bill, renewal, receipt or confirmation.");
    const what = then.what ? cleanTags([then.what]) : [], tags = [...new Set([...cleanTags(then.tags), ...what])];
    ({ lenses, joined, says } = await joinWhat(lenses, what, async t => items.map(i => annOf(i.id)).filter(a => a && has(a.tags, t))));
    says += newTags(tags.filter(t => !what.includes(t)), lenses, about) + savedAs([...then.tags, ...(then.what ? [then.what] : [])]);
    noRivals(tags, lenses, about);
    if (then.expected && !(await store.load("expected", then.expected))) stop(`There is no expected item ${flat(then.expected)}.`);
    // A bill dealt with by a rule would never be seen, and seeing it is the point.
    next.then = { tags, review: then.review ?? !(about === "email" && tags.some(t => TOLD.includes(t))), ...(then.expected && { expected: then.expected }) };
  }
  if (!(next.then.tags || []).length && !next.then.review && !next.then.expected) stop("Say what it does: a tag, or mark it reviewed.");
  const words = inWords(next, accountName(accounts));
  const texts = ["merchant", "desc", "from", "subject"].flatMap(k => Object.values(next.when[k] || {}));
  next.name = flat(name) || (old && !when ? old.name : texts[0] || words.when);
  const twin = rules.find(r => r.id !== old?.id && (r.on || "line") === about && r.enabled !== false && print([r.when, r.then]) === print([next.when, next.then]));
  if (twin && next.enabled) stop(`There is already a rule that does exactly that: ${flat(twin.name)}, id ${twin.id}. Nothing was saved.`);

  const said = `When ${words.when}, ${words.then}.${next.enabled ? "" : " It is switched off."}`, fits = items.filter(i => (i.gmailId ? "email" : "line") === about && matches(next.when, i, annOf(i.id))).length;
  const { count: would, examples } = dryRun({ ...next, id: old?.id }, items, annOf, rules, lenses);
  const facts = { rule: old?.id || null, name: next.name, says: said, fits, wouldChange: would, saved: false };
  const kind = about === "email" ? "email" : "line";
  // A new rule only adds. One that is there replaces what it did, so that is said first and waits for a yes.
  if (save === false || old && !save) return answer(`${said} It fits ${count(fits, kind)} so far, and saving it would change ${count(would, kind)}.${suchAs(examples, items)}${says} ${old ? `This changes a rule that is there (${flat(old.name)}), so ask first, then call again with save. ` : ""}Nothing is saved yet.`, facts);

  const rec = store.record("save_rule"), order = old ? old.order : Math.max(0, ...rules.map(r => r.order || 0)) + 1;
  rec.about({ said: `${old ? "A rule was changed" : "A rule was made"}: ${said}`, joined, lenses: joined.length ? [WHAT] : [] });
  if (joined.length) await rec.change("lenses", WHAT, was => withJoined(was, lenses, joined));
  let rule = old?.id;
  if (old) await rec.change("rules", rule, was => was ? { ...was, ...next } : stop("That rule was deleted in the meantime. Nothing was saved."));
  else rule = await rec.create("rules", { ...next, order, from: { how: "session", at: Date.now() } });
  rec.about({ rules: [rule] });
  const after = [...rules.filter(r => r.id !== rule), { ...next, id: rule, order }], before = waitingIds(all);
  let wrote, settled, back;
  try {
    wrote = await runRules(rec, all, after, lenses);
    const now = waitingIds(anew(all, { rules: after, lenses, annOf: id => wrote.get(id)?.ann || annOf(id) }));
    settled = [...before].filter(x => !now.has(x)).length; back = [...now].filter(x => !before.has(x)).length;
    await rec.done({ touched: wrote.size, settled });
  }
  catch (e){ logger.error("rules run failed", { name: e?.name, code: e?.code }); stop(`The rule is saved, id ${rule}, but the older ${kind}s are not all brought up to date. Take it back with undo, change ${rec.id}, or call this again with that id and save to finish.`); }
  // Within a lens the later rule wins, so a new one can take over from an older one. That is said, and undo gives it back.
  const over = [...wrote.values()].filter(({ was, ann }) => Object.entries(was?.tags || {}).some(([t, by]) => String(by).startsWith("rule:") && by !== "rule:" + rule && !has(ann.tags, t))).length, more = wrote.size - settled - back;
  return answer(`Saved, id ${rule}. ${said} It settled ${settled ? count(settled, "waiting item") : "nothing that was waiting"}${back > 0 ? `, and ${count(back, "item is", "items are")} back in the queue` : ""}${more > 0 ? `; ${count(more, "older item")} changed too` : ""}.${over ? ` On ${count(over, "item")} it takes the place of another rule's tag.` : ""}${says}${undoSay(rec)}`,
    { ...facts, rule, settled, backInQueue: back, changed: wrote.size, tookOver: over, joinedWhat: joined, saved: true, change: rec.id });
}

// ---- lenses ----

const STATE = { trial: "on trial", kept: "kept", retired: "retired" };
export async function saveLens(store, { lens, name, tags, add, asked, state, keep, wins, save }){
  const all = await everything(store), { lenses, items, annOf, accounts } = all, old = named(lenses, lens);
  if (flat(lens).toLowerCase() === KIND.id || flat(name).toLowerCase() === KIND.id) stop("Kind is built in: its four tags decide the totals, and it can't be changed.");
  if (tags && add.length) stop("Give the whole list in tags, or only the new ones in add. Not both.");
  const next = { ...(old || { builtin: false, order: Math.max(0, ...lenses.map(l => l.order || 0)) + 1 }), name: flat(name) || (old ? old.name : flat(lens)),
    tags: tags ? cleanTags(tags) : [...new Set([...(old ? old.tags : []), ...cleanTags(add)])], state: state || (old ? old.state : "trial"), asked: asked ?? (old ? Boolean(old.asked) : false) };
  if (named(lenses.filter(l => l.id !== old?.id), next.name)) stop(`There is already a lens called ${next.name}.`);
  const kinds = next.tags.filter(t => KIND.tags.includes(t));
  if (kinds.length) stop(`${kinds.join(" and ")} ${kinds.length > 1 ? "belong" : "belongs"} to Kind, and to no other lens.`);

  // What it takes away from what is there: tags of its own, its name, its place in the lists, or a tag of another lens,
  // which moves. A tag two lenses already shared stays shared.
  const others = lenses.filter(l => l.id !== old?.id && l.state !== "retired"), inUse = next.state !== "retired", had = old && old.state !== "retired" ? old.tags : [];
  const fresh = inUse ? next.tags.filter(t => !had.includes(t)) : [], gone = old ? old.tags.filter(t => !next.tags.includes(t)) : [];
  const from = others.map(l => ({ lens: l, tags: l.tags.filter(t => fresh.includes(t)) })).filter(x => x.tags.length);
  const takes = [gone.length && `takes ${quoted(gone)} out of it`, old && next.name !== old.name && `gives ${flat(old.name)} another name`, old && old.state !== "retired" && !inUse && "retires it",
    ...from.map(x => `takes ${quoted(x.tags)} out of ${flat(x.lens.name)}`)].filter(Boolean);

  // Items already holding two of its tags are settled first: a lens never picks for the person.
  const both = inUse ? unsettled(next, items, annOf) : [], one = new Map(keep.map(k => [k.id, cleanTags([k.tag])[0]])), beats = new Set(wins.map(w => JSON.stringify(cleanTags([w.tag]).concat(cleanTags([w.over])))));
  const chosen = new Map(both.map(b => [b.id, one.get(b.id) ?? b.tags.find(t => b.tags.every(o => o === t || beats.has(JSON.stringify([t, o]))))]));
  const open = both.filter(b => !b.tags.includes(chosen.get(b.id))), pairs = clashes(next, open, annOf);
  const shares = others.filter(l => !from.some(x => x.lens === l) && l.tags.some(t => next.tags.includes(t))).map(l => flat(l.name));
  const said = `${next.name}, ${STATE[next.state]}${next.asked ? (next.state === "kept" ? ", asked in the queue" : ", to be asked in the queue once it is kept") : ""}: ${next.tags.join(", ") || "no tags yet"}.${shares.length ? ` It shares a tag with ${shares.join(" and ")}.` : ""}`;
  const names = savedAs([...(tags || []), ...add]), facts = { lens: old?.id || null, name: next.name, tags: next.tags, state: next.state, asked: next.asked, isNew: !old, takes, toSettle: open, clashes: pairs, saved: false };
  if (open.length){
    const shown = open.slice(0, 10).map(b => { const i = items.find(x => x.id === b.id); return `${say(describe(i.gmailId ? "email" : "line", i, annOf(i.id), accounts))}; choose: ${b.tags.join(" or ")}`; });
    return answer([`${said}${names} Not saved: ${count(open.length, "item has", "items have")} more than one of its tags. ${pairs.map(p => `${p.tags.join(" and ")} together on ${p.count}`).join("; ")}. An item keeps only one, so ask which wins; never choose. Send the answer for a pair in wins, or for one item in keep.`, ...shown, ...(open.length > 10 ? [`- and ${open.length - 10} more`] : [])].join("\n"), facts);
  }
  if (old && !both.length && !takes.length && ["tags", "state", "asked"].every(k => print(next[k]) === print(k === "asked" ? Boolean(old.asked) : old[k]))) return answer(`${said}${names} It is like that already. Nothing was changed.`, facts);
  const lose = both.length ? ` ${count(both.length, "item")} would lose the tag not kept.` : "";
  if (save === false || takes.length && !save) return answer(`${said}${names} ${old ? "This changes a lens that is there." : "This is a new lens."}${takes.length ? ` It ${takes.join(", and ")}. Ask first, then call again with save.` : ""}${lose} Nothing is saved yet.`, facts);

  const rec = store.record("save_lens"), id = old?.id, after = [...lenses.filter(l => l.id !== id), { ...next, id: id || "new" }];
  rec.about({ said: `${old ? "A lens was changed" : "A lens was made"}: ${said}${takes.length ? ` It ${takes.join(", and ")}.` : ""}`, touched: both.length, ...(id && { lenses: [id] }) });
  // The lens goes last: until its items are settled it isn't there.
  for (const ids of chunks(both.map(b => b.id))) await rec.changeAll("annotations", ids, was => new Map(ids.filter(x => was.has(x)).map(x => [x, addTag(was.get(x), chosen.get(x), after)])));
  if (from.length) await rec.changeAll("lenses", from.map(x => x.lens.id), was => new Map(from.map(({ lens: l, tags: ts }) => { const now = was.get(l.id) || l; return [l.id, { ...now, tags: now.tags.filter(t => !ts.includes(t)) }]; })));
  let saved = id;
  // Without a whole new list, what was added is added to the list as it is at that moment.
  if (id) await rec.change("lenses", id, was => was && !tags ? { ...next, tags: [...new Set([...was.tags, ...fresh])] } : next);
  else { saved = await rec.create("lenses", next); await rec.done({ lenses: [saved] }); }
  return answer(`Saved. ${said}${names}${takes.length ? ` It ${takes.join(", and ")}.` : ""}${both.length ? ` ${count(both.length, "item")} settled.` : ""}${undoSay(rec)}`, { ...facts, lens: saved, settled: both.length, saved: true, change: rec.id });
}

// ---- expected items ----

const EVERY = { week: "every week", month: "every month", quarter: "every three months", year: "every year" };
export async function saveExpected(store, { item, name, when, every, days, account, cents, active, save }){
  const [all, records] = await Promise.all([everything(store), store.list("expected")]), { accounts, lines, annOf } = all, old = named(records, item);
  if (!old && (!when || !every)) stop("A new expected item needs what its line looks like, and how often it comes.");
  const chosen = account ? oneAccount(accounts, account) : old?.account ? accounts.get(old.account) : null;
  const next = { ...(old || {}), name: flat(name) || (old ? old.name : flat(item)), when: when ? whenOf(when, "line", accounts) : old.when, every: every || old.every,
    days: days || old?.days || null, account: chosen ? chosen.id : "", cents: cents ? amounts(cents, chosen, accounts) : old?.cents || null, active: active ?? old?.active ?? true };
  if (next.cents && chosen && currencyIn(next.cents) !== chosen.currency) stop(`${flat(chosen.name)} is in ${chosen.currency}, so its amount has to be said again.`);
  if (named(records.filter(r => r.id !== old?.id), next.name)) stop(`There is already an expected item called ${next.name}.`);

  const fits = lines.filter(l => matchExpected(l, annOf(l.id), [{ ...next, id: "x", active: true }]).length).sort((a, b) => a.posted < b.posted ? 1 : -1), months = new Set(fits.map(l => l.posted.slice(0, 7))).size;
  const c = next.cents, amount = n => money(n, currencyIn(c), "short");
  const said = `${next.name}: ${EVERY[next.every]}${next.days ? `, on day ${next.days.from === next.days.to ? next.days.from : `${next.days.from} to ${next.days.to}`} of the month` : ""}${c ? `, ${c.min === undefined ? `at most ${amount(c.max)}` : c.max === undefined ? `at least ${amount(c.min)}` : c.min === c.max ? amount(c.min) : `${amount(c.min)} to ${amount(c.max)}`}` : ""}`
    + `${chosen ? `, on ${flat(chosen.name)}` : ""}, when ${inWords(next, accountName(accounts)).when}.${next.active ? "" : " It is switched off."}`;
  const facts = { expected: old?.id || null, name: next.name, says: said, fits: fits.length, months, latest: fits.slice(0, 3).map(l => ({ id: l.id, on: l.posted, cents: l.cents, currency: l.currency })), saved: false };
  const seen = fits.length ? `${count(fits.length, "line")} so far ${fits.length === 1 ? "looks" : "look"} like it, in ${count(months, "month")}: the latest ${fits.slice(0, 3).map(l => `${day(l.posted)}, ${money(Math.abs(l.cents), l.currency)}`).join("; ")}.` : "No line so far looks like it.";
  if (save === false || old && !save) return answer(`${said} ${seen} ${old ? "This changes one that is there, so ask first, then call again with save. " : ""}Nothing is saved yet.`, facts);
  const rec = store.record("save_expected");
  rec.about({ said: `${old ? "An expected item was changed" : "An expected item was made"}: ${said}` });
  let id = old?.id;
  if (id) await rec.change("expected", id, () => next); else id = await rec.create("expected", next);
  return answer(`Saved, id ${id}. ${said} ${seen} It is kept for later: nothing says yet when one is due or late.${undoSay(rec)}`, { ...facts, expected: id, saved: true, change: rec.id });
}
