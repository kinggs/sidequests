#!/usr/bin/env node
// ken-jou-geld/tools/invent.mjs — an invented bank account, for the tests, the proof and ?mock.
// Nothing here is real or taken from anything real: made-up shops, made-up amounts, a made-up
// account and card. Only the file's shape is the bank's (SPEC.md §3).
//
//   node ken-jou-geld/tools/invent.mjs                  → shared/proofs/seeds/ken-jou-geld-mock.json
//   node ken-jou-geld/tools/invent.mjs --today          the same, ending today: for trying the app
//   node ken-jou-geld/tools/invent.mjs --files <dir>    a CSV zip and three OFX zips (rand, pounds, a card) to
//                                                       upload, ending today, into a folder outside the repo
//
// Open the seed with: ken-jou-geld/?mock&seed=../shared/proofs/seeds/ken-jou-geld-mock.json
// (`--today` rewrites the committed seed; put it back with git before a commit: a test compares it.)

import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chain, readStatement } from "../statement.js";
import { addTag, blank, rerun, setTag, withCurrency, withStarters } from "../engine.js";

export const NUMBER = "10000000001", ABROAD = "20000002", CARD = "123456*7890";
export const MASKED = "123456******0000";   // a card's own number as its file gives it: the end is hidden too
const END = "2026-12-28", DAY = 86400000;
const SHOPS = [["PRETEND GROCER", 9000, 90000], ["MADE UP CAFE", 3500, 16000], ["NOWHERE FUEL STOP", 40000, 95000],
  ["FICTION BOOKS", 12000, 45000], ["IMAGINARY PHARMACY", 5000, 38000], ["TILL*EXAMPLE BAKERY", 2500, 9000], ["SAMPLE HARDWARE", 8000, 120000]];
// The second account, in pounds, at a bank that names itself in its file: OFX only, and plain descriptions.
const SHOPS_GBP = [["INVENTED RAIL", 280, 1900], ["PRETEND CORNER SHOP", 150, 2400], ["MADE UP TEA ROOM", 320, 1450]];
export const POUNDS = { currency: "GBP", bank: "Pretend Bank" };
const MON = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

// The same numbers every time for one seed (mulberry32), so a failing test fails again.
function dice(seed){
  let a = seed >>> 0;
  const next = () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return (lo, hi) => lo + Math.floor(next() * (hi - lo + 1));
}
const iso = ms => new Date(ms).toISOString().slice(0, 10);

// Rows oldest first: { posted, cents, balance, desc }. Every fifth day has two purchases alike to
// the cent, which only the balance and `n` tell apart.
export function invent({ end = END, days = 40, seed = 1, opening = 2500000 } = {}){
  const roll = dice(seed), rows = [];
  let balance = opening;
  const add = (posted, cents, desc) => { balance += cents; rows.push({ posted, cents, balance, desc }); };
  for (let i = days - 1; i >= 0; i--){
    const at = Date.parse(end) - i * DAY, posted = iso(at), dom = Number(posted.slice(8));
    const buy = () => {
      const [name, lo, hi] = SHOPS[roll(0, SHOPS.length - 1)], b = new Date(at - roll(1, 5) * DAY);
      return [-roll(lo, hi), `${name.padEnd(20)}${CARD}  ${String(b.getUTCDate()).padStart(2, "0")} ${MON[b.getUTCMonth()]}`];
    };
    for (let k = roll(1, 4); k > 0; k--) add(posted, ...buy());
    if (i % 5 === 0){ const twin = buy(); add(posted, ...twin); add(posted, ...twin); }
    if (dom === 1) add(posted, -950000, "DEBIT ORDER EXAMPLE LANDLORD REF" + roll(1000, 9999));
    if (dom === 3) add(posted, -69900, "DEBIT ORDER PRETEND INTERNET");
    if (dom === 25) add(posted, 3200000, "SALARY MADE UP EMPLOYER");
    if (dom === 26) add(posted, -400000, "TRANSFER TO CREDIT CARD");
    if (dom === 27) add(posted, 21500, "REFUND FICTION BOOKS");
  }
  return rows;
}

