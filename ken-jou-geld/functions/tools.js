// The connector's tools (SPEC.md §9): text first, and the same facts as structured data.
//
// Built here: queue, find, read_note, save_note, note_gap, close_session. A tool gets a store that
// can reach one person's corner and nothing else (store.js): no tool takes a uid or a path.
// Claude sorts tools into read-only and write by their flags, so READ and WRITE must stay true.

import * as logger from "firebase-functions/logger";
import { z } from "zod";
import { StoreError } from "./store.js";
import { count, day, dayOf, describe, flat, say } from "./words.js";

const READ = { readOnlyHint: true, openWorldHint: false };
// Adds or keeps: nothing a tool writes loses what was there before it.
const WRITE = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };

const PAGE = 200;            // documents asked for at a time when walking back through the days
const LOOK_BACK = 365;       // days a search goes back when it isn't told how far
const NOTE_MAX = 20000;      // characters in one note
const DOC_MAX = 900000;      // bytes: Firestore stops at 1 MiB, and a note carries its whole history

// A sentence for Claude to pass on. Anything else that goes wrong is logged and not described.
class Say extends Error {}
const stop = msg => { throw new Say(msg); };
const answer = (text, facts) => ({ content: [{ type: "text", text }], structuredContent: facts });

const KINDS = {
  line: { coll: "lines", date: "posted", text: l => [l.merchant, l.desc] },
  email: { coll: "emails", date: "date", text: e => [e.from, e.subject, e.snippet] }
};
const newer = kind => (a, b) => {
  const d = KINDS[kind].date;
  return a[d] < b[d] ? 1 : a[d] > b[d] ? -1 : (b.seq || 0) - (a.seq || 0);   // seq counts from the oldest in its day
};
const newest = (a, b) => a.on < b.on ? 1 : a.on > b.on ? -1 : 0;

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

const accountsOf = async store => new Map((await store.list("accounts")).map(a => [a.id, a]));

// ---- queue ----

const isNew = ann => !ann || ann.status === "new";
// An item with no annotation is new, and a database can't be asked for what isn't there. So: how
// many are done is counted, the rest are left, and the walk back stops once it has met them all.
// This leans on every annotation having its item, which is how the app writes them.
async function unreviewed(store, kind, limit){
  const done = status => store.count("annotations", [["of", "==", kind], ["status", "==", status]]);
  const [all, auto, reviewed] = await Promise.all([store.count(KINDS[kind].coll), done("auto"), done("reviewed")]);
  const left = Math.max(0, all - auto - reviewed), found = [];
  if (left) for await (const page of backwards(store, kind)){
    const anns = await store.loadMany("annotations", page.map(x => x.id));
    for (const item of page) if (isNew(anns.get(item.id))) found.push({ item, ann: anns.get(item.id) });
    if (found.length >= Math.min(limit, left)) break;
  }
  return { left, found: found.slice(0, limit) };
}

async function queue(store, { limit }){
  const [lines, emails, accounts] = await Promise.all([unreviewed(store, "line", limit), unreviewed(store, "email", limit), accountsOf(store)]);
  const items = [...lines.found.map(x => describe("line", x.item, x.ann, accounts)), ...emails.found.map(x => describe("email", x.item, x.ann, accounts))]
    .sort(newest).slice(0, limit);
  const left = lines.left + emails.left, facts = { left, lines: lines.left, emails: emails.left, items };
  const also = "Differences between balances are not counted here: the app's own queue shows those.";
  if (!items.length) return answer(`The queue is clear: no bank line or email is waiting. ${also}`, facts);
  return answer([`${count(left, "thing")} to look at: ${count(lines.left, "bank line")} and ${count(emails.left, "email")}. `
    + (items.length < left ? `The newest ${items.length}:` : "All of them, newest first:"), ...items.map(say), also].join("\n"), facts);
}

// ---- find ----

function pickAccounts(accounts, asked){
  const want = flat(asked).toLowerCase();
  const hits = [...accounts.values()].filter(a => a.id === asked || flat(a.name).toLowerCase().includes(want));
  if (!hits.length) stop(accounts.size ? `No account is called that. There is: ${[...accounts.values()].map(a => flat(a.name)).join(", ")}.` : "There are no accounts yet.");
  return new Set(hits.map(a => a.id));
}

