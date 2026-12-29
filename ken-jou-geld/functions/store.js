// The only way to the data (SPEC.md §9 and §10).
//
// The Admin SDK walks past the security rules, so THIS FILE IS THE WHOLE ACCESS CONTROL. Nothing
// else in the folder may import from firebase-admin/firestore or be handed the database, apart
// from index.js and connector.js, which only pass it here.
//
//   const store = storeFor(db, uid);             // uid: from the token's map, never from a tool
//   await store.load(coll, id)                   // { id, ...fields } or null
//   await store.loadMany(coll, ids)              // Map of id -> the same, missing ones left out
//   await store.list(coll, { where, orderBy, desc, limit, after })
//                                                // after: the last row of the page before
//   await store.count(coll, where)               // counted by the database, not read
//   await store.create(coll, data)               // a new document; its id comes back
//   await store.change(coll, id, was => next)    // the whole document, in a transaction; null: leave it
//   await store.changeAll(coll, ids, was => next)   // several at once, all or none: a Map in, a Map out
//   await store.keepNote(id, was => ({ title, markdown, why, at }))   // a note, and what it said before
//   await store.changes(note, { limit, before }) // a note's changes, newest first
//   await store.countChanges(note)
//
//   const inbox = inboxFor(db, uid);             // the email feed's door (emails.js), and all it opens
//   await inbox.add([{ id, email, balance }], route, at)   // what isn't here yet; one that is stays as it is, and is
//                                                // counted on the feed under this route. How many were added
//   await inbox.beat(at, { via, reached, error })   // the feed was heard from: by the script or in a chat, how far
//                                                // the mail is in, or what went wrong
//   await inbox.looked(upTo)                     // the morning's check has been over the mail up to then
//   await inbox.heard()                          // { via, lastOk, reached, checked }, or null when it never was
//   await inbox.filter((accounts, rules) => …)   // what to look for, from what the person has settled
//
// What it holds to, whatever a tool asks:
//   - Every path is sidequests/ken-jou-geld/users/<uid>/<one known collection>/<one id>. An id with
//     a slash in it would climb out, so an id is checked and never cleaned.
//   - There is no delete, and none can be smuggled in: only plain data is written, so no
//     FieldValue gets through, and a document can't be emptied.
//   - What the bank or an email said is never written. Nor is anything not on WRITABLE.
//   - A note changes only through keepNote, which stores the text it replaced in the same
//     transaction, so no tool can lose what a note said. A change, once there, is never written again.
//   - The two doors share nothing but the corner. storeFor can't write an email; inboxFor can write one
//     that is new, the balance under the same id, and feeds/gmail, and hands no document back. The script's
//     function is given inboxFor alone. The connector has both, and only fetching.js is handed the inbox.

import { randomUUID } from "node:crypto";
import { FieldPath, FieldValue } from "firebase-admin/firestore";

// Written once, by the app. `uploads` is not refused by the rules, but it is evidence all the same.
export const RAW = Object.freeze(["lines", "balances", "emails", "uploads"]);
const REST = ["accounts", "annotations", "lenses", "rules", "expected", "knowledge", "sessions", "gaps", "feeds"];
const KNOWN = new Set([...RAW, ...REST]);

// Only what a tool here writes today, each with its case in connector-check.mjs: `review` and the
// rules write annotations; save_rule, save_lens and save_expected their own; save_note, knowledge.
export const WRITABLE = Object.freeze(["annotations", "rules", "lenses", "expected", "knowledge", "sessions", "gaps"]);
export const AT_ONCE = 200;   // documents in one changeAll

export class StoreError extends Error {}
const refuse = msg => { throw new StoreError(msg); };

// One part of a path, as Firestore allows it. Used for the uid too.
export const isSegment = s => typeof s === "string" && s.length > 0 && Buffer.byteLength(s) <= 1500
  && !s.includes("/") && s !== "." && s !== ".." && !/^__.*__$/s.test(s);

function needPlain(v){
  if (v === null || typeof v === "string" || typeof v === "boolean" || (typeof v === "number" && Number.isFinite(v))) return;
  if (Array.isArray(v)) return v.forEach(needPlain);
  if (typeof v === "object" && Object.getPrototypeOf(v) === Object.prototype) return Object.values(v).forEach(needPlain);
  refuse("Only plain data can be stored.");
}