export function inventPounds({ end = END, days = 24, seed = 2, opening = 90000 } = {}){
  const roll = dice(seed), rows = [];
  let balance = opening;
  for (let i = days - 1; i >= 0; i--){
    const posted = iso(Date.parse(end) - i * DAY), add = (cents, desc) => { balance += cents; rows.push({ posted, cents, balance, desc }); };
    if (i === 0 || roll(0, 1)){ const [name, lo, hi] = SHOPS_GBP[roll(0, SHOPS_GBP.length - 1)]; add(-roll(lo, hi), name); }
    if (i === 12) add(45000, "PAYMENT FROM MADE UP CLIENT");
  }
  return rows;
}

// The credit card, as its bank writes one: a statement like any other but for its masked number, with plain
// descriptions and a balance below zero. `paid` is the other account's rows: each transfer to the card in
// them arrives here a day later.
export function inventCard(paid, { end = END, days = 9, seed = 3, opening = -650000 } = {}){
  const roll = dice(seed), rows = [];
  let balance = opening;
  const add = (posted, cents, desc) => { balance += cents; rows.push({ posted, cents, balance, desc }); };
  for (let i = days - 1; i >= 0; i--){
    const at = Date.parse(end) - i * DAY, posted = iso(at);
    for (const r of paid) if (r.desc === "TRANSFER TO CREDIT CARD" && Date.parse(r.posted) === at - DAY) add(posted, -r.cents, "THANK YOU MADE UP BANK");
    for (let k = roll(1, 3); k > 0; k--){ const [name, lo, hi] = SHOPS[roll(0, SHOPS.length - 1)]; add(posted, -roll(lo, hi), name + " SOMEWHERE"); }
  }
  return rows;
}

const plain = c => (c < 0 ? "-" : "") + Math.floor(Math.abs(c) / 100) + "." + String(Math.abs(c) % 100).padStart(2, "0");
// The bank's two files, newest first, as it writes them.
export function toCsv(rows, number = NUMBER){
  const last = plain(rows[rows.length - 1].balance);
  return ["ACCOUNT TRANSACTION HISTORY", "", "Name:, Invented, Person", `Account:, ${number}, [Pretend]`, `Balance:, ${last}, ${last}`, "",
    "Date, Amount, Balance, Description",
    ...[...rows].reverse().map(r => `${r.posted.replace(/-/g, "/")}, ${plain(r.cents)}, ${plain(r.balance)}, ${r.desc}`)].join("\n") + "\n";
}
export function toOfx(rows, number = NUMBER, { currency = "ZAR", bank = "" } = {}){
  const d = s => s.replace(/-/g, ""), last = rows[rows.length - 1];
  return ["OFXHEADER:100", "DATA:OFXSGML", "VERSION:102", "SECURITY:NONE", "ENCODING:USASCII", "CHARSET:1252", "COMPRESSION:NONE", "OLDFILEUID:NONE", "NEWFILEUID:NONE", "",
    "<OFX>", ...(bank ? ["<SIGNONMSGSRSV1>", "<SONRS>", "<FI>", `<ORG>${bank}`, "<FID>0000", "</FI>", "</SONRS>", "</SIGNONMSGSRSV1>"] : []), "<BANKMSGSRSV1>", "<STMTTRNRS>", "<STMTRS>", `<CURDEF>${currency}`, "<BANKACCTFROM>", "<BANKID>000000", `<ACCTID>${number}`, "<ACCTTYPE>CHECKING", "</BANKACCTFROM>",
    "<BANKTRANLIST>", `<DTSTART>${d(rows[0].posted)}`, `<DTEND>${d(last.posted)}`,
    ...[...rows].reverse().flatMap((r, i) => ["<STMTTRN>", `<TRNTYPE>${r.cents < 0 ? "DEBIT" : "CREDIT"}`, `<DTPOSTED>${d(r.posted)}`, `<TRNAMT>${plain(r.cents)}`,
      `<FITID>INVENTED${String(rows.length - i).padStart(24, "0")}`, `<MEMO>${r.desc.replace(/ {2,}/g, "   ").replace(/&/g, "&amp;")}`, "</STMTTRN>"]),
    "</BANKTRANLIST>", "<LEDGERBAL>", `<BALAMT>${plain(last.balance)}`, `<DTASOF>${d(last.posted)}`, "</LEDGERBAL>", "</STMTRS>", "</STMTTRNRS>", "</BANKMSGSRSV1>", "</OFX>"].join("\n") + "\n";
}

