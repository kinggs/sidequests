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
const { money } = await import("./words.js");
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
  return out;
}
const put = (uid, path, data) => corner(uid).collection(path.split("/")[0]).doc(path.split("/")[1]).set({ ...data, _updatedAt: FieldValue.serverTimestamp() });
const line = (posted, cents, desc, extra = {}) => ({ account: "acc1", posted, cents, desc, n: 1, seq: 1, shape: "other", merchant: "", card: "", bought: null, balance: null, bankId: "", upload: "up1", ...extra });
const ann = (extra = {}) => ({ of: "line", tags: {}, not: [], note: "", status: "new", statusBy: "", links: [], expected: null, ...extra });
const recent = back => new Date(Date.now() - back * 86400000).toISOString().slice(0, 10);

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
    put(uid, "knowledge/what-matters-now", { title: "What matters now", markdown: `${mark} first thoughts`, updatedAt: 1000, changes: [{ at: 1000, why: "to begin", was: "" }] }),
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
  test("six tools, each opening with the spoken name, flagged for what it does, taking no uid or path", async () => {
    const { tools } = (await (await post(ANN, "tools/list")).json()).result;
    assert.deepEqual(Object.fromEntries(tools.map(t => [t.name, t.annotations.readOnlyHint])),
      { queue: true, find: true, read_note: true, save_note: false, note_gap: false, close_session: false });
    for (const t of tools){
      assert.match(t.description, /^My Money: /);
      if (!t.annotations.readOnlyHint) assert.equal(t.annotations.destructiveHint, false);
      assert.equal(t.inputSchema.additionalProperties, false);
      for (const k of Object.keys(t.inputSchema.properties)) assert.doesNotMatch(k, /uid|user|person|path|collection|token/i);
    }
  });
  test("the read-only tools write nothing at all", async () => {
    const was = await everything("ann");
    await ok(ANN, "queue"); await ok(ANN, "find", { text: "grocer" }); await ok(ANN, "read_note"); await ok(ANN, "read_note", { note: "Open questions" });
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
    for (const x of CLIMB){
      await hear("find", { text: x }); await hear("find", { account: x }); await hear("find", { tag: x });
      await hear("read_note", { note: x, earlier: true });
      await hear("save_note", { note: x, markdown: "from ben", why: "trying" });
      await hear("close_session", { reviewed: 0, learned: "trying", rules: [x] }); await hear("close_session", { reviewed: 0, learned: "trying", notes: [x] }); await hear("close_session", { reviewed: 0, learned: "trying", gaps: [x] });
    }
    await hear("note_gap", { missing: "a way in", asked: "a way in", kind: "tool" });
    for (const [name, args, r] of heard){
      // Ben's own words come back to him ("no account is called ANNSECRET"); Ann's never do.
      const said = JSON.stringify([r.text, r.facts]).replaceAll(JSON.parse(args).text ?? "\0", "");
      assert.doesNotMatch(said, /ANNSECRET (BANK|GROCER|CAFE|SALARY|HARDWARE|OLD|UTILITIES|bill|paint|settled|first)/, `${name} ${args}`);
    }
    assert.ok(heard.some(([n,, r]) => n === "queue" && r.text.includes("BENS GROCER")), "Ben sees his own");
    assert.deepEqual(await everything("ann"), was);
    // And nothing was written beside the two corners.
    assert.deepEqual((await db.collection("sidequests/ken-jou-geld/users").listDocuments()).map(d => d.id).sort(), ["ann", "ben"]);
    assert.deepEqual((await db.listCollections()).map(c => c.id), ["sidequests"]);
  });
  test("can't name another person: a uid or a path is refused as input", async () => {
    for (const extra of [{ uid: "ann" }, { user: "ann" }, { path: "users/ann/lines" }])
      for (const [name, args] of [["queue", {}], ["find", {}], ["read_note", {}], ["save_note", { note: "a", markdown: "b", why: "c" }], ["note_gap", { missing: "a", asked: "b", kind: "tool" }], ["close_session", { reviewed: 0, learned: "a" }]]){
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
    await ok(ANN, "note_gap", { missing: "x", asked: "x", kind: "data" });
    await ok(ANN, "close_session", { reviewed: 2, learned: "x", rules: ["r1"], notes: ["What matters now"], gaps: ["g1"] });
    const now = await everything("ann");
    assert.deepEqual(await everything("ann", RAW), raw);
    for (const k of Object.keys(was)){
      assert.ok(k in now, k + " is gone");
      if (k !== "knowledge/what-matters-now") assert.equal(now[k], was[k], k + " changed");
    }
    assert.equal(Object.keys(now).length, Object.keys(was).length + 3);
  });
  test("through the store itself: raw, unknown and unlisted collections are refused", async () => {
    const store = storeFor(db, "ann"), was = await everything("ann");
    assert.deepEqual([...WRITABLE].filter(c => RAW.includes(c)), []);
    for (const c of ["lines", "balances", "emails", "uploads", "accounts", "feeds", "annotations", "rules", "lenses", "expected", "profiles", "lines/l1/x", "../ben", "", undefined, "__proto__", "constructor"]){
      await assert.rejects(async () => store.create(c, { cents: 1 }), { name: "Error" }, `create in ${c}`);
      await assert.rejects(async () => store.change(c, "l1", () => ({ cents: 1 })), { name: "Error" }, `change in ${c}`);
    }
    for (const c of ["profiles", "../ben", "", "members", "lines/l1/x"]) for (const f of [() => store.list(c), () => store.load(c, "x"), () => store.loadMany(c, ["x"]), () => store.count(c)]) await assert.rejects(async () => f());
    assert.deepEqual(await everything("ann"), was);
  });
  test("through the store itself: no delete, no sentinel, no empty document, no odd id", async () => {
    const store = storeFor(db, "ann"), was = await everything("ann");
    assert.deepEqual(Object.keys(store).sort(), ["change", "count", "create", "list", "load", "loadMany"]);
    assert.throws(() => { "use strict"; store.delete = () => {}; }, TypeError);
    class Odd { constructor(){ this.a = 1; } }
    for (const bad of [{ title: FieldValue.delete() }, { a: { b: FieldValue.delete() } }, { a: [FieldValue.serverTimestamp()] }, {}, { id: "x" }, { a: undefined }, { a: NaN }, { a: new Odd() }, { a: corner("ben") }, undefined, "text", []]){
      await assert.rejects(async () => store.change("knowledge", "what-matters-now", () => bad));
      await assert.rejects(async () => store.create("gaps", bad));
    }
    for (const id of ["", ".", "..", "a/b", "../../ben/lines/l1", "x/sub/y", "__x__", null, 5, "é".repeat(800)]){
      await assert.rejects(async () => store.change("knowledge", id, () => ({ a: 1 })), String(id));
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
    assert.deepEqual(files.sort(), ["auth.js", "connector.js", "index.js", "store.js", "tools.js", "words.js"]);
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
    assert.deepEqual([facts.left, facts.lines, facts.emails], [4, 3, 1]);
    assert.match(text, /^4 things to look at: 3 bank lines and 1 email\. All of them/);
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
    assert.match((await ok(ANN, "find", { tag: "income" })).text, /the rest take it from the amount/);
  });
  test("a limit gives the newest and says there are more", async () => {
    const { text, facts } = await ok(ANN, "find", { limit: 2 });
    assert.deepEqual(facts.items.map(i => i.id), ["l1", "l2"]);
    assert.equal(facts.more, true);
    assert.match(text, /^The newest 2, and there are more/);
  });
});

