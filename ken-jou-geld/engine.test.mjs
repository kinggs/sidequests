// Tests for ken-jou-geld/engine.js. Run from the repo root:  node --test
//
// Everything here is invented: no real merchant, amount or statement. Expected numbers are worked by
// hand, not computed with the code under test.

import assert from "node:assert/strict";
import { test } from "node:test";
import * as E from "./engine.js";

const line = (id, over = {}) => ({ id, account: "a1", posted: "2031-05-14", cents: -1000, desc: "Moonbeam  Bakery 77",
  n: 1, shape: "other", merchant: "", card: "", bought: null, balance: null, bankId: "", currency: "ZAR", ...over });
const email = (id, over = {}) => ({ id, gmailId: "g" + id, from: "bills@lantern.example", subject: "Your May bill", date: "2031-05-14", cents: 5000, ...over });
const ann = (over = {}) => ({ ...E.blank(), ...over });
const rule = (id, when, then, over = {}) => ({ id, name: id, on: "line", when, then, enabled: true, order: 1, ...over });
const annOf = (map = {}) => id => map[id];
// Freezes all the way down, so a change to anything passed in throws.
const freeze = o => { if (o && typeof o === "object"){ Object.values(o).forEach(freeze); Object.freeze(o); } return o; };
const who = { id: "who", tags: ["me-only", "shared"], state: "trial" };
const what = { id: "what", tags: ["bread", "fuel", "fun"], state: "kept" };
const lenses = [what, who];
const moon = { desc: { has: "moonbeam" } };

// ---- tags and lenses ----

test("any number of tags, but one from a lens; setting one replaces the other", () => {
  let a = E.addTag(E.addTag(E.addTag(E.blank(), "away", lenses), "bread", lenses), "shared", lenses);
  a = E.addTag(a, "fuel", lenses);
  assert.deepEqual(a.tags, { away: "me", shared: "me", fuel: "me" });
  assert.deepEqual(E.addTag(E.addTag(E.blank(), "transfer"), "refund").tags, { refund: "me" });
});

test("precedence, the same tag: me beats a rule, a rule beats a guess", () => {
  const set = (held, by) => E.setTag(ann({ tags: { bread: held } }), "bread", by, lenses).tags.bread;
  assert.equal(set("guess", "rule:r"), "rule:r");
  assert.equal(set("guess", "me"), "me");
  assert.equal(set("rule:r", "me"), "me");
  assert.equal(set("rule:r", "guess"), "rule:r");
  assert.equal(set("me", "rule:r"), "me");
  assert.equal(set("me", "guess"), "me");
  assert.equal(set("rule:q", "rule:r"), "rule:q");
});

test("precedence, two tags of one lens", () => {
  const set = (held, by) => E.setTag(ann({ tags: { bread: held } }), "fuel", by, lenses).tags;
  assert.deepEqual(set("guess", "guess"), { fuel: "guess" });
  assert.deepEqual(set("guess", "rule:r"), { fuel: "rule:r" });
  assert.deepEqual(set("guess", "me"), { fuel: "me" });
  assert.deepEqual(set("rule:q", "guess"), { bread: "rule:q" });
  assert.deepEqual(set("rule:q", "rule:r"), { fuel: "rule:r" });
  assert.deepEqual(set("rule:q", "me"), { fuel: "me" });
  assert.deepEqual(set("me", "guess"), { bread: "me" });
  assert.deepEqual(set("me", "rule:r"), { bread: "me" });
  assert.deepEqual(set("me", "me"), { fuel: "me" });
});

test("a refused tag comes back by hand and no other way", () => {
  const a = E.dropTag(ann({ tags: { bread: "rule:r" } }), "bread");
  assert.deepEqual(a.tags, {}); assert.deepEqual(a.not, ["bread"]);
  assert.deepEqual(E.dropTag(a, "bread").not, ["bread"]);
  assert.deepEqual(E.setTag(a, "bread", "rule:r", lenses), a);
  assert.deepEqual(E.setTag(a, "bread", "guess", lenses), a);
  const back = E.addTag(a, "bread", lenses);
  assert.deepEqual(back.tags, { bread: "me" }); assert.deepEqual(back.not, []);
});

test("a trial lens excludes like a kept one, a retired one doesn't, and kind always does", () => {
  const held = ann({ tags: { bread: "me" } }), as = state => E.addTag(held, "fuel", [{ ...what, state }]).tags;
  assert.deepEqual(as("trial"), { fuel: "me" });
  assert.deepEqual(as("kept"), { fuel: "me" });
  assert.deepEqual(as("retired"), { bread: "me", fuel: "me" });
  assert.deepEqual(E.addTag(ann({ tags: { transfer: "me" } }), "refund", []).tags, { refund: "me" });
});

test("a tag in two lenses must be free in both", () => {
  const two = [what, { id: "x", tags: ["fuel", "car"], state: "kept" }];
  assert.deepEqual(E.setTag(ann({ tags: { bread: "guess", car: "me" } }), "fuel", "rule:r", two).tags, { bread: "guess", car: "me" });
  assert.deepEqual(E.setTag(ann({ tags: { bread: "guess", car: "guess" } }), "fuel", "rule:r", two).tags, { fuel: "rule:r" });
});

test("kind is the sign until a rule or the person says; a guess doesn't", () => {
  assert.deepEqual(E.kindOf({ cents: -1 }), { tag: "spending", by: "sign" });
  assert.deepEqual(E.kindOf({ cents: 1 }, E.blank()), { tag: "income", by: "sign" });
  assert.deepEqual(E.kindOf({ cents: -1 }, ann({ tags: { transfer: "rule:r" } })), { tag: "transfer", by: "rule:r" });
  assert.deepEqual(E.kindOf({ cents: 1 }, ann({ tags: { refund: "me" } })), { tag: "refund", by: "me" });
  assert.deepEqual(E.kindOf({ cents: -1 }, ann({ tags: { transfer: "guess" } })), { tag: "spending", by: "sign" });
});

