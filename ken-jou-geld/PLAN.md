# Ken Jou Geld — working doc for the build sessions

**Status (2026-12-29):** Session 1 is built (0.1.0): the store, the upload, a queue cleared by hand.
The design session's research, the findings from the first real statement, the reasons behind each
decision and Session 1's handover are in [`HISTORY.md`](HISTORY.md). **Next: Session 2, on Kenny's
go-ahead.** A shipped session moves to the history with its handover note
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
  for years of one person's lines, and what running rules over history needs. The connector reads
  on a server and should not copy it: ask by date (`where` takes a range on one field).
- **An item with no annotation is new.** Nothing writes an annotation on upload.
- **Write an annotation whole** (`cloud.batch` with `set`): a merge leaves a removed tag behind.
- **A raw item that exists refuses the whole batch it is in.** Ask which ids are here first.
- **A line from an OFX never gets a balance**, even when a CSV of the same days follows: raw is
  written once. `chain()` carries its amount instead. Only an OFX writes a `balances/` record;
  a CSV's balances are on its lines.
- **`n` and `seq` count from the oldest line of the day.** The bank's files run newest first.
- **Try it:** `ken-jou-geld/tools/invent.mjs` makes the `?mock` seed and statement files to upload
  (`--files <folder outside the repo>`). The proof is `shared/proofs/ken-jou-geld-upload.mjs`.
- **The first upload puts about two months in the queue.** Until Session 2's rules there is no way
  to clear it but one at a time.

## Session 2 — The engine: rules, lenses and the first loop

- [ ] `engine.js` with tests: tags and lenses (one tag per lens; me beats a rule beats a guess;
      a refused tag stays refused; trial, kept, retired), rules as records (`SPEC.md` §4), run on arrival, run over history.
- [ ] Rules screen with the share of lines rules deal with; saving a rule says what it would touch.
- [ ] Lenses screen and View by on Today. The three starting lenses; the `what` tags are drafted
      with Kenny from his own data, in the app, never in the repo.
- [ ] Queue: the question per item, from the asked lens and the nearest rule.
- [ ] Balances (`SPEC.md` §7): where each account stands on Today, and a gap as a queue item.

## Session 3 — The connector

- [ ] **First, walk the real steps:** a function with one tool, `briefing`, returning fixed text.
      Add it to Claude, then try it on the phone, typed and in voice. If voice cannot reach a
      custom connector, stop and tell Kenny before building further.
- [ ] Confirm the Firebase project is on the pay-as-you-go plan; set a small budget alert.
- [ ] `ken-jou-geld/functions/` with its own `package.json`; `firebase.json` gains a functions
      entry; `engine.js` is copied in before deploy so the app and the function run one engine.
- [ ] A deploy job beside `deploy-rules`, with its own least-privilege service account, and an
      image cleanup policy. Note that editing `firebase.json` also runs the rules workflow.
- [ ] Sign-in by a token per person; only its hash is kept, in Secret Manager, mapped to a uid.
- [ ] The tools in `SPEC.md` §9 (`summarise` included: it is how Claude explores), text first, every path built from the token's uid. Tests on the
      emulator: a second person's token reaches nothing of the first's; no tool deletes or
      changes a raw item.
- [ ] `AGENTS.md`: the dated exception for this app's server code and the paid plan.

## Session 4 — The ritual and the other three loops

- [ ] Notes: the knowledge documents, their dated changes, What matters now, What we learned.
- [ ] `RITUAL.md`: the Claude Project's instructions (`SPEC.md` §9). No personal detail in it.
- [ ] `close_session`, the weekly reflection, proposed note changes read back before any write.
- [ ] `note_gap` and the gaps list on Notes (the fourth loop, `SPEC.md` §8).
- [ ] One small card on `briefing`, tried on the real phone in voice. If it does not show there,
      Today stays the glance page and the card is dropped.
- [ ] A week of real mornings, then a handover note on what the session got wrong.

## Session 5 — Expected items and "this week"

- [ ] `expected/` records, proposed from history, confirmed in a session; `save_expected`.
- [ ] This week on Today and in `briefing`; "not gone off yet".

## Session 6 — The credit card as a second account

- [ ] Ask Kenny for one card export; parse it; settle how a payment to the card and the card's
      own line are linked as one transfer.

## Session 7 — Gmail

- [ ] Use what the trial found (Owner steps). The script, its `ingest` endpoint and token, the
      heartbeat, rules per sender, linking an email to its line, a disagreement as a queue item.

## Gaps from the mornings

The fourth loop lands here. A gap noted in a session is copied in as one line, in general words
(no figures, merchants or names), then becomes a session above or a line in Parked. When it
ships, the gap in the app is closed with the version.

(none yet)

## Parked

Splitting a line; net worth over time from balances; a second bank; sign-in for a second person;
automatic backups; prices and valuations for investments.

## Owner steps outstanding

- **The bank's id test:** download the OFX again on another day. Only the first pair was there for
  Session 1, so any session with both compares the ids. Nothing waits on it: the line id never
  uses the bank's.
- **The phone:** download a statement in the bank's app on the phone and say what it gives.
- **The Gmail trial:** connect Claude's Gmail connector with its write tools blocked, and in a
  chat measure how well sender, Gmail's purchases category and a few words separate financial
  mail from the rest over the last 60 days.
- **The plan:** check in the Firebase console whether the project is on pay-as-you-go.
- **The canvas:** share it with whoever should comment; send comments to Claude to act on them.
