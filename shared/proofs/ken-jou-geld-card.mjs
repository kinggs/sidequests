// Ken Jou Geld, Session 6 (ken-jou-geld/PLAN.md): the credit card as a second account, on invented
// statements made here. Four parts, side by side, each in a browser of its own:
//   stored    a card kept as a cheque account, as 0.5.0 left it, put right by its owner: no raw line
//             changes, its balance becomes what is owed, and its payment one transfer
//   where     Upload says where a file is going before a line is stored; two cards with one masked number
//             are kept apart, and the choice is remembered; a full number asks nothing
//   transfer  one pair is linked by itself, whichever file comes first; two that fit are asked about; a
//             link shows its other half, and can be undone and made again
//   screens   the new sheets and cards at normal and large text
//
//   node shared/proofs/ken-jou-geld-card.mjs
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ok, summary, serve, browser, tab, text, store, shot } from "./h.mjs";
import { MASKED, NUMBER, invent, inventCard, toCsv, toOfx, zip } from "../../ken-jou-geld/tools/invent.mjs";
import { readStatement } from "../../ken-jou-geld/statement.js";

const now = new Date(), today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
const DAY = 86400000, ago = n => new Date(Date.parse(today) - n * DAY).toISOString().slice(0, 10);
// The cheque account pays the card once, three days ago; whatever invent() paid is left out, so that a
// run on any day of the month has the same one pair.
const PAID = 400000, running = (rows, from) => { let b = from; return rows.map(r => ({ ...r, balance: b += r.cents })); };
const pay = (n, cents = PAID) => ({ posted: ago(n), cents: -cents, desc: "TRANSFER TO CREDIT CARD" });
const cheque = (...paid) => running([...invent({ end: today }).filter(r => r.desc !== "TRANSFER TO CREDIT CARD"), ...paid].sort((a, b) => a.posted < b.posted ? -1 : a.posted > b.posted ? 1 : 0), 2500000);
const rows = cheque(pay(3)), card = inventCard([pay(3)], { end: today }), other = inventCard([], { end: today, seed: 8, opening: -90000 });
const chequeZip = (r = rows) => ({ name: "download.zip", mimeType: "application/zip", buffer: zip({ [NUMBER + ".csv"]: toCsv(r) }) });
const cardZip = (r = card) => ({ name: "Made_Up_Credit_Card.zip", mimeType: "application/zip", buffer: zip({ [MASKED.replace(/\*/g, "_") + ".ofx"]: toOfx(r, MASKED) }) });

// The card's file as 0.5.0 stored it: a cheque account by its file's word, named by the zeros.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kjg-")), seedFile = path.join(dir, "old.json");
const read = (r, number, how, bank) => readStatement(Buffer.from(how(r, number)), "x", { currency: "ZAR", bank });
const a = await read(rows, NUMBER, toCsv, "FNB"), c = await read(card, MASKED, toOfx, "FNB");
fs.writeFileSync(seedFile, JSON.stringify({ app: "ken-jou-geld", mine: {
  accounts: [a.account, { ...c.account, type: "cheque", name: "FNB cheque 0000" }], lines: [...a.lines, ...c.lines].map(l => ({ ...l, upload: "u" })),
  uploads: [{ id: "u", account: a.account.id, at: 1, format: "csv", sha256: "0", lines: 1, from: a.from, to: a.to, added: 1, known: 0, chainOk: true }],
  balances: [{ id: "b", account: c.account.id, ...c.closing, source: "upload", ref: "u", after: c.lines.at(-1).id }] } }));