test("totals leave transfers out, and a refund comes off what went out", () => {
  const lines = [line("a", { cents: -1000 }), line("b", { cents: -5000 }), line("c", { cents: 300 }), line("d", { cents: 9000 })];
  const at = annOf({ b: ann({ tags: { transfer: "me" } }), c: ann({ tags: { refund: "me" } }) });
  assert.deepEqual(E.totals(lines, at), [{ currency: "ZAR", out: 700, in: 9000 }]);
  assert.deepEqual(E.totals([], annOf()), []);
  assert.deepEqual(E.totals([], annOf(), ["ZAR"]), [{ currency: "ZAR", out: 0, in: 0 }]);
});

test("an amount as it is written: the sign, the grouping, the decimals its currency has", () => {
  const say = (...a) => E.money(...a).replaceAll("\u00a0", "_");
  assert.equal(say(123450, "ZAR"), "R_1_234.50"); assert.equal(say(-123456789, "GBP"), "−£1_234_567.89");
  assert.equal(say(5, "USD"), "$0.05"); assert.equal(say(0, "EUR"), "€0.00"); assert.equal(say(8000, "CHF"), "CHF_80.00");
  assert.equal(say(1500, "JPY"), "JPY_1_500"); assert.equal(say(1234, "KWD"), "KWD_1.234");
  assert.equal(say(149, "GBP", "round"), "£1"); assert.equal(say(-150, "GBP", "round"), "−£2"); assert.equal(say(150, "JPY", "round"), "JPY_150");
  assert.equal(say(10000, "ZAR", "short"), "R_100"); assert.equal(say(10050, "ZAR", "short"), "R_100.50");
  assert.equal(say(100, ""), "1.00");
});

test("two currencies are never added together: totals and a lens answer for each", () => {
  const lines = E.withCurrency(freeze([line("a", { cents: -100 }), line("b", { account: "a2", cents: -200 }), line("c", { account: "a2", cents: 5000 }), line("d", { cents: -400 })]), id => ({ a1: "ZAR", a2: "GBP" })[id]);
  const at = annOf({ a: ann({ tags: { bread: "me" } }), b: ann({ tags: { bread: "guess" } }) });
  assert.deepEqual(E.totals(lines, at), [{ currency: "GBP", out: 200, in: 5000 }, { currency: "ZAR", out: 500, in: 0 }]);
  assert.deepEqual(E.totals(lines, at, ["ZAR", "EUR"]).map(t => t.currency), ["EUR", "GBP", "ZAR"]);
  const [gb, za] = E.totalsBy(what, lines, at);
  assert.deepEqual([gb.currency, gb.cents, gb.rows[0], gb.none], ["GBP", -200, { tag: "bread", cents: -200, count: 1, guessed: -200 }, { cents: 0, count: 0 }]);
  assert.deepEqual([za.currency, za.cents, za.rows[0].cents, za.none], ["ZAR", -500, -100, { cents: -400, count: 1 }]);
  // A line whose account isn't known is in no currency, and stays apart from both.
  assert.deepEqual(E.totals(E.withCurrency([line("e")], () => undefined), at, ["ZAR"]), [{ currency: "", out: 1000, in: 0 }, { currency: "ZAR", out: 0, in: 0 }]);
});

test("new until reviewed, and a tag's name is tidied for Firestore", () => {
  assert.ok(E.isNew(undefined)); assert.ok(E.isNew(E.blank())); assert.ok(!E.isNew(ann({ status: "auto" })));
  assert.equal(E.tagName("  Eating   OUT "), "eating out"); assert.equal(E.tagName("a.b/c[d]*`e`"), "a b c d e");
  assert.equal(E.tagName("__x__"), "x"); assert.equal(E.tagName("café & co"), "café & co"); assert.equal(E.tagName("..."), "");
  assert.equal(E.tagName("x".repeat(60)).length, 30);
});

test("a lens conflict: the items to settle, and which tag counts meanwhile", () => {
  const at = annOf({ a: ann({ tags: { bread: "me", fun: "me" } }), b: ann({ tags: { bread: "me", away: "me" } }), c: ann({ tags: { fuel: "guess", fun: "rule:r" } }) });
  const items = [line("a"), line("b"), line("c"), line("d")];
  assert.deepEqual(E.unsettled(what, items, at), [{ id: "a", tags: ["bread", "fun"] }, { id: "c", tags: ["fuel", "fun"] }]);
  assert.equal(E.lensTag(what, at("a")), null);
  assert.deepEqual(E.lensTag(what, at("c")), { tag: "fun", by: "rule:r" });
  assert.equal(E.lensTag(what, undefined), null);
});

test("spending by a lens adds up, with none yet, and says how much is a guess", () => {
  const lines = [line("a", { cents: -100 }), line("b", { cents: -200 }), line("c", { cents: -400 }), line("d", { cents: -800 }),
    line("e", { cents: 1600 }), line("f", { cents: -3200 }), line("g", { cents: -6400 })];
  const at = annOf({ a: ann({ tags: { bread: "me" } }), b: ann({ tags: { bread: "guess" } }), c: ann({ tags: { fuel: "rule:r" } }),
    e: ann({ tags: { bread: "me" } }), f: ann({ tags: { fuel: "me", transfer: "me" } }), g: ann({ tags: { bread: "me", fuel: "me" } }) });
  const [t, ...more] = E.totalsBy(what, [...lines, email("m")], at);
  assert.deepEqual(more, []);
  assert.deepEqual(t.rows, [{ tag: "bread", cents: -300, count: 2, guessed: -200 }, { tag: "fuel", cents: -400, count: 1, guessed: 0 }, { tag: "fun", cents: 0, count: 0, guessed: 0 }]);
  assert.deepEqual(t.none, { cents: -7200, count: 2 });   // d has none, g has two that nobody settled
  assert.equal(t.cents, -7900);
  assert.equal(E.totalsBy(E.KIND, lines, at)[0].rows[0].cents, -7900);
});

// ---- when ----

test("text: is, starts and has, whatever the case and the spacing, and never a pattern", () => {
  const l = line("a", { desc: "  Moonbeam   BAKERY 77 ", merchant: "Moonbeam Bakery" });
  for (const [when, want] of [
    [{ desc: { is: "moonbeam bakery 77" } }, true], [{ desc: { is: "moonbeam" } }, false],
    [{ desc: { starts: "MOONBEAM  b" } }, true], [{ desc: { starts: "bakery" } }, false],
    [{ desc: { has: "bakery 7" } }, true], [{ desc: { has: "moon.*77" } }, false],
    [{ merchant: { is: "moonbeam bakery" } }, true], [{ merchant: { has: "77" } }, false]
  ]) assert.equal(E.matches(when, l), want, JSON.stringify(when));
});

