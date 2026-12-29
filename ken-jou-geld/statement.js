// ken-jou-geld/statement.js — a bank's statement file in, plain lines out (SPEC.md §3).
//
// Pure: no page, no cloud, nothing stored. Runs in the browser and under `node --test`.
//
//   const st = await readStatement(bytes, "download.zip", { currency, bank, into });
//     { format: "csv" | "ofx", reader, sha256, key, masked, account: { id, name, bank, type, currency },
//       from, to, lines, closing }           // closing: { on, cents } from an OFX, else null
//   `reader` names the code that read it: an OFX is read alike from any bank, a CSV only as FNB writes it.
//   `key` is a hash of the number the file gives, and the account's id unless `into` names another.
//   `masked`: the number has digits hidden, as a card's has, so two cards can share a key and the
//   app asks where the file goes. sentTo(key, accounts) is where the last one like it went.
//   A file may not name its bank (`bank` is "") and a CSV never names its currency (`currency` is ""):
//   the app asks once, for a new account, and reads the file again with the answers. What the
//   file says itself always wins.
//   lines, oldest first, as SPEC.md §7 stores them: { id, account, posted, cents, desc, n, seq,
//       shape, merchant, card, bought, balance, bankId }
//   chain(lines)                              // one account's stored lines: does the balance add up?
//     { ok, checked, breaks: [{ after, before, cents }] }
//
// A file that can't be read whole is refused whole (a StatementError with a plain sentence): a
// line skipped quietly is the one mistake nobody would ever see.

import { decimals } from "./engine.js";

export class StatementError extends Error {}
const refuse = msg => { throw new StatementError(msg); };

// What each type of account is called.
export const TYPES = { cheque: "cheque", credit: "credit card", savings: "savings" };

// ---- the file: a zip as the bank gives it, or the statement itself ----

const isZip = b => b.length > 3 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 3 && b[3] === 4;

async function inflate(bytes){
  const out = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(out).arrayBuffer());
}

// The files in a zip, read from its central directory: FNB's zips leave the sizes out of the
// local headers (they follow the data), so walking the file from the front doesn't work.
export async function unzip(bytes){
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) refuse("That zip is damaged or only half downloaded.");
  const files = [];
  try {
    let at = v.getUint32(end + 16, true);
    for (let i = v.getUint16(end + 10, true); i > 0; i--){
      if (v.getUint32(at, true) !== 0x02014b50) refuse("That zip is damaged or only half downloaded.");
      const flags = v.getUint16(at + 8, true), method = v.getUint16(at + 10, true), size = v.getUint32(at + 20, true);
      const nameLen = v.getUint16(at + 28, true), local = v.getUint32(at + 42, true);
      const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLen));
      at += 46 + nameLen + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
      if (name.endsWith("/")) continue;
      if (flags & 1) refuse("That zip has a password. Download the statement without one.");
      if (method !== 0 && method !== 8) refuse("That zip is packed in a way this app can't open.");
      const from = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
      const data = bytes.subarray(from, from + size);
      files.push({ name, bytes: method === 8 ? await inflate(data) : data });
    }
  } catch (e){
    if (e instanceof StatementError) throw e;
    refuse("That zip is damaged or only half downloaded.");
  }
  return files;
}

// Windows-1252 is what the bank writes (its OFX says so). UTF-8 is tried first, strictly: plain
// text reads the same either way, and the CSV and the OFX must come out alike, since a line's id
// hashes its description.
export function decode(bytes){
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
  catch { return new TextDecoder("windows-1252").decode(bytes); }
}

// ---- small readers ----

