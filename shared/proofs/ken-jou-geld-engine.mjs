// Ken Jou Geld, Session 2 (ken-jou-geld/PLAN.md): rules, lenses, the queue's question and balances,
// on invented statements made here. Five parts, side by side, each in a browser of its own:
//   rules     a hand tag becomes a rule, runs over history and on the next upload, and cleans up
//             after itself when changed or deleted; a decision by hand outlives every run
//   lenses    a new lens asks for clashes to be settled first; Spending adds up; the queue asks
//   balances  where the account stands; a gap is a queue item, settled by a note or by the missing days;
//             an OFX taken at midday, then a CSV, invents no gap
//   spending  the Spending tab: every figure worked out again from the store, and compared; a tag's lines;
//             what is not tagged opens the queue; Today's one line; Kind; the period (2026-12-29, 0.10.0)
//   tags      a lens's tags looked after there; a tag made on a queue card, the first of an empty lens too; what is typed outlives a redraw, and Done or Save adds it (2026-12-29, first real use)
//   screens   every new screen and sheet on the committed seed, at normal and large text
//
//   node shared/proofs/ken-jou-geld-engine.mjs
import { ok, summary, serve, browser, tab, text, store, shot, hold, tryC } from "./h.mjs";
import { NUMBER, invent, toCsv, toOfx, zip } from "../../ken-jou-geld/tools/invent.mjs";

const now = new Date(), today1 = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
const rows = invent({ end: today1 }), dates = [...new Set(rows.map(r => r.posted))];
const file = (r, ext = "csv") => ({ name: "download.zip", mimeType: "application/zip", buffer: zip({ [`${NUMBER}.${ext}`]: ext === "csv" ? toCsv(r) : toOfx(r) }) });
const srv = await serve(), K = srv.base + "/ken-jou-geld/", SEED = "&seed=../shared/proofs/seeds/ken-jou-geld-mock.json";
const docs = async (p, coll) => Object.entries(await store(p)).filter(([k]) => k.startsWith(`sidequests/ken-jou-geld/users/mock-uid/${coll}/`)).map(([k, { _updatedAt, ...v }]) => ({ id: k.split("/").pop(), ...v }));
const tabTo = async (p, name) => { await p.click(`.tabbar button[data-page="${name}"]`); await p.waitForTimeout(150); };
const press = async (p, scope, label, wait = 250) => { await p.locator(`${scope} button`, { hasText: label }).first().click(); await p.waitForTimeout(wait); };
const exact = async (p, scope, label) => { await p.locator(`${scope} button`).filter({ hasText: new RegExp(`^${label}$`) }).first().click(); await p.waitForTimeout(200); };
// A new account's first file: the bank and, for a CSV, the currency are asked once.
async function answer(p, bank = "FNB", currency = "Rand"){
  if (!(await p.locator(".sheet", { hasText: "A new account" }).count())) return false;
  await p.fill('.sheet input[aria-label="The bank\'s name"]', bank);
  const c = p.locator(".sheet .chips button", { hasText: currency }); if (await c.count()) await c.click();
  await p.locator(".sheet button.primary").click(); await p.waitForTimeout(600);
  return true;
}
async function upload(p, f){
  await tabTo(p, "today"); await p.locator("#uploadBtn:visible, #firstBtn:visible").first().click(); await p.waitForTimeout(100);
  await p.setInputFiles("#stFile", f); await p.waitForTimeout(600); await answer(p);
  return (await p.locator("#uploadOut .tile b").allInnerTexts()).map(Number);   // in the file, already here, new, done by rules
}
const num = s => Number(s.replace(/[^\d]/g, "")), same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
async function fits(p, name){
  const small = await p.$$eval("main button, .tabbar button, .sheet button", bs => bs.filter(b => b.offsetParent && b.getBoundingClientRect().height < (b.closest(".seg") ? 55.5 : 59.5)).map(b => b.textContent + " " + Math.round(b.getBoundingClientRect().height)));
  const wide = await p.evaluate(() => Math.max(document.documentElement.scrollWidth - innerWidth, ...[...document.querySelectorAll("#main,.sheet")].map(n => n.scrollWidth - n.clientWidth)));
  // Text cut off inside a button or a segment: a label that doesn't fit says nothing.
  const clipped = await p.$$eval("main .seg button, main .row button, .sheet .seg button, .sheet .chips button", bs => bs.filter(b => b.offsetParent && b.scrollWidth > b.clientWidth + 1).map(b => b.textContent));
  ok(!small.length && wide <= 0 && !clipped.length, `${name}: targets 60px, nothing sideways or cut off${[...small, ...clipped].map(t => " | " + t).join("")}${wide > 0 ? ` | ${wide}px over` : ""}`);
  await shot(p, "kjg2-" + name);
}
const inBrowser = async fn => { const { b, ctx } = await browser(); try { await fn(ctx); } catch (e){ ok(false, `stopped: ${e.message.split("\n")[0]}`); } finally { await b.close(); } };

