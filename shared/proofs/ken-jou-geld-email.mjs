// Ken Jou Geld, Session 7 (ken-jou-geld/PLAN.md): what the app makes of emails, on invented ones made here
// and read by the server's own reader (functions/notice.js). Five parts, side by side, each in a browser of its own:
//   today     whose notices they are is asked once; spent and not yet posted, and the available balance,
//             stand apart from every total; the line that comes takes its notice; the feeds are said kindly
//   queue     a notice with no line a week on, an amount that differs, sorting a sender and the rule it offers
//   item      an email says where it came from; it and its line show each other; Not the same is remembered, and an account can let go
//   claude    the mail brought in by Claude in a chat: which way it came and when, never a warning, and a sender
//             whose address has lost its dots on that way is still the same one
//   screens   the new pages, cards and sheets at normal and large text
//
//   node shared/proofs/ken-jou-geld-email.mjs
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ok, summary, serve, browser, tab, text, store, shot, C } from "./h.mjs";
import { readEmail } from "../../ken-jou-geld/functions/notice.js";

const now = new Date(), today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
const DAY = 86400000, ago = n => new Date(Date.parse(today) - n * DAY).toISOString().slice(0, 10);
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], stamp = on => `${Number(on.slice(8))}${MON[on.slice(5, 7) - 1]} 09:15`;
const BANK = "Invented Bank <notices@bank.example>", ONE = "000001", TWO = "000777";

// ---- the invented account, its lines and its emails, as the server stores them ----
const line = (id, days, cents, merchant, extra = {}) => ({ id, account: "acc1", posted: ago(days), cents, desc: merchant, n: 1, seq: 1, shape: "card", merchant, card: "7890", bought: ago(days + 1), balance: null, bankId: "", upload: "u", ...extra });
const balances = [{ id: "b", account: "acc1", on: ago(4), cents: 900000, source: "upload", ref: "u" }], emails = [];
function email(id, days, from, subject, snippet){
  const on = ago(days), at = Date.parse(on + "T10:00:00Z"), { available, reader, ...read } = readEmail({ subject, snippet, at }), came = { seenAt: at + 1800000, origin: { route: "script", reader, code: "connector 9.9.9" } };
  emails.push({ id: "mail-" + id, gmailId: id, from, subject, snippet, category: "updates", at, date: on, ...read, ...came });
  if (available !== null) balances.push({ id: "mail-" + id, account: "", from, tail: read.tail, what: "available", on: read.on, time: read.time, at, cents: available, currency: read.currency, source: "email", ref: "mail-" + id, ...came });
}
const notice = (id, days, words, avail = "") => email(id, days, BANK, `Invented:-) ${words} ${stamp(ago(days))}`, `Hello. Invented:-) ${words}${avail && ` Avail R${avail}.`} ${stamp(ago(days))} Please do NOT reply`);
const buy = (rand, shop, tail = ONE) => `R${rand} reserved for purchase @ ${shop} from Cheque a/c..${tail} using card..7890.`;
notice("a1", 1, buy("250.00", "Invented Deli"), "4321");
notice("a2", 2, `R1000.00 t/fer from Cheque a/c..${ONE} to Savings a/c..000002 @ Online.`);
notice("a3", 1, `R75.00 paid to Cheque a/c..${ONE} @ Eft. Ref.Sam.`);
notice("a4", 6, buy("123.45", "Invented Grocer"), "9999");
notice("a5", 20, buy("180.00", "Invented Diner"));
notice("a6", 21, buy("60.00", "Pretend Kiosk"));
notice("a7", 3, buy("99.00", "Pretend Shoes"));
notice("a8", 2, `REVERSAL of R99.00 for goods purchased from Cheque a/c..${ONE} using card..7890.`);
notice("a9", 1, buy("40.00", "Pretend Cafe", TWO), "55");
email("c1", 2, "Lights <bills@lights.example>", "Your invoice", `R300.00 is due ${ago(-5)}`);
email("c2", 3, "Papers <news@papers.example>", "Payment options for readers", "Read more");
email("c3", 4, "Papers <news@papers.example>", "Your statement of news", "Read more");
const lines = [line("l1", 5, -12345, "INVENTED GROCER"), line("l2", 19, -20500, "INVENTED DINER"), line("l3", 4, -5000, "PRETEND BOOKS"), line("l4", 30, 500000, "PRETEND SALARY", { card: "", bought: null })];
const seen = { of: "line", tags: {}, not: [], note: "", status: "reviewed", statusBy: "me", links: [], expected: null };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kjg-")), file = path.join(dir, "mail.json"), hours = n => Date.now() - n * 3600000;
const world = (over = {}) => ({ app: "ken-jou-geld", mine: {
  accounts: [{ id: "acc1", name: "FNB cheque 0001", bank: "FNB", type: "cheque", currency: "ZAR" }, { id: "acc2", name: "FNB savings 0002", bank: "FNB", type: "savings", currency: "ZAR" }, { id: "acc3", name: "Pretend pounds 0003", bank: "Pretend", type: "cheque", currency: "GBP" }],
  uploads: [{ id: "u", account: "acc1", at: 1, format: "csv", sha256: "0", lines: 4, from: ago(30), to: ago(4), added: 4, known: 0, chainOk: true }],
  lines, balances, emails, annotations: lines.map(l => ({ id: l.id, ...seen })),
  feeds: [{ id: "statement-acc1", kind: "statement", account: "acc1", lastTry: hours(96), lastOk: hours(96), lastError: "" }, { id: "gmail", kind: "gmail", account: "", lastTry: hours(0.1), lastOk: hours(0.1), lastError: "" }], ...over } });
