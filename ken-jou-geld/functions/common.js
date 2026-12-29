// What the tools share: how they answer, what they load, and how a name is turned into a record.

import { KIND, isNew, mail, withCurrency, withStarters } from "./engine.js";
import { flat } from "./words.js";

// A sentence for Claude to pass on. Anything else that goes wrong is logged and not described.
export class Say extends Error {}
export const stop = msg => { throw new Say(msg); };
export const answer = (text, facts) => ({ content: [{ type: "text", text }], structuredContent: facts });

// Work with no pause as long as this is one sitting: one session, and what "undo that" can mean without asking.
export const SITTING = 3 * 3600000;
// Said at the end of whatever changed something, so that Claude has the id at hand.
export const undoSay = rec => `\nIt can be taken back: undo, change ${rec.id}.`;

export const mapOf = rows => new Map(rows.map(r => [r.id, r]));
export const accountsOf = async store => mapOf(await store.list("accounts"));
export const currenciesOf = accounts => [...new Set([...accounts.values()].map(a => a.currency).filter(Boolean))].sort();
// Every line goes into the engine through here: without its currency no amount condition fits (SPEC.md §7).
export const priced = (lines, accounts) => withCurrency(lines, id => accounts.get(id)?.currency);
export const lensesOf = async store => withStarters(await store.list("lenses"));

// Everything there is: what the queue's question, the gaps between balances and a rule over history
// each need, since they rest on every line so far. The app holds the same. A question about some days
// (find, summarise) asks for those days only.
export async function everything(store){
  const [accounts, rawLines, emails, balances, anns, rules, lenses] = await Promise.all([accountsOf(store), store.list("lines"), store.list("emails"),
    store.list("balances"), store.list("annotations"), store.list("rules"), lensesOf(store)]);
  const lines = priced(rawLines, accounts), on = mapOf(anns), annOf = id => on.get(id);
  // `post` is what each email is and which line it goes with, worked out here as the app does.
  return { accounts, lines, emails, balances, rules, lenses, items: [...lines, ...emails], annOf, post: mail({ emails, lines, balances, accounts, annOf, rules, lenses }) };
}
// The same with other rules or annotations over it, for what has just been written.
export function anew(all, { rules = all.rules, lenses = all.lenses, annOf = all.annOf } = {}){
  const { accounts, lines, emails, balances } = all;
  return { ...all, rules, lenses, annOf, post: mail({ emails, lines, balances, accounts, annOf, rules, lenses }) };
}
// The lines and emails that wait to be looked at. The differences between balances are looking.js's.
export const waitingIds = ({ lines, post, annOf }) => new Set([...lines.filter(l => isNew(annOf(l.id))), ...post.queue.map(x => x.email)].map(x => x.id));
export const typesOf = accounts => id => accounts.get(id)?.type || "";
export const accountName = accounts => id => flat(accounts.get(id)?.name) || "an account";

// The accounts a few words could mean.
export function pickAccounts(accounts, asked){
  const want = flat(asked).toLowerCase(), hits = [...accounts.values()].filter(a => a.id === asked || flat(a.name).toLowerCase().includes(want));
  if (!hits.length) stop(accounts.size ? `No account is called that. There is: ${[...accounts.values()].map(a => flat(a.name)).join(", ")}.` : "There are no accounts yet.");
  return hits;
}
export function oneAccount(accounts, asked){
  const hits = pickAccounts(accounts, asked);
  if (hits.length > 1) stop(`Which account: ${hits.map(a => flat(a.name)).join(", or ")}?`);
  return hits[0];
}

const same = (a, b) => flat(a).toLowerCase() === flat(b).toLowerCase();
export const named = (rows, asked) => rows.find(r => r.id === asked) || rows.find(r => same(r.name, asked));
export const inForce = lenses => [...lenses.filter(l => l.state !== "retired"), KIND];