// One person's corner. Every path in this file starts here.
function cornerOf(db, uid){
  if (!isSegment(uid)) refuse("No person, no store.");
  return db.collection("sidequests").doc("ken-jou-geld").collection("users").doc(uid);
}
// As the app stores it: the fields, and when it was written. The id is the document's name only.
function whole(data){
  if (!data || Object.getPrototypeOf(data) !== Object.prototype) refuse("Only plain data can be stored.");
  const { id: _, _updatedAt, ...rest } = data;
  if (!Object.keys(rest).length) refuse("An empty document would be a delete by another name.");
  needPlain(rest);
  return { ...rest, _updatedAt: FieldValue.serverTimestamp() };
}

export function storeFor(db, uid){
  const corner = cornerOf(db, uid);

  const col = coll => KNOWN.has(coll) ? corner.collection(coll) : refuse("There is no such collection.");
  const ref = (coll, id) => isSegment(id) ? col(coll).doc(id) : refuse("That is not an id.");
  function mayWrite(coll){
    if (RAW.includes(coll)) refuse("What the bank or an email said is never changed.");
    if (!WRITABLE.includes(coll)) refuse("The connector doesn't write there.");
    if (coll === "knowledge") refuse("A note changes only with what it said before.");
  }
  const newId = () => randomUUID().replace(/-/g, "").slice(0, 16);   // as the app names its own
  const past = note => ref("knowledge", note).collection("changes");
  const row = snap => { const { _updatedAt, ...rest } = snap.data(); return { ...rest, id: snap.id }; };
  // A field is a name, or a list of names for one inside a map: ["tags", "groceries"].
  const field = f => new FieldPath(...[].concat(f));
  const filtered = (coll, where) => where.reduce((q, [f, op, value]) => q.where(field(f), op, value), col(coll));

  return Object.freeze({
    async load(coll, id){
      const snap = await ref(coll, id).get();
      return snap.exists ? row(snap) : null;
    },
    async loadMany(coll, ids){
      const refs = [...new Set(ids)].map(id => ref(coll, id));
      const snaps = refs.length ? await db.getAll(...refs) : [];
      return new Map(snaps.filter(s => s.exists).map(s => [s.id, row(s)]));
    },
    async list(coll, { where = [], orderBy, desc = true, limit, after } = {}){
      let q = filtered(coll, where);
      if (orderBy){
        const way = desc ? "desc" : "asc";
        q = q.orderBy(orderBy, way).orderBy(FieldPath.documentId(), way);
        if (after) q = q.startAfter(after[orderBy], after.id);
      }
      if (limit) q = q.limit(limit);
      return (await q.get()).docs.map(row);
    },
    async count(coll, where = []){
      return (await filtered(coll, where).count().get()).data().count;
    },
    // Refused by Firestore itself if the id were ever taken: a create never replaces.
    async create(coll, data){
      mayWrite(coll);
      const id = newId();
      await ref(coll, id).create(whole(data));
      return id;
    },
    async change(coll, id, fn){
      mayWrite(coll);
      const at = ref(coll, id);
      return db.runTransaction(async t => {
        const snap = await t.get(at), next = fn(snap.exists ? row(snap) : null);
        if (next === null) return false;
        t.set(at, whole(next));
        return true;
      });
    },
    // `fn` gets what is there as the transaction sees it, so a decision made a moment ago on the phone
    // is built on and not written over. It may run twice: it must only work out.
    async changeAll(coll, ids, fn){
      mayWrite(coll);
      const refs = [...new Set(ids)].map(id => ref(coll, id));
      if (!refs.length) return 0;
      if (refs.length > AT_ONCE) refuse("That is too many to change at once.");
      return db.runTransaction(async t => {
        const was = new Map((await t.getAll(...refs)).filter(s => s.exists).map(s => [s.id, row(s)])), next = fn(was);
        for (const [id, data] of next){
          if (!refs.some(r => r.id === id)) refuse("That wasn't one of them.");
          t.set(ref(coll, id), whole(data));
        }
        return next.size;
      });
    },
    async keepNote(id, fn){
      const at = ref("knowledge", id), change = past(id).doc(newId());
      return db.runTransaction(async t => {
        const snap = await t.get(at), was = snap.exists ? row(snap) : null, next = fn(was);
        if (next === null) return false;
        const { title, markdown, why, at: when } = next;
        if (![title, markdown, why].every(x => typeof x === "string") || !Number.isFinite(when)) refuse("A note is a title, its text, why it changed and when.");
        t.set(at, whole({ title, markdown, updatedAt: when }));
        t.create(change, whole({ at: when, why, was: was ? was.markdown ?? "" : "" }));
        return true;
      });
    },
    async changes(note, { limit, before } = {}){
      let q = past(note).orderBy("at", "desc");
      if (before) q = q.where("at", "<", before);
      if (limit) q = q.limit(limit);
      return (await q.get()).docs.map(row);
    },
    async countChanges(note){ return (await past(note).count().get()).data().count; }
  });
}