// Spending, by one lens; and that lens's editor.
const lensOf = (p, name) => press(p, "#viewLens", new RegExp(`^${name}`)), edit = async (p, name) => { await lensOf(p, name); await press(p, "#lensHere", "Edit this lens"); };
const grocer = r => r.desc.startsWith("PRETEND GROCER"), cafe = r => r.desc.startsWith("MADE UP CAFE");
const rulesPart = async ctx => {
  const p = await tab(ctx, K + "?mock=reset", "rules"), cut = dates.at(-6), early = rows.filter(r => r.posted <= cut);
  await upload(p, file(early));
  ok(!(await docs(p, "annotations")).length, "with no rules an upload writes no annotation");
  const raw = await docs(p, "lines"), shop = early.filter(grocer).length;
  await tabTo(p, "queue");
  while (!(await p.locator("#queueList .kj-item", { hasText: "PRETEND GROCER" }).count())) await p.click("#moreBtn");
  await p.locator("#queueList .kj-item", { hasText: "PRETEND GROCER" }).first().locator("button", { hasText: "Tag…" }).click(); await p.waitForTimeout(250);
  await p.fill(".sheet .kj-new input", "groceries"); await p.locator(".sheet button.primary").click(); await p.waitForTimeout(250);
  ok(new RegExp(`merchant starts with “PRETEND GROCER”, tag it groceries and mark it reviewed[\\s\\S]*change ${shop - 1} other line`).test(await text(p, "#offerHost")), `a tag by hand is offered as a rule, with what it would touch: ${shop - 1}`);
  await press(p, "#offerHost", "Make it a rule");
  let anns = await docs(p, "annotations"), rule = (await docs(p, "rules"))[0];
  ok(anns.length === shop && anns.filter(a => a.status === "auto" && a.tags.groceries === "rule:" + rule.id).length === shop - 1, "…saved, it runs over history and says which rule");
  ok(anns.filter(a => a.tags.groceries === "me" && a.status === "reviewed").length === 1, "…and the one tagged by hand stays by hand");
  await tabTo(p, "today");
  ok(num(await text(p, "#count")) === early.length - shop, "…the queue is shorter by all of them");
  const fresh = rows.length - early.length, got = await upload(p, file(rows)), late = rows.filter(r => r.posted > cut && grocer(r)).length;
  ok(same(got, [rows.length, early.length, fresh, late]), `the next upload runs the rules as lines arrive: ${got.join(", ")}`);
  ok(same(await docs(p, "lines").then(l => l.filter(x => raw.some(r => r.id === x.id))), raw), "…and no raw line changed");
  // A refusal by hand, then every kind of run.
  await tabTo(p, "queue"); await p.locator('#queueSeg button[data-q="done"]').click(); await p.waitForTimeout(150);
  await p.locator("#queueList .kj-item", { hasText: "groceries" }).last().locator("button", { hasText: "Tag…" }).click(); await p.waitForTimeout(250);
  await exact(p, ".sheet .chips", "groceries"); await p.locator(".sheet button.primary").click(); await p.waitForTimeout(250);
  await tabTo(p, "rules");
  const total = rows.filter(grocer).length;
  ok(new RegExp(`${total} of ${rows.length} lines`).test(await text(p, "#shareSay")) && await text(p, "#share") === Math.floor(total / rows.length * 100) + "%", "Rules: the share of lines dealt with: " + await text(p, "#share"));
  const quiet = await docs(p, "annotations"); await p.click("#runBtn"); await p.waitForTimeout(250);
  ok(same(quiet, await docs(p, "annotations")) && quiet.some(a => a.not.includes("groceries") && !a.tags.groceries), "running over history again changes nothing, and a refused tag stays refused");
  // Change it: a narrower rule cleans up after the wider one.
  await p.locator("#ruleRows .kj-open").first().click(); await p.waitForTimeout(300);
  await p.fill('.sheet input[aria-label="Amount from"]', "500"); await p.waitForTimeout(500);
  const big = rows.filter(r => grocer(r) && -r.cents >= 50000).length;
  ok(new RegExp(`amount is at least R\\u00a0500[\\s\\S]*fits ${big} lines? here`).test(await text(p, ".sheet")), "a rule's sheet says it in words and counts before saving");
  await p.fill('.sheet input[aria-label="Amount from"]', "abc"); await p.waitForTimeout(400);
  ok(await p.locator(".sheet button.primary").isDisabled(), "…an amount it can't read is refused");
  await p.fill('.sheet input[aria-label="Amount from"]', "500"); await p.waitForTimeout(400);
  await p.locator(".sheet button.primary").click(); await p.waitForTimeout(300);
  anns = await docs(p, "annotations"); const lines = new Map((await docs(p, "lines")).map(l => [l.id, l]));
  ok(anns.every(a => a.tags.groceries !== "rule:" + rule.id || lines.get(a.id).cents <= -50000) && anns.some(a => a.tags.groceries === "rule:" + rule.id), "…saved, lines it no longer fits lose its tag");
  await p.locator("#ruleRows .kj-open").first().click(); await p.waitForTimeout(300);
  await p.locator(".sheet button.hold").click(); await p.waitForTimeout(150);
  ok((await docs(p, "rules")).length === 1, "a tap on Delete does nothing");
  await p.locator(".sheet button.hold").scrollIntoViewIfNeeded(); await hold(p, ".sheet button.hold"); await p.waitForTimeout(400);
  anns = await docs(p, "annotations");
  ok(!(await docs(p, "rules")).length && !JSON.stringify(anns).includes("rule:"), "a hold deletes the rule, and nothing of it is left on any line");
  ok(anns.filter(a => a.tags.groceries === "me").length === 1 && anns.some(a => a.not.includes("groceries")), "…while what was decided by hand is still there");
};