test("a rule that says nothing, or something unknown, matches nothing", () => {
  for (const when of [{}, null, undefined, { desc: null }, { desc: {} }, { desc: { has: " " } }, { desc: { like: "moon" } },
    { desc: { has: "moon" }, colour: "blue" }, { cents: {} }, { cents: { min: -2000, max: -500 } }, { dir: "sideways" }])
    assert.equal(E.matches(when, line("a")), false, JSON.stringify(when));
});

test("amount is a size, both ends included, and dir says which way", () => {
  const l = line("a", { cents: -1000 });
  assert.ok(E.matches({ cents: { min: 1000, max: 1000 } }, l));
  assert.ok(E.matches({ cents: { min: 500 } }, l)); assert.ok(!E.matches({ cents: { max: 999 } }, l));
  assert.ok(E.matches({ dir: "out" }, l)); assert.ok(!E.matches({ dir: "in" }, l));
  assert.ok(E.matches({ cents: { max: 1000 }, dir: "in" }, line("b", { cents: 1000 })));
});

test("an amount fits only the currency it was made in; one that names none is in rand", () => {
  const za = line("a"), gb = line("b", { currency: "GBP" }), none = line("c", { currency: undefined });
  const fits = cents => [za, gb, none].map(l => E.matches({ cents }, l));
  assert.deepEqual(fits({ min: 500 }), [true, false, false]);
  assert.deepEqual(fits({ min: 500, currency: "ZAR" }), [true, false, false]);
  assert.deepEqual(fits({ min: 500, currency: "GBP" }), [false, true, false]);
  assert.deepEqual(fits({ currency: "GBP" }), [false, false, false]);   // no size asked for
  assert.ok(E.matches(moon, gb), "a rule with no amount is for every currency");
  const r = [rule("r", { ...moon, cents: { max: 2000, currency: "GBP" } }, { tags: ["bread"] })];
  assert.deepEqual(E.rerun([za, gb], annOf(), r, lenses).map(x => x.id), ["b"]);
  const open = { id: "e", when: moon, account: null, cents: { max: 2000 } };
  assert.deepEqual([za, gb].map(l => E.matchExpected(l, undefined, [open]).length), [1, 0]);
  assert.deepEqual(E.matchExpected(gb, undefined, [{ ...open, account: "a1" }]), ["e"]);   // its account says the currency
});

test("weekday and day of month are of the day it was bought, else posted", () => {
  // 14 May 2031 is a Wednesday: 1 January 2031 is one too, and 133 days later is 19 whole weeks.
  assert.ok(E.matches({ weekday: [3] }, line("a"))); assert.ok(!E.matches({ weekday: [1, 2] }, line("a")));
  const card = line("b", { bought: "2031-05-11" });
  assert.ok(E.matches({ weekday: [0] }, card)); assert.ok(!E.matches({ weekday: [3] }, card));
  assert.ok(E.matches({ days: { from: 11, to: 11 } }, card)); assert.ok(!E.matches({ days: { from: 14, to: 14 } }, card));
  assert.ok(E.matches({ weekday: [4] }, line("c", { posted: "2028-02-29", bought: null })) === false);   // a Tuesday
  assert.ok(E.matches({ weekday: [2] }, line("c", { posted: "2028-02-29" })));
});

test("days that run backwards go over the end of the month", () => {
  const on = d => E.matches({ days: { from: 25, to: 3 } }, line("a", { posted: "2031-05-" + d }));
  assert.deepEqual(["24", "25", "31", "01", "03", "04"].map(on), [false, true, true, true, true, false]);
});

test("account, card, and every condition must hold", () => {
  const l = line("a", { card: "4321" });
  assert.ok(E.matches({ account: "a1", card: "4321", ...moon }, l));
  assert.ok(!E.matches({ account: "a2", card: "4321", ...moon }, l)); assert.ok(!E.matches({ card: "9999" }, l));
});

test("a tag it already has: the person's, a rule's or the kind, never a guess", () => {
  const has = (t, by) => E.matches({ tag: t }, line("a"), ann({ tags: { [t]: by } }));
  assert.ok(has("away", "me")); assert.ok(has("away", "rule:r")); assert.ok(!has("away", "guess"));
  assert.ok(E.matches({ tag: "spending" }, line("a"))); assert.ok(!E.matches({ tag: "income" }, line("a")));
  assert.ok(!E.matches({ tag: "constructor" }, line("a"), E.blank()));
});

test("an email: sender and subject, by rules that say they are for email", () => {
  const e = email("m"), r = rule("r", { from: { has: "lantern" }, subject: { starts: "your" } }, { tags: ["bill"] }, { on: "email" });
  const a = E.annotate(e, undefined, [r, rule("q", { cents: { min: 1 } }, { tags: ["wrong"] })]);
  assert.deepEqual(a.tags, { bill: "rule:r" }); assert.equal(a.of, "email");
  assert.ok(!E.matches({ from: { has: "lantern" } }, line("a")));
  assert.ok(!E.matches({ tag: "income" }, e));
});

// ---- annotate and rerun ----

test("on arrival: tags, reviewed and a link, and nothing passed in is changed", () => {
  const l = freeze(line("a")), rules = freeze([rule("r", moon, { tags: ["bread", "away"], review: true, expected: "e1" })]);
  const a = E.annotate(l, undefined, rules, freeze(lenses));
  assert.deepEqual(a, ann({ tags: { bread: "rule:r", away: "rule:r" }, status: "auto", statusBy: "rule:r", expected: "e1", expectedBy: "rule:r" }));
  const mine = freeze(ann({ tags: { fuel: "guess" }, not: ["away"], links: ["m"] }));
  assert.deepEqual(E.annotate(l, mine, rules, lenses).tags, { bread: "rule:r" });
  assert.deepEqual(E.rerun([l], () => mine, rules, lenses).length, 1);
  assert.equal(E.dryRun(rules[0], [l], () => mine, freeze([]), lenses).count, 1);
});

