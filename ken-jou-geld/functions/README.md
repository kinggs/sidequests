# My Money: Ken Jou Geld's two functions

`myMoney` is the connector: it lets Claude work through a person's own Ken Jou Geld data in a session,
by voice too. What it is for and what each tool does: `ken-jou-geld/SPEC.md` §9. `myMoneyIngest` is the
email feed's way in (§3) for the script in the person's Gmail ([`../gmail/README.md`](../gmail/README.md)). Claude can bring the mail in too,
through `myMoney`; both ways run `emails.js`.
This file is how the two are built, tested, set up and deployed.

| File | What it is |
|---|---|
| `index.js` | The wiring of both: `africa-south1`, two instances at most, a secret each, the database |
| `connector.js` | One request in, one answer out: sign-in, then POST only, then the tools |
| `ingest.js` | The same for the script's emails |
| `emails.js` | **The one path every email takes, from the script or from Claude:** what is kept, its id, the heartbeat, the next search |
| `filter.js` | What counts as financial, as a test and as a Gmail search |
| `fetching.js` | The two tools for Claude's way in: `email_search`, `add_emails`, and the morning's quick look |
| `notice.js` | Reads an email's subject and snippet: a reader for each bank's notices, and an amount and a due date elsewhere |
| `auth.js` | Whose token is this? |
| `store.js` | **The only way to the data, and the only guard on it** |
| `tools.js` | The tools as Claude sees them: names, words, flags, what each takes |
| `looking.js` | The ones that read: `briefing`, `queue`, `tags`, `find`, `summarise` |
| `changing.js` | The ones that write on top: `review`, `save_rule`, `save_lens`, `save_expected` |
| `undoing.js` | `undo` and `changes`: what "that" means, and what a rule left on things that came after it |
| `ritual.js` | `how_to_review`: hands Claude the ritual |
| `notes.js` | The notes, the gaps and the end of a session |
| `common.js` | What the tools share |
| `words.js` | How a day and an item are said |
| `version.js` | The connector's version: bump it with every change, since each email stored says which version read it |
| `engine.js`, `ritual.md` | Copies of `../engine.js` and `../RITUAL.md`, made by `npm test` and by the deploy; ignored by git |
| `connector-check.mjs` | The tests, with `emulator.json` |

## The one rule

The Admin SDK walks past `shared/firestore.rules`, so nothing but `store.js` stands between a
token and somebody else's money. Every path is built from the uid the token maps to. Nothing can be deleted
by asking: only `takeBack`, which undoes a change, takes a document away, and only one that change made itself and nobody has touched since. `lines`, `balances`, `emails` and `uploads` are never written, and neither is any
collection that is not on `WRITABLE`. A note changes only through `keepNote`, which stores what it said
before in the same transaction. **Everything on top is written through `store.record(tool)`,** which keeps what was there before in the same
transaction, so whatever a new tool writes can be taken back without its doing anything for it; it only says what it did, with `about`. A tool is handed a store (`email_search` and `add_emails` an inbox) and never the database. A new tool
that writes somewhere new adds that collection to `WRITABLE` and its cases to the tests, in the
same commit.

`myMoneyIngest` is handed another store, `inboxFor`, with five things to call: add emails that aren't there yet
(each with the balance it carries; one that is there already is only counted), say the feed is alive, say how far the quick look
has been, ask when all that was, and make the filter. It hands no document back,
and it is the only way an email is ever written, by the connector's `add_emails` as well. Its token
isn't in the connector's map, nor the connector's in its own, so a token found in the script opens nothing that reads.

## Test

```bash
npm ci
```

```bash
npm test
```

Run both in this folder, never in the repo root. It needs Node 22 and Java 21; from mise:
`mise x node@22 java@temurin-21 -- npm test`. It starts the Firestore emulator on port 8791 with a
`demo-` project, which exists nowhere else, and every figure in it is invented. The repo's own
`make check` does not run these: the file's name keeps `node --test` from finding it, so a
checkout without this folder's packages still passes.

## Sign-in: the secret `KJG_TOKENS`

One long random token per person. Claude sends it as `Authorization: Bearer <token>`. The function
holds only a map from the SHA-256 of each token, in hex, to the uid it belongs to:

```json
{ "<64 hex characters>": "<uid>", "<64 hex characters>": "<another uid>" }
```

- The uid is the account's Firebase uid (Firebase console, Authentication).
- A new token: `openssl rand -hex 32`. Its hash: `printf %s "$TOKEN" | sha256sum`, with no newline.
- The token goes into Claude and nowhere else: not the repo, not a chat. The one made on 2026-12-29 waits in
  `~/.config/my-money/token` on the laptop, readable by its owner only, until it has been added.
- Taking someone off the map shuts them out, once the function has been deployed again: a running
  function keeps the version of the secret it was deployed with.
- A map that is missing or can't be read lets nobody in.

The email feed's token works the same way under the secret `KJG_INGEST_TOKENS`, and must be another token.
`node ken-jou-geld/tools/ingest-secret.mjs`, run once by the maintainer, makes both: the token waits in
`~/.config/my-money/ingest-token`, and only counts and yes or no are printed. To replace it, delete that file, run the script
again, deploy, and put the new one in Script Properties.

## Deploy

From the repo root, as whoever is logged in to the Firebase CLI:

```bash
make deploy-connector
```

It refuses uncommitted changes, copies `engine.js` and `RITUAL.md` in, installs, runs the tests and deploys the two functions
and nothing else (`ONLY=myMoney` or `ONLY=myMoneyIngest` for one: a function whose secret doesn't exist can't be deployed).
They answer at `https://africa-south1-kennys-sidequests.cloudfunctions.net/myMoney` and `…/myMoneyIngest`. The app and the function run one engine, so **a change to `ken-jou-geld/engine.js` or `RITUAL.md` needs
this too**, not only a push. The address stays the same. Never from CI: see `SPEC.md` §12.

## Adding to it

- **What counts as financial** is `WORDS` in `filter.js` and the person's own rules about emails. The script takes both
  from the answer to its next request, and Claude from `email_search`, so neither ever means pasting anything again.
- **Another bank's notices:** a reader in `notice.js`, with invented examples in `../notice.test.mjs`. An email already
  stored isn't read again: raw is written once.
- The versions are exact pins. `zod` is pinned at the version the MCP package already brings.
- An error's message is never logged or passed on: Firestore's can carry a path, and a path
  carries a uid.
- `briefing`, `queue`, `save_rule` and the like read every line there is, as the app does: the question, the
  gaps and a rule over history rest on all of them. `find` and `summarise` ask by day.
- A query here may filter and order on one field. The emulator doesn't ask for the index that two
  would need, so a passing test doesn't prove a query will run. (Two equal-tos are fine.)