const lensesPart = async ctx => {
  const p = await tab(ctx, K + "?mock=reset" + SEED, "lenses"), spent = async () => { await tabTo(p, "spending"); await p.locator('#viewSpan button[data-span="all"]').click(); await p.waitForTimeout(100);
    return { sum: (await p.locator('.kj-view[data-currency="ZAR"] .top b').allInnerTexts()).map(num).reduce((a, b) => a + b, 0), total: num((await p.locator("#viewOut .kj-spent").last().innerText()).split(" spent")[0]), n: await p.locator('.kj-view[data-currency="ZAR"] li').count(), say: await text(p, "#viewOut") }; };
  let v = await spent();
  ok(v.n > 3 && Math.abs(v.sum - v.total) <= v.n && /not tagged yet/.test(v.say), `Spending by What adds up, with not tagged yet for the rest: ${v.total}`);
  ok(/refunded/.test(await text(p, "#viewOut")), "…and says how refunds make it differ from Out");
  await press(p, "#viewLens", "Who"); v = await spent();
  ok(/unsure: a guess/.test(v.say), "a lens on trial says what rests on guesses");
  await tabTo(p, "queue");
  const asks = await p.locator("#queueList .kj-ask").allInnerTexts();
  ok(asks.some(t => /^Groceries\? \d+ like it were/.test(t)), "the queue asks with the likely tag: " + asks[0]);
  const c = p.locator("#queueList .kj-item", { hasText: "Groceries?" }).first();
  await c.locator("button").filter({ hasText: /^Groceries$/ }).click(); await p.waitForTimeout(250);
  ok((await docs(p, "annotations")).some(a => a.tags.groceries === "me" && a.tags.ben === "guess" && a.status === "reviewed"), "one tap answers it and reviews the line, the guess in another lens left alone");
  // A new lens from tags that already sit together on some lines.
  await tabTo(p, "spending"); await press(p, "#viewLens", "New lens");
  await p.fill('.sheet input[aria-label="Its name"]', "Mixed");
  await p.fill('.sheet input[aria-label="A new tag"]', "transfer"); await exact(p, ".sheet", "Add");
  ok(/belongs to Kind/.test(await text(p, ".sheet")), "Kind's tags stay in Kind");
  for (const t of ["home", "recurring"]){ await p.fill('.sheet input[aria-label="A new tag"]', t); await exact(p, ".sheet", "Add"); }
  await p.locator(".sheet button.primary").click(); await p.waitForTimeout(300);
  const clash = (await docs(p, "annotations")).filter(a => a.tags.home && a.tags.recurring).length;
  ok(clash > 0 && /Settle these first/.test(await text(p, ".sheet")) && await p.locator(".sheet button.primary").isDisabled(), `${clash} lines hold two of its tags: they are settled first`);
  ok(!(await docs(p, "lenses")).some(l => l.name === "Mixed"), "…and the lens isn't saved yet");
  await fits(p, "settle");
  for (const chips of await p.locator(".sheet .chips").all()) await chips.locator("button", { hasText: "home" }).click();
  await p.locator(".sheet button.primary").click(); await p.waitForTimeout(300);
  let anns = await docs(p, "annotations");
  ok((await docs(p, "lenses")).some(l => l.name === "Mixed" && l.state === "trial") && !anns.some(a => a.tags.home && a.tags.recurring) && anns.filter(a => a.tags.home === "me").length === clash, "…then it is, on trial, and each line keeps the one chosen");
  // Retire it: a lens record changes and no line does.
  const before = JSON.stringify(anns);
  ok(await p.locator('#viewLens button[aria-pressed="true"]', { hasText: "Mixed" }).count() === 1 && /home[\s\S]*recurring|recurring[\s\S]*home/.test(await text(p, "#spendingPage")), "…and it is the one shown, with its tags");
  await edit(p, "Mixed"); await exact(p, ".sheet", "Retired"); await p.locator(".sheet button.primary").click(); await p.waitForTimeout(250);
  ok(JSON.stringify(await docs(p, "annotations")) === before && /Retired lenses\s+Mixed/i.test(await text(p, "#lensMore")) && !(await p.locator("#viewLens button", { hasText: "Mixed" }).count()), "retiring a lens changes no line, and it stays within reach");
  // A starting lens, kept and asked: two tags, two answers.
  await edit(p, "Expected"); await exact(p, ".sheet", "Kept"); await exact(p, ".sheet", "Ask for its tag"); await p.locator(".sheet button.primary").click(); await p.waitForTimeout(250);
  await edit(p, "What"); await exact(p, ".sheet", "Don't ask"); await p.locator(".sheet button.primary").click(); await p.waitForTimeout(250);
  await tabTo(p, "queue");
  ok(/^Expected or surprise\?/.test((await p.locator("#queueList .kj-ask").allInnerTexts())[0]), "a kept, asked lens of two tags asks which");
  await fits(p, "two-answers");
  await exact(p, "#queueList", "Surprise");
  ok((await docs(p, "annotations")).some(a => a.tags.surprise === "me") && !(await p.locator("#offerHost .card").count()), "…a surprise is never offered as a rule");
};

