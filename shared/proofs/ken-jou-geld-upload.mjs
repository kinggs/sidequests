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
import { NUMBER, invent, toCsv, toOfx, zip } from "../../ken-jou-geld/tools/invent.mjs";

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
async function upload(p, file){
  if (!(await p.locator("#uploadPage").isVisible())){
    await tabTo(p, "today");
    await p.locator("#uploadBtn:visible, #firstBtn:visible").first().click(); await p.waitForTimeout(150);
  }
  await p.setInputFiles("#stFile", file); await p.waitForTimeout(600);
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
ok(eq(await upload(p, ofxZip(rows)), [rows.length, rows.length, 0]) && eq((await docs(p, "mock-uid", "lines")).map(plain), firstLines), "an OFX after the CSV adds no line and changes none");
ok((await docs(p, "mock-uid", "balances")).length === 1, "…its closing balance is kept as a balance");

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
const line = (await docs(p, "mock-uid", "lines")).find(l => l.id === a.id);
ok(item.includes(line.desc.trim()) && /RAW/i.test(item) && /ON TOP/i.test(item) && /LINKED/i.test(item) && /transfer\s*you/.test(item), "One item: raw word for word, what sits on top and who says so, linked");
await fits(p, "item");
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
const before = await store(admin);
const [dl] = await Promise.all([admin.waitForEvent("download"), account(admin, "Export")]);
const saved = await dl.path(), json = JSON.parse(fs.readFileSync(saved));
ok(json.app === "ken-jou-geld" && json.mine.lines.length === rows.length && json.mine.annotations.length === 1, "Export is one file with every collection");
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
  ok((await docs(p, "mock-uid", "lines")).length === rows.length && await text(p, "#count") === String(rows.length - 1), "an export opens as a ?mock seed");
  p = await tab(ctx, `${K2}?mock=reset&seed=../shared/proofs/seeds/ken-jou-geld-mock.json&as=ben`, "committed seed");
  ok((await docs(p, "mock-ben", "lines")).length > 100 && Number(await text(p, "#count")) > 0, "the committed seed lands in the corner of whoever opens it");
  await p.setViewportSize({ width: 360, height: 640 });
  await p.addStyleTag({ content: "html{font-size:150%}" }); await p.waitForTimeout(150);
  await fits(p, "large-text-today"); await tabTo(p, "queue"); await fits(p, "large-text-queue");
  await p.locator("#queueList .kj-item button", { hasText: "Tag…" }).first().click(); await p.waitForTimeout(350); await fits(p, "large-text-tags");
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