test("rules run in order, a later one wins within a lens, and each sees the ones before", () => {
  const rules = [rule("late", moon, { tags: ["fuel"] }, { order: 2 }), rule("early", moon, { tags: ["bread"] }, { order: 1 }),
    rule("last", { tag: "fuel" }, { tags: ["away"] }, { order: 3 }), rule("gone", { tag: "bread" }, { tags: ["never"] }, { order: 4 })];
  assert.deepEqual(E.annotate(line("a"), undefined, rules, lenses).tags, { fuel: "rule:late", away: "rule:last" });
});

test("a rule that is switched off does nothing", () => {
  assert.deepEqual(E.annotate(line("a"), undefined, [rule("r", moon, { tags: ["bread"], review: true }, { enabled: false })], lenses), E.blank());
});

test("a review by hand stays, and so does putting it back in the queue", () => {
  const r = [rule("r", moon, { review: true })], status = a => { const x = E.annotate(line("a"), a, r); return [x.status, x.statusBy]; };
  assert.deepEqual(status(undefined), ["auto", "rule:r"]);
  assert.deepEqual(status(ann({ status: "reviewed", statusBy: "me" })), ["reviewed", "me"]);
  assert.deepEqual(status(ann({ status: "new", statusBy: "me" })), ["new", "me"]);
});

test("a rerun cleans up after a deleted rule and keeps everything of the person's", () => {
  const mine = ann({ tags: { bread: "rule:gone", away: "me", shared: "guess" }, not: ["fun"], note: "ask about this", links: ["m"],
    status: "auto", statusBy: "rule:gone", expected: "e1", expectedBy: "rule:gone" });
  const [{ id, ann: a }] = E.rerun([line("a")], annOf({ a: mine }), [], lenses);
  assert.equal(id, "a");
  assert.deepEqual(a, ann({ tags: { away: "me", shared: "guess" }, not: ["fun"], note: "ask about this", links: ["m"] }));
  const seen = ann({ tags: { bread: "rule:gone" }, status: "reviewed", statusBy: "me", expected: "e2", expectedBy: "me" });
  assert.deepEqual(E.rerun([line("a")], annOf({ a: seen }), [], lenses)[0].ann, { ...seen, tags: {} });
});

test("a refused tag survives a rerun, and the person's tag is not replaced by one", () => {
  const rules = [rule("r", moon, { tags: ["bread"] })];
  const at = annOf({ a: E.dropTag(ann({ tags: { bread: "rule:r" } }), "bread"), b: ann({ tags: { fuel: "me" } }), c: ann({ tags: { fuel: "guess" } }) });
  const out = E.rerun([line("a"), line("b"), line("c")], at, rules, lenses);
  assert.deepEqual(out.map(x => [x.id, x.ann.tags]), [["c", { bread: "rule:r" }]]);
});

test("a rerun returns only what changed, and a second one changes nothing", () => {
  const rules = [rule("r", moon, { tags: ["bread"], review: true }), rule("s", { tag: "bread" }, { tags: ["away"] }, { order: 2 })];
  const items = [line("a"), line("b", { desc: "Tin Roof Hardware" })];
  const once = E.rerun(items, annOf(), rules, lenses);
  assert.deepEqual(once.map(x => x.id), ["a"]);
  assert.deepEqual(E.rerun(items, annOf({ a: once[0].ann }), rules, lenses), []);
  assert.deepEqual(E.rerun([items[1]], annOf({ b: E.blank() }), rules, lenses), []);
});

test("a rule can't stand on the guess it replaces", () => {
  const rules = [rule("r", { tag: "bread" }, { tags: ["fuel"] })], at = annOf({ a: ann({ tags: { bread: "guess" } }) });
  assert.deepEqual(E.rerun([line("a")], at, rules, lenses), []);
});

test("a link made by hand is not a rule's to change", () => {
  const rules = [rule("r", moon, { expected: "e1" })];
  for (const mine of [{ expected: "e2", expectedBy: "me" }, { expected: "e2" }, { expected: null, expectedBy: "me" }])
    assert.deepEqual(E.rerun([line("a")], annOf({ a: ann(mine) }), rules), []);
});

test("identical lines are two items, each with its own decision", () => {
  const items = [line("a", { n: 1 }), line("b", { n: 2 })], at = annOf({ a: E.dropTag(E.blank(), "bread") });
  assert.deepEqual(E.rerun(items, at, [rule("r", moon, { tags: ["bread"] })], lenses).map(x => x.id), ["b"]);
});

test("a dry run: how many it would change, and the three newest", () => {
  const items = [1, 2, 3, 4, 5].map(d => line("l" + d, { posted: `2031-05-0${d}` }));
  const at = annOf({ l5: ann({ tags: { bread: "me" } }), l4: ann({ tags: { bread: "rule:old" } }) });
  const old = rule("old", { days: { from: 4, to: 4 } }, { tags: ["bread"] });
  // l5 is the person's already, l4 gets the tag from another rule: three are left.
  assert.deepEqual(E.dryRun({ on: "line", when: moon, then: { tags: ["bread"] } }, items, at, [old], lenses), { count: 3, examples: ["l3", "l2", "l1"] });
  assert.deepEqual(E.dryRun({ ...old, when: moon }, items, at, [old], lenses).count, 3);
  assert.deepEqual(E.dryRun({ ...old, enabled: false }, items, at, [old], lenses), { count: 1, examples: ["l4"] });
  assert.deepEqual(E.dryRun({ when: { desc: { has: "nowhere" } }, then: { tags: ["bread"] } }, items, at, [old], lenses), { count: 0, examples: [] });
});

// ---- expected items ----

test("a line against expected items: when, account and amount", () => {
  const e = (id, over = {}) => ({ id, when: moon, account: "a1", cents: { min: 900, max: 1100 }, days: { from: 1, to: 2 }, active: true, ...over });
  const list = [e("yes"), e("other", { account: "a2" }), e("big", { cents: { min: 2000, max: 3000 } }), e("off", { active: false }),
    e("text", { when: { desc: { is: "no" } } }), e("open", { cents: null, account: null }), e("empty", { when: {} })];
  assert.deepEqual(E.matchExpected(line("a"), undefined, list), ["yes", "open"]);
});

// ---- flows and state ----

const bal = (id, on, cents, source = "upload") => ({ id, account: "a1", on, cents, source });

