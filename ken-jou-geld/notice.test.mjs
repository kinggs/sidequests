// Tests for ken-jou-geld/functions/notice.js. Run from the repo root:  node --test
//
// Only the forms of words are the bank's. Every amount, shop, name, date, account and card is invented.

import assert from "node:assert/strict";
import { test } from "node:test";
import { READERS, readEmail } from "./functions/notice.js";

const AT = Date.parse("2031-05-14T11:30:00Z");
// The body opens with a greeting, then the same sentence with the balance in it.
const both = (sentence, avail = "", over = {}) => ({ at: AT, subject: "FNB:-) " + sentence,
  snippet: "Dear customer * FNB:-) " + (avail ? sentence.replace(/( Ref\.| \d{1,2}[A-Z][a-z]{2} )/, ` ${avail}$1`) : sentence) + " Please do NOT reply to this", ...over });
const pick = (o, ...keys) => keys.map(k => o[k]);
const NONE = [null, "", "", "", null];
const bare = e => pick(e, "cents", "currency", "tail", "merchant", "available");

test("a card purchase: every field, and the available balance from the snippet", () => {
  const e = readEmail(both("R1234.50 reserved for purchase @ Moonbeam Bakery from Cheque a/c..111222 using card..3344. 14May 13:26", "Avail R5678."));
  assert.deepEqual(e, { kind: "notice", what: "purchase", cents: -123450, currency: "ZAR", tail: "111222", to: "", card: "3344", merchant: "Moonbeam Bakery", on: "2031-05-14", time: "13:26", due: "", available: 567800, reader: "FNB notice" });
});

test("what read it is named, also when the bank's form was not read whole, and no reader is said as none", () => {
  assert.equal(readEmail(both("Something the reader has never met. 14May 13:26")).reader, readEmail(both("R1.00 paid from Cheque a/c..111222 @ Eft. 14May 09:01")).reader);
  assert.equal(readEmail({ at: AT, subject: "Your invoice", snippet: "R300.00 is due" }).reader, "none");
});

test("a shop's name may hold dots, a slash, a star, an ampersand, 'from' or 'to'", () => {
  for (const shop of ["Lantern.example/bill", "Pay *moonbeam", "Gifts From Afar", "Back to Basics", "A & B Till 77", "Shop @ Corner"]){
    const e = readEmail(both(`R10.00 reserved for purchase @ ${shop} from card a/c..111222 using card..3344. 14May 13:26`, "Avail R5."));
    assert.deepEqual(pick(e, "merchant", "tail", "card", "available"), [shop, "111222", "3344", 500], shop);
  }
  const e = both("R10.00 reserved for purchase @ A & B from Cheque a/c..111222. 14May 13:26", "Avail R5.");
  assert.deepEqual(pick(readEmail({ ...e, snippet: e.snippet.replace("&", "&amp;") }), "merchant", "card", "available"), ["A & B", "", 500]);
});

test("money paid out, with and without a reference", () => {
  const e = readEmail(both("R300.00 paid from Cheque a/c..111222 @ Online Banking. Ref.Garden 12.5 May. 14May 09:01", "Avail R700."));
  assert.deepEqual(pick(e, "what", "cents", "tail", "merchant", "on", "time", "available"), ["payment", -30000, "111222", "Garden 12.5 May", "2031-05-14", "09:01", 70000]);
  assert.deepEqual(pick(readEmail(both("R300.00 paid from Cheque a/c..111222 @ Eft. 14May 09:01")), "what", "merchant", "available"), ["payment", "Eft", null]);
});

test("money that came in is above nothing, and gives no balance", () => {
  const e = readEmail(both("R9000.00 paid to Cheque a/c..111222 @ Online Banking. Ref.Pretend - Wages. 14May 10:20"));
  assert.deepEqual(pick(e, "what", "cents", "merchant", "available"), ["received", 900000, "Pretend - Wages", null]);
});

test("a transfer names both accounts, and is money out of the first", () => {
  const e = readEmail(both("R2000.00 t/fer from Cheque a/c..111222 to card a/c..555666 @ Smartapp. 14May 15:09", "Avail R40."));
  assert.deepEqual(pick(e, "what", "cents", "tail", "to", "available"), ["transfer", -200000, "111222", "555666", 4000]);
});

test("cash drawn, with the card named or not", () => {
  assert.deepEqual(pick(readEmail(both("R500.00 withdrawn from card a/c..555666 using card..3344 @ Nowhere ATM. 14May 10:37", "Avail R9.")), "what", "cents", "card", "merchant", "available"), ["withdrawal", -50000, "3344", "Nowhere ATM", 900]);
  assert.deepEqual(pick(readEmail(both("R500.00 withdrawn from card a/c..555666 @ 000 ATM. 14May 10:37")), "what", "card", "merchant"), ["withdrawal", "", "000 ATM"]);
});

test("a reversal is money back, names no shop and gives no balance", () => {
  for (const [s, card] of [["REVERSAL of R75.10 for goods purchased from Cheque a/c..111222 using card..3344. 14May 05:26", "3344"], ["REVERSAL of R75.10 for goods purchased from Cheque a/c..111222.  9May 00:00", ""]])
    assert.deepEqual(pick(readEmail(both(s)), "kind", "what", "cents", "tail", "card", "merchant", "available"), ["notice", "reversal", 7510, "111222", card, "", null]);
});

