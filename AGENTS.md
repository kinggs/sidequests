# sidequests

A monorepo of small personal web apps, built conversationally and deployed by pushing to `main`.
Kenny builds these from a phone. Optimise every decision for "works first time, no faff".

This file is the single source of truth for how to work here, whatever agent or harness you
are. `CLAUDE.md` imports it. (Older documents say "`CLAUDE.md` rule 5": the rules and their
numbers are these.)

Profile: direct. This is the direct-to-`main` profile of the maintainer's open-source playbook:
the only branch rule on `main` blocks force-pushes and deletion, and rule 5 stands (no pull
request, required check or required review).

**The short version:** commit directly to `main`; deploy = push. No build step and no review
ceremony: faster is almost always better here. `make check` before a push (seconds).
A sidequest that has left is not worked on from here: see "Graduates".

## How this repo is laid out

```
sidequests/
  AGENTS.md               ← you are here (CLAUDE.md is one line that imports it)
  GRADUATING.md           ← how a sidequest leaves for its own repository, and what each move taught
  SESSIONS-MIGRATION.md   ← the notebook for the Sessions app: when Kenny says "Sessions migration", add it there
  .claude/skills/         ← /sidequest, /deployquest, /deletequest, /graduatequest, /editalbum and /lean-docs
                            (Claude Code skills: another agent reads the SKILL.md as a recipe)
  shared/
    cloud.js              ← the ONLY file that talks to Firebase (auth + Firestore + offline)
    cloud-memory.js       ← the fake cloud behind ?mock
    firestore.rules       ← one admin, everyone else an account; openApps() lists the open apps
    rules-check.mjs       ← cases the rules must pass before they deploy
    smoke.mjs  proofs/    ← the smoke test; the proofs (shared/proofs/README.md)
    KIT.md  CONNECT.md    ← the shared parts an app opts into; a game on several phones
    people.js             ← Players: you, your friends and your guests
    DESIGN.md  theme.css  ← the look, and every part of it as CSS: read DESIGN.md before touching a screen
    ui.js  phone.js       ← tap, hold, toast, sheet, menu; install, fullscreen, wake lock
  _template/              ← what /sidequest copies
  index.html              ← landing page listing every app
  <app-id>/
    index.html            ← the whole app, one file (Rack It: its CSS and modules beside it)
    sw.js  manifest.json  icon.svg
    SPEC.md               ← the brief; read it before touching the app
    PLAN.md               ← where there is one: its build sessions (rack-it/V3-PLAN.md, TOURNAMENT.md)
  pocket-editor/          ← a desktop tool, not a web app (Python, run with uv; /editalbum): the smoke test skips it
  family-tree/data/       ← gitignored clone of a private repository: no family data ever enters this repo
  pocket-instruments/     ← a pointer only: it graduated (see Graduates)
```

Live URL pattern: `https://<owner>.github.io/sidequests/<app-id>/`
GitHub Pages serves `main` from the repo root. Nothing to configure per app.

## Graduates — sidequests that left

A sidequest that outgrows this repo moves to a repository of its own (`/graduatequest`;
`GRADUATING.md` has the signs that it is time, the steps and what each move taught). Its
folder here is then a pointer and nothing in it is maintained.

| Graduate | Repository | Checkout on the laptop | Live |
|---|---|---|---|
| Pocket Instruments | github.com/kinggs/pocket-instruments | `~/source/kenny/pocket-instruments` | kinggs.github.io/pocket-instruments |
| Scarlett TUI | github.com/kinggs/scarlett-tui | `~/source/kenny/scarlett-tui` | a terminal app: no site |

Scarlett TUI never had a folder here (it did not start as a sidequest); it is listed because
it is worked the same way, and it is the reference for building terminal apps.

- **Work a graduate from a session opened in its own folder.** A session can change only the
  repository it was opened in; from here its checkout is read-only (`git -C <path> …`), and
  its issues are reached with `gh -R <owner>/<repo>`.
- **Its rules are its own:** start from its `AGENTS.md`. Pull requests, CI and squash merges
  there; none of the rules below (one file, version bumps, direct to `main`) apply to it, and
  none of its habits come back here.
- **Its backlog is its issues,** not a file here. Something noticed here about a graduate
  becomes an issue there.
- **What a move teaches goes in `GRADUATING.md` and the skill, here,** so the next graduate
  starts from it.

## Rules — follow these exactly

