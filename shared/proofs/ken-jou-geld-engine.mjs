// Ken Jou Geld, Session 2 (ken-jou-geld/PLAN.md): rules, lenses, the queue's question and balances,
// on invented statements made here. Four parts, side by side, each in a browser of its own:
//   rules     a hand tag becomes a rule, runs over history and on the next upload, and cleans up
//             after itself when changed or deleted; a decision by hand outlives every run
//   lenses    a new lens asks for clashes to be settled first; View by adds up; the queue asks
//   balances  where the account stands; a gap is a queue item, settled by a note or by the missing days;
//             an OFX taken at midday, then a CSV, invents no gap
//   screens   every new screen and sheet on the committed seed, at normal and large text
//
//   node shared/proofs/ken-jou-geld-engine.mjs
import { ok, summary, serve, browser, tab, text, store, shot, hold } from "./h.mjs";
import { NUMBER, invent, toCsv, toOfx, zip } from "../../ken-jou-geld/tools/invent.mjs";

const now = new Date(), today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
const rows = invent({ end: today }), dates = [...new Set(rows.map(r => r.posted))];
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
  const p = await tab(ctx, K + "?mock=reset" + SEED, "lenses"), spent = async () => { await p.locator('#viewSpan button[data-span="all"]').click(); await p.waitForTimeout(100);
    return { sum: (await p.locator('.kj-view[data-currency="ZAR"] .top b').allInnerTexts()).map(num).reduce((a, b) => a + b, 0), total: num((await p.locator("#viewOut .kj-spent").last().innerText()).split(" spent")[0]), n: await p.locator('.kj-view[data-currency="ZAR"] li').count(), say: await text(p, "#viewOut") }; };
  let v = await spent();
  ok(v.n > 3 && Math.abs(v.sum - v.total) <= v.n && /none yet/.test(v.say), `View by What adds up, with none yet for the rest: ${v.total}`);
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
  await tabTo(p, "today"); await p.click("#lensesBtn"); await p.waitForTimeout(200); await p.click("#newLensBtn"); await p.waitForTimeout(250);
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
  await press(p, "#lensRows", "Mixed"); await exact(p, ".sheet", "Retired"); await p.locator(".sheet button.primary").click(); await p.waitForTimeout(250);
  ok(JSON.stringify(await docs(p, "annotations")) === before && /Retired/i.test(await text(p, "#lensRows")), "retiring a lens changes no line");
  // A starting lens, kept and asked: two tags, two answers.
  await press(p, "#lensRows", "Expected"); await exact(p, ".sheet", "Kept"); await exact(p, ".sheet", "Ask for its tag"); await p.locator(".sheet button.primary").click(); await p.waitForTimeout(250);
  await press(p, "#lensRows", "What"); await exact(p, ".sheet", "Don't ask"); await p.locator(".sheet button.primary").click(); await p.waitForTimeout(250);
  await tabTo(p, "queue");
  ok(/^Expected or surprise\?/.test((await p.locator("#queueList .kj-ask").allInnerTexts())[0]), "a kept, asked lens of two tags asks which");
  await fits(p, "two-answers");
  await exact(p, "#queueList", "Surprise");
  ok((await docs(p, "annotations")).some(a => a.tags.surprise === "me") && !(await p.locator("#offerHost .card").count()), "…a surprise is never offered as a rule");
};

const balancesPart = async ctx => {
  const p = await tab(ctx, K + "?mock=reset", "balances"), stands = async () => { await tabTo(p, "today"); return text(p, "#standRows"); };
  await upload(p, file(rows.filter(r => r.posted <= dates[10]))); await upload(p, file(rows.filter(r => r.posted >= dates[20])));
  const end = Math.round(rows.at(-1).balance / 100);
  ok(num((await stands()).split("\n").at(-1)) === end && /As of .*from the bank/.test(await stands()), "Today says where the account stands, and as of when: " + (await stands()).replace(/\n/g, " | "));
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
  ok(num((await stands()).split("\n").at(-1)) === Math.round(noon.at(-1).balance / 100), "an OFX's closing balance is where the account stands");
  await upload(p, file(rows, "ofx"));
  ok(!(await p.locator("#breaks .card").count()) && num((await stands()).split("\n").at(-1)) === end, "the rest of that day arrives, and nothing is called unexplained");
  await p.goto(K + "?mock=reset"); await p.waitForTimeout(700);
  // An OFX that gives no balance: the CSV after it can't change its lines, so its own is kept apart.
  const bare = toOfx(rows).replace(/<LEDGERBAL>[\s\S]*<\/LEDGERBAL>\n/, "");
  await upload(p, { name: "x.zip", mimeType: "application/zip", buffer: zip({ [NUMBER + ".ofx"]: bare }) });
  ok(/Not known/.test(await stands()), "with no balance at all it says it does not know");
  await upload(p, file(rows));
  ok(num((await stands()).split("\n").at(-1)) === end && (await docs(p, "balances")).length === 1 && (await docs(p, "lines")).every(l => l.balance === null), "a CSV after it gives the balance as its own fact, the lines untouched");
};

const screensPart = big => async ctx => {
  const p = await tab(ctx, K + "?mock=reset" + SEED, big ? "large" : "screens"), n = big ? "large-" : "";
  if (big){ await p.setViewportSize({ width: 360, height: 640 }); await p.addStyleTag({ content: "html{font-size:150%}" }); await p.waitForTimeout(150); }
  await p.locator('#viewSpan button[data-span="all"]').click(); await fits(p, n + "today");
  await p.locator("#viewOut").scrollIntoViewIfNeeded(); await fits(p, n + "view-by");
  await p.click("#lensesBtn"); await p.waitForTimeout(200); await fits(p, n + "lenses");
  await press(p, "#lensRows", "What"); await fits(p, n + "lens-sheet"); await p.keyboard.press("Escape");
  await tabTo(p, "queue"); await fits(p, n + "queue");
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

await Promise.all([rulesPart, lensesPart, balancesPart, screensPart(false), screensPart(true)].map(inBrowser));
srv.close();
summary();
