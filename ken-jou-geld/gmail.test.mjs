// Tests for ken-jou-geld/gmail/Code.gs, run here with Google's services played by hand. Run from the
// repo root:  node --test
//
// What this can't prove is Google's side: that the services answer as they do here. Every email is invented.

import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import { EXCEPT, OUTSIDE, WORDS, filterFrom, queryFor, wants } from "./functions/filter.js";

const read = f => fs.readFileSync(new URL(f, import.meta.url), "utf8");
const code = read("gmail/Code.gs"), manifest = JSON.parse(read("gmail/appsscript.json"));
const NOW = Date.parse("2031-05-14T12:00:00Z"), S = NOW / 1000, DAY = 86400, TOKEN = "ab".repeat(32);

// One Google account: its mail, the script's properties and timers, and the server it posts to.
function account({ mail = [], props = {}, answer = () => ({ status: 200, body: { filter: { words: ["invoice"], senders: [] } } }), tick = 0, locked = false, gmail = {} } = {}){
  const g = { props: { TOKEN, ...props }, posts: [], triggers: [], asked: [], got: [], logs: [], released: 0, now: NOW };
  const service = {
    Gmail: { Users: { Messages: {
      list(who, opts){
        g.asked.push(opts.q); assert.equal(who, "me"); gmail.list?.();
        const [, from, to] = /^after:(\d+) before:(\d+) /.exec(opts.q).map(Number), all = mail.filter(m => m.at / 1000 >= from && m.at / 1000 < to), at = Number(opts.pageToken || 0);
        return { ...(all.length && { messages: all.slice(at, at + opts.maxResults).map(m => ({ id: m.id })) }), ...(at + opts.maxResults < all.length && { nextPageToken: String(at + opts.maxResults) }) };
      },
      get(who, id, opts){
        g.got.push(opts); g.now += tick;
        const m = mail.find(x => x.id === id);
        return { id, internalDate: String(m.at), ...(m.labels && { labelIds: m.labels }), ...("snippet" in m && { snippet: m.snippet }), payload: { headers: [{ name: "FROM", value: m.from }, { name: "Subject", value: m.subject }] } };
      }
    } } },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => g.props[k] ?? null, setProperty: (k, v) => { assert.equal(typeof v, "string"); assert.ok(v.length < 9000); g.props[k] = v; } }) },
    LockService: { getScriptLock: () => ({ tryLock: () => !locked, releaseLock: () => g.released++ }) },
    ScriptApp: {
      getProjectTriggers: () => [...g.triggers], deleteTrigger: t => { g.triggers = g.triggers.filter(x => x !== t); },
      newTrigger: fn => ({ timeBased: () => ({ everyMinutes: n => ({ create: () => g.triggers.push({ fn, n }) }) }) })
    },
    UrlFetchApp: { fetch(url, o){
      const body = JSON.parse(o.payload), { status, body: said } = answer(body, g.posts.length);
      g.posts.push({ url, body, auth: o.headers.Authorization, method: o.method });
      return { getResponseCode: () => status, getContentText: () => JSON.stringify(said) };
    } },
    console: { log: (...a) => g.logs.push(a.join(" ")) },
    Date: class extends Date { static now(){ return g.now; } }
  };
  const world = vm.createContext(service);
  vm.runInContext(code, world);
  // What the script throws and returns belongs to its own world, so only plain text and numbers come out.
  g.run = name => { try { return world[name](); } catch (e) { throw new Error(e.message); } };
  g.value = js => JSON.parse(vm.runInContext(`JSON.stringify(${js})`, world));
  return g;
}
let n = 0;
const email = (subject, ago = 600, extra = {}) => ({ id: "m" + ++n, from: "Shop <hello@shop.example>", subject, at: NOW - ago * 1000, snippet: "Some words", labels: ["INBOX", "CATEGORY_UPDATES"], ...extra });
const subjects = g => g.posts.flatMap(p => p.body.emails.map(e => e.subject));

