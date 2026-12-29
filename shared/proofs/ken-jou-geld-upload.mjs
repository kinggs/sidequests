// Ken Jou Geld, Session 1 (ken-jou-geld/PLAN.md): the store, the upload and the queue, on invented
// statements made here (ken-jou-geld/tools/invent.mjs; none is ever written into the repo). The
// three proofs: the same file twice adds nothing; a CSV after an OFX of the same days adds nothing;
// two overlapping files add only the new lines. Then a gap shown and healed, tags, Undo, a note,
// Export and Import, Delete, and nobody else in the corner, the admin included.
//
//   node shared/proofs/ken-jou-geld-upload.mjs
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ok, summary, serve, browser, tab, tryC, text, store, account, accountItems, shot, hold, errors } from "./h.mjs";
import { ABROAD, NUMBER, POUNDS, invent, inventPounds, toCsv, toOfx, zip } from "../../ken-jou-geld/tools/invent.mjs";

const now = new Date(), today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
const rows = invent({ end: today }), dates = [...new Set(rows.map(r => r.posted))];
const csvZip = r => ({ name: "download.zip", mimeType: "application/zip", buffer: zip({ [NUMBER + ".csv"]: toCsv(r) }) });
const ofxZip = r => ({ name: "download.zip", mimeType: "application/zip", buffer: zip({ [NUMBER + ".ofx"]: toOfx(r) }) });
const srv = await serve();
const { b, ctx } = await browser();
const K = srv.base + "/ken-jou-geld/";
const corner = (uid, coll) => `sidequests/ken-jou-geld/users/${uid}/${coll}/`;
const docs = async (p, uid, coll) => Object.entries(await store(p)).filter(([k]) => k.startsWith(corner(uid, coll))).map(([k, v]) => ({ id: k.split("/").pop(), ...v }));
const plain = l => { const { _updatedAt, ...r } = l; return JSON.stringify(r); };
const tabTo = (p, name) => p.click(`.tabbar button[data-page="${name}"]`).then(() => p.waitForTimeout(150));
// A new account's first file: the bank and, for a CSV, the currency are asked once.
async function answer(p, bank = "FNB", currency = "Rand"){
  if (!(await p.locator(".sheet", { hasText: "A new account" }).count())) return false;
  await p.fill('.sheet input[aria-label="The bank\'s name"]', bank);
  const c = p.locator(".sheet .chips button", { hasText: currency }); if (await c.count()) await c.click();
  await p.locator(".sheet button.primary").click(); await p.waitForTimeout(600);
  return true;
}
async function upload(p, file, asked = answer){
  if (!(await p.locator("#uploadPage").isVisible())){
    await tabTo(p, "today");
    await p.locator("#uploadBtn:visible, #firstBtn:visible").first().click(); await p.waitForTimeout(150);
  }
  await p.setInputFiles("#stFile", file); await p.waitForTimeout(600);
  await asked(p);
  return (await p.locator("#uploadOut .tile b").allInnerTexts()).slice(0, 3).map(Number);   // in the file, already here, new (then: done by rules)
}
const eq = (a, want) => JSON.stringify(a) === JSON.stringify(want);
// Every button on show is at least 60px tall (the theme's segments: 56 in a 64px trough), and nothing scrolls sideways (DESIGN.md §5).
async function fits(p, name){
  const small = await p.$$eval("main button, .tabbar button, .sheet button", bs => bs.filter(b => b.offsetParent && b.getBoundingClientRect().height < (b.closest(".seg") ? 55.5 : 59.5)).map(b => b.textContent + " " + Math.round(b.getBoundingClientRect().height)));
  const wide = await p.evaluate(() => Math.max(document.documentElement.scrollWidth - innerWidth, document.getElementById("main").scrollWidth - document.getElementById("main").clientWidth));
  ok(!small.length && wide <= 0, `${name}: targets 60px, no sideways scroll${small.length ? ": " + small.join(", ") : ""}${wide > 0 ? ": " + wide + "px over" : ""}`);
  await shot(p, "kjg-" + name);
}