async function find(store, { text, from, to, account, tag, limit }){
  if (from && to && from > to) stop("The first day is after the last one.");
  const accounts = await accountsOf(store), only = account ? pickAccounts(accounts, account) : null;
  const words = flat(text).toLowerCase(), label = flat(tag).toLowerCase();
  const kinds = only ? ["line"] : ["line", "email"];   // an email belongs to no account
  // Only something with a note has one to search, so those are asked for and nothing else is.
  const noted = words ? new Map((await store.list("annotations", { where: [["note", ">", ""]] })).map(a => [a.id, a.note])) : new Map();
  // With no tag to go by, a search has to walk back through the days: a year, unless told.
  const start = from || (label ? null : dayOf(Date.parse(to || dayOf(Date.now())) - LOOK_BACK * 86400000));
  const fits = kind => x => (!start || x[KINDS[kind].date] >= start) && (!to || x[KINDS[kind].date] <= to) && (!only || only.has(x.account))
    && (!words || [...KINDS[kind].text(x), noted.get(x.id)].some(t => flat(t).toLowerCase().includes(words)));

  const hits = [];
  if (label){
    const tagged = await store.list("annotations", { where: [[["tags", label], ">", ""]] });
    for (const kind of kinds){
      const items = await store.loadMany(KINDS[kind].coll, tagged.filter(a => a.of === kind).map(a => a.id));
      hits.push(...[...items.values()].filter(fits(kind)).sort(newer(kind)).map(item => ({ kind, item })));
    }
  } else for (const kind of kinds){
    const { date } = KINDS[kind], where = [[date, ">=", start], ...(to ? [[date, "<=", to]] : [])];
    let n = 0;
    for await (const page of backwards(store, kind, where)){
      const good = page.filter(fits(kind));
      hits.push(...good.map(item => ({ kind, item })));
      if ((n += good.length) > limit) break;   // one more than is shown is enough to say there are more
    }
  }
  const dateOf = x => x.item[KINDS[x.kind].date], shown = hits.sort((a, b) => newest({ on: dateOf(a) }, { on: dateOf(b) })).slice(0, limit);
  const anns = await store.loadMany("annotations", shown.map(x => x.item.id));
  const items = shown.map(x => describe(x.kind, x.item, anns.get(x.item.id), accounts)), more = hits.length > shown.length;
  const span = start || to ? ` ${start ? `from ${day(start)}` : "up to"}${to ? `${start ? " to" : ""} ${day(to)}` : " to now"}` : "";
  // Most lines take these two from their sign and carry no tag: engine.js works that out, not this.
  const kindly = ["spending", "income"].includes(label) ? ` Only lines where "${label}" was set by a person or a rule are found: the rest take it from the amount.` : "";
  const facts = { from: start, to: to || null, more, items };
  if (!items.length) return answer(`Nothing found${span}.${kindly}`, facts);
  return answer([`${more ? `The newest ${items.length}, and there are more` : `${count(items.length, "thing")} found`}${span}.${kindly}`, ...items.map(say)].join("\n"), facts);
}

// ---- the notes (SPEC.md §8) ----

// The three the knowledge base starts with. They exist once first written.
const STARTING = ["What matters now", "How things are treated", "Open questions"];
export const slugOf = title => flat(title).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 60).replace(/-+$/, "");
const notesOf = async store => (await store.list("knowledge")).sort((a, b) => flat(a.title) < flat(b.title) ? -1 : 1);
const sameNote = name => n => n.id === slugOf(name) || flat(n.title).toLowerCase() === flat(name).toLowerCase();
const changesOf = n => Array.isArray(n.changes) ? n.changes : [];

async function readNote(store, { note, earlier }){
  const notes = await notesOf(store);
  const missing = STARTING.filter(t => !notes.some(sameNote(t)));
  const list = [...notes.map(n => `- ${flat(n.title)}, last changed ${day(dayOf(n.updatedAt))}`), ...missing.map(t => `- ${t}, not written yet`)].join("\n");
  const titles = notes.map(n => ({ note: n.id, title: flat(n.title), updatedAt: n.updatedAt }));
  if (!note) return answer("The notes:\n" + list, { notes: titles, notWritten: missing });
  const n = notes.find(sameNote(note));
  if (!n) return answer(`There is no note called "${flat(note)}" yet. The notes:\n${list}`, { note: null, notes: titles, notWritten: missing });
  const past = changesOf(n).map(c => ({ at: c.at, why: flat(c.why), ...(earlier && { was: c.was }) })).reverse();
  return answer([`${flat(n.title)}, last changed ${day(dayOf(n.updatedAt))}.`, "", n.markdown || "(It is empty.)", "",
    past.length ? "Its changes, newest first:" : "It has not changed since it was written.",
    ...past.map(c => `- ${day(dayOf(c.at))}: ${c.why || "no reason given"}${earlier ? `. Before that it said:\n${c.was || "(nothing)"}` : ""}`)].join("\n"),
    { note: n.id, title: flat(n.title), markdown: n.markdown, updatedAt: n.updatedAt, changes: past });
}

