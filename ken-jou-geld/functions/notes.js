// The notes, the tool's own gaps and the end of a session (SPEC.md §8).

import { SITTING, answer, stop, undoSay } from "./common.js";
import { clock, count, day, dayOf, flat } from "./words.js";

export const NOTE_MAX = 20000;                // characters in one note

const NOTE_CHANGES = 20, NOTE_EARLIER = 5;   // changes given at a time: with their text, fewer
// The three the knowledge base starts with. They exist once first written.
const STARTING = ["What matters now", "How things are treated", "Open questions"];
export const slugOf = title => flat(title).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 60).replace(/-+$/, "");
export const notesOf = async store => (await store.list("knowledge")).sort((a, b) => flat(a.title) < flat(b.title) ? -1 : 1);
const sameNote = name => n => n.id === slugOf(name) || flat(n.title).toLowerCase() === flat(name).toLowerCase();
// A first writing that was taken back leaves a note with nothing in it, for the sake of its past: it counts as not written.
export const written = notes => notes.filter(n => n.markdown);
export const starting = notes => STARTING.filter(t => !written(notes).some(sameNote(t)));

export async function readNote(store, { note, earlier, before }){
  const notes = await notesOf(store), missing = starting(notes);
  const list = [...written(notes).map(n => `- ${flat(n.title)}, last changed ${day(dayOf(n.updatedAt))}`), ...missing.map(t => `- ${t}, not written yet`)].join("\n");
  const titles = written(notes).map(n => ({ note: n.id, title: flat(n.title), updatedAt: n.updatedAt }));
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

// Does `text` still say every line `had` did, in the same order? Then it only adds.
function keepsAll(had, text){
  const left = text.split("\n").map(flat);
  return had.split("\n").map(flat).filter(Boolean).every(l => { const at = left.indexOf(l); left.splice(0, at + 1); return at >= 0; });
}
// A line at the end, as a point where the note ends in points.
function withLine(had, line){
  const text = had.trimEnd(), last = text.split("\n").at(-1), point = /^\s*([-*]) /.exec(last);
  if (text.split("\n").some(l => flat(l).replace(/^[-*] /, "") === flat(line).replace(/^[-*] /, ""))) return had;
  return text ? `${text}\n${point && !/^[-*] /.test(line) ? `${point[1]} ` : ""}${line}` : line;
}

export async function saveNote(store, { note, add, markdown, why, save }){
  if (Boolean(add) === Boolean(markdown)) stop("Give the line to add, or the whole new text. One of the two.");
  const known = (await notesOf(store)).find(sameNote(note)), id = known ? known.id : slugOf(note);
  if (!id) stop("A note needs a name with letters in it.");
  const title = known ? known.title : STARTING.find(t => slugOf(t) === id) || flat(note), rec = store.record("save_note");
  rec.about({ said: add ? `Added to the note ${flat(title)}: “${flat(add)}”.` : `The note ${flat(title)} was ${known ? "changed" : "written"}: ${flat(why)}`, notes: [id] });
  let was = null, at = 0, no = "";
  // The store keeps what it replaces, the first writing included: that replaced nothing. Two changes
  // never share a time, so their order is never in doubt.
  const wrote = await rec.keepNote(id, old => {
    const had = old?.markdown || "", text = add ? withLine(had, add) : markdown;
    was = old; at = Math.max(Date.now(), ((old && old.updatedAt) || 0) + 1);
    no = had === text ? "same" : text.length > NOTE_MAX ? "long" : !keepsAll(had, text) && !save ? "ask" : "";
    return no ? null : { title: old ? old.title : title, markdown: text, why: flat(why), at };
  });
  if (no === "long") stop(`That would make the note longer than ${NOTE_MAX} characters. Shorten it with the person first. Nothing was saved.`);
  if (no === "ask") return answer(`That takes out or rewords something ${flat(title)} says now. Read the change back and ask first, then call again with save. To add a line and leave the rest, use add. Nothing is saved yet.`, { note: id, saved: false, replaces: true });
  if (!wrote) return answer(`${flat(title)} already says exactly that. Nothing was changed.`, { note: id, saved: false });
  const isNew = !was?.markdown;
  return answer(`${add ? `Added to ${flat(title)}: “${flat(add)}”.` : isNew ? `Saved a new note, ${flat(title)}.` : `Saved ${flat(title)}. What it said before is kept.`}${undoSay(rec)}`, { note: id, title: flat(title), saved: true, isNew, updatedAt: at, change: rec.id });
}

// A gap is read later by a build session, whose repository can be public, so a figure is caught here. A name or a
// merchant can't be recognised: the description asks, and whoever copies it reads it.
const FIGURE = /\d{3,}|\d[.,\s]\d|(?:\bR|[£$€])\s?\d/;
export async function noteGap(store, { missing, asked, kind }){
  if (FIGURE.test(missing) || FIGURE.test(asked)) stop("That has a figure in it, and a gap must be in general words: no amounts, merchants or names. Nothing was saved. Say it again without the figure.");
  // Enough to open an issue from: what, in whose words, when, and a place for the issue's number once it has one.
  const gap = { at: Date.now(), asked: flat(asked), missing: flat(missing), kind, who: store.who, state: "open", version: "", issue: "" };
  const rec = store.record("note_gap");
  rec.about({ said: `A gap was noted: ${gap.missing}` });
  const id = await rec.create("gaps", gap);
  await rec.done({ gaps: [id] });
  return answer(`Noted as a gap in the ${WHERE[kind]}, id ${id}: ${gap.missing}${undoSay(rec)}`, { gap: id, missing: gap.missing, kind, state: gap.state, change: rec.id });
}

const WHERE = { tool: "tool", feed: "feeds", data: "data" };
export const isOpen = g => g.state !== "shipped";
export async function gaps(store, { show }){
  const all = (await store.list("gaps")).sort((a, b) => b.at - a.at || (a.id < b.id ? -1 : 1)), open = all.filter(isOpen), rows = show === "all" ? all : show === "settled" ? all.filter(g => !isOpen(g)) : open;
  const facts = { open: open.length, settled: all.length - open.length, gaps: rows.map(({ id, at, kind, missing, asked, state, version = "", issue = "" }) => ({ gap: id, at, kind, missing: flat(missing), asked: flat(asked), state, version, issue })) };
  const state = g => !isOpen(g) ? `settled${g.version ? ` in ${flat(g.version)}` : ""}` : g.state === "planned" ? "planned" : "open";
  return answer([`${count(open.length, "gap")} open, ${facts.settled} settled.${rows.length ? "" : " None to show."}`,
    ...rows.map(g => `- ${day(dayOf(g.at))}, ${WHERE[g.kind] || "tool"}, ${state(g)}: ${flat(g.missing)} Asked for: ${flat(g.asked)}${g.issue ? ` Issue ${flat(g.issue)}.` : ""} Id ${g.id}`)].join("\n"), facts);
}

// The record of a session. What it did is counted from the changes themselves, so nothing noted late is missed and nobody
// has to remember an id. It began with the first change since the last record that no long pause cuts off. Saved again
// within one sitting, it is the same record: counted afresh, with anything newly learned added to it.
export async function closeSession(store, { learned, reflection }){
  const now = Date.now(), [last] = await store.list("sessions", { orderBy: "at", limit: 1 }), again = last && Number.isFinite(last.began) && now - last.at < SITTING ? last : null;
  if (!again && !flat(learned)) stop("Say in a line what was learned, or that nothing was. Nothing was saved.");
  const since = await store.list("undo", { where: [["at", ">", again ? again.began - 1 : last?.at ?? 0]], orderBy: "at" });
  const pause = again ? -1 : since.findIndex((h, i) => (i ? since[i - 1].at : now) - h.at > SITTING), own = pause < 0 ? since : since.slice(0, pause);
  const began = again ? again.began : own.at(-1)?.at ?? now, stood = own.filter(h => !h.undone).reverse(), all = k => [...new Set(stood.flatMap(h => h[k]))];
  // One put back in the queue wasn't reviewed after all.
  const reviewed = new Set(stood.reduce((ids, h) => [...ids.filter(id => !h.reopened.includes(id)), ...h.reviewed], []));
  const facts = { at: now, began, reviewed: reviewed.size, settled: stood.reduce((n, h) => n + h.settled, 0), rules: all("rules"), lenses: all("lenses"), notes: all("notes"), gaps: all("gaps") };
  let entry;
  const id = await store.keepSession(again?.id ?? null, was => {
    const had = flat(was?.learned), more = flat(learned);
    return entry = { ...facts, learned: !more || had.includes(more) ? had : [had, more].filter(Boolean).join(" "), reflection: flat(reflection) || flat(was?.reflection) };
  });
  return answer(`${again ? "The same session is saved again" : "Session saved"}, from ${clock(began)}: ${count(entry.reviewed, "item")} reviewed one by one, ${count(entry.settled, "more", "more")} settled by new rules; ${count(entry.rules.length, "rule")}, ${count(entry.lenses.length, "lens", "lenses")}, ${count(entry.notes.length, "note")} and ${count(entry.gaps.length, "gap")} made or changed. Learned: ${entry.learned}\nIf the session goes on, save it again at the end: it stays one record.`, { session: id, again: Boolean(again), ...entry });
}
