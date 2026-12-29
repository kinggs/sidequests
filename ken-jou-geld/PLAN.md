# Ken Jou Geld — working doc for the build sessions

**Status (2026-12-29):** Sessions 1, 2 and 2b are built: the store and the upload, then rules,
lenses, the queue's question and balances, then currencies. Session 3, the connector, is built and tested (0.4.0) and not deployed. The research, the findings from the first real statement, the
reasons behind each decision and the handovers are in [`HISTORY.md`](HISTORY.md). **Next: its secret and
its first deploy.** A shipped session moves to the history with its handover note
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
  (`--files <folder outside the repo>`). The proofs are `shared/proofs/ken-jou-geld-upload.mjs` and `ken-jou-geld-engine.mjs`.
- **A changed or deleted rule means a rerun of all of them** (`rerun`, only what changed is written).
  A changed lens reruns nothing: the next run applies it.
- **The starting lenses are in `engine.js`** (`withStarters`), stored only once changed: the connector
  must read lenses through it. The queue's question, a rule in words and a proposed rule are there too.
- **Gaps and standings are worked out on reading.** Only the note that settles a gap is stored
  (`gapId`, an annotation `of: "gap"`), so not every annotation belongs to a line.
- **Lines go into the engine through `withCurrency`** (the app's and the connector's alike): without
  it no amount condition fits. `totals` and `totalsBy` give a row per currency; name the accounts'
  currencies to get a zero for one where nothing moved. Every amount shown or spoken is `money()`.
- **A change to `engine.js` needs `make deploy-connector` too:** the function runs a copy of it.
- **A note is written with its change, before its changes on Import and deleted after them:** nothing else
  lists them. Notes (Session 4) must write both in one batch, as the connector does.
- **Saving a rule tries it on every line twice:** 0.25 s on the laptop for 3 600 lines and 80 rules.

## Session 2 — built 2026-12-29, 0.2.0: in the history

## Session 2b — built 2026-12-29, 0.3.0: in the history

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

## Session 4 — The ritual and the other three loops

- [ ] Notes: the knowledge documents, their dated changes, What matters now, What we learned.
- [ ] `RITUAL.md`: the Claude Project's instructions (`SPEC.md` §9). No personal detail in it.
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

## Session 6 — The credit card as a second account

- [ ] Ask Kenny for one card export; parse it; settle how a payment to the card and the card's
      own line are linked as one transfer.

## Session 7 — Gmail

- [ ] Use what the trial found (Owner steps). The script, its `ingest` endpoint and token, the
      heartbeat, rules per sender, linking an email to its line, a disagreement as a queue item.
      An email's amount needs its `currency` kept too, or no amount condition fits it.

## Gaps from the mornings

The fourth loop lands here. A gap noted in a session is copied in as one line, in general words
(no figures, merchants or names), then becomes a session above or a line in Parked. When it
ships, the gap in the app is closed with the version.

(none yet)

## Parked

Correcting an account's bank or currency chosen by mistake; reordering rules; renaming a tag everywhere; splitting a line; net worth over time from balances; another bank's own CSV reader (OFX works from any bank); sign-in for a second person;
automatic backups; a CI job that deploys the connector (`SPEC.md` §12); prices and valuations for investments.

## Owner steps outstanding

- **The `what` tags:** add about a dozen under Today, View by, Lenses, What (a session can draft them with
  Kenny, never in the repo). Until then the queue has no tag to ask for.
- **The bank's id test:** download the OFX again on another day. Only the first pair was there for
  Session 1, so any session with both compares the ids. Nothing waits on it: the line id never
  uses the bank's.
- **The phone:** download a statement in the bank's app on the phone and say what it gives.
- **The Gmail trial:** connect Claude's Gmail connector with its write tools blocked, and in a
  chat measure how well sender, Gmail's purchases category and a few words separate financial
  mail from the rest over the last 60 days.
- **The spoken name:** rename the spike connector in Claude to "My Money" and try it in voice;
  remove that connector once the spike is deleted.
- **A narrow account for the connector** (hardening): in the Google Cloud console, IAM, Service accounts,
  create `my-money`, with two roles: Cloud Datastore User on the project, and Secret Manager Secret
  Accessor on the secret `KJG_TOKENS` only. Then a session adds `serviceAccount: "my-money@"` to
  `functions/index.js` and deploys. Until then it runs as the default account, which can do more.
- **A budget alert:** set a small one in the billing console if the upgrade did not offer it.
- **The canvas:** share it with whoever should comment; send comments to Claude to act on them.
