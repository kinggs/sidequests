// Which emails are worth keeping (SPEC.md §3), for both ways in: as a test of one email, and as the words
// of a Gmail search. Pure: no imports, no clock. The script in Gmail has the same test in ../gmail/Code.gs;
// ../gmail.test.mjs holds the two to one answer.

// Subject words that make an email worth keeping whoever sent it: a bank's notices first. To change what
// counts, change them here and deploy, or sort a sender in a session: both ways take them from here.
export const WORDS = ["reserved for purchase", "paid from", "paid to", "t/fer from", "withdrawn from", "reversal of", "payments for",
  "invoice", "bill", "statement", "amount due", "payment", "debit order", "receipt", "refund", "order confirmation",
  "renewal", "renews", "subscription", "premium", "policy"];
// Mail dropped unread: Gmail's three other tabs, and what the person wrote or threw away.
export const OUTSIDE = ["promotions", "social", "forums", "sent", "draft", "chat", "spam", "trash"];
export const EXCEPT = "-category:promotions -category:social -category:forums -in:sent -in:drafts -in:chats";
const FILTER = 8000;                       // characters: a script property holds 9 kB
const QUERY = 1800;                        // characters in one search. Gmail states no limit, so this stays short

const flat = s => String(s ?? "").replace(/\s+/g, " ").trim();
// Gmail's connector for Claude leaves the dots before an address's @ out, and the script gives them. So they
// are never what tells two senders apart. The engine does the same (sameFrom in ../engine.js).
const undot = s => s.replace(/[^\s<>"@]+(?=@)/g, name => name.replace(/\./g, ""));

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

// A word of the filter as a whole word of the subject, one or more of it; or a sender it names, with the
// subject it names where it does.
export function wants({ from, subject, category }, { words, senders }){
  if (OUTSIDE.includes(category)) return false;
  const s = flat(subject).toLowerCase(), f = undot(flat(from).toLowerCase());
  return words.some(w => new RegExp("(^|[^a-z0-9])" + w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "s?([^a-z0-9]|$)").test(s))
    || senders.some(x => f.includes(undot(x.from)) && s.includes(x.subject || ""));
}

// The same as a Gmail search over some seconds. It may find more than is wanted, and what is handed over goes
// through `wants` all the same. A sender is searched by what follows the @, since the dots before it can't be
// relied on; except at the big public mail hosts, where that would be half the mailbox.
const PUBLIC = /^(gmail|googlemail|outlook|hotmail|live|yahoo|icloud|proton|protonmail)\./;
const quoted = s => { const t = s.replace(/["(){}\\]/g, " ").replace(/\s+/g, " ").trim(); return /^[a-z0-9]+$/.test(t) ? t : t && `"${t}"`; };
const place = from => { const at = /@([a-z0-9.-]+)/.exec(from)?.[1]; return quoted(at && !PUBLIC.test(at) ? at : (/[^\s<>"]+@[a-z0-9.-]+/.exec(from) || [from])[0]); };
const several = w => /( (from|to|of|for|due)|s)$/.test(w) ? [w] : [w, w + "s"];   // Gmail takes a quoted word as it stands
const span = (from, to) => `after:${from} before:${to} ${EXCEPT}`;
export function queryFor({ words, senders }, from, to){
  const start = `${span(from, to)} (subject:(${words.flatMap(several).map(quoted).join(" OR ")})`;
  const more = [...new Set(senders.map(s => { const p = place(s.from), t = quoted(s.subject || ""); return p && (t ? `(from:${p} subject:${t})` : `from:${p}`); }).filter(Boolean))];
  let query = start, left = 0;
  for (const m of more) if (query.length + m.length + 5 <= QUERY) query += " OR " + m; else left++;
  return { query: query + ")", left };
}
// The other way round, for the morning's check: what is left once every mail with one of the words is out. Senders are
// not left out: the filter knows some addresses of a domain, and another one there is just what the check is for.
export const restFor = ({ words }, from, to) => `${span(from, to)} ${words.flatMap(several).map(w => "-subject:" + quoted(w)).join(" ")}`;