const balancesPart = async ctx => {
  const p = await tab(ctx, K + "?mock=reset", "balances"), stands = async () => { await tabTo(p, "today"); return text(p, "#standRows"); }, figure = async () => { await tabTo(p, "today"); return text(p, "#standRows .kj-stand"); };
  await upload(p, file(rows.filter(r => r.posted <= dates[10]))); await upload(p, file(rows.filter(r => r.posted >= dates[20])));
  const end = Math.round(rows.at(-1).balance / 100);
  ok(num(await figure()) === end && /As of .*from the bank/.test(await stands()), "Today says where the account stands, and as of when: " + (await stands()).replace(/\n/g, " | "));
  const lines = (await docs(p, "lines")).length;
  ok(num(await text(p, "#count")) === lines + 1, "a gap is one thing in the queue");
  await tabTo(p, "queue"); while (!(await p.locator("#queueList", { hasText: "unexplained" }).count())) await p.click("#moreBtn");
  await press(p, "#queueList", "Settle with a note"); await p.fill(".sheet textarea", "An invented reason"); await p.locator(".sheet button.primary").click(); await p.waitForTimeout(250);
  await tabTo(p, "today");
  ok(num(await text(p, "#count")) === lines && !(await p.locator("#breaks .card").count()) && (await docs(p, "lines")).length === lines, "a note settles it, and no line was made up");
  await tabTo(p, "queue"); await p.locator('#queueSeg button[data-q="done"]').click(); await p.waitForTimeout(150);
  ok(/An invented reason/.test(await text(p, "#queueList")), "…it is under Reviewed with its note"); await fits(p, "gap-settled");
  await press(p, "#queueList", "Back to the queue"); await tabTo(p, "today");
  ok(await p.locator("#breaks .card").count() === 1, "…and can go back to the queue");
  await upload(p, file(rows)); await tabTo(p, "today");
  ok(!(await p.locator("#breaks .card").count()) && num(await text(p, "#count")) === rows.length, "the missing days settle it by themselves");
  // An OFX first, taken in the middle of a day with more to come.
  await p.goto(K + "?mock=reset"); await p.waitForTimeout(700);
  const at = rows.findIndex((r, i) => i > 60 && r.posted === rows[i - 1].posted), noon = rows.slice(0, at);
  await upload(p, file(noon, "ofx"));
  ok(num(await figure()) === Math.round(noon.at(-1).balance / 100), "an OFX's closing balance is where the account stands");
  await upload(p, file(rows, "ofx"));
  ok(!(await p.locator("#breaks .card").count()) && num(await figure()) === end, "the rest of that day arrives, and nothing is called unexplained");
  await p.goto(K + "?mock=reset"); await p.waitForTimeout(700);
  // An OFX that gives no balance: the CSV after it can't change its lines, so its own is kept apart.
  const bare = toOfx(rows).replace(/<LEDGERBAL>[\s\S]*<\/LEDGERBAL>\n/, "");
  await upload(p, { name: "x.zip", mimeType: "application/zip", buffer: zip({ [NUMBER + ".ofx"]: bare }) });
  ok(/Not known/.test(await stands()), "with no balance at all it says it does not know");
  await upload(p, file(rows));
  ok(num(await figure()) === end && (await docs(p, "balances")).length === 1 && (await docs(p, "lines")).every(l => l.balance === null), "a CSV after it gives the balance as its own fact, the lines untouched");
};

