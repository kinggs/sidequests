# Ken Jou Geld — spec

"Know your money." A private personal finance tool, for Kenny first. This is the app as it will
be. `PLAN.md` says what is built (so far everything but Notes and saying what is expected) and what is next,
`HISTORY.md` has the research and reasons, `BRIEF.md` the why. Where they differ, this spec wins
(§12 says where).

**The point:** a short session with Claude every morning, often by voice on the phone: what
happened, what is coming, what needs a decision. Everything else exists to make that session
fast and good. The data comes first, rules do the obvious work, and Kenny meets only what is left.
At heart it is a learning engine: four loops (§8) that make every morning better than the last.

```
feeds (statement upload, Gmail) → store (raw, write-once) → rules → queue → session → learnings
                                                              ↑__________________________|
```

## 1. Who uses it

One person, signed in with Google. Later perhaps one or two more, each reaching only their own
data. It is not shared, has no players and does not use Connect.

## 2. Screens

Built from the theme's parts (`shared/DESIGN.md`). A design pass with invented figures is on a
Claude Design canvas (Kenny has the link); it is a sketch, and this section wins.

- **Today** (Home). The queue count as the figure the screen is about, with "Clear the queue";
  where things stand (each account's balance, and as of when, §7; a tap opens the account, to put its name,
  type or bank right); since yesterday (out, in);
  this week (expected items and bills due, §6); each feed's last
  success (§3), and a quiet nudge when a statement is three days old ("3 days ago. When there's a moment, a new one confirms
  what the emails say"); the available balance (§7) on its account's row, under its own name;
  **spent, not yet posted** (§7), an account at a time, a tap opening its notices, and with them **Which account is
  this?** for a number no account has yet (§3); and one line for **this month**, its total out, which opens
  Spending on this month. Accounts in two currencies give one figure for each (§7).
- **Queue.** Unreviewed items, bank lines and emails together, newest first, filtered All / Bank /
  Email. A card shows the item, where it came from, and one question with two answers (a likely
  tag or the other; expected or a surprise; same thing or not). **Tag…** opens the tag sheet.
  The question is for the first asked lens the item has no sure tag from. The likely tag is its
  guess, else what most lines like it have (same merchant, or same description without the
  references on its end; a tie is no answer), else what the nearest rule gives: one whose words fit when its amount
  or day does not. With nothing asked, the question is whether it looks right. A gap between
  balances (§7) is in the queue too. A line that could be half of a transfer (§7) is asked about that
  first: which line is the same money, or none of these. A tag given by hand is then offered as a rule (§8).
  An email's card asks what it is (bill, renewal, receipt, confirmation, or nothing to do with money), or which line it is, or
  whether it fell away, and opens the original in Gmail. Its amount is sky and a line's coral. The filter shows once there is an email.
  **A tag is made where it is used:** a question about a lens ends with **+ New tag**, which opens a
  box on the card. Add puts the tag in that lens, tags the line and reviews it, as any answer does; Undo
  takes back both. When the asked lens has no tags yet, the card offers **Name what this is** instead, the same
  box, so the first tags come from real lines and there is no setup trip.
  Answering marks it reviewed. Undo, never a confirm. Its other side, **Reviewed**, lists what has
  been answered, so an answer can be changed later.
- **One item.** Three blocks, so the layers are visible: **Raw** (the bank's text verbatim, account,
  which file or email it came from, which way that came in, when it was stored and what read it: §7), **On top** (tags as chips, grouped by lens, each saying
  "rule", "you" or "matched"; note; status), **Linked** (the email or line it belongs with; for a transfer,
  its other half and **Not the same money**, which undoes it; for a line that could be half of one, the lines
  that fit and **The same money**; for an email and its line, each other, **Not the same** and **It's this one**). An email's Raw is
  its subject, snippet and sender, and how they were read.
- **Upload.** Choose the file as the bank gives it (a zip holding a CSV or OFX). Before a line is stored
  it says which account the file is for, how many lines and which days; for a card's file it asks (§3). The result says
  how many lines, how many were already here, how many are new, how many the rules dealt with, how many
  transfers were matched,
  and whether the balance adds up (§3). The first file of a new account asks what it doesn't say:
  the bank, and for a CSV the currency (§7). Leaving the question stores nothing.
- **Rules.** Each rule in words, how many lines it has touched, where it came from, and the
  share of lines rules now deal with (the first loop's score, §8): the lines they would review with no help,
  so one cleared by hand before its rule existed counts. **Run the rules over
  history.** A rule's sheet edits it; delete is in the sheet behind a hold.
- **Spending.** What the money went on, by any lens (§5), and where that lens's tags are looked after. From the top:
  - the period's total **out**, the same figure as Today's, then the period: this month, last month or all;
  - a chip for each lens, kept ones first with Kind after them, then those marked **on trial**, and **+ New lens** last;
  - the lens's tags, largest first, each with its total, a bar in proportion and its lines; a tap opens **its lines**
    for that period. **Not tagged yet** comes last, with how many lines, and opens the queue (on Reviewed, when each of them
    has been looked at). Under them, what was spent and what refunds took off, so it agrees with Out. Two currencies
    give a block each, with bars of its own (§7). Tags with no line in the period are named below, with no row;
  - **+ Add a tag**, which adds to this lens there and then, and **Edit this lens**, the editor (name, tags, state, asked), with
    the lens's state and whether the queue asks for it. A lens with no tags says so and offers the first. Kind has neither;
  - **Other tags**, those in use that no lens in force holds, and **Retired lenses**, each opening its editor.

  By Kind, spending, income and refunds each have their total. A transfer is in no total (§7), so it has its lines and no figure.
- **Notes.** The knowledge base (§8): **What matters now** at the top, the other documents,
  then **What we learned**, the trail of sessions and what each one changed, and the tool's
  gaps, open and shipped.
- **The account sheet.** Export, Import, Install, and **Delete all my data** behind a hold.

**What is typed is never lost.** A tag half typed in the tag sheet, a rule's sheet, the lens editor or a
box on a page outlives any redraw, and Done or Save adds it as Add would. A tag that can't go there is
refused in words and stays in the box. A box on a card or on Spending keeps its words while other
tabs, periods or lenses are looked at.

Tabs: Today, Queue, Spending, Rules. Upload opens from Today. Notes has no tab until it is built; where it goes is
not settled.

## 3. Feeds

**Statements.** FNB first. The bank's download is a zip with one file named for the account
number, as CSV or OFX; both carry the same lines in the same order.

| | CSV | OFX |
|---|---|---|
| Per line | date posted, amount, running balance, description | date posted, amount, type, memo, the bank's id |
| Good for | proving nothing is missing (the balance chain) | an id per line, if it proves stable |

CSV is the daily file. The parser takes either. A card purchase's description is the merchant
(up to 20 characters), the masked card, and the day it was bought, which is 2 to 6 days before
it posts; the parser splits these out. Other lines (debit orders, transfers, fees) stay whole.

**Which account a file is for.** The account's number is in the file, and a full one settles it: the upload goes
straight on. A **card's file** can't say. FNB's calls itself a cheque account and gives the number masked, six
digits and four with the rest hidden, and the four can be zeros: the same for every card of that kind. So:

- A masked number means a credit card, whatever the file calls itself. Its account is named by the bank and
  "credit card", with the last four digits only when they aren't zeros.
- Upload asks where it goes: to one of the accounts in its currency, or to a new one. For each it says how many of the
  file's lines are there already. Where none is, though the account has others from the same days, it asks
  whether this is another card and chooses nothing beforehand: raw lines can't be moved afterwards.
- **The choice is remembered.** The account keeps `files`: for each hashed number, when a file with it last
  came here. The newest is offered next time, and before any choice the account the number itself made.
- **A line's id hashes the account it is stored in,** never the number in its file. So a file sent to the same
  account again adds nothing, and two cards' lines stay apart even when they are alike to the cent. The first account
  made from a number has that number's hash as its id, as every account has; a second gets a random one.

- **Read on the phone.** The zip is opened and parsed in the browser. The file is never stored
  or sent anywhere; only its lines are written.
- **The same line twice is stored once.** A line's id is a hash of account, date posted, amount,
  description (whitespace collapsed) and `n`, where `n` counts identical lines that day from
  the oldest (the bank lists newest first, so counting down the file would rename lines when a
  later one like them arrives). Overlapping daily uploads, and a CSV after an OFX, add only what is new. The bank's id is
  kept as evidence and is never the key.
- **The balance adds up.** After a CSV upload every stored line of the account must follow from
  the one before it. A line that came from an OFX has no balance; its amount is carried to the next
  line that has one. A break is shown on Upload and Today and is never repaired automatically.
- **A file is read whole or refused whole.** A row the parser can't read stops the upload and says
  which; a line skipped quietly is the mistake nobody would see. Also refused: a file holding
  several accounts, or a line in another currency than its file's, since read as one they would be added together.

**Email, read-only.** Email is the feed nearest to real time, and a statement is
the top-up every few days that confirms it (Kenny, 2026-12-29: §12). It has two ways in, and either is enough:

| | The script in Gmail | Claude, in a chat |
|---|---|---|
| To set up | Nine steps, once, on a laptop (`functions/README.md`, `gmail/`) | Claude's own Gmail connector, read-only, beside My Money: nothing else |
| When | Every ten minutes by itself | When asked, or before each morning's briefing (`RITUAL.md`) |
| Comes in by | `myMoneyIngest`, a token of its own | `add_emails` on `myMoney` (§9) |

**From the door on they are one:** the same filter, reader, ids and writing (`functions/emails.js`). So a message brought in by both is stored once,
and nothing that sorts, matches or counts it can tell which way it came. Only its `origin` (§7) and the heartbeat know. What follows is true of both, except where it says the script.

**The script.** A small script in the person's own
Google account, with read-only access and nothing else, runs on a timer and posts facts to
`myMoneyIngest` (§9), which has a token of its own and can do nothing but add an email. It picks financial mail in
three steps and uses no model: mail in Gmail's Promotions, Social and Forums categories is dropped unread;
a known sender is kept; for a sender that sends both kinds, a few subject words decide. What is kept: sender,
subject, when, Gmail's category, a snippet of at most 300 characters, the Gmail message id so the
original opens in one tap, and what the server read in those: kind (notice or unsorted), amount and its currency, the
tail of the account it names, due date. The body stays in Gmail. Email is sorted by **rules per sender** (§4): a sender no
rule knows arrives as unsorted, Kenny in the queue or Claude in the session sorts it once, and the rule is offered.

- **The script is small and dumb,** pasted once (`gmail/`, with its steps). It asks Google to read mail, to make a request
  and to run on a timer, and nothing more. It looks every ten minutes, goes back fourteen days the first time, and picks up where
  it stopped after a failure. **What to look for comes back in every answer:** the server's list of subject words, the senders
  whose notices an account has, and the senders in rules about emails. So it never has to be pasted again for that.
- **Claude is told what to fetch.** `email_search` says how far the mail is in, by either way, and gives the Gmail search to run from
  there: the filter's own words and senders, less the three categories. An hour is looked at twice, for mail Gmail was slow to list.
  While the script is running there is nothing to fetch.
- **A fetch fits a spoken morning.** An ordinary day is likely to be about ten emails (an estimate, from how often a person pays for something; nobody's
  mail was counted), so a morning is one search and one page of 25. A search covers two days at most, oldest first, and a call takes 50 emails.
  The first fetch goes back fourteen days, so it is seven searches; stopping after any of them is fine.
- **Nothing is skipped unseen.** The feed keeps how far the mail is in (`reached`). It moves only when a search was gone through to its last page with every
  message readable, it never goes back, and a search that starts after it is refused, since that would leave a hole.
- **What Claude's way can miss:** Gmail's connector gives only five messages of a long conversation, and holds back some it finds suspicious.
  The filter misses mail too, by whichever way. The quick look below is for both. It also leaves out the dots before an address's @, so those never tell two senders apart, anywhere.
- **Every morning, one quick look for what was missed** (Kenny, 2026-12-29). Once the mail is in, `email_search` and the last answer of `add_emails` give one
  more search: what came since the last look (a day the first time, a week at most) and has none of the filter's words. Claude looks at the
  newest 25 conversations by sender and subject, opens nothing, and hands over only what is plainly about money. That is kept though the filter
  wouldn't, except from the places in the first step; the answer says how many the filter didn't know, for a gap in general words. `checked` on the
  heartbeat is how far this has looked, and there is no second look within twelve hours. It is a sample and proves nothing: on a busy day there
  may be more than 25. The script's mail is looked over the same way when Claude has Gmail beside it.
- **The reading is the server's,** plain tested code with a reader for each bank (`functions/notice.js`), and no model. A
  form of words is read whole or not at all. A digest that lists several payments is one unsorted email, since the snippet cuts it
  off; a list of just one, whole to its closing words, is a notice. Any other email gets an amount only when it names exactly one.
- **Which account a notice is about** is a person's word, given once: the app asks, offers first the account whose name ends in the
  same four digits, and keeps the sender and the number on that account (`notices`). Both have to match, or anyone's email could
  put money on an account. Until then the notices are kept, shown apart and in no figure. The account's sheet takes a number off again.

- **A bank's notice** (money spent, paid or received, sent as it happens) is read from its subject and
  snippet without opening the mail. It never enters the queue. It finds its line by itself: the same account
  and amount, within a day of the day bought or up to seven days before the day posted, and only when exactly
  one line fits. Until then it is **spent, not yet posted** (§7). One with no line once the account's statements reach
  seven days past it is asked about in the queue once, with any line of the same shop on a day that fits, at another amount. (By
  the statements and not the clock: a line that hasn't come may only be one not uploaded.) One from before the account's first line waits for nothing.
  **A reversal** and the one purchase it lets go cancel out when neither has posted. Where a notice gives the available balance, that is kept as a balance (§7).
- **A bill or a renewal** is a queue item, and feeds what is expected (§6). **A receipt** is evidence on its
  line. Either is linked when exactly one line matches on amount within five days. When two do, or a receipt has none after five days, the queue asks.
  A bill waits to be seen even when a rule sorted it; a confirmation is never asked about.
- **Notices are not complete,** so they never replace a statement: in the trial a third of an account's
  lines had none, most of them small.

**Heartbeat.** Every feed records its last try and last success. A quiet failure is the email
feed's main risk, so Today shows it, says which way the mail last came and when, and warns after three hours without the script. Between two
chats there is nothing to hear, so mail that Claude brought in is only dated, with a kind word after three days or when it stopped part of the way. A statement three days old is said
as a nudge, on Today and in the briefing, never as an error: uploading every few days is the plan.

## 4. Rules

Rules are data, not code. A rule is a small record: **when** (merchant or description is, starts
with or contains some text; amount range; in or out; weekday; day of month; account; which
card was used; a tag the item already has; for email,
sender and subject) and **then** (add tags, mark reviewed, link an expected item). No regular
expressions: a rule has to be sayable.

- One deterministic engine (`engine.js`, a pure module with tests) runs every rule, in order, on
  every new item as it arrives, in the app and in the connector alike.
- **Kenny's decision always beats a rule, and a rule beats a guess.** A tag set by hand stays; a
  tag removed by hand stays removed (the item remembers the refusal); a hand review stays. A
  guess (§5) is the weakest: any rule or decision replaces it.
- A size in a condition is never negative ("between R 100 and R 200"); in or out says which way. A
  tag it already has is Kenny's, a rule's or the kind, never a guess. An empty rule matches nothing.
- **A rule about emails** sorts a sender. It has one tag of the built-in list Email (bill, renewal, receipt, confirmation), which only
  emails have, and by itself leaves a bill or a renewal to be seen. It never touches a bank's notice, or a rule about the bank's address would hide money.
- Rules run in the order they were made, and within a lens the later one wins. There is no way to reorder them yet.
- A transfer's link (§7) is not a rule and outlives every run. It beats a rule's kind, or a rule changed later
  would leave half a transfer; a kind given by hand beats it, and undoes it.
- Rules write only to the annotation layer. Running them over history drops every rule-made tag
  and applies the current rules afresh, so changing or deleting a rule cleans up after itself.
- Saving a rule first says what it would touch ("11 older lines"), then runs all of them over history. So does deleting one.

## 5. Tags and lenses

Kenny, 2026-12-29: no single categorisation has ever been good enough, so the app must let
several be tried and changed. One mechanism does it.

- **Everything is a tag.** An item carries any number: `groceries`, `expected`, `away`.
- **A lens is a named list of tags that exclude each other**: an item holds at most one tag from
  a lens. Setting one replaces the other. Spending totalled by a lens always adds up, with
  "not tagged yet" for the rest. `expected` and `surprise` are two tags in one lens.
- **Changing your mind is free.** Making a lens from existing tags, moving a tag in or out, or
  retiring a lens changes the lens record and no item. Only a lens whose tags already sit
  together on some items lists those items to be settled first, from the editor or from a card.
  A box on a card refuses a tag another lens in force holds; moving one is done in the editor.
  Kind's four tags stay in Kind: no other lens can hold them.
- A lens may be marked **asked**: the queue asks for its tag when an item has none. A lens
  starts **on trial** (shown apart, never asked) until Kenny keeps it.
- **A guess.** Claude may tag an item on its own judgement, from the description, a linked email
  or a note in the knowledge base. A guess says it is one, counts on Spending, and is shown as
  unsure. It is how a fuzzy lens gets started: guess widely, check a sample, and turn what holds
  into rules.
- **One lens is built in: kind** (spending, income, transfer, refund), set from the sign unless
  a rule, Kenny or a link to its other half (§7) says otherwise (a guess does not change it), because totals depend on it (a card payment is not spending).
- Starting lenses, all open to change: **what** (what it is, about a dozen tags drafted from the
  first statement, asked), **expected** (expected, surprise) and **rhythm** (day to day,
  recurring, once off). "What" starts kept and with no tags, since its tags are private: Kenny names
  them in the queue as lines come up, or on Spending, and in a session a tag given as what something was for joins it as it is made (§9). The other two start on trial. They live in `engine.js` until changed; then the stored lens takes over.

**An example the parts must allow** (Kenny, 2026-12-29; not a feature to build). One morning:
"can we separate my spending from my wife's?" Claude makes a trial lens `who` (me, her,
together) with `save_lens`; uses `summarise` to look at three months by weekday, merchant and
card; guesses a tag for every line; asks about the handful it is least sure of; proposes rules
for what is clear (a card that is only hers, weekday lunches near work); and adds what Kenny
said about weekends to **How things are treated**. Next week Spending shows the split, and the
lens is kept, changed or retired. Nothing about it needed new code.

## 6. Expected items

A record of something that should happen: a name, what its line looks like (as a rule's
**when**), how often, the days of the month it falls in, and an amount range. They are proposed
from history (the same thing in two or more months) and confirmed in a session. A matching line
is tagged `expected`. "This week" on Today and in the session is the expected items falling in
the next seven days, plus bills from email with a due date. One that has not arrived by the end
of its days shows as not gone off yet.

## 7. Data

Under `/sidequests/ken-jou-geld/users/<uid>/`. Amounts are integer cents, negative out. Dates
are `YYYY-MM-DD` strings; times are milliseconds.

```
accounts/<id>     { name, bank, type: "cheque" | "credit" | "savings", currency,
                    files: { <hashed number>: <time> },           // only where a masked number was sent here (§3)
                    notices: [{ from, tail }] }                   // whose emails, with which number, are about it (§3)
uploads/<id>      { account, at, format, sha256, lines, from, to, added, known, chainOk, origin }   // written once by the app
lines/<id>        { account, posted, cents, desc, n, seq, shape: "card" | "other", merchant, card,
                    bought, balance, bankId, upload, seenAt }    // RAW: written once
balances/<id>     { account, on, cents, source: "upload" | "me", ref, after, seenAt, origin }   // RAW, the ledger's
balances/mail-<gmailId>  { account: "", from, tail, what: "available", on, time, at, cents, currency, source: "email", ref, seenAt, origin }   // RAW
emails/mail-<gmailId>    { gmailId, from, subject, snippet, category, at, date, seenAt, kind: "notice" | "unsorted", what,
                    cents, currency, tail, to, card, merchant, on, time, due, origin }            // RAW: as it was read on arrival
origin            { route: "app" | "script" | "chat", reader, code }   // on each upload, email and balance: where it came from (below)
annotations/<id>  { of: "line" | "email" | "gap", tags: { <tag>: "me" | "rule:<id>" | "guess" }, not: [tag | "link:<id>"],
                    note, status: "new" | "auto" | "reviewed", statusBy, links: [id], expected,
                    expectedBy }                                  // "me" | "rule:<id>", only with a link
lenses/<id>       { name, tags: [tag], asked, state: "trial" | "kept" | "retired", builtin, order }
rules/<id>        { name, on: "line" | "email", when, then, enabled, order,
                    from: { how: "tag" | "hand" | "session", at } }   // shapes of when and then: engine.js, top
expected/<id>     { name, when, every, days: { from, to }, cents: { min, max }, account, active }
knowledge/<slug>  { title, markdown, updatedAt }
knowledge/<slug>/changes/<id>  { at, why, was }   // written once; was: the text replaced
sessions/<id>     { at, began, reviewed, settled, rules: [id], lenses: [id], notes: [slug], gaps: [id], learned, reflection }   // counted by the connector (§9)
gaps/<id>         { at, asked, missing, kind: "data" | "feed" | "tool", who, state: "open" | "planned" | "shipped", version, issue }
undo/<id>         { at, tool, said, touched, reviewed: [id], reopened: [id], settled, rules: [id], lenses: [id], notes: [slug], gaps: [id],
                    joined: [tag], undone }                       // one change made in a session, and what it did (§9)
undo/<id>-<n>-<n> { change, order, items: [{ coll, id, was, left }] }   // what was there before it: `was` whole, or null; `left`, a print of what it became
feeds/<id>        { kind: "statement" | "gmail", account, lastTry, lastOk, lastError,
                    repeats: { count, at },                       // statement only: the very same file sent again
                    via: "script" | "chat", reached, checked,     // gmail only: which way the mail last came, how far it is in, and looked over
                    arrivals: { <route>: { added, again, other, at } } }   // gmail only: emails handed over, by route
```

**Every raw fact says where it came from** (Kenny, 2026-12-29), well enough to audit years later. It is written once, with the fact, and never
updated:
- **Its route**, `origin.route`, the one field name for it on every raw fact: `app` (a file uploaded in the app), `script` (the script in Gmail, through
  `myMoneyIngest`) or `chat` (Claude, through `add_emails`). A line has no `origin` of its own: its `upload` has it, for all the lines of the file.
- **What read it**, `origin.reader` (`FNB CSV`, `OFX`; `FNB notice`, or `none` when no bank's reader knew the email) and `origin.code`, the version of the
  code that did (`app 0.9.0`, `connector 0.6.0`). So one bad reading leads to every other the same code made.
- **Both clocks:** the source's own (`posted`, `on`, an email's `at`) and `seenAt`, when it reached the store. An upload's `at` is its `seenAt`.
- **A second arrival is counted, not kept.** The first record stands. A file that overlaps says so in its own upload (`known`); the very same file is
  counted in `repeats`. Emails are counted per route in `arrivals`: `added`; `again`, by the way it first came (the script sends the last hour each time, so
  this grows all day); and `other`, one the other way had brought. An email from before `origin` counts as `again`. No log of arrivals is kept.
- **Shown:** One item says the way in, both times and what read it, in plain words, and so does `find` (`cameFrom` in `engine.js` for both).
- **What was stored before has no `origin`** and isn't given one: it reads "not kept before app 0.9.0" (or connector 0.6.0), never as a guess.

An account's id is a hash of its number, and its name ends in the last four digits: the number
itself is stored nowhere (a second card with one masked number: §3). An upload's id is the first 32 characters of its file's hash, so the same file is the
same upload; sent to a second account, it is hashed with that account and is an upload of its own.

**What an email comes to is worked out on reading** (`mail` in `engine.js`): its sort, its account, its line, whether it is posted.
Only what a person said is stored, as an annotation (`links`, and `link:<id>` in `not`). So a line that arrives, a rule that changes
or an account put right settles every email again, and a stored email never has to change. A raw email and its balance carry
the number the bank wrote and never an account's id.

**An account can be put right** by its owner, from Today. No stored line changes, since a line hangs on the account's id:
its **name** is only what it is called (two can't share one); its **bank** is only a word on it; its **type** decides how
its balance is said and which of its lines could be half of a transfer, so saving it looks for transfers again.
Its **currency** can't be changed: every amount stored, every rule with an amount and every link rests on it. A statement feed's id is `statement-<account>`. `seq` is
a line's place in its day, from the oldest, in the file that brought it. `card` is the last four digits.
Every document also carries `_updatedAt`, the server's time of its last write; Export leaves it out.

Chosen in the connector's build (2026-12-29), where this was silent: a session's `reviewed` is a count; a gap's
`version` is empty until it ships, and its `issue` until there is one (`who` is the uid of whoever asked; gaps from before connector 0.7.0 have neither); a note's first writing is its first change, with an empty `was`.
Each change of a note is a document under it, since a document stops at 1 MiB and a note's whole past
would reach it. A change is written with the note, in one go, and never again. Nothing lists the changes
but their note, so a note is imported before them and deleted after them.

A balance's `after` is the last line it covers, when it is of that line's own day: a file taken at midday
is followed by more lines that day. An upload keeps the balance its file ends on when no stored
line carries it: always for an OFX, and for a CSV that follows one.

An annotation has the id of its item, and an item with none is new. `status` is `auto` when a rule marked it reviewed
(`statusBy` names it, and is `link` for a matched transfer) and
`reviewed` when Kenny did. Provenance is in the data: which upload or email; rule, me or guess; and for a transfer
`link` when it was matched, `me:link` when Kenny said so. `not` holds what was refused: a tag, or an other half.

### Currencies

Every account has one currency, a three-letter code (`ZAR`, `GBP`), and every amount on it is a
whole number of that currency's smallest unit (a hundredth for most, `engine.js` lists the others;
the field is called `cents` whichever it is). An OFX file names the currency; for a CSV it is
chosen once, when the account is first made, and is not changed later. A file in another currency than its
account's is refused. A raw line doesn't repeat the currency: `withCurrency` puts it on as lines
are read, and a line whose account isn't known totals apart. The rest follows from one rule: **money in two
currencies is never added together and never converted.**

- **Shown in its own currency:** an amount carries its account's sign (R, £, $, €, or the code), from one formatter in `engine.js`.
- **Totals are per currency.** Today, Spending, the briefing and `summarise` give one figure per
  currency when the accounts differ, in the order of the codes, and one figure when they do not.
- **A rule's amount is in a currency.** A rule with an amount condition remembers the currency it
  was made in and matches only lines in that currency (one made before currencies is in rand, and an
  item with no currency, as an email can be, fits no amount). Expected items take theirs from the
  account; one with no account names it, as a rule does.
- **Moving money between currencies** is two lines, one on each account, linked in a session and tagged as
  transfers: the amounts differ, so nothing matches them. No gain, loss or rate is worked out.
- **No exchange rates,** so no feed to keep alive and no figure that looks more exact than it is.

A second bank is a separate matter from a second currency. OFX is the same from any bank, so it
is the way in for a bank the tool has not met; a bank's own CSV needs its own reader, and one
that is missing is a gap for the fourth loop (§8). The bank's name comes from the file (an OFX's `ORG`)
or is asked, never assumed. FNB's own files name no bank, so FNB is asked too, once per account.

### Flows, state and disagreement

Simplicity first. Two kinds of raw fact, and neither is ever computed and stored as the other:

- **A line is a flow:** money moved, and the bank posted it. Something is a transaction once it
  is on a statement, and not before.
- **A balance is a state:** what an account held on a date, according to someone. It always
  carries its date and its source, and is shown with its age ("as of 28 Dec"). The CSV gives one
  on every line; an OFX file gives one for the file; an investment account may have nothing but
  balances, from an email or typed in.

From those, three answers, all worked out on reading and never stored:

- **Where an account stands:** the bank's newest balance (another source's only while the bank has
  given none) plus the lines posted after it. With no
  balance, the app says it does not know; it does not guess from a sum.
- **A total for a period:** the lines posted in it, by `kind`, so transfers are left out. Always
  by the date posted (the bank's), never the date bought.
- **An email is a claim, never a line.** It counts in no total. Until its line arrives it is
  something coming up; when it does, the two are linked.
- **Spent, not yet posted:** the bank's notices that have no line yet, added up for each account and shown
  beside its balance with their own heading. They change no balance and no total, and a notice is a
  reservation: the amount that posts can differ. Money moved to another account of Kenny's and money coming in are said apart from what was spent.
- **A balance says which it is.** The ledger balance is what the statement holds; the available balance is
  what can still be spent, after reservations and with any overdraft or limit. The bank shows both and they
  can be far apart. Statement files give only the ledger balance; a notice gives only the available one. Each
  is shown under its own name with its age, and one is never compared with, or made from, the other.

**What a card holds is what is owed.** Its balance is below zero when money is owed, and is stored so. It is said
as "R 900 owed", "in credit" or "nothing owed", in the app and by the connector (`holds` in `engine.js`).

### One transfer, two lines

Money moved between two of Kenny's accounts, a payment to the card above all, is a line on each: out of one, into
the other. Counted as they stand they would be spending and income that never happened. So the two are linked,
both are of kind `transfer`, and no total counts either.

- **What fits:** the same amount, opposite signs, the same currency, two accounts, posted within five days of each other.
  The words are not looked at: the bank's text for a payment received need not say it is one.
- **What never fits:** a card purchase; money out of a credit account (a purchase too, whatever its words);
  a line that Kenny or a rule gave another kind; one already linked. So a card kept as a cheque account is put right first.
- **Matched by itself** only when each is the only line that fits the other. Then both are marked reviewed, by
  the match, and say "matched". This happens when an upload brings either half, when an account is put right,
  and on Run the rules over history. The connector never matches by itself.
- **Where two fit, the queue asks,** in the app and in a session: which is the same money, or none of these. An
  answer links and reviews both. A pair nobody has matched yet is asked about in the same way.
- **It can be undone,** on either line. Both let go and are back in the queue, and those two are never matched by
  themselves again; by hand they still can be. Giving one half another kind undoes it too.

**When facts disagree, both are kept and the difference is one queue item.** Two balances whose
lines in between do not add up ("R 250 unexplained between 3 and 9 Dec"), or an email and its
line that differ ("the email says R 1 200, the bank took R 1 250"). Nothing is overwritten and
no line is ever invented to make numbers fit. Kenny settles it with a note, or it settles itself
when a missing upload arrives. The gap itself is worked out, never stored: the note's id is `gap-<the item after
it>-<cents>`, so a difference that changes is asked again. Where one figure must be shown: for what happened, the bank's
statement; for what an account holds, the bank's newest balance; an email outranks neither.

Not built: adjustment entries, a pending line (a notice is a claim, above), prices and valuations.

**Export** is one JSON file of every collection, `undo` included, under `mine`, in the `?mock&seed=` shape; a note's changes
are under `knowledge/<slug>/changes`. **Import** adds raw items and changes of notes that are missing,
and replaces the rest by id.

## 8. Knowledge base and the four learning loops

Kenny, 2026-12-29: this is the heart of it, "a learning engine for all of us". The tool has to
get better every morning, in four ways at once. Each loop has a place where it lands and a way
to see that it is working, and every screen and every session should show the loops turning.

| Loop | What learns | Where it lands | How you see it |
|---|---|---|---|
| 1. Rules | the code: the predictable work | `rules/`, lenses, expected items | share of lines dealt with by rules; the queue shrinking |
| 2. Notes | Claude: how Kenny wants things treated | `knowledge/` | fewer questions; the document's dated changes |
| 3. Strategy | Kenny: what his money is for | **What matters now** | the same document, changing over time |
| 4. The tool | the app itself: its data, feeds and connector | `gaps/`, then `PLAN.md` | gaps closed, and the version that closed each |

**The knowledge base** is markdown documents in `knowledge/` (private, never in git), read and
edited on Notes and through the connector. It starts with three. Each is made when first written and is
listed as not written yet until then; their slugs, chosen in the connector's build, are
`what-matters-now`, `how-things-are-treated` and `open-questions`:

- **What matters now.** The current focus in a few lines ("limit what goes out", or later
  "spend it on the right things"). Claude uses it to decide what to raise, what counts as a
  decision, and what to leave alone. It is expected to change, and to start nearly empty:
  Kenny does not know his strategy yet, and finding it is part of the point.
- **How things are treated.** Conventions: what a transfer is, how a reimbursement counts.
- **Open questions.** What Kenny has not decided. Claude brings one back when the data speaks
  to it.

**Every change is dated and kept.** A document remembers each change: when, why, and the text
it replaced. So the strategy of three months ago can be read back.

**How each loop runs in a session:**
1. *As you go:* an answer that will hold again becomes a rule, saved at once and said with how many items it settled.
2. *As it is said, and looked for again at the end:* anything Kenny said about how he thinks is added as a line to a
   named document and said ("I added to How things are treated: …"). Only rewording what is there waits for a yes.
3. *Once a week,* not daily: one reflection question that holds the week's figures against What
   matters now ("You said limiting what goes out matters; eating out was up. Still the right
   focus?"). The answer changes the document, becomes an open question, or is noted and left.

4. *Whenever it happens:* something Kenny asked for that the tool could not do (a field the
   data lacks, a feed that is missing, a question no tool can answer) is recorded as a **gap**,
   in general words with no figures, merchants or names, so it can be copied into this public
   repo as it stands. It is kept in Kenny's own store with an id, and `gaps` reads them back. A gap becomes a planned session in `PLAN.md`, is built in a Claude Code
   session (which Kenny can start from the phone), and closes with the version that shipped it.
   Starting that session is Kenny's act; nothing builds itself.

Each session leaves a `sessions/` entry: what was reviewed, which rules and documents changed,
and one line on what was learned. Notes shows them as **What we learned**, so the loop is
visible and not a promise.

## 9. The connector and the morning session

A remote MCP server: a Cloud Function (2nd gen, Node) in the sidequests Firebase project,
answering in JSON without sessions. It runs in `africa-south1`, beside the database, and answers
only POST: a GET would open a stream that holds an instance until it times out. With `myMoneyIngest`, the email
feed's way in (§3), it is the app's only server code. **Neither one's token opens the other:** the feed's can add an email, the
balance it carries and the heartbeat under its own uid, and gets back what to look for and nothing else. The connector's can add an
email too, through the same narrow store (`inboxFor`), and never change one.

Spoken, it is **My Money**: the name the connector is added to Claude under, the server's title
and the opening words of each tool description. Dictation mangles the Afrikaans name; the app
keeps it everywhere else.

- **Sign-in:** a long random token per person, sent by Claude as a header. The function holds
  only its hash, mapped to a uid. Proper sign-in replaces it when a second person joins.
- **Every path is built from that uid.** No tool takes a uid or a path. The Admin SDK bypasses
  the security rules, so this scoping is the whole of the access control: it has its own tests,
  with a second person who must be refused.
- **It cannot change a raw item, and deletes nothing it is asked to.** Deleting stays in the app, behind a hold. The one thing it takes away is
  what a change of its own had made, when that change is undone and what it made is still as it was left (below).
- **Tools**, few and at the level of the work. Read: `briefing` (queue size, since yesterday,
  this week, feed health, lens and note titles, and what What matters now says), `queue` (the next items, each with its
  question; what is new since the last session; or in groups), `tags`, `gaps` and `changes` (read back, below), `find`, `summarise` (count and total by any two of lens, tag, merchant, weekday,
  month, account and card, over a filter: how Claude explores before it proposes), `read_note`,
  `how_to_review` (the ritual, below), `email_search` (what to look for in Gmail, §3: a tool of its own, since the mail comes before the briefing and the briefing is long).
  Write: `review` (tags, note, status and links for several
  items at once; a tag Kenny decided, or a guess, and it says which), `save_rule` (saves, applies and says what it settled), `save_lens`,
  `save_expected`, `save_note` (a line added, or the whole text, with its why), `note_gap`, `undo`, `close_session` (the `sessions/` entry),
  `add_emails` (what that search found; it answers in counts and never repeats an email). Every tool answers in plain text first, with the same facts as
  structured data.
- **The queue here and in the app:** both hold lines, emails and the differences between balances (§7), with the
  same questions.
- **Emails in a session:** `briefing` says what isn't posted yet and what is available, each on its own, and how many notices are for an
  account not named yet (naming it is the app's). `review` sorts an email by a tag, or ties it to its line with `links`; an empty list
  says the line it was given isn't its own.
- **Save first, say after** (Kenny, 2026-12-29). What only adds is saved at once and said in a sentence: a tag on an item, a rule, a lens, a tag
  added to a lens, an expected item, a line on a note, a gap. What replaces or removes something that exists is only said, and written when
  the tool is called again with `save`, after a yes: a rule changed or switched off, a lens renamed or retired, a tag taken out of a lens or
  moved from another, a changed expected item, a note reworded (any line it had that the new text hasn't got, in the same order). **The
  server decides which it is,** not Claude. `save: false` only says what it would do. An answer about an item is itself the yes, so `review` always
  saves, and says what went: the tag or the note it replaced. So does a new rule that takes over from an older one's tag.
- **Undo.** Every change is written with what was there before it, in the same transaction (`undo/`, §7): `store.js` has no other way to write, so
  no tool can leave one out. `undo` takes back the last change, or a named one (`changes` lists them), and puts back exactly what was there, a
  rule's settled items included; what the change had made is taken away. So:
  - What has been changed since is never written over. An item is left as it is and counted. A rule, lens, note or gap that has been changed since stops the
    whole undo, which names the later changes to take back first.
  - A rule that is undone is also taken off what came after it (new lines, an item answered since), by running the other rules on those.
  - A note gets its text back as one more dated change, since its past is never rewritten (§8). A first writing leaves it empty, which counts as not written.
  - "Undo that" three hours after the last change names it and asks, since by then it could mean anything.
  - Raw facts, the mail brought in and a session's record are not changes, and undo doesn't touch them. An undo can't itself be undone: make the change again.
- **Many at once: the rule is the way.** `queue` with `groups` puts together what waits and is alike (`likeness`, two or more), the biggest first: how many, out and in for
  each currency, the newest as an example, the question, and what the rule looks for, with how many others those words would take too. One answer
  and one `save_rule` settle the group (`alikes` in `engine.js`). Left for one by one: what the person put back, a notice, an email already sorted, a difference between balances.
  `review` takes up to 50 items for a one-off.
- **New since the last session** is what reached the store (`seenAt`) after the last record was saved, whatever its own date. `briefing` counts it, `queue` with `new` gives it.
  With no session yet, nothing is new.
- **The What lens fills itself.** `review` and a rule's `then` take `what`, apart from `tags`: the tag that says what something was for. A new one joins What as it is made,
  in the same transaction. Not when another lens holds it, not on a guess, and not when other items would then hold two of What's tags: then the answer says how many, and the
  person says which wins (`save_lens` takes that for a pair, `wins`, or for one item, `keep`).
- **A tag is stored in small letters,** and the answer says its saved name whenever that isn't what was asked for. Capitals aren't kept: a tag is matched as text on every item,
  rule and lens, so two spellings would be two tags.
- **Read back:** `tags` has every tag with its lens and how many items carry it, those in no lens, and where they would clash if they joined What; `gaps` each gap with
  its words, kind, day, state and id. `briefing` counts the open gaps and the loose tags. Nothing in the connector settles a gap yet.
- **A session's record counts itself.** `close_session` takes only what was learned. It adds up the changes since the session began, less those undone: from the last record, or
  from the first change no pause of three hours cuts off. Saved again within three hours it is the same record, counted afresh, with what is newly learned added. What was
  done in the app meanwhile is not in it.
- **Rules over history** are worked out again from what is stored at the moment of writing, so an answer
  given on the phone meanwhile is never written over.
- **`review` saves all its items or none.** A person's tag marks its item reviewed, as in the app; a guess
  never does, and a kind (§5) is never guessed. A link is kept on both items. A difference between balances
  takes a note and nothing else.
- **A transfer in a session** (§7): `queue` names the lines that could be the other half; `review` takes `other_half`
  (links the two, makes both transfers, reviews both) or `not_other_half` (remembered, and undoes a link), and
  only the person's word will do. `briefing` says what is owed on a card, and counts matched transfers apart from what rules dealt with.
- **Flags are true ones:** what can replace something (`review`, `save_rule`, `save_lens`, `save_expected`, `undo`) is
  marked as changing what is there; `save_note`, `note_gap`, `close_session` and `add_emails` as only adding, all but `note_gap`
  also as harmless to repeat. `undo` is not: twice takes back two things.
- **Chosen in the build** (2026-12-29): `find` and `summarise` look back one year unless given a first day
  (`find`, or a tag), and say so; `summarise` counts spending unless told; `note_gap` refuses a figure; "yesterday" is Johannesburg's, wherever the function's
  clock is; `briefing` gives the days of the last session and the last weekly reflection, so the ritual knows
  when one is due, and says nothing of this week until Session 5 builds it.
- **Deployed from the laptop** by `make deploy-connector`, under the maintainer's own login, after its tests.
  It runs as the project's default service account until a narrow one is made (`PLAN.md`, Owner steps).
- **Visuals:** text first. One small card ("since yesterday") is tried on the real phone, in
  voice, before anything depends on it. Today is the fallback glance page.

**The ritual** is `RITUAL.md` in this folder, and nobody has to set it up. "My Money, good morning" is all it takes: the server's
instructions and `briefing` both send Claude to `how_to_review`, which hands over that file, copied in at the deploy as `engine.js` is.
Pasted into a Claude Project it reads the same; a Project is only a second way to it. That Claude follows it unprompted can only be seen in a real chat.
0. With a Gmail connector in the chat, Claude first brings in the mail since last time and takes one quick look for what was missed,
   without a word about it unless something was (§3).
1. `briefing`: rules have already run, and What matters now is read. Say what happened and
   what is coming, briefly, in the light of it.
2. The queue: what is new since the last session one by one, then the backlog in groups, never item by item from the top. Rules are made as
   the way to settle things, and said after.
3. Close by offering three things in a few words: learnings for the notes, gaps for the tool, rules worth making. The weekly
   reflection when it is due. Then `close_session`.

It also tells Claude where each kind of learning goes (§8): a note and a gap to the person's own store, a rule to the rules, how a session goes to that file.

## 10. Privacy

- **Its own block in `shared/firestore.rules`:** `users/<uid>/…` is read and written only by
  that uid. Raw collections (`lines`, `emails`, `balances`) can be created and deleted by their owner and
  never updated. `uploads` is not one of them: the app writes an upload once, but an Import can replace it.
  The connector treats it as raw all the same and never writes one (chosen in its build). The generic owner rule skips this app: the admin sees nobody else's money.
  The changes of a note (§7) have a rule of their own: added and deleted by their owner, never updated.
  Cases first, in `shared/rules-check.mjs`: a stranger, a second person and the admin are each
  refused, and a raw update is refused.
- **Nothing real in git, ever:** no statement, line, amount, merchant, email or screenshot with
  real data, and no test data derived from them. Tests and `?mock` run on invented data from a
  generator. Real files stay outside the repository; `.gitignore` refuses `ken-jou-geld/data/`
  and statement files as a backstop.
- **What leaves the phone:** lines go to Firestore. During a session, what Claude reads passes
  through Anthropic and stays with the chat. The email script is authorised for the whole
  mailbox and sends on only the facts above. When Claude brings the mail in, the senders, subjects and snippets its search finds pass
  through the chat too. It searches and never opens a message, and Google's read-only consent is what keeps it from changing one.
- **The project admin can read any Firestore data in the Firebase console.** Rules cannot stop
  that. A second person is told before they join.

## 11. Out of scope (for now)

Bank APIs; sending email or any Gmail access beyond read-only; moving money; budgets and
forecasting beyond "this week"; sharing data between people; splitting one line into parts;
converting between currencies; automatic backups (Export is the backup).

## 12. Decisions

| Date | Decision (Kenny unless said) | Instead of |
|---|---|---|
| 2026-12-29 | Flat lines with an annotation layer | A double-entry ledger |
| 2026-12-29 | Several accounts in the model, one to start | One account only |
| 2026-12-29 | Tags, with lenses of exclusive tags that can be tried and changed (§5) | One fixed category list (the brief's "tags, categories") |
| 2026-12-29 | Server code stays in sidequests, with a dated exception in `AGENTS.md` when it lands | Graduating the app |
| 2026-12-29 | Email keeps facts, a snippet and a link | The whole body |
| 2026-12-29 | Build order: connector, then the credit card, then Gmail | Gmail first |
| 2026-12-29 | A token per person for the connector now, sign-in when a second person joins | OAuth from the start |
| 2026-12-29 | Gmail by a script in the person's own account | A stored mailbox token on a server |
| 2026-12-29 | Four learning loops, the fourth being the tool itself: a gap noted in a session becomes a planned build | Improvements remembered only in a chat |
| 2026-12-29 | Claude may guess a tag, marked as a guess; lenses start on trial; `summarise` for exploring | Only rules and hand tags |
| 2026-12-29 | Flows and states are separate raw facts; a disagreement is a queue item | Adjustment entries that force a balance, as budgeting apps do |
| 2026-12-29 | CSV as the daily file; the line id never depends on the bank's id | OFX with the bank's id as key |
| 2026-12-29 | A currency per account; totals per currency; no conversion | One currency assumed; exchange rates |
| 2026-12-29 | The connector is deployed from the laptop (the architecture session, for Kenny) | A CI job: its key, with broad deploy rights and kept in GitHub, is a larger risk than the one it removes |
| 2026-12-29 | The connector runs as the project's default service account for now (the same) | A narrow account from the start: it needs `gcloud` or the console, so it is an Owner step |
| 2026-12-29 | Each change of a note is its own document (the architecture session, for Kenny, who can reverse it), before the connector's first deploy, so no live note is ever in the old shape | Every earlier text in one document, which stops at 1 MiB; changing it in Session 4 |
| 2026-12-29 | Email is the near-real-time feed and a statement the top-up every few days, with a nudge at three days; Gmail is built straight after the card, ahead of expected items | A statement every day: the bank's app exports no data, and "I'll just be too lazy to drop the full files every day" |
| 2026-12-29 | A bank's notice is a claim shown as spent, not yet posted; it is never in the queue unless no line comes | Pending lines; a queue item for each notice |
| 2026-12-29 | A balance is the ledger or the available one, each under its own name | One figure called the balance |
| 2026-12-29 | A card's file asks where it goes, every time, in one tap (Session 6's build, from Kenny's doubt that "they'll automatically go to the right account") | Trusting a masked number that a second card shares |
| 2026-12-29 | A line's id hashes the account it is stored in (the same) | The number in its file, which would make two cards' lines one |
| 2026-12-29 | A notice's account is asked once, and held by sender and number together (Session 7's build) | Taking the last four digits as proof |
| 2026-12-29 | A notice with no line is asked about once the statements pass it by a week (the same) | Seven days by the clock, which would ask about lines not uploaded yet |
| 2026-12-29 | What an email comes to is worked out and not stored (the same) | A link written by the server as each email or line arrives |
| 2026-12-29 | Two ways in for email: the pasted script, or Claude fetching in a chat. "It feels like it went from really simple into super complicated" | The script alone, a hard ask of a second person; or Claude alone, which brings nothing in between chats |
| 2026-12-29 | One path for both, with the filter on the server too (the build that added it) | A second copy for the tool; trusting what Claude picks |
| 2026-12-29 | Every raw fact carries its route, its reader and both times, written once: "Make sure our data format includes details about *where* the transaction came from if we ever need to audit" | A log of every arrival; filling it in on what was stored before, which would be a guess |
| 2026-12-29 | A light look every morning for mail the feed missed: "the claude one every morning should do a quick light-weight audit" | A longer check once a month |
| 2026-12-29 | The connector hands Claude the ritual, so there is no Project to set up, for Kenny or a second person | Instructions pasted into a Project and pasted again at each change |
| 2026-12-29 | "View by and Tags become one Spending tab; Today keeps one line" (0.10.0) | View by at the foot of Today and a Tags tab beside it |
| 2026-12-29 | A pair with only one way to fit is linked and reviewed by itself, and says so (the same; Kenny can reverse it) | A question for every payment to the card |
| 2026-12-29 | What only adds is saved first and said after, and "undo that" reverses the last; a question only before replacing or removing. Kenny: "we should default towards creating rules and maybe just say, I created a rule" (the first spoken session asked about ten times to settle three items) | A yes before every save |
| 2026-12-29 | A bank's notice is a possible transaction: rules and tags apply as it arrives and its line takes them over. Totals count posted lines only, and Kenny keeps the larger question of totals, flows and states open | A notice as a silent claim, sorted and linked by hand; counting it before it posts |
| 2026-12-29 | In a session Claude may open a bank's email that lists several payments, and nothing else. The script still opens no body; Kenny, for now: it may come to read them | A list cut off before its second payment, waiting in the queue; the script opening bodies today |
| 2026-12-29 | The app moves to a private repository of its own, where a gap becomes an issue by itself, also for someone with no GitHub account. Kenny: "Get it to grow up out of a sidequest" | Gaps copied by hand into this public plan; issues on the public repository behind a guard on their wording |
| 2026-12-29 | An undo keeps what was there with every change, and may take away what that change itself had made (Session 8's build) | Marking things as undone, which leaves an empty rule or gap behind; a connector that deletes when asked |
| 2026-12-29 | The server decides what only adds and what replaces (the same) | Leaving it to Claude and the wording of a prompt |
| 2026-12-29 | The tag for what something was for has a field of its own, `what` (the same) | Every loose tag joining What, a trip or a mood too |
| 2026-12-29 | Each kind of learning has one home and one way there: a note, the ritual the connector serves, a rule, a gap. Kenny: "these feedback loops are not a side effect of the system, they are the entire system" | A handover written by hand and pasted from one chat into another |
