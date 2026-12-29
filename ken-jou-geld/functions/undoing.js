// What a session changed, and taking it back: undo and changes (SPEC.md §9). What is put back, and what may never be
// written over, is store.js's (takeBack); here is what "that" means, and what happens to what came after the change.

import { matches, rerun, touchedBy } from "./engine.js";
import { SITTING, answer, everything, stop } from "./common.js";
import { clock, count, flat } from "./words.js";

const LOOK = 50;   // changes looked back over for the last one that still stands

export async function undo(store, { change }){
  const recent = await store.list("undo", { orderBy: "at", limit: LOOK }), head = change ? await store.load("undo", change) : recent.find(h => !h.undone);
  if (!head?.tool) stop(change ? "There is no change with that id. The changes tool lists them." : "There is nothing to take back.");
  const said = head.said || "a change that broke off half way", facts = { change: head.id, at: head.at, was: said, undone: false };
  if (head.undone) return answer(`That was taken back already, on ${clock(head.undone)}: ${said}`, { ...facts, undone: true });
  // "That" is something just said. After a pause it could be anything, so it is named and asked about.
  if (!change && Date.now() - head.at > SITTING) return answer(`Nothing is taken back yet. The last change was on ${clock(head.at)}: ${said} Ask whether that is the one, then call undo with change ${head.id}.`, facts);

  // Both go on living after the change: a rule has met items that came later, and a tag it put in What may be on others.
  const rule = head.rules.length ? await sinceTheRule(store, head) : null, used = new Set();
  if (head.joined.length){
    const own = new Set((await partsOf(store, head)).filter(k => k.coll === "annotations").map(k => k.id));
    for (const t of head.joined) if ((await store.list("annotations", { where: [[["tags", t], ">", ""]] })).some(a => !own.has(a.id))) used.add(t);
  }
  const mend = (coll, id, now) => coll === "annotations" ? rule?.mend(id, now) ?? null
    // The lens has been changed since: only what this change put in it comes out, and not if something else needs it.
    : coll === "lenses" && now && head.joined.length ? { ...now, tags: now.tags.filter(t => !head.joined.includes(t) || used.has(t)) } : null;
  const { state, restored, left, blocked } = await store.takeBack(head.id, mend, rule?.late);
  if (state === "already") return answer(`That was taken back already: ${said}`, { ...facts, undone: true });
  if (state === "blocked"){
    const what = { rules: "rule", lenses: "lens", expected: "expected item", knowledge: "note", gaps: "gap" }, later = recent.filter(h => !h.undone && h.at > head.at);
    return answer([`Not taken back: the ${[...new Set(blocked.map(b => what[b.coll] || "record"))].join(" and the ")} has been changed since, and that would be lost.${later.length ? " Take back the later change first:" : " It was changed in the app."}`, ...later.map(sayChange)].join("\n"), { ...facts, blocked });
  }
  const loose = [...used].filter(t => head.joined.includes(t));
  return answer(`Taken back: ${said}${restored ? ` ${count(restored, "item is", "items are")} as before.` : ""}${left ? ` ${count(left, "item has", "items have")} been changed since, so ${left === 1 ? "it was" : "they were"} left alone.` : ""}${loose.length ? ` The tag ${loose.join(" and ")} is still on other items: check which lens it is in.` : ""}`,
    { ...facts, undone: true, restored, left });
}
const partsOf = async (store, head) => (await store.list("undo", { where: [["change", "==", head.id]] })).flatMap(p => p.items);

// What a rule did after it was saved, to lines and emails that came later or were changed since: they are put through the
// rules as they will be without it, so nothing of it is left and what the person decided stays.
async function sinceTheRule(store, head){
  const [all, parts] = await Promise.all([everything(store), partsOf(store, head)]), was = new Map(parts.filter(k => k.coll === "rules").map(k => [k.id, k.was]));
  const rules = [...all.rules.filter(r => !was.has(r.id)), ...[...was].flatMap(([id, r]) => r ? [{ ...r, id }] : [])], byId = new Map(all.items.map(i => [i.id, i]));
  const late = all.items.filter(i => head.rules.some(id => touchedBy(id, all.annOf(i.id))) || i.seenAt > head.at && [...was.values()].some(r => r && matches(r.when, i, all.annOf(i.id)))).map(i => i.id);
  return { late, mend: (id, now) => byId.has(id) ? rerun([byId.get(id)], () => now || undefined, rules, all.lenses)[0]?.ann ?? null : null };
}

const sayChange = h => `- ${clock(h.at)}: ${flat(h.said) || "a change that broke off half way"}${h.undone ? " Taken back." : ""} Id ${h.id}`;
export async function changes(store, { limit }){
  const rows = await store.list("undo", { orderBy: "at", limit: limit + 1 }), shown = rows.slice(0, limit);
  const facts = { more: rows.length > limit, changes: shown.map(h => ({ change: h.id, at: h.at, tool: h.tool, said: h.said, touched: h.touched, undone: h.undone || null })) };
  return shown.length ? answer([`${facts.more ? `The last ${shown.length} changes` : count(shown.length, "change")}, newest first:`, ...shown.map(sayChange)].join("\n"), facts) : answer("Nothing has been changed through My Money yet, or not since changes have been kept.", facts);
}
