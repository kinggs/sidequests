# Ken Jou Geld — history

Historical. Where this file disagrees with the code, `SPEC.md` or the plan, they win; append a
dated note here. Append-only: shipped sessions and their handover notes are added at the end.

## 2026-12-29 — The design session

Kenny and Claude, on the laptop. No app code. Output: `SPEC.md`, `PLAN.md`, this record, and a
Claude Design canvas of the loop and first screens with invented figures (private; Kenny has
the link). Tags below: **V** read on an official page that day, **R** reported by a third
party, **G** a guess.

### What the first real statement showed (counts and patterns only)

Kenny downloaded one FNB cheque account as CSV and as OFX. The files were read from a scratch
folder outside the repository and nothing from them is here beyond these patterns.

- Both files held the same 324 lines, about two months, in the same order, newest first. Two
  descriptions differed between them only in whitespace, so the line id collapses whitespace.
- CSV: a short header (name, account, balance), then date, amount, running balance,
  description. The balance chain held on every line: no breaks.
- OFX: SGML 1.02, Windows-1252, type, date posted, amount, a 32-character id, memo, and one
  closing balance for the file. No balance per line.
- The ids were unique and could not be reproduced by hashing obvious fields. Whether they
  repeat across downloads is **untested**; that is why the id never depends on them.
- Four pairs of lines were identical in date, amount and description (one merchant, small
  amounts). The running balance tells them apart; so does counting them (`n`).
- 85% of lines were card purchases: merchant (20 characters, cut short), masked card, day and
  month bought. Posting lagged the purchase by 2 days (54%), 3 (38%), or up to 6.
- 160 distinct descriptions after normalising; 25 of them made half of all lines; 98 card
  merchants appeared once. Many small merchants sit behind card-machine prefixes (`YOCO *`,
  `IK *`), and a debit order's reference can change month to month while its name does not, so
  rules match on "starts with", not "is".
- Simulating "one rule per merchant, made the first time it is seen": after a month, 65% of
  lines came from a merchant already seen, leaving about 2.5 first-time lines a day (0 to 8).
- One merchant's description could not say which of two services a line was for; its emailed
  receipt can. That is the clearest case for linking email to lines.
- Payments to another of the person's own accounts show only as outflows. That account's
  spending is invisible here, which is why the credit card is the second account (Session 6).

### Decisions and why

The table is `SPEC.md` §12. The reasons:

- **Flat lines, not double entry.** The brief already described raw rows with a layer on top,
  and double entry is harder to talk through by voice. Actual Budget and YNAB are flat;
  Beancount, hledger and Firefly III are double entry.
- **Tags and lenses.** Kenny has built finance tools before and saw categories against tags
  debated for months; he does not believe one system is good enough and wants to try several.
  One mechanism (a lens is a list of tags that exclude each other) makes a new system a change
  to one record and no item. `expected` and `surprise` became two tags in a lens.
- **Three learning loops** (`SPEC.md` §8). Kenny: critical. The first canvas showed only "make
  that a rule". The loop for Claude's notes and the loop for Kenny's own strategy, which he
  expects to change, had no visible place; now each has a home, a moment and a measure.