// A write from somewhere else, such as the connector: whatever page is open is drawn again.
const patchLens = async (p, id, data) => { await tryC(p, (c, [at, d]) => c.save(at, d), [`users/mock-uid/lenses/${id}`, data]); await p.waitForTimeout(250); };
const elsewhere = (p, i) => patchLens(p, "who", { order: 4 + i });
const tagsPart = async ctx => {
  const p = await tab(ctx, K + "?mock=reset" + SEED, "tags"), lens = async id => (await docs(p, "lenses")).find(l => l.id === id), anns = () => docs(p, "annotations");
  const box = s => p.locator(`${s} .kj-new input`).first(), typed = s => box(s).inputValue(), focused = s => box(s).evaluate(n => n === document.activeElement);
  // A lens's tags, looked after under what they come to.
  await patchLens(p, "rhythm", { name: "Rhythm", tags: ["day to day", "recurring", "once off"], state: "retired", asked: false, order: 3 });
  await tabTo(p, "spending"); await lensOf(p, "What"); await p.locator('#viewSpan button[data-span="all"]').click(); await p.waitForTimeout(100);
  const page = await text(p, "#spendingPage"), all = await text(p, "#lensMore"), shows = (await lens("what")).tags.filter(t => !new RegExp(`^${t}$`, "m").test(page));
  ok(!shows.length && /Kept, asked in the queue/.test(await text(p, "#lensHere")), "every tag of the lens shows, one with no lines too, with the lens's state and whether it is asked");
  ok(/^OTHER TAGS\s+[\s\S]*recurring[\s\S]*RETIRED LENSES\s+Rhythm/i.test(all), "a tag in use whose lens is retired is under Other tags, and retired lenses are last");
  await press(p, "#lensMore", "Rhythm"); ok(await p.locator('.sheet input[aria-label="Its name"]').inputValue() === "Rhythm", "…where each still opens its editor"); await p.keyboard.press("Escape");
  await lensOf(p, "Kind"); ok(!(await p.locator("#lensHere button").count()) && /built in/.test(await text(p, "#lensHere")), "Kind is built in: nothing to add or edit");
  await lensOf(p, "What");
  const before = JSON.stringify(await anns());
  await press(p, "#lensHere", "+ Add a tag");
  ok(!(await p.locator(".sheet").count()) && await focused("#lensHere"), "+ Add a tag opens a box there, not an editor");
  await box("#lensHere").fill("pretend fu"); await elsewhere(p, 1);
  ok(await typed("#lensHere") === "pretend fu" && await focused("#lensHere"), "…a redraw leaves what is typed, and the place in it");
  await p.locator('#viewSpan button[data-span="last"]').click(); await lensOf(p, "Expected"); const apart = await p.locator("#lensHere input").count(); await lensOf(p, "What");
  ok(!apart && await typed("#lensHere") === "pretend fu", "…so do another period, and another lens, which has a box of its own");
  await box("#lensHere").fill("Transfer"); await exact(p, "#lensHere", "Add");
  ok(/belongs to Kind/.test(await text(p, "#lensHere")) && await typed("#lensHere") === "Transfer", "…a tag another lens has is refused, and the words stay");
  await box("#lensHere").fill("Pretend Fuel"); await exact(p, "#lensHere", "Add");
  ok((await lens("what")).tags.at(-1) === "pretend fuel" && /No lines[\s\S]*pretend fuel/.test(await text(p, "#lensHere")) && await typed("#lensHere") === "", "…a new one is in the lens there and then, and shows");
  ok(JSON.stringify(await anns()) === before, "…and no line changed");
  await press(p, "#lensHere", "Edit this lens");
  ok(await p.locator('.sheet input[aria-label="Its name"]').inputValue() === "What", "Edit this lens opens the editor on the lens shown");
  await p.fill('.sheet input[aria-label="A new tag"]', "refund"); await exact(p, ".sheet .chips", "car");
  ok(await typed(".sheet") === "refund", "…where tapping a tag leaves what is typed");
  await p.locator(".sheet button.primary").click(); await p.waitForTimeout(200);
  ok(await p.locator(".sheet").count() === 1 && await typed(".sheet") === "refund" && /belongs to Kind/.test(await text(p, ".sheet")), "…and Save says why a typed tag can't be one, rather than dropping it");
  await p.keyboard.press("Escape"); await p.waitForTimeout(150);
  // A tag made on the card of a line.
  await tabTo(p, "queue");
  const cards = p.locator("#queueList .kj-item"), plain = cards.filter({ hasText: "No tag from What yet." }).first();
  await plain.locator("button", { hasText: "+ New tag" }).click(); await p.waitForTimeout(150);
  await box("#queueList").fill("made up tre"); await elsewhere(p, 2);
  ok(await typed("#queueList") === "made up tre" && await focused("#queueList"), "the queue: + New tag opens a box on the card, and a redraw leaves what is typed");
  await tabTo(p, "today"); await tabTo(p, "queue");
  ok(await typed("#queueList") === "made up tre", "…so does looking at another tab");
  await box("#queueList").fill("made up treats"); const n = (await anns()).length; await exact(p, "#queueList", "Add");
  let now = await anns();
  ok((await lens("what")).tags.includes("made up treats") && now.filter(a => a.tags["made up treats"] === "me" && a.status === "reviewed" && a.statusBy === "me").length === 1, "…Add puts it in the lens, tags the line and reviews it");
  ok(/tag it made up treats and mark it reviewed/.test(await text(p, "#offerHost")), "…and the rule is offered, as for any answer");
  await p.locator("#echoHost button", { hasText: "Undo" }).click(); await p.waitForTimeout(250); now = await anns();
  ok(!(await lens("what")).tags.includes("made up treats") && !JSON.stringify(now).includes("made up treats") && now.length <= n, "…Undo takes back both");
  // A tag that already sits beside another of the lens: those lines are settled first, as in the editor.
  const two = (await anns()).filter(a => a.tags.recurring && a.tags.home).length;
  await plain.locator("button", { hasText: "+ New tag" }).click(); await p.waitForTimeout(150);
  await box("#queueList").fill("recurring"); await exact(p, "#queueList", "Add");
  ok(two > 0 && /Settle these first/.test(await text(p, ".sheet")), `a tag already beside another of the lens on ${two} lines asks for those first`);
  await p.keyboard.press("Escape"); await p.waitForTimeout(200);
  ok(await typed("#queueList") === "recurring" && !(await lens("what")).tags.includes("recurring"), "…left unsettled, nothing is saved and the words are still there");
  // The tag sheet: the text he lost.
  await p.locator("#queueList .kj-item").first().locator("button", { hasText: /^(Tag|Something else)…$/ }).click(); await p.waitForTimeout(250);
  await p.fill(".sheet .kj-new input", "typed and kept"); await exact(p, ".sheet .chips", "expected");
  ok(await typed(".sheet") === "typed and kept" && await p.locator('.sheet .chips button[aria-pressed="true"]', { hasText: "expected" }).count() === 1, "PROOF: the tag sheet: type, tap another tag, the text is still there");
  await p.locator(".sheet button.primary").click(); await p.waitForTimeout(250);
  ok((await anns()).some(a => a.tags["typed and kept"] === "me" && a.tags.expected === "me"), "PROOF: …press Done, and both are on the line");
  // The rule sheet.
  await tabTo(p, "rules"); await p.click("#newRuleBtn"); await p.waitForTimeout(250);
  await p.fill('.sheet input[aria-label="The text to look for"]', "PRETEND GROCER"); await exact(p, ".sheet", "Leave it in the queue");
  await p.fill('.sheet input[aria-label="A new tag"]', "from a rule"); await p.waitForTimeout(350);
  ok(!(await p.locator(".sheet button.primary").isDisabled()) && /tag it from a rule/.test(await text(p, ".sheet .kj-say")), "a rule whose only tag is typed and not added can be saved, and says so");
  await exact(p, ".sheet .chips", "surprise");
  ok(await typed(".sheet") === "from a rule", "…tapping another tag leaves what is typed");
  await p.locator(".sheet button.primary").click(); await p.waitForTimeout(300);
  ok((await docs(p, "rules")).some(r => r.then.tags.includes("from a rule") && r.then.tags.includes("surprise")), "…and Save adds it");
  // The asked lens with no tags at all.
  await patchLens(p, "what", { tags: [] }); await tabTo(p, "spending"); await lensOf(p, "What");
  ok(/What has no tags yet/.test(await text(p, "#lensHere")) && /not tagged yet/.test(await text(p, "#viewOut")), "Spending says that a lens has no tags yet, beside what waits for one");
  await press(p, "#lensHere", "+ Add the first tag"); await box("#lensHere").fill("the very first"); await exact(p, "#lensHere", "Add");
  ok(same((await lens("what")).tags, ["the very first"]) && /the very first[\s\S]*\nEdit this lens/.test(await text(p, "#lensHere")) && !/no tags yet/.test(await text(p, "#lensHere")), "…and takes the first there");
  await patchLens(p, "what", { tags: [] });
  await tabTo(p, "queue"); await cards.first().locator("button", { hasText: "Name what this is" }).click(); await p.waitForTimeout(150);
  await cards.first().locator(".kj-new input").fill("first of many"); await p.keyboard.press("Enter"); await p.waitForTimeout(250);
  ok(same((await lens("what")).tags, ["first of many"]) && (await anns()).some(a => a.tags["first of many"] === "me" && a.status === "reviewed"), "an empty lens: Name what this is gives it its first tag, on the line and reviewed");
  ok(/first of many/.test(await text(p, "#offerHost")) && await p.locator("#queueList button", { hasText: "+ New tag" }).count() > 0, "…the rule is offered, and the next card has + New tag");
};

