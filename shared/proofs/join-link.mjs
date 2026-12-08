// Issue #4: two kinds of link. A join link (…/<app>/?join) never expires and connects nobody; a
// connect link (?i=<code>) whose code is dead falls through to joining.
//   Jo opens Rack It's join link signed out: "Join Rack It", its line, Sign in with Google. Signed
//   in, the app just opens. Lee's connect link has expired: "This code has expired", not connected
//   to anyone, Sign in or Continue. A code that never existed reads the same. In Sessions Loyalty a
//   join link (or a dead code) makes the member's card at once; staff get none. Family Tree ignores
//   ?join and keeps its plain expired card. The join is never read again on an ordinary open, nor
//   by another app. Invite to this app shows the join link as a QR and a poster that prints.
//
//   node shared/proofs/join-link.mjs           (SHOTS=<dir> for the screenshots)
import path from "node:path";
import { ok, summary, serve, browser, tab, C, text, store, account, accountItems, shot, SHOTS } from "./h.mjs";
const srv = await serve();
const { b, ctx } = await browser();
const R = srv.base + "/rack-it/", L = srv.base + "/sessions-loyalty/", F = srv.base + "/family-tree/";
const wait = (p, ms = 700) => p.waitForTimeout(ms);
const ov = p => text(p, ".cn-ov");
const press = async (p, label) => { await p.locator(".cn-ov button", { hasText: label }).first().click(); await wait(p, 600); };
const flag = p => p.evaluate(() => localStorage.getItem("connect.join"));
const cardOf = async (p, uid) => !!(await store(p))["sidequests/sessions-loyalty/cards/" + uid];
const clean = p => { const u = new URL(p.url()); return !u.search.includes("join") && !u.search.includes("i=") && u.search.startsWith("?mock"); };

const owner = await tab(ctx, R + "?mock=reset", "owner");
await wait(owner, 600);
// A code that was real once and has expired, as connect-scan.mjs plants it.
await owner.evaluate(() => {
  const s = JSON.parse(localStorage.getItem("cloud-memory"));
  s.docs["invites/ANNOLDCODE01"] = { uid: "mock-ann", name: "Ann", expires: Date.now() - 3600e3 };
  localStorage.setItem("cloud-memory", JSON.stringify(s));
});

// ---- a join link, signed out ----
const jo = await tab(ctx, R + "?mock&as=jo&signedout&join", "jo");
await wait(jo, 600);
ok(/Join Rack It/.test(await ov(jo)) && /Sign in with Google/.test(await ov(jo)), "join link signed out: Join Rack It, Sign in with Google: " + (await ov(jo)).replace(/\s+/g, " "));
ok(/Handicapped pool scoring/.test(await ov(jo)), "…with the app's line from its manifest");
ok(await jo.locator(".cn-ov .cn-icon").isVisible(), "…and its icon");
ok(clean(jo), "…?join is out of the address bar, ?mock kept: " + jo.url());
ok(await flag(jo) === null, "…and nothing is kept while the card is up");
await shot(jo, "join-signed-out-rack-it");
await press(jo, "Sign in with Google");
ok(!(await jo.locator(".cn-ov").count()), "signing in on the card closes it");
ok(await C(jo, c => !!c.user), "…Jo is signed in, in Rack It");
ok(await flag(jo) === null, "…and the join is spent");
ok(!Object.keys(await store(owner)).some(k => k.startsWith("friendships/") && k.includes("mock-jo")), "…connected to nobody");

// ---- a join link, signed in ----
const jo2 = await tab(ctx, R + "?mock&as=jo&join", "jo2");
ok(!(await jo2.locator(".cn-ov").count()), "join link signed in: no card, the app just opens");
ok(clean(jo2) && await flag(jo2) === null, "…the address is clean and nothing is kept");

// ---- an expired connect link falls through to joining ----
const lee = await tab(ctx, R + "?mock&as=lee&signedout&i=ANNOLDCODE01", "lee");
await wait(lee, 600);
ok(/This code has expired/.test(await ov(lee)) && /not connected to anyone/.test(await ov(lee)) && /still use Rack It/.test(await ov(lee)),
  "expired link signed out: expired, not connected, still use Rack It: " + (await ov(lee)).replace(/\s+/g, " "));
ok(/Sign in with Google/.test(await ov(lee)) && /Not now/.test(await ov(lee)), "…with Sign in with Google and Not now");
await shot(lee, "expired-signed-out-rack-it");
await press(lee, "Sign in with Google");
ok(!(await lee.locator(".cn-ov").count()) && await C(lee, c => !!c.user), "…signing in opens the app");
ok(!(await store(owner))["friendships/mock-ann_mock-lee"], "…and Lee isn't connected to Ann");
const lee2 = await tab(ctx, R + "?mock&as=lee&i=ANNOLDCODE01", "lee2");
await wait(lee2, 600);
ok(/This code has expired/.test(await ov(lee2)) && await lee2.locator(".cn-ov button", { hasText: "Continue" }).isVisible()
  && !/Sign in/.test(await ov(lee2)), "expired link signed in: the same words and Continue");