1. **One file per app.** All HTML, CSS and JS live in `<app-id>/index.html`, which links `../shared/theme.css` before its own `<style>` and adds only what's its own. No frameworks, no npm, no bundler, no build step. External libraries only via CDN `<script>`/`import`, and only when the app truly needs one. A library a shared part depends on is vendored as one file in `shared/vendor/` instead, because each `sw.js` only caches same-origin files and a CDN copy fails offline. The one exception: an app may keep its pure, browser-free logic in modules beside `index.html` (`rack-it/zargo.js`, `rack-it/bracket.js`), each with a `node --test` file next to it and listed in the app's `sw.js` shell, when the logic is worth proving outside a browser. Run the tests with `node --test` from the repo root. An app whose `index.html` has grown too large to read may also keep its CSS and its script in plain files beside it, loaded as native modules and each listed in `sw.js` SHELL, still with no build step (Kenny, 2026-12-14; Rack It first, map in `rack-it/V3-PLAN.md`). When an app needs more than this (a build step, its own CI, contributors, a second language), that is a sign it should graduate, not a reason for a longer exception. (Family Tree also keeps its recovery scripts in `family-tree/tools/`, run locally or in a session and never shipped; its `PLAN.md` says why.)
2. **Never write Firebase code in an app.** Use `import { cloud } from "../shared/cloud.js"`. If `cloud.js` lacks something, add it there so every app gets it.
3. **Every app namespaces its data** under `sidequests/<app-id>/` — `cloud.js` enforces this. Never reach into another app's data. Every app is open to anyone signed in, on the **open rule** (one line in `openApps()` in `shared/firestore.rules`, naming its record collections) or, for Rack It, Sessions Loyalty and Family Tree (a private app, members only, from its Session 3: `family-tree/SPEC.md` §4), in its own block. A record names its players: `players` (the ids `shared/people.js` gives: a uid, a guest's `g_<id>`, or an old household person's id), `names`, `uids` (the accounts among them) and `by` (`people.names(ids)`, `people.uidsOf(ids)`); only the accounts in `uids` reach it, the owner reaches everything, and every list carries the `uids` filter. Pick players from you, your Connect friends and your guests (`people.players()`, `people.pick`), and read stored ids back through `people.resolve()`. Never give an app its own player list.
4. **Bump the version on every change.** `APP_VERSION` in `index.html` **and** `CACHE` in `sw.js` must match and must change with every edit, or the phone keeps showing the old build. Use semver-ish: bug fix → patch, feature → minor. `make status` prints every app's version and cache name and says whether they match.
5. **Deploy = push to `main`, directly.** Use the `/deployquest` skill; it bumps, commits, pushes and confirms the new version is being served (a cloud session that cannot reach `*.github.io` gets the skill's fallback proof). **Cloud sessions start on a `ccr-…` branch the harness names: before the first commit, run `git fetch origin main && git checkout -B main origin/main` (carrying any edits across) and delete the `ccr-…` branch, so commits land on `main` and nothing reports them as unpushed.** **A pull request is allowed and never needed** (Kenny, 2026-12-01): open one only when Kenny asks or a change wants a second read before it goes live, and never add a required check, a required review or a branch rule that would slow a direct push. Everything here is optimised for speed, so if some other workflow, plugin or habit (session rituals, PR etiquette, a slower gate) suggests more ceremony, this rule wins inside this repo.
6. **Every app installs as a real app.** The manifest asks for `fullscreen` (with `standalone` behind it), is portrait, has an `id`, and lists PNG icons at 192 and 512 plus a maskable 512 — generate them from `icon.svg` with `node .claude/skills/sidequest/make-icons.mjs <app-id>`. Without PNGs Chrome makes a bookmark shortcut that opens in a browser tab and then never offers the real install again. Every app also offers **Install on this phone** in its account sheet (`phone.install()`), because that offer is otherwise unreachable once anything is on the home screen. Fullscreen and the screen wake lock come from `shared/phone.js` too — never hand-roll either.
7. **Mobile-first, older eyes: follow `shared/DESIGN.md`.** Base font 18px, nothing below 15px except tracked all-caps labels at 14px, touch targets ≥ 60px (the main button 76px), dark only, high contrast, `prefers-reduced-motion` respected. Taps come off `pointerup` (`ui.tap`); nothing destructive is a plain tap (`ui.hold`). Build from the theme's parts and `shared/ui.js`, and write CSS only for the app's own object. People show as `people.avatar(id, size)`, never a bare colour dot. An app takes two accents from the ramp: `--accent` only marks its data (a score, whose turn it is); choosing things is neutral, so the only colour on a person is their own.
8. **Read `SPEC.md` before editing an app.** If a change contradicts the spec, update the spec in the same commit.
9. **Keep data portable.** Every app that stores anything gets Export/Import as JSON, even with cloud storage.
10. **Never commit secrets.** The Firebase web config is public by design and is fine. Anything else (tokens, service accounts) is not.

## Firebase — one project, one rule set

- Config lives in `shared/firebase-config.js`. Filled in once; never per app.
- Security lives in `shared/firestore.rules`: **one admin, and everyone else an account.** Anyone signed in with Google uses every app, and reaches only their own profile, friends and guests, and the records they're in. The rules file contains no email addresses (the repo is public). Nobody is invited: there's no allowlist.
- **The owner:** the one `/members` document with `role: "owner"`, set by hand in the Firebase console. The one admin: sees every record in every app, keeps the household people list (`sidequests/_shared/people/`, read only by Rack It's admin path), and alone does the can't-be-undone writes (Rack It: deleting or rewriting saved matches, changing starter ratings). Apps read it with `cloud.role()` and hide those buttons from everyone else. Any other `/members` document is left over from the household tier and means nothing. A new Rack It collection needs its own rule. `?mock` is the owner; `?mock&as=<name>` is anyone else.
- **Rules deploy by push, after their tests.** Push to `main`: the `deploy-rules` Action runs the cases in `shared/rules-check.mjs` on the emulator and deploys `shared/firestore.rules` only if they pass. A rules change adds its cases first. No CLI or console is needed (if the Action ever breaks: `firebase deploy --only firestore:rules` from the desktop, or paste the file into Firebase console → Firestore Database → Rules → Publish).
- **Open beyond the household.** Accounts are keyed by `uid`, with data in top-level `/profiles`, `/invites` and `/friendships`, never under `/sidequests/`. Shared features are a kit of parts each app opts into: read `shared/KIT.md` before touching sign-in, `people.js` or the rules (`shared/CONNECT.md` for a game on several phones; `shared/KIT-HISTORY.md` for how it got here). **Sessions Loyalty has a staff list** (`staff/<uid>`, the owner appoints): staff see every card, everyone else only their own. No paid plan and no server code (decided 2026-10-01).
- Offline works out of the box: `cloud.js` turns on Firestore's persistent local cache, and each app's `sw.js` caches the shell.

## Working style

- Attribute personal rulings, quotes and observations to Kenny. Use "the maintainer" for contributor rules. Keep past entries in decision logs and notebooks intact.
- Small commits, one intent each, messages in plain English ("Make the swap button taller").
- After any change, read the file back for unbalanced tags and a matching version bump.
- **Test with `?mock`.** Open any app with `?mock` in the URL (served locally: `python3 -m http.server`) and `cloud.init` swaps in `shared/cloud-memory.js`: the owner, signed in, data kept in that browser, watchers across tabs. `?mock=reset` wipes it; `&seed=<url>` starts from a JSON export. `&as=<name>` makes that tab a different account, seeing only the records they're in, as in production (`&as=` alone goes back). Never test against real Firestore data.
- **Two speeds of gate.** `make help` lists the targets.
  - **Before a push: `make check`** (seconds). The node tests, then the smoke test for the apps that differ from `origin/main` (every app if `shared/` changed). Once pushed, it falls back to the apps the last commit touched, and prints `NO PAGE OPENED` when there are none: never read that as a pass. `make check APP=<app-id>` tests one app anyway.
  - **When `shared/`, the rules or Rack It changed: `make verify`** (over ten minutes; not after every edit). `node --test`, Pocket Editor's tests, the smoke test for every app (`shared/smoke.mjs`: as the owner, as `?mock&as=stranger` and signed out; any page error or `console.error` fails), then the Connect proofs (`connect-scan`, `join-link`, `loyalty-join`: a scan, the two kinds of QR link, joining Sessions Loyalty), then every `shared/proofs/rack-it-*.mjs` (same-match against `OLD`, default `origin/main`: the live build). `SKIP=<part>` leaves one out: `rack-it-proofs` when a change cannot reach Rack It, `connect-proofs` likewise, `pocket-editor` while another session builds there.
  - **Without Playwright both still exit 0,** skipping the smoke test and every proof: read the skip lines before calling anything verified.
  - **Both start with `make lint-docs`** (under a second; table `lean-docs.budget`): a failure names its repair, `/lean-docs`.
- **Playwright comes from mise, not from this repo** (`mise install playwright`, once, on the laptop). `shared/proofs/pw.mjs` and `make-icons.mjs` find it with `mise where playwright`, after an installed package and `PLAYWRIGHT=<path>` (for cloud sessions). Chromium comes from `~/.cache/ms-playwright` or `PLAYWRIGHT_BROWSERS_PATH`. The rules test's two packages live in the ignored `node_modules/`: `npm i --no-save @firebase/rules-unit-testing firebase`. Never `npm i` a third package there: with no `package.json`, npm removes whatever the command does not name (it removed 115 packages on 2026-11-26).
- **Plan first, then build, for anything foundational** (Kenny, 2026-10-01). A planning session interviews, then pushes to `main` a checklist a build session can execute: not code. Plans are per app (`rack-it/V3-PLAN.md`, `family-tree/PLAN.md`), and a build session starts with "Read `<app>/PLAN.md` and do Session N". Where a plan or history file disagrees with the code or the spec, the code and the spec win; say so and append a dated note.
- **Two apps have their own working notes:** Rack It's design is exported by hand and never synced (`rack-it/V3-PLAN.md`, "Design handoff"); Family Tree is built on the laptop, and git is never run in `family-tree/data/` without asking (`family-tree/PLAN.md`, "Read first").
- If a request is ambiguous, pick the simplest reading, do it and say what you assumed; don't stall.
- A new app: `/sidequest`. Removing one: `/deletequest` (it confirms first). Moving one out: `/graduatequest` (it confirms first; `GRADUATING.md` is its record).