const srv = await serve(undefined, { "/__seed/old.json": seedFile }), K = srv.base + "/ken-jou-geld/";
const docs = async (p, coll) => Object.entries(await store(p)).filter(([k]) => k.startsWith(`sidequests/ken-jou-geld/users/mock-uid/${coll}/`)).map(([k, { _updatedAt, ...v }]) => ({ id: k.split("/").pop(), ...v }));
const eq = (x, y) => JSON.stringify(x) === JSON.stringify(y), num = s => Number(s.replace(/[^\d]/g, ""));
const tabTo = async (p, name) => { await p.click(`.tabbar button[data-page="${name}"]`); await p.waitForTimeout(150); };
const press = async (p, scope, label, wait = 300) => { await p.locator(`${scope} button`, { hasText: label }).first().click(); await p.waitForTimeout(wait); };
const choose = async (p, f) => {
  if (!(await p.locator("#uploadPage").isVisible())){ await tabTo(p, "today"); await p.locator("#uploadBtn:visible, #firstBtn:visible").first().click(); await p.waitForTimeout(150); }
  await p.setInputFiles("#stFile", f); await p.waitForTimeout(700);
};
const sheet = p => text(p, ".sheet"), chosen = p => p.locator('.sheet .chips button[aria-pressed="true"]').innerText();
const go = async p => { await p.locator(".sheet button.primary").click(); await p.waitForTimeout(700); };
const tiles = async p => (await p.locator("#uploadOut .tile b").allInnerTexts()).map(Number);   // in the file, already here, new, done by rules
const asked = async (p, bank, name = "") => { await p.fill('.sheet input[aria-label="The bank\'s name"]', bank); if (name) await p.fill('.sheet input[aria-label="A name for the card"]', name); const r = p.locator(".sheet .chips button", { hasText: "Rand" }); if (await r.count()) await r.click(); await go(p); };
const everyLine = async p => (await docs(p, "lines")).map(l => JSON.stringify(l)).sort();
const spent = async p => { await tabTo(p, "spending"); await p.locator('#viewSpan button[data-span="all"]').click(); await p.waitForTimeout(150); const n = num((await p.locator("#viewOut .kj-spent").innerText()).split(" spent")[0]); await tabTo(p, "today"); return n; };
const outOf = list => Math.round(-list.filter(r => r.cents < 0 && r.desc !== "TRANSFER TO CREDIT CARD").reduce((n, r) => n + r.cents, 0) / 100);
const halves = async p => (await docs(p, "annotations")).filter(x => x.tags.transfer);
const toCard = async (p, words) => { await tabTo(p, "queue"); const at = p.locator("#queueList .kj-item", { hasText: words }); while (!(await at.count()) && await p.locator("#moreBtn").isVisible()) await p.click("#moreBtn"); return at.first(); };
async function fits(p, name){
  const small = await p.$$eval("main button, .tabbar button, .sheet button", bs => bs.filter(b => b.offsetParent && b.getBoundingClientRect().height < (b.closest(".seg") ? 55.5 : 59.5)).map(b => b.textContent + " " + Math.round(b.getBoundingClientRect().height)));
  const wide = await p.evaluate(() => Math.max(document.documentElement.scrollWidth - innerWidth, ...[...document.querySelectorAll("#main,.sheet")].map(n => n.scrollWidth - n.clientWidth)));
  const clipped = await p.$$eval("main .seg button, main .row button, main .rows button, .sheet .seg button, .sheet .chips button, .sheet .primary", bs => bs.filter(b => b.offsetParent && b.scrollWidth > b.clientWidth + 1).map(b => b.textContent));
  ok(!small.length && wide <= 0 && !clipped.length, `${name}: targets 60px, nothing sideways or cut off${[...small, ...clipped].map(t => " | " + t).join("")}${wide > 0 ? ` | ${wide}px over` : ""}`);
  await shot(p, "kjg6-" + name);
}
const inBrowser = async fn => { const { b, ctx } = await browser(); try { await fn(ctx); } catch (e){ ok(false, `${fn.name} stopped: ${e.message.split("\n")[0]}`); } finally { await b.close(); } };