// Every figure on Spending worked out again here, from what is stored, in rand alone or in pounds alone.
const spendingPart = async ctx => {
  const p = await tab(ctx, K + "?mock=reset" + SEED, "spending"), W = t => t.replace(/[\s\u00a0]+/g, " ").trim(), whole = (c, sign = "R ") => sign + String(Math.floor((Math.abs(c) + 50) / 100)).replace(/\B(?=(\d{3})+$)/g, " ");
  const today = async () => W(await text(p, "#monthRow .kj-stand")), head = async () => W(await text(p, "#spendFig")), last = new Date(now.getFullYear(), now.getMonth() - 1, 1), lastMonth = `${last.getFullYear()}-${String(last.getMonth() + 1).padStart(2, "0")}`;
  const list = async (code = "ZAR") => p.locator(`.kj-view[data-currency="${code}"] li`).evaluateAll(ls => ls.map(l => ({ tag: l.querySelector(".top span").textContent, sum: (l.querySelector(".top b") || {}).textContent || "", bar: l.querySelector(".track i") ? parseFloat(l.querySelector(".track i").style.width) : null, n: Number(l.querySelector(".note").textContent.match(/^\d+/)[0]) })));
  const period = async s => { await p.locator(`#viewSpan button[data-span="${s}"]`).click(); await p.waitForTimeout(120); };
  // The seed's newest day can fall in a month gone by: one line is put in this month and one in the last, as an upload would.
  const accs = await docs(p, "accounts"), rand = accs.find(a => a.currency === "ZAR").id, put = (id, l) => tryC(p, (c, [at, d]) => c.save(at, d), [`users/mock-uid/lines/${id}`, { account: rand, posted: l.posted, bought: null, cents: l.cents, balance: null, desc: "INVENTED " + id, merchant: "INVENTED " + id, card: null, seq: 90, n: 0, upload: "none" }]);
  await put("now1", { posted: today1, cents: -123400 }); await put("now2", { posted: today1, cents: 5600 }); await put("old1", { posted: lastMonth + "-03", cents: -98700 }); await put("half", { posted: today1, cents: -777700 });
  const ann = (id, tags) => tryC(p, (c, [at, d]) => c.save(at, d), [`users/mock-uid/annotations/${id}`, { of: "line", tags, not: [], note: "", status: "reviewed", statusBy: "me", links: [], expected: null }]);
  await ann("now1", { groceries: "me" }); await ann("now2", { refund: "me" }); await ann("half", { transfer: "me" }); await p.waitForTimeout(250);
  const anns = new Map((await docs(p, "annotations")).map(a => [a.id, a])), what = (await docs(p, "lenses")).find(l => l.id === "what"), code = new Map(accs.map(a => [a.id, a.currency]));
  const own = (await docs(p, "lines")).filter(l => code.get(l.account) === "ZAR"), tagsOf = l => (anns.get(l.id) || { tags: {} }).tags, kind = l => ["transfer", "refund", "income", "spending"].find(k => tagsOf(l)[k] && tagsOf(l)[k] !== "guess") || (l.cents < 0 ? "spending" : "income"), sum = ls => ls.reduce((n, l) => n + l.cents, 0);
  const of = { this: own.filter(l => l.posted.startsWith(today1.slice(0, 7))), last: own.filter(l => l.posted.startsWith(lastMonth)), all: own }, out = ls => -sum(ls.filter(l => ["spending", "refund"].includes(kind(l))));
  // The bar, and Today's one line.
  ok(same(await p.locator("#tabs button").allInnerTexts(), ["Today", "Queue", "Spending", "Rules"]), "the tabs: Today, Queue, Spending, Rules");
  ok(!/view by|edit tags/i.test(await text(p, "#todayPage")) && !(await p.locator("#todayPage #viewLens, #todayPage #viewSpan, #todayPage #viewOut").count()), "Today has no View by and no Edit tags");
  ok((await today()).endsWith(whole(out(of.this))), "PROOF: Today's one line is this month's total out, refunds off and transfers left out: " + await today());
  const said = await today(); await tabTo(p, "spending"); await period("last"); await tabTo(p, "today"); await p.click("#monthRow button"); await p.waitForTimeout(150);
  ok(await p.locator("#spendingPage").isVisible() && await p.locator('#viewSpan [data-span="this"][aria-pressed="true"]').count() === 1 && await head() === said, "…it opens Spending on this month, whatever was looked at before, and the two agree: " + await head());
  const top = await p.evaluate(() => ["spendFig", "viewSpan", "viewLens", "viewOut", "lensHere", "lensMore"].map(id => document.getElementById(id).getBoundingClientRect().top));
  ok(top.every((y, i) => !i || y >= top[i - 1]), "the total, the period, the lens, its tags, looking after them, then the rest");
  const chips = (await p.locator("#viewLens button").allInnerTexts()).map(W);
  ok(same(chips, ["What", "Kind", "Expected on trial", "Rhythm on trial", "Who on trial", "+ New lens"]), "a chip for each lens, kept first, Kind among them, those on trial marked: " + chips.join(", "));
  // Each period, tag by tag.
  for (const s of ["this", "last", "all"]){
    await period(s);
    const got = await list(), spent = of[s].filter(l => kind(l) === "spending"), held = l => what.tags.find(t => tagsOf(l)[t]) || "not tagged yet", want = [...what.tags, "not tagged yet"].map(tag => ({ tag, ls: spent.filter(l => held(l) === tag) })).filter(x => x.ls.length);
    ok(got.length === want.length && want.every(({ tag, ls }) => got.some(g => g.tag === tag && W(g.sum) === whole(sum(ls)) && g.n === ls.length)), `${s}: each tag's total and lines are right: ${got.map(g => `${g.tag} ${W(g.sum)}`).join(", ")}`);
    const tagged = got.filter(g => g.tag !== "not tagged yet"), most = Math.max(...got.map(g => num(g.sum)));
    ok(got.every((g, i) => i === got.length - 1 || g.tag !== "not tagged yet") && tagged.every((g, i) => !i || num(tagged[i - 1].sum) >= num(g.sum)) && got.every(g => Math.abs(g.bar - num(g.sum) / most * 100) < 1), "…largest first, not tagged yet last, each bar in proportion");
    ok((await head()).endsWith(whole(out(of[s]))) && (s === "last" || new RegExp(`With ${whole(sum(of[s].filter(l => kind(l) === "refund")))} refunded, ${whole(out(of[s]))} went out`).test(W(await p.locator("#viewOut .kj-spent").last().innerText()))), "…the total beside the heading is Out, and what refunds took off is said: " + await head());
  }
  // A tag's lines.
  const want = of.this.filter(l => kind(l) === "spending" && tagsOf(l).groceries); await period("this");
  await p.locator('.kj-view[data-currency="ZAR"] button', { hasText: "groceries" }).click(); await p.waitForTimeout(200);
  while (await p.locator("#taggedMore").isVisible()) await p.click("#taggedMore");
  ok(await text(p, "#taggedName") === "groceries" && await p.locator("#taggedList li").count() === want.length && new RegExp(`What, this month\\. ${whole(sum(want))} in ${want.length} line`).test(W(await text(p, "#taggedSay"))), "PROOF: a tag opens its lines for the period and no others: " + await text(p, "#taggedSay"));
  await p.locator("#taggedList .kj-open", { hasText: "INVENTED now1" }).click(); await p.waitForTimeout(200);
  ok(await p.locator("#itemPage").isVisible(), "…each opens its line"); await p.click("#itemBack"); await p.waitForTimeout(200);
  ok(await p.locator("#taggedPage").isVisible(), "…and Back comes back to the list"); await p.click("#taggedBack"); await p.waitForTimeout(200);
  ok(await p.locator("#spendingPage").isVisible(), "…then to Spending");
  // What waits for a tag.
  await period("all"); await p.locator("#viewOut .none button").last().click(); await p.waitForTimeout(200);
  ok(await p.locator("#queuePage").isVisible() && await p.locator('#queueSeg [data-q="new"][aria-pressed="true"]').count() === 1, "not tagged yet opens the queue");
  await tabTo(p, "spending"); await period("last"); const loose = of.last.filter(l => kind(l) === "spending" && !what.tags.some(t => tagsOf(l)[t]));
  for (const l of loose) await tryC(p, (c, [at, d]) => c.save(at, d), [`users/mock-uid/annotations/${l.id}`, { ...(anns.get(l.id) || { of: "line", tags: {}, not: [], note: "", links: [], expected: null }), status: "reviewed", statusBy: "me" }].map((x, i) => i ? (({ id, ...rest }) => rest)(x) : x));
  await p.waitForTimeout(250); await p.locator('.kj-view[data-currency="ZAR"] .none button').click(); await p.waitForTimeout(200);
  ok(loose.length > 0 && await p.locator('#queueSeg [data-q="done"][aria-pressed="true"]').count() === 1 && await p.locator("#queueList .kj-item").count() > 0, "…on Reviewed when each of them has been looked at, since To review has none of them");
  // Kind: the engine's totals leave a transfer out, so it has lines and no figure.
  await tabTo(p, "spending"); await lensOf(p, "Kind"); await period("this");
  const kinds = Object.fromEntries((await list()).map(g => [g.tag, g])), k = t => of.this.filter(l => kind(l) === t);
  ok(W(kinds.spending.sum) === whole(sum(k("spending"))) && W(kinds.refund.sum) === whole(sum(k("refund"))) && kinds.refund.n === k("refund").length && (!k("income").length || W(kinds.income.sum) === whole(sum(k("income")))) && kinds.transfer.sum === "" && kinds.transfer.n === k("transfer").length, "Kind: spending, income and refunds each with a total, a transfer with its lines and none: " + Object.values(kinds).map(g => `${g.tag} ${W(g.sum)} (${g.n})`).join(", "));
  await p.locator('.kj-view[data-currency="ZAR"] button', { hasText: "transfer" }).click(); await p.waitForTimeout(200);
  ok(await p.locator("#taggedList li").count() === k("transfer").length, "…and it opens those lines");
};

