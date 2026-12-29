// The notes, the tool's own gaps and the end of a session (SPEC.md §8).

import { answer, stop } from "./common.js";
import { count, day, dayOf, flat } from "./words.js";

const NOTE_CHANGES = 20, NOTE_EARLIER = 5;   // changes given at a time: with their text, fewer
// The three the knowledge base starts with. They exist once first written.
const STARTING = ["What matters now", "How things are treated", "Open questions"];
export const slugOf = title => flat(title).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 60).replace(/-+$/, "");
export const notesOf = async store => (await store.list("knowledge")).sort((a, b) => flat(a.title) < flat(b.title) ? -1 : 1);
const sameNote = name => n => n.id === slugOf(name) || flat(n.title).toLowerCase() === flat(name).toLowerCase();
export const starting = notes => STARTING.filter(t => !notes.some(sameNote(t)));

export async function readNote(store, { note, earlier, before }){
  const notes = await notesOf(store), missing = starting(notes);
  const list = [...notes.map(n => `- ${flat(n.title)}, last changed ${day(dayOf(n.updatedAt))}`), ...missing.map(t => `- ${t}, not written yet`)].join("\n");
  const titles = notes.map(n => ({ note: n.id, title: flat(n.title), updatedAt: n.updatedAt }));
  if (!note) return answer("The notes:\n" + list, { notes: titles, notWritten: missing });
  const n = notes.find(sameNote(note));
  if (!n) return answer(`There is no note called "${flat(note)}" yet. The notes:\n${list}`, { note: null, notes: titles, notWritten: missing });
  const [rows, all] = await Promise.all([store.changes(n.id, { limit: earlier ? NOTE_EARLIER : NOTE_CHANGES, before }), store.countChanges(n.id)]);
  const past = rows.map(c => ({ at: c.at, why: flat(c.why), ...(earlier && { was: c.was }) })), hidden = all - past.length;
  return answer([`${flat(n.title)}, last changed ${day(dayOf(n.updatedAt))}.`, "", n.markdown || "(It is empty.)", "",
    past.length ? `Its changes, newest first${hidden > 0 ? ` (${past.length} of ${all}; for older ones ask with before: ${past.at(-1).at})` : ""}:` : "No change to show.",
    ...past.map(c => `- ${day(dayOf(c.at))}: ${c.why || "no reason given"}${earlier ? `. Before that it said:\n${c.was || "(nothing)"}` : ""}`)].join("\n"),
    { note: n.id, title: flat(n.title), markdown: n.markdown, updatedAt: n.updatedAt, changes: past, allChanges: all });
}

export async function saveNote(store, { note, markdown, why }){
  const known = (await notesOf(store)).find(sameNote(note)), id = known ? known.id : slugOf(note);
  if (!id) stop("A note needs a name with letters in it.");
  const title = known ? known.title : STARTING.find(t => slugOf(t) === id) || flat(note);
  let was = null, at = 0;
  // The store keeps what it replaces, the first writing included: that replaced nothing. Two changes
  // never share a time, so their order is never in doubt.
  const wrote = await store.keepNote(id, old => {
    was = old; at = Math.max(Date.now(), ((old && old.updatedAt) || 0) + 1);
    return old && old.markdown === markdown ? null : { title: old ? old.title : title, markdown, why: flat(why), at };
  });
  if (!wrote) return answer(`${flat(title)} already says exactly that. Nothing was changed.`, { note: id, saved: false });
  return answer(was ? `Saved ${flat(was.title)}. What it said before is kept.` : `Saved a new note, ${flat(title)}.`, { note: id, title: flat(title), saved: true, isNew: !was, updatedAt: at });
}

// A gap is copied into a public repository as it stands, so a figure is caught here. A name or a
// merchant can't be recognised: the description asks, and whoever copies it reads it.
const FIGURE = /\d{3,}|\d[.,\s]\d|(?:\bR|[£$€])\s?\d/;
export async function noteGap(store, { missing, asked, kind }){
  if (FIGURE.test(missing) || FIGURE.test(asked)) stop("That has a figure in it, and a gap must be in general words: no amounts, merchants or names. Nothing was saved. Say it again without the figure.");
  const gap = { at: Date.now(), asked: flat(asked), missing: flat(missing), kind, state: "open", version: "" };
  const id = await store.create("gaps", gap);
  return answer(`Noted as a gap in the ${kind === "tool" ? "tool" : kind === "feed" ? "feeds" : "data"}: ${gap.missing}`, { gap: id, ...gap });
}

export async function closeSession(store, { reviewed, learned, reflection, rules, notes, gaps }){
  const known = notes.length ? await notesOf(store) : [], slugs = notes.map(n => known.find(sameNote(n))?.id);
  const [haveRules, haveGaps] = await Promise.all([store.loadMany("rules", rules), store.loadMany("gaps", gaps)]);
  const unknown = [...notes.filter((_, i) => !slugs[i]).map(n => `note "${flat(n)}"`), ...rules.filter(r => !haveRules.has(r)).map(r => `rule "${flat(r)}"`),
    ...gaps.filter(g => !haveGaps.has(g)).map(g => `gap "${flat(g)}"`)];
  if (unknown.length) stop(`Not closed: there is no ${unknown.join(", no ")}. Use the ids the other tools gave.`);
  const entry = { at: Date.now(), reviewed, rules: [...new Set(rules)], notes: [...new Set(slugs)], gaps: [...new Set(gaps)], learned: flat(learned), reflection: flat(reflection) };
  const id = await store.create("sessions", entry);
  return answer(`Session closed: ${count(reviewed, "item")} reviewed, ${count(entry.rules.length, "rule")}, ${count(entry.notes.length, "note")} and ${count(entry.gaps.length, "gap")} recorded. Learned: ${entry.learned}`, { session: id, ...entry });
}
