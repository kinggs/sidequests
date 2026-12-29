# Ken Jou Geld — working doc for the build sessions

**Status (2026-12-29):** Sessions 1, 2 and 2b are built: the store and the upload, then rules,
lenses, the queue's question and balances, then currencies. Session 3, the connector, is live. 0.5.0 to 0.10.0 followed the same day (history). The research, the findings from the first real statement, the
reasons behind each decision and the handovers are in [`HISTORY.md`](HISTORY.md). **Next: Session 8,
the move (below), then Session 9.** A shipped session moves to the history with its handover note
(`.claude/skills/lean-docs/SKILL.md`).

**Start every session with:** "Read `ken-jou-geld/PLAN.md` and do Session N."
Where this file or the history disagrees with the code or `SPEC.md`, the code and the spec win.

## Read first, every session

1. `AGENTS.md`: the repo rules.
2. `ken-jou-geld/SPEC.md`: the app as it will be. Update it in the same commit when a decision
   here changes it.
3. `shared/DESIGN.md` before touching a screen; `shared/KIT.md` (sign-in and accounts only: this
   app uses no Connect and no players).
4. Before a rules change: the Family Tree block in `shared/firestore.rules`, its cases in
   `shared/rules-check.mjs`, and `shared/proofs/README.md`.
5. In the history, the note of any session you build on.

## Ground rules for every session

- **Nothing real in the repo, ever.** No statement, line, amount, merchant, email or screenshot
  with real data, and nothing derived from them. Fixtures and the `?mock` seed are invented, by
  a generator. Findings written here or in the history are counts and patterns only.
- **Real files stay outside the repository.** A session that needs one reads it where Kenny
  put it, or from a scratch folder, and never copies it in.
- **Raw is written once.** No session adds a code path that updates a line, an email or a balance.
- **No number is invented to make things fit** (`SPEC.md` §7): a disagreement is a queue item.
- **Every rules change: cases first** in `shared/rules-check.mjs`, then the rule, its guard in
  `shared/proofs/guards.mjs`, and `shared/cloud-memory.js`'s matching row.
- **Pure logic is a module with tests** beside `index.html` (`statement.js`, `engine.js`), listed
  in the `sw.js` shell; `node --test` from the repo root.
- **`AGENTS.md` is at its byte budget.** A session that must add a line there trims one.
- **Deploy at the end of the session.** One that cannot finish deploys what works and writes the
  rest into its handover note. **Don't build ahead:** ideas go in Parked.

## Session 1 — built 2026-12-29, 0.1.0: in the history

## Still true from the handovers

- **The app holds every line and annotation in memory** (`watchList` on the whole collection): fine
  for years of one person's lines, and what running rules over history needs. The connector does the same
  where the engine needs every line (the queue, a rule, the briefing), and asks by date elsewhere.
- **An item with no annotation is new.** An upload writes one only where a rule did something, in
  the same batch as its line: a line already here is never looked at again by an upload.
- **Write an annotation whole** (`cloud.batch` with `set`): a merge leaves a removed tag behind.
- **A raw item that exists refuses the whole batch it is in.** Ask which ids are here first.
- **A line from an OFX never gets a balance**, even when a CSV of the same days follows: raw is
  written once. `chain()` carries its amount instead. An OFX writes a `balances/` record, and
  so does a CSV whose last line is already here without one; else a CSV's balances are on its lines.
- **`n` and `seq` count from the oldest line of the day.** The bank's files run newest first.
- **Try it:** `ken-jou-geld/tools/invent.mjs` makes the `?mock` seed and statement files to upload
  (`--files <folder outside the repo>`). The proofs are `shared/proofs/ken-jou-geld-*.mjs`.
- **A changed or deleted rule means a rerun of all of them** (`rerun`, only what changed is written).
  A changed lens reruns nothing: the next run applies it.
- **The starting lenses are in `engine.js`** (`withStarters`), stored only once changed: the connector
  must read lenses through it. The queue's question, a rule in words and a proposed rule are there too.
- **Gaps and standings are worked out on reading.** Only the note that settles a gap is stored
  (`gapId`, an annotation `of: "gap"`), so not every annotation belongs to a line.
