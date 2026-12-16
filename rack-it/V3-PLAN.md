# Rack It v3 — working doc for the build sessions

**Status (2026-12-14):** Sessions 1 to 8 have shipped (Session 8, Play: the match on one screen,
as `2.35.0`). Their plans, the rename runbook and every handover note are in
[`V3-HISTORY.md`](V3-HISTORY.md). **No next session is defined.** A session told "Read
`rack-it/V3-PLAN.md`" reads this page, then asks Kenny what to plan: a new session is written
here as a checklist first (`AGENTS.md`, "Plan first, then build") and moves to the history, with
its handover note, when it ships. Tournaments have their own plan, `rack-it/TOURNAMENT.md`.

Where this file or the history disagrees with the code or `SPEC.md`, the code and the spec win.

## Read first, every session

1. `AGENTS.md` — the repo rules: one file per app (Rack It's exceptions in rule 1), bump
   `APP_VERSION` and `CACHE` together, test with `?mock`, `make check` before a push.
2. `rack-it/SPEC.md` — the app as it is, in one document. Update it in the same commit when a
   decision here changes it.
3. `rack-it/ZARGO.md` — the rating across games: definition, per-game `r` and `w`, the
   update, the handicap levers, the known challenges.
4. "Still true from the handovers" below, and in the history the note of any session you build on.
5. The module map below, then only the files the task touches. The live scoring screen may
   change only within the behaviours that must survive
   ([Session 6's list](V3-HISTORY.md#session-6--the-design-and-an-owner)).

## Module map (2.36.1; `wc -c rack-it/*.js` for today's sizes)

| File | What lives in it | Size |
|---|---|---|
| `index.html` | head, all markup, `APP_VERSION` | 21 KB |
| `rack-it.css` | Rack It's own styles | 32 KB |
| `core.js` | `el`, `LOOSE`, `buzz`, the game and drill constants | 6 KB |
| `app.js` | data, sign-in, account, friend mode, ratings, player form, Game QR seats, confirming, Matches, export/import | 64 KB |
| `setup.js` | Play: setup and the match at a glance | 33 KB |
| `live.js` | the live screen, multi-phone writes, the watch view | 72 KB |
| `history.js` | a match's summary, a person's page, starters and Rebuild | 21 KB |
| `drill.js` | Spot 9 | 19 KB |
| `tour.js` | tournaments | 82 KB |
| `zargo.js`, `bracket.js` | ratings, brackets: pure, tested | 20, 28 KB |

Imports open each file; what other files use is exported at its end. Files import each other in
a cycle, so code that runs while a file loads reads only `core.js` (pure constants go there),
and a `let` is assigned only in its own file (a setter such as `freshSetup()` otherwise).

## Ground rules for every session

- **The 11-Point-Nine game must behave identically after every session.** Same taps, same
  numbers. `node --test` from the repo root must pass, and a change to ratings adds a test.
  `shared/proofs/rack-it-same-match.mjs` proves it against the live build.
- **`node --test rack-it/` runs nothing** (Node 26 reads a folder argument as a file): run
  `node --test` from the repo root, or name the test file
  ([Session 5](V3-HISTORY.md#after-session-5)).
- **No real data in the repo.** Fixtures are synthetic; an export holds email addresses
  ([Session 5](V3-HISTORY.md#session-5--foundation-rack-it-moves-home-replayable-ratings-a-test-harness)).
- **Deploy at the end of the session, not the start of the next.** A session that can't
  finish its list deploys what works and writes the rest into its handover note.
- **Version:** `2.36.0` on 2026-12-14; `make status` prints today's. A bug fix bumps the patch,
  a feature the minor (`AGENTS.md` rule 4).
- **No new files in the app folder** except what the spec names. No frameworks.
- **Don't build ahead.** Each session's list is the whole of that session. Ideas go in
  "Parked".
- **Test in the harness:** serve the repo locally and open `rack-it/?mock` (`AGENTS.md`). Never
  test against real Firestore data.
- Ask the maintainer nothing that the spec, ZARGO.md or this doc already answers. If something is
  genuinely open, pick the simplest reading, do it, and say so in the handover note.

## Design handoff

**Which governs:** `shared/DESIGN.md` (dark system v3) is the look, per `AGENTS.md` rule 7.
`rack-it/design/DESIGN.md` (v2) is history, as its own first line says.

**Side B is lilac from 2.2.1.** `rack-it/design/DESIGN.md` §1's token block and every artboard
PNG still show the old coral and were not redrawn: follow the app and `SPEC.md` for side B
([2.2.1](V3-HISTORY.md#after-session-7)).

**Landed 2026-09-16** in `rack-it/design/`: `DESIGN.md` (tokens, live-screen redlines, a commit
order) and 390×844 artboards at 2x, numbered `01`, `02`, `04`–`08`; a second export that
afternoon added §7 Legibility and `02-legibility.png`. The redesign lives in a regular
claude.ai/design project, so Claude Code's sync tool can't read it: further exports go by hand
into that folder (ask Kenny whether a new one has landed; do not retry the sync). The folder is
reference only: `sw.js` doesn't cache it and the app never links to it.

## Parked (not in any session)

⚠ "Club grouping of people" and "Protecting `uid` and `email`" predate accounts, Connect and
clubs: read `shared/KIT.md` first.

- Shot clock for Golden-Nine (45 s + one 30 s extension per rack).
- Heyball: Trad-Eight's shape, as a game entry and a win-kind list.
- Measure `meanLoserBalls` (a guessed 3.5) once 50 Ten-Point-Eight racks are stored.
- Whether the loser's balls predict anything the rack winner doesn't (ZARGO.md challenge 11),
  after a hundred 8-ball racks.
- Average points a rack in Ten-Point-Eight on a person's page, VNEA's own skill measure,
  for interest only.
- A per-discipline split of the win record (8-ball v 9-ball) rather than one row a game.
- A winner-breaks option in setup for the 8-ball games (APA's way).
- Club grouping of people.
- Protecting `uid` and `email` on people documents by rule (Session 6 ⚠).
- Cuescore rating as a starter hint via `api.cuescore.com` (⚠ CORS from a static page is
  untested).
- Fitting the 11-Point-Nine point-share-to-rack-odds mapping (ZARGO.md challenge 1).
- Golden-Nine match time limit (DUYA: racks or minutes, whichever comes first): a match clock
  and a time field in setup.
- End a fixed-rack Golden-Nine match early once the trailing player can't catch up; under the
  scoring handicap that is worked out on quotas.
- The lead bar in a plain race still shows the lead ("+16 points") after a target is met,
  where the scoring bar says "target met".
- The live strip and Matches redraw on every scoring write: throttle it if a club watches.
- Check with real matches: the Golden-Nine points-race split, and Copy for Cuescore's line
  against the real challenge form.
- ⚠ **A foul can meet a Golden-Nine points target mid-rack** (Session 6): the panel says "target
  met", the rack plays on, and End drops it. Needs a rules call from Kenny: does a foul end the
  match there, or only a rack win?
- 11-Point-Nine with the scoring handicap, fixed racks or open, shows raw points and no live
  quota. Left alone: it must not change.
- The design's hold on Delete could extend to Unclaim and Remove (both two taps today).
- A one-tap Play again card on Play: last night's pair and settings (Session 8 left it out).

## Still true from the handovers

- [Sessions 1 to 4](V3-HISTORY.md#sessions-1-to-4-still-true): code names still say session
  (`db.players[id].sessions` is matches played); `plannedMatch()` is the single source of what
  Start plays, `matchResult(t, r)` decides every winner, and `bankRack()` writes the rack before
  banking it. The Cuescore link is opt-in per app (`people.edit(id, { cuescore: true })`). One
  stored match reproduces from no history, so the first Rebuild moves numbers a little.
- [Session 5](V3-HISTORY.md#after-session-5): `app.js` wraps `zargo.js` (`import * as Z`)
  in thin functions; `saveStarter(id, zargo)` is the only starter write; a replay starts a
  player with no starter from their first saved match's `zargoBefore`, and skips a match whose
  two ids are now one person or that has no counted racks. Counted racks drop an empty last
  11-Point-Nine rack. Deleting a saved rated match rebuilds at once, with no diff card. Import
  reads `matches` or `sessions`.
- [Session 6](V3-HISTORY.md#after-session-6): a new Rack It collection needs its own rule in
  `shared/firestore.rules`; Import's Replace is owner-only. ⚠ The members model in that note
  is superseded (`AGENTS.md`, Firebase), and starters are now owner-only to write.
- [Session 7](V3-HISTORY.md#after-session-7): Ten-Point-Eight's points are derived from `balls`
  and `groups` (`loserBalls`), never stored. Its quota covers the racks played, not planned
  (`eightQuota`, `eightLead`; 2.2.3). 11-Point-Nine ends through `endMatch` and has no End
  guard, on purpose (2.2.4). `#doneAnyway` is a shared button: set its class every time.
  `eightOnBreak` is on both 8-ball games, default `"spot"`; `"win"` adds a third win button
  that runs about 13px short at 360×640. The rack-end stepper writes into the ball drop. A
  160-point gap over five racks gives quotas of 42 and 26 (a test pins it).
  One match saved before 2.2.3 keeps a wrong stored `totals.winner`. Setup and More scroll only
  because of `.setupbody>*,.homebody>*{flex-shrink:0}` (2.2.2). Watch on the phone: the purple
  4 and 13 sit near side B's lilac.
- [Session 8](V3-HISTORY.md#after-session-8): Rated resets for a new pair (`setup.ratedPair`);
  a drill keeps the Game row, and a locked fixture hides the settings card, chips and
  Tournaments. `h.mjs`'s `startMatch` ticks Rated on the sheet. Rated and the handicap are not
  remembered per opponent, on purpose ([8.5](V3-HISTORY.md#85-not-in-this-session)). Watch on
  the phone: the chip row's `touch-action: pan-x`; the largest text scrolls; with Racks and
  uneven targets the odds need a scroll at 360×640.
- No handover of Sessions 5 to 8 records a run on the phone against real Firestore.
- §7.3, the 8-ball design that `zargo.js` cites as "V3-PLAN §7.3", moved to
  [`V3-HISTORY.md`](V3-HISTORY.md#73-the-design).

## Owner steps outstanding

Three boxes were never ticked. ⚠ They may already be done: the Session 7 handover says the
owner played a real 8-ball match at imported ratings; only Kenny can confirm.

- [Session 5](V3-HISTORY.md#session-5--foundation-rack-it-moves-home-replayable-ratings-a-test-harness):
  import the JSON, reinstall from the new URL, play one real match of each game against
  Firestore, and rebuild ratings once.
- [Session 6](V3-HISTORY.md#session-6--the-design-and-an-owner): set your `role: "owner"` in the
  Firebase console, then play one real match on the phone.
- [Session 7](V3-HISTORY.md#75-the-list): play one real match of each 8-ball game on the phone.
- [Session 8](V3-HISTORY.md#after-session-8) (a handover line, not a box): start a friendly and
  a rated match from the chip row, and check the Start sheet on the small phone.
- Order ([Session 6](V3-HISTORY.md#after-session-6)): set the role first, since Replace is
  owner-only; import before anyone plays at the new address, since Replace wipes what is there.