fs.writeFileSync(file, JSON.stringify(world()));
// The same with the account already named, a feed gone quiet, and a statement from yesterday.
const named = [{ from: "notices@bank.example", tail: ONE }], file2 = path.join(dir, "named.json");
fs.writeFileSync(file2, JSON.stringify(world({ accounts: world().mine.accounts.map(a => a.id === "acc1" ? { ...a, notices: named } : a),
  feeds: [{ id: "statement-acc1", kind: "statement", account: "acc1", lastTry: hours(24), lastOk: hours(24), lastError: "" }, { id: "gmail", kind: "gmail", account: "", lastTry: hours(1), lastOk: hours(5), lastError: "Gmail could not be searched." }] })));
// The same brought in by Claude: just now, or three days ago with a fortnight only partly done.
const chat = (name, over) => { const f = path.join(dir, name + ".json"); fs.writeFileSync(f, JSON.stringify(world({ feeds: [{ id: "gmail", kind: "gmail", account: "", lastTry: hours(5), lastOk: hours(5), lastError: "", via: "chat", reached: hours(5), ...over }] }))); return f; };
const file3 = chat("chat", {}), file4 = chat("half", { lastTry: hours(96), lastOk: hours(96), reached: hours(240) });

const srv = await serve(undefined, { "/__seed/mail.json": file, "/__seed/named.json": file2, "/__seed/chat.json": file3, "/__seed/half.json": file4 }), K = srv.base + "/ken-jou-geld/";
const NEW = K + "?mock=reset&seed=/__seed/mail.json", NAMED = K + "?mock=reset&seed=/__seed/named.json";
const docs = async (p, coll) => Object.fromEntries(Object.entries(await store(p)).filter(([k]) => k.startsWith(`sidequests/ken-jou-geld/users/mock-uid/${coll}/`)).map(([k, { _updatedAt, ...v }]) => [k.split("/").pop(), v]));
const raw = async p => JSON.stringify([await docs(p, "lines"), await docs(p, "emails"), await docs(p, "balances")]);
const flat = s => s.replace(/\s+/g, " "), eq = (x, y) => JSON.stringify(x) === JSON.stringify(y);
const tabTo = async (p, name) => { await p.click(`.tabbar button[data-page="${name}"]`); await p.waitForTimeout(150); };
const press = async (p, scope, label, wait = 300) => { await p.locator(`${scope} button`, { hasText: label }).first().click(); await p.waitForTimeout(wait); };
const sheet = async p => flat(await text(p, ".sheet")), say = async (p, sel) => flat(await p.locator(sel).first().innerText({ timeout: 2000 }).catch(() => "")).trim();
const card = (p, words) => p.locator("#queueList .kj-item", { hasText: words }).first();
const answer = async (p, words, label) => { await card(p, words).locator(".row button", { hasText: label }).first().click(); await p.waitForTimeout(300); };
const count = async p => { await tabTo(p, "today"); return Number(await text(p, "#count")); };
async function fits(p, name){
  const small = await p.$$eval("main button, main a, .tabbar button, .sheet button", bs => bs.filter(b => b.offsetParent && b.getBoundingClientRect().height < (b.closest(".seg") ? 55.5 : 59.5)).map(b => b.textContent + " " + Math.round(b.getBoundingClientRect().height)));
  const wide = await p.evaluate(() => Math.max(document.documentElement.scrollWidth - innerWidth, ...[...document.querySelectorAll("#main,.sheet")].map(n => n.scrollWidth - n.clientWidth)));
  const clipped = await p.$$eval("main .seg button, main .row button, main .chips button, main .rows button, .sheet .seg button, .sheet .chips button, .sheet .primary", bs => bs.filter(b => b.offsetParent && b.scrollWidth > b.clientWidth + 1).map(b => b.textContent));
  ok(!small.length && wide <= 0 && !clipped.length, `${name}: targets 60px, nothing sideways or cut off${[...small, ...clipped].map(t => " | " + t).join("")}${wide > 0 ? ` | ${wide}px over` : ""}`);
  await shot(p, "kjg7-" + name);
}
const inBrowser = async fn => { const { b, ctx } = await browser(); try { await fn(ctx); } catch (e){ ok(false, `${fn.name} stopped: ${e.message.split("\n")[0]}`); } finally { await b.close(); } };