describe("notes", () => {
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
    const { _updatedAt, ...doc } = (await corner("ann").collection("knowledge").doc("what-matters-now").get()).data();
    assert.equal(typeof _updatedAt.toMillis(), "number");
    assert.equal(doc.title, "What matters now");
    assert.equal(doc.markdown, "third thoughts");
    assert.ok(doc.updatedAt >= from);
    assert.deepEqual(doc.changes.map(({ at, ...c }) => c), [{ why: "to begin", was: "" }, { why: "clearer", was: "ANNSECRET first thoughts" }, { why: "clearer still", was: "# Second\n\nthoughts" }]);
    assert.ok(doc.changes.slice(1).every(c => c.at >= from));
    assert.match((await ok(ANN, "read_note", { note: "What matters now", earlier: true })).text, /third thoughts[\s\S]*clearer still\. Before that it said:\n# Second/);
    assert.doesNotMatch((await ok(ANN, "read_note", { note: "What matters now" })).text, /first thoughts/);
  });
  test("two changes at once both land, one after the other", async () => {
    await Promise.all(["one", "two", "three"].map(t => ok(ANN, "save_note", { note: "What matters now", markdown: t, why: t })));
    const doc = (await corner("ann").collection("knowledge").doc("what-matters-now").get()).data();
    assert.equal(doc.changes.length, 4);
    assert.deepEqual([...doc.changes.slice(2).map(c => c.was), doc.markdown].sort(), ["one", "three", "two"]);
  });
  test("a new one, the same text again, a name with no letters, and too much history", async () => {
    assert.equal((await ok(ANN, "save_note", { note: "open questions", markdown: "- one", why: "to begin" })).facts.isNew, true);
    const at = corner("ann").collection("knowledge").doc("open-questions"), doc = (await at.get()).data();
    assert.equal(doc.title, "Open questions");
    assert.deepEqual(doc.changes.map(c => c.was), [""]);
    assert.equal((await ok(ANN, "save_note", { note: "Open questions", markdown: "- one", why: "again" })).facts.saved, false);
    assert.deepEqual((await at.get()).data(), doc);
    await refused(ANN, "save_note", { note: "!!!", markdown: "x", why: "x" });
    await refused(ANN, "save_note", { note: "Open questions", markdown: "   ", why: "to empty it" });
    await refused(ANN, "save_note", { note: "Open questions", markdown: "x" });
    await put("ann", "knowledge/full", { title: "Full", markdown: "a", updatedAt: 1, changes: Array.from({ length: 45 }, () => ({ at: 1, why: "x", was: "y".repeat(20000) })) });
    assert.match((await refused(ANN, "save_note", { note: "Full", markdown: "b", why: "x" })).text, /no longer fits\. Nothing was saved/);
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

test("money is written exactly as the app writes it, whatever the currency", async () => {
  const app = await import("../engine.js");
  for (const c of [...Intl.supportedValuesOf("currency"), "", "XYZ"]) for (const n of [0, 5, -5, 99, 100000, -1234567, 123456789]) assert.equal(money(n, c), app.money(n, c), `${n} ${c}`);
  assert.equal(money(-1234567, "ZAR").replace(/\s/g, " "), "−R 12 345.67");
});
