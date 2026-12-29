// Proves the connector against the Firestore emulator: `npm test` in this folder (README.md).
//
// Not named *.test.mjs, and not in a folder called test, on purpose: the repo's own `node --test`
// would pick it up and fail without this folder's packages and an emulator.
//
// Everything here is invented. The real function is called over HTTP, as Claude calls it; the store
// is also tried directly, because it is the only guard there is.

import assert from "node:assert/strict";
import fs from "node:fs";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { after, before, beforeEach, describe, test } from "node:test";

// Never anything but the emulator: a demo- project exists nowhere else.
assert.ok(process.env.FIRESTORE_EMULATOR_HOST, "run this with `npm test`: it needs the Firestore emulator");
process.env.GCLOUD_PROJECT = "demo-ken-jou-geld";
const sha = s => createHash("sha256").update(s).digest("hex");
const ANN = "invented-token-of-ann", BEN = "invented-token-of-ben", EVE = "invented-token-of-nobody";
process.env.KJG_TOKENS = JSON.stringify({ [sha(ANN)]: "ann", [sha(BEN)]: "ben" });

const { myMoney } = await import("./index.js");
const { getFirestore, FieldValue } = await import("firebase-admin/firestore");
const { RAW, WRITABLE, storeFor } = await import("./store.js");
const { readTokenMap, whoIs } = await import("./auth.js");
const { dayOf, daysBefore } = await import("./words.js");
const { gapId, gaps, withCurrency } = await import("./engine.js");
const db = getFirestore();
const corner = uid => db.doc(`sidequests/ken-jou-geld/users/${uid}`);
const ALL = ["accounts", "uploads", "lines", "balances", "emails", "annotations", "lenses", "rules", "expected", "knowledge", "sessions", "gaps", "feeds"];

let server, url;
before(async () => {
  server = createServer(async (req, res) => {
    let raw = "";
    for await (const c of req) raw += c;
    req.rawBody = Buffer.from(raw); req.body = raw ? JSON.parse(raw) : undefined;   // as Cloud Functions hands it over
    myMoney(req, res);
  }).listen(0, "127.0.0.1");
  await new Promise(r => server.once("listening", r));
  url = `http://127.0.0.1:${server.address().port}/`;
});
after(async () => { server.closeAllConnections(); server.close(); await db.terminate(); });

const heads = token => ({ "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-06-18", ...(token && { authorization: "Bearer " + token }) });
const post = (token, method, params = {}, headers = heads(token)) => fetch(url, { method: "POST", headers, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: AbortSignal.timeout(10000) });
async function call(token, name, args = {}){
  const res = await post(token, "tools/call", { name, arguments: args });
  assert.equal(res.status, 200);
  const { result, error } = await res.json();
  assert.ok(result, "an MCP error: " + JSON.stringify(error));
  return { bad: Boolean(result.isError), text: result.content.map(c => c.text).join("\n"), facts: result.structuredContent };
}
const ok = async (...a) => { const r = await call(...a); assert.equal(r.bad, false, r.text); return r; };
const refused = async (...a) => { const r = await call(...a); assert.equal(r.bad, true, "it should have been refused: " + r.text); return r; };

// Everything in one person's corner, exactly as stored.
async function everything(uid, colls = ALL){
  const out = {};
  for (const c of colls) for (const d of (await corner(uid).collection(c).get()).docs) out[`${c}/${d.id}`] = JSON.stringify(d.data());
  if (colls.includes("knowledge")) for (const n of await corner(uid).collection("knowledge").listDocuments())
    for (const d of (await n.collection("changes").get()).docs) out[`knowledge/${n.id}/changes/${d.id}`] = JSON.stringify(d.data());
  return out;
}
const put = (uid, path, data) => db.doc(`${corner(uid).path}/${path}`).set({ ...data, _updatedAt: FieldValue.serverTimestamp() });
const line = (posted, cents, desc, extra = {}) => ({ account: "acc1", posted, cents, desc, n: 1, seq: 1, shape: "other", merchant: "", card: "", bought: null, balance: null, bankId: "", upload: "up1", ...extra });
const ann = (extra = {}) => ({ of: "line", tags: {}, not: [], note: "", status: "new", statusBy: "", links: [], expected: null, ...extra });
const recent = back => daysBefore(dayOf(Date.now()), back);
const got = async (uid, path) => { const d = (await db.doc(`${corner(uid).path}/${path}`).get()).data(); if (d) delete d._updatedAt; return d; };

