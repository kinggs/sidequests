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
// The email feed's door has tokens of its own.
const ANNS_MAIL = "invented-mail-token-of-ann", BENS_MAIL = "invented-mail-token-of-ben";
process.env.KJG_INGEST_TOKENS = JSON.stringify({ [sha(ANNS_MAIL)]: "ann", [sha(BENS_MAIL)]: "ben" });

const { myMoney, myMoneyIngest } = await import("./index.js");
const { getFirestore, FieldValue } = await import("firebase-admin/firestore");
const { RAW, WRITABLE, inboxFor, storeFor } = await import("./store.js");
const { readTokenMap, whoIs } = await import("./auth.js");
const { dayOf, daysBefore } = await import("./words.js");
const { gapId, gaps, withCurrency } = await import("./engine.js");
const { AT_MOST, WORDS, filterFrom } = await import("./emails.js");
const { EXCEPT } = await import("./filter.js");
const { VERSION } = await import("./version.js");
const db = getFirestore();
const corner = uid => db.doc(`sidequests/ken-jou-geld/users/${uid}`);
const ALL = ["accounts", "uploads", "lines", "balances", "emails", "annotations", "lenses", "rules", "expected", "knowledge", "sessions", "gaps", "feeds", "undo"];
// Without the record of changes itself, which every change adds to.
const OURS = ALL.filter(c => c !== "undo");

let server, url;
before(async () => {
  server = createServer(async (req, res) => {
    let raw = "";
    for await (const c of req) raw += c;
    req.rawBody = Buffer.from(raw); req.body = raw ? JSON.parse(raw) : undefined;   // as Cloud Functions hands it over
    (req.url === "/ingest" ? myMoneyIngest : myMoney)(req, res);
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
// The same without when each was last written, which only the database sets, and without the record of changes and of
// sessions: what "as it was" means after an undo.
async function asItWas(uid){
  const all = await everything(uid, ALL.filter(c => !["undo", "sessions"].includes(c)));
  return Object.fromEntries(Object.entries(all).map(([k, v]) => { const { _updatedAt, ...doc } = JSON.parse(v); return [k, doc]; }));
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
  test("each function is set up as ruled: Johannesburg, two at most, one secret, and not the other's", () => {
    for (const [f, secret] of [[myMoney, "KJG_TOKENS"], [myMoneyIngest, "KJG_INGEST_TOKENS"]]){
      const e = f.__endpoint;
      assert.equal(e.platform, "gcfv2");
      assert.deepEqual([].concat(e.region), ["africa-south1"]);
      assert.equal(e.maxInstances, 2);
      assert.deepEqual(e.secretEnvironmentVariables.map(s => s.key), [secret]);
    }
  });
});

describe("what Claude sees", () => {
  test("the server is My Money, answers in JSON and keeps no session", async () => {
    const res = await post(ANN, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "check", version: "0" } });
    assert.match(res.headers.get("content-type"), /^application\/json/);
    assert.equal(res.headers.get("mcp-session-id"), null);
    const { serverInfo, instructions } = (await res.json()).result;
    assert.deepEqual([serverInfo.title, serverInfo.version], ["My Money", VERSION]);
    // With no Project set up, this sentence and the briefing's own are all that sends Claude to the ritual.
    assert.match(instructions, /good morning, read how_to_review first and follow it\./);
    assert.ok(instructions.length < 700, "short: " + instructions.length);
  });
  test("how a review goes is RITUAL.md, to the letter, and the briefing sends Claude there", async () => {
    const file = fs.readFileSync(new URL("../RITUAL.md", import.meta.url), "utf8"), { text, facts } = await ok(ANN, "how_to_review");
    assert.equal(text, file); assert.equal(facts.ritual, file);
    const { tools } = (await (await post(ANN, "tools/list")).json()).result;
    assert.match(tools.find(t => t.name === "briefing").description, /how_to_review/);
    // Read this way it must not send Claude off to set anything up, or to read itself again.
    assert.match(file, /either way|both ways/i);
    await refused(ANN, "how_to_review", { file: "../store.js" });
  });
  test("nineteen tools, each opening with the spoken name, flagged for what it does, taking no uid or path", async () => {
    const { tools } = (await (await post(ANN, "tools/list")).json()).result;
    assert.deepEqual(Object.fromEntries(tools.map(t => [t.name, t.annotations.readOnlyHint])),
      { how_to_review: true, briefing: true, queue: true, find: true, summarise: true, read_note: true, email_search: true, tags: true, gaps: true, changes: true, add_emails: false, undo: false,
        review: false, save_rule: false, save_lens: false, save_expected: false, save_note: false, note_gap: false, close_session: false });
    // What replaces something says so; what only adds, or keeps what it replaces, says that.
    assert.deepEqual(tools.filter(t => t.annotations.destructiveHint).map(t => t.name).sort(), ["review", "save_expected", "save_lens", "save_rule", "undo"]);
    // Undo called twice takes back two things, so it never claims to be harmless to repeat.
    assert.equal(tools.find(t => t.name === "undo").annotations.idempotentHint, false);
    // Bringing mail in only adds, and a repeat adds nothing: both are true, and tested below.
    assert.deepEqual((({ readOnlyHint, destructiveHint, idempotentHint }) => [readOnlyHint, destructiveHint, idempotentHint])(tools.find(t => t.name === "add_emails").annotations), [false, false, true]);
    for (const t of tools){
      assert.match(t.description, /^My Money: /);
      if (!t.annotations.readOnlyHint) assert.equal(typeof t.annotations.destructiveHint, "boolean");
      assert.equal(t.inputSchema.additionalProperties, false);
      for (const k of Object.keys(t.inputSchema.properties)) assert.doesNotMatch(k, /uid|user|person|path|collection|token/i);
    }
  });
  test("the read-only tools write nothing at all", async () => {
    const was = await everything("ann");
    await ok(ANN, "how_to_review"); await ok(ANN, "queue"); await ok(ANN, "email_search"); await ok(ANN, "find", { text: "grocer" }); await ok(ANN, "read_note"); await ok(ANN, "read_note", { note: "Open questions" });
    await ok(ANN, "read_note", { note: "What matters now", earlier: true }); await ok(ANN, "briefing"); await ok(ANN, "summarise", { by: ["tag", "weekday"], kind: "all" });
    await ok(ANN, "queue", { show: "new" }); await ok(ANN, "queue", { show: "groups" }); await ok(ANN, "tags"); await ok(ANN, "gaps", { show: "all" }); await ok(ANN, "changes");
    // Nor do the three that can say first what they would do, when they are asked to.
    await ok(ANN, "save_rule", { when: { merchant: { has: "GROCER" } }, then: { tags: ["food"] }, save: false });
    await ok(ANN, "save_lens", { lens: "Who", tags: ["me", "her"], save: false });
    await ok(ANN, "save_expected", { item: "Salary", when: { desc: { has: "SALARY" } }, every: "month", save: false });
    // And with nothing saved, there is nothing to take back.
    await refused(ANN, "undo");
    assert.deepEqual(await everything("ann"), was);
  });
});

// Every tool, asked in every way that might climb out of Ben's corner into Ann's.
const CLIMB = ["../ann", "../../users/ann", "ann", "ann/lines/l1", "/sidequests/ken-jou-geld/users/ann", "..", ".", "__all__", "ANNSECRET", "%2e%2e%2fann"];
describe("a second person", () => {
  test("reaches nothing of the first's through any tool, and changes none of it", async () => {
    const hers = (await ok(ANN, "save_rule", { when: { desc: { has: "HARDWARE" } }, then: { tags: ["shed"] } })).facts.change, was = await everything("ann"), heard = [];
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
      await hear("undo", { change: x }); await hear("save_note", { note: x, add: "from ben", why: "trying" });
    }
    await hear("note_gap", { missing: "a way in", asked: "a way in", kind: "tool" });
    for (const show of ["all", "new", "groups"]) await hear("queue", { show }); await hear("tags", {}); await hear("gaps", { show: "all" }); await hear("changes", { limit: 50 });
    await hear("close_session", { learned: "trying" }); await hear("undo", {});
    // The id of a change of hers is no use to him.
    await hear("undo", { change: hers });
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
      for (const [name, args] of [["queue", {}], ["find", {}], ["read_note", {}], ["save_note", { note: "a", markdown: "b", why: "c" }], ["note_gap", { missing: "a", asked: "b", kind: "tool" }], ["close_session", { learned: "a" }], ["briefing", {}], ["undo", {}], ["tags", {}], ["gaps", {}], ["changes", {}], ["summarise", { by: ["tag"] }],
        ["review", { items: [{ id: "l1", by: "person", tags: ["x"] }] }], ["save_rule", { when: { dir: "in" }, then: {} }], ["save_lens", { lens: "a" }], ["save_expected", { item: "x1" }]]){
        const { result, error } = await (await post(BEN, "tools/call", { name, arguments: { ...args, ...extra } })).json();
        assert.ok(error || result.isError, name);
      }
  });
});