// ---- 1. the same file twice ----
let p = await tab(ctx, K + "?mock=reset", "owner");
ok(await p.locator("#firstBtn").isVisible(), "a first open offers the upload");
await fits(p, "first");
ok(eq(await upload(p, csvZip(rows)), [rows.length, 0, rows.length]), `a first CSV: all ${rows.length} lines new`);
ok(/adds up/.test(await text(p, "#uploadOut")), "…and the balance adds up");
await fits(p, "upload");
const first = await store(p), firstLines = (await docs(p, "mock-uid", "lines")).map(plain);
ok(firstLines.length === rows.length, "…each stored once, the identical pairs included");
ok(!JSON.stringify(first).includes(NUMBER), "…and the account's number is stored nowhere");
ok(eq(await upload(p, csvZip(rows)), [rows.length, rows.length, 0]), "PROOF: the same file again adds nothing");
ok(eq((await docs(p, "mock-uid", "lines")).map(plain), firstLines) && (await docs(p, "mock-uid", "uploads")).length === 1, "…no line changed, no second upload record");
// Where it came from is kept once, and the file sent again is counted on the feed.
const mineOf = async coll => docs(p, "mock-uid", coll), [up1] = await mineOf("uploads"), feedOf = async () => (await mineOf("feeds")).find(f => f.kind === "statement");
ok(up1.origin.route === "app" && up1.origin.reader === "FNB CSV" && /^app \d+\.\d+\.\d+$/.test(up1.origin.code) && (await mineOf("lines")).every(l => l.seenAt === up1.at && l.upload === up1.id), "…the upload says its way in, its reader and the app's version; each line when it was stored");
ok((await feedOf()).repeats.count === 1, "…and the second time is counted");
ok(eq(await upload(p, ofxZip(rows)), [rows.length, rows.length, 0]) && eq((await docs(p, "mock-uid", "lines")).map(plain), firstLines), "an OFX after the CSV adds no line and changes none");
ok((await docs(p, "mock-uid", "balances")).length === 1, "…its closing balance is kept as a balance");
const [end] = await mineOf("balances"); ok(end.origin.reader === "OFX" && end.origin.route === "app" && end.seenAt > up1.at && !("origin" in firstLines.map(JSON.parse)[0]), "…with its own way in, reader and time");
ok((await upload(p, ofxZip(rows)), (await feedOf()).repeats.count) === 2 && eq((await mineOf("balances"))[0], end), "…which the same file again leaves alone, and counts");