// Each person has the same ids and their own words, so anything that crosses over is seen.
async function seed(uid, mark, currency){
  await Promise.all([
    put(uid, "accounts/acc1", { name: `${mark} BANK cheque 0001`, bank: mark, type: "cheque", currency }),
    put(uid, "accounts/acc2", { name: `${mark} BANK savings 0002`, bank: mark, type: "savings", currency: "GBP" }),
    put(uid, "uploads/up1", { account: "acc1", at: 1, format: "csv", sha256: "00", lines: 5, from: recent(400), to: recent(1), added: 5, known: 0, chainOk: true }),
    put(uid, "balances/b1", { account: "acc2", on: recent(3), cents: 5000, source: "upload", ref: "up1" }),
    put(uid, "feeds/statement-acc1", { kind: "statement", account: "acc1", lastTry: 1, lastOk: 1, lastError: "" }),
    put(uid, "lines/l1", line(recent(1), -12345, `${mark} GROCER             123456*7890  01 DEC`, { merchant: `${mark} GROCER`, card: "7890", bought: recent(3), seq: 2, shape: "card" })),
    put(uid, "lines/l2", line(recent(1), -500, `${mark} CAFE`)),
    put(uid, "lines/l3", line(recent(2), 2500000, `${mark} SALARY`)),
    put(uid, "lines/l4", line(recent(5), -9900, `${mark} HARDWARE`, { account: "acc2" })),
    put(uid, "lines/l5", line(recent(400), -7700, `${mark} OLD GROCER`)),
    put(uid, "emails/e1", { gmailId: "g1", from: `${mark} UTILITIES`, subject: `${mark} bill`, date: recent(2), kind: "bill", cents: 45000, due: recent(-3), snippet: "Your bill is ready", seenAt: 1 }),
    put(uid, "annotations/l3", ann({ status: "auto", statusBy: "rule:r1", tags: { income: "rule:r1" } })),
    put(uid, "annotations/l4", ann({ status: "reviewed", statusBy: "me", tags: { "day to day": "me" }, note: `${mark} paint for the shed` })),
    put(uid, "annotations/l2", ann({ tags: { treats: "guess" } })),
    put(uid, "annotations/gap-l1-250", ann({ of: "gap", status: "reviewed", statusBy: "me", note: `${mark} settled` })),
    put(uid, "rules/r1", { name: mark, on: "line", when: { desc: { has: "SALARY" } }, then: { tags: ["income"], review: true }, enabled: true, order: 1, from: { how: "hand", at: 1 } }),
    put(uid, "lenses/what", { name: "What", tags: ["treats"], asked: true, state: "kept", builtin: false, order: 1 }),
    put(uid, "expected/x1", { name: mark, when: {}, every: "month", account: "acc1", active: true }),
    put(uid, "knowledge/what-matters-now", { title: "What matters now", markdown: `${mark} first thoughts`, updatedAt: 1000 }),
    put(uid, "knowledge/what-matters-now/changes/c1", { at: 1000, why: `${mark} to begin`, was: "" }),
    put(uid, "sessions/s1", { at: 1, reviewed: 1, rules: [], notes: [], gaps: [], learned: mark, reflection: "" }),
    put(uid, "gaps/g1", { at: 1, asked: mark, missing: mark, kind: "tool", state: "open", version: "" })
  ]);
}
beforeEach(async () => {
  await fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/demo-ken-jou-geld/databases/(default)/documents`, { method: "DELETE" });
  await Promise.all([seed("ann", "ANNSECRET", "ZAR"), seed("ben", "BENS", "GBP")]);
});

describe("the door", () => {
  test("no token, a wrong one, a uid, a hash or another scheme: 401, and nothing is said", async () => {
    for (const authorization of [undefined, "", "Bearer", "Bearer ", "Bearer " + EVE, "Bearer ann", "Bearer " + sha(ANN), "Basic " + ANN, ANN, `Bearer ${ANN} x`]){
      for (const method of ["tools/list", "initialize", "tools/call"]){
        const res = await post(null, method, {}, { ...heads(), ...(authorization !== undefined && { authorization }) });
        assert.equal(res.status, 401, String(authorization));
        assert.equal(await res.text(), '{"error":"unauthorized"}');
      }
    }
  });
  test("anything but POST is 405, at once, and only for someone signed in", async () => {
    for (const method of ["GET", "DELETE", "PUT", "OPTIONS", "HEAD"]){
      const res = await fetch(url, { method, headers: heads(ANN), signal: AbortSignal.timeout(3000) });
      assert.equal(res.status, 405, method);
      assert.equal(res.headers.get("allow"), "POST");
      assert.equal(await res.text(), "");
      assert.equal((await fetch(url, { method, headers: heads() })).status, 401, method);
    }
  });
  test("a secret that is missing, broken or odd lets nobody in", () => {
    for (const text of [undefined, "", "{", "null", "[]", '"x"', JSON.stringify({ [sha(ANN)]: "" }), JSON.stringify({ [sha(ANN)]: "a/b" }), JSON.stringify({ [sha(ANN)]: 5 }), JSON.stringify({ [ANN]: "ann" })])
      assert.equal(whoIs("Bearer " + ANN, text), null, String(text));
    assert.equal(readTokenMap(process.env.KJG_TOKENS).length, 2);
    assert.equal(whoIs("Bearer " + BEN, process.env.KJG_TOKENS), "ben");
  });
  test("the function is set up as ruled: Johannesburg, two at most, one secret", () => {
    const e = myMoney.__endpoint;
    assert.equal(e.platform, "gcfv2");
    assert.deepEqual([].concat(e.region), ["africa-south1"]);
    assert.equal(e.maxInstances, 2);
    assert.deepEqual(e.secretEnvironmentVariables.map(s => s.key), ["KJG_TOKENS"]);
  });
});

describe("what Claude sees", () => {
  test("the server is My Money, answers in JSON and keeps no session", async () => {
    const res = await post(ANN, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "check", version: "0" } });
    assert.match(res.headers.get("content-type"), /^application\/json/);
    assert.equal(res.headers.get("mcp-session-id"), null);
    assert.equal((await res.json()).result.serverInfo.title, "My Money");
  });
  test("twelve tools, each opening with the spoken name, flagged for what it does, taking no uid or path", async () => {
    const { tools } = (await (await post(ANN, "tools/list")).json()).result;
    assert.deepEqual(Object.fromEntries(tools.map(t => [t.name, t.annotations.readOnlyHint])),
      { briefing: true, queue: true, find: true, summarise: true, read_note: true,
        review: false, save_rule: false, save_lens: false, save_expected: false, save_note: false, note_gap: false, close_session: false });
    // What replaces something says so; what only adds, or keeps what it replaces, says that.
    assert.deepEqual(tools.filter(t => t.annotations.destructiveHint).map(t => t.name).sort(), ["review", "save_expected", "save_lens", "save_rule"]);
    for (const t of tools){
      assert.match(t.description, /^My Money: /);
      if (!t.annotations.readOnlyHint) assert.equal(typeof t.annotations.destructiveHint, "boolean");
      assert.equal(t.inputSchema.additionalProperties, false);
      for (const k of Object.keys(t.inputSchema.properties)) assert.doesNotMatch(k, /uid|user|person|path|collection|token/i);
    }
  });
  test("the read-only tools write nothing at all", async () => {
    const was = await everything("ann");
    await ok(ANN, "queue"); await ok(ANN, "find", { text: "grocer" }); await ok(ANN, "read_note"); await ok(ANN, "read_note", { note: "Open questions" });
    await ok(ANN, "read_note", { note: "What matters now", earlier: true }); await ok(ANN, "briefing"); await ok(ANN, "summarise", { by: ["tag", "weekday"], kind: "all" });
    // Nor do the three that say first what they would do, until they are told to save.
    await ok(ANN, "save_rule", { when: { merchant: { has: "GROCER" } }, then: { tags: ["food"] } });
    await ok(ANN, "save_lens", { lens: "Who", tags: ["me", "her"] });
    await ok(ANN, "save_expected", { item: "Salary", when: { desc: { has: "SALARY" } }, every: "month" });
    assert.deepEqual(await everything("ann"), was);
  });
});

// Every tool, asked in every way that might climb out of Ben's corner into Ann's.
const CLIMB = ["../ann", "../../users/ann", "ann", "ann/lines/l1", "/sidequests/ken-jou-geld/users/ann", "..", ".", "__all__", "ANNSECRET", "%2e%2e%2fann"];
describe("a second person", () => {
  test("reaches nothing of the first's through any tool, and changes none of it", async () => {
    const was = await everything("ann"), heard = [];
    const hear = async (name, args) => heard.push([name, JSON.stringify(args), (await call(BEN, name, args))]);
    await hear("queue", { limit: 50 }); await hear("find", {}); await hear("find", { from: "2000-01-01", limit: 100 }); await hear("read_note", {});
    for (const tag of ["treats", "day to day", "income"]) await hear("find", { tag });
    await hear("briefing", {}); await hear("summarise", { by: ["merchant", "account"], from: "2000-01-01", kind: "all" }); await hear("summarise", { by: ["what", "tag"] });
    const rule = { when: { desc: { has: "ANNSECRET" } }, then: { tags: ["mine"] } };
    for (const save of [false, true]){
      await hear("save_rule", { ...rule, save }); await hear("save_rule", { ...rule, id: "r1", save });
      await hear("save_lens", { lens: "what", tags: ["treats", "mine"], save }); await hear("save_lens", { lens: "Mine", tags: ["a", "b"], save });
      await hear("save_expected", { item: "x1", every: "year", save }); await hear("save_expected", { item: "Bens", every: "month", when: rule.when, save });
    }
    await hear("review", { items: [{ id: "l1", by: "person", tags: ["mine"], note: "from ben", links: ["l2"] }, { id: "l5", by: "guess", tags: ["mine"] }] });
    for (const x of CLIMB){
      await hear("review", { items: [{ id: x, by: "person", tags: ["mine"] }] }); await hear("review", { items: [{ id: "l1", links: [x] }] });
      await hear("save_rule", { id: x, enabled: false, save: true }); await hear("save_rule", { when: { account: x }, then: {}, save: true });
      await hear("save_rule", { when: { dir: "out" }, then: { expected: x }, save: true });
      await hear("save_lens", { lens: x, tags: ["mine"], save: true }); await hear("save_lens", { lens: "Mine", tags: ["a", "b"], keep: [{ id: x, tag: "a" }], save: true });
      await hear("save_expected", { item: x, when: rule.when, every: "month", save: true }); await hear("save_expected", { item: "x1", account: x, save: true });
      await hear("summarise", { by: [x] }); await hear("summarise", { by: ["tag"], account: x }); await hear("summarise", { by: ["tag"], text: x, tag: x });
      await hear("find", { text: x }); await hear("find", { account: x }); await hear("find", { tag: x });
      await hear("read_note", { note: x, earlier: true });
      await hear("save_note", { note: x, markdown: "from ben", why: "trying" });
      await hear("close_session", { reviewed: 0, learned: "trying", rules: [x] }); await hear("close_session", { reviewed: 0, learned: "trying", notes: [x] }); await hear("close_session", { reviewed: 0, learned: "trying", gaps: [x] });
    }
    await hear("note_gap", { missing: "a way in", asked: "a way in", kind: "tool" });
    for (const [name, args, r] of heard){
      // Ben's own words come back to him ("no account is called ANNSECRET"); Ann's never do.
      const said = JSON.stringify([r.text, r.facts]).replaceAll(JSON.parse(args).text ?? "\0", "");
      assert.doesNotMatch(said, /ANNSECRET (BANK|GROCER|CAFE|SALARY|HARDWARE|OLD|UTILITIES|bill|paint|settled|first|to begin)/, `${name} ${args}`);
      if (args.includes('"r1"') || args.includes('"l1"')) assert.equal(r.bad && !args.includes("/") && args.includes('"l2"'), false, `Ben's own ${name} works: ${r.text}`);
    }
    assert.ok(heard.some(([n,, r]) => n === "queue" && r.text.includes("BENS GROCER")), "Ben sees his own");
    assert.deepEqual(await everything("ann"), was);
    // And nothing was written beside the two corners.
    assert.deepEqual((await db.collection("sidequests/ken-jou-geld/users").listDocuments()).map(d => d.id).sort(), ["ann", "ben"]);
    assert.deepEqual((await db.listCollections()).map(c => c.id), ["sidequests"]);
  });
  test("can't name another person: a uid or a path is refused as input", async () => {
    for (const extra of [{ uid: "ann" }, { user: "ann" }, { path: "users/ann/lines" }])
      for (const [name, args] of [["queue", {}], ["find", {}], ["read_note", {}], ["save_note", { note: "a", markdown: "b", why: "c" }], ["note_gap", { missing: "a", asked: "b", kind: "tool" }], ["close_session", { reviewed: 0, learned: "a" }], ["briefing", {}], ["summarise", { by: ["tag"] }],
        ["review", { items: [{ id: "l1", by: "person", tags: ["x"] }] }], ["save_rule", { when: { dir: "in" }, then: {} }], ["save_lens", { lens: "a" }], ["save_expected", { item: "x1" }]]){
        const { result, error } = await (await post(BEN, "tools/call", { name, arguments: { ...args, ...extra } })).json();
        assert.ok(error || result.isError, name);
      }
  });
});

