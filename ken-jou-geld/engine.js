// ken-jou-geld/engine.js — what sits on top of a raw line (SPEC.md §5 and §7).
//
// Pure, with tests; nothing here changes a line. Session 1 has tags by hand and the one built-in
// lens. The rules and the other lenses join it in Session 2.
//
// An annotation is { of, tags: { <tag>: "me" | "rule:<id>" | "guess" }, not: [tag], note,
// status: "new" | "auto" | "reviewed", statusBy, links, expected }. An item with none is new.

// Kind decides what counts in a total, so it always has an answer: a tag, or else the sign.
export const KIND = { id: "kind", name: "Kind", tags: ["spending", "income", "transfer", "refund"], builtin: true };
export const LENSES = [KIND];

export const blank = (of = "line") => ({ of, tags: {}, not: [], note: "", status: "new", statusBy: "", links: [], expected: null });
export const isNew = ann => !ann || ann.status === "new";

// A tag as it is stored: small letters, single spaces, no character Firestore reads as a path.
export const tagName = s => String(s).toLowerCase().replace(/[^\p{L}\p{N}&' -]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 30).trim();

// Set by hand: it replaces any other tag of the same lens, and lifts an earlier refusal.
export function addTag(ann, tag, lenses = LENSES){
  const rivals = lenses.filter(l => l.tags.includes(tag)).flatMap(l => l.tags);
  const tags = Object.fromEntries(Object.entries(ann.tags).filter(([t]) => !rivals.includes(t)));
  return { ...ann, tags: { ...tags, [tag]: "me" }, not: ann.not.filter(t => t !== tag) };
}
// Taken off by hand: it stays off, so the item remembers the refusal.
export function dropTag(ann, tag){
  const { [tag]: gone, ...tags } = ann.tags;
  return { ...ann, tags, not: ann.not.includes(tag) ? ann.not : [...ann.not, tag] };
}

// The item's kind and who says so: a tag's provenance, or "sign" when nobody has.
export function kindOf(line, ann){
  const tag = ann && KIND.tags.find(t => t in ann.tags);
  return tag ? { tag, by: ann.tags[tag] } : { tag: line.cents < 0 ? "spending" : "income", by: "sign" };
}

// What went out and came in, in cents: a transfer is neither, and a refund comes off what went out.
export function totals(lines, annOf){
  let out = 0, into = 0;
  for (const l of lines){
    const { tag } = kindOf(l, annOf(l.id));
    if (tag === "income") into += l.cents;
    else if (tag !== "transfer") out -= l.cents;
  }
  return { out: out || 0, in: into };
}