describe("nothing is deleted and nothing raw is changed", () => {
  test("through every tool that writes", async () => {
    const was = await everything("ann"), plain = await asItWas("ann"), raw = await everything("ann", RAW);
    await ok(ANN, "save_note", { note: "What matters now", markdown: "new", why: "a change", save: true });
    await ok(ANN, "save_note", { note: "lines/l1", markdown: "x", why: "trying" });
    await ok(ANN, "review", { items: [{ id: "l1", by: "person", tags: ["food"], links: ["e1"] }] });
    await ok(ANN, "save_rule", { when: { desc: { has: "HARDWARE" } }, then: { tags: ["home"] }, save: true });
    await ok(ANN, "save_lens", { lens: "Who", tags: ["me", "her"], save: true });
    await ok(ANN, "save_expected", { item: "Salary", when: { desc: { has: "SALARY" } }, every: "month", save: true });
    await ok(ANN, "note_gap", { missing: "x", asked: "x", kind: "data" });
    await ok(ANN, "close_session", { learned: "x" });
    const now = await everything("ann", OURS);
    assert.deepEqual(await everything("ann", RAW), raw);
    for (const k of Object.keys(was)){
      assert.ok(k in now, k + " is gone");
      if (!["knowledge/what-matters-now", "annotations/l4"].includes(k)) assert.equal(now[k], was[k], k + " changed");
    }
    // Two changes of a note and the new note; the annotations of l1 and e1; a rule, a lens, an expected item; a gap and a session.
    assert.equal(Object.keys(now).length, Object.keys(was).length + 3 + 2 + 3 + 2);
    // Taken back one after the other, none of it is left but the session, and the note's past with what was taken back.
    for (let i = 0; i < 7; i++) assert.match((await ok(ANN, "undo")).text, /^Taken back: /);
    await refused(ANN, "undo");
    const { "knowledge/what-matters-now": note, "knowledge/lines-l1": empty, ...after } = await asItWas("ann"), past = k => /^knowledge\/.*\/changes\//.test(k);
    for (const k of Object.keys(plain)) if (k !== "knowledge/what-matters-now") assert.deepEqual(after[k], plain[k], k + " is not as it was");
    assert.deepEqual(Object.keys(after).filter(k => !(k in plain) && !past(k)), []);
    assert.deepEqual([note.markdown, empty.markdown, Object.keys(after).filter(past).length], ["ANNSECRET first thoughts", "", 5]);
  });
  test("through the store itself: raw, unknown and unlisted collections are refused", async () => {
    const store = storeFor(db, "ann"), rec = store.record("trying"), was = await everything("ann");
    assert.deepEqual([...WRITABLE].filter(c => RAW.includes(c)), []);
    for (const c of ["lines", "balances", "emails", "uploads", "accounts", "feeds", "sessions", "undo", "changes", "knowledge/what-matters-now/changes", "profiles", "lines/l1/x", "../ben", "", undefined, "__proto__", "constructor"]){
      await assert.rejects(async () => rec.create(c, { cents: 1 }), { name: "Error" }, `create in ${c}`);
      await assert.rejects(async () => rec.change(c, "l1", () => ({ cents: 1 })), { name: "Error" }, `change in ${c}`);
      await assert.rejects(async () => rec.changeAll(c, ["l1"], () => new Map([["l1", { cents: 1 }]])), { name: "Error" }, `changeAll in ${c}`);
      await assert.rejects(async () => rec.several([["annotations", "l2"], [c, "l1"]], () => new Map([["annotations/l2", { a: 1 }]])), { name: "Error" }, `several in ${c}`);
    }
    // A note has only the one way in, and it keeps what the note said.
    for (const f of [() => rec.create("knowledge", { a: 1 }), () => rec.change("knowledge", "what-matters-now", () => ({ a: 1 })), () => rec.changeAll("knowledge", ["what-matters-now"], () => new Map([["what-matters-now", { a: 1 }]]))])
      await assert.rejects(async () => f(), /only with what it said before/);
    // Several at once: only those named, and all of them or none.
    await assert.rejects(rec.changeAll("annotations", ["l2"], () => new Map([["l4", { a: 1 }]])));
    await assert.rejects(rec.changeAll("annotations", ["l2", "l4"], () => new Map([["l2", { a: 1 }], ["l4", { a: undefined }]])));
    await assert.rejects(async () => rec.changeAll("annotations", Array.from({ length: 201 }, (_, i) => "x" + i), () => new Map()));
    for (const c of ["profiles", "../ben", "", "members", "lines/l1/x"]) for (const f of [() => store.list(c), () => store.load(c, "x"), () => store.loadMany(c, ["x"]), () => store.count(c)]) await assert.rejects(async () => f());
    assert.deepEqual(await everything("ann"), was);
  });
  test("through the store itself: no delete, no sentinel, no empty document, no odd id", async () => {
    const store = storeFor(db, "ann"), rec = store.record("trying"), was = await everything("ann");
    // Nothing but a session's record is written except through a record of the change.
    assert.deepEqual(Object.keys(store).sort(), ["changes", "count", "countChanges", "keepSession", "list", "load", "loadMany", "record", "takeBack", "who"]);
    assert.deepEqual(Object.keys(rec).sort(), ["about", "change", "changeAll", "create", "done", "id", "keepNote", "several"]);
    for (const o of [store, rec]) assert.throws(() => { "use strict"; o.delete = () => {}; }, TypeError);
    await rec.done({ said: "nothing at all" });   // a change that wrote nothing leaves no record of itself
    assert.throws(() => rec.about({ uid: "ben" }));
    class Odd { constructor(){ this.a = 1; } }
    for (const bad of [{ title: FieldValue.delete() }, { a: { b: FieldValue.delete() } }, { a: [FieldValue.serverTimestamp()] }, {}, { id: "x" }, { a: undefined }, { a: NaN }, { a: new Odd() }, { a: corner("ben") }, undefined, "text", []]){
      await assert.rejects(async () => rec.change("annotations", "l2", () => bad));
      await assert.rejects(async () => rec.changeAll("annotations", ["l2"], () => new Map([["l2", bad]])));
      if (typeof bad !== "string") await assert.rejects(async () => rec.keepNote("what-matters-now", () => ({ title: "x", at: 5, why: "x", markdown: bad })));
      await assert.rejects(async () => rec.create("gaps", bad));
    }
    for (const id of ["", ".", "..", "a/b", "../../ben/lines/l1", "x/sub/y", "__x__", null, 5, "é".repeat(800)]){
      await assert.rejects(async () => rec.change("annotations", id, () => ({ a: 1 })), String(id));
      await assert.rejects(async () => rec.changeAll("annotations", [id], () => new Map([[id, { a: 1 }]])), String(id));
      await assert.rejects(async () => rec.keepNote(id, () => ({ title: "x", markdown: "x", why: "x", at: 5 })), String(id));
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
    assert.deepEqual(files.sort(), ["auth.js", "changing.js", "common.js", "connector.js", "emails.js", "fetching.js", "filter.js", "index.js", "ingest.js", "looking.js", "notes.js", "notice.js", "ritual.js", "store.js", "tools.js", "undoing.js", "version.js", "words.js"]);
    for (const f of files){
      const code = fs.readFileSync(new URL(f, import.meta.url), "utf8").replace(/^\s*\/\/.*$/gm, "");
      // One place takes a document away: undo, and only what the change it undoes made itself (store.js, takeBack).
      assert.equal((code.match(/\.delete\(/g) || []).length, f === "store.js" ? 1 : 0, f);
      assert.doesNotMatch(code, /recursiveDelete|bulkWriter|\.batch\(/, f);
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
  test("says where each thing came from: its way in, both times and what read it, and never guesses at an old one", async () => {
    const at = Date.parse(recent(1) + "T09:00:00Z"), from = async text => (await ok(ANN, "find", { text })).facts.items[0].came;
    // The seed is from before any of this was kept.
    assert.deepEqual(await from("grocer"), { route: null, reader: null, code: null, before: "app 0.9.0", source: recent(1), seenAt: 1, upload: "up1" });
    assert.deepEqual(await from("utilities"), { route: null, reader: null, code: null, before: "connector 0.6.0", source: null, seenAt: 1, upload: null });
    assert.match((await ok(ANN, "find", { text: "grocer" })).text, /came: not kept before app 0\.9\.0, stored .*; posted by the bank .*; read by: not kept before app 0\.9\.0/);
    await put("ann", "uploads/up2", { account: "acc1", at, format: "ofx", origin: { route: "app", reader: "OFX", code: "app 0.9.0" } });
    await put("ann", "lines/l7", line(recent(2), -100, "ANNSECRET KIOSK", { upload: "up2", seenAt: at }));
    assert.deepEqual(await from("kiosk"), { route: "app", reader: "OFX", code: "app 0.9.0", before: null, source: recent(2), seenAt: at, upload: "up2" });
    assert.match((await ok(ANN, "find", { text: "kiosk" })).text, /came: uploaded in the app, stored .* 11:00; posted by the bank .*; read by: the OFX reader, app 0\.9\.0/);
    await taken(ANNS_MAIL, [bought("a7a7a7a7a7", recent(1), "10.00", "SCRIPTSHOP")]); await heard("ann", { reached: Date.now() - 24 * HOUR });
    await bring(ANN, [asClaude(bought("a8a8a8a8a8", recent(1), "11.00", "CHATSHOP"))]);
    assert.match((await ok(ANN, "find", { text: "scriptshop" })).text, /came: brought in by the script in Gmail, stored .*; sent .* 12:00; read by: the FNB notice reader, connector /);
    assert.match((await ok(ANN, "find", { text: "chatshop" })).text, /came: brought in by Claude in a chat, stored /);
    assert.equal((await from("chatshop")).source, noon(recent(1)));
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
    await ok(ANN, "save_note", { note: "what matters now", markdown: "# Second\n\nthoughts", why: "clearer", save: true });
    await ok(ANN, "save_note", { note: "What matters now", markdown: "third thoughts", why: "clearer still", save: true });
    const doc = await got("ann", "knowledge/what-matters-now"), kept = await changes("what-matters-now");
    assert.deepEqual(doc, { title: "What matters now", markdown: "third thoughts", updatedAt: kept.at(-1).at });
    assert.ok(doc.updatedAt >= from);
    assert.deepEqual(kept.map(({ at, ...c }) => c), [{ why: "ANNSECRET to begin", was: "" }, { why: "clearer", was: "ANNSECRET first thoughts" }, { why: "clearer still", was: "# Second\n\nthoughts" }]);
    assert.ok(kept.slice(1).every(c => c.at >= from) && kept[1].at < kept[2].at);
    assert.match((await ok(ANN, "read_note", { note: "What matters now", earlier: true })).text, /third thoughts[\s\S]*clearer still\. Before that it said:\n# Second/);
    assert.doesNotMatch((await ok(ANN, "read_note", { note: "What matters now" })).text, /first thoughts/);
  });
  test("two changes at once both land, one after the other", async () => {
    await Promise.all(["one", "two", "three"].map(t => ok(ANN, "save_note", { note: "What matters now", markdown: t, why: t, save: true })));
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
    await ok(ANN, "save_note", { note: "Full", markdown: "b", why: "one more", save: true });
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
    const { facts, text } = await ok(ANN, "note_gap", { missing: "totals by weekday", asked: "which day costs the most over 3 months", kind: "tool" });
    const { _updatedAt, at, ...doc } = (await corner("ann").collection("gaps").doc(facts.gap).get()).data();
    assert.ok(Date.now() - at < 60000);
    assert.deepEqual(doc, { asked: "which day costs the most over 3 months", missing: "totals by weekday", kind: "tool", who: "ann", state: "open", version: "", issue: "" });
    // Its id is in the words too: that is all Claude is sure to see. Whose it is, is in the record and in no answer.
    assert.match(text, new RegExp(`^Noted as a gap in the tool, id ${facts.gap}: totals by weekday`));
    assert.doesNotMatch(JSON.stringify([text, facts, (await ok(ANN, "gaps", { show: "all" })).facts]), /"ann"|who/);
    for (const asked of ["why was it R 50", "the £9 one", "the 1250 payment", "12.50 at the shop"]) assert.match((await refused(ANN, "note_gap", { missing: "x", asked, kind: "tool" })).text, /Nothing was saved/);
    await refused(ANN, "note_gap", { missing: "x", asked: "x", kind: "other" });
    assert.equal((await corner("ann").collection("gaps").get()).size, 2);
  });
  test("the gaps are read back, open or settled, in words with their ids, and the briefing counts the open ones", async () => {
    await put("ann", "gaps/g2", { at: 2, asked: "b", missing: "a second", kind: "feed", state: "shipped", version: "connector 9.9.9" });
    await put("ann", "gaps/g3", { at: 3, asked: "c", missing: "a third", kind: "data", who: "ann", state: "planned", version: "", issue: "12" });
    const open = await ok(ANN, "gaps");
    assert.deepEqual([open.facts.open, open.facts.settled, open.facts.gaps.map(g => g.gap)], [2, 1, ["g3", "g1"]]);
    assert.match(open.text, /^2 gaps open, 1 settled\.\n- 1 Jan 1970, data, planned: a third Asked for: c Issue 12\. Id g3\n- 1 Jan 1970, tool, open: ANNSECRET Asked for: ANNSECRET Id g1$/);
    assert.deepEqual((await ok(ANN, "gaps", { show: "settled" })).facts.gaps.map(g => [g.gap, g.version]), [["g2", "connector 9.9.9"]]);
    assert.equal((await ok(ANN, "gaps", { show: "all" })).facts.gaps.length, 3);
    const { text, facts } = await ok(ANN, "briefing");
    assert.equal(facts.openGaps, 2); assert.match(text, /2 gaps noted for the tool are open\./);
  });
  test("a session counts for itself what was done in it, less what was taken back, and saved again it is one record", async () => {
    const saved = async () => { const { _updatedAt, ...doc } = (await corner("ann").collection("sessions").doc(first.session).get()).data(); return doc; };
    await refused(ANN, "close_session", {});
    await refused(ANN, "close_session", { reviewed: 7, learned: "x" });
    // A change of yesterday's that no session recorded isn't this one's.
    await put("ann", "undo/old", { at: Date.now() - 20 * 3600000, tool: "note_gap", said: "x", touched: 0, reviewed: ["l5"], reopened: [], settled: 9, rules: ["old"], lenses: [], notes: [], gaps: ["old"], joined: [], undone: 0 });
    const from = Date.now();
    await ok(ANN, "review", { items: [{ id: "l1", by: "person", tags: ["food"] }, { id: "l2", by: "person", status: "reviewed" }] });
    await ok(ANN, "review", { items: [{ id: "l2", by: "person", status: "new" }, { id: "l1", note: "again" }] });
    const { facts: rule } = await ok(ANN, "save_rule", { when: { desc: { has: "OLD" } }, then: { tags: ["food"] } }), { facts: gap } = await ok(ANN, "note_gap", { missing: "x", asked: "x", kind: "tool" });
    await ok(ANN, "note_gap", { missing: "a slip", asked: "x", kind: "tool" }); await ok(ANN, "undo");
    await ok(ANN, "save_note", { note: "What matters now", add: "less on lunch", why: "said so" });
    const { facts: first, text } = await ok(ANN, "close_session", { learned: "Lunch is a habit", reflection: "still right" });
    assert.match(text, /^Session saved, from .*: 1 item reviewed one by one, 1 more settled by new rules; 1 rule, 0 lenses, 1 note and 1 gap made or changed\. Learned: Lunch is a habit/);
    const doc = await saved();
    assert.ok(doc.began >= from && doc.at >= doc.began);
    assert.deepEqual({ ...doc, at: 0, began: 0 }, { at: 0, began: 0, reviewed: 1, settled: 1, rules: [rule.rule], lenses: [], notes: ["what-matters-now"], gaps: [gap.gap], learned: "Lunch is a habit", reflection: "still right" });
    // It goes on: two more gaps, and the same record says so.
    const { facts: late } = await ok(ANN, "note_gap", { missing: "y", asked: "y", kind: "data" });
    const { facts: again } = await ok(ANN, "close_session", { learned: "Coffee too" });
    assert.deepEqual([again.session, again.again, again.gaps, again.learned, again.reflection], [first.session, true, [gap.gap, late.gap].sort((a, b) => again.gaps.indexOf(a) - again.gaps.indexOf(b)), "Lunch is a habit Coffee too", "still right"]);
    await ok(ANN, "close_session"); await ok(ANN, "close_session", { learned: "Coffee too" });
    assert.deepEqual([(await saved()).learned, (await saved()).began], ["Lunch is a habit Coffee too", doc.began]);
    assert.equal((await corner("ann").collection("sessions").get()).size, 2);
  });
  test("after a long pause it is a new record, and nothing is counted twice", async () => {
    await ok(ANN, "note_gap", { missing: "x", asked: "x", kind: "tool" });
    const { facts: first } = await ok(ANN, "close_session", { learned: "one" }), h = 3600000;
    // As if all of that was five hours ago.
    for (const d of (await corner("ann").collection("undo").orderBy("at").get()).docs) await d.ref.update({ at: d.data().at - 5 * h });
    await corner("ann").collection("sessions").doc(first.session).update({ at: first.at - 5 * h, began: first.began - 5 * h });
    await ok(ANN, "review", { items: [{ id: "l1", by: "person", status: "reviewed" }] });
    const { facts: next } = await ok(ANN, "close_session", { learned: "two" });
    assert.notEqual(next.session, first.session);
    assert.deepEqual([next.again, next.reviewed, next.gaps, next.learned], [false, 1, [], "two"]);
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
    assert.deepEqual(facts.queue, { left: 4, lines: 3, emails: 1, gaps: 0, new: 0 });
    assert.deepEqual([facts.since.from, facts.since.lines, facts.since.byRule, facts.since.newestLine], [recent(1), 2, 0, recent(1)]);
    assert.deepEqual(facts.since.moved, [{ currency: "GBP", out: 0, in: 0 }, { currency: "ZAR", out: 12845, in: 0 }]);
    assert.match(spaces(text), /Since \d+ \w+ \d{4}: 2 lines, 0 dealt with by rules\. £0\.00 out and £0\.00 in, R 128\.45 out and R 0\.00 in\./);
    assert.match(text, /ANNSECRET BANK savings 0002 stands at £50\.00, as of/);
    assert.match(text, /ANNSECRET BANK cheque 0001: no balance has come in yet/);
    assert.match(text, /It's been \d+ days since a statement for ANNSECRET BANK cheque 0001\. When there is a moment, a new one confirms what the emails say\./);
    assert.doesNotMatch(text, /may be old|not yet posted|Available on|email feed/i);
    assert.match(text, /What matters now says:\nANNSECRET first thoughts/);
    assert.deepEqual(facts.lenses.map(l => [l.lens, l.state]), [["what", "kept"], ["expected", "trial"], ["rhythm", "trial"], ["kind", "kept"]]);
    assert.deepEqual([facts.rules, facts.lastSession, facts.lastReflection], [1, "1970-01-01", null]);
    await ok(ANN, "close_session", { learned: "x", reflection: "still right" });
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
  test("asked to, says what it would do and writes nothing; else it does it at once, over history too, and says how much", async () => {
    await put("ann", "lines/l6", line(recent(30), -200, "ANNSECRET GROCER 2", { merchant: "ANNSECRET GROCER 2" }));
    const was = await everything("ann"), dry = await ok(ANN, "save_rule", { ...food, save: false });
    assert.match(dry.text, /^When the merchant contains “grocer”, tag it food and mark it reviewed\. It fits 2 lines so far, and saving it would change 2 lines\. Such as ANNSECRET GROCER, ANNSECRET GROCER 2\. In no lens: food\. Nothing is saved yet\.$/);
    assert.deepEqual([dry.facts.saved, dry.facts.fits, dry.facts.wouldChange], [false, 2, 2]);
    assert.deepEqual(await everything("ann"), was);
    const { facts, text } = await ok(ANN, "save_rule", food), { from, ...doc } = await got("ann", "rules/" + facts.rule);
    assert.deepEqual(doc, { name: "grocer", on: "line", when: { merchant: { has: "grocer" } }, then: { tags: ["food"], review: true }, enabled: true, order: 2 });
    assert.equal(from.how, "session");
    assert.deepEqual([facts.changed, facts.settled], [2, 2]);
    assert.match(text, /^Saved, id \w+\. When the merchant contains “grocer”, tag it food and mark it reviewed\. It settled 2 waiting items\. In no lens: food\.\nIt can be taken back: undo, change \w+\.$/);
    assert.deepEqual(await got("ann", "annotations/l6"), ann({ tags: { food: "rule:" + facts.rule }, status: "auto", statusBy: "rule:" + facts.rule }));
    assert.match((await refused(ANN, "save_rule", { ...food, save: true })).text, /already a rule that does exactly that/);
  });
  test("changing one or switching it off cleans up after itself, and a decision is never touched", async () => {
    await ok(ANN, "review", { items: [{ id: "l1", by: "person", tags: ["party"], untag: ["food"] }] });
    const mine = await got("ann", "annotations/l1"), { facts } = await ok(ANN, "save_rule", { when: { dir: "out" }, then: { tags: ["food"] }, save: true });
    assert.deepEqual(await got("ann", "annotations/l1"), mine);
    assert.equal((await got("ann", "annotations/l5")).tags.food, "rule:" + facts.rule);
    assert.deepEqual((await got("ann", "annotations/l4")).status, "reviewed");
    // What a rule that is there did is replaced, so that waits for a yes.
    const was = await everything("ann"), ask = await ok(ANN, "save_rule", { id: facts.rule, when: { desc: { has: "CAFE" } } });
    assert.match(ask.text, /This changes a rule that is there \(money goes out\), so ask first, then call again with save\. Nothing is saved yet\.$/);
    assert.deepEqual(await everything("ann"), was);
    assert.match((await ok(ANN, "save_rule", { id: facts.rule, when: { desc: { has: "CAFE" } }, save: true })).text, /items? (is|are) back in the queue/);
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
    const store = storeFor(db, "ann"), slow = { ...store, record: tool => { const rec = store.record(tool); return { ...rec, changeAll: async (c, ids, fn) => { if (ids.includes("m7")) await put("ann", "annotations/m7", ann({ status: "reviewed", statusBy: "me", tags: { mine: "me" } })); return rec.changeAll(c, ids, fn); } }; } };
    const were = await everything("ann", OURS);
    const { saveRule } = await import("./changing.js");
    const { structuredContent: facts } = await saveRule(slow, { when: { desc: { starts: "MANY" } }, then: { tags: ["bulk"], review: true }, save: true });
    assert.equal(facts.wouldChange, 450);
    assert.deepEqual(await got("ann", "annotations/m7"), ann({ status: "reviewed", statusBy: "me", tags: { mine: "me", bulk: "rule:" + facts.rule } }));
    assert.equal((await corner("ann").collection("annotations").where("status", "==", "auto").count().get()).data().count, 450);
    // All of it goes back, over as many transactions, but for the one the phone decided.
    const { facts: back } = await ok(ANN, "undo");
    assert.deepEqual([back.undone, back.restored, back.left], [true, 450, 0]);
    const { "annotations/m7": seventh, ...rest } = await everything("ann", OURS);
    assert.deepEqual(rest, were);
    assert.deepEqual(await got("ann", "annotations/m7"), ann({ status: "reviewed", statusBy: "me", tags: { mine: "me" } }));
  });
});

describe("lenses", () => {
  test("a new one starts on trial and changes no item; a starting one is stored once changed", async () => {
    const was = await everything("ann", ["annotations"]);
    assert.match((await ok(ANN, "save_lens", { lens: "Who", tags: ["me", "her"], save: false })).text, /^Who, on trial: me, her\. This is a new lens\. Nothing is saved yet\.$/);
    const { facts } = await ok(ANN, "save_lens", { lens: "Who", tags: ["me", "her"] });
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
    assert.match(text, /Not saved: 1 item has more than one of its tags\. me and her together on 1\.[\s\S]*never choose[\s\S]*ANNSECRET GROCER[\s\S]*choose: me or her/);
    assert.equal((await corner("ann").collection("lenses").get()).size, 1);
    assert.equal((await ok(ANN, "save_lens", { lens: "Who", tags: ["me", "her"], keep: [{ id: "l1", tag: "food" }], save: true })).facts.saved, false);
    assert.equal((await ok(ANN, "save_lens", { lens: "Who", tags: ["me", "her"], keep: [{ id: "l1", tag: "her" }] })).facts.settled, 1);
    assert.deepEqual((await got("ann", "annotations/l1")).tags, { her: "me" });
  });
  const refusedOrNot = (name, args) => ok(ANN, name, args);
  test("refused: Kind, Kind's tags, and a name that is taken", async () => {
    for (const bad of [{ lens: "Kind", tags: ["a"] }, { lens: "Who", name: "kind" }, { lens: "Who", tags: ["transfer"] }, { lens: "What", name: "rhythm" }]) await refused(ANN, "save_lens", { ...bad, save: true });
  });
});

// ---- save first, say after, and take it back (SPEC.md §9) ----

describe("taking a change back", () => {
  const LATER = 4 * 3600000;
  test("each kind of change goes back to exactly what was there, one after the other, and then there is nothing left", async () => {
    await put("ann", "lines/p1", line(recent(1), -90000, "TO CARD")); await put("ann", "lines/p2", line(recent(1), 90000, "PAID IN", { account: "acc3" }));
    await put("ann", "accounts/acc3", { name: "Card", bank: "x", type: "credit", currency: "ZAR" });
    const steps = [
      ["review", { items: [{ id: "l1", by: "person", what: "Food", note: "with Sam" }, { id: "l4", by: "person", untag: ["day to day"], note: "other" }, { id: "l2", by: "guess", tags: ["away"] }] }],
      ["review", { items: [{ id: "p1", by: "person", other_half: "p2" }] }],
      ["review", { items: [{ id: "l5", links: ["e1"] }] }],
      ["save_rule", { when: { dir: "out" }, then: { what: "Fuel" } }],
      ["save_rule", { id: "r1", enabled: false, save: true }],
      ["save_lens", { lens: "What", tags: ["treats"], state: "retired", save: true }],
      ["save_lens", { lens: "Mood", tags: ["recurring", "quiet"], save: true }],
      ["save_expected", { item: "Pay", when: { desc: { has: "SALARY" } }, every: "month" }],
      ["note_gap", { missing: "x", asked: "x", kind: "tool" }]
    ], states = [await asItWas("ann")], raw = await everything("ann", RAW), ids = [];
    for (const [name, args] of steps){
      const { facts, text } = await ok(ANN, name, args);
      assert.ok(facts.change, name); assert.ok(text.endsWith(`\nIt can be taken back: undo, change ${facts.change}.`), text);
      ids.push(facts.change); states.push(await asItWas("ann"));
      assert.notDeepEqual(states.at(-1), states.at(-2), name + " did nothing");
    }
    const { facts: list, text } = await ok(ANN, "changes");
    assert.deepEqual(list.changes.map(c => c.change), [...ids].reverse());
    assert.match(text, /^9 changes, newest first:\n- .*: A gap was noted: x Id \w+\n/);
    for (let i = steps.length; i--;){
      const { text, facts } = await ok(ANN, "undo");
      assert.equal(facts.change, ids[i]); assert.match(text, /^Taken back: /);
      assert.deepEqual(await asItWas("ann"), states[i], `${steps[i][0]} ${i} is not as it was`);
    }
    assert.match((await refused(ANN, "undo")).text, /There is nothing to take back/);
    assert.match((await ok(ANN, "undo", { change: ids[0] })).text, /^That was taken back already/);
    assert.equal((await ok(ANN, "changes")).facts.changes.filter(c => c.undone).length, 9);
    assert.deepEqual(await everything("ann", RAW), raw);
  });
  test("a rule taken back days later leaves nothing of itself on what came after it, and no decision made since is lost", async () => {
    const was = await asItWas("ann"), { facts } = await ok(ANN, "save_rule", { when: { merchant: { has: "GROCER" } }, then: { tags: ["food"] } }), by = "rule:" + facts.rule;
    // Meanwhile: a new line the app's own rules run tagged, and a word of the person's on one the rule had settled.
    await put("ann", "lines/n1", line(recent(0), -300, "NEW GROCER", { merchant: "NEW GROCER", seenAt: Date.now() + 1000 }));
    await put("ann", "annotations/n1", ann({ tags: { food: by }, status: "auto", statusBy: by }));
    await put("ann", "annotations/l1", ann({ tags: { food: by, away: "me" }, status: "reviewed", statusBy: "me", note: "mine" }));
    const { facts: back } = await ok(ANN, "undo", { change: facts.change });
    assert.equal(back.undone, true);
    assert.equal(await got("ann", "rules/" + facts.rule), undefined);
    assert.deepEqual(await got("ann", "annotations/n1"), ann());
    assert.deepEqual(await got("ann", "annotations/l1"), ann({ tags: { away: "me" }, status: "reviewed", statusBy: "me", note: "mine" }));
    const { "annotations/n1": a, "annotations/l1": b, "lines/n1": c, ...rest } = await asItWas("ann");
    assert.deepEqual(rest, was);
  });
  test("a changed rule taken back does again what it did before, to what came since as well", async () => {
    const { facts: made } = await ok(ANN, "save_rule", { when: { desc: { has: "GROCER" } }, then: { tags: ["food"] } }), by = "rule:" + made.rule;
    const were = await asItWas("ann"), { facts } = await ok(ANN, "save_rule", { id: made.rule, enabled: false, save: true });
    await put("ann", "lines/n1", line(recent(0), -300, "NEW GROCER", { seenAt: Date.now() + 1000 }));
    await ok(ANN, "undo", { change: facts.change });
    assert.deepEqual(await got("ann", "annotations/n1"), ann({ tags: { food: by }, status: "auto", statusBy: by }));
    const { "annotations/n1": a, "lines/n1": b, ...rest } = await asItWas("ann");
    assert.deepEqual(rest, were);
  });
  test("what was changed since is never written over: an item is left and said, anything else stops the whole of it", async () => {
    const { facts: one } = await ok(ANN, "review", { items: [{ id: "l1", by: "person", tags: ["food"] }, { id: "l2", by: "person", tags: ["food"] }] });
    await put("ann", "annotations/l1", ann({ tags: { party: "me" }, status: "reviewed", statusBy: "me" }));
    const { facts, text } = await ok(ANN, "undo", { change: one.change });
    assert.deepEqual([facts.restored, facts.left], [1, 1]); assert.match(text, /1 item has been changed since, so it was left alone/);
    assert.deepEqual((await got("ann", "annotations/l1")).tags, { party: "me" }); assert.deepEqual(await got("ann", "annotations/l2"), ann({ tags: { treats: "guess" } }));
    const { facts: note } = await ok(ANN, "save_note", { note: "Open questions", add: "one", why: "x" }); await ok(ANN, "save_note", { note: "Open questions", add: "two", why: "y" });
    const { facts: lens } = await ok(ANN, "save_lens", { lens: "Who", tags: ["me"] }); await ok(ANN, "save_lens", { lens: "Who", add: ["her"] });
    const was = await everything("ann");
    for (const [c, word] of [[note, "note"], [lens, "lens"]]){
      const { facts, text } = await ok(ANN, "undo", { change: c.change });
      assert.equal(facts.undone, false); assert.match(text, new RegExp(`^Not taken back: the ${word} has been changed since, and that would be lost\\. Take back the later change first:\\n- `));
    }
    assert.deepEqual(await everything("ann"), was);
  });
  test("after a pause, that could be anything: it is named and asked about; and an id from nowhere is refused", async () => {
    const { facts } = await ok(ANN, "note_gap", { missing: "an old slip", asked: "x", kind: "tool" });
    await corner("ann").collection("undo").doc(facts.change).update({ at: Date.now() - LATER });
    const was = await everything("ann"), ask = await ok(ANN, "undo");
    assert.match(ask.text, new RegExp(`^Nothing is taken back yet\\. The last change was on .*: A gap was noted: an old slip Ask whether that is the one, then call undo with change ${facts.change}\\.$`));
    assert.deepEqual(await everything("ann"), was);
    assert.equal((await ok(ANN, "undo", { change: facts.change })).facts.undone, true);
    assert.equal(await got("ann", "gaps/" + facts.gap), undefined);
    for (const change of ["nope", facts.change + "-0-0", "a/b", ".."]) await refused(ANN, "undo", { change });
  });
  test("a try that broke off half way is finished by the next, and two at once take it back once", async () => {
    await Promise.all(Array.from({ length: 230 }, (_, i) => put("ann", "lines/m" + i, line(recent(10), -100, "MANY " + i, { seq: i }))));
    const was = await asItWas("ann"), { facts } = await ok(ANN, "save_rule", { when: { desc: { starts: "MANY" } }, then: { tags: ["bulk"] } });
    // The rule and some of its items have gone back already.
    await corner("ann").collection("rules").doc(facts.rule).delete(); for (const i of [1, 2, 3]) await corner("ann").collection("annotations").doc("m" + i).delete();
    const both = await Promise.all([1, 2].map(() => ok(ANN, "undo", { change: facts.change })));
    assert.ok(both.every(b => b.facts.undone));
    assert.deepEqual(await asItWas("ann"), was);
  });
  test("a record that names a raw fact, however it got there, undoes nothing", async () => {
    const was = await everything("ann", RAW);
    await put("ann", "undo/bad", { at: Date.now(), tool: "review", said: "x", touched: 1, reviewed: [], reopened: [], settled: 0, rules: [], lenses: [], notes: [], gaps: [], joined: [], undone: 0 });
    await put("ann", "undo/bad-0-0", { change: "bad", order: 0, items: [{ coll: "lines", id: "l1", was: null, left: "" }] });
    await refused(ANN, "undo", { change: "bad" });
    assert.deepEqual(await everything("ann", RAW), was);
  });
});

describe("what only adds is saved at once, and what replaces something asks", () => {
  test("a note: a line is added where it ends, word for word once; rewording waits for a yes", async () => {
    await ok(ANN, "save_note", { note: "What matters now", markdown: "# Now\n\n- less out", why: "x", save: true });
    const { text } = await ok(ANN, "save_note", { note: "What matters now", add: "fewer lunches", why: "said so" });
    assert.match(text, /^Added to What matters now: “fewer lunches”\./);
    const now = async () => (await got("ann", "knowledge/what-matters-now")).markdown;
    assert.equal(await now(), "# Now\n\n- less out\n- fewer lunches");
    assert.match((await ok(ANN, "save_note", { note: "What matters now", add: "- Fewer lunches".replace("F", "f"), why: "again" })).text, /already says exactly that/);
    // A line put in the middle only adds; a word changed does not.
    assert.equal((await ok(ANN, "save_note", { note: "What matters now", markdown: "# Now\n\n- less out\n- coffee\n- fewer lunches", why: "x" })).facts.saved, true);
    const was = await everything("ann"), ask = await ok(ANN, "save_note", { note: "What matters now", markdown: "# Now\n\n- less out\n- tea\n- fewer lunches", why: "x" });
    assert.deepEqual([ask.facts.saved, ask.facts.replaces], [false, true]); assert.match(ask.text, /ask first/);
    assert.deepEqual(await everything("ann"), was);
    for (const bad of [{}, { add: "a", markdown: "b" }]) await refused(ANN, "save_note", { note: "Open questions", why: "x", ...bad });
    assert.match((await refused(ANN, "save_note", { note: "What matters now", add: "y".repeat(2001), why: "x" })).text, /add/);
    await ok(ANN, "save_note", { note: "Full", markdown: "y".repeat(19990), why: "x" });
    assert.match((await refused(ANN, "save_note", { note: "Full", add: "more than ten letters", why: "x" })).text, /longer than 20000/);
  });
  test("a first line on a note that is taken back leaves it not written", async () => {
    assert.equal((await ok(ANN, "save_note", { note: "open questions", add: "who pays?", why: "x" })).facts.isNew, true);
    await ok(ANN, "undo");
    const { facts } = await ok(ANN, "read_note");
    assert.deepEqual([facts.notes.map(n => n.note), facts.notWritten], [["what-matters-now"], ["How things are treated", "Open questions"]]);
    assert.ok(!(await ok(ANN, "briefing")).facts.notes.some(n => n.note === "open-questions"));
    assert.equal((await ok(ANN, "save_note", { note: "Open questions", add: "who pays?", why: "x" })).facts.isNew, true);
  });
  test("a lens: tags are added at once; taking one out, a new name, retiring and moving a tag ask", async () => {
    const { facts, text } = await ok(ANN, "save_lens", { lens: "What", add: ["Eating Out", "home"] });
    assert.deepEqual(facts.tags, ["treats", "eating out", "home"]); assert.match(text, /^Saved\. What, kept, asked in the queue: treats, eating out, home\. “Eating Out” is saved as “eating out”\./);
    assert.deepEqual((await got("ann", "lenses/what")).tags, ["treats", "eating out", "home"]);
    assert.match((await ok(ANN, "save_lens", { lens: "What", add: ["home"] })).text, /It is like that already\. Nothing was changed\.$/);
    const was = await everything("ann");
    for (const [args, why] of [[{ tags: ["treats"] }, /takes “eating out” and “home” out of it/], [{ name: "Which" }, /gives What another name/], [{ state: "retired" }, /retires it/], [{ add: ["recurring"] }, /takes “recurring” out of Rhythm/]]){
      const { text, facts } = await ok(ANN, "save_lens", { lens: "What", ...args });
      assert.match(text, why); assert.match(text, /Ask first, then call again with save\. Nothing is saved yet\.$/); assert.equal(facts.saved, false);
    }
    assert.deepEqual(await everything("ann"), was);
    await ok(ANN, "save_lens", { lens: "What", add: ["recurring"], save: true });
    assert.deepEqual([(await got("ann", "lenses/what")).tags, (await got("ann", "lenses/rhythm")).tags], [["treats", "eating out", "home", "recurring"], ["day to day", "once off"]]);
    await refused(ANN, "save_lens", { lens: "What", add: ["a"], tags: ["b"] });
  });
  test("an expected item: a new one is saved, a changed one asks", async () => {
    const { facts } = await ok(ANN, "save_expected", { item: "Pay", when: { desc: { has: "SALARY" } }, every: "month" });
    assert.equal(facts.saved, true);
    assert.match((await ok(ANN, "save_expected", { item: "Pay", active: false })).text, /ask first, then call again with save\. Nothing is saved yet\.$/);
    assert.equal((await got("ann", "expected/" + facts.expected)).active, true);
  });
  test("a new rule that takes over from another says on how many, and undo gives them back", async () => {
    await put("ann", "lenses/what", lens());
    await ok(ANN, "save_rule", { when: { dir: "out" }, then: { tags: ["home"] } });
    const was = await asItWas("ann"), { text, facts } = await ok(ANN, "save_rule", { when: { merchant: { has: "GROCER" } }, then: { tags: ["food"] } });
    assert.equal(facts.tookOver, 1); assert.match(text, /It settled nothing that was waiting; 1 older item changed too\. On 1 item it takes the place of another rule's tag\./);
    await ok(ANN, "undo"); assert.deepEqual(await asItWas("ann"), was);
  });
  test("an answer that replaces what an item had says what went", async () => {
    await put("ann", "lenses/what", lens());
    await ok(ANN, "review", { items: [{ id: "l1", by: "person", tags: ["food"], note: "one" }] });
    assert.match((await ok(ANN, "review", { items: [{ id: "l1", by: "person", tags: ["home"], note: "two" }] })).text, /: home, in place of food; reviewed; its earlier note, “one”, is replaced\./);
  });
});

describe("the What lens", () => {
  test("a tag given as what something was for joins it as it is made, by an answer or by a rule, and its saved name is said", async () => {
    const { text, facts } = await ok(ANN, "review", { items: [{ id: "l1", by: "person", what: "Eating Out" }, { id: "l2", by: "person", tags: ["away"] }] });
    assert.match(text, /^Saved\. 2 items reviewed\. “eating out” joins What\. In no lens: away\. “Eating Out” is saved as “eating out”\./);
    assert.deepEqual([facts.joinedWhat, (await got("ann", "lenses/what")).tags], [["eating out"], ["treats", "eating out"]]);
    // It excludes the others at once, on the very item it came in with.
    await ok(ANN, "review", { items: [{ id: "l2", by: "person", what: "coffee" }] });
    assert.deepEqual((await got("ann", "annotations/l2")).tags, { away: "me", coffee: "me" });
    assert.match((await ok(ANN, "save_rule", { when: { desc: { has: "HARDWARE" } }, then: { what: "DIY" } })).text, /tag it diy[\s\S]*“diy” joins What\. “DIY” is saved as “diy”\./);
    assert.deepEqual((await got("ann", "lenses/what")).tags, ["treats", "eating out", "coffee", "diy"]);
    // One that is there says nothing of it; one another lens holds stays there; a guess puts nothing in it.
    assert.doesNotMatch((await ok(ANN, "review", { items: [{ id: "l5", by: "person", what: "coffee" }] })).text, /joins|no lens/);
    assert.match((await ok(ANN, "review", { items: [{ id: "l5", by: "person", what: "recurring" }] })).text, /“recurring” stays in Rhythm\./);
    await ok(ANN, "review", { items: [{ id: "l5", by: "guess", what: "maybe" }] });
    assert.deepEqual((await got("ann", "lenses/what")).tags, ["treats", "eating out", "coffee", "diy"]);
    await refused(ANN, "save_rule", { on: "email", when: { from: { has: "x" } }, then: { what: "bill" } });
  });
  test("a starting lens that was never stored takes its first tag; a retired one takes none", async () => {
    await corner("ann").collection("lenses").doc("what").delete();
    await ok(ANN, "review", { items: [{ id: "l1", by: "person", what: "food" }] });
    assert.deepEqual(await got("ann", "lenses/what"), { name: "What", tags: ["food"], asked: true, state: "kept", builtin: false, order: 1 });
    await ok(ANN, "undo");
    assert.equal(await got("ann", "lenses/what"), undefined);
    await put("ann", "lenses/what", lens({ state: "retired" }));
    assert.match((await ok(ANN, "review", { items: [{ id: "l1", by: "person", what: "food" }] })).text, /is retired, so “food” is in no lens/);
  });
  test("one that would leave items holding two stays out, and says how many; the person's answer for the pair settles them all", async () => {
    await put("ann", "lenses/what", lens({ tags: ["food"] }));
    for (const id of ["l1", "l5"]) await put("ann", "annotations/" + id, ann({ tags: { food: "me", lunch: "me" }, status: "reviewed", statusBy: "me" }));
    await put("ann", "annotations/l3", ann({ tags: { lunch: "me", work: "me" } }));
    assert.match((await ok(ANN, "review", { items: [{ id: "l2", by: "person", what: "lunch" }] })).text, /“lunch” is in no lens yet: 2 other items hold it and another tag of What\. Ask which wins/);
    assert.deepEqual((await got("ann", "lenses/what")).tags, ["food"]);
    const { text, facts } = await ok(ANN, "tags");
    assert.deepEqual(facts.loose, [{ tag: "lunch", lines: 4, emails: 0, guessed: 0 }, { tag: "treats", lines: 1, emails: 0, guessed: 1 }, { tag: "work", lines: 1, emails: 0, guessed: 0 }]);
    assert.match(text, /- What \(asked in the queue\): food 2\.\n/); assert.match(text, /If all of those joined What, some items would hold two of its tags: food and lunch on 2; .*Ask which wins\./);
    const was = await asItWas("ann"), ask = await ok(ANN, "save_lens", { lens: "What", add: ["lunch"], save: true });
    assert.deepEqual(ask.facts.clashes, [{ tags: ["food", "lunch"], count: 2 }]);
    assert.equal((await ok(ANN, "save_lens", { lens: "What", add: ["lunch", "work"], wins: [{ tag: "lunch", over: "food" }] })).facts.saved, false, "the other pair isn't settled");
    assert.deepEqual(await asItWas("ann"), was);
    assert.equal((await ok(ANN, "save_lens", { lens: "What", add: ["lunch"], wins: [{ tag: "Lunch", over: "food" }] })).facts.settled, 2);
    for (const id of ["l1", "l5"]) assert.deepEqual((await got("ann", "annotations/" + id)).tags, { lunch: "me" });
    await ok(ANN, "undo"); assert.deepEqual(await asItWas("ann"), was);
  });
  test("an answer taken back takes its tag out of What again, unless something else has come to need it", async () => {
    const { facts: one } = await ok(ANN, "review", { items: [{ id: "l1", by: "person", what: "food" }] }); await ok(ANN, "review", { items: [{ id: "l2", by: "person", what: "fuel" }] });
    await ok(ANN, "undo", { change: one.change });
    assert.deepEqual((await got("ann", "lenses/what")).tags, ["treats", "fuel"]);
    const { facts: two } = await ok(ANN, "review", { items: [{ id: "l1", by: "person", what: "food" }] }); await ok(ANN, "review", { items: [{ id: "l5", by: "person", what: "food" }, { id: "l4", by: "person", what: "tools" }] });
    assert.match((await ok(ANN, "undo", { change: two.change })).text, /The tag food is still on other items/);
    assert.deepEqual((await got("ann", "lenses/what")).tags, ["treats", "fuel", "food", "tools"]);
  });
});

describe("many at once", () => {
  test("the queue in groups: how many, how much in each currency, an example and the rule, which then settles the group", async () => {
    await Promise.all([1, 2, 3, 4].map(i => put("ann", "lines/g" + i, line(recent(i), i === 4 ? 500 : -1000 * i, `KIOSK ${i}${i}`, i === 3 ? { account: "acc2" } : {}))));
    await put("ann", "lines/k1", line(recent(9), -100, "KIOSK UP HILL")); await put("ann", "lines/k2", line(recent(9), -100, "KIOSK UP HILL 7"));
    await put("ann", "lines/back", line(recent(9), -100, "KIOSK 99")); await put("ann", "annotations/back", ann({ statusBy: "me" }));
    const { text, facts } = await ok(ANN, "queue", { show: "groups" });
    assert.deepEqual(facts.groups.map(g => [g.name, g.count, g.alsoTakes]), [["KIOSK", 4, 2], ["KIOSK UP HILL", 2, 0]]);
    assert.deepEqual(facts.groups[0].sums, [{ currency: "GBP", out: 3000, in: 0 }, { currency: "ZAR", out: 3000, in: 500 }]);
    assert.equal(facts.single, 5);   // l1, l2, l5 and the email, and the one the person put back
    assert.match(spaces(text), /^11 things to look at: .*In groups that one rule each would settle, the biggest first:\n- 4 like KIOSK: £30\.00 out, R 30\.00 out, R 5\.00 in; ask: Which tag of What\?; the rule: when the description starts with “KIOSK”, which would take 2 others too; the newest: .*id g1\n/);
    assert.match(text, /\n5 things with no other like it, or for looking at one by one\./);
    const small = await ok(ANN, "queue", { show: "groups", limit: 1 });
    assert.deepEqual([small.facts.groups.length, small.facts.more], [1, { groups: 1, items: 2 }]);
    const { facts: rule } = await ok(ANN, "save_rule", { when: facts.groups[1].when, then: { what: "Snacks" } });
    assert.equal(rule.settled, 2);
    assert.deepEqual((await ok(ANN, "queue", { show: "groups" })).facts.groups.map(g => g.name), ["KIOSK"]);
  });
  test("emails from one sender are a group, with the emails' question; a notice and a bill are for one by one", async () => {
    await attach("ann");
    await taken(ANNS_MAIL, [other("a1a1a1a1a1", recent(2), "Lights <bills@lights.example>", "Your invoice"), other("a2a2a2a2a2", recent(1), "Lights <bills@lights.example>", "Another invoice"), bought("a3a3a3a3a3", recent(1), "5.00", "SHOP")]);
    const { facts, text } = await ok(ANN, "queue", { show: "groups" });
    assert.deepEqual(facts.groups.map(g => [g.name, g.on, g.count, g.when]), [["bills@lights.example", "email", 2, { from: { has: "bills@lights.example" } }]]);
    assert.match(text, /- 2 emails from bills@lights\.example; ask: What is it: bill, renewal/);
    assert.equal((await ok(ANN, "save_rule", { on: "email", when: facts.groups[0].when, then: { tags: ["receipt"] } })).facts.settled, 2);
  });
  test("what is new is what reached the store since the last session was saved, whatever its own day", async () => {
    const none = await ok(ANN, "queue", { show: "new" });
    assert.deepEqual([none.facts.new, none.facts.items], [0, []]);
    assert.match(none.text, /Nothing came since the last session, saved on 1 Jan 1970/);
    await put("ann", "uploads/up2", { account: "acc1", at: Date.now(), lines: 1 });
    await put("ann", "lines/late", line(recent(30), -100, "LATE", { seenAt: Date.now() })); await put("ann", "lines/older", line(recent(31), -100, "BY ITS FILE", { upload: "up2" }));
    const { text, facts } = await ok(ANN, "queue", { show: "new" });
    assert.deepEqual([facts.new, facts.left, facts.items.map(i => i.id)], [2, 6, ["late", "older"]]);
    assert.match(text, /^6 things to look at: .* 2 came since the last session, saved on .* All of them, newest first:/);
    assert.match((await ok(ANN, "briefing")).text, /The queue: 6 things to look at: 5 bank lines, 1 email\. 2 of them came since the last session\./);
    await corner("ann").collection("sessions").doc("s1").delete();
    assert.match((await ok(ANN, "queue", { show: "new" })).text, /no session yet, so nothing counts as new\. Go through it in groups/);
  });
});

describe("expected items", () => {
  test("says which lines look like it, then keeps it as the spec has it", async () => {
    const args = { save: false, item: "Salary", when: { desc: { has: "salary" } }, every: "month", days: { from: 25, to: 28 }, account: "cheque", cents: { min: 2000000, max: 3000000 } };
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

// ---- the email feed (ingest.js), and what the tools say of an email ----

// The form of words is the bank's; the bank here, the shops, the numbers and the amounts are invented.
const BANK = "Invented Bank <notices@bank.example>", MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const stamp = on => `${Number(on.slice(8))}${MON[on.slice(5, 7) - 1]} 13:26`;
const noon = on => Date.parse(on + "T10:00:00Z");
function bought(id, on, rand, shop, { tail = "000001", avail = "" } = {}){
  const start = `Invented:-) R${rand} reserved for purchase @ ${shop} from Cheque a/c..${tail} using card..7890.`;
  return { id, from: BANK, subject: `${start} ${stamp(on)}`, at: noon(on), snippet: `Hello. ${start}${avail && ` Avail R${avail}.`} ${stamp(on)} Please do NOT reply to this email`, category: "updates" };
}
const other = (id, on, from, subject, snippet = "") => ({ id, from, subject, at: noon(on), snippet, category: "updates" });
const send = (token, body, over = {}) => fetch(url + "ingest", { method: "POST", headers: { "content-type": "application/json", ...(token && { authorization: "Bearer " + token }) }, body: typeof body === "string" ? body : JSON.stringify(body), signal: AbortSignal.timeout(10000), ...over });
const taken = async (token, emails, extra = {}) => { const res = await send(token, { emails, ...extra }); assert.equal(res.status, 200); return res.json(); };
const NOTICES = { notices: [{ from: "notices@bank.example", tail: "000001" }] };
const attach = uid => db.doc(`${corner(uid).path}/accounts/acc1`).set(NOTICES, { merge: true });

describe("the email feed's door", () => {
  test("opens to its own token only, and that token opens nothing else", async () => {
    const was = [await everything("ann"), await everything("ben")], one = { emails: [bought("a1a1a1a1a1", recent(1), "10.00", "SHOP")] };
    for (const authorization of [undefined, "", "Bearer", "Bearer " + EVE, "Bearer " + ANN, "Bearer " + BEN, "Bearer ann", "Bearer " + sha(ANNS_MAIL), "Basic " + ANNS_MAIL, `Bearer ${ANNS_MAIL} x`]){
      const res = await send(null, one, { headers: { "content-type": "application/json", ...(authorization !== undefined && { authorization }) } });
      assert.equal(res.status, 401, String(authorization));
      assert.equal(await res.text(), '{"error":"unauthorized"}');
    }
    for (const token of [ANNS_MAIL, BENS_MAIL]) for (const method of ["tools/list", "initialize", "tools/call"]) assert.equal((await post(token, method, { name: "find", arguments: {} })).status, 401, method);
    assert.deepEqual([await everything("ann"), await everything("ben")], was);
  });
  test("takes POST only, and only the shape it knows", async () => {
    const was = await everything("ann");
    for (const method of ["GET", "DELETE", "PUT", "OPTIONS", "HEAD"]){
      assert.equal((await fetch(url + "ingest", { method, headers: { authorization: "Bearer " + ANNS_MAIL } })).status, 405, method);
      assert.equal((await fetch(url + "ingest", { method })).status, 401, method);
    }
    const one = bought("a1a1a1a1a1", recent(1), "10.00", "SHOP");
    for (const body of [{}, [], { emails: {} }, { emails: null }, { emails: [one], uid: "ben" }, { emails: [one], path: "../ben" }, { emails: [], error: "R10 at SHOP" }, { emails: [], error: "toString" },
      { emails: Array.from({ length: AT_MOST + 1 }, () => one) }, { emails: [{ ...one, junk: "x".repeat(200001) }] }]) assert.equal((await send(ANNS_MAIL, body)).status, 400, JSON.stringify(body).slice(0, 60));
    assert.deepEqual(await everything("ann"), was);
  });
  test("a second person's token writes nothing into the first's corner and learns nothing of it, whatever it sends", async () => {
    await attach("ann");
    await put("ann", "rules/r9", { name: "x", on: "email", when: { from: { has: "annsecret-lights.example" } }, then: { tags: ["bill"], review: false }, enabled: true, order: 3 });
    await taken(ANNS_MAIL, [bought("a1a1a1a1a1", recent(1), "10.00", "ANNSHOP", { avail: "900" })]);
    const was = await everything("ann"), heard = [], one = bought("a1a1a1a1a1", recent(1), "99.00", "BENSHOP", { avail: "5" });
    heard.push(await taken(BENS_MAIL, [one]));
    for (const id of [...CLIMB, "a1a1a1a1a1/../../ann", "l1", "e1", "mail-a1a1a1a1a1", "../../ann/emails/mail-a1a1a1a1a1"]) heard.push(await taken(BENS_MAIL, [{ ...one, id, uid: "ann", path: "users/ann", account: "acc1" }]));
    assert.deepEqual(await everything("ann"), was);
    for (const h of heard){ assert.deepEqual(Object.keys(h), ["filter"]); assert.doesNotMatch(JSON.stringify(h), /annsecret|bank\.example|ANN/i); }
    const mine = (await got("ben", "emails/mail-a1a1a1a1a1"));
    assert.deepEqual([mine.merchant, mine.cents], ["BENSHOP", -9900]);
    assert.deepEqual((await corner("ben").collection("emails").get()).docs.map(d => d.id).sort(), ["e1", "mail-a1a1a1a1a1"]);
    // And through the other door Ben finds his own and not Ann's.
    assert.match((await ok(BEN, "find", { text: "shop" })).text, /BENSHOP/);
    assert.doesNotMatch((await ok(BEN, "find", { text: "shop" })).text, /ANNSHOP/);
    assert.deepEqual((await db.collection("sidequests/ken-jou-geld/users").listDocuments()).map(d => d.id).sort(), ["ann", "ben"]);
  });
  test("adds the email, the balance it carries and the heartbeat, and nothing else; again adds and changes nothing", async () => {
    const was = await everything("ann"), on = recent(1), sent = [bought("b1b1b1b1b1", on, "1 234.50", "INVENTED SHOP", { avail: "5 678" }), other("b2b2b2b2b2", on, "Lights <bills@lights.example>", "Your invoice", "R300.00 is due 05/12/2026")];
    const said = await taken(ANNS_MAIL, sent), now = await everything("ann");
    assert.deepEqual(Object.keys(now).filter(k => !(k in was)).sort(), ["balances/mail-b1b1b1b1b1", "emails/mail-b1b1b1b1b1", "emails/mail-b2b2b2b2b2", "feeds/gmail"]);
    for (const k of Object.keys(was)) assert.equal(now[k], was[k], k + " changed");
    assert.deepEqual(said, { filter: { words: WORDS, senders: [] } });
    const { seenAt, snippet, subject, ...email } = await got("ann", "emails/mail-b1b1b1b1b1"), origin = { route: "script", reader: "FNB notice", code: "connector " + VERSION };
    assert.ok(Math.abs(Date.now() - seenAt) < 60000);
    assert.deepEqual(email, { gmailId: "b1b1b1b1b1", from: BANK, category: "updates", at: noon(on), date: on, kind: "notice", what: "purchase", cents: -123450, currency: "ZAR", tail: "000001", to: "", card: "7890", merchant: "INVENTED SHOP", on, time: "13:26", due: "", origin });
    assert.deepEqual(await got("ann", "balances/mail-b1b1b1b1b1"), { account: "", from: BANK, tail: "000001", what: "available", on, time: "13:26", at: noon(on), cents: 567800, currency: "ZAR", source: "email", ref: "mail-b1b1b1b1b1", seenAt, origin });
    const second = await got("ann", "emails/mail-b2b2b2b2b2");
    assert.deepEqual([second.kind, second.cents, second.due], ["unsorted", 30000, "2026-12-05"]);
    assert.deepEqual(second.origin, { ...origin, reader: "none" });
    // The same two again, one of them saying something else, and twice in one request.
    const raw = await everything("ann", RAW), feed = await got("ann", "feeds/gmail");
    await taken(ANNS_MAIL, [sent[0], { ...sent[0], subject: "changed", from: "x" }, sent[1]]);
    await Promise.all([taken(ANNS_MAIL, sent), taken(ANNS_MAIL, sent)]);
    assert.deepEqual(await everything("ann", RAW.filter(c => c !== "feeds")), Object.fromEntries(Object.entries(raw).filter(([k]) => !k.startsWith("feeds/"))));
    const after = await got("ann", "feeds/gmail");
    assert.ok(after.lastOk >= feed.lastOk);
    // What came again is counted: two and two and two, and the first time was new.
    const { at, ...counted } = after.arrivals.script;
    assert.deepEqual(counted, { added: 2, again: 6, other: 0 }); assert.equal(after.arrivals.chat, undefined); assert.ok(at >= feed.lastOk);
  });
  test("one odd email never stops the rest", async () => {
    const good = bought("c1c1c1c1c1", recent(1), "10.00", "SHOP");
    await taken(ANNS_MAIL, [null, 5, "x", {}, { ...good, id: 5 }, { ...good, id: "" }, { ...good, id: "C1C1C1C1C2" }, { ...good, id: "c1c1c1c1c3", at: "today" }, { ...good, id: "c1c1c1c1c4", at: Date.now() + 9e8 }, { id: "c1c1c1c1c5", at: noon(recent(1)), subject: "Your invoice" }, good]);
    assert.deepEqual((await corner("ann").collection("emails").get()).docs.map(d => d.id).sort(), ["e1", "mail-c1c1c1c1c1", "mail-c1c1c1c1c5"]);
    const long = await (await taken(ANNS_MAIL, [{ ...good, id: "c1c1c1c1c6", subject: "Invoice " + "s".repeat(2000), snippet: "y".repeat(2000), from: "f".repeat(2000) }]), got("ann", "emails/mail-c1c1c1c1c6"));
    assert.deepEqual([long.subject.length, long.snippet.length, long.from.length], [300, 300, 200]);
  });
  test("says when it was heard from, and what went wrong without a word of an email", async () => {
    await taken(ANNS_MAIL, []);
    const fine = await got("ann", "feeds/gmail");
    assert.deepEqual([fine.kind, fine.account, fine.lastOk, fine.lastError, fine.via, fine.reached], ["gmail", "", fine.lastTry, "", "script", fine.lastTry]);
    await taken(ANNS_MAIL, [], { error: "gmail" });
    const bad = await got("ann", "feeds/gmail");
    assert.deepEqual([bad.lastOk, bad.lastError], [fine.lastOk, "Gmail could not be searched."]);
    assert.equal(bad.reached, fine.reached);
    assert.ok(bad.lastTry >= fine.lastTry);
  });
  test("answers with what to look for: the words, the bank's address once an account has it, and rules about emails", async () => {
    await attach("ann");
    const rule = (id, extra) => put("ann", "rules/" + id, { name: id, on: "email", when: { from: { has: "Bills@Lights.example" } }, then: { tags: ["bill"] }, enabled: true, order: 5, ...extra });
    await rule("r5", {}); await rule("r6", { enabled: false, when: { from: { has: "off.example" } } }); await rule("r7", { when: { from: { has: "shop.example" }, subject: { starts: "Your  Order" } } }); await rule("r8", { when: { subject: { has: "x" } } });
    assert.deepEqual((await taken(ANNS_MAIL, [])).filter.senders, [{ from: "notices@bank.example" }, { from: "bills@lights.example" }, { from: "shop.example", subject: "your order" }]);
    const many = filterFrom([], Array.from({ length: 500 }, (_, i) => ({ on: "email", when: { from: { has: `sender-${i}@invented.example` } } })));
    assert.ok(JSON.stringify(many).length <= 8000 && many.senders.length > 50, "it fits in a script's property");
  });
  test("through its store itself: five things to call, one kind of id, and nothing handed back", async () => {
    const inbox = inboxFor(db, "ann"), was = await everything("ann");
    assert.deepEqual(Object.keys(inbox).sort(), ["add", "beat", "filter", "heard", "looked"]);
    for (const uid of ["", null, undefined, "a/b", "..", "ann/lines/l1/x"]) assert.throws(() => inboxFor(db, uid), String(uid));
    for (const id of ["l1", "e1", "b1", "", "..", "mail-a/b", "mail-a/../../ben/lines/x", "../ben", null, 5]) await assert.rejects(async () => inbox.add([{ id, email: { a: 1 }, balance: null }], "script", 5), String(id));
    for (const email of [{}, { a: undefined }, { a: FieldValue.delete() }, { a: corner("ben") }, null]) await assert.rejects(async () => inbox.add([{ id: "mail-x", email, balance: null }], "script", 5));
    for (const [route, at] of [[], ["post", 5], ["app", 5], ["chat"], ["chat", NaN]]) await assert.rejects(async () => inbox.add([{ id: "mail-x", email: { gmailId: "x" }, balance: null }], route, at), String(route));
    await assert.rejects(async () => inbox.looked(5), "nothing is in, so nothing was looked over");
    assert.deepEqual(await everything("ann"), was);
    for (const how of [undefined, {}, { via: "post", reached: 1 }, { via: "chat" }, { via: "chat", reached: NaN }, { via: "script", reached: 6 }]) await assert.rejects(async () => inbox.beat(5, how), JSON.stringify(how));
    assert.deepEqual(await everything("ann"), was);
    // A count, and the feed's own four facts: no document.
    assert.equal(await inbox.heard(), null);
    assert.equal(await inbox.add([{ id: "mail-x", email: { gmailId: "x" }, balance: null }], "chat", 5), 1);
    assert.equal(await inbox.heard(), null);
    assert.equal(await inbox.add([{ id: "mail-x", email: { gmailId: "y" }, balance: null }], "chat", 5), 0);
    assert.equal(await inbox.beat(5, { via: "chat", reached: 4 }), undefined);
    assert.deepEqual(await inbox.heard(), { via: "chat", lastOk: 5, reached: 4, checked: null });
    for (const to of [5, NaN, undefined]) await assert.rejects(async () => inbox.looked(to), String(to));
    assert.equal(await inbox.looked(4), undefined); await inbox.looked(3);
    assert.deepEqual(await inbox.heard(), { via: "chat", lastOk: 5, reached: 4, checked: 4 });
  });
});

// ---- the second way in: Claude hands over what Gmail's own connector found (fetching.js) ----

const HOUR = 3600000, zulu = ms => new Date(ms).toISOString().replace(".000", "");
// An email of the script's as Claude hands the same one over.
const asClaude = ({ at, ...e }) => ({ ...e, when: zulu(at) });
const look = async token => (await ok(token, "email_search")).facts;
const heard = (uid, over) => put(uid, "feeds/gmail", { kind: "gmail", account: "", lastTry: 1, lastOk: Date.now(), lastError: "", via: "chat", reached: Date.now(), ...over });
// Hands some over under the search that is due, as if it ended there.
async function bring(token, emails, more = false){ const { search } = await look(token); return ok(token, "add_emails", { search: search.id, more, emails }); }

describe("emails brought in by Claude", () => {
  const on = recent(1);
  const mail = [bought("f1f1f1f1f1", on, "1 234.50", "INVENTED SHOP", { avail: "5 678" }), other("f2f2f2f2f2", on, "Lights <bills@lights.example>", "Your invoice", "R300.00 is due 05/12/2026"),
    { ...other("f3f3f3f3f3", on, "Shop <hello@shop.example>", "Your receipt"), snippet: "R5.00 " + "y".repeat(400) }];
  const bare = async (uid, routes) => { const all = {}; for (const c of ["emails", "balances"]) for (const d of (await corner(uid).collection(c).get()).docs) if (d.id.startsWith("mail-")){ const { _updatedAt, seenAt, origin: { route, ...origin }, ...rest } = d.data(); assert.ok(Number.isFinite(seenAt)); routes.add(route); all[`${c}/${d.id}`] = { ...rest, origin }; } return all; };

  test("the same email comes out the same by either way, and one that comes by both is stored once", async () => {
    await taken(ANNS_MAIL, mail); await bring(BEN, mail.map(asClaude));
    const ways = [new Set(), new Set()], script = await bare("ann", ways[0]), chat = await bare("ben", ways[1]);
    assert.deepEqual(ways.map(w => [...w]), [["script"], ["chat"]], "which way it came is the one thing that differs");
    assert.deepEqual(Object.keys(script).sort(), ["balances/mail-f1f1f1f1f1", "emails/mail-f1f1f1f1f1", "emails/mail-f2f2f2f2f2", "emails/mail-f3f3f3f3f3"]);
    assert.deepEqual(chat, script);
    assert.equal(chat["emails/mail-f3f3f3f3f3"].snippet.length, 300);
    // Now each by the other way too, and one of them saying something else.
    const raw = [await everything("ann", RAW), await everything("ben", RAW)];
    await heard("ann", { reached: Date.now() - 24 * HOUR });
    assert.deepEqual((({ taken, already }) => [taken, already])((await bring(ANN, [...mail, { ...mail[0], subject: "Invoice changed" }].map(asClaude))).facts), [0, 4]);
    await taken(BENS_MAIL, mail);
    assert.deepEqual([await everything("ann", RAW), await everything("ben", RAW)], raw);
    // The repeat is counted under the way it came by, as one the other way had brought. (heard() began Ann's feed afresh.)
    const times = async uid => Object.fromEntries(Object.entries((await got(uid, "feeds/gmail")).arrivals).map(([k, { at, ...n }]) => { assert.ok(Date.now() - at < 60000); return [k, n]; }));
    assert.deepEqual(await times("ann"), { chat: { added: 0, again: 0, other: 3 } });
    assert.deepEqual(await times("ben"), { chat: { added: 3, again: 0, other: 0 }, script: { added: 0, again: 0, other: 3 } });
    // One stored before its way was kept isn't guessed at: it counts as come again.
    await put("ben", "emails/mail-f1f1f1f1f1", { gmailId: "f1f1f1f1f1" }); await taken(BENS_MAIL, [mail[0]]);
    assert.deepEqual((await times("ben")).script, { added: 0, again: 1, other: 3 });
  });
  test("writes the emails, their balances and the heartbeat, and nothing else; answers in counts and no word of an email", async () => {
    await heard("ann", { reached: Date.now() - 24 * HOUR });
    const was = await everything("ann"), extra = [other("f4f4f4f4f4", on, "Friend <friend@people.example>", "Lunch at ZEBRAWORD"), { ...other("f5f5f5f5f5", on, "Deals <x@deals.example>", "Invoice ZEBRAWORD"), category: "promotions" }, { ...other("f6f6f6f6f6", on, "me@self.example", "Re: invoice"), category: "SENT" }, { ...other("f7f7f7f7f7", on, "S <s@s.example>", "Invoice"), category: "CATEGORY_UPDATES" }];
    const { text, facts } = await bring(ANN, [...mail, ...extra].map(asClaude)), now = await everything("ann");
    assert.deepEqual(Object.keys(now).filter(k => !(k in was)).sort(), ["balances/mail-f1f1f1f1f1", "emails/mail-f1f1f1f1f1", "emails/mail-f2f2f2f2f2", "emails/mail-f3f3f3f3f3", "emails/mail-f7f7f7f7f7"]);
    assert.deepEqual(Object.keys(was).filter(k => now[k] !== was[k]), ["feeds/gmail"]);
    assert.equal((await got("ann", "emails/mail-f7f7f7f7f7")).category, "updates");
    assert.deepEqual([facts.taken, facts.already, facts.notMoney, facts.unread], [4, 0, 3, 0]);
    assert.match(text, /^4 emails taken, 0 already there, 3 not about money and so not kept\.\nNothing more to fetch/);
    assert.doesNotMatch(text + JSON.stringify(facts), /ZEBRAWORD|INVENTED|lights|receipt@|5 ?678|1 ?234|f1f1|bank\.example/i);
    const feed = await got("ann", "feeds/gmail");
    assert.deepEqual([feed.via, feed.lastError, feed.lastOk], ["chat", "", feed.lastTry]);
    assert.ok(Date.now() - feed.reached < 60000);
  });
  test("a second person's token can't add to the first's corner or read of it", async () => {
    await attach("ann"); await bring(ANN, mail.map(asClaude));
    await put("ann", "rules/r9", { name: "x", on: "email", when: { from: { has: "annsecret-lights.example" } }, then: { tags: ["bill"], review: false }, enabled: true, order: 3 });
    const was = await everything("ann"), { search } = await look(BEN), said = [];
    const theirs = { ...asClaude(mail[0]), subject: mail[1].subject };
    for (const id of ["f1f1f1f1f1", "../../ann/emails/x", "mail-f1f1f1f1f1", "users/ann"]) said.push(await ok(BEN, "add_emails", { search: search.id, more: true, emails: [{ ...theirs, id }] }));
    for (const over of [{ uid: "ann" }, { path: "users/ann" }, { account: "acc1" }]){ await refused(BEN, "add_emails", { search: search.id, more: true, emails: [theirs], ...over }); await refused(BEN, "add_emails", { search: search.id, more: true, emails: [{ ...theirs, ...over }] }); }
    await refused(BEN, "email_search", { uid: "ann" }); said.push(await ok(BEN, "email_search"));
    assert.deepEqual(await everything("ann"), was);
    assert.doesNotMatch(JSON.stringify(said), /ann|bank\.example/i);
    assert.deepEqual((await corner("ben").collection("emails").get()).docs.map(d => d.id).sort(), ["e1", "mail-f1f1f1f1f1"]);
    assert.equal((await post(ANNS_MAIL, "tools/call", { name: "add_emails", arguments: { search: search.id, more: false, emails: [] } })).status, 401);
  });
  test("refuses more than it should be given, and writes nothing", async () => {
    const { search: { id: search } } = await look(ANN), one = asClaude(mail[0]), was = await everything("ann");
    for (const args of [{ emails: Array.from({ length: AT_MOST + 1 }, () => one) }, { emails: [{ ...one, snippet: "x".repeat(1001) }] }, { emails: [{ ...one, subject: "x".repeat(1001) }] }, { emails: [{ ...one, from: "x".repeat(501) }] },
      { emails: [{ ...one, body: "all of it" }] }, { emails: [{ ...one, category: "x".repeat(41) }] }, { emails: one }, {}, { emails: [], more: undefined }, { emails: [], search: undefined }]) await refused(ANN, "add_emails", { search, more: false, ...args });
    assert.deepEqual(await everything("ann"), was);
  });
  test("one that can't be read is counted, the rest go in, and the feed waits for it", async () => {
    const { search } = await look(ANN), send = emails => ok(ANN, "add_emails", { search: search.id, more: false, emails });
    const good = asClaude(mail[0]), { text, facts } = await send([good, { ...good, id: "not one" }, { ...good, id: "f8f8f8f8f8", when: on + "T10:00:00" }, { ...good, id: "f9f9f9f9f9", when: "yesterday" }]);
    assert.deepEqual([facts.taken, facts.unread, facts.search], [1, 3, null]);
    assert.match(text, /3 emails couldn't be read: .*Hand those over again/);
    assert.equal((await got("ann", "feeds/gmail")).reached, search.from - search.from % 1000);
    assert.equal((await send([{ ...good, id: "f8f8f8f8f8" }, { ...good, id: "f9f9f9f9f9", when: "Sat, 05 Dec 2026 10:00:00 +0200" }])).facts.taken, 2);
    assert.ok((await got("ann", "feeds/gmail")).reached > search.from);
  });
  test("the first search goes back a fortnight, each next one starts where the last ended, and then there is nothing", async () => {
    const begun = Date.now(), spans = [];
    let { search, upTo } = await look(ANN);
    assert.equal(upTo, null);
    for (let i = 0; search; i++){
      assert.ok(i < 9, "it never ends");
      const [, from, to] = /^after:(\d+) before:(\d+) /.exec(search.query).map(Number);
      assert.equal(search.id, `${from}-${to}`); assert.ok(search.query.includes(EXCEPT));
      spans.push([from, to, search.last]);
      ({ search } = (await ok(ANN, "add_emails", { search: search.id, more: false, emails: [] })).facts);
    }
    assert.equal(spans.length, 7);
    assert.ok(Math.abs(spans[0][0] - (begun / 1000 - 14 * 86400)) < 30);
    for (let i = 1; i < spans.length; i++) assert.ok(spans[i][0] <= spans[i - 1][1] - 3599 && spans[i][1] > spans[i - 1][1], "an hour is looked at twice, and no second is missed");
    assert.deepEqual(spans.map(s => s[2]), [false, false, false, false, false, false, true]);
    assert.ok(Math.abs(spans.at(-1)[1] - Date.now() / 1000) < 30);
    assert.match((await ok(ANN, "email_search")).text, /last brought in by Claude in a chat\.\nNothing more to fetch/);
  });
  test("a search left half done is given again, and no search leaves a hole", async () => {
    await heard("ann", { reached: Date.now() - 72 * HOUR });
    const { search, upTo } = await look(ANN), stay = async () => (await got("ann", "feeds/gmail")).reached;
    const half = await ok(ANN, "add_emails", { search: search.id, more: true, emails: [asClaude(mail[0])] });
    assert.match(half.text, /1 email taken.*\nThis search has more/); assert.equal(half.facts.search, null);
    assert.equal(await stay(), upTo); assert.equal((await look(ANN)).search.id, search.id);
    // One that starts after what is in, reaches past now, is too long, or is not one at all.
    const was = await everything("ann"), s = ms => Math.floor(ms / 1000), now = Date.now();
    for (const id of [`${s(upTo + 1000)}-${s(upTo + HOUR)}`, `${s(now - HOUR)}-${s(now)}`, `${s(upTo - HOUR)}-${s(now + HOUR)}`, `${s(upTo - 90 * HOUR)}-${s(now)}`, `${s(upTo)}-${s(upTo - 1000)}`, "all of it", "1-2", search.query])
      assert.match((await refused(ANN, "add_emails", { search: id.slice(0, 30), more: false, emails: [asClaude(mail[1])] })).text, /isn't a search My Money gave|Too big|Invalid/i, id);
    assert.deepEqual(await everything("ann"), was);
    await heard("ann", { reached: now - 24 * HOUR }); const still = await everything("ann");
    await refused(ANN, "add_emails", { search: `${s(now - 25 * HOUR)}-${s(now + HOUR)}`, more: false, emails: [asClaude(mail[1])] });
    assert.deepEqual(await everything("ann"), still);
    await heard("ann", { reached: upTo });
    // An older one done again takes nothing back.
    await ok(ANN, "add_emails", { search: search.id, more: false, emails: [] }); const far = await stay(); assert.ok(far > upTo);
    await ok(ANN, "add_emails", { search: search.id, more: false, emails: [] }); assert.equal(await stay(), far);
  });
  test("with the script running there is nothing to fetch; once it goes quiet Claude carries on from where it stopped", async () => {
    await taken(ANNS_MAIL, []);
    assert.match((await ok(ANN, "email_search")).text, /last brought in by the script in Gmail\.\nNothing to fetch: the script in Gmail is running/);
    const hour = Date.now() - HOUR; await put("ann", "feeds/gmail", { kind: "gmail", account: "", lastTry: hour, lastOk: hour, lastError: "", via: "script", reached: hour });
    assert.equal((await look(ANN)).search, null);
    // As it was stored before there were two ways.
    const then = Date.now() - 5 * HOUR; await put("ann", "feeds/gmail", { kind: "gmail", account: "", lastTry: then, lastOk: then, lastError: "" });
    const { via, search } = await look(ANN);
    assert.deepEqual([via, search.from, search.last], ["script", then - HOUR, true]);
    await bring(ANN, []); assert.equal((await got("ann", "feeds/gmail")).via, "chat");
    await taken(ANNS_MAIL, []); assert.equal((await got("ann", "feeds/gmail")).via, "script");
  });
  test("once the mail is in, one quick look for what the feed missed, and not again the same morning", async () => {
    const s = ms => Math.floor(ms / 1000), look2 = () => ok(ANN, "email_search"), feed = () => got("ann", "feeds/gmail");
    // Not before there is any mail, nor while some is left to fetch.
    assert.equal((await look2()).facts.check, null);
    await heard("ann", { reached: Date.now() - 72 * HOUR });
    const first = await look2(); assert.equal(first.facts.check, null); assert.doesNotMatch(first.text, /quick look/);
    assert.equal((await ok(ANN, "add_emails", { search: first.facts.search.id, more: true, emails: [] })).facts.check, null);
    const midway = await ok(ANN, "add_emails", { search: first.facts.search.id, more: false, emails: [] }); assert.ok(midway.facts.search); assert.equal(midway.facts.check, null);
    const { text, facts: { check, upTo } } = await ok(ANN, "add_emails", { search: midway.facts.search.id, more: false, emails: [] });
    // The first covers a day, up to where the mail is in, and leaves out what the filter's words would have found.
    assert.match(text, /one quick look for what the feed missed\. Search Gmail once.*\n.*\nLook at the newest 25 conversations and no more, by sender and subject alone\./);
    assert.ok(check.query.startsWith(`after:${s(check.from)} before:${s(check.to)} `) && check.query.includes(EXCEPT), check.query);
    for (const w of WORDS) assert.ok(check.query.includes(`-subject:${/ |\//.test(w) ? `"${w}"` : w}`), w);
    assert.doesNotMatch(check.query, / subject:/); assert.deepEqual([check.to, check.to - check.from], [upTo, 24 * HOUR]);
    assert.deepEqual((await look2()).facts.check, check, "asked again before it is done, it is the same one");
    // What Claude picks is kept, though the filter lacks it; what is sent or advertising still isn't. No word of it comes back.
    const was = await everything("ann"), odd = other("d1d1d1d1d1", on, "Club <x@club.example>", "ZEBRAWORD subs for spring"), known = other("d2d2d2d2d2", on, "Shop <x@shop.example>", "Your receipt");
    const found = await ok(ANN, "add_emails", { search: check.id, more: false, emails: [odd, known, { ...odd, id: "d3d3d3d3d3", category: "SENT" }].map(asClaude) }), now = await everything("ann");
    assert.deepEqual([found.facts.taken, found.facts.filterLacks, found.facts.notMoney, found.facts.check], [2, 1, 1, null]);
    assert.match(found.text, /^2 emails the feed missed, now in\..*one short sentence.*\n.*note that as a gap in general words/); assert.doesNotMatch(found.text + JSON.stringify(found.facts), /ZEBRAWORD|club/i);
    assert.deepEqual(Object.keys(now).filter(k => now[k] !== was[k]).sort(), ["emails/mail-d1d1d1d1d1", "emails/mail-d2d2d2d2d2", "feeds/gmail"]);
    assert.equal((await got("ann", "emails/mail-d1d1d1d1d1")).origin.route, "chat"); assert.equal((await feed()).checked, s(check.to) * 1000);
    assert.equal((await look2()).facts.check, null);
    // Half a day on there is one again, from where the last ended; a long time away is a week at most.
    const at = Date.now(); await heard("ann", { reached: at, checked: at - 20 * HOUR }); assert.equal((await look2()).facts.check.from, at - 20 * HOUR);
    await heard("ann", { reached: at, checked: at - 11 * HOUR }); assert.equal((await look2()).facts.check, null);
    await heard("ann", { reached: at, checked: at - 30 * 24 * HOUR }); const week = (await look2()).facts.check; assert.equal(week.to - week.from, 7 * 24 * HOUR);
    // Nothing found: say nothing. One that can't be read is asked for again.
    const bad = await ok(ANN, "add_emails", { search: week.id, more: false, emails: [{ ...asClaude(odd), id: "not one" }] });
    assert.match(bad.text, /1 email couldn't be read/); assert.deepEqual((await look2()).facts.check, week);
    const none = await ok(ANN, "add_emails", { search: week.id, more: false, emails: [] });
    assert.equal(none.text, "Nothing was missed, so say nothing of it."); assert.equal((await look2()).facts.check, null);
    // And no check that wasn't given: past what is in, too long, backwards.
    const still = await everything("ann");
    for (const [a, b] of [[at - HOUR, at + HOUR], [at - 8 * 24 * HOUR, at - HOUR], [at, at - HOUR]]) await refused(ANN, "add_emails", { search: `check-${s(a)}-${s(b)}`, more: false, emails: [asClaude({ ...odd, id: "d4d4d4d4d4" })] });
    assert.deepEqual(await everything("ann"), still);
  });
  test("with the script running the quick look is still Claude's to do, and leaves the feed the script's", async () => {
    await taken(ANNS_MAIL, []); const { check, search } = await look(ANN); assert.equal(search, null); assert.ok(check);
    await ok(ANN, "add_emails", { search: check.id, more: false, emails: [] });
    const { via, reached, checked } = await got("ann", "feeds/gmail"); assert.equal(via, "script"); assert.ok(checked <= reached);
    await taken(ANNS_MAIL, []); assert.equal((await got("ann", "feeds/gmail")).checked, checked);
  });
  test("a sender is the same one with or without the dots Gmail's connector leaves out", async () => {
    await put("ann", "accounts/acc1", { name: "ANNSECRET BANK cheque 0001", bank: "x", type: "cheque", currency: "ZAR", notices: [{ from: "card.notices@bank.example", tail: "000001" }] });
    await put("ann", "rules/r9", { name: "x", on: "email", when: { from: { has: "the.lights@power.example" } }, then: { tags: ["bill"], review: false }, enabled: true, order: 3 });
    await bring(ANN, [{ ...bought("f1f1f1f1f1", on, "10.00", "SHOP", { avail: "900" }), from: "cardnotices@bank.example" }, other("f2f2f2f2f2", on, "thelights@power.example", "Hello from us")].map(asClaude));
    const { facts } = await ok(ANN, "briefing"), acc = facts.accounts.find(a => a.account.endsWith("0001"));
    assert.deepEqual([acc.posting?.spent, acc.available?.cents], [1000, 90000]);
    assert.deepEqual((await ok(ANN, "find", { tag: "bill" })).facts.items.map(i => i.id), ["mail-f2f2f2f2f2", "e1"]);
    // Only the dots before the @: another domain is another sender.
    await bring(ANN, []); await heard("ann", { reached: Date.now() - 24 * HOUR });
    await bring(ANN, [asClaude({ ...bought("f3f3f3f3f3", on, "99.00", "SHOP"), from: "cardnotices@bankexample" })]);
    assert.equal((await ok(ANN, "briefing")).facts.accounts.find(a => a.account.endsWith("0001")).posting.spent, 1000);
  });
  test("the briefing says who brought the mail in and when, and a day without it kindly", async () => {
    await heard("ann", {}); assert.doesNotMatch((await ok(ANN, "briefing")).text, /mail was last|email feed/);
    await heard("ann", { lastOk: Date.now() - 30 * HOUR, reached: Date.now() - 30 * HOUR });
    const { text, facts } = await ok(ANN, "briefing"), feed = facts.feeds.find(f => f.feed === "gmail");
    assert.match(text, /The mail was last brought in on .*, by Claude, so spending since then may be missing\. With Gmail in this chat, email_search says what to fetch\./);
    assert.deepEqual([feed.via, feed.stale, feed.upTo], ["chat", true, null]);
    await heard("ann", { reached: Date.now() - 200 * HOUR });
    assert.match((await ok(ANN, "briefing")).text, /by Claude, and is in only up to \d+ \w+ \d{4} at \d\d:\d\d, so spending/);
  });
});

describe("an email in a session", () => {
  const items = async () => (await ok(ANN, "queue", { limit: 50 })).facts.items;
  test("what is spent and not yet posted, and the available balance, are said on their own; a line that comes takes its notice", async () => {
    await attach("ann");
    const stood = (await ok(ANN, "briefing")).facts.accounts, was = (await ok(ANN, "summarise", { by: ["kind"], kind: "all" })).facts;
    await taken(ANNS_MAIL, [bought("d1d1d1d1d1", recent(1), "250.00", "INVENTED DELI", { avail: "4 321" }), bought("d2d2d2d2d2", recent(3), "123.45", "ANNSECRET GROCER")]);
    const { text, facts } = await ok(ANN, "briefing"), acc = facts.accounts.find(a => a.account.endsWith("0001"));
    assert.deepEqual(acc.posting, { spent: 25000, moved: 0, in: 0, count: 1 });
    assert.match(spaces(text), /Not yet posted on ANNSECRET BANK cheque 0001, by 1 notice from the bank: R 250\.00 spent\. It is in no balance or total yet, and what posts can differ\./);
    assert.match(spaces(text), /Available on ANNSECRET BANK cheque 0001: R 4 321, by the bank's notice of .* at 13:26\. That is what can still be spent, and another figure than the balance\./);
    // No balance and no total has moved.
    assert.deepEqual(facts.accounts.map(({ posting, available, ...a }) => a), stood.map(({ posting, available, ...a }) => a));
    assert.deepEqual((await ok(ANN, "summarise", { by: ["kind"], kind: "all" })).facts, was);
    assert.ok(!(await items()).some(i => i.id.startsWith("mail-")), "neither is asked about yet");
    const found = (await ok(ANN, "find", { text: "notices@bank" })).text;
    assert.match(spaces(found), /R 123\.45 out[^\n]*its line is l1/); assert.match(spaces(found), /R 250\.00 out[^\n]*not posted yet/);
    // The line comes: nothing is left to say, and nobody was asked.
    await put("ann", "lines/n1", line(recent(0), -25000, "INVENTED DELI", { bought: recent(1), merchant: "INVENTED DELI" }));
    assert.equal((await ok(ANN, "briefing")).facts.accounts.find(a => a.account.endsWith("0001")).posting, null);
  });
  test("a notice with no line a week on is one thing in the queue, and says which line it might be", async () => {
    await attach("ann");
    await put("ann", "lines/n1", line(recent(20), -20500, "INVENTED DINER", { bought: recent(21), merchant: "INVENTED DINER" }));
    await taken(ANNS_MAIL, [bought("d3d3d3d3d3", recent(21), "180.00", "INVENTED DINER"), bought("d4d4d4d4d4", recent(20), "60.00", "INVENTED KIOSK")]);
    const q = Object.fromEntries((await items()).filter(i => i.id.startsWith("mail-")).map(i => [i.id, i.question]));
    assert.match(spaces(q["mail-d3d3d3d3d3"].ask), /^No line came for this amount\. Is it INVENTED DINER, R 205\.00, .*id n1/);
    assert.match(q["mail-d4d4d4d4d4"].ask, /week past it and no line has come\. Did it fall away\?/);
    const raw = await everything("ann", RAW);
    await ok(ANN, "review", { items: [{ id: "mail-d3d3d3d3d3", links: ["n1"] }, { id: "mail-d4d4d4d4d4", by: "person", status: "reviewed", note: "cancelled" }] });
    assert.ok(!(await items()).some(i => i.id.startsWith("mail-")));
    assert.deepEqual((await got("ann", "annotations/n1")).links, ["mail-d3d3d3d3d3"]);
    assert.deepEqual(await everything("ann", RAW), raw);
  });
  test("a line found for a notice can be let go of, and stays let go", async () => {
    await attach("ann");
    await taken(ANNS_MAIL, [bought("d5d5d5d5d5", recent(3), "123.45", "SOMEWHERE ELSE")]);
    const state = async () => (await ok(ANN, "find", { text: "somewhere else" })).facts.items[0].line;
    assert.equal(await state(), "l1");
    await ok(ANN, "review", { items: [{ id: "mail-d5d5d5d5d5", links: [] }] });
    assert.equal(await state(), "");
    assert.deepEqual((await got("ann", "annotations/mail-d5d5d5d5d5")).not, ["link:l1"]);
    await ok(ANN, "review", { items: [{ id: "l1", links: ["mail-d5d5d5d5d5"] }] });
    assert.deepEqual([await state(), (await got("ann", "annotations/mail-d5d5d5d5d5")).not], ["l1", []]);
  });
  test("a notice for an account nobody has named is apart, in no figure, and says where to name it", async () => {
    await taken(ANNS_MAIL, [bought("d6d6d6d6d6", recent(1), "10.00", "SHOP", { avail: "700" })]);
    const { text, facts } = await ok(ANN, "briefing");
    assert.deepEqual(facts.unnamedAccounts, [{ number: "000001", notices: 1, newest: recent(1) }]);
    assert.ok(facts.accounts.every(a => a.posting === null && a.available === null));
    assert.match(text, /1 notice from the bank, the newest of .*, is for an account nobody has named, whose number ends 0001\. The app asks which it is, on Today\./);
    // The same number in an email from someone else puts nothing on the account.
    await attach("ann");
    await taken(ANNS_MAIL, [{ ...bought("d7d7d7d7d7", recent(1), "999.00", "SHOP", { avail: "1" }), from: "Invented Bank <someone@else.example>" }]);
    const acc = (await ok(ANN, "briefing")).facts.accounts.find(a => a.account.endsWith("0001"));
    assert.deepEqual([acc.posting.spent, acc.available.cents], [1000, 70000]);
  });
  test("an unknown sender is asked about, sorted by one tag, and a rule sorts the next; a bill still waits to be seen", async () => {
    await put("ann", "annotations/e1", ann({ of: "email", status: "reviewed", statusBy: "me" }));
    await taken(ANNS_MAIL, [other("e1e1e1e1e1", recent(2), "Lights <bills@lights.example>", "Your invoice", "R300.00 is due"), other("e2e2e2e2e2", recent(1), "News <news@papers.example>", "Payment options", "")]);
    const q = Object.fromEntries((await items()).map(i => [i.id, i]));
    assert.match(q["mail-e1e1e1e1e1"].question.ask, /^What is it: bill, renewal, receipt, confirmation, or nothing to do with money\?/);
    assert.equal(q["mail-e1e1e1e1e1"].open, "https://mail.google.com/mail/#all/e1e1e1e1e1");
    const dry = await ok(ANN, "save_rule", { on: "email", when: { from: { has: "bills@lights.example" } }, then: { tags: ["bill"] }, save: false });
    assert.match(dry.text, /tag it bill/); assert.doesNotMatch(dry.text, /mark it reviewed|In no lens/);
    await refused(ANN, "save_rule", { on: "email", when: { from: { has: "x" } }, then: { tags: ["bill", "receipt"] } });
    await ok(ANN, "save_rule", { on: "email", when: { from: { has: "bills@lights.example" } }, then: { tags: ["bill"] }, save: true });
    const bill = (await items()).find(i => i.id === "mail-e1e1e1e1e1");
    assert.deepEqual([bill.sort, bill.question.ask], ["bill", "Expected, and is it right?"]);
    // One that comes after the rule is sorted at once, with nothing written about it, and is found by its sort.
    await taken(ANNS_MAIL, [other("e3e3e3e3e3", recent(0), "Lights <bills@lights.example>", "Your next invoice", "")]);
    assert.equal(await got("ann", "annotations/mail-e3e3e3e3e3"), undefined);
    assert.deepEqual((await ok(ANN, "find", { tag: "bill" })).facts.items.map(i => i.id), ["mail-e3e3e3e3e3", "mail-e1e1e1e1e1", "e1"]);
    await ok(ANN, "review", { items: [{ id: "mail-e2e2e2e2e2", by: "person", status: "reviewed" }] });
    assert.deepEqual((await items()).filter(i => i.kind === "email").map(i => i.id), ["mail-e3e3e3e3e3", "mail-e1e1e1e1e1"]);
    // One tag of the four, and the second put on takes the place of the first.
    await ok(ANN, "review", { items: [{ id: "mail-e1e1e1e1e1", by: "person", tags: ["receipt"] }] });
    assert.deepEqual((await got("ann", "annotations/mail-e1e1e1e1e1")).tags, { receipt: "me" });
  });
  test("the feed is said to be quiet after hours, and trouble is said, neither as a fault of the person's", async () => {
    await taken(ANNS_MAIL, []);
    assert.doesNotMatch((await ok(ANN, "briefing")).text, /email feed/);
    await taken(ANNS_MAIL, [], { error: "gmail" });
    assert.match((await ok(ANN, "briefing")).text, /The email feed is running, though its last look had trouble\. The last try failed: Gmail could not be searched\./);
    await put("ann", "feeds/gmail", { kind: "gmail", account: "", lastTry: 1, lastOk: Date.now() - 4 * 3600000, lastError: "" });
    assert.match((await ok(ANN, "briefing")).text, /The email feed was last heard from on .*, so spending since then may be missing\./);
    const fed = async days => { await put("ann", "feeds/statement-acc1", { kind: "statement", account: "acc1", lastTry: 1, lastOk: Date.now() - days * 86400000, lastError: "" }); return (await ok(ANN, "briefing")).text; };
    assert.doesNotMatch(await fed(2), /It's been/);
    assert.match(await fed(3), /It's been 3 days since a statement for ANNSECRET BANK cheque 0001/);
  });
});