export function inboxFor(db, uid){
  const corner = cornerOf(db, uid), ref = (coll, id) => isSegment(id) && id.startsWith("mail-") ? corner.collection(coll).doc(id) : refuse("That is not an email's id.");
  const feed = corner.collection("feeds").doc("gmail");
  // A heartbeat from before there were two ways is the script's, and it had the mail up to then.
  const heardIn = snap => { const { via = "script", lastOk, reached = lastOk, checked = null } = snap.data() || {}; return Number.isFinite(lastOk) && Number.isFinite(reached) ? { via, lastOk, reached, checked: Number.isFinite(checked) ? checked : null } : null; };
  return Object.freeze({
    // An email and its balance land together. `create` is refused by Firestore itself where something is
    // already there, so not even a race can write over what was stored.
    async add(rows, route, at){
      if (!["script", "chat"].includes(route) || !Number.isFinite(at)) refuse("An email comes one way or the other, at a time.");
      const own = [...new Map(rows.map(r => [r.id, r])).values()].map(r => ({ email: ref("emails", r.id), balance: ref("balances", r.id), data: whole(r.email), held: r.balance && whole(r.balance) }));
      if (!own.length) return 0;
      if (own.length > AT_ONCE / 2) refuse("That is too many to add at once.");
      return db.runTransaction(async t => {
        const [was, ...snaps] = await t.getAll(feed, ...own.flatMap(r => [r.email, r.balance])), fresh = own.filter((r, i) => !snaps[i * 2].exists);
        for (const r of fresh){
          t.create(r.email, r.data);
          if (r.held && !snaps[own.indexOf(r) * 2 + 1].exists) t.create(r.balance, r.held);
        }
        // An email that comes again changes nothing of its own, so it is counted here: by the same route, as the script
        // does for an hour each time, or by the other one.
        const old = own.flatMap((r, i) => snaps[i * 2].exists ? [snaps[i * 2].data().origin?.route] : []), other = old.filter(x => x && x !== route).length;
        const had = { added: 0, again: 0, other: 0, ...was.data()?.arrivals?.[route] };
        t.set(feed, whole({ kind: "gmail", account: "", arrivals: { [route]: { added: had.added + fresh.length, again: had.again + old.length - other, other: had.other + other, at } } }), { merge: true });
        return fresh.length;
      });
    },
    // A look that failed moves nothing but the time it was tried. `reached` never goes back, whichever way is behind.
    async beat(at, { via, reached, error = "" } = {}){
      if (!Number.isFinite(at) || typeof error !== "string") refuse("A feed is heard from at a time.");
      if (!error && (!["script", "chat"].includes(via) || !Number.isFinite(reached) || reached > at)) refuse("A feed is heard from one way or the other, up to some moment.");
      await db.runTransaction(async t => {
        const was = heardIn(await t.get(feed));
        t.set(feed, whole({ kind: "gmail", account: "", lastTry: at, lastError: error, ...(!error && { lastOk: at, via, reached: Math.max(reached, was?.reached ?? 0) }) }), { merge: true });
      });
    },
    async looked(upTo){
      await db.runTransaction(async t => {
        const was = heardIn(await t.get(feed));
        if (!was || !Number.isFinite(upTo) || upTo > was.reached) refuse("Only mail that is in can have been looked over.");
        t.set(feed, whole({ checked: Math.max(upTo, was.checked ?? 0) }), { merge: true });
      });
    },
    async heard(){ return heardIn(await feed.get()); },
    // What it reads stays here: only what `make` makes of it goes out.
    async filter(make){
      const [accounts, rules] = await Promise.all(["accounts", "rules"].map(async c => (await corner.collection(c).get()).docs.map(d => d.data())));
      return make(accounts, rules);
    }
  });
}
