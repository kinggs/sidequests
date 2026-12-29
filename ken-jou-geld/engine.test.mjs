import assert from "node:assert/strict";
import { test } from "node:test";
import { KIND, addTag, blank, dropTag, isNew, kindOf, tagName, totals } from "./engine.js";

test("an item with no annotation is new, and so is a tagged one nobody has reviewed", () => {
  assert.ok(isNew(undefined)); assert.ok(isNew(addTag(blank(), "groceries")));
  assert.ok(!isNew({ ...blank(), status: "reviewed" })); assert.ok(!isNew({ ...blank(), status: "auto" }));
});
test("any number of tags, but one from a lens", () => {
  let a = addTag(addTag(addTag(blank(), "groceries"), "away"), "transfer");
  a = addTag(a, "refund");
  assert.deepEqual(a.tags, { groceries: "me", away: "me", refund: "me" });
  const who = { id: "who", tags: ["him", "her"] };
  assert.deepEqual(addTag(addTag(blank(), "him", [KIND, who]), "her", [KIND, who]).tags, { her: "me" });
});
test("a tag taken off stays off until it is put back by hand, and the original is untouched", () => {
  const a = { ...blank(), tags: { groceries: "rule:r1" } }, b = dropTag(a, "groceries");
  assert.deepEqual(b.tags, {}); assert.deepEqual(b.not, ["groceries"]);
  assert.deepEqual(dropTag(b, "groceries").not, ["groceries"]);
  assert.deepEqual(addTag(b, "groceries").not, []);
  assert.deepEqual(a.tags, { groceries: "rule:r1" });
});
test("kind comes from the sign until somebody says otherwise", () => {
  assert.deepEqual(kindOf({ cents: -1 }), { tag: "spending", by: "sign" });
  assert.deepEqual(kindOf({ cents: 1 }, blank()), { tag: "income", by: "sign" });
  assert.deepEqual(kindOf({ cents: 1 }, addTag(blank(), "refund")), { tag: "refund", by: "me" });
});
test("totals leave transfers out, and a refund comes off what went out", () => {
  const lines = [["a", -1000], ["b", -5000], ["c", 300], ["d", 9000]].map(([id, cents]) => ({ id, cents }));
  const anns = { b: addTag(blank(), "transfer"), c: addTag(blank(), "refund") };
  assert.deepEqual(totals(lines, id => anns[id]), { out: 700, in: 9000 });
  assert.deepEqual(totals([], () => null), { out: 0, in: 0 });
});
test("a tag's name is tidied to something a Firestore field can hold", () => {
  assert.equal(tagName("  Eating   OUT "), "eating out");
  assert.equal(tagName("a.b/c[d]*`e`"), "a b c d e");
  assert.equal(tagName("__x__"), "x"); assert.equal(tagName("café & co"), "café & co"); assert.equal(tagName("..."), "");
  assert.equal(tagName("x".repeat(60)).length, 30);
});