test("the permission is to read mail, make a request and set a timer: nothing else, and one address", () => {
  assert.deepEqual(manifest.oauthScopes.map(s => s.split("/auth/")[1]), ["gmail.readonly", "script.external_request", "script.scriptapp"]);
  assert.deepEqual(manifest.dependencies.enabledAdvancedServices, [{ userSymbol: "Gmail", serviceId: "gmail", version: "v1" }]);
  assert.deepEqual([manifest.urlFetchWhitelist, manifest.exceptionLogging], [[account().value("SERVER")], "NONE"]);
  // Only the two calls that read are there, and never the service that could do more.
  assert.doesNotMatch(code.replace(/^\s*\/\/.*$/gm, ""), /GmailApp|MailApp|DriveApp|\.(send|modify|trash|delete|insert|batchModify|import|untrash)\(|format: "(full|raw)"/);
  assert.deepEqual([...new Set(code.match(/Gmail\.Users\.[\w.]+/g))].sort(), ["Gmail.Users.Messages.get", "Gmail.Users.Messages.list"]);
});
test("no token is in the file, and its first words are words the server looks for", async () => {
  assert.doesNotMatch(code, /[0-9a-f]{32}/i);
  const server = read("functions/emails.js");
  assert.deepEqual(account().value("FIRST.words").filter(w => !WORDS.includes(w)), []);
  assert.equal(account().value("AT_MOST"), Number(/AT_MOST = (\d+)/.exec(server)[1]));
});
test("hands over five things about an email and its id, and asks Gmail for no more", () => {
  const long = email("Your invoice", 600, { snippet: "x".repeat(900) }), bare = email("Your receipt"); delete bare.snippet; delete bare.labels;
  const g = account({ mail: [long, bare], props: { UNTIL: String(S - 1200) } });
  assert.equal(g.run("look"), 2);
  const sent = g.posts.flatMap(p => p.body.emails);
  assert.deepEqual(sent[0], { id: long.id, from: long.from, subject: "Your invoice", at: long.at, snippet: "x".repeat(300), category: "updates" });
  assert.deepEqual([sent[1].snippet, sent[1].category], ["", ""]);
  for (const o of g.got) assert.deepEqual(JSON.parse(JSON.stringify(o)), { format: "metadata", metadataHeaders: ["From", "Subject"], fields: "id,internalDate,labelIds,snippet,payload/headers" });
  assert.deepEqual([...new Set(g.posts.map(p => [p.url, p.auth, p.method].join()))], [[g.value("SERVER"), "Bearer " + TOKEN, "post"].join()]);
  assert.deepEqual(g.logs, []);
});
test("keeps whole words of a subject, and leaves the three other tabs and its own mail out", () => {
  const yes = ["Invoice 44", "your  INVOICES", "R5 t/fer from x", "re: Receipt"], no = ["Billie sings", "Billboard news", "Hello", "Understatement"];
  const g = account({ mail: [...yes, ...no].map(s => email(s)).concat(["CATEGORY_PROMOTIONS", "CATEGORY_SOCIAL", "CATEGORY_FORUMS", "SENT", "DRAFT"].map(l => email("Invoice from " + l, 600, { labels: [l] }))), props: { UNTIL: String(S - 1200) } });
  g.run("look");
  assert.deepEqual(subjects(g), yes);
  assert.match(g.asked[0], / -category:promotions -category:social -category:forums /);
});
test("what to look for comes from the server, is remembered, and is used by the next look", () => {
  const filter = { words: ["lease"], senders: [{ from: "bills@lights.example" }, { from: "shop.example", subject: "your order" }] };
  const mail = [email("Lease"), email("Hello", 600, { from: "Lights <BILLS@lights.example>" }), email("Your  order 5"), email("Your basket"), email("Invoice")];
  const g = account({ mail, props: { UNTIL: String(S - 60) }, answer: () => ({ status: 200, body: { filter } }) });
  g.run("look"); assert.deepEqual(subjects(g), ["Invoice"]);
  assert.deepEqual(JSON.parse(g.props.FILTER), filter);
  g.posts.length = 0; g.run("look");
  assert.deepEqual(subjects(g), ["Lease", "Hello", "Your  order 5"]);
  for (const FILTER of ["", "{", "null", '{"words":5}']){ const o = account({ mail, props: { FILTER, UNTIL: String(S - 60) } }); o.run("look"); assert.deepEqual(subjects(o), ["Invoice"]); }
});
test("the first look goes back a fortnight in pieces, the next from where it got to, less an hour", () => {
  const g = account({ mail: [email("Invoice old", 15 * DAY), email("Invoice a", 13 * DAY), email("Invoice b", 5 * DAY), email("Invoice c", 60)] });
  g.run("look");
  assert.deepEqual([...new Set(subjects(g))], ["Invoice a", "Invoice b", "Invoice c"]);
  assert.equal(g.asked.length, 7);
  assert.equal(g.props.UNTIL, String(S));
  // No second goes unlooked at between one piece and the next.
  const spans = g.asked.map(q => /after:(\d+) before:(\d+)/.exec(q).slice(1).map(Number));
  for (let i = 1; i < spans.length; i++) assert.ok(spans[i][0] < spans[i - 1][1]);
  g.asked.length = 0; g.now += 600000; g.run("look");
  assert.match(g.asked[0], new RegExp(`^after:${S - 3600} before:${S + 601} `));
  assert.equal(g.asked.length, 1);
});
test("fifty at a time, every page, and one request even when there is nothing", () => {
  const g = account({ mail: Array.from({ length: 230 }, (_, i) => email("Invoice " + i)), props: { UNTIL: String(S - 1200) } });
  g.run("look");
  assert.deepEqual(g.posts.map(p => p.body.emails.length), [50, 50, 50, 50, 30]);
  const none = account({ props: { UNTIL: String(S - 1200) } }); none.run("look");
  assert.deepEqual(none.posts.map(p => p.body), [{ emails: [] }]);
});
test("a failure moves nothing on and says so in words with no email in them", () => {
  const mail = [email("Invoice SECRETWORD")], props = { UNTIL: String(S - 1200) };
  const cases = [
    [{ gmail: { list(){ throw new Error("SECRETWORD"); } } }, /^Gmail could not be searched\.$/, [{ emails: [], error: "gmail" }]],
    [{ answer: b => ({ status: b.emails.length ? 500 : 200, body: { filter: { words: [], senders: [] } } }) }, /^The server answered 500\.$/, null],
    [{ answer: () => ({ status: 401, body: {} }) }, /^The server doesn't know this token\. Check TOKEN in Script Properties\.$/, null]
  ];
  for (const [over, said, posts] of cases){
    const g = account({ mail, props, ...over });
    assert.throws(() => g.run("look"), { message: said });
    assert.equal(g.props.UNTIL, props.UNTIL);
    assert.equal(g.released, 1);
    assert.deepEqual(g.logs, []);
    if (posts) assert.deepEqual(g.posts.map(p => p.body), posts);
  }
  const g = account({ mail, props, ...cases[1][0] }); assert.throws(() => g.run("look")); assert.deepEqual(g.posts.at(-1).body, { emails: [], error: "server" });
});
test("stops in good time with a lot to go through, and goes on from there", () => {
  const g = account({ mail: Array.from({ length: 14 }, (_, i) => email("Invoice " + i, i * DAY + 600)), tick: 100000 });
  g.run("look");
  assert.ok(g.asked.length < 7 && Number(g.props.UNTIL) < S);
  while (Number(g.props.UNTIL) < S) g.run("look");
  assert.equal(new Set(subjects(g)).size, 14);
});
test("two looks never run at once", () => {
  const g = account({ mail: [email("Invoice")], locked: true });
  assert.equal(g.run("look"), 0);
  assert.deepEqual([g.posts, g.released], [[], 0]);
});
test("setting up: one timer however often it is run, none with a wrong token, and stop takes it away", () => {
  const g = account({ mail: [email("Invoice")], props: { TOKEN: ` ${TOKEN}\n` } });
  g.run("setUp"); g.run("setUp");
  assert.deepEqual(g.triggers, [{ fn: "look", n: 10 }]);
  assert.match(g.logs[0], /^Set up\. Emails handed over: \d+\. It looks again every 10 minutes\.$/);
  assert.equal(g.posts[0].auth, "Bearer " + TOKEN);
  g.run("stop"); assert.deepEqual(g.triggers, []);
  for (const bad of ["", "abc", "Bearer " + TOKEN]){ const o = account({ props: { TOKEN: bad } }); assert.throws(() => o.run("setUp"), /Script Properties, under the name TOKEN/); assert.deepEqual([o.triggers, o.posts], [[], []]); }
  const refused = account({ answer: () => ({ status: 401, body: {} }) });
  assert.throws(() => refused.run("setUp"), /doesn't know this token/); assert.deepEqual(refused.triggers, []);
});

// ---- the server's half (functions/filter.js), which Claude's way in goes by too ----

test("the script and the server give one answer about every email", () => {
  const filter = { words: WORDS, senders: [{ from: "first.last@lights.example" }, { from: "shop.example", subject: "your order" }, { from: "old name" }] };
  const g = account(); g.value("1");
  const from = ["Lights <first.last@lights.example>", "firstlast@lights.example", "last@lights.example", "firstlast@lightsexample", "Shop <hello@shop.example>", "Old  Name <x@y.example>", ""];
  const subject = ["Hello", "Your  ORDER is here", "Invoice 44", "your invoices", "R5 t/fer from x", "Billie sings", "Understatement", "Amount due: now", ""];
  for (const f of from) for (const s of subject) for (const label of ["", "CATEGORY_UPDATES", "CATEGORY_PROMOTIONS", "SENT"]){
    const mine = wants({ from: f, subject: s, category: label.replace(/^CATEGORY_/, "").toLowerCase() }, filter);
    const its = g.value(`!OUTSIDE.includes(${JSON.stringify(label)}) && wants(${JSON.stringify({ from: f, subject: s })}, ${JSON.stringify(filter)})`);
    assert.equal(mine, its, [f, s, label].join(" | "));
  }
  assert.equal(wants({ from: from[1], subject: "Hello", category: "" }, filter), true, "with or without the dots");
  assert.deepEqual(g.value("OUTSIDE").map(l => l.replace(/^CATEGORY_/, "").toLowerCase()).sort(), [...OUTSIDE].sort());
});
test("Claude's search leaves out what the script's does, and names every word and sender", () => {
  const g = account({ props: { UNTIL: String(S - 60) } }); g.run("look");
  assert.ok(g.asked[0].endsWith(" " + EXCEPT));
  const { query, left } = queryFor(filterFrom([{ notices: [{ from: "card.notices@bank.example", tail: "1" }] }], [["bills@lights.example"], ["some.one@gmail.com"], ["shop.example", 'your "order" (now)'], ["old name"]]
    .map(([from, subject]) => ({ on: "email", when: { from: { has: from }, ...(subject && { subject: { has: subject } }) } }))), 100, 200);
  assert.equal(left, 0);
  assert.ok(query.startsWith(`after:100 before:200 ${EXCEPT} (subject:(`) && query.endsWith(")"));
  for (const w of WORDS) assert.ok(query.includes(/ |\//.test(w) ? `"${w}"` : w), w);
  // By the domain, since the connector's address may have lost its dots; not where that is everybody's.
  for (const s of [' OR from:"bank.example"', ' OR from:"lights.example"', ' OR from:"some.one@gmail.com"', ' OR (from:"shop.example" subject:"your order now")', ' OR from:"old name"']) assert.ok(query.includes(s), s);
  assert.doesNotMatch(query, /card\.?notices|bills@/);
  for (const [open, close] of ["()"]) assert.equal(query.split(open).length, query.split(close).length);
  assert.equal(query.split('"').length % 2, 1);
});
test("a search stays short however many senders there are, and says how many it left out", () => {
  const { query, left } = queryFor(filterFrom([], Array.from({ length: 300 }, (_, i) => ({ on: "email", when: { from: { has: `x@sender-${i}.example` } } }))), 100, 200);
  assert.ok(query.length <= 1800 && left > 0 && query.endsWith(")"));
});