await shot(lee2, "expired-signed-in-rack-it");
await press(lee2, "Continue");
ok(!(await lee2.locator(".cn-ov").count()), "…Continue opens the app");
// A code that never existed.
const lee3 = await tab(ctx, R + "?mock&as=lee&i=NOSUCHCODE99", "lee3");
await wait(lee3, 600);
ok(/This code has expired/.test(await ov(lee3)) && /Continue/.test(await ov(lee3)), "a code that never existed: the same card");
await press(lee3, "Continue");

// ---- Sessions Loyalty: a join link makes the card ----
const kim = await tab(ctx, L + "?mock&as=kim&join", "kim");
await wait(kim, 1200);
ok(await cardOf(owner, "mock-kim"), "Sessions join link signed in: Kim's card is made at once");
ok(/Member since/.test(await text(kim, "#main")) && !(await kim.locator(".cn-ov").count()), "…and she lands on it, no card in the way");
const pam = await tab(ctx, L + "?mock&as=pam&signedout&join", "pam");
await wait(pam, 600);
ok(/Join Sessions Loyalty/.test(await ov(pam)) && /pool club/.test(await ov(pam)), "Sessions join link signed out: Join Sessions Loyalty, its line");
await shot(pam, "join-signed-out-sessions");
await press(pam, "Sign in with Google");
await wait(pam, 900);
ok(await cardOf(owner, "mock-pam") && /Member since/.test(await text(pam, "#main")), "…signing in makes Pam's card");
// A dead code in Sessions joins too.
const meg = await tab(ctx, L + "?mock&as=meg&i=ANNOLDCODE01", "meg");
await wait(meg, 600);
ok(/This code has expired/.test(await ov(meg)) && /still use Sessions Loyalty/.test(await ov(meg)), "Sessions expired link: still use Sessions Loyalty");
await shot(meg, "expired-signed-in-sessions");
await press(meg, "Continue");
await wait(meg, 900);
ok(await cardOf(owner, "mock-meg"), "…Continue makes Meg's card");
// Staff arriving by a join link get no card, as from a QR.
await owner.evaluate(() => {
  const s = JSON.parse(localStorage.getItem("cloud-memory"));
  s.docs["sidequests/sessions-loyalty/staff/mock-sam"] = { uid: "mock-sam", name: "Sam", addedAt: Date.now(), by: "mock-uid" };
  localStorage.setItem("cloud-memory", JSON.stringify(s));
});
const sam = await tab(ctx, L + "?mock&as=sam&join", "sam");
await wait(sam, 1200);
ok(!(await cardOf(owner, "mock-sam")) && /Scan a member's QR/.test(await text(sam, "#main")), "staff by a join link: the staff side, no card made");
const boss = await tab(ctx, L + "?mock&join", "boss");
await wait(boss, 1200);
ok(!(await cardOf(owner, "mock-uid")), "…nor for the owner");

// ---- the join is not read again ----
const pat = await tab(ctx, L + "?mock&as=pat&signedout&join", "pat");
await wait(pat, 600);
await press(pat, "Not now");
await pat.goto(L + "?mock&as=pat&signedout"); await wait(pat, 700);
ok(!(await pat.locator(".cn-ov").count()) && /Sign in with Google/.test(await text(pat, "#main")), "Sessions opened signed out: no join card, the app's own sign-in (0.6.0: it said Opening… before)");
await pat.locator("#main button", { hasText: "Sign in with Google" }).first().click(); await wait(pat, 1200);
ok(!(await cardOf(owner, "mock-pat")) && /Not a member yet/.test(await text(pat, "#main")), "Not now, then an ordinary open and sign-in: no card, Join is offered");
// Kept through the sign-in redirect: the join comes back once, then never again.
// (The card's Sign in with Google keeps it; Google brings them back signed in, to a fresh load.)
const rae = await tab(ctx, L + "?mock&as=rae&signedout", "rae");
await C(rae, c => c.signIn()); await wait(rae, 600);
ok(!(await cardOf(owner, "mock-rae")), "Rae signs in without a join: no card");
await rae.evaluate(() => localStorage.setItem("connect.join", JSON.stringify({ path: location.pathname, at: Date.now() })));
await rae.reload(); await wait(rae, 1200);
ok(await cardOf(owner, "mock-rae"), "back from the sign-in redirect, the kept join makes Rae's card");
ok(await flag(rae) === null, "…and it's spent");
// A join kept by another app (Photo Coach has no handleInvite) isn't read by this one.
const quin = await tab(ctx, srv.base + "/photo-coach/?mock&as=quin&join", "quin");
ok(/photo-coach/.test(await flag(quin) || ""), "Photo Coach keeps its own join");
await quin.goto(L + "?mock&as=quin"); await wait(quin, 1200);
ok(!(await cardOf(owner, "mock-quin")) && /Not a member yet/.test(await text(quin, "#main")), "…and Sessions Loyalty doesn't take it as its own");
ok(await flag(quin) === null, "…and drops it");
// A stale join, over an hour old, is ignored.
await quin.evaluate(() => localStorage.setItem("connect.join", JSON.stringify({ path: location.pathname, at: Date.now() - 2 * 3600e3 })));
await quin.reload(); await wait(quin, 1200);
ok(!(await cardOf(owner, "mock-quin")), "a join over an hour old makes no card");

// ---- Family Tree ignores ?join ----
const ned = await tab(ctx, F + "?mock&as=ned&join", "ned");
await wait(ned, 600);
ok(!(await ned.locator(".cn-ov").count()) && clean(ned) && await flag(ned) === null, "Family Tree: ?join shows no card and is dropped");
ok(/Ask a family member/.test(await text(ned, "body")), "…the app's own newcomer screen shows");
const ned2 = await tab(ctx, F + "?mock&as=ned&i=ANNOLDCODE01", "ned2");
await wait(ned2, 600);
ok(/This QR has expired/.test(await ov(ned2)) && !/still use/.test(await ov(ned2)), "Family Tree: a dead code keeps the plain expired card");
await press(ned2, "OK");
const ftOwner = await tab(ctx, F + "?mock", "ft-owner");
const ftItems = await accountItems(ftOwner);
ok(ftItems.includes("My QR") && !ftItems.includes("Invite to this app"), "Family Tree's sheet has no Invite to this app: " + ftItems.join(", "));

// ---- Invite to this app ----
for (const app of ["rack-it", "sessions-loyalty", "zombie-dice", "bloc-11", "around-the-clock", "photo-coach"]){
  const p = app === "rack-it" ? owner : await tab(ctx, srv.base + `/${app}/?mock&as=vic`, "vic-" + app);
  ok((await accountItems(p)).includes("Invite to this app"), `${app}: Invite to this app in the account sheet`);
  if (p !== owner) await p.close();
}
await account(owner, "Invite to this app"); await wait(owner, 500);
const link = await owner.locator(".cn-ov").getAttribute("data-link");
ok(/\/rack-it\/\?mock&join$/.test(link || ""), "Rack It's join link: " + link);
ok(/Rack It/.test(await ov(owner)) && /Handicapped/.test(await ov(owner)) && /never expires/.test(await ov(owner)), "…named, its line, never expires");
ok(await owner.locator(".cn-ov .cn-qr svg path").count() === 1 && await owner.locator(".cn-ov .cn-qr.cn-look").count() === 1, "…the QR in the app's look");
const small = await owner.locator(".cn-ov button:visible").evaluateAll(bs => bs.filter(b => b.getBoundingClientRect().height < 60).map(b => b.textContent));
ok(!small.length, "…every button 60px or more: " + small.join(", "));
await shot(owner, "invite-rack-it");
await press(owner, "Print a poster");
const paper = await text(owner, ".cn-print .cn-paper");
ok(/Rack It/.test(paper) && paper.includes(link) && await owner.locator(".cn-paper .cn-qr svg").count() === 1, "the poster: name, QR and the address in words");
ok((await owner.locator(".cn-print button", { hasText: "Print" }).boundingBox()).height >= 76, "…Print is the 76px button");
await shot(owner, "poster-rack-it");
await owner.emulateMedia({ media: "print" });
const printed = await owner.evaluate(() => [...document.body.children].filter(e => getComputedStyle(e).display !== "none").map(e => e.className));
ok(printed.length === 1 && /cn-print/.test(printed[0]) && !(await owner.locator(".cn-print .cn-noprint").first().isVisible()), "printing shows the poster alone: " + printed.join(" | "));
const bg = await owner.evaluate(() => [getComputedStyle(document.documentElement).backgroundColor, getComputedStyle(document.body).backgroundColor]);
ok(bg.every(c => c === "rgb(255, 255, 255)"), "…on a white page: " + bg.join(", "));
await owner.screenshot({ path: path.join(SHOTS, "poster-rack-it-print.png"), fullPage: true });
await owner.emulateMedia({ media: "screen" });
// The print rules belong to an open poster: with it put away, printing the app prints the app.
await press(owner, "Back");
await owner.emulateMedia({ media: "print" });
const plain = await owner.evaluate(() => [...document.body.children].filter(e => !e.classList.contains("cn-ov") && getComputedStyle(e).display !== "none").length);
ok(plain > 0, "with the poster put away, printing still shows the app");
await owner.emulateMedia({ media: "screen" });
// Following it: a newcomer lands in the app, joined.
const una = await tab(ctx, link.replace("?mock&join", "?mock&as=una&join"), "una");
await wait(una, 600);
ok(!(await una.locator(".cn-ov").count()) && clean(una), "the join link opens Rack It for Una");

// Sessions Loyalty's, as a member.
await account(kim, "Invite to this app"); await wait(kim, 500);
ok(/Sessions Loyalty/.test(await ov(kim)) && /pool club/.test(await ov(kim)), "Sessions: a member's Invite to this app");
await shot(kim, "invite-sessions");
await press(kim, "Print a poster");
await shot(kim, "poster-sessions");

summary();
await b.close(); srv.close();