test("with no balance, where an account stands is not known, whatever its lines add up to", () => {
  assert.deepEqual(E.standing("a1", [line("a"), line("b")], []), { known: false });
  assert.deepEqual(E.standing("a1", [line("a", { account: "a2", balance: 5 })], [{ ...bal("x", "2031-05-01", 1), account: "a2" }]), { known: false });
  assert.deepEqual(E.gaps("a1", [line("a"), line("b")], []), []);
});

test("the newest balance plus the lines posted after it", () => {
  const lines = [line("a", { posted: "2031-05-01", cents: -100 }), line("b", { posted: "2031-05-02", cents: -200 }), line("c", { posted: "2031-05-03", cents: 50 })];
  assert.deepEqual(E.standing("a1", lines, [bal("x", "2031-04-01", 9), bal("y", "2031-05-01", 1000)]),
    { known: true, cents: 850, on: "2031-05-01", source: "upload", id: "y", after: 2 });
});

test("a line's own balance counts, and lines without one are added to it", () => {
  const lines = [line("a", { posted: "2031-05-01", cents: -100, balance: 900 }), line("b", { posted: "2031-05-02", cents: -200 })];
  assert.deepEqual(E.standing("a1", lines, []), { known: true, cents: 700, on: "2031-05-01", source: "upload", id: "a", after: 1 });
});

test("a day in any order ends where its balances say", () => {
  // From 1000: −100 → 900, +50 → 950, −300 → 650. Given shuffled, without seq.
  const day = [line("b", { cents: 50, balance: 950 }), line("c", { cents: -300, balance: 650 }), line("a", { cents: -100, balance: 900 })];
  assert.equal(E.standing("a1", day, []).cents, 650); assert.equal(E.standing("a1", day, []).id, "c");
  // A day that ends where it began can only be told by seq.
  const round = [line("a", { cents: -100, balance: 900, seq: 1 }), line("b", { cents: 100, balance: 1000, seq: 2 })];
  assert.equal(E.standing("a1", round, []).cents, 1000); assert.equal(E.standing("a1", [round[1], round[0]], []).cents, 1000);
  assert.deepEqual(E.standing("a1", round.map(({ seq, ...l }) => l), []), { known: false });
});

test("identical lines both count towards the balance", () => {
  const lines = [line("a", { cents: -100, balance: 900, seq: 1 }), line("b", { n: 2, cents: -100, balance: 800, seq: 2 })];
  assert.equal(E.standing("a1", lines, []).cents, 800);
  assert.deepEqual(E.gaps("a1", lines, []), []);
  assert.equal(E.gaps("a1", [line("z", { posted: "2031-05-01", cents: -1, balance: 1000 }), lines[1]], [])[0].cents, -100);
});

test("a gap: the days either side and the cents nobody can explain", () => {
  const lines = [line("a", { posted: "2031-05-03", cents: -100, balance: 900 }), line("b", { posted: "2031-05-09", cents: -200, balance: 450 })];
  assert.deepEqual(E.gaps("a1", lines, []), [{ account: "a1", from: "2031-05-03", to: "2031-05-09", cents: -250, after: "a", before: "b", source: "upload" }]);
  assert.equal(E.standing("a1", lines, []).cents, 450);
  // The missing line arrives and it settles itself.
  assert.deepEqual(E.gaps("a1", [...lines, line("m", { posted: "2031-05-05", cents: -250, balance: 650 })], []), []);
});

test("a gap between two balances of an account with lines that carry none", () => {
  const found = E.gaps("a1", [line("a", { posted: "2031-05-05", cents: -100 })], [bal("x", "2031-05-01", 1000), bal("y", "2031-05-08", 1000)]);
  assert.deepEqual(found.map(g => [g.cents, g.before]), [[100, "y"]]);
});

test("a day in pieces without seq still shows what is missing, once the next balance is there", () => {
  // 1000 → 900, then something of −50, then 850 → 800; the next day 800 → 700.
  const lines = [line("z", { posted: "2031-05-01", cents: -1, balance: 1000 }), line("a", { posted: "2031-05-02", cents: -100, balance: 900 }),
    line("b", { posted: "2031-05-02", cents: -50, balance: 800 }), line("c", { posted: "2031-05-03", cents: -100, balance: 700 })];
  assert.deepEqual(E.gaps("a1", lines, []).map(g => g.cents), [-50]);
});

test("an email that disagrees is one gap, and the bank's figure stands", () => {
  const lines = [line("a", { posted: "2031-05-01", cents: -100, balance: 900 }), line("b", { posted: "2031-05-09", cents: -100, balance: 800 })];
  const found = E.gaps("a1", lines, [bal("e", "2031-05-04", 850, "email")]);
  assert.deepEqual(found.map(g => [g.cents, g.before, g.source]), [[-50, "e", "email"]]);
  assert.equal(E.standing("a1", lines, [bal("e", "2031-05-12", 850, "email")]).cents, 800);
  assert.deepEqual(E.gaps("a1", lines, [bal("e", "2031-05-04", 900, "email")]), []);
});

test("an account with only emailed or typed balances stands on the newest", () => {
  const s = E.standing("a1", [], [bal("n", "2031-05-09", 700, "me"), bal("o", "2031-05-01", 500, "email")]);
  assert.deepEqual(s, { known: true, cents: 700, on: "2031-05-09", source: "me", id: "n", after: 0 });
});

test("a balance the account held during the day is not a disagreement", () => {
  const lines = [line("a", { cents: -100, balance: 900, seq: 1 }), line("b", { cents: -100, balance: 800, seq: 2 })];
  assert.deepEqual(E.gaps("a1", lines, [bal("mid", "2031-05-14", 900)]), []);
  assert.equal(E.standing("a1", lines, [bal("mid", "2031-05-14", 900)]).cents, 800);
});

