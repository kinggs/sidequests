// The email feed's way in (SPEC.md §3): one request from the script in a person's own Google account,
// one answer. It adds emails and the balances they carry, says the feed is alive, and answers with what to
// look for next. Its token is one of its own and opens nothing else: this file is handed inboxFor and never
// storeFor, and the connector's token is not in its map.

import * as logger from "firebase-functions/logger";
import { whoIs } from "./auth.js";
import { readEmail } from "./notice.js";
import { inboxFor } from "./store.js";
import { dayOf, flat } from "./words.js";

export const AT_MOST = 50;                 // emails in one request
const BODY = 200000;                       // bytes in one request
const LONG = { from: 200, subject: 300, snippet: 300, category: 20 };
// What the script may say went wrong. Its own words are never stored: they could hold an email's.
const TROUBLE = { gmail: "Gmail could not be searched.", server: "An email could not be handed over." };

// Subject words that make an email worth keeping whoever sent it: a bank's notices first. To change what
// counts, change them here and deploy, or sort a sender in a session: the script takes both from the answer.
export const WORDS = ["reserved for purchase", "paid from", "paid to", "t/fer from", "withdrawn from", "reversal of", "payments for",
  "invoice", "bill", "statement", "amount due", "payment", "debit order", "receipt", "refund", "order confirmation",
  "renewal", "renews", "subscription", "premium", "policy"];
const FILTER = 8000;                       // characters: a script property holds 9 kB

// The senders come from what the person has already settled: the notices they put on an account, and
// their rules about emails. A rule with a subject too is for a sender that sends both kinds.
export function filterFrom(accounts, rules){
  const senders = new Map(), keep = (from, subject = "") => { if (from) senders.set(from + "\n" + subject, { from, ...(subject && { subject }) }); };
  const say = c => flat(Object.values(c || {})[0]).toLowerCase().slice(0, 100);
  for (const a of accounts) for (const n of a.notices || []) keep(flat(n.from).toLowerCase().slice(0, 100));
  for (const r of rules) if (r.on === "email" && r.enabled !== false && r.when && r.when.from) keep(say(r.when.from), say(r.when.subject));
  const out = { words: WORDS, senders: [] };
  for (const s of senders.values()){ out.senders.push(s); if (JSON.stringify(out).length > FILTER){ out.senders.pop(); break; } }
  return out;
}

const text = (v, k) => (typeof v === "string" ? flat(v) : "").slice(0, LONG[k]);
// One email as it is stored, with the balance it carries, or null when it is no email: no id of Gmail's
// or no time. One odd email must not stop the rest, or the feed would stand still behind it for good.
export function rowOf(e, now){
  if (!e || typeof e !== "object" || typeof e.id !== "string" || !/^[0-9a-f]{8,32}$/.test(e.id)) return null;
  if (!Number.isInteger(e.at) || e.at < Date.UTC(2004, 3, 1) || e.at > now + 86400000) return null;
  // Not the id Gmail gives alone: an item's annotation goes by its id, and this one must never be a line's.
  const id = "mail-" + e.id, said = { from: text(e.from, "from"), subject: text(e.subject, "subject"), snippet: text(e.snippet, "snippet") };
  const { available, ...read } = readEmail({ ...said, at: e.at });
  return { id, email: { gmailId: e.id, ...said, category: text(e.category, "category").toLowerCase(), at: e.at, date: dayOf(e.at), ...read, seenAt: now },
    balance: available === null ? null : { account: "", from: said.from, tail: read.tail, what: "available", on: read.on, time: read.time, at: e.at, cents: available, currency: read.currency, source: "email", ref: id } };
}

export function makeIngest({ db, tokenMap }){
  return async function handle(req, res){
    const end = (status, body, headers = {}) => {
      res.statusCode = status;
      for (const [k, v] of Object.entries({ ...(body && { "content-type": "application/json" }), ...headers })) res.setHeader(k, v);
      res.end(body ? JSON.stringify(body) : undefined);
    };
    try {
      const uid = whoIs(req.headers.authorization, tokenMap());
      if (!uid) return end(401, { error: "unauthorized" });
      if (req.method !== "POST") return end(405, null, { allow: "POST" });
      const { body } = req, good = body && typeof body === "object" && !Array.isArray(body) && Object.keys(body).every(k => ["emails", "error"].includes(k))
        && Array.isArray(body.emails) && body.emails.length <= AT_MOST && (body.error === undefined || Object.hasOwn(TROUBLE, body.error)) && (req.rawBody?.length ?? 0) <= BODY;
      if (!good) return end(400, { error: "bad request" });
      const inbox = inboxFor(db, uid), now = Date.now(), rows = body.emails.map(e => rowOf(e, now)).filter(Boolean);
      if (rows.length < body.emails.length) logger.warn("emails left out", { count: body.emails.length - rows.length });
      await inbox.add(rows);
      await inbox.beat(now, body.error ? TROUBLE[body.error] : "");
      return end(200, { filter: await inbox.filter(filterFrom) });
    } catch (e){
      // The kind of error only, as in connector.js.
      logger.error("ingest failed", { name: e?.name, code: e?.code });
      if (!res.headersSent) end(500, { error: "internal" }); else res.end();
    }
  };
}
