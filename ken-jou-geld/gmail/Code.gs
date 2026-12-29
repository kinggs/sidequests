// Ken Jou Geld's email feed, the end in Gmail (SPEC.md §3). Pasted once into a person's own Google
// account with appsscript.json; how, step by step: README.md here.
//
// Every few minutes it looks at the mail that came since last time, keeps what the filter says, and hands
// over five things about each: who sent it, its subject, when, Gmail's own snippet and its category. It never
// opens a message's body and never changes a message: its permission is to read and nothing more.
//
// It knows nothing of any bank. What to look for comes back in every answer and is remembered, so a change
// to what counts as financial is made on the server and this never has to be pasted again.
//
// The token is in Script Properties as TOKEN, never in this file. Nothing here logs a word of an email.

const SERVER = "https://africa-south1-kennys-sidequests.cloudfunctions.net/myMoneyIngest";
const EVERY = 10;               // minutes between looks
const BACK = 14 * 86400;        // seconds: how far back the first look goes
const STEP = 2 * 86400;         // seconds of mail looked at in one go, so a long way back is done in pieces
const OVERLAP = 3600;           // seconds looked at again, for mail Gmail was slow to list; the server keeps one of each
const AT_MOST = 50;             // emails in one request
const ENOUGH = 4 * 60 * 1000;   // milliseconds: Google stops a script at six minutes
const OUTSIDE = ["CATEGORY_PROMOTIONS", "CATEGORY_SOCIAL", "CATEGORY_FORUMS", "SENT", "DRAFT", "CHAT", "SPAM", "TRASH"];
// Only until the server's first answer.
const FIRST = { words: ["reserved for purchase", "paid from", "paid to", "t/fer from", "withdrawn from", "reversal of", "payments for", "invoice", "bill", "statement", "payment", "receipt"], senders: [] };

// Run this once, by hand. It looks first, so a wrong token says so here and no timer is left failing.
function setUp() {
  token();
  stop();
  const kept = look();
  ScriptApp.newTrigger("look").timeBased().everyMinutes(EVERY).create();
  console.log("Set up. Emails handed over: " + kept + ". It looks again every " + EVERY + " minutes.");
}

// Run this to stop the feed. What was handed over stays where it is.
function stop() {
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
}

// What the timer runs.
function look() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return 0;   // the last look is still going
  try {
    const store = PropertiesService.getScriptProperties(), begun = Date.now(), now = Math.floor(begun / 1000);
    let from = Number(store.getProperty("UNTIL")) || now - BACK, handed = 0;
    do {
      const to = Math.min(from + STEP, now);
      let kept;
      try { kept = search(from - OVERLAP, to + 1, filter()); } catch (e) { own("gmail"); throw new Error("Gmail could not be searched."); }
      // One request at least, even with nothing to hand over: it is how the server knows the feed is alive.
      for (let i = 0; i === 0 || i < kept.length; i += AT_MOST) {
        const status = post({ emails: kept.slice(i, i + AT_MOST) });
        if (status === 401) throw new Error("The server doesn't know this token. Check TOKEN in Script Properties.");
        if (status !== 200) { own("server"); throw new Error("The server answered " + status + "."); }
      }
      // Only now: had anything failed, the next look starts from the same place.
      store.setProperty("UNTIL", String(to));
      handed += kept.length;
      from = to;
    } while (from < now && Date.now() - begun < ENOUGH);
    return handed;
  } finally {
    lock.releaseLock();
  }
}

function token() {
  const t = (PropertiesService.getScriptProperties().getProperty("TOKEN") || "").trim();
  if (!/^[0-9a-f]{64}$/.test(t)) throw new Error("Put the token in Project Settings, Script Properties, under the name TOKEN.");
  return t;
}

function filter() {
  try {
    const f = JSON.parse(PropertiesService.getScriptProperties().getProperty("FILTER"));
    return Array.isArray(f.words) && Array.isArray(f.senders) ? f : FIRST;
  } catch (e) { return FIRST; }
}

function search(from, to, wanted) {
  const q = "after:" + from + " before:" + to + " -category:promotions -category:social -category:forums -in:sent -in:drafts -in:chats", kept = [];
  let pageToken;
  do {
    const page = Gmail.Users.Messages.list("me", { q, maxResults: 100, ...(pageToken && { pageToken }) });
    for (const { id } of page.messages || []) {
      // `fields` names all that comes back, so a body could not come even by mistake.
      const m = Gmail.Users.Messages.get("me", id, { format: "metadata", metadataHeaders: ["From", "Subject"], fields: "id,internalDate,labelIds,snippet,payload/headers" });
      const labels = m.labelIds || [], head = name => ((m.payload && m.payload.headers || []).find(h => h.name.toLowerCase() === name) || {}).value || "";
      const email = { id: m.id, from: head("from"), subject: head("subject"), at: Number(m.internalDate), snippet: (m.snippet || "").slice(0, 300), category: (labels.find(l => l.startsWith("CATEGORY_")) || "").slice(9).toLowerCase() };
      if (!labels.some(l => OUTSIDE.includes(l)) && wants(email, wanted)) kept.push(email);
    }
    pageToken = page.nextPageToken;
  } while (pageToken);
  return kept;
}

// A word of the filter as a whole word of the subject, one or more of it; or a sender it names, with the subject it
// names where it does.
function wants(email, { words, senders }) {
  const plain = s => String(s || "").replace(/\s+/g, " ").toLowerCase(), subject = plain(email.subject);
  // The dots before an address's @ never tell two senders apart: the server may have learnt one without them.
  const undot = s => plain(s).replace(/[^\s<>"@]+(?=@)/g, name => name.replace(/\./g, "")), from = undot(email.from);
  return words.some(w => new RegExp("(^|[^a-z0-9])" + plain(w).replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "s?([^a-z0-9]|$)").test(subject))
    || senders.some(s => s.from && from.includes(undot(s.from)) && subject.includes(plain(s.subject)));
}

function post(body) {
  const res = UrlFetchApp.fetch(SERVER, { method: "post", contentType: "application/json", headers: { Authorization: "Bearer " + token() }, payload: JSON.stringify(body), muteHttpExceptions: true, followRedirects: false });
  const status = res.getResponseCode();
  if (status === 200) PropertiesService.getScriptProperties().setProperty("FILTER", JSON.stringify(JSON.parse(res.getContentText()).filter));
  return status;
}

// Says that a look failed, in one word the server knows. If even that can't be said, the feed goes quiet there.
function own(trouble) {
  try { post({ emails: [], error: trouble }); } catch (e) { /* the failure itself is what gets thrown */ }
}