const stored = async ctx => {
  const p = await tab(ctx, K + "?mock=reset&seed=/__seed/old.json", "stored"), was = await everyLine(p), figure = i => p.locator("#standRows .kj-stand").nth(i).innerText();
  const names = await p.locator("#standRows .full").allInnerTexts(), at = names.indexOf("FNB cheque 0000"), before = await spent(p);
  ok(/^−/.test(await figure(at)), "a card stored as a cheque account shows a balance below zero: " + await figure(at));
  await p.locator("#standRows .kj-open").nth(at).click(); await p.waitForTimeout(300);
  await fits(p, "edit-account");
  await p.locator(".sheet .seg button", { hasText: "Credit card" }).click();
  ok(await p.locator('.sheet input[aria-label="Its name"]').inputValue() === "FNB credit card", "choosing Credit card puts the name right with it");
  await p.fill('.sheet input[aria-label="Its name"]', "FNB cheque 0001"); await p.locator(".sheet button.primary").click();
  ok(/Another account is called/.test(await sheet(p)), "…two accounts can't share a name");
  await p.fill('.sheet input[aria-label="Its name"]', "The card"); await go(p);
  const acc = (await docs(p, "accounts")).find(x => x.id === c.account.id);
  ok(acc.type === "credit" && acc.name === "The card" && acc.bank === "FNB" && acc.currency === "ZAR", "saved: a credit card by the name given, its bank and currency as they were");
  ok(num(await figure(at)) === Math.round(-c.closing.cents / 100) && !/−/.test(await figure(at)) && /Owed, as of/.test(await text(p, "#standRows")), "PROOF: its balance is what is owed: " + await figure(at));
  ok(eq(await everyLine(p), was), "PROOF: not one raw line changed");
  const two = await halves(p);
  ok(two.length === 2 && two.every(x => x.tags.transfer === "link" && x.status === "auto") && eq(two[0].links, [two[1].id]) && eq(two[1].links, [two[0].id]), "PROOF: the payment already here became one transfer, said to be matched");
  ok(await spent(p) === before - PAID / 100 && await spent(p) === outOf([...rows, ...card]), "…and no longer counts as spending");
  await choose(p, cardZip());
  ok(await chosen(p) === "The card" && /All|here already, and 0 new/.test(await sheet(p)) && /The last one like it went to The card/.test(await sheet(p)), "the next file like it is offered the account its number made");
  await go(p);
  ok(eq((await tiles(p)).slice(0, 3), [card.length, card.length, 0]) && eq(await everyLine(p), was), "…and the same file adds nothing");
};