- **Flows and states are separate facts; nothing is invented to fit.** Kenny has seen an email
  say one thing and a statement another. Three camps were found. Plain-text accounting treats
  a balance as a checked fact and an error when the sum disagrees
  ([Beancount](https://beancount.github.io/docs/balance_assertions_in_beancount/), V), with a
  `pad` entry generated to force agreement. Budgeting apps reconcile by creating an adjustment
  entry ([YNAB](https://support.ynab.com/en_us/balance-adjustments-a-guide-rko4OwILs.md),
  [Actual](https://actualbudget.org/docs/accounts/reconciliation), R). Aggregators treat a
  balance as a snapshot with an age ([Plaid](https://plaid.com/docs/balance/troubleshooting), R).
  The spec takes the first and third and refuses the second: an invented line would break
  "raw is what the bank said".
- **Server code stays here.** The security rules and the shared kit live in this repo, so a
  graduate would still depend on it for both. The function reverses "no paid plan and no server
  code" (2026-10-01) for this app only; `AGENTS.md` records it when the function lands.
- **A token per person.** Claude accepts a static header on a custom connector (V,
  [docs](https://claude.com/docs/connectors/custom/add-unlisted.md)). Hand-rolling an OAuth
  server for one person adds risk and stops nothing the token does not. Cost per use: none. The
  larger risk is the function itself: the Admin SDK bypasses the rules, so scoping is all code.
- **Gmail by a script in the person's own account.** Reading mail bodies needs a restricted
  scope; an app in Testing loses its grant every 7 days and a personal account cannot be
  Internal (V, [Google](https://support.google.com/cloud/answer/15549945)). A script in the
  account avoids a stored mailbox token and verification, and suits two or three people. Its
  risks: it is authorised for the whole mailbox, and it fails quietly, hence the heartbeat.
- **Facts, a snippet and a link for email.** The body stays in Gmail: less at rest.
- **CSV daily.** It carries the running balance, which proves completeness.

### Research: the connector, visuals and voice

- Custom connectors: added on web or desktop, Streamable HTTP, public HTTPS. Sign-in may be
  none, OAuth, a pre-registered client, or a static header (V, link above).
- Limits: about 150,000 characters a result, 240 seconds a call (V,
  [building](https://claude.com/docs/connectors/building/index.md)).
- Connectors work on the phone and in voice mode (V,
  [voice](https://support.claude.com/en/articles/11101966-use-voice-mode)); custom ones in
  voice are not named (G: they do). Tools start at "needs approval"; set trusted ones to always.
- Inline cards from a connector (MCP Apps, `ui://`): documented for web, desktop and phone, but
  one help page also says they are not on mobile yet (V, conflicting:
  [this](https://claude.com/docs/connectors/interactive.md) against
  [this](https://support.claude.com/en/articles/13454812-use-interactive-connectors-in-claude)).
  Claude's own drawn visuals do not render on the phone apps (V,
  [visuals](https://support.claude.com/en/articles/13979539-custom-visuals-in-chat-and-cowork)).
  Hence: text first, one card tried on the real phone, Today as the fallback.
- Tool design: few tools at the level of the work, read apart from write, readable names over
  ids, plain text plus structured content (V,
  [Anthropic](https://www.anthropic.com/engineering/writing-tools-for-agents)).

### Research: Firebase

- A 2nd gen HTTP function is a Cloud Run service; the function URL is enough, no Hosting (V).
- At one session a day the free allowances leave about a hundredfold headroom; expect $0, under
  $0.50 a month. Likeliest costs: container images without a cleanup policy, more than six
  secret versions (V, [Cloud Run pricing](https://cloud.google.com/run/pricing),
  [Firestore quotas](https://firebase.google.com/docs/firestore/quotas)). A budget alerts and
  does not cap.
- Google runs a managed Firestore MCP server with raw document access as the signed-in Google
  identity (V, [docs](https://docs.cloud.google.com/firestore/native/docs/use-firestore-mcp)).
  Not used: it reaches the whole project and has no tools at the level of this work.
- Unverified until built: streaming on `onRequest` (sidestepped by JSON responses), cold start,
  the exact deploy roles, whether the project is already on the paid plan.

### Prior art

- Connectors for finance backends: Actual Budget (community servers such as
  [actual-mcp](https://github.com/giorgiobrullo/actual-mcp), with dozens of tools, R) and
  Firefly III ([server](https://github.com/horsfallnathan/firefly-iii-mcp-server), a mode with
  a few meta-tools). Both wrap an API; this app builds a few tools around the session.
- Email to transactions: [dwata](https://github.com/brainless/dwata) has a model build an
  extraction template per sender, which is where rules per sender came from; LedgeIt runs rules
  first and a model when unsure (R). Nobody publishes accuracy, so the trial measures it on
  Kenny's own mailbox.
- Gmail's `category:purchases` search and schema.org order markup may separate much of the
  financial mail cheaply (V that they exist; G that they are enough).

### Private storage: was Family Tree's enough?

No. Family Tree shares one tree among approved members and the admin writes it. This app needs
a corner per person that nobody else reaches, the admin included. The nearest thing already
here is `/profiles/{uid}/{sub}/{doc}` ("yours alone"); the new block follows it, adds
write-once raw collections, and takes the app out of the generic owner rule. What Family Tree
does teach: keep real data out of git by keeping it somewhere git cannot reach.

## Dated notes

(none yet)

**2026-12-29, later in the same session.** After the first push Kenny gave an example the
system must allow without new code: one morning, "separate my spending from my wife's", learned
over time, where weekday daytime spending is probably one person's and weekends are shared. It
showed three gaps, now in `SPEC.md` §4, §5 and §9. Rules could not see which card was used.
There was no way for Claude to label widely without either a rule or Kenny's word, so a tag can
now be a **guess**: the weakest provenance, shown as unsure, replaced by any rule or decision.
And Claude had `find` but nothing to count and total with, so `summarise` was added. Lenses
start on trial so an experiment never turns into questions in the queue until it is kept.

**2026-12-29, the fourth loop.** Kenny, after the example above: when a morning shows that the
data model or a feed is missing something, that should start a Claude Code session to improve
the tool itself, and the loops must be talked about and drawn everywhere, because the app "is
fundamentally a learning engine for all of us". So `SPEC.md` §8 now has four loops, not three
(the "three learning loops" in the entry above is superseded): rules, Claude's notes, Kenny's
strategy, and the tool. A gap is written in general words so it can enter this public repo
unchanged, and starting the build stays Kenny's act.

---

*Moved from the plan on 2026-12-29, when it shipped:*

## Session 1 — The store, the upload and a queue you can clear by hand

Useful by itself: upload a statement each day, see what is new, tag and review it by tapping.

- [x] `/sidequest` scaffold `ken-jou-geld` (accent coral, second accent sky for "from email").
- [x] Rules: cases first. A block for `/sidequests/ken-jou-geld/users/{uid}/{coll}/{id}`: read and
      write only by that uid; `lines`, `emails`, `balances` create and delete, never update;
      `ken-jou-geld` added to the generic owner rule's skip list. Cases: a stranger, a second
      person and the admin each refused on someone else's corner; a raw update refused.
- [x] Check `cloud.js` paths, `list` and `batch` work under `users/<uid>/…`; add what is missing
      there, never in the app.
- [x] `.gitignore`: `ken-jou-geld/data/`, and `*.ofx`, `*.qfx` and `*.csv` under `ken-jou-geld/`.
- [x] `statement.js` with tests on invented files: unzip in the browser, tell CSV from OFX, read
      Windows-1252, parse both (`SPEC.md` §3), split a card line into merchant, card and day
      bought (the year is the latest that is not after the posting date), the line id, the
      balance chain.
- [x] Upload: read which ids exist for the file's dates, write only the missing ones in batches,
      write the `uploads/` and `feeds/` records, show the result and the chain check.
- [x] Annotations by hand: tags as a map, the tag sheet, status, note. The built-in `kind` lens
      from the sign. No rules yet.
- [x] Today, Queue, One item, the account sheet with Export, Import, Install and Delete all my
      data (hold). A generator for the `?mock` seed.
- [x] `AGENTS.md`: name Ken Jou Geld among the private apps in rule 3 and the owner's reach.
- [x] Proof: the same file uploaded twice adds nothing; a CSV after an OFX of the same days adds
      nothing; two overlapping files add only the new lines.

### Session 1 handover (2026-12-29, 0.1.0)

**Built:** everything on the list. Rules: 315 cases pass on the emulator; each of the app's five
guards, and the six "One admin" guards whose text changed, has a case that goes red without it.
`cloud.js` handled `users/<uid>/…` as it was; it gained a range (`where` as a list of conditions on
one field), and the `?mock` cloud gained the same, the app's row, and a seed key `mine` that lands
in the corner of whoever opens it.

**On the real pair** (read where Kenny left them, counts only printed): 324 lines in each file, the
same 324 ids from both in the same order, 277 card lines all split, the four identical pairs kept
apart, and the balance followed on all 323 steps.

**Decided while building** (in `SPEC.md` where it lasts):
- `n` counts from the oldest line of the day, not down the file as the spec first said. The files
  run newest first, so a third identical purchase later the same day would have taken the first
  one's id, and the stored lines would have carried the wrong balances.
- `seq`, a line's place in its day, is new in the data: an OFX line has no balance to order it by.
- An account's id is a hash of its number, so the number is stored nowhere.
- The queue has a second side, Reviewed: without it an answer could not be found again to change.
- Taking off any tag by hand is remembered as a refusal, one Kenny set by hand included.
- Out and In: a refund comes off what went out; it is not income.
- A statement feed is stale after two days.
- Tabs are Today and Queue only, until Rules and Notes exist. The email filter waits for email.

**A bug worth knowing:** on a touch screen a text box still has the focus when a button hears the
tap. A note typed just before Tag… was overwritten by the tag's own write. The button now saves
the note first, and the proof has a case for it by touch.

**Not done:** the bank's id test (only the first pair of files was there). Not tried on Kenny's
phone or against real Firestore by the session: the rules were proved on the emulator, the app on
`?mock`.

**Colour:** the plan gave this app coral, which Window Runner already has. It ships in coral, and
`shared/DESIGN.md` now says the ramp is used up and coral is shared.

---

*Moved from the plan on 2026-12-29, when it shipped:*

## Session 2 — The engine: rules, lenses and the first loop

- [x] `engine.js` with tests: tags and lenses (one tag per lens; me beats a rule beats a guess;
      a refused tag stays refused; trial, kept, retired), rules as records (`SPEC.md` §4), run on arrival, run over history.
- [x] Rules screen with the share of lines rules deal with; saving a rule says what it would touch.
- [x] Lenses screen and View by on Today. The three starting lenses; the `what` tags are drafted
      with Kenny from his own data, in the app, never in the repo. (The place for them is built; the
      tags themselves are Kenny's step, still open.)
- [x] Queue: the question per item, from the asked lens and the nearest rule.
- [x] Balances (`SPEC.md` §7): where each account stands on Today, and a gap as a queue item.

### Session 2 handover (2026-12-29, 0.2.0)

**Built:** `engine.js` came first, in a session of its own (commit `0e12acc`); this one put it to
work. Rules run on upload and over history, the Rules and Lenses screens, View by, the queue's
question, a hand tag offered as a rule, where each account stands, and gaps as queue items. No
security rule changed: Session 1's block already covered every collection. The version bump also
covers the engine's earlier change, which had shipped without one.

**Decided while building** (in `SPEC.md` where it lasts):
- The starting lenses live in code until changed, so nothing is written on a first open and two
  phones cannot both seed them. `what` is kept and asked but empty; the other two start on trial.
- The share of lines dealt with counts what the rules would review alone. Counting what they did
  review would never credit a rule for lines Kenny had cleared before it existed.
- A hand tag is not offered as a rule when lines alike were given different tags by hand: the
  first statement had a merchant whose name could not say which of two services a line was for.
- A proposed rule matches on "starts with", with only trailing references dropped. Cutting at the
  first number would have made one rule out of every line that begins with the same bank wording.
- View by counts spending and Today's Out takes refunds off, so View by says both figures. The
  alternative, netting refunds into a lens, would give a tag a total its lines don't add up to.
- A changed lens does not rerun the rules, since the spec says it changes no item.

**Two mistakes found in the engine by using it:** it trusted `seq` even when two files had each
brought half a day, both counting from 1, which made a false gap where `chain()` saw none; now the
balances decide, and a test holds the two to the same answer. And a first OFX taken at midday
swallowed the lines that came later that day; a balance now names the last line it covers.

**A CSV after an OFX** proved the lines but left no balance behind, because raw lines are never
changed. The file's closing balance is now kept as its own fact in that case.

**Left out, on purpose:** reordering rules (the order is the order made), renaming a tag, linking an
expected item from the rule sheet (Session 5), the email filter (Session 7).

**Not done:** not tried on Kenny's phone or against real Firestore. The `what` tags are Kenny's step.

## The connector spike (2026-12-29, Session 3's first step, done early)

A throwaway function, kept outside the repo, to walk the real steps before Session 3 is built:
three tools on fixed, invented figures. `briefing` returns text, `glance` returns the same facts
with a card (an MCP Apps view, one HTML file with the client library inlined), and `mark_reviewed`
pretends to write and stores nothing. One static token in a header; no data is read.

**Built on:** `@modelcontextprotocol/server` 2.6.0 with `@modelcontextprotocol/node` 2.1.3 and
`@modelcontextprotocol/ext-apps` 2.2.0 (the v2 packages that replaced the single SDK package),
`firebase-functions` 7.4.1, Node 22. One server and one transport per request, no session id,
JSON responses.

**Proved, locally and then on the deployed function, by real MCP calls:** no token and a wrong
token get 401; the three tools list with their read-only flags; each answers, and bad input is
refused; the card is served as one file of about 267 KB. Live calls took about 0.3 seconds each,
the card about a second.

**Found:** a GET opens a listening stream that never closes. The first local run hung on it, and
on a function it would hold an instance until the timeout, so anything but POST now gets 405.
The real connector does the same.

**The plan upgrade:** the first deploy was refused because the project was on the free plan.
Kenny moved it to pay-as-you-go the same day. The free quotas used to shut a product off and now
bill, so a budget alert is the guard; it emails and stops nothing. The deploy then created the
function but could not set an image cleanup policy; one was set by hand (images older than a day
are deleted).

**The region:** the spike went to `us-central1` by default. The database is in `africa-south1`
and cannot move, and Functions 2nd gen runs there at the cheaper tier. Claude's servers call the
function, so one long trip is paid either way; beside the database it is paid once per call and
not once per read. The real connector goes to `africa-south1` (Kenny raised it). The spike stays
where it is: it reads nothing, and moving it would change the address under the phone test.

**Adding it to Claude (Kenny, on the laptop):** the Add custom connector screen detected the
sign-in by itself ("API key, Detected") and offered to send the key as `Authorization: Bearer`, so
no header had to be typed. Once added it showed Connected and sorted the tools from their own
flags: `glance` under interactive tools, `briefing` under read-only tools, `mark_reviewed` under
write/delete tools. The read-only and UI flags on a tool are therefore worth setting with care.

**Not yet known:** whether voice on the phone reaches a custom connector, whether the card draws
there, and whether a write asks first. Those are Kenny's phone test; the spike function is
deleted after it.

**Also looked at that day, for the other sidequests:** a review of every app's spec and plan
found one thing the paid plan makes worth doing, scheduled database backups (wanted in
`shared/KIT-PLAN.md`, no code), and nothing else yet. The "no paid plan" lines in `AGENTS.md`,
`shared/KIT.md`, `shared/KIT-PLAN.md`, `shared/CONNECT.md` and `family-tree/PLAN.md` are now out
of date and await Kenny's restated ruling.

**The phone test (Kenny, 2026-12-29):** all of it worked, and easily. Voice reached the
connector and spoke the briefing, the card and the pretend write worked through to "nothing was
stored". That settles the biggest unknown of the design: the morning can be spoken. Kenny did
not say whether the write asked first; Session 3 checks that on the real tools.

**What did not work was the name.** Dictation turns the Afrikaans words into something else every
time ("Kenya Health" was one), which Kenny called "super frustrating". He first thought of
renaming the whole app and then ruled, the same day: "Let's not rename it yet. Maybe we can just
have some shortcut". So the app keeps its name, and the connector gets a plain English spoken
name. The name a connector is added under is Kenny's to type in Claude, so this costs no code;
the server's title and its tool descriptions carry the same words so that Claude matches them.

**The spoken name is "My Money"** (Kenny, 2026-12-29), chosen over "King": two common English
words that dictation should leave alone, where "King" has other meanings and might not be read
as a connector. Not yet tried in voice.

**Currencies (Kenny, 2026-12-29):** "since it's really early, I need to make sure that we support
multiple currencies", with a friend in the UK in mind who may try the tool. The model already
gave each account a currency, and the OFX reader already takes it from the file. What assumed
rands was the code around it: two formatters print "R", `totals` and `totalsBy` add every account
together, the CSV reader sets `ZAR`, and the reader names the bank. The ruling written into the
spec keeps it simple: a currency per account, totals per currency, and no conversion at all.
Exchange rates were left out on purpose: they need a feed, and a converted total looks more
exact than it is. A friend abroad is a separate account holder with their own data, which the
rules already give them; what they need beyond currency is their bank's file to be readable,
and OFX is the same from any bank. Built as Session 2b, small, ahead of the connector's tools.

---

*Moved from the plan on 2026-12-29, when it shipped:*

## Session 2b — Currencies (small; before a second person or a foreign account)

`SPEC.md` §7 "Currencies". Today the account stores its currency, but two formatters print "R",
totals add every account together, and the reader names the bank itself.

- [x] One money formatter that takes the account's currency; the engine's rule wording uses it.
- [x] `totals` and `totalsBy` answer per currency; Today and View by show one figure per currency.
- [x] A rule's amount condition records its currency and matches only that; tests for both.
- [x] A CSV's first upload asks the currency once; the bank's name comes from the file or is asked.
- [x] Invented data with two currencies in the mock seed; the upload proof covers a `GBP` OFX.

### Session 2b handover (2026-12-29, 0.3.0)

**Built:** all five items. `money()` in `engine.js` is the one formatter, `totals` and `totalsBy`
answer with a row per currency, an amount condition carries its `currency`, and a new account's
first file asks for what it does not say. No security rule changed.

**Decided while building** (in `SPEC.md` where it lasts):
- A raw line does not store a currency; its account does. `withCurrency` puts it on a copy as
  lines are read, so the engine's functions kept their shape. Passing a lookup to every one of them
  was the alternative, and one forgotten argument would have added pounds to rand.
- A line with no known currency totals in a row of its own and fits no amount condition: a visible
  oddity, not a wrong sum. An upload now writes the account before its lines.
- FNB's own files name no bank in either format (the OFX has no `ORG`), so the name is asked.
  An account already stored keeps its name, and its id: the hash still has "fnb" in it, as salt only.
- Not every currency has hundredths. The few that differ are a table in `engine.js`, not asked of
  `Intl`, because stored amounts rest on it.
- Three refusals the plan did not name, all from "never added together": a file in another currency
  than its account's, an OFX holding several accounts (the reader used to run them together),
  and a line that says it is in another currency than its file.
- Currencies are listed in the order of their codes. Putting one first would make it a home currency.

**Left out, on purpose:** changing an account's currency or bank after it is made (Parked). A wrong
choice today means deleting the data and uploading again.

**Not done:** not tried on Kenny's phone, against real Firestore, or with a real file from a bank
other than FNB. An account whose bank keeps several currencies under one number is refused for the second.

---

*Moved from the plan on 2026-12-29, done in the first part of Session 3:*

- [x] **The spoken name is "My Money"** (Kenny, 2026-12-29): dictation mangles the Afrikaans
      name. The connector is added to Claude as "My Money"; the server's title is "My Money" and
      each tool description opens with it. The app, its id and its address keep their name.
- [x] The function runs in `africa-south1`, beside the database, and answers 405 to anything but POST.
- [x] Sign-in by a token per person; only its hash is kept, in Secret Manager, mapped to a uid.
      (The code is there; the secret itself is not made yet.)

## Session 3, first part — the connector's skeleton (2026-12-29, not deployed)

Commit d8e5607. Built beside Session 2b, so it was cut to what does not need `engine.js`: the
function, sign-in, the store and six tools, all in `ken-jou-geld/functions/`. Its `README.md` says
how it is tested and set up. No secret or service account was made, and it has never run against the
real database.

**Built:** `myMoney`, one function, two instances at most, a server and a transport per request, JSON
answers. `queue`, `find`, `read_note`, `save_note`, `note_gap` and `close_session`. The place for the
engine's tools, and for the copy of `engine.js`, is marked at the end of `tools.js`.

**The store is the access control.** The Admin SDK walks past the security rules, so one module
(`store.js`) builds every path from the token's uid. An id is checked and never cleaned; only plain
data is written, so a Firestore "delete this field" value is refused; there is no delete; and only the
collections on its `WRITABLE` list can be written, today `knowledge`, `sessions` and `gaps`.

**Tested:** 31 tests on the Firestore emulator with invented data, calling the real function over
HTTP and the store directly. Ten guards were then each removed in turn, and the tests caught every
one. It also loads in the Functions emulator, reads its secret and answers. The repo's own gates
pass without this folder's packages.

**Found while building:**
- The REST transport (`preferRest`), which may shorten a cold start, cannot run on the emulator: it
  asks for real credentials. It was left out, so that what is tested is what runs.
- `Intl` gives 17 currencies other decimals than `engine.js` does (a forint would have been said 100
  times too big). A test now holds the connector's formatter to the app's until it uses the app's.
- The emulator does not ask for a missing index. Every query filters and orders on one field, or uses
  equal-tos only, but only the real database proves it.

**Chosen in the build, all open to change:**
- Sign-in is checked before the method, as in the spike: a stranger's GET is 401, a signed-in one 405.
- `note_gap` refuses a figure, since gaps are copied to this public repo. It cannot recognise a
  merchant or a name, so a gap is read before it is copied.
- `find` looks back one year unless given a first day or a tag, and says so.
- `queue` leaves out the differences between balances, and says so, until the engine is copied in.
- `queue` counts what is reviewed and takes it from the items, since a database cannot be asked for
  the annotations that are not there. An annotation whose item is gone would make the count too low and
  could hide an old item. The app leaves none, unless a "Delete all" failed halfway.
- `zod` 4.6.7 is pinned as a fifth package, at the version the MCP package already brings.

**Where the code and the spec disagreed, or the spec was silent** (corrected in `SPEC.md` the same day):
1. `uploads`: the spec, the rules and the app name three raw collections, and an Import can replace an
   upload. Chosen: the connector treats it as raw and never writes one.
2. Every document carries `_updatedAt`. The spec did not say so.
3. An upload's id is the first 32 characters of its file's hash, not all of it.
4. A feed's id is `statement-<account>`.
5. "Three are there from the start": nothing made the starting notes, and no slugs were given. Chosen:
   each is made when first written, as `what-matters-now`, `how-things-are-treated` and `open-questions`.
6. `sessions.reviewed` could have been a count or ids. Chosen: a count.
7. A gap's `version` before it ships, and a note's first writing. Chosen: empty; and a change like any
   other, whose `was` is empty, so its date and reason are kept.
8. The queue holds emails in the spec. The app's shows lines and balance differences, since there is no
   email feed yet; the connector's reads lines and emails.

**A note's history, decided for Session 4** (by the architecture session on Kenny's behalf; he can
reverse it): each change becomes a document of its own under its note. As built, a note keeps the full text of
every change inside itself, and Firestore stops a document at 1 MiB: about 180 changes of a 5 KB
note, after which the connector refuses the save and loses nothing. Three things follow. The rules match one level
under a person, so `knowledge/<slug>/changes/<id>` is refused today and needs a rule, cases first.
Export, Import and "Delete all my data" walk the top-level collections only: they would leave the
changes out, and a delete would leave them behind. And the connector's `save_note` and `read_note`,
which use the list inside the note, change with it, along with any note saved before then.

## Session 3, second part — the engine's tools and a note's history (2026-12-29, not deployed yet)

App 0.4.0, connector 0.2.0. In order, as the plan asked:

**A note's changes are documents,** `knowledge/<slug>/changes/<id>`, before any note was ever saved live.
The rule keeps each as it was written (no update, its owner included) and allows nothing else to be kept
under a document. Six rules cases and four guards, each guard shown to turn its own case red. In the connector
the store does the keeping: `keepNote` writes the note and what it replaced in one transaction, and
the general ways to write refuse `knowledge`, so no tool can lose what a note said. `read_note` gives the
newest 20 changes, or 5 with their text, and older ones by asking.

**Six tools on the engine:** `briefing`, `summarise`, `review`, `save_rule`, `save_lens`, `save_expected`.
`queue` has the app's question for each item, and the differences between balances. `find` knows a kind
taken from the sign. `tools.js` was split by job, since one file had grown to do everything.

**Rulings that changed the plan** (the architecture session, for Kenny):
1. *Deployed from the laptop, not from CI:* `make deploy-connector`. A CI deployer would need a key with
   broad deploy rights stored in GitHub, which is a larger risk than the one it removes.
2. *The project's default service account, for now:* a narrow one needs `gcloud` or the console, and
   the session had neither. What to create is under Owner steps.
3. *The note's history before the first deploy,* so that no live note is ever in the old shape.

**Chosen in the build, all open to change:**
- `save_rule`, `save_lens` and `save_expected` say what they would do and write nothing unless called with
  `save`. One call that says it and does it at once would have asked for the yes too late.
- A rule run over history reads each annotation again inside its transaction and works it out from that,
  so an answer given on the phone in the meantime stands. A test makes one in the middle of a run.
- `review` saves all or none. A guess never marks an item reviewed, and a kind is never guessed, since the
  totals rest on it. A link is kept on both items, and One item now shows it.
- `review` and the three that save are flagged as changing what is there, since a tag or a rule's words can be
  replaced. The skeleton flagged every write as only adding, which would no longer be true. How
  Claude treats that flag in voice is not known yet.
- The queue, the briefing and a rule read every line, as the app does. The plan had said to ask by
  date; the question, the gaps and the rerun cannot. Memory went from 256 to 512 MiB for it. The skeleton's
  count of what is left, which an orphaned annotation could throw off, went with it.
- "Yesterday" is Johannesburg's. The function's clock is UTC, two hours behind.
- `briefing` also gives the text of What matters now, which saves a call, and the days of the last
  session and the last reflection, or the ritual could not know when one is due. It says nothing
  about this week: that is Session 5's.

**Tested:** 54 tests on the emulator, every tool with the second person in it. Thirteen guards were each
removed in turn and the tests caught every one.

## Where tags live (2026-12-29, 0.5.0)

Not a planned session: what Kenny found the first time he used the app with his real statement. Tags
are the thing used most and had no place of their own.

**What he found.** To give What its tags he had to scroll to the end of Today, into View by, press Lenses, then
What: "a really weird place" that "confused me a bit". And in the tag sheet, tapping another tag while typing
a new one cleared the text: "frustrating". Each tap drew the whole sheet again, the box included.

**What was built,** from a design pass on the canvas the same day: a Tags tab in place of the Lenses page; a
tag made on the queue's card, the first of an empty lens too; View by only switches; what is typed
outlives a redraw. The fourth tab is still called Rules: the canvas has "Learned", for rules now and notes
later, and that is not agreed.

**Found while building:**
- In a rule's sheet the box did keep its text, but Save stayed grey while the only thing the rule did was a tag
  typed and not added. A typed tag now counts at once, in the words and the numbers too.
- In the lens editor, Save with one of Kind's tags still in the box dropped it without a word and closed. It
  now says why and stays open.
- A box on a page is the same element put back after each redraw, with its focus and its place in the text.
  On a touch screen the tap's own click arrives after the button has gone, so the focus is taken again
  after it.

**Chosen in the build, all open to change:**
- "Looks right" and "Tag…" stay on a card whose lens has no tags, beside "Name what this is": without them a line
  Kenny can't name would have no plain way out of the queue.
- Undo after a new tag takes it out of the lens as well as off the line, so a slip of the thumb leaves nothing.
- A box on a card refuses a tag that another lens in force holds. The editor still allows it, as before.
- A new tag that already sits beside another of the lens's on other lines asks for those to be settled first, as
  the editor does. The line being answered is left out: the answer settles it.
- "Other tags" lists tags whose only lens is retired too, as the tag sheet does.
- The box on Tags stays open after Add, so several can be typed one after the other.

`engine.js` gained `toName`, which picks the empty lens to ask about; `question` and the order of who wins are
untouched, and the connector doesn't use it.

**Tested:** the proof has a part of its own for this, 30 checks. Five breakages were each made in a copy, and
it caught every one.

---

*Moved from the plan on 2026-12-29, when it was deployed:*

## Session 3 — The connector

- [x] **The real steps are walked** (history, "The connector spike"): on Kenny's phone voice
      reached a custom connector, the card and the write worked. Delete the spike function once
      the spoken name is tried.
- [x] The project is on pay-as-you-go (2026-12-29); the spike's old images are cleaned up after a day.
- [x] **The skeleton** (history, "Session 3, first part"): `ken-jou-geld/functions/`, a token per person,
      `store.js` the only way to the data. Tests: `npm test` there.
- [x] **Everything but the deploy** (history, "Session 3, second part"): a note's changes as documents
      (0.4.0), the engine's six tools, `firebase.json`, `make deploy-connector`, rule 1's exception.
- [ ] The secret `KJG_TOKENS` (`ken-jou-geld/functions/README.md`).
- [ ] `make deploy-connector`; an image cleanup policy for `africa-south1` if the CLI could not set one
      (`firebase functions:artifacts:setpolicy --location africa-south1 --days 1`).
- [ ] After the deploy: every read tool on the real database (the emulator hides a missing index), a cold
      start timed, and whether Claude asks before a write.

### Session 3 handover (2026-12-29, connector 0.2.0 deployed)

Kenny set the secret himself, with the session's script: its permission check had refused to do it.
`make deploy-connector` then made `myMoney` in `africa-south1`. The CLI gave the project's default service
account the right to read the secret by itself. It could not set an image cleanup policy, and so ended in an
error with the function live; the policy was set by hand (one day), and a later deploy should not meet this.

**Checked on the real database,** with counts, codes and timings only: no token and a wrong one get 401, a
signed-in GET 405; twelve tools with their flags; every read tool answers, no query lacks an index,
so the repo still needs no indexes file. There was real data to answer from.
A warm call takes 0.05 to 0.4 s, the briefing up to 1 s. COLDSTART

**The first signed-in call was refused with a 401, seconds after the deploy.** It was Google's front end, not
the function (its log: "The access token could not be verified"): until public access has spread, it reads
our token as one of its own. Wait a few seconds after a first deploy before blaming the token.

**Written for real:** one `note_gap` that begins "TEST ENTRY". No other write tool has run on the real
database, and no note exists there yet, so reading a note's changes has only run on the emulator.

**Not known yet:** whether Claude asks before a write, and how the spoken name does. Both are Owner steps.

**Added 2026-12-29, where the text above says COLDSTART** (a placeholder pushed before the figure was in): after 18
idle minutes the first call took 2.6 s, about 1.9 s of it the instance starting. The second deploy, which
carried 0.5.0's `engine.js`, ended cleanly.

## The Gmail trial, the bank's notices and the phone (2026-12-29)

Three checks on one afternoon, and the ruling they led to. Figures here are shares and counts of a sample;
nothing from a message or a line is recorded.

**The Gmail trial** (Kenny, in a chat with Claude's Gmail connector, 60 days of mail). Google's own consent
screen offered read access by itself, so read-only was granted at the source and no write tool could work.
About a quarter of the mail was financial. Three of Gmail's categories (Promotions, Social, Forums) held
a third of all mail and nothing financial: a free first cut. The sender's domain was the cleanest signal and
subject words the widest; each missed or wrongly caught a few in a hundred, and a domain fails for a sender
that sends both kinds. Gmail's category alone was weak: all financial mail sat in two categories, but most of
the larger one was not financial. The chat sorted the mail by sender and subject and then scored those two, so
their figures flatter them. Three in five financial messages were one bank's notices; bills and renewals came
to about four a week.

**Do the notices match the statement?** (a subagent with the three read tools, two sample weeks, a script
matching on amount, account and day; counts only came back). Of the notices for the statement's account, 94%
matched exactly one line; the rest were a repeated purchase on consecutive days, an amount that probably
changed before posting, and a reversal. In reverse, about a third of the account's lines had no notice: most
were small, as if under a smallest amount, and a few larger ones were missing with no reason found. A notice
came a median of two days before its line posted (cards two to four; payments the same day). The subject holds
the amount, merchant, account, card and time, and the snippet the available balance, so no message needs
opening. Two in five notices were for another account, and every notice names its account, masked. Not
measured: debit orders, which can come as one digest with items cut off, and money coming in.

**The phone** (a subagent, the web only). The bank's app exports no transaction history as data, only stamped
PDF statements; its online banking documents an emailed export of an interim statement, and of a recreated one
in CSV, OFX or QIF, which nobody has tried in a phone's browser. There is no API for a private person, and the
bank tells customers never to share a login, which rules out the aggregators that ask for one.

**Kenny's ruling.** "South African banks are notoriously bad at giving you access to your data. So let's lean
into as close to real time as possible from the emails, and I'll just have to do manual dumps of the files
every couple of days." And on the reminder: "gentle nudges", such as "it's been three days since you gave me a
full statement file", because "I'll just be too lazy to drop the full files every day". So Gmail moves ahead
of expected items, a notice is a claim shown as spent and not yet posted, and the statement stays the truth
(`SPEC.md` §3, §7, §12). The earlier order (connector, card, Gmail) stands in the table as it was decided.

**Two balances.** Kenny: "In South Africa, they're very explicit about the sort of balance and the available
balance." He took Today's figure for the available one. It was the ledger balance, and it matched the bank's
own screen to the cent; the card's was a few rand out, as a line posted after the download would make it. The
available balance is in neither statement file. The notices carry it, so the email feed is what brings it, as
a balance of its own kind and never mixed with the other.

**The first card file** (structure only). It calls itself a cheque account, and names the card by a masked
number that may be the same for every card of its kind: Session 6 has both. The bank's screen shows the same mask.

---

*Moved from the plan on 2026-12-29, when it was built:*

## Session 6 — The credit card as a second account

- [x] Ask Kenny for one card export; parse it; settle how a payment to the card and the card's
      own line are linked as one transfer.

### Session 6 handover (2026-12-29, 0.6.0, connector 0.3.0)

**What the first real card file showed** (structure only; Kenny gave leave to read it). An OFX in a zip that
calls itself a bank statement of a cheque account, with no word that it is a card. Its number is masked, and what
shows of it can be the same for every card of its kind. No bank name, no available balance; what is owed is a balance
below zero. No line has the cheque account's card shape. The words can't be relied on to tell a payment to the card, so
the matching doesn't look at them.
The new reader gives that file the account and the line ids 0.5.0 gave it, so uploading it again adds nothing.

**What was built:** a masked number is a card; an account's name, type and bank can be put right from Today; Upload
says where a file goes, and asks for a card's; a payment to the card is one transfer (`SPEC.md` §3 and §7).

**Found while building:**
- A second card's file was first offered the first card's account, already chosen: one quick tap from being poured in for
  good. Where the account has other lines from the same days and none of the file's, nothing is chosen now.
- The connector let a line that was half of one transfer be made half of another, because it looked only at the items
  named in the call. A test caught it: `review` reads what each item is linked to as well.
- A link had to beat a rule. The other way round, a rule made later would give one half another kind and leave the other a
  transfer, so a total would be out by the whole amount.

**Chosen in the build, all open to change:**
- Five days, the number the spec had for an email and its line. A match also reviews both lines.
- Money out of a credit account is never matched or asked about, or every purchase that happens to equal some money in
  would be a question. Cash drawn on a card into another account is linked by hand.
- Currency still can't be corrected: rules' amounts and links rest on it.
- The connector asks and never matches by itself: lines only arrive in the app.

**For Session 7:** an email's amount is a claim, so `transfers` takes lines only. A notice of a payment to the card
may come for both accounts; the lines settle it when they post.

**Tested:** `shared/proofs/ken-jou-geld-card.mjs`, 56 checks. Fifteen breakages were each made in a copy, and it caught every
one. The connector's own tests have six more, for its half.

---

*Moved from the plan on 2026-12-29, when it was built:*

## Session 7 — Gmail (next; history, "The Gmail trial")

- [ ] The script in the person's own Google account, read-only scope and nothing else, with `SPEC.md` §3's
      three steps and no model. `ingest`: its own token, able only to add an email. The heartbeat.
- [ ] Notices read from subject and snippet: amount, currency, merchant, the account's tail, when; the
      available balance as a balance of its own kind (§7).
- [ ] In the engine, tested: a notice finds its line by itself and is in the queue only when none comes in
      seven days. Bills and renewals are queue items, receipts evidence. Rules per sender.
- [ ] "Spent, not yet posted" on Today and in `briefing`, for each account, in no total; the nudge at three days.
- [ ] Notices for an account with no statement yet are kept and shown apart.

*(The boxes as they stood. All five are built; what waits is in the plan.)*

### Session 7 handover (2026-12-29, 0.7.0, connector 0.4.0)

**What the bank's notices look like** (the fixed words only, read with the three read tools; nothing filled in was kept).
The subject is one sentence and the snippet repeats it with the available balance put in, so nothing needs opening. The sender's
address is not in the bank's own domain, so no address is in the code: it is learnt when a person says whose notices they are. The
account's number shows as its last six digits. For a card that is the account's tail and not the card's own. Debit orders come as a list
that the snippet cuts off.

**What was built:** the script in Gmail (`gmail/`), `myMoneyIngest` with a store and a token of its own, a reader for the notices, `mail()` in
the engine, and what the app and the connector say of it (`SPEC.md` §2, §3, §7, §9). No change to the rules was needed: `emails` and
`balances` could already be created and never updated.

**Found while building:**
- An email's annotation goes by its id, and a line's by its own, in one collection. So an email's id is `mail-` and Gmail's, or one
  could have landed on the other.
- Seven days by the clock would have asked about every notice whenever a statement was a week late. It counts from what the statements reach.
- A shop's first word alone ("The", or a chain's name) offered the wrong line. Two words, where both names have two.
- Naming the new secret with `defineSecret` would have stopped the connector from being deployed until that secret exists. It is named as text.
- `gmail.metadata` is a narrower permission, but Google refuses a search with it, so reading is the least that works. The request names the fields
  it wants back, and no body is among them.

**Chosen in the build, all open to change:**
- Every ten minutes; fourteen days back the first time; quiet after three hours.
- A list of just one payment, whole to its closing words, is read as a notice.
- A reversal cancels a purchase only when exactly one could be meant.
- Moved to another account, and coming in, are said apart from spent.
- A notice from before the account's first line waits for nothing.
- A hand sort reviews the email. Its rule leaves the next bill or renewal in the queue, and reviews the next receipt or confirmation.
- "Nothing to do with money" offers a rule too, or one newsletter would ask every week.
- Only the app puts a number to an account; the connector says there is one to name.

**Could be better:** the same amount at the same shop on consecutive days fits two lines either way round, so both notices are asked about.
Taking the exact day first would settle most of them.

**Not known until real mail arrives:** Google's documents don't promise a snippet in the reply the script asks for. Without one the notices
are still read, from the subject, and only the available balance would be missing. The script was tested with Google's part played by hand, and the
consent screen's exact words were not seen.

**Tested:** the reader, the engine and the script under `node --test`; the function on the emulator, with a second person's tokens at both doors;
`shared/proofs/ken-jou-geld-email.mjs`, 53 checks. Guards were taken out one at a time in a copy: 17 in the functions, 14 in the script, 19
in the app. One got past at first (a rule made in the app not kept on older emails), and has a check now.

---

## A second way in for email: Claude fetches it (2026-12-29, 0.8.0, connector 0.5.0)

**Why.** Kenny, on being given the script's nine set-up steps: "It feels like it went from really simple into super complicated." He asked what a
friend would have to set up. A pasted script is a hard ask of a second person; connecting Gmail in Claude is one click and Google's own
read-only consent. He chose both, the script for a feed that runs by itself and this for one that needs nothing.

**What was built:** `email_search` and `add_emails` on `myMoney`; `emails.js`, the one path both ways take, with the filter now on the
server as well as in the script; which way the mail came and how far it is in, on the heartbeat; the row on Today; the ritual's part before
the briefing and its monthly check (`SPEC.md` §3, §9, §10). `shared/firestore.rules` didn't change.

**Found while building:**
- Gmail's connector says it leaves out the dots before the @ in the addresses it returns. An account's notices are held by sender and number, so one
  bank would have been two, and naming the account by one way would have left the other's notices apart. Senders are compared without those
  dots now, in the engine, the filter and the script. That is why `engine.js` and `Code.gs` changed.
- The three-hour warning would have been on every afternoon for someone with no script. Silence between chats is no fault, so it is the script's only.
- A search gives newest first. Stopping halfway and calling it done would have left a hole that nobody would see. So the mail is gone through
  in pieces of two days, oldest first, and the feed moves on only from a piece that was finished and could all be read.
- The last piece of the fortnight ended a moment before "now" and was said to have more after it. A test caught it.
- Two guards had no case that noticed them gone at first: a search ending in the future, and fetching while the script is running.

**Chosen in the build, all open to change:**
- What to search for is a small tool of its own and not part of `briefing`. The mail comes first, and the briefing would have had to be read twice.
- A search is by whole domain for a sender the person has settled, since the dots can't be relied on there either; not at the big public mail hosts.
- Labels aren't handed over, only the category, with "sent" for the person's own mail.
- A time without its zone isn't guessed: that email is counted as unreadable and asked for again.
- When the script and Claude have both been used, the heartbeat tells of the last one only. If the script stops while Claude fetches each morning,
  Today shows Claude's name and doesn't warn about the script: the mail is in. Google emails the person about a failing script.
- Ten emails a day is an estimate. Nobody's mail was counted, and none was read for this.

**Not known until the first real try:** the time format, the labels and the five messages a conversation are from Google's documents. That a search by
seconds works is documented for Gmail itself and not for its connector: if the first fetch finds nothing at all, look there first. Nor is it known whether
a chat needs the connector refreshed to see the new tools, how long a fetch takes by voice, or whether Claude keeps quiet about it.

**Tested:** the connector's tests on the emulator, 84, with ten new ones; the script's filter and the server's held to one answer over a
table of cases; `shared/proofs/ken-jou-geld-email.mjs`, 59 checks. 31 guards were taken out one at a time in a copy, 27 in the functions and the engine
and 4 in the app, and each turned a case red.

---

## Where each fact came from, a quick look for missed mail, and no Project to set up (2026-12-29, 0.9.0, connector 0.6.0)

**Why.** Three asks of Kenny's on the day the second way in went live: "Make sure our data format includes details about *where* the transaction
came from if we ever need to audit. Including dates, routes, etc."; "the claude one every morning should do a quick light-weight audit to see which
mails we might have missed"; and a morning review that needs no Claude Project, for Kenny or a second person.

**What was built** (`SPEC.md` §3, §7, §9):
- `origin` (route, reader, version) and `seenAt` on every raw fact, written with it. Repeats are counted on the heartbeats. One item and `find` say it.
- The quick look: one more search each morning, for mail with none of the filter's words. It replaced the ritual's monthly check.
- `how_to_review`, which hands Claude `RITUAL.md`. The server's instructions and `briefing` send Claude there.

`shared/firestore.rules` didn't change: for this app it checks no field, only whose corner it is and that raw is never updated.

**Chosen in the build, all open to change:**
- One small object, `origin`, and not three loose fields, so that an old record lacks one thing and not three. A line has none of its own: a file's
  lines share their upload's, and thousands of copies would say nothing more.
- A repeat adds to a count per route and says nothing of which email it was. The script sends its last hour again every ten minutes, so `again` is large
  and means little; `other` is the one to read: how many emails both ways brought.
- An email stored before `origin` counts as `again` when it comes back, since which way it first came isn't known.
- `reader` is the bank whose notice an email was taken for even when its form was not read whole, so a form that is failing can be found by its reader.
- The quick look leaves out the filter's words and not its senders. A bank's address is known by its domain in a search, and another address
  there is just what it might find. So it may turn up mail that is in already, which only counts as a repeat.
- The first look covers a day, later ones run from the last look, a week at most, and not twice within twelve hours. 25 conversations is one page.
- What Claude picks in the quick look is kept though the filter wouldn't. Advertising and sent mail still are not.
- The function reads the ritual once, as it starts: without the copy it can't start at all, so a deploy that forgot it would fail and not go quiet.

**Not known until it is tried:** whether Claude reads the ritual unprompted on "My Money, good morning", whether a chat shows the new tool without the
connector being refreshed, how long the quick look adds by voice, and how good Claude's eye is for what is about money.

**Tested:** the connector's tests on the emulator, 88; the email proof, 60 checks, and the upload proof, 96, both with where a fact came from. 53 guards
in the functions and the engine were taken out one at a time in copies, the last build's among them, and each turned a case red.
**For the next one who does that:** ten runs on one emulator time out and fail even with nothing taken out. Give each its own emulator, on its own port,
and look at the run with nothing taken out before believing any other.

---

## One tab for spending and its tags (2026-12-29, 0.10.0)

**What Kenny found** after a day with a Tags tab, and View by at the foot of Today: "I still think there's a UX issue. Either we need to make that
lens a key thing at the top of our today screen, [or] we have a different lens screen. But it feels like today and Queue is already like quite
similar." Shown two options on the canvas, Kenny chose the first: "View by and Tags become one Spending tab; Today keeps one line."

**What was built** (`SPEC.md` §2): the Spending tab in place of Tags, with View by on it, each tag opening its lines, and the lens on
show added to and edited under its totals. View by and Edit tags left Today, which has one line for the month. This undoes the 0.5.0 choice of a tab
of cards. The engine and the connector didn't change: no tool's text names either screen.

**Found while building:**
- `totalsBy` counts spending alone, so under Kind it gives income, refunds and transfers no lines at all. That is right for a total and would
  have been untrue on a screen that lists Kind's tags. Their figures are asked of `totals`, a kind at a time; it leaves transfers out, so they show
  their lines and no figure.
- "Not tagged yet" can count lines that were all reviewed without a tag. To review then has none of them, so the queue opens on Reviewed.

**Chosen in the build, all open to change:**
- A tag with no line in the period is named below the list and has no row: a dozen rows of nothing would push "+ Add a tag" off the screen, and
  twice over with two currencies.
- The tab opens on the first kept lens. Kind comes after the kept ones, before those on trial.
- Today's line sits after what isn't posted yet and before Since yesterday, whose lines can run long. It always opens this month.
- A new lens is the one shown once it is saved. What a lens is, once a note on the Tags tab, is said in its editor.
- "Not tagged yet" is in the colour for something unfinished, as on the canvas.
- The queue opens whole, not on the untagged lines alone: it has no such filter.

**Tested:** the engine proof has a part of its own for this, which works each figure out again from what is stored; the upload proof has the two
currencies.

## The first spoken session (2026-12-29)

Kenny ran the first review by voice, on the phone, the afternoon the email feed went live. He brought
back a handover the chat had written and the whole conversation. This entry is the orchestrating
session's reading of both: counts and patterns only, nothing from a line or an email.

**What worked, and must keep working:**
- "My Money" was heard, and the review started from it with the briefing: what was new, each account,
  what is not posted yet, what is available, the queue.
- Kenny used a word of his own for a tag that exists. Claude used the existing tag and said so; Kenny
  asked to be steered back each time, and that went into his note.
- A meaning Kenny gave for a bank's short reference went into "How things are treated", in his own
  store, and a gap in the tool went to the gaps: the two were kept apart once Claude explained it.
- Kenny made a lens of his own, on trial, for things he wants to stop paying for. It is the first lens
  that came from a session, not from the starters.
- Claude said plainly what it had not done, and which match was its own guess.
- Kenny: "That last session felt like there is something magic."

**What got in the way** (the gaps as the session saved them, already in general words):
1. data: a bank's notice that lists several payments was not matched to its posted lines, and its text
   was cut off before the second payee. It was still in the queue a day after both lines had posted.
2. tool: rules should be made by default and announced, with the chance to undo.
3. tool: the app's own card could not be shown in the chat. (The connector that is live never had one;
   the trial connector did. Claude drew a stand-in from the briefing, which Kenny liked.)
4. tool: rules sort emails by sender but never a bank's own notices.
5. data: a bank's email about a payment is only a notice, sorted and linked by hand. Kenny wants it
   treated as a possible transaction and matched to its line when that posts.
6. tool: noting a gap returns no id, so the session record cannot list its gaps and counts none.
7. tool: queue items are settled one at a time, so a large backlog is impractical by voice.
8. tool: nothing lists the tags and the lens each is in.
9. data: the What lens holds no tags, so tags old and new sit in no lens.
10. tool: a tag given in capitals is saved in lower case without saying so.
11. tool: the close has no step that looks back for learnings: for the notes, for the tool, for rules.
12. tool: learnings have no easy way back to where they belong. Kenny: "these feedback loops are not a
    side effect of the system, they are the entire system. This is inherently a learning system about my
    finances. So the learnings must flow."

**What the conversation showed that the handover did not:**
- Three items were settled, and Claude asked for a yes about ten times: before the rule, each gap, each
  line of a note, the lens and the record. Kenny: "It also feels a little bit cumbersome every single time."
- The session ran inside a Project whose pasted instructions were older than what the connector has
  served since 0.9.0. Claude took the Project to be where its instructions live, and said two of the
  changes were "an edit on your side". Kenny: "All those instructions should be stored somewhere else,
  not in the project." They already are; the Project is what has to go.
- Claude could not say where a gap ends up ("somewhere public", "as issues or as a file"). The ritual
  never told it.
- The record was saved after the fifth gap and could not be saved again, so seven gaps are in no record.
  The chat wrote a handover by hand and could not read the gaps back to check it.
- With the whole backlog waiting, the queue started at the newest item and went one by one. Nothing
  offered the backlog in groups.
- Replies in voice often came twice, a long one and then a short one.
- Kenny, on carrying the handover across: "I have a squishy human context brain and I forget things.
  Just make it easy for me, please."

**Kenny's rulings, the same day** (`SPEC.md` §12):
- What only adds is saved first and said after, with an undo. A question only before replacing or removing.
- A notice is a possible transaction, kept out of totals. He keeps the larger question open: totals are
  "currently a little bit prominent", and flows and states are not settled.
- Claude may open a bank's email that lists several payments, in a session. "Ultimately, it'll be cool
  if the script can maybe open the mail as well."
- The app moves to a repository of its own, private for now, where a gap becomes an issue, also for
  someone with no GitHub account: "Get it to grow up out of a sidequest."

**Not checked:** the twelve gaps against the store. Nothing reads a gap back yet; Session 8 adds that,
and the comparison follows it.

**Also settled since the plan last said otherwise:** Session 7's open steps. The script is pasted and
running, real notices arrive, and both accounts are named.

**Moved here from the plan, to keep it in its budget:** saving a rule tries it on every line twice:
0.25 s on the laptop for 3 600 lines and 80 rules.

## Session 8 — What the first spoken session asked for

Its boxes, moved from the plan:

- [x] **Save first, say after.** What only adds is saved, then said in one sentence; "undo that" reverses the last. A question only before replacing or removing.
- [x] **Many at once.** The queue in groups; a rule made by default is what settles a group.
- [x] **Read back.** The tags with their lenses; the gaps, each with its id; a close that counts its own gaps and can be saved again.
- [x] **What.** A tag given as what something was for joins the What lens. The loose ones that were there move in once Kenny agrees the list: the tools for it are built, the
      list is his, in a session. A tag's saved name is said when it differs.
- [x] **The close** offers each time: learnings for the notes, gaps for the tool, rules worth making. In voice, one short reply.

### Session 8 handover (2026-12-29, 0.10.1, connector 0.7.0)

What it does is in `SPEC.md` §9. Why it is so, and what the next session needs:

- **The undo is in the store, not in the tools.** `store.record(tool)` is the only way to write on top, and writes what was there in the same transaction. The first idea, each tool
  keeping its own, would have rested on nobody ever forgetting. A new tool gets its undo for nothing.
- **It deletes, which the connector never did.** To put back "nothing was there" a document has to go. The alternative was a rule switched off, an empty gap and a blank
  annotation left behind for each slip, and a test of "exactly as it was" that could not pass. The limit is in `takeBack`: only what that same change
  made, only while its print is the one the change left, never a raw fact, whatever the record says. One `.delete(` in the folder, and a test that counts it.
- **A print and not a copy** of what a change left is enough to see a later change, and halves what is kept. `_updatedAt` is not in it.
- **A rule goes on working after it is made,** in the app too, so putting back what the record holds isn't enough: undoing one also runs the other rules over whatever it reached since. That is the
  only place an undo works something out in place of putting it back.
- **An answer's tag joins What in the same transaction as the answer.** Two answers in a row each change that lens, so undoing the first would have been refused as "changed since". Its own
  tag comes out instead, unless something else has come to use it.
- **Groups are by likeness, and say how far their rule reaches.** Merging every name that starts with a shorter one was considered and dropped: it would hide the useful groups behind a word many
  descriptions begin with. So each group stands alone and says "which would take 3 others too".
- **Claude is only sure to see the text of an answer,** not the facts beside it. That was gap 6: the gap's id had always been in the facts. Every id a later call needs is now in the words.
- **Records are kept for good.** A rule over years of lines keeps those annotations as they were, a few hundred bytes each, and Export carries them. Nothing prunes them.
- **The app changed by one word:** `undo` is among what Export, Import and Delete all my data go through. Its rules in `shared/firestore.rules` already cover any collection in a person's corner.
- **Guards tried by taking them out,** each in a copy with an emulator of its own: writing over a later change, a record naming a raw fact, what a rule did later, the three hours, a clash in What, the yes
  before a changed rule and a reworded note, the pause that ends a session, and a stopped undo. Each turned the tests red.

**Not known until a real session:** whether Claude says one sentence after a save and no more; whether it uses `what` and not `tags`; whether "undo that" reaches the tool in voice; whether groups by likeness
are the ones Kenny would make. Claude may have to be given the connector's new list of tools first: refresh My Money in its settings, or start a new chat.

**Left open:** nothing in the connector settles a gap, so the twelve from the first session stay open in the store until something does. A rule can be changed only by its id, which `find` gives on a
line it touched; no tool lists the rules.