const onToday = async ctx => {
  const p = await tab(ctx, NEW, "today"), was = await raw(p), stand = () => p.locator("#standRows .kj-stand").allInnerTexts(), before = await stand();
  const spentAll = async () => { await tabTo(p, "spending"); await p.click('#viewSpan button[data-span="all"]'); await p.waitForTimeout(150); const s = await say(p, "#viewOut .kj-spent"); await tabTo(p, "today"); return s; }, spent = await spentAll();
  let part = await say(p, "#postingRows");
  ok(/8 emails from the bank about one ending 0001/.test(part) && /1 email from the bank about one ending 0777/.test(part) && !/R/.test(part.replace(/Which account is this\?/g, "")), "until an account is named its notices are kept apart, with no figure: " + part);
  ok(await count(p) === 3, "…and only the three emails nobody has sorted wait in the queue");
  await p.locator("#postingRows .kj-open", { hasText: "0777" }).click(); await p.waitForTimeout(300);
  ok(await p.locator('.sheet .chips button[aria-pressed="true"]').count() === 0 && await p.locator(".sheet button.primary").isDisabled() && !/pounds/.test(await sheet(p)), "a number like no account's: nothing is chosen beforehand, and an account in another currency isn't offered");
  await p.locator(".sheet button.cancel").click(); await p.waitForTimeout(300);
  await p.locator("#postingRows .kj-open", { hasText: "0001" }).click(); await p.waitForTimeout(300);
  ok(await text(p, '.sheet .chips button[aria-pressed="true"]') === "FNB cheque 0001", "a number an account's name ends in: that account is suggested, and a person says yes");
  await p.locator(".sheet button.primary").click(); await p.waitForTimeout(400);
  ok(eq((await docs(p, "accounts")).acc1.notices, named), "the account remembers the sender and the number");
  part = await say(p, "#postingRows");
  // The deli and the kiosk; the diner's amount differs, so it still counts until someone says which line it is.
  ok(/FNB cheque 0001 5 emails from the bank, in no total yet R 1 000 moved to another account R 75 coming in R 490/.test(part), "spent, moved and coming in are said apart, less what has its line and what was let go: " + part);
  ok(/spent/.test(spent) && eq(await stand(), before) && await spentAll() === spent, "no balance and no total has moved: " + before[0] + ", " + spent);
  const row = await say(p, "#standRows li");
  ok(new RegExp(`Available R 4 321, by the bank's email of ${Number(ago(1).slice(8))} \\w+, 09:15`).test(row) && /9 000/.test(row), "the available balance stands under its own name with its day, the newest one, beside the bank's balance: " + row);
  ok(await count(p) === 5, "two notices a week past their statement join the queue");
  await p.locator("#postingRows .kj-open", { hasText: "FNB cheque" }).click(); await p.waitForTimeout(300);
  const list = await say(p, "#postingPage");
  ok(await p.locator("#postingList li").count() === 5 && /Invented Deli/.test(list) && !/Shoes|Grocer|Cafe/.test(list) && /in no total/.test(list), "its page lists those five and nothing let go, posted or another account's");
  await fits(p, "posting"); await p.click("#postingBack"); await p.waitForTimeout(200);
  // The statement brings the deli's line: nobody is asked, and nothing is written about it.
  const anns = JSON.stringify(await docs(p, "annotations"));
  await C(p, (cloud, [id, l]) => cloud.batch([{ set: `users/${cloud.user.uid}/lines/${id}`, data: l }]), ["n1", (({ id, ...l }) => l)(line("n1", 0, -25000, "INVENTED DELI"))]); await p.waitForTimeout(300);
  ok(/4 emails from the bank.* R 240 See them$/.test((await say(p, "#postingRows li"))), "the line that comes takes its notice by itself: " + await say(p, "#postingRows li"));
  ok(JSON.stringify(await docs(p, "annotations")) === anns, "…and nothing is stored about it");
  const feeds = await say(p, "#feedRows"), warned = await p.locator("#feedRows .kj-wait").count();
  ok(/4 days ago\. When there's a moment, a new one confirms what the emails say\./.test(feeds) && /Email Last heard from the script in Gmail, \d/.test(feeds) && !warned, "a statement four days old is a kind word and no warning, and the email feed says when it was heard from: " + feeds);
  await C(p, (cloud, id) => cloud.batch([{ delete: `users/${cloud.user.uid}/lines/${id}` }]), "n1"); await p.waitForTimeout(200);
  ok(await raw(p) === was, "no email, line or balance was changed by any of it");
};
const queue = async ctx => {
  const p = await tab(ctx, NAMED, "queue"), was = await raw(p), left = await count(p);
  const feeds = await say(p, "#feedRows");
  ok(/Quiet: last heard from the script in Gmail, /.test(feeds) && /last try failed: Gmail could not be searched/i.test(feeds) && !/When there's a moment/.test(feeds), "an email feed five hours silent is said, with its trouble, and a statement from yesterday isn't mentioned: " + feeds);
  await tabTo(p, "queue");
  ok(/It fell away/.test(await card(p, "Pretend Kiosk").innerText()) && /a week past it/.test(await card(p, "Pretend Kiosk").innerText()), "a notice no line came for asks once whether it fell away");
  ok(/another one than they reserved/.test(await card(p, "Invented Diner").innerText()) && await card(p, "Invented Diner").locator(".kj-half").count() === 1, "one whose amount differs offers the line of the same shop, and only that");
  const href = await card(p, "Pretend Kiosk").locator("a").getAttribute("href");
  ok(/^https:\/\/mail\.google\.com\/mail\/\?authuser=[^#]+#all\/a6$/.test(href), "each email opens in Gmail");
  await fits(p, "queue");
  await answer(p, "Invented Diner", "INVENTED DINER");
  let anns = await docs(p, "annotations");
  ok(eq(anns["mail-a5"].links, ["l2"]) && anns["mail-a5"].status === "reviewed" && eq(anns.l2, { ...seen, links: ["mail-a5"] }), "one tap links the two, reviews the email and leaves the line's review alone");
  await press(p, "#echoHost", "Undo");
  ok(await card(p, "Invented Diner").count() === 1 && eq((await docs(p, "annotations")).l2, seen), "…and Undo puts both back");
  await answer(p, "Invented Diner", "Not the same");
  ok(eq((await docs(p, "annotations"))["mail-a5"].not, ["link:l2"]) && !(await card(p, "Invented Diner").count()), "Not the same is remembered, and settles it");
  await answer(p, "Pretend Kiosk", "It fell away");
  await tabTo(p, "today");
  ok(/3 emails from the bank.* R 250 See them$/.test(await say(p, "#postingRows li")), "what fell away is no longer waited for: " + await say(p, "#postingRows li"));
  await tabTo(p, "queue");
  await press(p, "#queueOf", "Bank"); ok(!(await p.locator("#queueList .kj-mail").count()), "the filter shows the bank's lines alone");
  await press(p, "#queueOf", "Email"); ok(await p.locator("#queueList .kj-mail").count() === 3, "…or the emails alone");
  await answer(p, "Payment options", "Nothing to do with money");
  ok(/^Always\? When the sender contains .news@papers\.example., mark it reviewed\. It would change 1 other email\./i.test(await say(p, "#offerHost")), "a sender about nothing is offered as a rule: " + await say(p, "#offerHost"));
  await press(p, "#offerHost", "Make it a rule");
  ok(await p.locator("#queueList .kj-mail").count() === 1, "…which clears the other one from that sender");
  ok(/^rule:/.test((await docs(p, "annotations"))["mail-c3"].statusBy) && /1 email changed/.test(await p.locator("body").innerText()), "…is kept with it as a rule's doing, and said");
  await answer(p, "Your invoice", "Bill");
  const offer = await say(p, "#offerHost");
  ok(/tag it bill\./.test(offer) && !/reviewed/.test(offer), "a bill's rule sorts the next one and leaves it to be seen: " + offer);
  await press(p, "#offerHost", "Change it"); await fits(p, "email-rule");
  ok(/Sender Subject/.test(await sheet(p)) && !/Merchant|Out or in/.test(await sheet(p)) && eq(await p.locator('.sheet .chips button[aria-pressed="true"]').allInnerTexts(), ["Bill".toLowerCase()]), "the rule's sheet asks what an email has, and nothing a line has");
  await p.locator(".sheet button.primary").click(); await p.waitForTimeout(400);
  const next = { ...emails.find(e => e.gmailId === "c1"), gmailId: "c9", subject: "Your next invoice" }; delete next.id;
  await C(p, (cloud, e) => cloud.batch([{ set: `users/${cloud.user.uid}/emails/mail-c9`, data: e }]), next); await p.waitForTimeout(300);
  ok(/Bill/.test(await card(p, "Your next invoice").innerText()) && /Expected, and does it look right/.test(await card(p, "Your next invoice").innerText()) && !(await docs(p, "annotations"))["mail-c9"], "the next one comes sorted, waits to be seen, and nothing is stored about it");
  await tabTo(p, "rules");
  ok(/lights\.example.*Touched 1 email,/i.test(await say(p, "#ruleRows")), "the rule says how many emails it sorted, the one done by hand not among them: " + await say(p, "#ruleRows"));
  await tabTo(p, "queue"); await answer(p, "Your next invoice", "Looks right");
  await press(p, "#queueSeg", "Reviewed"); await press(p, "#queueOf", "Email");
  ok(await p.locator("#queueList .kj-mail").count() === 6 && left === 5, "every email dealt with is under Reviewed");
  await C(p, cloud => cloud.batch([{ delete: `users/${cloud.user.uid}/emails/mail-c9` }])); await p.waitForTimeout(200);
  ok(await raw(p) === was, "no email, line or balance was changed by any of it");
};
const item = async ctx => {
  const p = await tab(ctx, NAMED, "item"), was = await raw(p), openLine = async name => { await tabTo(p, "queue"); await press(p, "#queueSeg", "Reviewed"); await p.locator("#queueList .kj-open", { hasText: name }).first().click(); await p.waitForTimeout(250); };
  await openLine("INVENTED GROCER");
  let page = await say(p, "#itemBody");
  ok(/The bank's email about it\. Invented Grocer/.test(page), "a line shows the notice that announced it");
  await p.locator("#itemBody .kj-mail .kj-open").click(); await p.waitForTimeout(250);
  page = await say(p, "#itemBody");
  ok(/Raw: what the email said Invented:-\) R123\.45 reserved/i.test(page) && /Its line: the only one that fits\. INVENTED GROCER/.test(page) && /Read as Bought/.test(page), "the notice shows its own words, how it was read, and its line");
  ok(/Sent .{4,24} Amount/.test(page) && /Came by Brought in by the script in Gmail Stored .{4,24} Read by The FNB notice reader, connector 9\.9\.9/.test(page), "…and where it came from: its way in, both times, and what read it");
  await fits(p, "email");
  await press(p, "#itemBody", "Not the same");
  ok(eq((await docs(p, "annotations"))["mail-a4"].not, ["link:l1"]) && /Not posted yet/.test(await say(p, "#itemBody")), "Not the same holds against the match, and it waits for its line again");
  await tabTo(p, "today"); ok(/6 emails.* R 613 See them$/.test(await say(p, "#postingRows li")), "…so it counts as not posted: " + await say(p, "#postingRows li"));
  await p.locator("#postingRows .kj-open", { hasText: "FNB cheque" }).click(); await p.waitForTimeout(250);
  await p.locator("#postingList .kj-open", { hasText: "Invented Grocer" }).click(); await p.waitForTimeout(250);
  await p.fill("#note", "asked the shop"); await press(p, "#itemBody", "Looks right");
  const a = (await docs(p, "annotations"))["mail-a4"];
  ok(a.note === "asked the shop" && a.status === "reviewed" && a.of === "email", "a note on an email is kept, with the review the same tap made");
  await openLine("PRETEND BOOKS"); ok(/Nothing linked to this line/.test(await say(p, "#itemBody")), "a line no email announced says so");
  // The number was put to the wrong account: take it off, and Today asks again.
  await tabTo(p, "today"); await p.locator("#standRows .kj-open").first().click(); await p.waitForTimeout(300);
  await press(p, ".sheet .chips", "Ends 0001"); await p.locator(".sheet button.primary").click(); await p.waitForTimeout(400);
  ok(eq((await docs(p, "accounts")).acc1.notices, []) && /about one ending 0001/.test(await say(p, "#postingRows")) && !/Available/.test(await say(p, "#standRows")), "taken off its account, the number is asked about again and its balance goes with it");
  await p.locator("#postingRows .kj-open", { hasText: "0777" }).click(); await p.waitForTimeout(300); await press(p, ".sheet .chips", "FNB savings 0002"); await p.locator(".sheet button.primary").click(); await p.waitForTimeout(400);
  ok(eq((await docs(p, "accounts")).acc2.notices, [{ from: "notices@bank.example", tail: TWO }]), "any account can be chosen by hand");
  ok(await raw(p) === was, "no email, line or balance was changed by any of it");
};
const claude = async ctx => {
  const p = await tab(ctx, K + "?mock=reset&seed=/__seed/chat.json", "claude"), was = await raw(p), feed = () => say(p, "#feedRows");
  ok(/^Email Last brought in by Claude, \d+ \w+(?: \d{4})?, \d\d:\d\d\.$/.test(await feed()) && !(await p.locator("#feedRows .kj-wait").count()), "mail Claude brought in five hours ago is said with its way and its time, and is no warning: " + await feed());
  // One more notice from the same bank as the connector gives its address, and the account is named from it.
  const { id, ...one } = emails.find(e => e.gmailId === "a1");
  await C(p, (cloud, rows) => cloud.batch(rows.map(([id, data]) => ({ set: `users/${cloud.user.uid}/${id}`, data }))), [["emails/mail-b1", { ...one, gmailId: "b1", from: "not.ices@bank.example", seenAt: one.at + 1, at: one.at + 1 }]]); await p.waitForTimeout(300);
  ok(/9 emails from the bank about one ending 0001/.test(await say(p, "#postingRows")), "an address with a dot more is no second bank: " + await say(p, "#postingRows"));
  await p.locator("#postingRows .kj-open", { hasText: "0001" }).click(); await p.waitForTimeout(300); await p.locator(".sheet button.primary").click(); await p.waitForTimeout(400);
  ok(/FNB cheque 0001 6 emails from the bank/.test(await say(p, "#postingRows")) && !/ending 0001/.test(await say(p, "#postingRows")), "…and naming the account once settles both: " + await say(p, "#postingRows"));
  await C(p, cloud => cloud.batch([{ delete: `users/${cloud.user.uid}/emails/mail-b1` }])); await p.waitForTimeout(200);
  ok(await raw(p) === was, "no email, line or balance was changed by any of it");
  const q = await tab(ctx, K + "?mock=reset&seed=/__seed/half.json", "claude2"), half = await say(q, "#feedRows");
  ok(/Last brought in by Claude, .*, 4 days ago\. The mail is in up to \d+ \w+.* so far\. Ask Claude to bring in the rest\.$/.test(half) && !(await q.locator("#feedRows .kj-wait").count()), "days without it, or a fortnight half done, is a kind word that says how far it is: " + half);
  await q.setViewportSize({ width: 360, height: 640 }); await q.addStyleTag({ content: "html{font-size:150%}" }); await q.waitForTimeout(150); await q.locator("#feedRows").scrollIntoViewIfNeeded(); await fits(q, "large-feed-claude");
};
const screens = async ctx => {
  const p = await tab(ctx, NEW, "screens");
  await p.setViewportSize({ width: 360, height: 640 }); await p.addStyleTag({ content: "html{font-size:150%}" }); await p.waitForTimeout(150);
  await p.locator("#postingRows").scrollIntoViewIfNeeded(); await fits(p, "large-today");
  await p.locator("#postingRows .kj-open", { hasText: "0001" }).click(); await p.waitForTimeout(300); await fits(p, "large-which-account");
  await p.locator(".sheet button.primary").click(); await p.waitForTimeout(400); await fits(p, "large-today-named");
  await p.locator("#postingRows .kj-open").first().click(); await p.waitForTimeout(250); await fits(p, "large-posting");
  await tabTo(p, "queue"); await press(p, "#queueOf", "Email"); await fits(p, "large-queue");
  await card(p, "Your invoice").scrollIntoViewIfNeeded(); await shot(p, "kjg7-large-sort");
  await card(p, "Invented Diner").locator(".kj-open").click(); await p.waitForTimeout(250); await fits(p, "large-email");
  await tabTo(p, "today"); await p.locator("#standRows .kj-open").first().click(); await p.waitForTimeout(300); await fits(p, "large-account");
};
await Promise.all([onToday, queue, item, claude, screens].map(inBrowser));
srv.close(); fs.rmSync(dir, { recursive: true, force: true });
summary();