async function saveNote(store, { note, markdown, why }){
  const known = (await notesOf(store)).find(sameNote(note)), id = known ? known.id : slugOf(note), at = Date.now();
  if (!id) stop("A note needs a name with letters in it.");
  const title = known ? known.title : STARTING.find(t => slugOf(t) === id) || flat(note);
  let was = null;
  const wrote = await store.change("knowledge", id, old => {
    was = old;
    if (old && old.markdown === markdown) return null;
    // Every change is dated and kept, the first writing included: it replaced nothing.
    const next = { ...old, title: old ? old.title : title, markdown, updatedAt: at, changes: [...(old ? changesOf(old) : []), { at, why: flat(why), was: old ? old.markdown ?? "" : "" }] };
    if (Buffer.byteLength(JSON.stringify(next)) > DOC_MAX) stop("That note has so much history that it no longer fits. Nothing was saved. Start a new note, and note this as a gap in the tool.");
    return next;
  });
  if (!wrote) return answer(`${flat(title)} already says exactly that. Nothing was changed.`, { note: id, saved: false });
  return answer(was ? `Saved ${flat(was.title)}. What it said before is kept.` : `Saved a new note, ${flat(title)}.`, { note: id, title: flat(title), saved: true, isNew: !was, updatedAt: at });
}

// ---- the tool's own gaps, and the end of a session ----

// A gap is copied into a public repository as it stands, so a figure is caught here. A name or a
// merchant can't be recognised: the description asks, and whoever copies it reads it.
const FIGURE = /\d{3,}|\d[.,\s]\d|(?:\bR|[£$€])\s?\d/;
async function noteGap(store, { missing, asked, kind }){
  if (FIGURE.test(missing) || FIGURE.test(asked)) stop("That has a figure in it, and a gap must be in general words: no amounts, merchants or names. Nothing was saved. Say it again without the figure.");
  const gap = { at: Date.now(), asked: flat(asked), missing: flat(missing), kind, state: "open", version: "" };
  const id = await store.create("gaps", gap);
  return answer(`Noted as a gap in the ${kind === "tool" ? "tool" : kind === "feed" ? "feeds" : "data"}: ${gap.missing}`, { gap: id, ...gap });
}

async function closeSession(store, { reviewed, learned, reflection, rules, notes, gaps }){
  const known = notes.length ? await notesOf(store) : [], slugs = notes.map(n => known.find(sameNote(n))?.id);
  const [haveRules, haveGaps] = await Promise.all([store.loadMany("rules", rules), store.loadMany("gaps", gaps)]);
  const unknown = [...notes.filter((_, i) => !slugs[i]).map(n => `note "${flat(n)}"`), ...rules.filter(r => !haveRules.has(r)).map(r => `rule "${flat(r)}"`),
    ...gaps.filter(g => !haveGaps.has(g)).map(g => `gap "${flat(g)}"`)];
  if (unknown.length) stop(`Not closed: there is no ${unknown.join(", no ")}. Use the ids the other tools gave.`);
  const entry = { at: Date.now(), reviewed, rules: [...new Set(rules)], notes: [...new Set(slugs)], gaps: [...new Set(gaps)], learned: flat(learned), reflection: flat(reflection) };
  const id = await store.create("sessions", entry);
  return answer(`Session closed: ${count(reviewed, "item")} reviewed, ${count(entry.rules.length, "rule")}, ${count(entry.notes.length, "note")} and ${count(entry.gaps.length, "gap")} recorded. Learned: ${entry.learned}`, { session: id, ...entry });
}

// ---- the list Claude sees ----

const limit = (most, usual) => z.number().int().min(1).max(most).default(usual).describe(`How many to give, ${usual} unless asked`);
const date = what => z.iso.date().optional().describe(`${what}, as YYYY-MM-DD`);
const ids = what => z.array(z.string().min(1).max(200)).max(200).default([]).describe(what);