- **An email comes in through `takeIn`** (`functions/emails.js`), whichever way. Compare senders with `sameSender`, never as text.
- **Never store what `mail()` works out** (an email's sort, account, line). Tie and untie with `tieUp` and `untie`.
- **Half a transfer is never changed alone:** write what `edited`, `pairUp` or `unpair` returns, all of it.
- **Lines go into the engine through `withCurrency`** (the app's and the connector's alike): without
  it no amount condition fits. `totals` and `totalsBy` give a row per currency; name the accounts'
  currencies to get a zero for one where nothing moved. Every amount shown or spoken is `money()`.
- **A change to `engine.js` or `RITUAL.md` needs `make deploy-connector` too:** the function has a copy.
- **A raw fact is stored with its `origin` and `seenAt`** (`SPEC.md` §7), by every way in, a new one too.
- **A note is written with its change, before its changes on Import and deleted after them:** nothing else
  lists them. Notes (Session 4) must write both in one batch, as the connector does.

## Sessions 2, 2b and 3 — built 2026-12-29, 0.2.0, 0.3.0 and the connector: in the history

## Session 4 — The ritual and the other three loops

- [ ] Notes: the knowledge documents, their dated changes, What matters now, What we learned.
- [ ] The weekly reflection, and proposed note changes read back before any write.
- [ ] The gaps list on Notes (the fourth loop, `SPEC.md` §8).
- [ ] One small card on `briefing`, tried on the real phone in voice. If it does not show there,
      Today stays the glance page and the card is dropped.
- [ ] A week of real mornings, then a handover note on what the session got wrong.

## Session 5 — Expected items and "this week"

- [ ] Settle whose tag `expected` is on a matching line (not Kenny's, a rule's or a guess: a provenance
      of its own, or a real rule). `matchExpected` only reports; a rule's `then.expected` is kept by its sheet, not offered.
- [ ] `expected/` records, proposed from history, confirmed in a session. `save_expected` writes them
      already (`every`: week, month, quarter or year); nothing reads them yet.
- [ ] This week on Today and in `briefing`; "not gone off yet".

## Session 6 — built 2026-12-29, 0.6.0, connector 0.3.0: in the history

## Session 7 — built 2026-12-29, 0.7.0 and 0.8.0: in the history. Its cut-off digest is Session 9's

## Session 8 — What the first spoken session asked for

History, "The first spoken session"; rulings in `SPEC.md` §12. Until it ships, §9 and `RITUAL.md` say ask first.

- [ ] **Save first, say after.** What only adds (a tag, a rule, a lens, a gap, a line on a note) is saved,
      then said in one sentence; "undo that" reverses the last. A question only before replacing or removing.
- [ ] **Many at once.** The queue in groups (how many, how much); a rule made by default is what settles a group.
- [ ] **Read back.** The tags with their lenses; the gaps, each with its id; a close that counts its
      own gaps and can be saved again.
- [ ] **What.** A tag given as what something was for joins the What lens; the loose ones move in once
      Kenny agrees the list. A tag's saved name is said when it differs.
- [ ] **The close** offers each time: learnings for the notes, gaps for the tool, rules worth making.
      In voice, one short reply.

## Session 9 — A notice is a possible transaction

- [ ] Rules and tags apply to a notice as it arrives; its line takes them over when it posts and never
      asks again. Totals count posted lines only.
- [ ] A bank's email that lists several payments: in a session Claude may open that one kind and hands
      over each payment; it never waits in the queue. The script still opens no body.

## The move to a repository of its own (Kenny, 2026-12-29)

Private for now, by `/graduatequest` (its cloud-data step has never been run). There, a gap becomes
an issue by itself. Open: the name, where it is served, which Firebase project.

## Gaps from the mornings

The fourth loop lands here. A gap noted in a session is copied in as one line, in general words
(no figures, merchants or names), then becomes a session above or a line in Parked. When it
ships, the gap in the app is closed with the version.

Twelve from the first session (2026-12-29), worded in the history. 2 and 6 to 11: Session 8. 1, 4
and 5: Session 9. 3: Session 4's card. 12: Session 8 and the move. The one that begins "TEST ENTRY"
is the deploy's own: never copied here.

## Parked

Correcting an account's currency; undoing an upload sent to the wrong account; reordering rules; renaming a tag everywhere; splitting a line; net worth over time from balances; another bank's own CSV reader (OFX works from any bank); sign-in for a second person;
what is not posted yet, by tag; less prominent totals (Kenny keeps flows and states open); a CI job that deploys the connector (`SPEC.md` §12); prices and valuations for investments.

## Owner steps outstanding

- **The bank's id test:** download the OFX again on another day; a session with both compares the
  ids. Nothing waits on it.
- **The phone's browser:** in online banking there (not the app, which exports no data), try Statements,
  Interim Statements, Export, and say which formats it offers.
- **The bank's notices:** lower the smallest amount that sends one, if the bank's app has such a setting.
- **The Project in Claude:** delete it. Its pasted instructions are older than what the connector serves.
- **A narrow account for the connector** (hardening): a service account `my-money` with Cloud Datastore
  User, and Secret Manager Secret Accessor on its two secrets only; then a session names it in `functions/index.js`.
- **A budget alert:** set a small one in the billing console if the upgrade did not offer it.