const where = async ctx => {
  const p = await tab(ctx, K + "?mock=reset", "where");
  await choose(p, chequeZip()); await asked(p, "FNB");
  ok((await tiles(p))[2] === rows.length, "a full account number: straight in, once its bank is known");
  const was = await store(p);
  await choose(p, cardZip());
  ok(/Where does this go/.test(await sheet(p)) && new RegExp(`${card.length} lines`).test(await sheet(p)) && await chosen(p) === "A new account", "PROOF: a card's file says how many lines and which days, and where it would go");
  ok(eq(was, await store(p)), "PROOF: …and nothing at all is stored while it asks");
  await fits(p, "where");
  await p.locator(".sheet button.cancel").click(); await p.waitForTimeout(300);
  ok(/Nothing was taken/.test(await text(p, "#uploadOut")) && eq(was, await store(p)), "leaving it stores nothing");
  await choose(p, cardZip()); await go(p);
  ok(/a card whose number the bank hides/.test(await sheet(p)), "a new card asks for its bank and a name");
  await fits(p, "new-card");
  await asked(p, "FNB");
  let accs = await docs(p, "accounts"); const first = accs.find(x => x.type === "credit");
  ok(first && first.name === "FNB credit card" && first.id === c.account.id, "PROOF: it is known as a credit card, though its file says cheque: " + (first || {}).name);
  ok(/1 transfer between your accounts matched/.test(await text(p, "#uploadOut")), "…and its payment is matched as it arrives");
  const mine = (await docs(p, "lines")).filter(l => l.account === first.id).map(l => JSON.stringify(l));
  // A second card of the same kind: the same masked number, other lines, the same days.
  await choose(p, cardZip(other));
  ok(!(await p.locator('.sheet .chips button[aria-pressed="true"]').count()) && await p.locator(".sheet button.primary").isDisabled() && /None of its lines is in FNB credit card, which has others from the same days\. Is this another card\?/.test(await sheet(p)), "PROOF: a second card with the same number is noticed, and nothing is chosen for you");
  ok(await p.$$eval(".sheet p.kj-wait", ps => ps.length === 1 && getComputedStyle(ps[0]).color !== getComputedStyle(document.querySelector(".sheet p")).color), "…said in the warning colour");
  await fits(p, "where-odd");
  await press(p, ".sheet .chips", "A new account"); await go(p);
  await p.fill('.sheet input[aria-label="The bank\'s name"]', "FNB"); await p.locator(".sheet button.primary").click();
  ok(/Another account is called FNB credit card/.test(await sheet(p)), "…it needs a name of its own");
  await asked(p, "FNB", "The other card");
  accs = await docs(p, "accounts"); const second = accs.find(x => x.name === "The other card");
  ok(accs.length === 3 && second.type === "credit" && second.id !== first.id, "…and gets an account of its own");
  const theirs = (await docs(p, "lines")).filter(l => l.account === second.id);
  ok(theirs.length === other.length && eq((await docs(p, "lines")).filter(l => l.account === first.id).map(l => JSON.stringify(l)), mine), "…with all its lines, and the first card's untouched");
  await choose(p, cardZip(other));
  ok(await chosen(p) === "The other card" && new RegExp(`${other.length} of its lines are here already, and 0 new`).test(await sheet(p)), "PROOF: the choice is remembered for the next file with that number");
  await go(p);
  ok(eq((await tiles(p)).slice(0, 3), [other.length, other.length, 0]), "…and there its lines have the ids they had: nothing is added");
  await choose(p, cardZip()); await press(p, ".sheet .chips", "FNB credit card"); await go(p);
  ok(eq((await tiles(p)).slice(0, 3), [card.length, card.length, 0]), "the first card's file, sent back to the first: nothing added either");
  await choose(p, cardZip());
  ok(await chosen(p) === "FNB credit card", "…and that is now the one remembered");
  await press(p, ".sheet .chips", "The other card"); await go(p);
  const ups = await docs(p, "uploads");
  ok(ups.length === 4 && (await docs(p, "lines")).filter(l => l.account === second.id).every(l => ups.find(u => u.id === l.upload).account === second.id), "one file sent to two accounts is two uploads, each line's own saying where it went");
  await choose(p, chequeZip());
  ok(!(await p.locator(".sheet").count()) && (await tiles(p))[1] === rows.length, "PROOF: a full account number still asks nothing");
};