// ---- Today and the queue ----
await tabTo(p, "today");
ok(await text(p, "#count") === String(rows.length), "Today counts the queue: " + await text(p, "#count"));
ok(/Last upload/.test(await text(p, "#feedRows")) && /FNB cheque 0001/.test(await text(p, "#feedRows")), "…and says when the last upload was");
ok(!(await p.locator("#breaks .card").count()), "…with no break to show");
const since = rows.filter(r => r.posted >= dates.at(-2)), out = -since.filter(r => r.cents < 0).reduce((a, r) => a + r.cents, 0);
ok(Number((await text(p, "#outFig")).replace(/\D/g, "")) === Math.round(out / 100), "…out since yesterday: " + await text(p, "#outFig"));
ok(await p.locator("#sinceRows .kj-line").count() === since.length, "…and its lines");
await fits(p, "today");
await p.click("#clearBtn"); await p.waitForTimeout(200);
await fits(p, "queue");
const queued = async () => { await tabTo(p, "today"); const n = Number(await text(p, "#count")); await tabTo(p, "queue"); return n; };
const card = n => p.locator("#queueList .kj-item").nth(n);
await card(0).locator("button", { hasText: "Looks right" }).click(); await p.waitForTimeout(250);
let a = (await docs(p, "mock-uid", "annotations"))[0];
ok(a && a.status === "reviewed" && a.statusBy === "me" && a.of === "line", "Looks right reviews a line");
await p.locator("#echoHost button", { hasText: "Undo" }).click(); await p.waitForTimeout(250);
ok(!(await docs(p, "mock-uid", "annotations")).length && await queued() === rows.length, "Undo puts it back as it was");
await card(0).locator("button", { hasText: "Tag…" }).click(); await p.waitForTimeout(350);
await fits(p, "tags");
await p.locator(".sheet .seg button", { hasText: "Transfer" }).click();
await p.fill(".sheet .kj-new input", "  Eating OUT "); await p.locator(".sheet .kj-new button").click();
await p.fill(".sheet .kj-new input", "away"); await p.locator(".sheet button.primary").click(); await p.waitForTimeout(300);
a = (await docs(p, "mock-uid", "annotations"))[0];
ok(eq(Object.entries(a.tags).sort(), [["away", "me"], ["eating out", "me"], ["transfer", "me"]]) && a.status === "reviewed", "the tag sheet: a kind and two tags, all by me: " + Object.keys(a.tags).join(", "));
ok(await queued() === rows.length - 1, "…and the queue is one shorter");
await p.locator("#queueSeg button", { hasText: "Reviewed" }).click(); await p.waitForTimeout(150);
await card(0).locator(".kj-open").click(); await p.waitForTimeout(250);
const item = await text(p, "#itemBody");
ok(/Came by\s+Uploaded in the app\s+Stored\s+.{4,24}\s+Read by\s+The FNB CSV reader, app \d/.test(item), "a line says where it came from: its way in, when it was stored, and what read it");
const line = (await docs(p, "mock-uid", "lines")).find(l => l.id === a.id);
ok(item.includes(line.desc.trim()) && /RAW/i.test(item) && /ON TOP/i.test(item) && /LINKED/i.test(item) && /transfer\s*you/.test(item), "One item: raw word for word, what sits on top and who says so, linked");
await fits(p, "item");
const other = (await docs(p, "mock-uid", "lines")).find(l => l.id !== line.id).id, annAt = "users/mock-uid/annotations/" + a.id;
await tryC(p, (c, [at, to]) => c.save(at, { links: [to, "an-email"] }), [annAt, other]); await p.waitForTimeout(200);
ok(await p.locator("#itemBody .rows .kj-open").count() === 1 && /isn't here any more/.test(await text(p, "#itemBody")), "what a session linked it to is shown: a line to open, and words for what is gone");
await fits(p, "item-linked");
await tryC(p, (c, at) => c.save(at, { links: [] }), annAt); await p.waitForTimeout(200);
await p.fill("#note", "An invented note"); await p.locator("#itemBody button", { hasText: "Tag…" }).click(); await p.waitForTimeout(350);
ok(await p.locator('.sheet .chips button[aria-pressed="true"]').count() === 2, "the sheet opens on the line's own tags");
await p.locator(".sheet .chips button", { hasText: "away" }).click(); await p.locator(".sheet button.primary").click(); await p.waitForTimeout(300);
a = (await docs(p, "mock-uid", "annotations"))[0];
ok(a.note === "An invented note" && !("away" in a.tags) && eq(a.not, ["away"]), "a note kept without a Save, and a tag taken off is remembered");
ok(eq((await docs(p, "mock-uid", "lines")).map(plain), firstLines), "after all of it, not one raw line has changed");
await p.click("#itemBack"); await p.waitForTimeout(200);
ok(await p.locator("#queuePage").isVisible(), "Back returns to the queue");

// ---- a bad file ----
await upload(p, { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("not a statement") });
ok(/isn't a statement/.test(await text(p, "#uploadOut")), "a file that isn't a statement is refused in words");
await tabTo(p, "today");
ok(/last try failed/i.test(await text(p, "#feedRows")), "…and Today says the last try failed");

// ---- the corner is one person's ----
const id = line.id, at = "users/mock-uid/";
ok(await tryC(p, (c, x) => c.patch(x, { cents: 1 }), at + "lines/" + id) === "permission-denied", "a raw line refuses an update from its own owner");
await p.close();
const ann = await tab(ctx, K + "?mock&as=ann", "ann");
ok(await ann.locator("#firstBtn").isVisible(), "a second person opens an empty app of their own");
for (const [say, fn] of [["read", (c, x) => c.load(x + "lines/x")], ["list", (c, x) => c.list(x + "lines")], ["write", (c, x) => c.save(x + "annotations/x", { note: "x" })]])
  ok(await tryC(ann, fn, at) === "permission-denied", `…and can't ${say} the first one's`);
await upload(ann, csvZip(rows.slice(-20)));
const admin = await tab(ctx, K + "?mock&as=", "admin");
ok(await tryC(admin, c => c.list("users/mock-ann/lines")) === "permission-denied", "the admin can't list a second person's");

// ---- Export, Import, Delete ----
const items = await accountItems(admin);
ok(["Export", "Import", "Install on this phone", "Delete all my data", "Sign out"].every(i => items.includes(i)), "the account sheet: " + items.join(", "));
// A note with two changes under it, as the connector leaves one: Notes isn't a screen yet.
await admin.evaluate(async () => {
  const { cloud } = await import("../shared/cloud.js"), at = "users/mock-uid/knowledge/what-matters-now";
  await cloud.batch([{ set: at, data: { title: "What matters now", markdown: "Invented, third", updatedAt: 3 } },
    { set: at + "/changes/c1", data: { at: 1, why: "to begin", was: "" } }, { set: at + "/changes/c2", data: { at: 2, why: "clearer", was: "Invented, first" } }]);
});
ok(await tryC(admin, c => c.patch("users/mock-uid/knowledge/what-matters-now/changes/c1", { was: "x" })) === "permission-denied", "a change of a note can't be rewritten by its own owner");
ok(await tryC(ann, c => c.list("users/mock-uid/knowledge/what-matters-now/changes")) === "permission-denied", "…nor read by anyone else");
const before = await store(admin);
const [dl] = await Promise.all([admin.waitForEvent("download"), account(admin, "Export")]);
const saved = await dl.path(), json = JSON.parse(fs.readFileSync(saved));
ok(json.app === "ken-jou-geld" && json.mine.lines.length === rows.length && json.mine.annotations.length === 1, "Export is one file with every collection");
ok(json.mine["knowledge/what-matters-now/changes"].map(c => c.was).join("|") === "|Invented, first", "…and what a note said before, under its own name");
await account(admin, "Delete all my data");
await admin.locator(".sheet button", { hasText: "Hold to delete" }).click(); await admin.waitForTimeout(200);
ok((await docs(admin, "mock-uid", "lines")).length === rows.length, "a tap on Delete does nothing");
await hold(admin, ".sheet button.hold"); await admin.waitForTimeout(900);
const after = Object.keys(await store(admin));
ok(!after.some(k => k.startsWith("sidequests/ken-jou-geld/users/mock-uid/")), "a hold deletes all of it");
ok(after.filter(k => k.startsWith("sidequests/ken-jou-geld/users/mock-ann/lines/")).length === 20, "…and nobody else's");
const same = (x, y) => { const s = o => eq2(Object.entries(o).filter(([k]) => k.startsWith("sidequests/ken-jou-geld/users/mock-uid/")).map(([k, { _updatedAt, ...d }]) => [k, d]).sort()); return s(x) === s(y); };
function eq2(v){ return JSON.stringify(v, (k, x) => x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort()) : x); }
await admin.setInputFiles("#importFile", saved); await admin.waitForTimeout(900);
ok(same(before, await store(admin)), "Import brings back exactly what was exported");
await admin.setInputFiles("#importFile", saved); await admin.waitForTimeout(900);
ok(same(before, await store(admin)), "…and again changes nothing, raw lines included");
await admin.close(); await ann.close();
const seedFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "kjg-")), "export.json"); fs.copyFileSync(saved, seedFile);
await b.close(); srv.close();