// A zip as the bank packs it: sizes left out of the local header and written after the data.
export function zip(files){
  const locals = [], central = [];
  let at = 0;
  for (const [name, text] of Object.entries(files)){
    const raw = Buffer.isBuffer(text) ? text : Buffer.from(text, "latin1"), data = zlib.deflateRawSync(raw), n = Buffer.from(name), crc = zlib.crc32(raw);
    const head = Buffer.alloc(30); head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(0x0808, 6); head.writeUInt16LE(8, 8); head.writeUInt16LE(n.length, 26);
    const after = Buffer.alloc(16); after.writeUInt32LE(0x08074b50, 0); after.writeUInt32LE(crc, 4); after.writeUInt32LE(data.length, 8); after.writeUInt32LE(raw.length, 12);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0808, 8); c.writeUInt16LE(8, 10);
    c.writeUInt32LE(crc, 16); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(at, 42);
    locals.push(head, n, data, after); central.push(c, n);
    at += head.length + n.length + data.length + after.length;
  }
  const dir = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(files).length, 8); end.writeUInt16LE(Object.keys(files).length, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...locals, dir, end]);
}

// A seed in the app's export shape: the statement as if uploaded at `end`, with everything but the
// last week already reviewed: by rules where there is one, else by hand. One lens is on trial, filled
// with guesses.
export async function mockSeed({ end = END } = {}){
  const st = await readStatement(Buffer.from(toCsv(invent({ end }))), NUMBER + ".csv", { currency: "ZAR", bank: "FNB" });
  const gb = await readStatement(Buffer.from(toOfx(inventPounds({ end }), ABROAD, POUNDS)), ABROAD + ".ofx"), gbUpload = gb.sha256.slice(0, 32);
  const at = Date.parse(end) + 9 * 3600000, upload = st.sha256.slice(0, 32), week = iso(Date.parse(end) - 6 * DAY);
  const TAGS = { "PRETEND GROCER": "groceries", "MADE UP CAFE": "eating out", "TILL*EXAMPLE BAKERY": "eating out", "NOWHERE FUEL STOP": "car" };
  const lens = (id, name, tags, state, asked, order) => ({ id, name, tags, asked, state, builtin: false, order });
  const lenses = [lens("what", "What", ["groceries", "eating out", "car", "home", "health"], "kept", true, 1), lens("who", "Who", ["ann", "ben"], "trial", false, 4)];
  const rule = (id, order, when, tags) => ({ id, name: Object.values(Object.values(when)[0])[0], on: "line", when, then: { tags, review: true }, enabled: true, order, from: { how: "tag", at: at - 20 * DAY } });
  const rules = [rule("cafe", 1, { merchant: { starts: "MADE UP CAFE" } }, ["eating out"]), rule("rent", 2, { desc: { starts: "DEBIT ORDER EXAMPLE LANDLORD" } }, ["home", "recurring"]),
    rule("card", 3, { desc: { starts: "TRANSFER TO CREDIT CARD" } }, ["transfer"]),
    rule("fare", 4, { desc: { starts: "INVENTED RAIL" }, cents: { max: 1000, currency: "GBP" } }, ["car"])];
  const all = withStarters(lenses), noted = new Map();
  const lines = withCurrency([...st.lines, ...gb.lines], id => id === gb.account.id ? "GBP" : "ZAR");
  for (const l of lines){
    let a = blank("line");
    if (l.merchant === "PRETEND GROCER") a = setTag(a, l.cents < -50000 ? "ann" : "ben", "guess", all);
    if (l.posted < week && !/MADE UP CAFE|LANDLORD|^TRANSFER|INVENTED RAIL/.test(l.desc)){
      a = { ...a, status: "reviewed", statusBy: "me" };
      if (TAGS[l.merchant]) a = addTag(a, TAGS[l.merchant], all);
      if (/^REFUND/.test(l.desc)) a = { ...addTag(a, "refund", all), note: "An invented note: the book was a duplicate." };
    }
    if (a.status !== "new" || Object.keys(a.tags).length) noted.set(l.id, a);
  }
  for (const { id, ann } of rerun(lines, id => noted.get(id), rules, all)) noted.set(id, ann);
  const annotations = [...noted].map(([id, a]) => ({ id, ...a }));
  return { app: "ken-jou-geld", mine: {
    accounts: [st.account, gb.account],
    uploads: [{ id: upload, account: st.account.id, at, format: st.format, sha256: st.sha256, lines: st.lines.length, from: st.from, to: st.to, added: st.lines.length, known: 0, chainOk: chain(st.lines).ok },
      { id: gbUpload, account: gb.account.id, at, format: gb.format, sha256: gb.sha256, lines: gb.lines.length, from: gb.from, to: gb.to, added: gb.lines.length, known: 0, chainOk: null }],
    lines: [...st.lines.map(l => ({ ...l, upload })), ...gb.lines.map(l => ({ ...l, upload: gbUpload }))],
    balances: [{ id: "invented-pounds", account: gb.account.id, ...gb.closing, source: "upload", ref: gbUpload, after: gb.lines.at(-1).id }],
    annotations, lenses, rules,
    feeds: [st, gb].map(({ account: { id } }) => ({ id: "statement-" + id, kind: "statement", account: id, lastTry: at, lastOk: at, lastError: "" }))
  } };
}
export const seedText = seed => JSON.stringify(seed, null, 1) + "\n";
export const SEED = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../shared/proofs/seeds/ken-jou-geld-mock.json");

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href){
  const today = iso(Date.now()), files = process.argv.indexOf("--files");
  if (files > 0){
    const dir = path.resolve(process.argv[files + 1] || ""), repo = path.resolve(path.dirname(SEED), "../../..");
    if (!process.argv[files + 1] || dir === repo || dir.startsWith(repo + path.sep)) throw new Error("Give a folder outside the repository: statement files stay out of it, invented ones too.");
    fs.mkdirSync(dir, { recursive: true });
    const rows = invent({ end: today });
    fs.writeFileSync(path.join(dir, "invented-csv.zip"), zip({ [NUMBER + ".csv"]: toCsv(rows) }));
    fs.writeFileSync(path.join(dir, "invented-ofx.zip"), zip({ [NUMBER + ".ofx"]: toOfx(rows) }));
    fs.writeFileSync(path.join(dir, "invented-pounds.zip"), zip({ [ABROAD + ".ofx"]: toOfx(inventPounds({ end: today }), ABROAD, POUNDS) }));
    fs.writeFileSync(path.join(dir, "invented-card.zip"), zip({ [MASKED.replace(/\*/g, "_") + ".ofx"]: toOfx(inventCard(rows, { end: today, days: 40 }), MASKED) }));
    console.log("Wrote invented-csv.zip, invented-ofx.zip, invented-pounds.zip and invented-card.zip to " + dir);
  } else {
    fs.writeFileSync(SEED, seedText(await mockSeed(process.argv.includes("--today") ? { end: today } : {})));
    console.log("Wrote " + SEED);
  }
}