const transfer = async ctx => {
  const p = await tab(ctx, K + "?mock=reset", "transfer");
  // The card first, so the half that is here already is the card's.
  await choose(p, cardZip()); ok(/A new account/.test(await sheet(p)) && !/Where does this go/.test(await sheet(p)), "with no account yet there is nowhere else to send it");
  await asked(p, "FNB"); await choose(p, chequeZip()); await asked(p, "FNB");
  let two = await halves(p);
  ok(two.length === 2 && /1 transfer between your accounts matched/.test(await text(p, "#uploadOut")), "PROOF: matched whichever file comes first");
  ok(await spent(p) === outOf([...rows, ...card]), "PROOF: neither half counts: " + await spent(p));
  await tabTo(p, "queue"); ok(!(await (await toCard(p, "THANK YOU MADE UP BANK")).count()), "…and neither is in the queue");
  await press(p, "#queueSeg", "Reviewed"); await p.locator("#queueList .kj-open", { hasText: "THANK YOU" }).click(); await p.waitForTimeout(250);
  const item = () => text(p, "#itemBody");
  ok(/transfer\s*matched/.test(await item()) && /matched with its other half/.test(await item()) && /TRANSFER TO CREDIT CARD/.test(await item()) && /FNB cheque 0001/.test(await item()), "PROOF: the item says who said so, and Linked shows the other half");
  await fits(p, "linked");
  await press(p, "#itemBody", "Not the same money");
  two = await docs(p, "annotations");
  ok(!(await halves(p)).length && two.filter(x => x.not.some(n => n.startsWith("link:"))).length === 2 && two.every(x => !x.links.length && x.status === "new"), "PROOF: undone, both let go and are back in the queue");
  ok(/income/.test(await item()) && /could be its other half/.test(await item()), "…money in again, and it can still be linked by hand");
  await fits(p, "could-be");
  await tabTo(p, "rules"); if (await p.locator("#runBtn").isVisible()) await p.click("#runBtn");
  await choose(p, cardZip()); await go(p);
  ok(!(await halves(p)).length, "…and nothing matches those two by itself again");
  await tabTo(p, "queue"); await press(p, "#queueSeg", "To review"); await (await toCard(p, "THANK YOU")).locator(".kj-open").click(); await p.waitForTimeout(250);
  await press(p, "#itemBody", "The same money");
  ok((await halves(p)).every(x => x.tags.transfer === "me:link" && x.status === "reviewed") && /transfer\s*you/.test(await item()), "linked by hand, it says you");
  await press(p, "#itemBody", "Tag…"); await p.locator(".sheet .seg button", { hasText: "Income" }).click(); await go(p);
  ok(!(await halves(p)).length && (await docs(p, "annotations")).every(x => !x.links.length), "one half called income by hand: the other is no transfer either");

  // Two payments of one amount, a day apart, and one line on the card.
  await p.goto(K + "?mock=reset"); await p.waitForTimeout(700);
  const twice = cheque(pay(3), pay(4));
  await choose(p, chequeZip(twice)); await asked(p, "FNB"); await choose(p, cardZip()); await go(p); await asked(p, "FNB");
  ok(!(await halves(p)).length && !/matched/.test(await text(p, "#uploadOut")), "PROOF: where two fit, nothing is linked by itself");
  const at = await toCard(p, "more than once");
  ok(await at.locator("button.kj-half").count() === 2 && /R\s4\s000\.00 left your other accounts more than once/.test(await at.innerText()), "PROOF: …and the queue asks which: " + (await at.locator("button.kj-half").allInnerTexts()).join(" | "));
  await at.scrollIntoViewIfNeeded(); await fits(p, "which");
  const clean = JSON.stringify((await docs(p, "annotations")).sort((x, y) => x.id < y.id ? -1 : 1));
  await at.locator("button.kj-half").first().click(); await p.waitForTimeout(300);
  two = await halves(p);
  ok(two.length === 2 && two.every(x => x.status === "reviewed" && x.tags.transfer === "me:link"), "one tap links the two and reviews both");
  await press(p, "#echoHost", "Undo");
  ok(JSON.stringify((await docs(p, "annotations")).sort((x, y) => x.id < y.id ? -1 : 1)) === clean, "…and Undo puts both back exactly");
  await (await toCard(p, "more than once")).locator("button", { hasText: "None of these" }).click(); await p.waitForTimeout(300);
  ok(!(await (await toCard(p, "more than once")).count()) && /Does this look right|No tag|has no tags/.test(await (await toCard(p, "THANK YOU")).innerText()), "None of these is remembered, and the usual question follows");
};

const screens = async ctx => {
  const p = await tab(ctx, K + "?mock=reset&seed=/__seed/old.json", "screens");
  await p.setViewportSize({ width: 360, height: 640 });
  await p.addStyleTag({ content: "html{font-size:150%}" }); await p.waitForTimeout(150);
  await fits(p, "large-today");
  const at = await toCard(p, "THANK YOU"); await at.scrollIntoViewIfNeeded();
  ok(/another of your accounts/.test(await at.innerText()) && await at.locator("button.kj-half").count() === 1, "a pair from before this version is one question in the queue");
  await fits(p, "large-same-money");
  await tabTo(p, "today"); await p.locator("#standRows .kj-open").first().click(); await p.waitForTimeout(300); await fits(p, "large-edit-account");
  await p.locator(".sheet button.cancel").click(); await choose(p, cardZip(other)); await fits(p, "large-where");
  await press(p, ".sheet .chips", "A new account"); await go(p); await fits(p, "large-new-card");
};
await Promise.all([stored, where, transfer, screens].map(inBrowser));
srv.close(); fs.rmSync(dir, { recursive: true, force: true });
summary();