test("a day has no year, so it is the one nearest to when the email came", () => {
  const on = (said, came) => readEmail({ subject: `FNB:-) R1.00 paid from Cheque a/c..111222 @ Eft. ${said} 23:59`, snippet: "", at: Date.parse(came) }).on;
  assert.equal(on("31Dec", "2032-01-01T03:00:00Z"), "2031-12-31");
  assert.equal(on("1Jan", "2031-12-31T22:30:00Z"), "2032-01-01");
  assert.equal(on("29Feb", "2032-03-01T03:00:00Z"), "2032-02-29");
  // A day that isn't one, or is weeks away, is not understood: unsorted.
  for (const [said, came] of [["31Feb", "2032-03-01T03:00:00Z"], ["14Xyz", "2031-05-14T03:00:00Z"], ["14Jan", "2031-05-14T03:00:00Z"]]) assert.equal(on(said, came), "");
});

test("a list of debit orders stays one unsorted email: nothing in it is guessed", () => {
  const item = (n, cut = "") => `FNB:-) R${n}.00 paid from Cheque a/c..111222 @ Eft. Avail R9. Ref.Pretend ${n}. 14May 00:00${cut}`;
  for (const snippet of [`Dear customer * ${item(10)} * ${item(20)} Please do NOT reply`, `Dear customer * ${item(10)} * FNB:-) R20.00 paid from`, `Dear customer * ${item(10)}`, `Dear customer * FNB:-) R10.00 paid from Cheque`]){
    const e = readEmail({ subject: "Payments for 14 May", snippet, at: AT });
    assert.equal(e.kind, "unsorted"); assert.deepEqual(bare(e), NONE, snippet);
  }
  // A list of one, whole to its closing words, is a notice like any other.
  const e = readEmail({ subject: "Payments for 14 May", snippet: `Dear customer * ${item(10)} Please do NOT reply to this`, at: AT });
  assert.deepEqual(pick(e, "kind", "what", "cents", "merchant", "available"), ["notice", "payment", -1000, "Pretend 10", 900]);
});

test("the bank's own words in a form not known are unsorted, with no amount taken from them", () => {
  for (const s of ["Payment Link created from Cheque a/c..111222 To A Person..123456 @ Online Banking. 14May 11:19", "R50.00 is waiting for you! Tap to borrow", "R1.00 reserved for purchase @ X from Cheque", "$5.00 paid from Cheque a/c..111222 @ Eft. 14May 11:19"]){
    const e = readEmail(both(s));
    assert.equal(e.kind, "unsorted", s); assert.deepEqual(bare(e), NONE, s);
  }
});

test("the balance is taken only from the notice's own sentence", () => {
  const s = "R10.00 reserved for purchase @ Moonbeam from Cheque a/c..111222 using card..3344. 14May 13:26", e = both(s, "Avail R5.");
  assert.equal(readEmail({ ...e, snippet: e.snippet.replace("R10.00", "R11.00") }).available, null);
  assert.equal(readEmail({ ...e, snippet: "" }).available, null);
  assert.equal(readEmail({ ...e, snippet: "Avail R5." }).available, null);
  assert.equal(readEmail(both(s, "Avail R-12.")).available, -1200);
  assert.equal(readEmail(both(s, "Avail R1 234.56.")).available, 123456);
});

test("any other email: one amount and a due date, or none", () => {
  const read = (subject, snippet = "") => pick(readEmail({ subject, snippet, at: AT }), "kind", "cents", "currency", "due");
  assert.deepEqual(read("Your May bill", "Amount due R1 250.75, payable by 25 May"), ["unsorted", 125075, "ZAR", "2031-05-25"]);
  assert.deepEqual(read("Receipt for £12", "You paid £12.00 at Lantern"), ["unsorted", 1200, "GBP", ""]);
  assert.deepEqual(read("Your plan renews on 2 June 2031", "$1,099.00 a year"), ["unsorted", 109900, "USD", "2031-06-02"]);
  assert.deepEqual(read("Due 2031-06-01", "ZAR 80"), ["unsorted", 8000, "ZAR", "2031-06-01"]);
  assert.deepEqual(read("Payment due: 03/06/2031"), ["unsorted", null, "", "2031-06-03"]);
  // Two amounts are no answer, and a letter R inside a word is no rand.
  assert.deepEqual(read("Invoice", "Was R100, now R80")[1], null);
  assert.deepEqual(read("Order FR200 and R2D2", "PR 5")[1], null);
  assert.deepEqual(read("Hello"), ["unsorted", null, "", ""]);
});

test("odd input is read as unsorted, and quickly", () => {
  for (const e of [{ at: AT }, { subject: null, snippet: undefined, at: AT }, { subject: ":-) ", snippet: ":-) :-) ", at: AT }]) assert.equal(readEmail(e).kind, "unsorted");
  const from = Date.now();
  for (const s of ["R1.00 paid from " + "a/c..1 from ".repeat(60), "R" + "1 ".repeat(150), "R1.00 reserved for purchase @ " + " from a/c..123".repeat(40), "&#99999999;" + "&#xfffff;".repeat(40)]) readEmail({ subject: "FNB:-) " + s, snippet: s, at: AT });
  assert.ok(Date.now() - from < 500, "it took " + (Date.now() - from) + " ms");
  assert.deepEqual(Object.keys(READERS), ["FNB"]);
});