// ---- 2. a CSV after an OFX, and 3. overlapping files, each in a fresh profile, side by side ----
const srv2 = await serve(undefined, { "/__seed/export.json": seedFile });
const K2 = srv2.base + "/ken-jou-geld/";
await Promise.all([(async () => {
  const { b, ctx } = await browser();
  const p = await tab(ctx, K2 + "?mock=reset", "ofx first");
  ok(eq(await upload(p, ofxZip(rows)), [rows.length, 0, rows.length]), "an OFX first: every line new");
  ok(/nothing proves it is whole/.test(await text(p, "#uploadOut")), "…and it says an OFX can't prove itself");
  const was = (await docs(p, "mock-uid", "lines")).map(plain);
  ok(eq(await upload(p, csvZip(rows)), [rows.length, rows.length, 0]), "PROOF: a CSV after an OFX of the same days adds nothing");
  ok(/adds up/.test(await text(p, "#uploadOut")) && eq((await docs(p, "mock-uid", "lines")).map(plain), was), "…it proves the lines without changing them");
  await b.close();
})(), (async () => {
  const { b, ctx } = await browser();
  const p = await tab(ctx, K2 + "?mock=reset", "overlap");
  // Cut inside a day, as a download at lunchtime is: the day is finished in the next file.
  const cut = rows.findIndex((r, i) => i > rows.length / 2 && r.posted === rows[i - 1].posted && r.desc === rows[i - 1].desc);
  const next = rows.filter(r => r.posted >= dates[dates.indexOf(rows[cut].posted) - 6]);
  await upload(p, csvZip(rows.slice(0, cut)));
  const got = await upload(p, csvZip(next));
  ok(eq(got, [next.length, next.length - (rows.length - cut), rows.length - cut]), `PROOF: an overlapping file adds only its new lines, cut between two identical ones: ${got.join(", ")}`);
  ok((await docs(p, "mock-uid", "lines")).length === rows.length && /adds up/.test(await text(p, "#uploadOut")), "…every line there once, and the balance adds up");
  await p.goto(K2 + "?mock=reset"); await p.waitForTimeout(800);
  const early = rows.filter(r => r.posted <= dates[10]), late = rows.filter(r => r.posted >= dates[20]);
  await upload(p, csvZip(early)); await upload(p, csvZip(late));
  ok(/unexplained between/.test(await text(p, "#uploadOut")), "a week missing: Upload says how much is unexplained, and between which days");
  await tabTo(p, "today");
  ok(await p.locator("#breaks .card").count() === 1 && !/adjust/i.test(await text(p, "#breaks")), "…Today shows it as one break, and no line is invented: " + (await p.locator("#breaks p").first().innerText()));
  await fits(p, "break");
  await upload(p, csvZip(rows)); await tabTo(p, "today");
  ok(!(await p.locator("#breaks .card").count()), "…and the statement with those days settles it");
  await b.close();
})(), (async () => {
  const { b, ctx } = await browser();
  let p = await tab(ctx, `${K2}?mock=reset&seed=/__seed/export.json`, "seed");
  ok(Object.keys(await store(p)).filter(k => k.includes("/users/mock-uid/knowledge/what-matters-now/changes/")).length === 2, "a seed brings a note's changes too");
  ok((await docs(p, "mock-uid", "lines")).length === rows.length && await text(p, "#count") === String(rows.length - 1), "an export opens as a ?mock seed");
  p = await tab(ctx, `${K2}?mock=reset&seed=../shared/proofs/seeds/ken-jou-geld-mock.json&as=ben`, "committed seed");
  ok((await docs(p, "mock-ben", "lines")).length > 100 && Number(await text(p, "#count")) > 0, "the committed seed lands in the corner of whoever opens it");
  await p.setViewportSize({ width: 360, height: 640 });
  await p.addStyleTag({ content: "html{font-size:150%}" }); await p.waitForTimeout(150);
  await fits(p, "large-text-today"); await tabTo(p, "queue"); await fits(p, "large-text-queue");
  await p.locator("#queueList .kj-item button", { hasText: "Tag…" }).first().click(); await p.waitForTimeout(350); await fits(p, "large-text-tags");
  await b.close();
})(), (async () => {
  // Two currencies: a rand CSV, then an OFX in pounds from a bank that names itself.
  const { b, ctx } = await browser();
  const p = await tab(ctx, K2 + "?mock=reset", "currencies"), leave = async () => {}, sheet = () => text(p, ".sheet");
  const pounds = inventPounds({ end: today }), gb = (r = pounds, o = POUNDS, n = ABROAD) => ({ name: "x.zip", mimeType: "application/zip", buffer: zip({ [n + ".ofx"]: toOfx(r, n, o) }) });
  await upload(p, csvZip(rows), leave);
  ok(/which bank it is from or what currency it is in/.test(await sheet()) && !(await docs(p, "mock-uid", "lines")).length, "a new account's CSV: the bank and the currency are asked, before a line is stored");
  await fits(p, "new-account");
  await p.locator(".sheet button.primary").click(); ok(/Say which bank/.test(await sheet()), "…an empty answer is not taken");
  await p.fill('.sheet input[aria-label="The bank\'s name"]', "FNB"); await p.locator(".sheet button.primary").click();
  ok(/Choose the currency/.test(await sheet()), "…nor one with no currency");
  await p.fill('.sheet input[aria-label="Another currency, as three letters"]', "qqq"); await p.locator(".sheet button.primary").click();
  ok(/isn't a currency/.test(await sheet()), "…nor a code that is no currency's");
  await p.locator(".sheet button.cancel").click(); await p.waitForTimeout(200);
  ok(/Nothing was taken/.test(await text(p, "#uploadOut")) && !Object.keys(await store(p)).some(k => k.startsWith("sidequests/ken-jou-geld/users/")), "leaving the question stores nothing at all");
  ok(eq(await upload(p, csvZip(rows)), [rows.length, 0, rows.length]), "answered, the CSV is taken");
  let accs = await docs(p, "mock-uid", "accounts");
  ok(accs.length === 1 && accs[0].name === "FNB cheque 0001" && accs[0].currency === "ZAR", `…the account keeps both: ${accs[0].name}, ${accs[0].currency}`);
  await upload(p, csvZip(rows), leave);
  ok(!(await p.locator(".sheet").count()), "…and is never asked again");
  await tabTo(p, "today"); const one = [await text(p, "#outFig"), await text(p, "#inFig")];
  ok(one.every(t => /^R\u00a0[\d\u00a0]+$/.test(t)) , "one currency: one figure each, as before: " + one.join(", "));
  await tabTo(p, "spending");
  ok(/^R\u00a0[\d\u00a0]+$/.test(await text(p, "#spendFig")) && await p.locator("#viewOut .kj-view").count() === 1 && !(await p.locator("#viewOut h3").count()), "…and one block on Spending: " + await text(p, "#spendFig"));
  ok(eq(await upload(p, gb(), leave), [pounds.length, 0, pounds.length]) && !(await p.locator(".sheet").count()), "PROOF: an OFX in pounds that names its bank asks nothing");
  accs = await docs(p, "mock-uid", "accounts"); const g = accs.find(a => a.currency === "GBP");
  ok(accs.length === 2 && g.name === "Pretend Bank cheque 0002", "…its account is in GBP: " + g.name);
  ok(eq(await upload(p, gb(), leave), [pounds.length, pounds.length, 0]), "…and the same file again adds nothing");
  await tabTo(p, "today");
  const recent = pounds.filter(r => r.posted >= dates.at(-2) && r.cents < 0).reduce((n, r) => n - r.cents, 0);
  ok((await text(p, "#outFig")).split("\n").filter(Boolean).join() === `£${Math.round(recent / 100)},${one[0]}`, "Out is one figure per currency, the rand one unchanged: " + (await text(p, "#outFig")).replace(/\s*\n\s*/g, " | "));
  ok(new RegExp(`£${Math.round(pounds.at(-1).balance / 100).toLocaleString("en").replace(",", "\u00a0")}`).test(await text(p, "#standRows")), "where it stands is in pounds");
  const month = pounds.filter(r => r.posted.startsWith(today.slice(0, 7)) && r.cents < 0).reduce((n, r) => n - r.cents, 0), figs = async s => (await text(p, s)).split("\n").filter(Boolean);
  ok((await figs("#monthRow .kj-stand"))[0] === `£${Math.round(month / 100)}` && (await figs("#monthRow .kj-stand")).length === 2, "PROOF: Today's one line for the month is a figure per currency: " + (await figs("#monthRow .kj-stand")).join(" | "));
  await p.click("#monthRow button"); await p.waitForTimeout(150);
  ok(eq(await figs("#spendFig"), (await figs("#spendFig")).filter(t => /^(£|R)/.test(t))) && (await figs("#spendFig")).length === 2, "…and so is Spending's total: " + (await figs("#spendFig")).join(" | "));
  await p.locator('#viewSpan button[data-span="all"]').click(); await p.waitForTimeout(100);
  const spent = Math.round(pounds.filter(r => r.cents < 0).reduce((n, r) => n - r.cents, 0) / 100);
  ok(eq(await p.locator("#viewOut h3").allInnerTexts(), ["GBP", "ZAR"]) && (await p.locator("#viewOut .kj-spent").first().innerText()).startsWith(`£${spent} spent`), "Spending is one block per currency: " + (await p.locator("#viewOut .kj-spent").allInnerTexts()).join(" | "));
  await fits(p, "currencies-spending");
  const pence = p.locator('.kj-view[data-currency="GBP"] button', { hasText: "not tagged yet" }), waits = Number((await pence.locator(".note").innerText()).match(/^\d+/)[0]);
  ok(waits === pounds.filter(r => r.cents < 0).length, `the pounds not tagged yet are counted apart from the rand: ${waits}`);
  await p.locator("#viewLens button", { hasText: "Kind" }).click(); await p.waitForTimeout(100);
  await p.locator('.kj-view[data-currency="GBP"] button', { hasText: "spending" }).click(); await p.waitForTimeout(150);
  ok((await p.locator("#taggedList .amt").allInnerTexts()).every(t => /£/.test(t)) && await p.locator("#taggedList li").count() === waits, "…and a tag's lines are of its block's currency alone");
  await tabTo(p, "today");
  ok(await p.locator("#sinceRows .amt", { hasText: "£" }).count() > 0 && await p.locator("#sinceRows .amt", { hasText: "R" }).count() > 0, "each line is in its own currency");
  await fits(p, "currencies");
  // A rule's amount, in one of the two.
  await tabTo(p, "rules"); await p.click("#newRuleBtn"); await p.waitForTimeout(250);
  await p.fill('.sheet input[aria-label="Amount to"]', "10"); await p.locator(".sheet .seg button", { hasText: /^GBP$/ }).click(); await p.waitForTimeout(400);
  const small = pounds.filter(r => Math.abs(r.cents) <= 1000).length;
  ok(new RegExp(`at most £10[\\s\\S]*fits ${small} lines? here`).test(await sheet()), `a rule's amount is in the currency chosen, and fits only its lines: ${small}`);
  await fits(p, "rule-currency");
  await p.locator(".sheet button.primary").click(); await p.waitForTimeout(400);
  const ids = new Set((await docs(p, "mock-uid", "lines")).filter(l => l.account === g.id).map(l => l.id)), did = await docs(p, "mock-uid", "annotations"), rule = (await docs(p, "mock-uid", "rules"))[0];
  ok(rule.when.cents.currency === "GBP" && did.length === small && did.every(a => ids.has(a.id)), "…saved with its currency, and no rand line touched");
  // The same account in another currency would mix two: refused, and nothing is stored.
  const n = Object.keys(await store(p)).length;
  await upload(p, gb([{ posted: today, cents: -100, balance: 0, desc: "ODD ONE" }], { currency: "EUR", bank: "Pretend Bank" }), leave);
  ok(/in EUR[\s\S]*is in GBP/.test(await text(p, "#uploadOut")) && Object.keys(await store(p)).length === n, "a file in another currency than its account's is refused");
  ok((await docs(p, "mock-uid", "lines")).every(l => !("currency" in l)), "no raw line carries a currency: its account does");
  // An OFX that says its currency and not its bank asks only for the bank.
  await upload(p, gb(pounds, { currency: "GBP" }, "30000003"), leave);
  ok(/which bank it is from\./.test(await sheet()) && !/currency/i.test(await sheet()), "an OFX that doesn't name its bank asks only that");
  await answer(p, "Another Bank"); ok((await docs(p, "mock-uid", "accounts")).some(a => a.name === "Another Bank cheque 0003" && a.currency === "GBP"), "…and takes the answer");
  await b.close();
})(), (async () => {
  // A finger, not a mouse: on a touch screen the note still has the focus when the next button hears
  // the tap, so the note has to be saved by the button.
  const { b } = await browser(), ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, serviceWorkers: "block" });
  const p = await tab(ctx, `${K2}?mock=reset&seed=../shared/proofs/seeds/ken-jou-geld-mock.json`, "touch");
  await p.locator('.tabbar button[data-page="queue"]').tap(); await p.waitForTimeout(150);
  await p.locator("#queueList .kj-open").first().tap(); await p.waitForTimeout(250);
  await p.fill("#note", "Typed then tapped"); await p.locator("#itemBody button", { hasText: "Tag…" }).tap(); await p.waitForTimeout(350);
  await p.locator(".sheet .chips button", { hasText: "groceries" }).tap(); await p.locator(".sheet button.primary").tap(); await p.waitForTimeout(300);
  const a = (await docs(p, "mock-uid", "annotations")).find(a => a.note === "Typed then tapped");
  ok(a && a.tags.groceries === "me" && a.status === "reviewed", "by touch: a note typed just before Tag… is kept with the tag");
  await b.close();
})()]);
srv2.close();
fs.rmSync(path.dirname(seedFile), { recursive: true, force: true });
summary();