export const collapse = s => String(s).replace(/\s+/g, " ").trim();
const realDate = (y, m, d) => {
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d
    ? `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}` : null;
};
// 2026/12/01, 2026-12-01, 20261201 and an OFX 20261201120000[+2:SAST]. The day as the bank wrote
// it: no time zone is applied, or a midnight would move a line to the day before.
export function toDate(s){
  const m = String(s).trim().match(/^(\d{4})([/-]?)(\d{2})\2(\d{2})(?:$|\D|\d{6})/);
  return m ? realDate(+m[1], +m[3], +m[4]) : null;
}
// Money to a whole number of the currency's smallest unit (cents, mostly), from the text and never
// through a float. A comma groups thousands, unless it is plainly the decimal ("12,50", which OFX
// allows). More decimals than the currency has are refused, but for the zeros of a yen's "1500.00".
export function toCents(s, places = 2){
  const plain = String(s).replace(/\s/g, "").replace(/^([^.]*),(\d{1,2})$/, "$1.$2").replace(/,/g, "");
  if (places === 3 && /^[^.,]*,\d{3}$/.test(String(s).trim())) return null;   // thousands or a decimal: nobody can say
  const m = plain.match(/^([+-]?)(\d*)(?:\.(\d+))?$/), part = (m && m[3]) || "";
  if (!m || (!m[2] && !part) || part.length > Math.max(places, 2) || /[^0]/.test(part.slice(places))) return null;
  const cents = Number(m[2] || 0) * 10 ** places + Number(part.slice(0, places).padEnd(places, "0"));
  return m[1] === "-" && cents ? -cents : cents;
}

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
// A card purchase: merchant, masked card, day and month bought ("KIOSK 12  400000*1234  27 DEC").
// The year isn't printed: it is the latest that puts the day on or before the posting date.
// Anything else (a debit order, a transfer, a fee) stays whole.
export function splitCard(desc, posted){
  const other = { shape: "other", merchant: "", card: "", bought: null };
  const m = collapse(desc).match(/^(.+?) (\d{4,6}\*+\d{4}) (\d{1,2}) ([A-Za-z]{3})$/);
  const month = m ? MONTHS.indexOf(m[4].toUpperCase()) + 1 : 0;
  if (!month) return other;
  const year = Number(posted.slice(0, 4));
  for (let y = year; y > year - 5; y--){   // five years, for a 29 February
    const bought = realDate(y, month, Number(m[3]));
    if (bought && bought <= posted) return { shape: "card", merchant: m[1], card: m[2].slice(-4), bought };
  }
  return other;
}

// ---- the two formats, each to { number, type, bank, currency, rows, closing } in file order ----