test("a balance that names its last line stands right after it, even with more lines that day", () => {
  // The bank said 1000 after line a; b came later the same day. With no `after` it would swallow b.
  const day = [line("a", { cents: -100, seq: 1 }), line("b", { cents: -300, seq: 2 })], next = line("c", { posted: "2031-05-15", cents: -50, balance: 650, seq: 1 });
  const noon = { ...bal("x", "2031-05-14", 1000), after: "a" };
  assert.deepEqual(E.standing("a1", day, [noon]), { known: true, cents: 700, on: "2031-05-14", source: "upload", id: "x", after: 1 });
  assert.deepEqual(E.gaps("a1", [...day, next], [noon]), []);
  assert.deepEqual(E.gaps("a1", [...day, next], [bal("x", "2031-05-14", 1000)]).map(g => g.cents), [-300]);
  // A last line that isn't here leaves it at the end of its day.
  assert.equal(E.standing("a1", day, [{ ...noon, after: "gone" }]).cents, 1000);
});

test("two files that each brought half a day both count from 1: the balances give the order", () => {
  // 1000 → 900 → 700 | → 1400 → 1350, the second half stored first.
  const day = [line("c", { cents: 700, balance: 1400, seq: 1 }), line("d", { cents: -50, balance: 1350, seq: 2 }),
    line("a", { cents: -100, balance: 900, seq: 1 }), line("b", { cents: -200, balance: 700, seq: 2 })];
  assert.deepEqual(E.gaps("a1", [line("z", { posted: "2031-05-01", cents: -1, balance: 1000 }), ...day], []), []);
  assert.equal(E.standing("a1", day, []).cents, 1350);
});

test("a gap's id holds its cents, so a changed difference is a new question", () => {
  assert.equal(E.gapId({ before: "b", cents: -250 }), "gap-b--250");
  assert.notEqual(E.gapId({ before: "b", cents: -250 }), E.gapId({ before: "b", cents: 250 }));
});

// ---- the starting lenses, the queue's question, a rule in words ----

test("the starting lenses are there until a stored one takes over, in order", () => {
  assert.deepEqual(E.withStarters([]).map(l => [l.id, l.state, l.asked]), [["what", "kept", true], ["expected", "trial", false], ["rhythm", "trial", false]]);
  assert.deepEqual(E.withStarters([])[0].tags, []);
  const mine = E.withStarters([{ id: "who", tags: [], order: 4 }, { id: "expected", tags: ["expected"], state: "retired", order: 2 }, { id: "kind", tags: ["x"], order: 0 }]);
  assert.deepEqual(mine.map(l => [l.id, l.state]), [["what", "kept"], ["expected", "retired"], ["rhythm", "trial"], ["who", undefined]]);
});

test("lines alike: the merchant, or the description without the references on its end", () => {
  const key = (desc, merchant = "") => E.likeness(line("a", { desc, merchant }));
  assert.equal(key("LANTERN  RENT REF4821"), key("lantern rent ref9 77"));
  assert.notEqual(key("LANTERN RENT REF1"), key("LANTERN POWER REF1"));
  assert.equal(key("PAY 12 LANTERN 9"), "desc:pay 12 lantern");
  assert.equal(key("12345"), "desc:12345");
  assert.equal(key("anything at all", "Moonbeam"), "merchant:moonbeam");
});

const asks = { id: "what", name: "What", tags: ["bread", "fuel", "fun"], state: "kept", asked: true };
const ask = (a, { rules = [], notes = {}, ls = [asks], item = line("x") } = {}) =>
  E.question(item, a, { lenses: ls, rules, alike: Object.keys(notes).map(id => line(id)), annOf: annOf(notes) });

test("the question: only a kept, asked lens with tags, and only while it has no sure tag", () => {
  assert.equal(ask(ann()).lens, asks); assert.equal(ask(ann()).tag, "");
  for (const over of [{ asked: false }, { state: "trial" }, { state: "retired" }, { tags: [] }]) assert.equal(ask(ann(), { ls: [{ ...asks, ...over }] }), null);
  assert.equal(ask(ann({ tags: { fuel: "me" } })), null); assert.equal(ask(ann({ tags: { fuel: "rule:r" } })), null);
  assert.equal(ask(undefined).tag, "");
  const second = { ...asks, id: "two", tags: ["yes", "no"] };
  assert.equal(ask(ann({ tags: { fuel: "me" } }), { ls: [asks, second] }).lens, second);
});

test("an asked lens with no tags is the one to name, unless a question comes before it", () => {
  const bare = { ...asks, id: "bare", tags: [] }, second = { ...asks, id: "two", tags: ["yes", "no"] }, named = (ls, a = ann()) => E.toName(ls, ask(a, { ls }));
  assert.equal(named([bare]), bare); assert.equal(named([bare, second]), bare);
  assert.equal(named([second, bare]), null);                                    // its own question first
  assert.equal(named([second, bare], ann({ tags: { yes: "me" } })), bare);      // …and once that is answered
  for (const over of [{ asked: false }, { state: "trial" }, { state: "retired" }, { tags: ["bread"] }]) assert.equal(named([{ ...bare, ...over }]), null);
  assert.equal(E.toName(E.withStarters([]), null).id, "what");
});

test("the likely answer: a guess, then lines alike, then the nearest rule", () => {
  const notes = { a: ann({ tags: { bread: "me" } }), b: ann({ tags: { bread: "rule:r" } }), c: ann({ tags: { fun: "me" } }), d: ann({ tags: { fun: "guess" } }) };
  const near = rule("r", { ...moon, cents: { min: 5000 } }, { tags: ["away", "fuel"] });
  const said = q => [q.tag, q.because, q.count];
  assert.deepEqual(said(ask(ann({ tags: { fun: "guess" } }), { notes, rules: [near] })), ["fun", "guess", 0]);
  assert.deepEqual(said(ask(ann(), { notes, rules: [near] })), ["bread", "alike", 2]);
  assert.deepEqual(said(ask(ann(), { notes: { a: notes.a, c: notes.c }, rules: [near] })), ["fuel", "rule", 0]);   // a tie is no answer
  assert.equal(ask(ann(), { rules: [near] }).rule, near);
  assert.equal(ask(ann(), { rules: [{ ...near, enabled: false }] }).tag, "");
  assert.equal(ask(ann(), { rules: [rule("r", { cents: { min: 5000 } }, { tags: ["fuel"] })] }).tag, "");   // no words to be near by
  // What was refused is not offered again.
  assert.deepEqual(said(ask(ann({ not: ["bread"] }), { notes })), ["fun", "alike", 1]);
});

