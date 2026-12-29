// node --test. Invented files only (tools/invent.mjs): nothing here is, or comes from, a real one.
import assert from "node:assert/strict";
import fs from "node:fs";
import { describe, test } from "node:test";
import { StatementError, chain, decode, readStatement, sentTo, splitCard, toCents, toDate, unzip } from "./statement.js";
import { gaps } from "./engine.js";
import { ABROAD, MASKED, NUMBER, POUNDS, SEED, invent, inventCard, inventPounds, mockSeed, seedText, toCsv, toOfx, zip } from "./tools/invent.mjs";

const rows = invent();
const csv = (r = rows, n) => readStatement(Buffer.from(toCsv(r, n), "latin1"), "x.csv");
const ofx = (r = rows, n) => readStatement(Buffer.from(toOfx(r, n), "latin1"), "x.ofx");
const ids = st => st.lines.map(l => l.id);
// What an upload adds to a store: the lines whose ids aren't there (index.html's upload).
const adds = (store, st) => st.lines.filter(l => !store.some(s => s.id === l.id));
const refused = (p, re) => assert.rejects(p, e => e instanceof StatementError && re.test(e.message));

describe("the file", () => {
  test("a zip packed as the bank packs it, CSV and OFX, and the bare files", async () => {
    const a = await readStatement(zip({ [NUMBER + ".csv"]: toCsv(rows) }), "download.zip"), b = await readStatement(zip({ [NUMBER + ".ofx"]: toOfx(rows) }), "download.zip");
    assert.equal(a.format, "csv"); assert.equal(b.format, "ofx");
    assert.deepEqual(ids(a), ids(await csv())); assert.deepEqual(ids(b), ids(await ofx()));
  });
  test("told apart by what is in it, not by its name", async () => {
    assert.equal((await readStatement(Buffer.from(toOfx(rows)), "statement.csv")).format, "ofx");
    assert.deepEqual([(await csv()).reader, (await ofx()).reader], ["FNB CSV", "OFX"]);
    assert.equal((await readStatement(Buffer.from(toCsv(rows)), "statement.ofx")).format, "csv");
  });
  test("Windows-1252 and UTF-8 read alike, so the ids do too", async () => {
    const r = [{ posted: "2026-12-01", cents: -100, balance: 900, desc: "CAFÉ MADE UP & CO" }];
    assert.equal(decode(new Uint8Array([0x43, 0xc9, 0x20, 0x80])), "CÉ €");
    const a = await csv(r), b = await ofx(r), c = await readStatement(Buffer.from(toCsv(r), "utf8"), "x.csv");
    assert.equal(a.lines[0].desc, "CAFÉ MADE UP & CO");
    assert.deepEqual(ids(a), ids(b)); assert.deepEqual(ids(a), ids(c));
  });
  test("refused whole, in words: not a statement, an empty one, a bad row, two in a zip, a broken zip", async () => {
    const at = Buffer.from(toCsv(rows)).toString();
    await refused(readStatement(Buffer.from("hello"), "x.csv"), /isn't a statement/);
    await refused(readStatement(Buffer.from(at.split("Description\n")[0] + "Description\n"), "x.csv"), /no lines/);
    await refused(readStatement(Buffer.from(at + "2026/12/01, lots, 5.00, SHOP\n"), "x.csv"), /nothing was taken/);
    await refused(readStatement(Buffer.from(at + "2026/13/01, 1.00, 5.00, SHOP\n"), "x.csv"), /nothing was taken/);
    await refused(readStatement(Buffer.from(toOfx(rows).replace(/<TRNAMT>.*/, "<TRNAMT>")), "x.ofx"), /nothing was taken/);
    await refused(readStatement(zip({ "a.csv": at, "b.csv": at }), "x.zip"), /2 statements/);
    await refused(readStatement(zip({ "a.txt": at }), "x.zip"), /no CSV or OFX/);
    await refused(readStatement(zip({ "a.csv": at }).subarray(0, 300), "x.zip"), /damaged/);
  });
  test("a zip's own files come out byte for byte", async () => {
    const [f] = await unzip(new Uint8Array(zip({ "a.csv": "abc" })));
    assert.equal(f.name, "a.csv"); assert.equal(Buffer.from(f.bytes).toString(), "abc");
  });
});

describe("the readers", () => {
  test("dates, with no time zone applied", () => {
    for (const s of ["2026/12/01", "2026-12-01", "20261201", "20261201000000", "20261201000000.000[+2:SAST]"]) assert.equal(toDate(s), "2026-12-01", s);
    for (const s of ["2026/02/30", "01/12/2026", "", "202612011"]) assert.equal(toDate(s), null, s);
  });
  test("cents, never through a float", () => {
    const say = { "-12.30": -1230, "0.29": 29, "1234567.89": 123456789, "1,234.50": 123450, "12,50": 1250, "1,234": 123400, "+5": 500, "-0.00": 0, "1 000.5": 100050, ".5": 50 };
    for (const [s, c] of Object.entries(say)) assert.equal(toCents(s), c, s);
    for (const s of ["", "-", "R5", "1.234", "1e3"]) assert.equal(toCents(s), null, s);
  });
  test("a card line splits into merchant, card and day bought; the rest stay whole", () => {
    assert.deepEqual(splitCard("TILL*EXAMPLE BAKERY 123456*7890  27 DEC", "2026-12-29"), { shape: "card", merchant: "TILL*EXAMPLE BAKERY", card: "7890", bought: "2026-12-27" });
    assert.equal(splitCard("PRETEND GROCER      123456******7890  27 DEC", "2026-12-29").card, "7890");
    for (const d of ["TRANSFER TO CREDIT CARD", "DEBIT ORDER 1234 27 DEC", "SHOP 123456*7890 27 XYZ"]) assert.equal(splitCard(d, "2026-12-29").shape, "other", d);
  });
  test("the year bought is the latest not after the posting date", () => {
    const on = (d, posted) => splitCard(`SHOP 123456*7890 ${d}`, posted).bought;
    assert.equal(on("30 DEC", "2027-01-02"), "2026-12-30");
    assert.equal(on("02 JAN", "2027-01-02"), "2027-01-02");
    assert.equal(on("29 FEB", "2028-03-02"), "2028-02-29");
    assert.equal(on("29 FEB", "2027-03-02"), "2024-02-29");
    assert.equal(on("31 FEB", "2027-03-02"), null);
  });
});

describe("a line's id", () => {
  test("the same from the CSV and the OFX, and different for every line", async () => {
    const a = await csv(), b = await ofx();
    assert.deepEqual(ids(a), ids(b));
    assert.equal(new Set(ids(a)).size, rows.length);
    assert.equal(a.account.id, b.account.id);
    assert.ok(a.lines.some(l => l.n === 2), "the generator makes twins");
  });
  test("depends on the account, and never on the bank's id", async () => {
    const other = await csv(rows, "10000000002");
    const mine = new Set(ids(await csv()));
    assert.ok(ids(other).every(i => !mine.has(i)));
    const renamed = await readStatement(Buffer.from(toOfx(rows).replace(/INVENTED/g, "RENAMED")), "x.ofx");
    assert.deepEqual(ids(renamed), ids(await ofx()));
  });
  test("the account's number is in nothing that would be stored", async () => {
    const { lines, account } = await csv();
    assert.ok(!JSON.stringify({ lines, account }).includes(NUMBER));
    assert.equal(account.name, "cheque 0001");
  });
  test("is as it always was, whatever the bank: stored lines hang on it", async () => {
    const st = await csv();
    assert.equal(st.account.id, "8ccd21d33850caf0"); assert.equal(st.lines[0].id, "0287d69464c17aa87aa489412a46c61f");
    const told = await readStatement(Buffer.from(toCsv(rows)), "x.csv", { currency: "USD", bank: "Another" });
    assert.equal(told.account.id, st.account.id); assert.deepEqual(ids(told), ids(st));
  });
  test("a third twin arriving later the same day leaves the first two as they were", async () => {
    const day = [1, 2, 3].map(i => ({ posted: "2026-12-01", cents: -500, balance: 10000 - 500 * i, desc: "MADE UP CAFE" }));
    const noon = await csv(day.slice(0, 2)), night = await csv(day);
    assert.deepEqual(ids(night).slice(0, 2), ids(noon));
    assert.deepEqual(adds(noon.lines, night).map(l => l.balance), [8500]);
  });
});

describe("bank and currency: from the file, or asked", () => {
  const read = (text, asked) => readStatement(Buffer.from(text), "x.ofx", asked), gbp = toOfx(inventPounds(), ABROAD, POUNDS);
  const of = ({ account: { name, bank, currency } }) => [name, bank, currency];
  test("a CSV says neither, and takes the answers", async () => {
    assert.deepEqual(of(await csv()), ["cheque 0001", "", ""]);
    assert.deepEqual(of(await readStatement(Buffer.from(toCsv(rows)), "x.csv", { currency: "USD", bank: "FNB" })), ["FNB cheque 0001", "FNB", "USD"]);
  });
  test("an OFX says its currency, and its bank where it can; what it says beats an answer", async () => {
    assert.deepEqual(of(await ofx()), ["cheque 0001", "", "ZAR"]);
    assert.deepEqual(of(await read(gbp)), ["Pretend Bank cheque 0002", "Pretend Bank", "GBP"]);
    assert.deepEqual(of(await read(gbp, { currency: "ZAR", bank: "FNB" })), ["Pretend Bank cheque 0002", "Pretend Bank", "GBP"]);
    assert.deepEqual(of(await read(gbp.replace("<CURDEF>GBP", "<CURDEF>").replace("<ORG>Pretend Bank", "<ORG>3000"))), ["cheque 0002", "", ""]);
  });
  test("whole numbers of the currency's own smallest unit", async () => {
    const yen = await read(gbp.replace("<CURDEF>GBP", "<CURDEF>JPY").replace(/<(TRNAMT|BALAMT)>(-?\d+)\.\d\d/g, "<$1>$2.00")), pounds = await read(gbp);
    assert.deepEqual(yen.lines.map(l => l.cents), pounds.lines.map(l => Math.trunc(l.cents / 100)));
    assert.equal(toCents("1500", 0), 1500); assert.equal(toCents("1500.00", 0), 1500); assert.equal(toCents("1500.50", 0), null);
    assert.equal(toCents("1.234", 3), 1234); assert.equal(toCents("-1.2", 3), -1200); assert.equal(toCents("1,234", 3), null); assert.equal(toCents("1.000"), null);
  });
  test("a file that would mix currencies or accounts is refused", async () => {
    await refused(read(gbp.replace("</STMTTRN>", "<CURRENCY>\n<CURRATE>1\n<CURSYM>EUR\n</CURRENCY>\n</STMTTRN>")), /is in EUR/);
    assert.ok(await read(gbp.replace("</STMTTRN>", "<ORIGCURRENCY>\n<CURRATE>1\n<CURSYM>EUR\n</ORIGCURRENCY>\n</STMTTRN>")));
    await refused(read(gbp.replace("</STMTRS>", "</STMTRS>\n<STMTRS>\n</STMTRS>")), /holds 2 accounts/);
  });
});

describe("a card's file: a masked number", () => {
  const card = inventCard(rows, { end: "2026-12-28" }), text = toOfx(card, MASKED), read = (t = text, o) => readStatement(Buffer.from(t), "x.ofx", o);
  test("is a credit card, whatever the file says it is, and named without the zeros", async () => {
    assert.match(text, /<ACCTTYPE>CHECKING/); assert.doesNotMatch(text, /CCSTMTRS/);
    const st = await read();
    assert.deepEqual([st.masked, st.account.type, st.account.name], [true, "credit", "credit card"]);
    assert.equal((await read(text, { bank: "FNB" })).account.name, "FNB credit card");
    assert.equal((await read(toOfx(card, "123456******4321"))).account.name, "credit card 4321");
    assert.equal((await readStatement(Buffer.from(toCsv(card, MASKED)), "x.csv")).account.type, "credit");
    assert.ok(st.closing.cents < 0);
  });
  test("a full number is not masked, and is typed as before", async () => {
    const st = await ofx();
    assert.deepEqual([st.masked, st.account.type, st.account.id], [false, "cheque", st.key]);
    assert.equal((await readStatement(Buffer.from(text.replace("CHECKING", "SAVINGS").replace(MASKED, NUMBER)), "x.ofx")).account.type, "savings");
  });
  test("keeps the id it had before cards were known: a stored card's lines hang on it", async () => {
    const st = await read();
    assert.equal(st.account.id, "09f936b6f68d351d"); assert.equal(st.lines[0].id, "7581111768255a565ebc4e174d685296");
  });
  test("a number only in the file's name counts as masked too, and a date after a full one doesn't", async () => {
    const bare = toCsv(card).replace(/^Account:.*$/m, "");
    const st = await readStatement(zip({ [MASKED.replace(/\*/g, "_") + ".csv"]: bare }), "x.zip");
    assert.deepEqual([st.masked, st.key], [true, (await read()).key]);
    const full = await readStatement(zip({ [NUMBER + "_2026.csv"]: bare }), "x.zip");
    assert.deepEqual([full.masked, full.key], [false, (await csv()).key]);
  });
  test("sent to another account, its lines are that account's: the same there every time, and never the first one's", async () => {
    const a = await read(), b = await read(text, { into: "second-card" });
    assert.equal(b.key, a.key); assert.equal(b.account.id, "second-card");
    assert.ok(b.lines.every(l => l.account === "second-card") && ids(b).every(i => !ids(a).includes(i)));
    assert.deepEqual(ids(await read(text, { into: "second-card" })), ids(b));
    assert.deepEqual(ids(await read(text, { into: a.key })), ids(a));
    const later = await read(toOfx(card.slice(4), MASKED), { into: "second-card" });
    assert.equal(adds(b.lines, later).length, 0);
  });
  test("goes where the last one like it was sent, else to its own, else nowhere yet", () => {
    const at = o => sentTo("k", new Map(Object.entries(o)));
    assert.equal(at({}), ""); assert.equal(at({ other: {} }), "");
    assert.equal(at({ k: {}, other: {} }), "k");
    assert.equal(at({ k: {}, b: { files: { k: 5 } } }), "b");
    assert.equal(at({ k: { files: { k: 9 } }, b: { files: { k: 5 } } }), "k");
    assert.equal(at({ b: { files: { another: 9 } } }), "");
  });
});

describe("the three proofs: what an upload adds", () => {
  test("the same file twice adds nothing", async () => {
    assert.equal(adds((await csv()).lines, await csv()).length, 0);
    assert.equal(adds((await ofx()).lines, await ofx()).length, 0);
  });
  test("a CSV after an OFX of the same days adds nothing, and the other way round", async () => {
    assert.equal(adds((await ofx()).lines, await csv()).length, 0);
    assert.equal(adds((await csv()).lines, await ofx()).length, 0);
  });
  test("two overlapping files add only the new lines, wherever the first one was cut", async () => {
    const whole = await csv();
    for (let cut = 1; cut < rows.length; cut += 7){
      const first = await csv(rows.slice(0, cut)), second = await csv(rows.slice(Math.max(0, rows.findIndex(r => r.posted === rows[Math.max(0, cut - 10)].posted))));
      const added = adds(first.lines, second);
      assert.equal(added.length, rows.length - cut, "cut at " + cut);
      const both = [...first.lines, ...added];
      assert.deepEqual(new Set(both.map(l => l.id)), new Set(ids(whole)));
      assert.ok(chain(both).ok, "and the balance adds up, cut at " + cut);
    }
  });
});

describe("the balance chain", () => {
  test("holds over the whole file, in any order it is handed over", async () => {
    const { lines } = await csv();
    assert.deepEqual(chain(lines), { ok: true, checked: rows.length - 1, breaks: [] });
    assert.ok(chain([...lines].reverse()).ok);
  });
  test("a missing line is one break, with the lines either side and the cents", async () => {
    const { lines } = await csv();
    for (const i of [5, 40, lines.length - 2]){
      const { ok, breaks } = chain(lines.filter((_, k) => k !== i));
      assert.equal(ok, false);
      assert.equal(breaks.length, 1, "without line " + i);
      assert.equal(breaks[0].cents, lines[i].cents);
    }
  });
  test("a missing stretch of days is one break, and healed by the file that has them", async () => {
    const { lines } = await csv();
    const gap = lines.filter(l => l.posted < "2026-12-03" || l.posted > "2026-12-09"), { breaks } = chain(gap);
    assert.equal(breaks.length, 1);
    assert.ok(breaks[0].from < "2026-12-03" && breaks[0].to > "2026-12-09");
    assert.ok(chain([...gap, ...lines.filter(l => !gap.includes(l))]).ok);
  });
  test("lines from an OFX have no balance: their amounts are carried", async () => {
    const a = await csv(), b = await ofx(), half = rows.length >> 1;
    const mixed = a.lines.map((l, i) => i > half ? l : b.lines[i]);
    assert.ok(chain(mixed).ok); assert.ok(chain(mixed).checked > 0);
    assert.ok(chain(a.lines.map((l, i) => i % 3 ? l : b.lines[i])).ok);
    assert.equal(chain(a.lines.map((l, i) => i % 3 ? l : b.lines[i]).filter((_, i) => i !== 20)).ok, false);
    assert.deepEqual(chain(b.lines), { ok: true, checked: 0, breaks: [] });
    for (const lines of [a.lines, mixed, a.lines.filter((_, i) => i !== 20), a.lines.filter(l => l.posted < rows[30].posted || l.posted > rows[60].posted)])
      assert.deepEqual(gaps(a.account.id, lines, []).map(({ account, source, ...g }) => g), chain(lines).breaks);
  });
  test("a first day that arrives in two files, the older half second, is still whole", async () => {
    const day = [-100, -200, 700, -50].map((cents, i, all) => ({ posted: "2026-12-01", cents, balance: 10000 + all.slice(0, i + 1).reduce((a, b) => a + b, 0), desc: "SHOP " + i }));
    const late = await csv(day.slice(2)), whole = await csv(day);
    assert.ok(chain([...late.lines, ...adds(late.lines, whole)]).ok);
    // engine.js walks the same facts for Today: the two must agree.
    assert.deepEqual(gaps(late.account.id, [...late.lines, ...adds(late.lines, whole)], []), []);
  });
  test("a one-day file is read the right way round from its balances", async () => {
    const day = rows.filter(r => r.posted === rows.at(-1).posted);
    assert.ok(day.length > 2);
    const newest = toCsv(day), head = newest.split("Description\n")[0] + "Description\n", oldest = head + newest.slice(head.length).trim().split("\n").reverse().join("\n") + "\n";
    assert.deepEqual(ids(await readStatement(Buffer.from(oldest), "x.csv")), ids(await csv(day)));
  });
});

test("the committed ?mock seed is what the generator makes", async () => {
  assert.equal(fs.readFileSync(SEED, "utf8"), seedText(await mockSeed()));
});