const screensPart = big => async ctx => {
  const p = await tab(ctx, K + "?mock=reset" + SEED, big ? "large" : "screens"), n = big ? "large-" : "";
  if (big){ await p.setViewportSize({ width: 360, height: 640 }); await p.addStyleTag({ content: "html{font-size:150%}" }); await p.waitForTimeout(150); }
  await fits(p, n + "today"); await p.locator("#monthRow").scrollIntoViewIfNeeded(); await shot(p, `kjg2-${n}today-month`);
  await p.click("#monthRow button"); await p.locator('#viewSpan button[data-span="all"]').click(); await p.waitForTimeout(150); await fits(p, n + "spending");
  await p.locator("#lensHere").scrollIntoViewIfNeeded(); await fits(p, n + "spending-tags");
  await press(p, "#lensHere", "+ Add a tag"); await fits(p, n + "spending-box");
  await press(p, "#lensHere", "Edit this lens"); await fits(p, n + "lens-sheet"); await p.keyboard.press("Escape");
  await lensOf(p, "Kind"); await fits(p, n + "spending-kind"); await lensOf(p, "What");
  await press(p, "#viewOut", "groceries"); await fits(p, n + "tagged"); await p.click("#taggedBack"); await p.waitForTimeout(150);
  await tabTo(p, "queue"); await fits(p, n + "queue");
  await press(p, "#queueList", "+ New tag"); await fits(p, n + "queue-box");
  await patchLens(p, "what", { tags: [] }); await fits(p, n + "queue-name-it"); await patchLens(p, "what", { tags: ["groceries", "eating out", "car", "home", "health"] });
  await p.locator("#queueList .kj-item", { hasText: "PRETEND GROCER" }).first().locator(".kj-open").click(); await p.waitForTimeout(200);
  ok(/Who \(on trial\)[\s\S]*a guess/.test(await text(p, "#itemBody")), n + "one item groups its tags by lens and says who gave each"); await fits(p, n + "item");
  await p.click("#itemBack"); await p.waitForTimeout(200);
  const other = p.locator("#queueList .kj-item").filter({ hasNotText: "PRETEND GROCER" }).first();
  await other.locator("button").filter({ hasText: /…$/ }).click(); await p.waitForTimeout(250);
  await p.fill(".sheet .kj-new input", "odds and ends"); await p.locator(".sheet button.primary").click(); await p.waitForTimeout(250); await fits(p, n + "offer");
  await press(p, "#offerHost", "Change it"); await press(p, ".sheet", "More conditions"); await fits(p, n + "rule-sheet");
  await p.locator(".sheet button.primary").scrollIntoViewIfNeeded(); await shot(p, `kjg2-${n}rule-sheet-end`); await p.keyboard.press("Escape");
  await tabTo(p, "rules"); await fits(p, n + "rules");
};

await Promise.all([rulesPart, lensesPart, balancesPart, spendingPart, tagsPart, screensPart(false), screensPart(true)].map(inBrowser));
srv.close();
summary();