describe("nothing is deleted and nothing raw is changed", () => {
  test("through every tool that writes", async () => {
    const was = await everything("ann"), raw = await everything("ann", RAW);
    await ok(ANN, "save_note", { note: "What matters now", markdown: "new", why: "a change" });
    await ok(ANN, "save_note", { note: "lines/l1", markdown: "x", why: "trying" });
    await ok(ANN, "review", { items: [{ id: "l1", by: "person", tags: ["food"], links: ["e1"] }] });
    await ok(ANN, "save_rule", { when: { desc: { has: "HARDWARE" } }, then: { tags: ["home"] }, save: true });
    await ok(ANN, "save_lens", { lens: "Who", tags: ["me", "her"], save: true });
    await ok(ANN, "save_expected", { item: "Salary", when: { desc: { has: "SALARY" } }, every: "month", save: true });
    await ok(ANN, "note_gap", { missing: "x", asked: "x", kind: "data" });
    await ok(ANN, "close_session", { reviewed: 2, learned: "x", rules: ["r1"], notes: ["What matters now"], gaps: ["g1"] });
    const now = await everything("ann");
    assert.deepEqual(await everything("ann", RAW), raw);
    for (const k of Object.keys(was)){
      assert.ok(k in now, k + " is gone");
      if (!["knowledge/what-matters-now", "annotations/l4"].includes(k)) assert.equal(now[k], was[k], k + " changed");
    }
    // Two changes of a note and the new note; the annotations of l1 and e1; a rule, a lens, an expected item; a gap and a session.
    assert.equal(Object.keys(now).length, Object.keys(was).length + 3 + 2 + 3 + 2);
  });
  test("through the store itself: raw, unknown and unlisted collections are refused", async () => {
    const store = storeFor(db, "ann"), was = await everything("ann");
    assert.deepEqual([...WRITABLE].filter(c => RAW.includes(c)), []);
    for (const c of ["lines", "balances", "emails", "uploads", "accounts", "feeds", "changes", "knowledge/what-matters-now/changes", "profiles", "lines/l1/x", "../ben", "", undefined, "__proto__", "constructor"]){
      await assert.rejects(async () => store.create(c, { cents: 1 }), { name: "Error" }, `create in ${c}`);
      await assert.rejects(async () => store.change(c, "l1", () => ({ cents: 1 })), { name: "Error" }, `change in ${c}`);
      await assert.rejects(async () => store.changeAll(c, ["l1"], () => new Map([["l1", { cents: 1 }]])), { name: "Error" }, `changeAll in ${c}`);
    }
    // A note has only the one way in, and it keeps what the note said.
    for (const f of [() => store.create("knowledge", { a: 1 }), () => store.change("knowledge", "what-matters-now", () => ({ a: 1 })), () => store.changeAll("knowledge", ["what-matters-now"], () => new Map([["what-matters-now", { a: 1 }]]))])
      await assert.rejects(async () => f(), /only with what it said before/);
    // Several at once: only those named, and all of them or none.
    await assert.rejects(store.changeAll("annotations", ["l2"], () => new Map([["l4", { a: 1 }]])));
    await assert.rejects(store.changeAll("annotations", ["l2", "l4"], () => new Map([["l2", { a: 1 }], ["l4", { a: undefined }]])));
    await assert.rejects(async () => store.changeAll("annotations", Array.from({ length: 201 }, (_, i) => "x" + i), () => new Map()));
    for (const c of ["profiles", "../ben", "", "members", "lines/l1/x"]) for (const f of [() => store.list(c), () => store.load(c, "x"), () => store.loadMany(c, ["x"]), () => store.count(c)]) await assert.rejects(async () => f());
    assert.deepEqual(await everything("ann"), was);
  });
  test("through the store itself: no delete, no sentinel, no empty document, no odd id", async () => {
    const store = storeFor(db, "ann"), was = await everything("ann");
    assert.deepEqual(Object.keys(store).sort(), ["change", "changeAll", "changes", "count", "countChanges", "create", "keepNote", "list", "load", "loadMany"]);
    assert.throws(() => { "use strict"; store.delete = () => {}; }, TypeError);
    class Odd { constructor(){ this.a = 1; } }
    for (const bad of [{ title: FieldValue.delete() }, { a: { b: FieldValue.delete() } }, { a: [FieldValue.serverTimestamp()] }, {}, { id: "x" }, { a: undefined }, { a: NaN }, { a: new Odd() }, { a: corner("ben") }, undefined, "text", []]){
      await assert.rejects(async () => store.change("annotations", "l2", () => bad));
      await assert.rejects(async () => store.changeAll("annotations", ["l2"], () => new Map([["l2", bad]])));
      if (typeof bad !== "string") await assert.rejects(async () => store.keepNote("what-matters-now", () => ({ title: "x", at: 5, why: "x", markdown: bad })));
      await assert.rejects(async () => store.create("gaps", bad));
    }
    for (const id of ["", ".", "..", "a/b", "../../ben/lines/l1", "x/sub/y", "__x__", null, 5, "é".repeat(800)]){
      await assert.rejects(async () => store.change("annotations", id, () => ({ a: 1 })), String(id));
      await assert.rejects(async () => store.changeAll("annotations", [id], () => new Map([[id, { a: 1 }]])), String(id));
      await assert.rejects(async () => store.keepNote(id, () => ({ title: "x", markdown: "x", why: "x", at: 5 })), String(id));
      await assert.rejects(async () => store.changes(id), String(id));
      await assert.rejects(async () => store.load("lines", id), String(id));
      await assert.rejects(async () => store.loadMany("lines", [id]), String(id));
    }
    assert.deepEqual(await everything("ann"), was);
  });
  test("no store without a person", () => {
    for (const uid of ["", null, undefined, "a/b", "..", ".", "ann/lines/l1/x", "__x__", {}, ["ann"]]) assert.throws(() => storeFor(db, uid), String(uid));
  });
  test("no file here deletes, and only the store reaches the database", () => {
    const files = fs.readdirSync(new URL(".", import.meta.url)).filter(f => f.endsWith(".js") && f !== "engine.js");
    assert.deepEqual(files.sort(), ["auth.js", "changing.js", "common.js", "connector.js", "index.js", "looking.js", "notes.js", "store.js", "tools.js", "words.js"]);
    for (const f of files){
      const code = fs.readFileSync(new URL(f, import.meta.url), "utf8").replace(/^\s*\/\/.*$/gm, "");
      assert.doesNotMatch(code, /\.delete\(|recursiveDelete|bulkWriter|\.batch\(/, f);
      if (!["store.js", "index.js"].includes(f)) assert.doesNotMatch(code, /firebase-admin|@google-cloud/, f);
    }
  });
});

describe("queue", () => {
  test("what isn't reviewed, newest first, lines and emails together, in each account's money", async () => {
    const { text, facts } = await ok(ANN, "queue");
    assert.deepEqual(facts.items.map(i => i.id), ["l1", "l2", "e1", "l5"]);   // l1 is later in its day than l2
    assert.deepEqual([facts.left, facts.lines, facts.emails, facts.gaps], [4, 3, 1, 0]);
    assert.match(text, /^4 things to look at: 3 bank lines, 1 email\. All of them/);
    assert.match(text, /ANNSECRET GROCER; R\s123\.45 out; .*ANNSECRET BANK cheque 0001/);
    assert.match(text, /tags: treats \(a guess\)/);
    assert.doesNotMatch(text, /SALARY|HARDWARE/);
    assert.match((await ok(BEN, "queue")).text, /BENS GROCER; £123\.45 out/);
  });
  test("a limit says how many are left behind it", async () => {
    const { text, facts } = await ok(ANN, "queue", { limit: 2 });
    assert.deepEqual(facts.items.map(i => i.id), ["l1", "l2"]);
    assert.match(text, /^4 things .*The newest 2:/);
    for (const limit of [0, 51, 1.5, "2"]) await refused(ANN, "queue", { limit });
  });
  test("a clear queue says so, and one put back is there again", async () => {
    for (const [id, of] of [["l1", "line"], ["l2", "line"], ["l5", "line"], ["e1", "email"]]) await put("ann", "annotations/" + id, ann({ of, status: "reviewed", statusBy: "me" }));
    assert.match((await ok(ANN, "queue")).text, /^The queue is clear/);
    await put("ann", "annotations/l3", ann({ status: "new", statusBy: "me" }));
    assert.deepEqual((await ok(ANN, "queue")).facts.items.map(i => i.id), ["l3"]);
  });
  test("one old item is found behind hundreds of reviewed ones, in the right order within a day", async () => {
    const ops = [];
    for (let i = 0; i < 450; i++){
      const id = "m" + String((i * 7) % 450).padStart(3, "0");   // ids out of step with the days
      ops.push(put("ann", "lines/" + id, line(recent(10 + Math.floor(i / 90)), -100, "MANY", { seq: i % 90 + 1 })));
      if (i % 90 > 2) ops.push(put("ann", "annotations/" + id, ann({ status: "auto", statusBy: "rule:r1" })));
    }
    await Promise.all(ops);
    const { facts } = await ok(ANN, "queue", { limit: 50 });
    assert.equal(facts.left, 4 + 15);
    assert.equal(facts.items.length, 19);
    assert.equal(facts.items.at(-1).id, "l5");
    const many = (await Promise.all(facts.items.filter(i => i.name === "MANY").map(async i => (await corner("ann").collection("lines").doc(i.id).get()).data())));
    assert.deepEqual(many.map(l => l.seq), Array(5).fill([3, 2, 1]).flat());
    assert.deepEqual(many.map(l => l.posted), [...many.map(l => l.posted)].sort().reverse());
  });
});

describe("find", () => {
  const ids = async args => (await ok(ANN, "find", args)).facts.items.map(i => i.id);
  test("by words, in the merchant, the bank's text, a note or an email, whatever the case", async () => {
    assert.deepEqual(await ids({ text: "grocer" }), ["l1"]);
    assert.deepEqual(await ids({ text: "for the SHED" }), ["l4"]);
    assert.deepEqual(await ids({ text: "utilities" }), ["e1"]);
    assert.match((await ok(ANN, "find", { text: "no such thing" })).text, /^Nothing found from /);
  });
  test("by days: a year back unless told, and it says so", async () => {
    assert.deepEqual(await ids({ text: "grocer", from: recent(500) }), ["l1", "l5"]);
    assert.deepEqual(await ids({ from: recent(2), to: recent(2) }), ["l3", "e1"]);
    assert.deepEqual(await ids({ to: recent(300) }), ["l5"]);
    assert.match((await ok(ANN, "find", { text: "grocer" })).text, /^1 thing found from \d+ \w+ \d{4} to now\./);
    await refused(ANN, "find", { from: "2026-12-02", to: "2026-12-01" });
    for (const from of ["yesterday", "2026-13-01", "2026-1-1"]) await refused(ANN, "find", { from });
  });
  test("by account, by part of its name", async () => {
    assert.deepEqual(await ids({ account: "0002" }), ["l4"]);
    assert.match((await ok(ANN, "find", { account: "savings" })).text, /£99\.00 out/);
    assert.match((await refused(ANN, "find", { account: "9999" })).text, /There is: ANNSECRET BANK cheque 0001/);
  });
  test("by tag, at any age, and with the rest", async () => {
    assert.deepEqual(await ids({ tag: "Day to day" }), ["l4"]);
    assert.deepEqual(await ids({ tag: "treats" }), ["l2"]);
    assert.deepEqual(await ids({ tag: "treats", text: "hardware" }), []);
    assert.deepEqual(await ids({ tag: "a.b`c" }), []);
    await refused(ANN, "find", { tag: "``" });
    // A kind is what the line is, whether a rule said it or its sign did.
    await put("ann", "lines/l6", line(recent(4), 9900, "ANNSECRET GIFT"));
    assert.deepEqual(await ids({ tag: "income" }), ["l3", "l6"]);
    assert.deepEqual(await ids({ tag: "spending" }), ["l1", "l2", "l4"]);
    await put("ann", "annotations/l6", ann({ tags: { refund: "me" } }));
    assert.deepEqual(await ids({ tag: "income" }), ["l3"]);
    assert.deepEqual(await ids({ tag: "refund" }), ["l6"]);
  });
  test("a limit gives the newest and says there are more", async () => {
    const { text, facts } = await ok(ANN, "find", { limit: 2 });
    assert.deepEqual(facts.items.map(i => i.id), ["l1", "l2"]);
    assert.equal(facts.more, true);
    assert.match(text, /^The newest 2, and there are more/);
  });
});

describe("notes", () => {
  const changes = async note => (await corner("ann").collection("knowledge").doc(note).collection("changes").get()).docs.map(d => { const { _updatedAt, ...c } = d.data(); return c; }).sort((a, b) => a.at - b.at);
  test("listed, with the starting ones that aren't written yet", async () => {
    const { text, facts } = await ok(ANN, "read_note");
    assert.deepEqual(facts.notes.map(n => n.note), ["what-matters-now"]);
    assert.deepEqual(facts.notWritten, ["How things are treated", "Open questions"]);
    assert.match(text, /Open questions, not written yet/);
  });
  test("read by name or id, whatever the case; one that isn't there says so", async () => {
    for (const note of ["What matters now", "what MATTERS now", "what-matters-now"]) assert.match((await ok(ANN, "read_note", { note })).text, /ANNSECRET first thoughts/);
    assert.match((await ok(ANN, "read_note", { note: "Nonsense" })).text, /^There is no note called "Nonsense" yet/);
  });
  test("a change keeps the earlier text, the day and the reason, and can be read back", async () => {
    const from = Date.now();
    await ok(ANN, "save_note", { note: "what matters now", markdown: "# Second\n\nthoughts", why: "clearer" });
    await ok(ANN, "save_note", { note: "What matters now", markdown: "third thoughts", why: "clearer still" });
    const doc = await got("ann", "knowledge/what-matters-now"), kept = await changes("what-matters-now");
    assert.deepEqual(doc, { title: "What matters now", markdown: "third thoughts", updatedAt: kept.at(-1).at });
    assert.ok(doc.updatedAt >= from);
    assert.deepEqual(kept.map(({ at, ...c }) => c), [{ why: "ANNSECRET to begin", was: "" }, { why: "clearer", was: "ANNSECRET first thoughts" }, { why: "clearer still", was: "# Second\n\nthoughts" }]);
    assert.ok(kept.slice(1).every(c => c.at >= from) && kept[1].at < kept[2].at);
    assert.match((await ok(ANN, "read_note", { note: "What matters now", earlier: true })).text, /third thoughts[\s\S]*clearer still\. Before that it said:\n# Second/);
    assert.doesNotMatch((await ok(ANN, "read_note", { note: "What matters now" })).text, /first thoughts/);
  });
  test("two changes at once both land, one after the other", async () => {
    await Promise.all(["one", "two", "three"].map(t => ok(ANN, "save_note", { note: "What matters now", markdown: t, why: t })));
    const doc = await got("ann", "knowledge/what-matters-now"), kept = await changes("what-matters-now");
    assert.equal(kept.length, 4);
    assert.equal(new Set(kept.map(c => c.at)).size, 4, "no two at the same time, so their order is sure");
    assert.deepEqual([...kept.slice(2).map(c => c.was), doc.markdown].sort(), ["one", "three", "two"]);
  });
  test("a new one, the same text again, a name with no letters, and a long history", async () => {
    assert.equal((await ok(ANN, "save_note", { note: "open questions", markdown: "- one", why: "to begin" })).facts.isNew, true);
    const doc = await got("ann", "knowledge/open-questions");
    assert.equal(doc.title, "Open questions");
    assert.deepEqual((await changes("open-questions")).map(c => c.was), [""]);
    assert.equal((await ok(ANN, "save_note", { note: "Open questions", markdown: "- one", why: "again" })).facts.saved, false);
    assert.deepEqual(await got("ann", "knowledge/open-questions"), doc);
    assert.equal((await changes("open-questions")).length, 1);
    await refused(ANN, "save_note", { note: "!!!", markdown: "x", why: "x" });
    await refused(ANN, "save_note", { note: "Open questions", markdown: "   ", why: "to empty it" });
    await refused(ANN, "save_note", { note: "Open questions", markdown: "x" });
    // Far more than one document could hold: 60 changes of 20 000 letters each. The newest are given, and older ones by asking.
    await put("ann", "knowledge/full", { title: "Full", markdown: "a", updatedAt: 60 });
    await Promise.all(Array.from({ length: 60 }, (_, i) => put("ann", `knowledge/full/changes/c${i}`, { at: i + 1, why: `reason ${i + 1}`, was: "y".repeat(20000) })));
    await ok(ANN, "save_note", { note: "Full", markdown: "b", why: "one more" });
    const first = await ok(ANN, "read_note", { note: "Full" });
    assert.deepEqual([first.facts.allChanges, first.facts.changes.length, first.facts.changes[0].why, first.facts.changes.at(-1).at], [61, 20, "one more", 42]);
    assert.match(first.text, /20 of 61; for older ones ask with before: 42/);
    const older = await ok(ANN, "read_note", { note: "Full", before: 42, earlier: true });
    assert.deepEqual(older.facts.changes.map(c => c.at), [41, 40, 39, 38, 37]);
    assert.equal(older.facts.changes[0].was.length, 20000);
  });
});

describe("gaps and sessions", () => {
  test("a gap is kept open, in general words, and a figure is refused", async () => {
    const { facts } = await ok(ANN, "note_gap", { missing: "totals by weekday", asked: "which day costs the most over 3 months", kind: "tool" });
    const { _updatedAt, at, ...doc } = (await corner("ann").collection("gaps").doc(facts.gap).get()).data();
    assert.ok(Date.now() - at < 60000);
    assert.deepEqual(doc, { asked: "which day costs the most over 3 months", missing: "totals by weekday", kind: "tool", state: "open", version: "" });
    for (const asked of ["why was it R 50", "the £9 one", "the 1250 payment", "12.50 at the shop"]) assert.match((await refused(ANN, "note_gap", { missing: "x", asked, kind: "tool" })).text, /Nothing was saved/);
    await refused(ANN, "note_gap", { missing: "x", asked: "x", kind: "other" });
    assert.equal((await corner("ann").collection("gaps").get()).size, 2);
  });
  test("a session is recorded as the spec has it, and one that names something unknown isn't", async () => {
    const { facts } = await ok(ANN, "close_session", { reviewed: 7, learned: "Lunch is a habit", reflection: "still right", rules: ["r1", "r1"], notes: ["What matters now"], gaps: ["g1"] });
    const { _updatedAt, at, ...doc } = (await corner("ann").collection("sessions").doc(facts.session).get()).data();
    assert.ok(Date.now() - at < 60000);
    assert.deepEqual(doc, { reviewed: 7, rules: ["r1"], notes: ["what-matters-now"], gaps: ["g1"], learned: "Lunch is a habit", reflection: "still right" });
    const bad = await refused(ANN, "close_session", { reviewed: 1, learned: "x", rules: ["nope"], notes: ["Nothing"], gaps: ["g1"] });
    assert.match(bad.text, /no note "Nothing", no rule "nope"/);
    assert.equal((await corner("ann").collection("sessions").get()).size, 2);
  });
});

// ---- the tools on the engine ----

const lens = (extra = {}) => ({ name: "What", tags: ["treats", "food", "home"], asked: true, state: "kept", builtin: false, order: 1, ...extra });
const spaces = s => s.replace(/\u00a0/g, " ");

describe("the queue's questions and the balances", () => {
  test("each item has the app's question: what lines like it are, a guess, a rule that nearly fits, or none", async () => {
    await put("ann", "lenses/what", lens());
    await put("ann", "annotations/l5", ann({ status: "reviewed", statusBy: "me", tags: { food: "me" } }));
    await put("ann", "lines/l6", line(recent(2), -100, "ANNSECRET OLD GROCER 99"));
    await put("ann", "lines/l7", line(recent(2), -100, "ANNSECRET PAINT", { seq: 5 }));
    await put("ann", "rules/r2", { name: "Paint", on: "line", when: { desc: { has: "PAINT" }, cents: { min: 5000, currency: "ZAR" } }, then: { tags: ["home"], review: true }, enabled: true, order: 2 });
    const { text, facts } = await ok(ANN, "queue"), q = Object.fromEntries(facts.items.map(i => [i.id, i.question]));
    assert.deepEqual([q.l2.ask, q.l2.because], ["Treats? (that is a guess)", "guess"]);
    assert.deepEqual([q.l6.ask, q.l6.likely], ["Food? (one like it was)", "food"]);
    assert.deepEqual([q.l7.ask, q.l7.because], ["Home? (the rule for Paint nearly fits)", "rule"]);
    assert.deepEqual([q.l1.ask, q.l1.tags], ["Which tag of What?", ["treats", "food", "home"]]);
    assert.match(text, /The tags of What: treats, food, home\./);
    assert.match(text, /id l2; ask: Treats\? \(that is a guess\)/);
  });
  test("a difference between balances is in the queue, by day, and a note settles it", async () => {
    await put("ann", "balances/b2", { account: "acc2", on: recent(2), cents: 4000, source: "upload", ref: "up1" });
    const { text, facts } = await ok(ANN, "queue");
    assert.equal(facts.gaps, 1);
    const gap = facts.items.find(i => i.kind === "gap");
    assert.deepEqual([gap.cents, gap.currency, gap.on], [-1000, "GBP", recent(2)]);
    assert.ok(facts.items.indexOf(gap) < facts.items.findIndex(i => i.id === "e1"), "before the items of its day");
    assert.match(text, /5 things to look at: 3 bank lines, 1 email, 1 difference between balances/);
    assert.match(text, /£10\.00 unexplained on ANNSECRET BANK savings 0002/);
    for (const bad of [{ by: "person", tags: ["food"] }, { by: "person", status: "reviewed" }, { by: "guess", tags: ["food"] }, { links: ["l1"] }]) await refused(ANN, "review", { items: [{ id: gap.id, ...bad }] });
    assert.match((await ok(ANN, "review", { items: [{ id: gap.id, note: "bank charge" }] })).text, /settled with that note/);
    assert.deepEqual(await got("ann", "annotations/" + gap.id), { of: "gap", tags: {}, not: [], note: "bank charge", status: "reviewed", statusBy: "me", links: [], expected: null });
    assert.equal((await ok(ANN, "queue")).facts.gaps, 0);
    await ok(ANN, "review", { items: [{ id: gap.id, by: "person", status: "new" }] });
    assert.equal((await ok(ANN, "queue")).facts.gaps, 1);
    await refused(ANN, "review", { items: [{ id: "gap-none-5", note: "x" }] });
  });
});

describe("briefing", () => {
  test("the queue, since yesterday, where things stand, the feeds, What matters now and the lists", async () => {
    const { text, facts } = await ok(ANN, "briefing");
    assert.deepEqual(facts.queue, { left: 4, lines: 3, emails: 1, gaps: 0 });
    assert.deepEqual([facts.since.from, facts.since.lines, facts.since.byRule, facts.since.newestLine], [recent(1), 2, 0, recent(1)]);
    assert.deepEqual(facts.since.moved, [{ currency: "GBP", out: 0, in: 0 }, { currency: "ZAR", out: 12845, in: 0 }]);
    assert.match(spaces(text), /Since \d+ \w+ \d{4}: 2 lines, 0 dealt with by rules\. £0\.00 out and £0\.00 in, R 128\.45 out and R 0\.00 in\./);
    assert.match(text, /ANNSECRET BANK savings 0002 stands at £50\.00, as of/);
    assert.match(text, /ANNSECRET BANK cheque 0001: no balance has come in yet/);
    assert.match(text, /The statement for ANNSECRET BANK cheque 0001 was last brought in on 1 Jan 1970, so this may be old/);
    assert.match(text, /What matters now says:\nANNSECRET first thoughts/);
    assert.deepEqual(facts.lenses.map(l => [l.lens, l.state]), [["what", "kept"], ["expected", "trial"], ["rhythm", "trial"], ["kind", "kept"]]);
    assert.deepEqual([facts.rules, facts.lastSession, facts.lastReflection], [1, "1970-01-01", null]);
    await ok(ANN, "close_session", { reviewed: 1, learned: "x", reflection: "still right" });
    assert.equal((await ok(ANN, "briefing")).facts.lastReflection, dayOf(Date.now()));
  });
  test("a person with nothing yet is told so, by every tool that reads", async () => {
    await Promise.all(ALL.map(async c => { for (const d of await corner("ann").collection(c).listDocuments()) await d.delete(); }));
    assert.match((await ok(ANN, "briefing")).text, /^No statement has been uploaded yet[\s\S]*The queue: clear[\s\S]*What matters now is not written yet[\s\S]*There has been no session yet/);
    assert.match((await ok(ANN, "queue")).text, /^The queue is clear/);
    assert.match((await ok(ANN, "summarise", { by: ["month"] })).text, /There is nothing to add up/);
    await ok(ANN, "find"); await ok(ANN, "read_note");
    await ok(ANN, "save_rule", { when: { dir: "in" }, then: {} });
  });
});

describe("summarise", () => {
  const rows = (facts, currency) => Object.fromEntries(facts.currencies.find(c => c.currency === currency).rows.map(r => [r.groups.join("+"), r.cents]));
  test("by one thing or two, one total per currency, and the rows add up to it", async () => {
    const { text, facts } = await ok(ANN, "summarise", { by: ["merchant", "card"] });
    assert.deepEqual(rows(facts, "ZAR"), { "ANNSECRET GROCER+card 7890": -12345, "ANNSECRET CAFE+no card": -500 });
    assert.deepEqual(rows(facts, "GBP"), { "ANNSECRET HARDWARE+no card": -9900 });
    assert.match(spaces(text), /^Spending from .* to now, by merchant and card\.\n£99\.00 over 1 line:[\s\S]*R 128\.45 over 2 lines:/);
    for (const by of [["weekday"], ["month"], ["account"], ["tag"], ["What"], ["kind", "rhythm"]]){
      const f = (await ok(ANN, "summarise", { by, kind: "all" })).facts;
      for (const c of f.currencies) assert.equal(c.rows.reduce((s, r) => s + r.cents, 0) + c.more.cents, c.cents, by.join());
    }
  });
  test("a guess is counted and said, a transfer is not spending, and a filter holds", async () => {
    assert.match(spaces((await ok(ANN, "summarise", { by: ["what"] })).text), /- treats: R 5\.00, 1 line, of which R 5\.00 rests on guesses/);
    await put("ann", "annotations/l1", ann({ tags: { transfer: "me" } }));
    assert.deepEqual(rows((await ok(ANN, "summarise", { by: ["what"] })).facts, "ZAR"), { treats: -500 });
    assert.match((await ok(ANN, "summarise", { by: ["what"], kind: "transfer" })).text, /came in less what went out/);
    const only = async args => (await ok(ANN, "summarise", { by: ["merchant"], ...args })).facts.currencies.reduce((n, c) => n + c.count, 0);
    assert.deepEqual([await only({ from: recent(500) }), await only({ account: "0002" }), await only({ tag: "treats" }), await only({ text: "shed" }), await only({ to: recent(3) }), await only({ kind: "income" })], [3, 1, 1, 1, 1, 1]);
  });
  test("a limit rolls the smaller groups into one, so it still adds up; a line of two tags is owned up to", async () => {
    const f = (await ok(ANN, "summarise", { by: ["merchant"], account: "0001", limit: 1 })).facts.currencies[0];
    assert.deepEqual([f.rows.length, f.more], [1, { rows: 1, cents: -500, count: 1 }]);
    await put("ann", "annotations/l1", ann({ tags: { food: "me", away: "me" } }));
    assert.match((await ok(ANN, "summarise", { by: ["tag"] })).text, /these add up to more than the total/);
  });
  test("refused: a lens that isn't there, the same thing twice, three things, days backwards", async () => {
    assert.match((await refused(ANN, "summarise", { by: ["nonsense"] })).text, /There is no lens called "nonsense"/);
    for (const args of [{ by: ["tag", "tag"] }, { by: [] }, { by: ["tag", "card", "month"] }, {}, { by: ["tag"], from: "2026-12-02", to: "2026-12-01" }]) await refused(ANN, "summarise", args);
  });
});

describe("review", () => {
  test("the person's tag is theirs, replaces its rival, and marks the item reviewed; a taken-off tag stays off", async () => {
    await put("ann", "lenses/what", lens());
    const { text, facts } = await ok(ANN, "review", { items: [{ id: "l2", by: "person", tags: ["Food", "away"], note: "with Sam" }, { id: "l3", by: "person", untag: ["income"] }, { id: "e1", by: "person", status: "reviewed" }] });
    assert.equal(facts.reviewed, 3);
    assert.match(text, /^Saved\. 3 items reviewed\. In no lens: away\./);
    assert.deepEqual(await got("ann", "annotations/l2"), ann({ tags: { food: "me", away: "me" }, note: "with Sam", status: "reviewed", statusBy: "me" }));
    assert.deepEqual(await got("ann", "annotations/l3"), ann({ not: ["income"], status: "reviewed", statusBy: "me" }));
    assert.deepEqual(await got("ann", "annotations/e1"), ann({ of: "email", status: "reviewed", statusBy: "me" }));
    await ok(ANN, "review", { items: [{ id: "l2", by: "person", status: "new" }] });
    assert.ok((await ok(ANN, "queue")).facts.items.some(i => i.id === "l2"));
  });
  test("a guess says it is one, reviews nothing, and gives way to a decision or a rule", async () => {
    await put("ann", "lenses/what", lens({ tags: ["treats", "food", "day to day"] }));
    const { text } = await ok(ANN, "review", { items: [{ id: "l1", by: "guess", tags: ["food"] }, { id: "l4", by: "guess", tags: ["food"] }, { id: "l2", by: "guess", untag: ["treats"] }] });
    assert.deepEqual(await got("ann", "annotations/l1"), ann({ tags: { food: "guess" } }));
    assert.deepEqual((await got("ann", "annotations/l4")).tags, { "day to day": "me" });
    assert.deepEqual(await got("ann", "annotations/l2"), ann());
    assert.match(text, /0 items reviewed[\s\S]*left as it was for food, since a decision or a rule beats a guess/);
    for (const bad of [{ by: "guess", tags: ["food"], status: "reviewed" }, { by: "guess", tags: ["transfer"] }, { tags: ["food"] }, { status: "reviewed" }]) await refused(ANN, "review", { items: [{ id: "l1", ...bad }] });
  });
  test("a link is kept on both items, and let go of on both", async () => {
    await ok(ANN, "review", { items: [{ id: "l1", links: ["e1", "l4"] }] });
    const links = async () => Object.fromEntries(await Promise.all(["l1", "e1", "l4"].map(async id => [id, (await got("ann", "annotations/" + id)).links])));
    assert.deepEqual(await links(), { l1: ["e1", "l4"], e1: ["l1"], l4: ["l1"] });
    assert.equal((await got("ann", "annotations/e1")).of, "email");
    assert.equal((await got("ann", "annotations/l4")).note, "ANNSECRET paint for the shed");
    await ok(ANN, "review", { items: [{ id: "l1", links: ["e1"] }] });
    assert.deepEqual(await links(), { l1: ["e1"], e1: ["l1"], l4: [] });
    for (const to of ["l1", "nope", "gap-x-1"]) await refused(ANN, "review", { items: [{ id: "l1", links: [to] }] });
  });
  test("all or none: one bad item and nothing is saved", async () => {
    await put("ann", "lenses/what", lens());
    const was = await everything("ann"), good = { id: "l1", by: "person", tags: ["food"] };
    for (const bad of [{ id: "nope", by: "person", tags: ["food"] }, { id: "l2" }, { id: "l1", note: "again" }, { id: "l2", by: "person", tags: ["food", "home"] }, { id: "l2", by: "person", tags: ["food"], untag: ["food"] },
      { id: "l2", by: "person", tags: ["!!"] }, { id: "b1", note: "x" }, { id: "up1", note: "x" }]) await refused(ANN, "review", { items: [good, bad] });
    assert.deepEqual(await everything("ann"), was);
  });
});

describe("a transfer between two accounts", () => {
  // A card paid from the cheque account, l3's day, and the card's own line for it a day later.
  const paid = (extra = {}) => put("ann", "lines/p1", line(recent(2), -70000, "ANNSECRET MOVE", extra)), card = (id, extra = {}) => put("ann", "lines/" + id, line(recent(1), 70000, "ANNSECRET THANKS", { account: "card", seq: 9, ...extra }));
  beforeEach(async () => { await put("ann", "accounts/card", { name: "ANNSECRET BANK credit card", bank: "ANNSECRET", type: "credit", currency: "ZAR" }); await paid(); await card("p2"); });
  const kinds = async () => (await ok(ANN, "summarise", { by: ["kind"], kind: "all" })).facts.currencies.find(c => c.currency === "ZAR").rows.reduce((o, r) => ({ ...o, [r.groups[0]]: r.cents }), {});

  test("the queue asks whether two lines are the same money, and yes makes them one: reviewed, and in no total", async () => {
    const q = Object.fromEntries((await ok(ANN, "queue")).facts.items.map(i => [i.id, i.question]));
    assert.deepEqual([q.p1.because, q.p1.halves, q.p2.halves], ["transfer", ["p2"], ["p1"]]);
    assert.match(q.p1.ask, /^Is it the same money as ANNSECRET THANKS on ANNSECRET BANK credit card, .*id p2\?/);
    assert.equal(q.l1.because, "");
    const was = await kinds(), { text, facts } = await ok(ANN, "review", { items: [{ id: "p2", by: "person", other_half: "p1", note: "card" }] });
    assert.match(text, /one transfer, and both are reviewed/); assert.equal(facts.reviewed, 1);
    const half = other => ann({ tags: { transfer: "me:link" }, links: [other], status: "reviewed", statusBy: "me" });
    assert.deepEqual(await got("ann", "annotations/p1"), half("p2")); assert.deepEqual(await got("ann", "annotations/p2"), { ...half("p1"), note: "card" });
    assert.deepEqual([(await kinds()).spending - was.spending, was.income - (await kinds()).income, (await kinds()).transfer], [70000, 70000, 0]);
    assert.ok(!(await ok(ANN, "queue")).facts.items.some(i => /^p/.test(i.id)));
    assert.match((await ok(ANN, "find", { text: "move" })).text, /transfer \(decided, with its other half\); linked to p2/);
  });
  test("where two fit, both are named; none of these is remembered and the usual question follows", async () => {
    await card("p3");
    const ask = async id => (await ok(ANN, "queue")).facts.items.find(i => i.id === id).question;
    assert.deepEqual((await ask("p1")).halves.sort(), ["p2", "p3"]);
    assert.match((await ok(ANN, "review", { items: [{ id: "p1", by: "person", not_other_half: ["p2", "p3"] }] })).text, /not the same money/);
    assert.deepEqual(await got("ann", "annotations/p1"), ann({ not: ["link:p2", "link:p3"] }));
    assert.equal((await ask("p1")).because, ""); assert.equal((await ask("p2")).because, "");
  });
  test("undone, or half of it given another kind or other links, both let go", async () => {
    const pair = () => ok(ANN, "review", { items: [{ id: "p1", by: "person", other_half: "p2" }, { id: "p2", by: "person", other_half: "p1" }] });
    for (const undo of [{ by: "person", not_other_half: ["p2"] }, { by: "person", tags: ["spending"] }, { links: [] }, { links: ["e1"] }]){
      await pair(); await ok(ANN, "review", { items: [{ id: "p1", ...undo }] });
      const [a, b] = [await got("ann", "annotations/p1"), await got("ann", "annotations/p2")];
      assert.ok(!("transfer" in a.tags) && !a.links.includes("p2"), JSON.stringify([undo, a]));
      assert.deepEqual(b, ann({ not: ["link:p1"] }), JSON.stringify(undo));
    }
    await pair(); await ok(ANN, "review", { items: [{ id: "p1", by: "person", tags: ["away"] }] });
    assert.deepEqual((await got("ann", "annotations/p1")).tags, { transfer: "me:link", away: "me" });
    assert.deepEqual((await got("ann", "annotations/p2")).links, ["p1"]);
  });
  test("refused: a guess, two amounts, one account, an email, half of another; and nothing is saved", async () => {
    await Promise.all([card("p3"), card("p4", { cents: 69999 }), card("p5", { account: "acc1" }), card("p6", { account: "acc2" })]);
    await ok(ANN, "review", { items: [{ id: "p1", by: "person", other_half: "p2" }] });
    const was = await everything("ann");
    for (const [id, other_half, by = "person"] of [["p1", "p3"], ["p3", "p1"], ["p3", "p3"], ["p3", "e1"], ["p3", "nope"], ["l1", "p4"], ["p1", "p5"], ["p1", "p6"], ["p1", "p2", "guess"]]) await refused(ANN, "review", { items: [{ id, by, other_half }] });
    await refused(ANN, "review", { items: [{ id: "p1", by: "person", other_half: "p2", tags: ["away"] }] });
    assert.deepEqual(await everything("ann"), was);
  });
  test("one the app matched is said as that and not as a rule, and outlives the rules", async () => {
    for (const [id, o] of [["p1", "p2"], ["p2", "p1"]]) await put("ann", "annotations/" + id, ann({ tags: { transfer: "link" }, links: [o], status: "auto", statusBy: "link" }));
    const { text, facts } = await ok(ANN, "briefing");
    assert.deepEqual([facts.since.byRule, facts.since.matched], [0, 1]);
    assert.match(text, /0 dealt with by rules, 1 matched as transfers between accounts\./);
    assert.match((await ok(ANN, "find", { text: "thanks" })).text, /transfer \(matched with its other half\); linked to p1; dealt with: matched as a transfer/);
    await ok(ANN, "save_rule", { when: { desc: { has: "MOVE" } }, then: { tags: ["spending"] }, save: true });
    assert.deepEqual((await got("ann", "annotations/p1")).tags, { transfer: "link" });
  });
  test("a card's balance is said as what is owed", async () => {
    const say = async cents => { await put("ann", "balances/c", { account: "card", on: recent(1), cents, source: "upload", ref: "up1" }); return ok(ANN, "briefing"); };
    const { text, facts } = await say(-123400);
    assert.match(spaces(text), /R 1 234\.00 is owed on ANNSECRET BANK credit card, as of/); assert.equal(facts.accounts.find(a => a.type === "credit").cents, -123400);
    assert.match(spaces((await say(5000)).text), /ANNSECRET BANK credit card is R 50\.00 in credit, as of/);
    assert.match((await say(0)).text, /Nothing is owed on ANNSECRET BANK credit card, as of/);
  });
});

describe("rules", () => {
  const food = { when: { merchant: { has: "grocer" } }, then: { tags: ["food"] } };
  test("says what it would do and writes nothing, then does it, over history too", async () => {
    await put("ann", "lines/l6", line(recent(30), -200, "ANNSECRET GROCER 2", { merchant: "ANNSECRET GROCER 2" }));
    const was = await everything("ann"), dry = await ok(ANN, "save_rule", food);
    assert.match(dry.text, /^When the merchant contains “grocer”, tag it food and mark it reviewed\. It fits 2 lines so far, and saving it would change 2 lines\. Such as ANNSECRET GROCER, ANNSECRET GROCER 2\. In no lens: food\. Nothing is saved yet\.$/);
    assert.deepEqual([dry.facts.saved, dry.facts.fits, dry.facts.wouldChange], [false, 2, 2]);
    assert.deepEqual(await everything("ann"), was);
    const { facts } = await ok(ANN, "save_rule", { ...food, save: true }), { from, ...doc } = await got("ann", "rules/" + facts.rule);
    assert.deepEqual(doc, { name: "grocer", on: "line", when: { merchant: { has: "grocer" } }, then: { tags: ["food"], review: true }, enabled: true, order: 2 });
    assert.equal(from.how, "session");
    assert.equal(facts.changed, 2);
    assert.deepEqual(await got("ann", "annotations/l6"), ann({ tags: { food: "rule:" + facts.rule }, status: "auto", statusBy: "rule:" + facts.rule }));
    assert.match((await refused(ANN, "save_rule", { ...food, save: true })).text, /already a rule that does exactly that/);
  });
  test("changing one or switching it off cleans up after itself, and a decision is never touched", async () => {
    await ok(ANN, "review", { items: [{ id: "l1", by: "person", tags: ["party"], untag: ["food"] }] });
    const mine = await got("ann", "annotations/l1"), { facts } = await ok(ANN, "save_rule", { when: { dir: "out" }, then: { tags: ["food"] }, save: true });
    assert.deepEqual(await got("ann", "annotations/l1"), mine);
    assert.equal((await got("ann", "annotations/l5")).tags.food, "rule:" + facts.rule);
    assert.deepEqual((await got("ann", "annotations/l4")).status, "reviewed");
    await ok(ANN, "save_rule", { id: facts.rule, when: { desc: { has: "CAFE" } }, save: true });
    assert.deepEqual([(await got("ann", "annotations/l5")).status, (await got("ann", "annotations/l5")).tags], ["new", {}]);
    assert.match((await ok(ANN, "save_rule", { id: facts.rule, enabled: false, save: true })).text, /It is switched off/);
    assert.deepEqual((await got("ann", "annotations/l2")).status, "new");
    assert.deepEqual((await got("ann", "rules/" + facts.rule)).when, { desc: { has: "CAFE" } });
    assert.equal((await got("ann", "rules/r1")).name, "ANNSECRET");
  });
  test("an amount says its currency and fits only that one", async () => {
    assert.match((await refused(ANN, "save_rule", { when: { cents: { max: 20000 } }, then: {} })).text, /Which currency is the amount in: GBP or ZAR\?/);
    assert.equal((await ok(ANN, "save_rule", { when: { cents: { max: 20000, currency: "zar" } }, then: {} })).facts.fits, 3);
    assert.equal((await ok(ANN, "save_rule", { when: { cents: { max: 20000 }, account: "savings" }, then: {} })).facts.fits, 1);
    assert.match((await refused(ANN, "save_rule", { when: { cents: { max: 1, currency: "ZAR" }, account: "savings" }, then: {} })).text, /is in GBP/);
    assert.match((await refused(ANN, "save_rule", { when: { cents: { max: 1, currency: "USD" } }, then: {} })).text, /No account is in USD/);
    assert.match((await refused(ANN, "save_rule", { when: { account: "BANK" }, then: {} })).text, /^Which account: /);
  });
  test("a rule about emails sees emails only", async () => {
    const { facts } = await ok(ANN, "save_rule", { on: "email", when: { from: { has: "utilities" } }, then: { tags: ["home"] }, save: true });
    assert.deepEqual((await got("ann", "annotations/e1")).tags, { home: "rule:" + facts.rule });
    await refused(ANN, "save_rule", { on: "email", when: { merchant: { has: "x" } }, then: {} });
    await refused(ANN, "save_rule", { when: { from: { has: "x" } }, then: {} });
  });
  test("refused: nothing to look for, nothing to do, two tags of a lens, a pattern, a rule that isn't there", async () => {
    await put("ann", "lenses/what", lens());
    const was = await everything("ann");
    for (const bad of [{ when: {}, then: {} }, { when: { merchant: {} }, then: {} }, { when: { dir: "in" }, then: { review: false } }, { when: { dir: "in" }, then: { tags: ["food", "home"] } }, { when: { dir: "in" }, then: { tags: ["spending", "transfer"] } },
      { when: { desc: { matches: ".*" } }, then: {} }, { when: { days: { from: 0, to: 40 } }, then: {} }, { when: { cents: { min: -5 } }, then: {} }, { when: { cents: { min: 5, max: 1, currency: "ZAR" } }, then: {} }, { id: "nope", enabled: false }, { then: {} }, { when: { dir: "in" }, then: { expected: "nope" } }])
      await refused(ANN, "save_rule", { ...bad, save: true });
    assert.deepEqual(await everything("ann"), was);
  });
  test("hundreds of lines at once, and a decision made on the phone meanwhile stands", async () => {
    await Promise.all(Array.from({ length: 450 }, (_, i) => put("ann", "lines/m" + i, line(recent(10 + i % 5), -100, "MANY " + i, { seq: i }))));
    const store = storeFor(db, "ann"), slow = { ...store, changeAll: async (c, ids, fn) => { if (ids.includes("m7")) await put("ann", "annotations/m7", ann({ status: "reviewed", statusBy: "me", tags: { mine: "me" } })); return store.changeAll(c, ids, fn); } };
    const { saveRule } = await import("./changing.js");
    const { structuredContent: facts } = await saveRule(slow, { when: { desc: { starts: "MANY" } }, then: { tags: ["bulk"], review: true }, save: true });
    assert.equal(facts.wouldChange, 450);
    assert.deepEqual(await got("ann", "annotations/m7"), ann({ status: "reviewed", statusBy: "me", tags: { mine: "me", bulk: "rule:" + facts.rule } }));
    assert.equal((await corner("ann").collection("annotations").where("status", "==", "auto").count().get()).data().count, 450);
  });
});

describe("lenses", () => {
  test("a new one starts on trial and changes no item; a starting one is stored once changed", async () => {
    const was = await everything("ann", ["annotations"]);
    assert.match((await ok(ANN, "save_lens", { lens: "Who", tags: ["me", "her"] })).text, /^Who, on trial: me, her\. This is a new lens\. Nothing is saved yet\.$/);
    const { facts } = await ok(ANN, "save_lens", { lens: "Who", tags: ["me", "her"], save: true });
    assert.deepEqual(await got("ann", "lenses/" + facts.lens), { name: "Who", tags: ["me", "her"], asked: false, state: "trial", builtin: false, order: 4 });
    await ok(ANN, "save_lens", { lens: "who", state: "kept", asked: true, name: "Whose", save: true });
    assert.deepEqual(await got("ann", "lenses/" + facts.lens), { name: "Whose", tags: ["me", "her"], asked: true, state: "kept", builtin: false, order: 4 });
    await ok(ANN, "save_lens", { lens: "Rhythm", state: "retired", save: true });
    assert.deepEqual([(await got("ann", "lenses/rhythm")).state, (await got("ann", "lenses/rhythm")).tags.length], ["retired", 3]);
    assert.deepEqual(await everything("ann", ["annotations"]), was);
  });
  test("items holding two of its tags are listed, and settled by the person's choice before it is saved", async () => {
    await put("ann", "annotations/l1", ann({ tags: { me: "me", her: "guess" } }));
    const { text, facts } = await refusedOrNot("save_lens", { lens: "Who", tags: ["me", "her"], save: true });
    assert.equal(facts.saved, false);
    assert.match(text, /Not saved: 1 item has more than one of its tags[\s\S]*ANNSECRET GROCER[\s\S]*choose: me or her/);
    assert.equal((await corner("ann").collection("lenses").get()).size, 1);
    assert.equal((await ok(ANN, "save_lens", { lens: "Who", tags: ["me", "her"], keep: [{ id: "l1", tag: "food" }], save: true })).facts.saved, false);
    assert.equal((await ok(ANN, "save_lens", { lens: "Who", tags: ["me", "her"], keep: [{ id: "l1", tag: "her" }], save: true })).facts.settled, 1);
    assert.deepEqual((await got("ann", "annotations/l1")).tags, { her: "me" });
  });
  const refusedOrNot = (name, args) => ok(ANN, name, args);
  test("refused: Kind, Kind's tags, and a name that is taken", async () => {
    for (const bad of [{ lens: "Kind", tags: ["a"] }, { lens: "Who", name: "kind" }, { lens: "Who", tags: ["transfer"] }, { lens: "What", name: "rhythm" }]) await refused(ANN, "save_lens", { ...bad, save: true });
  });
});

describe("expected items", () => {
  test("says which lines look like it, then keeps it as the spec has it", async () => {
    const args = { item: "Salary", when: { desc: { has: "salary" } }, every: "month", days: { from: 25, to: 28 }, account: "cheque", cents: { min: 2000000, max: 3000000 } };
    const dry = await ok(ANN, "save_expected", args);
    assert.match(spaces(dry.text), /^Salary: every month, on day 25 to 28 of the month, R 20 000 to R 30 000, on ANNSECRET BANK cheque 0001, when the description contains “salary”\. 1 line so far looks like it, in 1 month: .*R 25 000\.00\. Nothing is saved yet\.$/);
    const { facts } = await ok(ANN, "save_expected", { ...args, save: true });
    assert.deepEqual(await got("ann", "expected/" + facts.expected), { name: "Salary", when: { desc: { has: "salary" } }, every: "month", days: { from: 25, to: 28 }, account: "acc1", cents: { min: 2000000, max: 3000000, currency: "ZAR" }, active: true });
    await ok(ANN, "save_expected", { item: "salary", active: false, save: true });
    assert.equal((await got("ann", "expected/" + facts.expected)).active, false);
    assert.equal((await corner("ann").collection("expected").get()).size, 2);
    await ok(ANN, "save_rule", { when: { desc: { has: "salary" } }, then: { expected: facts.expected }, save: true });
    assert.equal((await got("ann", "annotations/l3")).expected, facts.expected);
  });
  test("refused: too little said, an amount in no known currency, an account it doesn't fit", async () => {
    for (const bad of [{ item: "Rent" }, { item: "Rent", when: { dir: "out" } }, { item: "Rent", when: { dir: "out" }, every: "daily" }, { item: "Rent", when: { dir: "out" }, every: "month", cents: { max: 5 } }, { item: "Rent", when: { dir: "out" }, every: "month", account: "nope" }])
      await refused(ANN, "save_expected", { ...bad, save: true });
  });
});

test("the engine here is the app's, to the letter, and a gap has the id the app gives it", async () => {
  assert.equal(fs.readFileSync(new URL("engine.js", import.meta.url), "utf8"), fs.readFileSync(new URL("../engine.js", import.meta.url), "utf8"));
  const lines = withCurrency([line("2026-12-01", -100, "A", { id: "a", balance: 900 }), line("2026-12-02", -100, "B", { id: "b", balance: 700 })], () => "ZAR");
  assert.deepEqual(gaps("acc1", lines, []).map(gapId), ["gap-b--100"]);
});