test("a hand tag as a proposed rule: it fits the lines alike, reviews them, and never expects a surprise", () => {
  const card = line("a", { merchant: "MOONBEAM", desc: "MOONBEAM 1*2 03 MAY" });
  assert.deepEqual(E.draftRule(card, ["bread", "surprise"]), { name: "MOONBEAM", on: "line", when: { merchant: { starts: "MOONBEAM" } }, then: { tags: ["bread"], review: true }, enabled: true });
  assert.equal(E.draftRule(card, ["surprise"]), null); assert.equal(E.draftRule(card, []), null);
  const rent = E.draftRule(line("b", { desc: "LANTERN  RENT  REF4821" }), ["home"]);
  assert.ok(E.matches(rent.when, line("c", { desc: "LANTERN RENT REF9" }), null));
  assert.equal(E.matches(rent.when, line("d", { desc: "LANTERN POWER REF9" }), null), false);
});

test("a rule in words", () => {
  const say = (when, then = {}) => E.inWords({ when, then }, id => "Purse " + id);
  assert.deepEqual(say({ merchant: { starts: "MOON" }, dir: "out", cents: { min: 10000, max: 123450 } }, { tags: ["bread", "away"], review: true }),
    { when: "the merchant starts with “MOON”, money goes out and the amount is R\u00a0100 to R\u00a01\u00a0234.50", then: "tag it bread and away and mark it reviewed" });
  assert.equal(say({ cents: { max: 500 }, weekday: [1, 5], days: { from: 25, to: 3 } }).when, "the amount is at most R\u00a05, it is a Monday or Friday and it is day 25 to 3 of the month");
  assert.equal(say({ cents: { min: 1250, currency: "GBP" } }).when, "the amount is at least £12.50");
  assert.equal(say({ card: "1234", account: "a1", tag: "bread", desc: { has: "x" } }).when, "the card ends 1234, the account is Purse a1, it is tagged bread and the description contains “x”");
  assert.deepEqual(say({}), { when: "nothing: it never matches", then: "do nothing" });
  assert.match(say({ colour: "red" }).when, /isn't understood/);
});

test("what rules did, and what they would deal with alone", () => {
  assert.ok(E.touchedBy("r", ann({ tags: { bread: "rule:r" } }))); assert.ok(E.touchedBy("r", ann({ status: "auto", statusBy: "rule:r" })));
  assert.equal(E.touchedBy("r", ann({ tags: { bread: "rule:rr" } })), false); assert.equal(E.touchedBy("r", undefined), false);
  const items = [line("a"), line("b"), line("c", { desc: "Other" })];
  assert.equal(E.dealtWith(items, [rule("r", moon, { tags: ["bread"], review: true })]), 2);
  assert.equal(E.dealtWith(items, [rule("r", moon, { tags: ["bread"] })]), 0);
});

// ---- one transfer, two lines ----

const TYPE = { bank: "cheque", save: "savings", visa: "credit", amex: "credit" }, typeOf = id => TYPE[id];
const paid = (over = {}) => line("paid", { account: "bank", posted: "2031-05-14", cents: -50000, desc: "MOVE 1", ...over });
const got = (over = {}) => line("got", { account: "visa", posted: "2031-05-15", cents: 50000, desc: "THANKS", ...over });
const matched = (lines, at = annOf()) => E.transfers(lines, at, typeOf);
const PAIR = [{ out: "paid", into: "got" }];

test("a payment to the card and the card's own line are one pair", () => {
  assert.deepEqual(matched([paid(), got()]).pairs, PAIR);
  assert.deepEqual(matched([got(), line("other"), paid()]).pairs, PAIR);
  assert.deepEqual(matched([paid(), got({ account: "save" })]).pairs, PAIR);
});

test("not a pair: another amount, currency, sign or account, or too many days apart", () => {
  for (const o of [{ cents: 50001 }, { currency: "GBP" }, { cents: -50000 }, { account: "bank" }, { posted: "2031-05-20" }, { posted: "2031-05-08" }]){
    const { pairs, sides } = matched([paid(), got(o)]);
    assert.deepEqual([pairs, sides.size], [[], 0], JSON.stringify(o));
  }
  for (const posted of ["2031-05-19", "2031-05-09"]) assert.deepEqual(matched([paid(), got({ posted })]).pairs, PAIR, posted);
  assert.deepEqual(matched([paid({ posted: "2031-02-27" }), got({ posted: "2031-03-03" })]).pairs, PAIR);
  assert.deepEqual(matched([paid({ currency: "" }), got({ currency: "" })]).pairs, []);
  assert.deepEqual(matched([paid({ cents: 0 }), got({ cents: 0 })]).pairs, []);
});

test("a purchase is never half of a transfer: a card line, or money out of a credit account", () => {
  assert.deepEqual(matched([paid({ shape: "card" }), got()]).pairs, []);
  assert.deepEqual(matched([paid({ account: "amex" }), got()]).sides.size, 0);
  assert.deepEqual(matched([paid({ account: "visa" }), got({ account: "bank" })]).sides.size, 0);
});

test("where two fit nothing is linked, and each says what it could be", () => {
  const { pairs, sides } = matched([paid(), got(), got({ id: "far", posted: "2031-05-17", account: "amex" })]);
  assert.deepEqual(pairs, []);
  assert.deepEqual(sides.get("paid").map(l => l.id), ["got", "far"]);
  assert.deepEqual([...sides.keys()].sort(), ["far", "got", "paid"]);
  assert.deepEqual(matched([paid(), paid({ id: "twin", n: 2 }), got()]).pairs, []);
  // One fits only one, but that one fits two: still a question.
  assert.deepEqual(matched([paid(), got(), paid({ id: "late", posted: "2031-05-20" })]).pairs, []);
});

test("linked, both are a transfer, say so honestly, and no total counts them", () => {
  const at = Object.fromEntries(E.pairUp("paid", "got", annOf()).map(x => [x.id, x.ann])), lines = [paid(), got()];
  assert.deepEqual(at.paid, ann({ tags: { transfer: "link" }, links: ["got"], status: "auto", statusBy: "link" }));
  assert.deepEqual(at.got.links, ["paid"]);
  for (const l of lines) assert.deepEqual(E.kindOf(l, at[l.id]), { tag: "transfer", by: "link" });
  assert.deepEqual(E.totals(lines, annOf()), [{ currency: "ZAR", out: 50000, in: 50000 }]);
  assert.deepEqual(E.totals(lines, annOf(at)), [{ currency: "ZAR", out: 0, in: 0 }]);
  assert.equal(E.partner("paid", annOf(at)), "got"); assert.equal(E.partner("got", annOf(at)), "paid");
  assert.deepEqual(matched(lines, annOf(at)), { pairs: [], sides: new Map() });
  assert.deepEqual(matched([...lines, got({ id: "new" })], annOf(at)).pairs, [], "a linked line is taken");
});

test("a match leaves what the person did, and a line they gave another kind is no candidate", () => {
  const mine = freeze(ann({ tags: { transfer: "me", away: "me" }, note: "n", status: "reviewed", statusBy: "me" }));
  assert.deepEqual(E.pairUp("paid", "got", annOf({ paid: mine }))[0].ann, { ...mine, links: ["got"] });
  assert.equal(E.pairUp("paid", "got", annOf({ paid: ann({ status: "new", statusBy: "me" }) }))[0].ann.status, "new");
  assert.deepEqual(matched([paid(), got()], annOf({ paid: mine })).pairs, PAIR);
  assert.deepEqual(matched([paid(), got()], annOf({ paid: ann({ status: "reviewed", statusBy: "me" }) })).pairs, PAIR);
  for (const a of [{ tags: { spending: "me" } }, { tags: { spending: "rule:r" } }, { not: ["transfer"] }]) assert.equal(matched([paid(), got()], annOf({ paid: ann(a) })).sides.size, 0);
  assert.deepEqual(matched([paid(), got()], annOf({ got: ann({ tags: { transfer: "rule:r" }, status: "auto", statusBy: "rule:r" }) })).pairs, PAIR);
});

test("a link outlives the rules running again, and beats what they say", () => {
  const at = Object.fromEntries(E.pairUp("paid", "got", annOf({ paid: ann({ tags: { transfer: "rule:r" }, status: "auto", statusBy: "rule:r" }) })).map(x => [x.id, x.ann]));
  assert.deepEqual([at.paid.tags, at.paid.statusBy], [{ transfer: "link" }, "link"]);
  assert.deepEqual(E.rerun([paid(), got()], annOf(at), []), []);
  const [x] = E.rerun([paid(), got()], annOf(at), [rule("r", { desc: { is: "MOVE 1" } }, { tags: ["spending", "bread"], review: true })], lenses);
  assert.deepEqual([x.id, x.ann.tags, x.ann.statusBy], ["paid", { transfer: "link", bread: "rule:r" }, "link"]);
});

test("undone, both let go, go back to the queue and are never matched again; by hand they can be", () => {
  const start = freeze({ paid: ann({ note: "n", tags: { bread: "me" } }) }), one = Object.fromEntries(E.pairUp("paid", "got", annOf(start)).map(x => [x.id, x.ann]));
  const two = Object.fromEntries(E.unpair("got", "paid", annOf(freeze(one))).map(x => [x.id, x.ann])), lines = [paid(), got()];
  assert.deepEqual(two.paid, { ...start.paid, not: ["link:got"] });
  assert.deepEqual(two.got, ann({ not: ["link:paid"] }));
  assert.deepEqual(matched(lines, annOf(two)), { pairs: [], sides: new Map() });
  assert.deepEqual(matched([...lines, got({ id: "real" })], annOf(two)).pairs, [{ out: "paid", into: "real" }], "a refusal is of one line, not of all");
  assert.deepEqual(E.otherSides(lines[0], lines, annOf(two), typeOf, true).map(l => l.id), ["got"]);
  const three = Object.fromEntries(E.pairUp("paid", "got", annOf(two), "me:link").map(x => [x.id, x.ann]));
  assert.deepEqual(three.got, ann({ tags: { transfer: "me:link" }, links: ["paid"], status: "reviewed", statusBy: "me" }));
  assert.deepEqual(three.paid.not, []);
  const four = Object.fromEntries(E.unpair("paid", "got", annOf({ ...three, paid: ann({ tags: { transfer: "me" }, links: ["got"], status: "reviewed", statusBy: "me" }) })).map(x => [x.id, x.ann]));
  assert.deepEqual([four.paid.tags, four.paid.status, four.got.tags, four.got.status], [{ transfer: "me" }, "reviewed", {}, "new"]);
});

test("none of these: remembered from one side, and it settles both", () => {
  const { id, ann: a } = E.refuse("got", ["paid", "far"], annOf());
  assert.deepEqual([id, a], ["got", ann({ not: ["link:paid", "link:far"] })]);
  assert.equal(matched([paid(), got()], annOf({ got: a })).sides.size, 0);
});

test("half a transfer given another kind by hand undoes the other half, and no other edit does", () => {
  const at = Object.fromEntries(E.pairUp("paid", "got", annOf()).map(x => [x.id, x.ann]));
  const spent = { ...E.addTag(at.paid, "spending"), status: "reviewed", statusBy: "me" }, out = E.edited("paid", spent, annOf(at));
  assert.deepEqual(out.map(x => x.id), ["paid", "got"]);
  assert.deepEqual([out[0].ann.tags, out[0].ann.links, out[0].ann.status], [{ spending: "me" }, [], "reviewed"]);
  assert.deepEqual(out[1].ann, ann({ not: ["link:paid"] }));
  assert.equal(E.edited("paid", E.addTag(at.paid, "bread", lenses), annOf(at)).length, 1);
  assert.equal(E.edited("paid", E.addTag(at.paid, "transfer"), annOf(at)).length, 1);
  assert.equal(E.edited("paid", { ...at.paid, links: [] }, annOf(at)).length, 2);
  assert.deepEqual(E.edited("x", ann(), annOf()), [{ id: "x", ann: ann() }]);
});

test("a card's balance is said as what is owed; any other account's as it is", () => {
  assert.deepEqual(E.holds("credit", -90000), { cents: 90000, word: "owed" });
  assert.deepEqual(E.holds("credit", 500), { cents: 500, word: "in credit" });
  assert.deepEqual(E.holds("credit", 0), { cents: 0, word: "nothing owed" });
  assert.deepEqual(E.holds("cheque", -90000), { cents: -90000, word: "" });
});
