# My Money: Ken Jou Geld's connector

One Cloud Function that lets Claude work through a person's own Ken Jou Geld data in a session,
by voice too. What it is for and what each tool does: `ken-jou-geld/SPEC.md` §9. This file is
how it is built, tested and set up. **Not deployed yet.**

| File | What it is |
|---|---|
| `index.js` | The wiring: `africa-south1`, two instances at most, the secret, the database |
| `connector.js` | One request in, one answer out: sign-in, then POST only, then the tools |
| `auth.js` | Whose token is this? |
| `store.js` | **The only way to the data, and the only guard on it** |
| `tools.js` | The tools, and the marked place for the ones still to come |
| `words.js` | How an amount, a day and an item are said |
| `connector-check.mjs` | The tests, with `emulator.json` |

## The one rule

The Admin SDK walks past `shared/firestore.rules`, so nothing but `store.js` stands between a
token and somebody else's money. Every path is built from the uid the token maps to. There is no
delete. `lines`, `balances`, `emails` and `uploads` are never written, and neither is any
collection that is not on `WRITABLE`. A tool is handed a store and never the database. A new tool
that writes somewhere new adds that collection to `WRITABLE` and its cases to the tests, in the
same commit.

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
- The token goes into Claude and nowhere else: not the repo, not a chat, not a file.
- Taking someone off the map shuts them out, once the function has been deployed again: a running
  function keeps the version of the secret it was deployed with.
- A map that is missing or can't be read lets nobody in.

## Before a deploy (Session 3)

1. **Copy the engine in.** `cp ../engine.js engine.js`: the app and the function run one engine.
   The copy is ignored by git, so it can't drift there. Until a tool imports it, it isn't needed.
2. Run the tests.
3. `firebase.json` needs its `functions` entry, and the secret must exist.

## Adding to it

- The versions are exact pins. `zod` is pinned at the version the MCP package already brings.
- An error's message is never logged or passed on: Firestore's can carry a path, and a path
  carries a uid.
- A query here may filter and order on one field. The emulator doesn't ask for the index that two
  would need, so a passing test doesn't prove a query will run. (Two equal-tos are fine.)