export function addTools(server, store){
  // Every tool opens with the spoken name. strictObject: a field that isn't listed, a uid say, is refused.
  const add = (name, title, annotations, description, shape, run) => server.registerTool(name,
    { title, description: "My Money: " + description, inputSchema: z.strictObject(shape), annotations: { title, ...annotations } },
    async input => {
      try { return await run(store, input); }
      catch (e){
        const ours = e instanceof Say || e instanceof StoreError;
        // Never the message: Firestore's can carry a path, and a path carries a uid.
        if (!ours) logger.error("tool failed", { tool: name, name: e?.name, code: e?.code });
        return { isError: true, content: [{ type: "text", text: ours ? e.message : "Something went wrong on My Money's side. Try once more, and say so if it fails again." }] };
      }
    });

  add("queue", "The queue", READ,
    "the bank lines and emails still waiting to be reviewed, newest first, with how many are left. Does not include differences between balances, which only the app shows for now.",
    { limit: limit(50, 10) }, queue);

  add("find", "Find lines and emails", READ,
    "look up bank lines and emails by any mix of words, days, account and tag, newest first. It lists items and does not add them up. Without a first day or a tag it looks back one year, and says so.",
    { text: z.string().trim().min(1).max(200).optional().describe("Words in the merchant, the bank's text, the note, or an email's sender, subject or snippet"),
      from: date("The first day"), to: date("The last day"),
      account: z.string().trim().min(1).max(100).optional().describe("Part of the account's name, such as its last four digits"),
      tag: z.string().trim().min(1).max(30).optional().describe("One tag, exactly"),
      limit: limit(100, 20) }, find);

  add("read_note", "Read a note", READ,
    "read one of the person's notes, such as What matters now, How things are treated or Open questions, with when and why it changed. With no name it lists the notes.",
    { note: z.string().trim().min(1).max(100).optional().describe("The note's name"),
      earlier: z.boolean().default(false).describe("Also give the full text each change replaced") }, readNote);

  add("save_note", "Save a note", { ...WRITE, idempotentHint: true },
    "write a note, or change one. Give the whole new text: it replaces the old, which is kept with the date and the reason. Read the note first, read the change back in words, and save only after a yes.",
    { note: z.string().trim().min(1).max(100).describe("The note's name; a name that isn't there yet makes a new note"),
      markdown: z.string().trim().min(1).max(NOTE_MAX).describe("The whole text as it should now read"),
      why: z.string().trim().min(1).max(500).describe("Why it changed, in a sentence") }, saveNote);

  add("note_gap", "Note a gap in the tool", WRITE,
    "record something the person asked for that this tool could not do. It is copied to a public place, so use general words only: no figures, merchants, names or anything else personal.",
    { missing: z.string().trim().min(1).max(500).describe("What is missing, in general words"),
      asked: z.string().trim().min(1).max(500).describe("What was being asked for, in general words"),
      kind: z.enum(["data", "feed", "tool"]).describe("data: a field that isn't kept; feed: a source that isn't there; tool: a question or action no tool covers") }, noteGap);

  add("close_session", "Close the session", WRITE,
    "leave the record of this session: how much was reviewed, what changed and what was learned. Call it once, at the end, after the learnings were read back.",
    { reviewed: z.number().int().min(0).max(100000).describe("How many items were reviewed in this session"),
      learned: z.string().trim().min(1).max(1000).describe("One line on what was learned"),
      reflection: z.string().trim().max(2000).default("").describe("The answer to the weekly reflection question, when there was one"),
      rules: ids("Ids of the rules made or changed"), notes: ids("Names of the notes changed"), gaps: ids("Ids of the gaps noted") }, closeSession);

  // ---- NOT BUILT YET: the tools that need engine.js (PLAN.md, Session 3) ----
  //
  //   Read:  briefing, summarise
  //   Write: review, save_rule, save_lens, save_expected
  //
  // They go here, on `import { … } from "./engine.js"`: a copy of ken-jou-geld/engine.js made just
  // before a deploy (README.md, Before a deploy) and never committed. With it, also:
  //   - `queue` gives each item its question (`question`, with the lenses read through `withStarters`)
  //     and the differences between balances (`gaps`, `gapId`), and drops the sentence about them;
  //   - `find` answers for a kind taken from the sign (`kindOf`), and drops that caveat;
  //   - words.js drops its `money` for the engine's, and lines go in through `withCurrency`.
  // Each new collection written is added to WRITABLE in store.js, with its cases.
}