function parseCsv(text, currency){
  const places = decimals(currency);
  const all = text.split(/\r\n|\r|\n/);
  const cells = l => l.split(",").map(x => x.trim());
  const head = all.findIndex(l => /^date,amount,balance,description$/i.test(cells(l).join(",")));
  if (head < 0) return null;
  const acc = all.slice(0, head).map(cells).find(c => /^account:?$/i.test(c[0]));
  const rows = [];
  all.slice(head + 1).forEach((l, i) => {
    if (!l.trim()) return;
    // Three commas, then the description, whatever is in it.
    const m = l.match(/^([^,]*),([^,]*),([^,]*),(.*)$/);
    const posted = m && toDate(m[1]), cents = m ? toCents(m[2], places) : null, balance = m ? toCents(m[3], places) : null;
    if (!posted || cents === null || balance === null) refuse(`Row ${head + i + 2} of that file isn't a line this app can read, so nothing was taken from it.`);
    rows.push({ posted, cents, balance, desc: m[4].trim().replace(/^"(.*)"$/, "$1").replace(/""/g, '"'), bankId: "" });
  });
  return { number: acc ? acc[1] : "", type: "cheque", bank: "", currency: "", rows, closing: null };
}

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const unescape = s => s.replace(/&(amp|lt|gt|quot|apos|nbsp|#\d+);/g, (_, e) => ENTITIES[e] || String.fromCodePoint(Number(e.slice(1))));
// OFX 1 is SGML: a value runs to the end of its line or the next tag, and often has no closing tag.
const field = (block, tag) => { const m = block.match(new RegExp(`<${tag}>([^<\\r\\n]*)`, "i")); return m ? unescape(m[1]).trim() : ""; };

function parseOfx(text, asked){
  if (!/<OFX>/i.test(text)) return null;
  // Some banks put every account in one file. Read as one they would be added together.
  const holds = (text.match(/<(CC)?STMTRS>/gi) || []).length;
  if (holds > 1) refuse(`That file holds ${holds} accounts. Download them one at a time.`);
  const said = field(text, "CURDEF").toUpperCase(), currency = /^[A-Z]{3}$/.test(said) ? said : "", places = decimals(currency || asked);
  const rows = text.split(/<STMTTRN>/i).slice(1).map((part, i) => {
    const b = part.split(/<\/STMTTRN>|<\/BANKTRANLIST>/i)[0];
    const posted = toDate(field(b, "DTPOSTED")), cents = toCents(field(b, "TRNAMT"), places);
    if (!posted || cents === null) refuse(`Line ${i + 1} of that file isn't one this app can read, so nothing was taken from it.`);
    // <CURRENCY> says this one amount is not in the file's currency (<ORIGCURRENCY> only says it once wasn't).
    const own = /<CURRENCY>/i.test(b) ? field(b.split(/<CURRENCY>/i)[1], "CURSYM").toUpperCase() : "";
    if (own && own !== (currency || asked)) refuse(`Line ${i + 1} of that file is in ${own}, not the account's own currency, so nothing was taken from it.`);
    return { posted, cents, balance: null, desc: field(b, "MEMO") || field(b, "NAME"), bankId: field(b, "FITID") };
  });
  const type = /<CCSTMTRS>/i.test(text) ? "credit" : /SAVINGS/i.test(field(text, "ACCTTYPE")) ? "savings" : "cheque";
  const ledger = text.split(/<LEDGERBAL>/i)[1] || "", on = toDate(field(ledger, "DTASOF")), cents = toCents(field(ledger, "BALAMT"), places);
  const org = collapse(field(text, "ORG")), bank = /\p{L}/u.test(org) ? org.slice(0, 40) : "";   // some give a number
  return { number: field(text, "ACCTID"), type, bank, currency, rows, closing: on && cents !== null ? { on, cents } : null };
}

// ---- lines and their ids ----

const hex = buf => [...new Uint8Array(buf)].map(x => x.toString(16).padStart(2, "0")).join("");
export const sha256 = async data => hex(await crypto.subtle.digest("SHA-256", typeof data === "string" ? new TextEncoder().encode(data) : data));
const shortHash = async parts => (await sha256(JSON.stringify(parts))).slice(0, 32);

// The id a line is stored under. The bank's own id is evidence, never the key: whether it repeats
// from one download to the next isn't known (HISTORY.md).
export const lineId = l => shortHash([l.account, l.posted, l.cents, collapse(l.desc), l.n]);
export const balanceId = b => shortHash(["balance", b.account, b.on, b.cents, b.source]);

// The bank writes newest first. When every line is on one day the dates can't say, so the running
// balance does; with neither, it is taken as the bank's usual order.
function oldestFirst(rows){
  const first = rows[0], last = rows[rows.length - 1];
  const follows = list => list.every((r, i) => !i || list[i - 1].balance + r.cents === r.balance);
  if (first.posted < last.posted) return rows;
  if (first.posted === last.posted && first.balance !== null && follows(rows)) return rows;
  return [...rows].reverse();
}

// A number with digits hidden: 123456******0000. Only cards are written so, whatever the file says it is.
const MASK = /\*|x{3,}|_{3,}/i;

// Which account a file with this key goes to: the one the last such file was sent to (an account keeps
// `files`, a time for each key), else the one the key itself named, else none yet ("").
export function sentTo(key, accounts){
  const sent = [...accounts].filter(([, a]) => a.files && a.files[key]).sort((a, b) => b[1].files[key] - a[1].files[key]);
  return sent.length ? sent[0][0] : accounts.has(key) ? key : "";
}

export async function readStatement(input, name = "", { currency = "", bank = "", into = "" } = {}){
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  let file = { name, bytes };
  if (isZip(bytes)){
    const inside = (await unzip(bytes)).filter(f => /\.(csv|ofx|qfx)$/i.test(f.name));
    if (!inside.length) refuse("There's no CSV or OFX statement in that zip.");
    if (inside.length > 1) refuse(`That zip holds ${inside.length} statements. Upload them one at a time.`);
    file = inside[0];
  }
  const text = decode(file.bytes);
  const ofx = parseOfx(text, currency), st = ofx || parseCsv(text, currency);
  if (!st) refuse("That isn't a statement this app can read. It takes the bank's CSV or OFX download.");
  if (!st.rows.length) refuse("There are no lines in that statement.");

  // The account's id is a hash of its number, so the number itself is stored nowhere: only the
  // last four digits, in its name. The number is in both formats, and is the file's name.
  const given = st.number || (file.name.match(/\d{6,}(?:[*_x]{3,}\d{4})?/i) || [""])[0], number = given.replace(/\D/g, "").replace(/^0+/, "");
  if (!number) refuse("That statement doesn't say which account it is for.");
  // "fnb" is only salt now, the same for any bank: every stored account and line hangs on this id.
  const key = (await shortHash(["account", "fnb", number])).slice(0, 16), masked = MASK.test(given);
  const itsBank = st.bank || bank, type = masked ? "credit" : st.type, end = number.slice(-4);
  // A masked number may hide its last four as well, and then they say nothing.
  const account = { id: into || key, name: [itsBank, TYPES[type], masked && end === "0000" ? "" : end].filter(Boolean).join(" "), bank: itsBank, type, currency: st.currency || currency };

  // `n` counts identical lines in a day and `seq` a line's place in it, both from the oldest, so a
  // later download that adds to a day leaves the lines already stored with the ids they had.
  const same = new Map(), day = new Map(), lines = [];
  const next = (map, key) => { const k = (map.get(key) || 0) + 1; map.set(key, k); return k; };
  for (const r of oldestFirst(st.rows)){
    const l = { account: account.id, posted: r.posted, cents: r.cents, desc: r.desc,
      n: next(same, JSON.stringify([r.posted, r.cents, collapse(r.desc)])), seq: next(day, r.posted),
      ...splitCard(r.desc, r.posted), balance: r.balance, bankId: r.bankId };
    lines.push({ id: await lineId(l), ...l });
  }
  const dates = lines.map(l => l.posted).sort();
  return { format: ofx ? "ofx" : "csv", reader: ofx ? "OFX" : "FNB CSV", sha256: await sha256(file.bytes), key, masked, account, from: dates[0], to: dates[dates.length - 1], lines, closing: st.closing };
}

// ---- the balance chain (SPEC.md §3) ----

// One account's stored lines: each must follow from the one before it. A line from an OFX has no
// balance of its own; its amount is carried to the next line that has one. Within a day the order
// is found from the balances themselves, and `seq` settles what they leave open.
// A break says the lines either side and the cents nobody can account for. It is shown, never
// repaired.
export function chain(lines){
  const days = new Map();
  for (const l of [...lines].sort((a, b) => a.posted < b.posted ? -1 : a.posted > b.posted ? 1 : a.seq - b.seq))
    days.has(l.posted) ? days.get(l.posted).push(l) : days.set(l.posted, [l]);
  const breaks = [];
  let run = null, last = null, checked = 0;   // run: the balance so far, once some line has given one
  for (const day of days.values()){
    const left = [...day];
    while (left.length){
      // The line that follows on; else one with no balance to disagree with; else (the first line
      // of all, or after a break) one that follows no other line of the day.
      let i = run === null ? -1 : left.findIndex(l => l.balance !== null && l.balance - l.cents === run);
      if (i < 0) i = run === null && left[0].balance !== null ? -1 : left.findIndex(l => l.balance === null);
      if (i < 0) i = left.findIndex(l => l.balance !== null && !left.some(o => o !== l && o.balance === l.balance - l.cents));
      if (i < 0) i = 0;
      const [l] = left.splice(i, 1);
      if (l.balance !== null){
        if (run !== null){
          checked++;
          const off = l.balance - l.cents - run;
          if (off) breaks.push({ after: last.id, before: l.id, from: last.posted, to: l.posted, cents: off });
        }
        run = l.balance;
      } else if (run !== null) run += l.cents;
      last = l;
    }
  }
  return { ok: !breaks.length, checked, breaks };
}
