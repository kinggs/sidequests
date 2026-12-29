# Inggs Family Tree — working doc for the build sessions

Recover Jon Inggs's family tree from the Wayback Machine, turn it into portable data, and give the
family a private place to browse it and grow it. This doc is the handover between consecutive
Claude Code sessions, the `rack-it/V3-PLAN.md` pattern: each session does its list, ticks its
boxes, and writes its Handover note at the bottom, so the next session starts from the truth.

**Start every session with:** "Read `family-tree/PLAN.md` and do Session N."
Sessions 1 to 6 are done (1 and 5 were planning). Sessions 7 and 8 run on Opus 5.5 and are
specified below in full; don't re-plan them, do them.

## Read first, every session

1. `CLAUDE.md` — the repo rules. Direct to `main`, one file per app, bump `APP_VERSION` and
   `CACHE` together, deploy with `/deployquest`, test with `?mock`.
2. `family-tree/SPEC.md` — the app as it will be: screens, data, rules, invites, privacy, and
   Kenny's decisions. Update it in the same commit when a decision here changes it.
3. `family-tree/BRIEF.md` — Kenny's brief, for the why. The spec and this doc override it
   where they differ (the Decisions table in the spec says where).
4. `shared/KIT.md` (Connect, accounts, the owner), `shared/CONNECT.md` §1–§2 and §8 (My QR,
   `handleInvite`), `shared/DESIGN.md` (before touching a screen).
5. The **Handover** section at the bottom of this doc.
   - **This app is built on the laptop,** not in cloud sessions, with the private data
     repository cloned at `family-tree/data/` (since 2026-10-10; cloud egress blocked the
     archive). Do not write cloud-specific steps unless asked. That folder is another
     repository: a session opened in sidequests may write files in it but not run git there.
     On 2026-10-11 Kenny allowed `git -C family-tree/data` for one commit ("use your git -C
     for now"); that was for that day. Ask before each use, or offer a session opened in that
     folder. (Moved here from `AGENTS.md` on 2026-12-03.)
6. Before a rules change: the Sessions Loyalty block in `shared/firestore.rules` and its cases in
   `shared/rules-check.mjs` (from "Sessions Loyalty: staff"), and `shared/proofs/README.md`.

## Ground rules for every session

- **No family data in this repo, ever.** Not a name, date, photo, GEDCOM, export or screenshot
  with real people. `family-tree/data/` is gitignored and is a clone of the private data repo
  (`kinggs/kinggs-family-tree-data`); the tools write only there. Findings recorded in this doc are
  counts and patterns with placeholder names (`<given> <surname>`). The `?mock` seed is invented.
- **The raw mirror is immutable.** `data/mirror/` is written once by `tools/mirror.mjs` and never
  overwritten; every later step reads from it.
- **Be kind to archive.org.** About one request a second, retries with exponential backoff on
  429 and 5xx, a user agent that says who we are. Everything is read-only and within their terms.
- **Jon's wording is kept verbatim** in notes and captions; nothing missing is guessed; the
  unresolved is logged, never dropped (BRIEF.md, parsing rules).
- **Tools have tests.** A pure module in `tools/` gets a `*.test.mjs` beside it with synthetic
  fixtures; `node --test` from the repo root runs them (`make verify`).
- **Every rules change: cases first** in `shared/rules-check.mjs`, then the rule, then its guard
  in `shared/proofs/guards.mjs`, then `shared/cloud-memory.js`'s matching row. The `deploy-rules`
  Action runs the cases; a cloud session usually has no Java, so the Action is the check.
- **Deploy at the end of the session** (Sessions 3 and 4), not the start of the next. A session
  that can't finish its list deploys what works and writes the rest into Handover. The data repo
  is committed and pushed at the end of every session too; a cloud container is wiped afterwards.
- **Don't build ahead.** Each session's list is the whole of that session. Ideas go in Parked.
- Ask the maintainer nothing the spec, the brief or this doc already answers. If something is
  genuinely open, pick the simplest reading, do it, and say so in Handover.
- A cloud session may lack Playwright: `npm i playwright-core` in the scratchpad and point
  `PLAYWRIGHT` at its `index.mjs` (Chromium is at `/opt/pw-browsers`); Session 1 did this and
  smoke and the icon script ran. Say in Handover what did and didn't run.

---

## Session 1 — Planning and inventory (Fable, 2026-10-10)

**Goal:** the folder, the spec, this plan, the inventory tooling, the owner's open decisions
settled, and the CDX inventory run. **Status: done, bar the inventory**, which this cloud
environment couldn't run (archive.org is denied by its network policy; see Handover). The
inventory and the HTML sampling are Session 2's step 0, with the script ready.

- [x] `family-tree/` from `/sidequest` steps 1–2: the template, the icon (three nodes on a lilac
      fork) and its PNGs, `.gitignore` for `data/`, `mirror/`, `node_modules/`, `*.ged`.
- [x] `SPEC.md` from the brief, with the Decisions from the owner's interview.
- [x] `PLAN.md` (this), Sessions 2–4 specified.
- [x] `tools/cdx.mjs` + tests (parsing the CDX index, canonical URLs, the best capture per URL, the
      site's shape) and `tools/inventory.mjs` (the fetch, one request a second, resumable).
- [ ] ~~Run the inventory and sample the HTML~~ → Session 2 step 0 (network).
- [x] The owner's decisions (SPEC.md §8). The email to Jon drafted (now `data/EMAIL-DRAFT.md`, private).
- [x] Handover. Pushed to `main`.

---

## Session 2 — Recovery (Opus 5.5)

**Goal:** a complete local mirror of familytree.inggs.com as the Wayback Machine holds it, with a
manifest that ties every file to its capture, a recovery report, and the site's HTML pattern
recorded here for the parser. No app work. Lands nothing on the live site except this doc.

**Owner, before the session** (the Session 1 Handover says how):

- [x] The cloud environment allows `web.archive.org`, `archive.org` and `www.wikitree.com`
      (done 2026-10-10; the Handover says what each host then did).
- [x] The private repo exists, named **`kinggs/kinggs-family-tree-data`** (not `family-tree-data`;
      this doc uses the real name from here on), and the environment clones it (Session 2).

**In the session, first:** `git clone https://github.com/kinggs/kinggs-family-tree-data family-tree/data`
(gitignored here). If the clone can't happen, work in `family-tree/data/` anyway and say in
Handover that the mirror needs pushing from a machine that can.

**Then the one check that decides where this session runs:**

```bash
curl -sS -m 30 -o /dev/null -w "%{http_code}\n" "https://web.archive.org/cdx/search/cdx?url=familytree.inggs.com/*&output=json&limit=2"
```

200 means the cloud can do it: carry on here, with `NODE_USE_ENV_PROXY=1` in front of every
`node` command that fetches (Node's fetch ignores the proxy otherwise). `000` with "Connection
reset by peer" means what Session 1 saw: `web.archive.org` resets this cloud address at the TLS
handshake while `archive.org` answers, which is the archive's side and no setting fixes it. Then
Steps 0 to 2 run **on the owner's laptop** instead (`git clone` both repos, `node
family-tree/tools/inventory.mjs`, then the mirror and strays scripts, written here and run
there), and this session writes and tests the scripts, records what the laptop run printed when
the owner pastes it back, and does Step 3 and 4 from what reached the data repo. Say which way it
went in Handover.

**Session 2 (2026-10-10): `000`, reset again.** So Steps 0 to 2 are one laptop command
(`tools/recover.mjs`, below), written and proved here on a fake archive; Steps 0's sample, 3 and 4
wait for its output in the data repo.

### On a desktop session (the way to finish; owner's choice, 2026-10-10)

A Claude Code session on the laptop (the desktop app or the CLI, in a local folder, not a cloud
environment) can reach the archive, so it does **all of the rest of Session 2 itself**: the run
below, then Step 0's checks and sample, Step 3, Step 4, and the pushes. Start it in an empty
folder with:

> Clone https://github.com/kinggs/sidequests, read `family-tree/PLAN.md`, and finish Session 2 on
> this machine.

Notes for that session: it runs locally, so no `NODE_USE_ENV_PROXY` and no proxy; it clones the
data repo into `sidequests/family-tree/data` as below, then starts `recover.mjs` in the
background (about a second per file; it prints progress and is safe to restart) and does the
reading as files land. Push `sidequests` straight to `main` (CLAUDE.md rule 5) and the data repo
to its `main`. Before each `sidequests` commit, `git status` must show nothing under
`family-tree/data/` (it's gitignored; check anyway). For WikiTree (Step 3), ask the owner to save
the page from their own browser into `family-tree/data/wikitree/`; if they skip it, park it.

### The laptop run by hand (if not a desktop session; about an hour, safe to stop and restart)

On a Mac or PC with Node 18 or later (`node -v`; nodejs.org if not) and git, in a terminal:

```bash
git clone https://github.com/kinggs/sidequests
cd sidequests
git clone https://github.com/kinggs/kinggs-family-tree-data family-tree/data
node family-tree/tools/recover.mjs
cd family-tree/data && git add -A && git commit -m "Recovery run" && git push
```

`recover.mjs` runs the inventory (and `inggs.com`, `*.inggs.com` beside it, into `data/hosts/`),
lists the home page's captures and saves the February and latest ones into `data/checks/`, then
the mirror and the strays, each skipping what's done. If it stops (the archive throttles, the lid
closes), run it again. If it can't connect at all, say so in the next session. While it runs, do
Step 3's WikiTree save into `family-tree/data/wikitree/` so the one push carries both. Then start a new
cloud session with: "Read `family-tree/PLAN.md` and finish Session 2 from the laptop run."

- [x] **Owner:** the laptop run, pushed to the data repo. (Done by the desktop session itself, 2026-10-10.)

### Step 0 — The inventory and the sample (Session 1's step 4)

- [x] `NODE_USE_ENV_PROXY=1 node family-tree/tools/inventory.mjs` (the env var only in the cloud).
      It writes `data/cdx.json` (every capture),
      `data/cdx-best.json` (the chosen capture per URL) and `data/inventory.md`, and prints the
      shape. Paste the printed lines into **Findings** below (`data/inventory.md` holds them).
      `inggs.com` and `*.inggs.com` are run too, by `--host` (no edit), into `data/hosts/`;
      record what each returned.
- [x] The brief's "last known good" is 2010-02-14, but the availability API says the home page's
      latest 200 is **2010-04-18 17:31:09** (Session 1 Handover). Check that capture: if it is the
      site, intact and later, set `TARGET` in `tools/cdx.mjs` to it (one constant, one test
      fixture) and say so in Findings; if it is a 401 dressed as a 200 or a holding page, keep
      February. Also look at `inggs.com` (captured 2010-02-22): if it links to the tree or holds
      photos, add it to the inventory with a second `HOST` run.
- [x] Is there a GEDCOM in the index (`describe()` says)? If so, it changes Session 3: say so in
      Findings, download it in step 1 like any file, and Session 3's parser becomes a GEDCOM
      reader first and an HTML parser for what the GEDCOM lacks (photos, notes).
- [x] **Sample by hand** (BRIEF.md Phase 2 step 1): the home page, an index or surname page, and
      five or six person pages, fetched with the `id_` URL. Write **The site's pattern** below:
      the generator (a `<meta name="generator">`, a footer line, the file naming), where the
      name, sex, birth, death, parents, spouses and children sit (tags, classes, label text), how
      a person links to another (href shape, the id in it), how photos are referenced (`<img src>`
      shape, caption placement, a photo page or inline), the character set, and anything odd.
      Placeholders for names, never real ones.

### Step 1 — The mirror

- [x] `tools/mirror.mjs` (Session 2; `recover.mjs` runs it): reads `cdx-best.json`, downloads
      every URL with status 200 via `waybackRaw()` (the `id_` flag), one request a second with the
      same backoff as the inventory, into `data/mirror/<path as on the site>` (`<site>/html/fam00012.htm`
      → `data/mirror/html/fam00012.htm`; the site's root → `index.html`, another host under `_hosts/<host>/`; a query string becomes part of
      the file name, URL-encoded). **Never overwrites**: a file already there is skipped, so the
      run is resumable and the mirror immutable. Each file's row goes into `data/manifest.json`:
      `{ path, url, timestamp, status, mime, bytes, sha256, wayback (the view URL), raw (the id_
      URL), fetchedAt, kind }`. A URL with no 200 is listed in the manifest with its status and
      `path: null`, not fetched: that is the gaps log.
- [x] A 200 that comes back as the Wayback Machine's own error page (an HTML body on an image
      URL, or a body with "Wayback Machine" and no site content) is logged as `status: "soft-404"`
      and not kept.
- [x] `tools/mirror.test.mjs`: the path mapping, the skip-if-exists rule and the soft-404 test, on
      synthetic inputs.

### Step 2 — Strays

- [x] `tools/strays.mjs` (Session 2): parses every `.htm`/`.html` in the mirror for `href`, `src`,
      `background` and CSS `url()` references, resolves them against the page's URL, canonicalises
      (`cdx.canonical`), drops off-site links, and lists every on-site URL that isn't in
      `cdx-best.json`. For each, one exact CDX lookup (`url=<that url>&output=json`, same
      pacing); a hit is appended to `cdx.json` and `cdx-best.json`, then fetched by step 1's
      code. Repeat until a pass finds nothing new. A URL the CDX has never seen goes in the
      manifest as `status: "never-captured"`.
- [x] `tools/strays.test.mjs`: link extraction and resolution on a synthetic page.

### Step 3 — The WikiTree cross-check (owner, 2026-10-10)

- [x] Count WikiTree's Inggs profiles and who manages them (Findings). Done from the laptop: the
      surname page through the owner's Chrome, the counts through WikiTree's public API
      (`api.wikitree.com/api.php?action=searchPerson&LastName=Inggs&limit=100`), which answers
      curl and allows browser calls. No page saved: the counts were enough.
- **Owner's decision after the counts (2026-10-10): link, don't copy.** A matched person stores
  only a WikiTree id, and the person page reads the profile live (SPEC §2, §4, §8). Session 3
  does the matching, Session 4 the live row. The email to Jon now says so.

### Step 4 — The recovery report

- [x] `data/report.md`: URLs in the index, pages and images recovered, missing (by status), bytes,
      the capture date range, the GEDCOM question, the WikiTree counts, what strays found, and
      anything the parser should know. One page.
- [ ] Commit and push the data repo. Commit the tools and this doc's Findings and Handover to
      `main` (`/deployquest` is not needed: nothing on the live site changed; a plain push).

**Done when:** `data/mirror/` holds every 200 the index has, `manifest.json` has a row for every
URL in `cdx-best.json`, the report reads as one page, **The site's pattern** below is filled in,
and `git status` in `sidequests` shows no data.

### Findings (Session 2 fills in)

- **Where the tree was:** not on familytree.inggs.com, a forwarder framing Jon's ISP page
  (The site's pattern). The tools were re-aimed there; its address is in the private
  `data/site.json`, which `cdx.mjs` reads (`SITE`, `ALIASES`, `QUERIES`).
- **Inventory:** `Captures 10679 of 782 URLs, 1998-12-05 to 2021-02-13; 760 URLs best-captured
  on 2017-07-02; 6 with no 200 at all.` By kind: page 760, image 20, file 1, other 1. Best status:
  200 776, 404 5, 301 1. Paths: `/html/` 726, `/` 52. Extensions: htm 753, jpg 19, and a gif,
  a pdf, a txt, two xml.
- **The target moved to 2 July 2017** (`TARGET = "20170702235959"`). February 2010 was the
  forwarder's last good day, not Jon's pages': they stayed up until 2017 with the same 2006 tree
  (his home page then: "updated 17th July 2006", last updated 6 September 2016). With the 2010
  target, 19 family pages came from his older 2002 build, whose family numbers differ; the 2017
  captures fixed 18. `fam00316.htm` is still the 2002 build (no later capture): the parser checks
  its people against the names index. 724 URLs whose capture moved had identical bytes and kept
  the copy already mirrored (`sameAs` in `cdx-best.json`); 32 were re-fetched.
- **inggs.com and \*.inggs.com:** 5 and 7 URLs. inggs.com was another forwarder, onto a Windows
  Live Spaces family blog (address in `data/report.md`), of which the archive holds only a 2011 home
  page. Nothing to add to the mirror (Parked).
- **GEDCOM in the index: no**, and never published. Session 3 parses the HTML. The email asks Jon
  for the GEDCOM; if it comes, it replaces most of the parser.
- **Recovered: 776 of 782 URLs, 5.4 MB**: 721 family pages, 4 index pages (2,280 names, 554
  surnames, 325 Inggs), 28 of Jon's own pages, 20 images, a 1916 memoir (PDF), the forwarder's 2.
  Missing: 5 × 404 (`ehsoc`, `ehsoc.html`, `html/ind01873.htm`, two `filelist.xml`), 1 × 301.
  Never captured: none (strays read 754 pages, found nothing new). Soft-404s: none.
- **WikiTree:** 44 Inggs profiles, 14 managers, births 1779–1922 where given; Jon manages several,
  last edited 16 September 2026. Against the names index: 8 match on first name and birth year, 8
  on first name only, 28 don't match. Owner's decision: link by id, read live (Step 3).
- **Jon's own pages** (the stories): the surname's origins, early photographs and history (with a
  burial account), a 150th anniversary, pages on individual relatives, a 1930 obituary,
  the war dead, statistics, "new". About 15 more are his economic-history work, not family.

### The site's pattern (Session 2 fills in; Session 3's parser and its fixtures follow it)

- **Where the site was:** `familytree.inggs.com` was only a domain forwarder: every capture
  (2002–2010) is a one-frame `<frameset>` onto Jon's personal ISP home page (before about 2003, the same
  paths under an older address). Both addresses are in the private `data/site.json`, not here: it
  is his personal page. The tools treat it as the site (`cdx.SITE`), fold the older address into it (`cdx.ALIASES`) and keep
  the forwarder beside it (`mirror/_hosts/familytree.inggs.com/`).
- **Generator:** `<META NAME="Generator" CONTENT="Gedpage Version 2.00">`, footer "Page built by
  Gedpage Version 2.00 ©1997 on 17 July 2006". Gedpage turns a GEDCOM into one page per
  family. Jon's home page says "Browse the 2332 people… (updated 17th July 2006)". The GEDCOM
  itself was never published.
- **File naming and ids:** `<site>/html/famNNNNN.htm` (five digits, from `fam00001`), one per
  family (a couple, or a parent with children); `<site>/html/namesN.htm`, the names index in parts;
  `<site>/html/surnames.htm`, the surname index. **There are no person ids.** A person is
  identified by the family page where they are a spouse, plus their name.
- **A family page:** `<TITLE>` is `<Given> <SURNAME>/<Given> <SURNAME>` (husband/wife). The body is
  one `<PRE>` block of labelled lines between `<HR NOSHADE SIZE=3>` rules: `Husband: <B>name</B>`,
  then `Born: <date> at: <place>`, `Married: … at: …`, `Died: … at: …`, `Father:<A HREF=famN>name</a>`,
  `Mother:<A HREF=famN>name</a>` (both link to the *parents'* family page), `Other Spouses:`
  (links); the same for `Wife:`; then `<B>CHILDREN</B>` and per child, between
  `<HR NOSHADE SIZE=1>`: `Name:`, `Born:`, `Married:`, `Died:`, `Spouses:` (links). Labels are
  right-aligned with leading spaces, values padded to column 26 before `at:`. Surnames are in
  capitals. Dates are GEDCOM style (`30 DEC 1922`, `22 MAR` with no year, `1845`); empty fields
  keep the label. A side with no person has a blank label line.
- **Links between people:** a child with a family of their own links to it (`Name: <A HREF=famN>`);
  a child with none is plain text (no page: they exist only on their parents' sheet). Father and
  Mother link to one parents' page. The footer links HOME (`http://familytree.inggs.com`),
  `mailto:` and `surnames.htm`.
- **Notes:** none on the pages sampled. Some child names carry a short prefix of Jon's
  (`D1 <given> <SURNAME>`); keep it verbatim, don't interpret it.
- **Photos and captions:** none on the Gedpage pages. Photos are on Jon's hand-made pages beside
  the tree (`<site>/j_stone.htm`, "photographs and history"; `<site>/*.jpg`, 20 in the index),
  with captions in the page text. Session 3 links them to people by hand-checked name matches.
- **Index pages:** `namesN.htm`: under `<A NAME="SURNAME">` anchors, one line per person,
  `<A HREF="famN.htm">SURNAME, Given</A> (birth-death)<BR>`, dates as on the family page, either
  side blank. This is the closest thing to a person list: one row per person with their page.
- **Character set and oddities:** no charset declared; the names index is ISO-8859-1 (accented
  names), the rest ASCII; CRLF line ends; upper-case tags. Jon's own pages (home, history,
  articles, the economic-history society) share the folder: the parser reads `<site>/html/`, and
  Session 3's stories step reads the family-history pages (Findings lists them); the
  economic-history pages stay in the mirror only.

---

## Session 3 — Structure, the rules, and a gated shell with the people list (Opus 5.5)

**Goal:** `people.json`, `photos.json` and `inggs.ged` in the data repo, every record carrying its
source page; the seed files; the rules block; and the app live at
`https://kinggs.github.io/sidequests/family-tree/` as a sign-in-and-member gate with the People
tab working from Firestore. Lands `0.2.0`.

**Before starting:** clone the data repo as in Session 2. Read **The site's pattern** above. If
Session 2 found a GEDCOM, step 1 reads it first (see Session 2 step 0) and the HTML fills in
what it lacks.

### Step 1 — The parser

- [x] `tools/parse.mjs` → `data/people.json` and `data/photos.json` in SPEC.md §4's shapes, read
      from `data/mirror/` only. HTML parsing with `cheerio` (`npm i --no-save cheerio` in
      `family-tree/tools/`, its `node_modules/` gitignored) unless the pages are regular enough
      for a small hand parser; either way `tools/parse.test.mjs` pins the pattern on **synthetic
      fixtures** written in that pattern (`tools/fixtures/`, invented names) and never on the
      mirror. Rules: never guess a date or a relationship; `date` verbatim, `year` only when four
      digits read cleanly; notes and captions verbatim; `refs` for a parent, spouse or child whose
      page couldn't be matched; `source` on every record (`url`, `wayback`, `captured` from the
      manifest).
- [x] Validate: every `parents`, `spouses[].id`, `children` and `photos` id resolves; a photo's
      `recovered` is whether its file is in the mirror; a spouse link is symmetric and a
      parent/child link is mirrored (fix the data where one side is missing, and log it).
- [x] `data/parse-report.md`: people parsed, photos (recovered vs missing), unresolved refs,
      pages that failed to parse, one-sided links fixed. The brief's one-page recovery report is
      this plus Session 2's.

### Step 1b — Jon's stories (owner, 2026-10-10)

- [x] `tools/stories.mjs` → `data/stories/<slug>.md` and `data/stories.json`: each of Jon's
      family-history pages (Findings: the surname's origins, photographs and history, the 150th,
      the relatives' pages, the 1930 obituary, the war dead, statistics, "new"; not the
      economic-history pages) as clean Markdown, Jon's words verbatim, images in place by their
      mirror path, headed with the title, the Wayback source and the capture date. The 1916 PDF is
      listed with its title, not converted. `stories.json`: `{ id, title, file, source, images,
      people: [personId] }`, `people` by name match against `people.json`; a name that matches
      more than one person or none goes in `parse-report.md` for the owner, not linked. The pure
      HTML→Markdown step gets `stories.test.mjs` on an invented page.
- [x] SPEC §4 gains `stories/<id> { title, markdown, images: [photoId], people: [id], source }`
      and the rules block reads it like `people` (member read, owner write): the cases go with
      Step 4's.

### Step 2 — GEDCOM

- [x] `tools/gedcom.mjs` (pure; `gedcom.test.mjs` on the same fixtures) → `data/inggs.ged`,
      GEDCOM 5.5.1, UTF-8: `HEAD` with `SOUR` "sidequests family-tree", a `SOUR` record naming
      **Jon Inggs** as compiler and familytree.inggs.com (2006) as the publication; one `INDI` per
      person (`NAME` given /surname/, `SEX`, `BIRT`/`DEAT` with `DATE` as written and `PLAC`,
      `NOTE`, `OBJE` per photo naming the mirror file, a `SOUR` citation with the Wayback URL);
      one `FAM` per couple or per single parent with children (`HUSB`, `WIFE`, `CHIL`, `MARR`
      with `DATE`/`PLAC`); `FAMC`/`FAMS` links; a `NOTE` on every unresolved ref. Every xref
      resolves (the test checks a round-trip of the ids).

### Step 2b — WikiTree ids (owner, 2026-10-10: link, don't copy)

- [x] `tools/wikitree.mjs` → `data/wikitree.json`: for each surname in `people.json` that WikiTree
      has (start with Inggs; `searchPerson` by `LastName`, `limit` at most 100, paged, a second
      between calls), match a profile to a person when the given names and the surname agree
      and the birth years agree (or both lack one and the parents' names agree). One match →
      `people[i].wikitree = "<Surname>-<n>"`; two or more, or a near miss, go in
      `data/wikitree-review.md` for the owner and are not linked. Store the id only: no dates,
      no bio, nothing else from WikiTree enters the data repo or Firestore. The pure matching
      (`matchProfiles(people, profiles)`) gets `wikitree.test.mjs` on invented rows.
- [x] Count in `parse-report.md`: matched, ambiguous, WikiTree profiles with no match (those are
      Jon's newer work; the person page can't show them, and Parked says what might).

### Step 3 — The seed, and a mock seed

- [x] `tools/seed.mjs` → `data/seed/family-tree-1.json`, `-2.json`, …: the app's export format
      (SPEC.md §4), each file under 20 MB: the first carries `meta`, `people` and `photos`
      (thumbs ~400px, made with `sharp`? no: no native deps; use Chromium via `shared/proofs/pw.mjs`
      to draw and shrink, as `make-icons.mjs` does, or a pure-JS JPEG decoder/encoder in
      `node_modules` of `tools/` if Chromium can't be had), the rest carry `images` (1400px long
      edge JPEG data URLs) in chunks. `meta.photosRecovered` counts files actually in the mirror.
- [x] `tools/mock-seed.mjs` → `shared/proofs/seeds/family-tree-mock.json`: about 15 invented
      people over four generations (two living by the rule, one with no birth year, one
      unresolved ref), six photos as small generated images (an SVG-drawn JPEG or a coloured
      PNG data URL), captions, one suggestion. Committed: it's invented. `?mock&seed=../shared/proofs/seeds/family-tree-mock.json`.

### Step 4 — The rules (cases first)

- [x] Cases in `shared/rules-check.mjs`, a "Family Tree" describe block in the Sessions Loyalty
      style, seeded past the rules with members `owner` (role owner) and `ann`, newcomer `ben`
      connected to `ann` (`friendships/ann_ben`), stranger `cat`, a person, a photo, an image,
      meta, a suggestion:
  - a member reads people, photos, images, meta, suggestions, members and invites (get and list);
  - a newcomer gets `members/ben` (absent) and `invites/ben`; refused: listing either, any
    person, photo, image or meta;
  - signed out: refused everything;
  - ben creates `invites/ben` `{ uid: "ben", name, email: "ben@gmail.com", invitedBy: "ann",
    invitedByName, at, status: "pending" }`; refused: for cat (`uid` not his), `status: "approved"`,
    `invitedBy` someone he isn't connected to, another's email, an extra key;
  - ann creates `invites/cat` with `invitedBy: "ann"` when connected to cat; refused when not;
  - ann (the inviter) refused deciding `invites/ben`; the owner decides it (own invitees too); a
    second member `dee` decides it: the batch `{ status: "approved", decidedBy: "dee", decidedAt }`
    + `members/ben { name, since, invitedBy: "ann", approvedBy: "dee" }` succeeds; refused: the
    member doc alone, `approvedBy` not self, deciding an invite already decided, changing any
    other field, declining with a member doc in the batch;
  - a member refused writing people, photos, images, meta, members (bar approval), deleting an
    invite; the owner writes and deletes all of them;
  - a member creates a suggestion with `by` self; refused with `by` another or updating one; the
    owner updates and deletes;
  - a member creates `exports/x` with `by` self; refused reading the list; the owner reads it.
- [x] The block in `shared/firestore.rules` after Sessions Loyalty's, `isFam()`, with
      `'family-tree'` added to the generic owner rule's exclusion list; the SPEC §4 table is the
      rule. The approval is `getAfter` on the invite in the same batch, as `confirming()` does.
- [x] Guards in `shared/proofs/guards.mjs` for each new condition; rows in `shared/cloud-memory.js`
      (`isFam` there too). `KIT.md`'s open-rule row and CLAUDE.md's rules bullet name Family
      Tree beside Rack It and Sessions Loyalty.

### Step 5 — The shell

- [x] Replace the placeholder section of `index.html` with: the gate (signed out), the
      **waiting screen** (a newcomer, watching `invites/<me>` and `members/<me>`), and the three
      tabs with People working: the credit line, search, the surname-grouped list (SPEC §2). A
      person's tap opens a stub person page: name, years, source link, "More in the next
      session". Photos and Family tabs say "Coming next". The account sheet: Profile, My QR,
      Friends, Export (logged), Import (the owner; the seed files; batches of 400, images 10),
      Install, Sign out. `connect.handleInvite({ app, appName, onDone })` writes the newcomer's
      invite from `onDone({ uid })` when there is no `members/<me>` and no invite yet
      (SPEC §5 step 2). The invite UI itself (approve, decline, invite a friend) is Session 4;
      but the waiting screen and the invite write are here, so the rules are exercised end to end.
- [x] Living rule applied in the stub page already (`isLiving()` in a small pure function in the
      page; the years line shows nothing for a living person without Show details).
- [x] `shared/proofs/family-tree-gate.mjs`: the owner on the mock seed sees the people list and
      imports a second seed file without duplicates; `&as=stranger` sees the waiting screen and
      nothing else; signed out sees Sign in; a two-tab scan (`h.mjs`, as `connect-scan.mjs` does)
      writes `invites/<newcomer>` with the right `invitedBy`. Smoke green.
- [x] Version `0.2.0`, `CACHE` to match, `/deployquest`; wait for the rules Action and report it.
- [x] Commit and push the data repo (people.json, photos.json, inggs.ged, seed/).
- [x] **Owner:** sign in to the live URL (the phone, or a laptop browser for the big files),
      account sheet → Import each `seed/family-tree-N.json` in order; the People tab fills.
      Tick this box. (Done by the session, 2026-10-10, in the owner's signed-in Chrome on the
      work machine, at the owner's request: 2,331 people, 20 photos and images, 11 stories.)

**Done when:** `node --test` passes with the parser and GEDCOM tests; the rules Action is green on
the new cases; the owner sees the real people list on the phone; a stranger sees the waiting
screen; nothing personal is in `sidequests`.

---

## Session 4 — The interface, invites, and the MVP (Opus 5.5)

**Goal:** the person page, the tree view, the photo gallery, suggestions, the Family tab with
invites and members, the launcher tile, and `1.0.0` live. MVP done when Kenny can sign in on his
phone, browse from his grandparents' records up through Jon's tree, read Jon's stories with their
photos, and his father can be invited by QR and approved. (The brief said "his grandparents'
photos"; the recovery found 20 photos, all on Jon's history pages, so that test was changed on
2026-10-10: the MVP preserves what Jon had, and adding family photos stays Parked, next in line.)

Read `shared/DESIGN.md` again before this session; the tree view and the photo treatment are the
app's own CSS, everything else is theme parts. If a `frontend-design` skill is available in the
session, load it before the tree view; if not, say so and build from DESIGN.md.

- [x] **The person page** (SPEC §2): photos strip, Born/Died, Parents/Married/Children rows with
      `(not in the tree)` for a `ref`, Notes verbatim, **On WikiTree** (SPEC §2: a live
      `getProfile` by the stored id, fields `Name,BirthDate,DeathDate,BirthLocation,DeathLocation,Manager,Touched`,
      kept in memory for the session; Jon's dates stay on the Born and Died rows, WikiTree's
      beside them where they differ (SPEC §2, owner 2026-10-10); offline or no answer → the link
      alone; never for a living person), Source with
      the Wayback link, **Tree**
      (76px), **Suggest a correction** (a sheet → `suggestions/`). Living: Show details toggles
      the dates and places, per phone.
- [x] **Jon's stories**: a reading view (Grotesk title, body at 18px, images full width with
      their captions, the source line), reached from a **Stories** list (the top of the Photos
      tab, or a fourth tab if DESIGN.md's count allows: decide by eye) and from a person's
      **Jon wrote about them** row. Markdown rendered by a small hand renderer (headings,
      paragraphs, emphasis, links, images): no library.
- [x] **Share as Markdown** (any member, on a person's `⋯`): **Their line** (the person and every
      parent up to the earliest known ancestor, by father then mother, each generation a
      section) or **Their family** (parents, spouses, children). Each person: name, dates and
      places verbatim (the living rule applies: hidden unless Show details), the full text of
      every story that names them, the WikiTree link, and a sources list at the end. `navigator.share`
      with a `.md` file (NotebookLM, Drive, mail), a download where share isn't offered; logged in
      `exports/` like Export. The building is a pure function (`lineageMarkdown(people, stories,
      id, mode)`) the proof calls on the mock seed. ⚠ A member born after 2006 isn't in the tree;
      the line stops at the newest recorded generation until members can add people (Parked).
- [x] **The tree view**: three generations up and down and spouses beside, the centre in lilac,
      the descendant side's lines in coral; cards of name and years; a tap re-centres; scrolls both
      ways; readable at 390×844 with nothing under 15px; no animation under reduced motion. Build
      it as one `<section class="tree">` with CSS grid rows per generation and SVG lines drawn
      from the laid-out card positions (a `ResizeObserver` redraws). Test with the mock seed's four
      generations and with a person who has no parents and no children.
- [x] **Photos** tab: the grid of thumbs with captions, a placeholder for a photo not recovered;
      the photo page loads `images/<id>` on demand, shows the caption, the people as chips, the
      source.
- [x] **Family** tab: members with "invited by · approved by"; **Waiting** with Approve and
      Decline in each row's `⋯` (one batch, SPEC §5); **Show my QR** (`connect.showQR({ app })`);
      **Invite a friend** (`people.pick`-style sheet over `cloud.account.watchFriends`, minus
      members and invitees) → `invites/<uid>`; the owner's **Hold to remove** on a member. The
      newcomer's phone opens the app the moment its invite is approved.
- [x] **Suggestions for the owner**: a section on the Family tab the owner alone sees, each
      suggestion with the person, the text, who and when, and **Done** (hold) → `status: "done"`.
- [x] The launcher tile in the root `index.html`, alphabetical (between Bloc 11 and Photo Coach),
      lilac, "The family tree, from Jon's research".
- [x] `shared/proofs/family-tree-invites.mjs`: two tabs: the owner shows My QR, `dad` lands with
      `&i=<code>`, sees the waiting screen, the owner approves from the Family tab, dad's tab opens
      the people list; a second member `ann` invites friend `eve` without a QR; the owner declines
      `eve`; `ann` can't approve her own invitee but `dad` can. `family-tree-tree.mjs`: the tree
      view renders four generations at 390×844 with no overlap (card rects don't intersect) and a
      screenshot to `SHOTS`. Smoke green.
- [x] SPEC.md updated to "the app as it is"; KIT.md's row; this doc's Handover. If the session
      runs long, the stories view and Share as Markdown are the first to move to a Session 4b.
- [x] Version `1.0.0`, `/deployquest`.
- [ ] **Owner:** install on the phone, browse from the grandparents up the tree and open one of Jon's
      stories with its photos, show Dad the QR, approve
      him. Tick this box. **Then send the email to Jon** (`data/EMAIL-DRAFT.md`): the owner
      waits until the MVP is live so there is something to show him (owner, 2026-10-10). The
      session refreshes the draft first: the app exists by then, so it offers to show him and
      let him in, rather than asking whether to build it.

**Done when:** the owner's step above is ticked.

---

## Session 4b — The WikiTree cache, and everyone's dates (Opus 5.5; owner, 2026-10-11)

**Goal:** the person page shows what WikiTree says about a linked person, read from a copy the
owner refreshes by hand, because WikiTree's API won't answer a browser on github.io (SPEC §8,
Session 4). Replaces "link, don't copy" (Session 3 step 2b). Mid-session the owner also decided
that members see everyone's dates and places, the living included (SPEC §6, §8).

- [x] **Terms first** (read 2026-10-11, wikitree.com/about/terms.html and Help:Database_Dumps):
      copying for personal family research is allowed, not "a substantial portion" of the site;
      a copy should link back to each profile and be refreshed, since members change privacy
      settings; biographies and photos are copyright of their authors. So the copy is **facts
      only**, every entry links its profile, and the refresh is the owner's command.
- [x] **`tools/wikitree.mjs --cache`**: WikiTree's public `getPeople` with `nuclear=1` for every
      id in `data/wikitree.json` (100 keys a call, WikiTree's limit with relatives; one call for
      99 today, a second for the managers' names), never signed in. → `data/wikitree-cache.json`
      `{ wikitreeId: { person, fetchedAt, name, birth, death, relatives, manager, touched, … } }`;
      `cacheEntry(profile, family, …)` and `differences(people, cache)` tested on invented rows.
      Every profile is fetched each run (two calls): `Touched` doesn't change when a relative
      does, so skipping on it would keep stale family. Living people too: WikiTree's privacy
      levels decide what comes back. First run: 97 of 99 copied (2 private, merged or gone).
- [x] **Differences for the owner**: `kin.js` `dateRelation(jon, wt)` says same, vaguer, more
      or differ. `wikitree-review.md` gets "WikiTree and Jon disagree" (a date, or a parent linked
      to a different profile: 7 on the first run) and "WikiTree adds to Jon" (36, nothing to do).
- [x] **The seed and the data**: `wikitree/<WikiTree id>` (SPEC §4) in seed part 1, imported
      whole; Import's "no longer in the tree" list covers it; Export carries it; `meta/main`
      says how many and when.
- [x] **The rules (cases first)**: `wikitree` joins people/photos/images/meta/stories (members
      read, the owner writes); `cloud-memory.js` mirrored; `FT_TREE` in `rules-check.mjs` covers
      a member, a newcomer and signed out. 268 cases green on the emulator locally.
- [x] **The person page**: Born and Died carry WikiTree's value beside Jon's where it adds or
      differs; **On WikiTree** shows the copy's dates, who keeps the profile and "as of"; **WikiTree
      also names** lists the relatives Jon's record doesn't show here (in the tree → their page,
      else WikiTree). The live read is gone.
- [x] **Everyone's dates** (owner, mid-session): Show details is gone; the list, the person page,
      the tree and Share as Markdown show every date and place. `isLiving` stays in `kin.js` for
      Session 5's consent rule.
- [x] **Share as Markdown** adds the copy's dates and "as of" to each WikiTree link.
- [x] Mock seed: Edwin's copy adds a day and place and a father Jon didn't have; Dora's birth is a
      day off. `family-tree-tree.mjs` 51 checks, `family-tree-gate.mjs` 41, invites 30;
      `make verify` 110 tests and smoke green.
- [x] SPEC §2, §4, §6, §7, §8 and KIT.md's row; this doc's Handover. Version `1.1.0`,
      `/deployquest`. The cache is run and seed part 1 rebuilt in `data/`.
- [x] **Owner:** Import seed part 1 (`data/seed/family-tree-1.json`) from the account sheet; open
      a linked person and see "On WikiTree … as of 11 Oct 2026". Commit and push the data repo
      from a session opened in `family-tree/data` (this session can't: Handover). Tick this box.

**Refreshing later (owner):** `node family-tree/tools/wikitree.mjs --cache`, then
`node family-tree/tools/seed.mjs` and Import part 1. A few minutes, whenever you like; no
schedule, since a scheduled job would need a Firebase admin key (no server code, 2026-10-01).

---

## Session 5 — Research agents, planned (Opus 5.5, 2026-10-11)

**Goal:** settle the open questions and specify the build. **Status: done.** Sessions 6 to 8
below build it; don't re-plan them, do them. The hard lines and archive requests from the
sketch stand as written in **Hard lines** and **Archive requests** below.

**The owner's answers (2026-10-11):**

| Question | Answer |
|---|---|
| Sources | **Agents search** free, public sources with no sign-in: WikiTree's API, FreeBMD, FreeREG, FreeCEN, eGGSA, NAAIRS, and free newspaper archives (Trove, Papers Past, Welsh Newspapers, Google Books, Internet Archive texts). **By hand:** FamilySearch (sign-in; its terms bar automated tools) and paid sites (Ancestry, Findmypast, British Newspaper Archive): the agent writes the lookup, the owner runs it. |
| Who runs them | A Claude Code session on the laptop, by hand. No schedule, no cloud. |
| Run size | 10 briefs a run, then stop. That is the cost ceiling. |
| Who approves | The owner alone. A living person's findings follow their consent (below). |
| The living rule | **A relative's dates prove death** (owner's call; it loosens the sketch's rule): a person with no birth year is presumed dead when a child was born 100+ years ago, a parent 150+ years ago, or a spouse 110+ years ago. On today's data that releases 316 of the 880 who are "living" only for want of a birth year: **1,231 people searchable** (915 dead, 316 presumed dead); **1,100 consent-only**. The app's display doesn't change (members already see every date). |

### Hard lines (owner, 2026-10-10). Rules, not settings.

- **The dead** (and the presumed dead): anything in public records.
- **A living person** (SPEC §6's rule) **only with their consent**, recorded as
  `consent/<person id>` (Session 7): `"genealogy"` or `"genealogy-shared"`; no document means
  none. The owner sets it with a dated note ("Dad said yes, 12 Oct"); the person sets it
  themselves once claiming a record exists (Parked). Consent covers genealogy only: published
  birth, marriage and death indexes, newspaper notices, school and graduation lists, public
  service records, relatives' obituaries that name them, their own published work. Findings go
  to that person first (until claiming exists, the owner holds them), and to the family only
  with `"genealogy-shared"`.
- **Never, for anyone living, even with consent:** current address, phone, email, ID or passport
  numbers, employer today, finances, health, court or legal records, social-media profiles,
  current photos. The agent brief says so, and `research.mjs check` rejects a finding that
  carries any.
- **Without consent: nothing** about a living person is searched, with one exception: **who
  their parents were** (softened by the owner in Session 6, 2026-10-11: "we all want to trace our
  lineage back"). The tools brief only a living person's "parents" gap, as `lineage`, and `check`
  keeps only parent and birth claims, the never-list holding. **The owner's own line** (root and
  their living ancestors) counts as consented, `"genealogy-shared"`, unless an Export's
  `consent/` says otherwise for one of them (`kin.js` `researchStatus`, `ownLine`).
- For a living relative, the first tool is an interview, not an agent: **Tell their story**
  (Session 8).

### The design (Sessions 6 to 8 build it)

```
data/people.json ─ gaps.mjs ─► data/research/briefs/<brief id>.json   (ranked, 10 taken a run)
                                   │  one agent per brief (a laptop session, tools/research/RUN.md)
                                   ▼
                    data/research/findings/<finding id>.json  ─ research.mjs check ─► rejected/ + why
                                   │  research.mjs pack
                                   ▼
                    data/seed/family-tree-research.json ─ the owner's Import ─► findings/ (owner only)
                                   │  the owner approves a claim on the phone
                                   ▼
                    found/<id> (members read) ─► the person page's "Research found", with its source
```

- **Who may be researched:** `kin.js` `isPresumedDead(p, byId, now)` and
  `researchable(p, byId, consent, now)` → `"dead" | "presumed" | "consented" | "no"`. One
  function, used by the tools and, later, by the app's consent sheet.
- **Gap kinds**, in this order within a tier: no parents; no birth date; no death date though
  born 100+ years ago (or presumed dead); a parent, spouse or child Jon named who didn't resolve
  (`refs`); someone a story names who isn't in the tree (`data/parse-report.md`'s list). Counts
  for the 915 clearly dead today: 170, 33, 393, 8, and the report's. Session 6 recounts with the
  presumed dead.
- **A brief's id** is `<kind>.<person id>` and never changes (ids stay put: `data/ids.json`). A
  brief is done once a finding names it; the owner reopens one by deleting its finding, and the
  re-run's finding id is `<brief id>.<run>`.
- **Ranking:** tier 1, the direct ancestors of `root` (the owner's own id in the tree, in
  `data/research/config.json`, asked once at the first run), nearest generation first; tier 2,
  surname Inggs; tier 3, everyone else. Within a tier, a person with a known place and year comes
  first (an agent can find them), then the gap order above.
- **A brief** carries: who (name, dates and places verbatim, parents, spouses and children with
  their dates), what's known and from where (Jon 2006; the WikiTree copy with its "as of"; the
  stories that name them, by title), what's missing, why they may be searched (`dead`,
  `presumed` with the relative's date that proves it, or `consented` with its scope), and the
  sources, never-list and lookup sites from `tools/research/AGENT.md`.
- **A finding** (`data/research/findings/<finding id>.json`):

  ```
  { id, brief, person, ranAt, model,
    claims: [{ field,            // "birth" | "death" | "marriage" | "parent" | "spouse" | "child" |
                                 // "baptism" | "burial" | "residence" | "occupation" | "note"
               value,            // { date, place } for an event; { name, birth, death } for a person; text for a note
               citations: [{ source, title, url, accessed, quote, reference }],   // quote: the words that say it
               confidence,       // "record" (the original or its image) | "index" | "secondary" (a tree, a book, a notice)
               reasoning }],      // why this is the same person: the facts that match
    lookups: [{ site, query, url, why }],   // by hand: FamilySearch and the paid sites, a search URL ready to tap
    searched: [{ source, query, result }],  // "nothing" counts: it stops the next run repeating it
    notFound }                              // what the agent looked for and didn't find
  ```

  Every claim cites at least one source with a URL and the quote that says it. A claim that only
  repeats what Jon has is dropped by `check` (it says "already known"). A family tree (WikiTree
  included) is `secondary` and is never a claim's only citation for a parent.
- **`research.mjs check`** rejects a finding to `findings/rejected/` with the reason, and the
  run's report lists it: a claim with no citation, URL or quote; a citation host off the allowed
  list (AGENT.md's sources); a brief or person that doesn't exist; a person no longer
  `researchable`; and for a consented living person, any field outside the genealogy set or any
  text that looks like an email, a phone number, a street address, a 13-digit ID number, a
  social-media host, or an employer today. Tested on invented findings, one per reason.
- **`research.mjs pack`** writes `data/seed/family-tree-research.json`
  (`{ app, version, seed: { kind: "research" }, findings: [...] }`), every checked finding not yet
  packed, each with `scope`: `"family"` for the dead, presumed dead and `"genealogy-shared"`;
  `"person"` for `"genealogy"`.
- **In the app (Session 7):** `findings/<finding id>` is the finding plus `personName`, `scope`
  and each claim's `status` (`open` | `approved` | `rejected`, with `decidedAt`); owner only.
  Approving a claim with `scope: "family"` writes `found/<finding id>.<n>`
  (`{ person, field, value, citations, confidence, finding, approvedBy, approvedAt }`), which
  members read. A `"person"` claim is approved in place and never copied to `found/`. Nothing
  changes `people/`: Jon's record stays his, and seed part 1's Import leaves `findings/` and
  `found/` alone.
- **The agent contract** is `tools/research/AGENT.md` (public, no family data): the role, the
  sources and how to use each (WikiTree's API; the rest by search and fetch), politeness (about a
  request a second, never signed in, never past a bot check or a paywall, stop on a refusal), the
  never-list, the output schema above, about 20 searches and fetches a brief, then write what you
  have. A source that refuses an agent becomes a lookup.
- **The run** is `tools/research/RUN.md`, started in a laptop session with "Read
  `family-tree/tools/research/RUN.md` and do a research run": the owner's latest Export (for
  `consent/`) saved as `data/research/export.json` (without it, nobody living is briefed);
  `gaps.mjs` (briefs, top 10 not done); one `general-purpose` agent per brief, in parallel, each
  given AGENT.md and its brief; `check`; `pack`; a report (`data/research/runs/<date>.md`: what
  was found, rejected and why, the lookups); `data/research/runs.json` logs the run. The owner
  Imports the pack and reviews on the phone. The data repo is committed from a session opened in
  `family-tree/data` (the guard on this repo's sessions refuses git there).
- **Research doesn't wait on Jon.** Findings sit beside his record, never in it; if his GEDCOM
  replaces the parse, ids stay put and the findings still point at the right people.

### Archive requests (owner, 2026-10-10)

Much of what's missing isn't online, so agents also draft what a person sends to an archive. A
**research request** is a short letter built from a topic, not only a person: who or what (a
person, or a family business and the people known from it), places, a date range, what's
already known with its sources, and the exact ask (for example: references to the business and
its well-known people in the newspapers and magazines a library holds, the years to search, the
copy or scan wanted). It exports as plain text or Markdown, to send by email or a library's
request form, and the reply comes back as a story or suggestions with the library's reference.
Beside it, a **research guide** (`family-tree/RESEARCH.md`, public, no family data): how to
research deeper in South Africa, the archives and what each holds, how to write a request a
librarian can act on, what it costs and how long it takes, how to cite what comes back. The
topics are in the data repo (`research-leads.md`), never here. Session 8 builds both.

---

## Session 6 — Gaps, briefs, agents and the first run (Opus 5.5, the laptop)

**Goal:** the laptop side, end to end: the first 10 briefs run and their findings checked and
packed. No app change, so no version bump; the pack waits for Session 7's Import.

- [x] **Terms first**, as in Session 4b: read each automated source's terms and robots rules
      (WikiTree API, FreeBMD, FreeREG, FreeCEN, eGGSA, NAAIRS, Trove, Papers Past, Welsh
      Newspapers, Google Books, Internet Archive) and try one search from this laptop with the
      agent's own tools (WebSearch, WebFetch). ⚠ Expect some to fail: FreeBMD's search is a form,
      WikiTree's pages sit behind a bot check (its API doesn't), Trove's and Papers Past's APIs
      want a key. A source that refuses automated use, or can't be reached, moves to lookups.
      Record each verdict, with the date, in AGENT.md's source table. **Done 2026-10-11:** agents
      use WikiTree's API, Papers Past (through DigitalNZ's API), Internet Archive, and three the
      owner added mid-session after asking for more: eGGSA's registers (a plain GET works), The
      National Archives' catalogue API and Wikidata. Lookups: FreeBMD, FreeREG, FreeCEN (terms
      forbid automation), eGGSA gravestones, NAAIRS (unreachable), Trove (bot wall; a free key
      would open its API), Welsh Newspapers (403), Google Books (robots), Chronicling America
      (Cloudflare), FamilySearch and the paid sites.
- [x] **`kin.js`**: `isPresumedDead` and `researchable` (the design above), with tests in
      `kin.test.mjs` on the mock seed (add invented people to `tools/mock-seed.mjs` for each
      case: a child's date, a parent's, a spouse's, none). SPEC §6 already states the rule.
- [x] **`tools/gaps.mjs`** + `gaps.test.mjs`: the gap kinds, brief ids, ranking and brief
      contents above, pure functions on invented rows; the CLI writes `data/research/briefs/` and
      prints the counts per kind and tier, and how many living were skipped (all of them, until
      Session 7's consent exists; with an `export.json`, those without consent).
- [x] **`tools/research/AGENT.md`** and **`tools/research/RUN.md`** (public, no family data).
- [x] **`tools/research.mjs`** + `research.test.mjs`: `check` (one invented finding per rejection
      reason, and one that passes) and `pack`; and `lookups` (owner, mid-session): every
      finding's hand searches as one page of links by site, `data/research/lookups.html`.
- [x] **The first run**, on the laptop: ask the owner for `root` once; run RUN.md on 10 briefs.
      Record in Handover: how many claims, rejected and why, lookups, how long it took, and the
      run's token use (the cost of a run of 10, for the owner).
- [x] `make verify` green. This doc's Handover. Push this repo; the data repo's research files
      wait for a session opened there (say so).
- [x] **Mid-session (owner):** the People list sorts a name Jon didn't know ("?") last, under
      "Surname not known" (`kin.js` `byName`, `1.1.1`); and the living rule softened: a living
      person's parents may be researched, and the owner's own line counts as consented (Hard
      lines, above).

## Session 7 — Findings in the app: review, sources, consent (Opus 5.5)

**Goal:** the owner reviews findings on the phone, approved ones show on the person page with
their sources, and the owner records a living person's consent. Version `1.2.0`.

- [ ] **The rules, cases first** (`shared/rules-check.mjs`, then the rule, its guard in
      `shared/proofs/guards.mjs`, then `shared/cloud-memory.js`): `consent/` and `findings/`, the
      owner only, read and write; `found/`, members read, the owner writes. A member, a newcomer
      and signed out each refused what isn't theirs.
- [ ] **Import** takes `family-tree-research.json` (`seed.kind: "research"`): creates each
      `findings/` document that doesn't exist yet and skips one that does ("3 already
      imported"), so a decision is never reset. It never offers removal.
- [ ] **Research** on the Family tab, the owner alone, under Suggestions: the open findings, newest
      run first, each a row with the person and how many claims. Open: each claim as its value,
      confidence, the source title (tap → the source in the browser) and the quote; its `⋯`:
      **Approve** (a tap: `found/` for a family claim, in place for a person's) and **Hold to
      reject**. Then the finding's lookups as rows ("Look up on FamilySearch": the search URL), and
      **Add what you found**: a sheet with the value, where (site and reference) and a note, saved
      as an approved claim with the owner as its source. Then what was searched and not found.
- [ ] **The person page: Research found** (members), after On WikiTree: each `found/` entry as
      its value, "Source: <title>" (tap → the source), the confidence in words ("from the
      record", "from an index", "from a family tree or notice"), and "approved by Kenny, 12 Oct".
      Born and Died stay Jon's.
- [ ] **Research consent** (the owner, a living person's page, the `⋯`): None, Genealogy (only
      them), Genealogy, shared with the family; a note is required ("Dad said yes, 12 Oct").
      Setting None holds, and deletes that person's open findings and `found/` entries.
- [ ] **Export** carries `found` (members) and `consent` and `findings` (the owner); Share as
      Markdown adds Research found with each citation to a person's section and its sources.
- [ ] Mock seed: an invented finding of each kind, one consented living person; a proof
      `shared/proofs/family-tree-research.mjs` (import twice, approve, reject, add what you
      found, consent to None, a member sees found and not findings). `make verify` green.
- [ ] SPEC §2, §4, §6; this doc's Handover; `/deployquest`. The owner Imports Session 6's pack
      and reviews it: their box below.
- [ ] **Owner:** Import `data/seed/family-tree-research.json`, review the first run, tick this.

## Session 8 — Archive requests, the research guide, and Tell their story (Opus 5.5, the laptop)

**Goal:** the offline half of research: a guide to the archives, requests a librarian can act
on, replies back into the tree, and an interview for the living.

- [ ] **`family-tree/RESEARCH.md`** (public, no family data): ⚠ check each archive's current
      services and request route before writing it down, with the date checked. To start from:
      the National Library of South Africa's newspaper holdings, the National Archives' NAAIRS
      and its provincial repositories (the Cape Town Archives Repository holds the Cape Colony's
      records; the Eastern Cape's), the Genealogical Society of South Africa and eGGSA, local
      museums, and for the family before emigration the GRO, FreeBMD and the county record
      offices. For each: what it holds, how to ask, what it costs, how long it takes. Then how to
      write a request, and how to cite a reply.
- [ ] **Research requests**: `tools/research/REQUEST.md` (how a session drafts one: the topic from
      `data/research-leads.md`, the people and dates from the tree, what's known with sources, the
      exact ask, the archive's route from RESEARCH.md) → `data/research/requests/<slug>.md` and
      `.txt`. Draft the first: the first topic in research-leads.md. The owner sends it.
- [ ] **Replies come back as stories**: `data/research/replies/<slug>.md` with
      `{ archive, reference, received }` front matter; `tools/seed.mjs` adds each to seed part 1 as
      a story whose source is the archive and its reference (so part 1's Import, which replaces
      the tree whole, keeps them). The story reader shows that source line in place of Jon's.
- [ ] **Tell their story** (any member, on a living person's page): a sheet of prompts (where
      they were born and grew up, schools, marriage, children, places lived, what they remember
      of their parents and grandparents) and a free text box, with "I'm filling this in with
      them" ticked or not → `told/<id>` `{ person, personName, text, withThem, by, byName, at }`.
      The owner alone reads it (the rules, cases first: members create with `by` = me, the owner
      reads and deletes) and turns it into findings or notes by hand. "Thanks, Kenny will look
      at it."
- [ ] Version `1.3.0`, SPEC, Handover, `/deployquest`; the data repo from a session opened there.

## Parked (not in any session)

- Members editing people directly, with an edit history (`history/` per person); then adding
  photos (the photo-coach pattern, 1400px data URLs; Firebase Storage if that gets heavy).
  **Adding family photos is next in line after the MVP** (owner, 2026-10-10): the recovery holds
  only Jon's 20, so the family's own photos are how the tree gets faces.
- A member claiming the person in the tree that is them (links a `people/<id>` to a uid; lets them
  set their own research consent, `consent/<id>`, and see their own findings: Session 5).
- Jon as a member with edit rights, if he wants in.
- WikiTree people with no match in the 2006 tree (Jon's newer additions): Session 4b lists them as
  "Also on WikiTree" links on a relative's page; giving them pages of their own stays here. And an offer to Jon of the
  recovered tree as a GEDCOM (the email makes it; whether he wants it is his call).
- An ancestor or descendant *chart* for print (a PDF of the tree).
- A "This day" or "Born 100 years ago" note on the People tab.
- A one-off Node seed using the Admin SDK, if the owner ever adds a service account with Firestore
  write; until then the app's Import is the seed (no server code, no paid plan: KIT-PLAN.md).
- Revisit the trust-the-family approval if membership passes a few dozen.
- **A family wiki** (owner, 2026-10-10, uncertain): members adding to any record, stories about
  parents and grandparents in their own words, open to the family, with an edit history,
  per-person visibility and opt-out. It grows from the first Parked item (members editing, with
  history) and Session 5's consent field. Decide after Session 4 is in the family's hands.
- `inggs.com` framed a Windows Live Spaces family blog (address in `data/report.md`); the archive holds
  only its 2011 home page. Ask the family whether anyone kept its photos.
- The 24-hour QR code can't be printed for a family gathering (KIT-PLAN Parked, Groups).

## Handover

Each session appends a short note: what shipped, what was skipped and why, what the next session
must know.

### After Session 1 (Fable, 2026-10-10)

**Done:** the folder (`0.1.0`, a `_template` placeholder with lilac/coral accents, the credit in
the footer, the icon and its PNGs), `SPEC.md`, this plan, `tools/cdx.mjs` + 8 tests,
`tools/inventory.mjs`, the email draft (now private), the owner's seven decisions (SPEC §8), CLAUDE.md's
layout line and DESIGN.md's ramp row. `node --test`: 50 pass. Smoke on `family-tree` green
(owner, stranger, signed out) with Playwright from the scratchpad. Nothing is on the launcher yet.

**Not done: the inventory and the sample.** This cloud environment's network policy denies every
archive.org host (`web.archive.org`, `archive.org`, `wayback.archive.org`: the proxy answers 403
to CONNECT), and `WebFetch` is denied the same way; `www.genealogy.com`, `www.wikitree.com` and
`linkpendium.com` fail too. So Session 1 step 4 (the counts, the URL conventions, the generator,
whether a GEDCOM was published) is Session 2's step 0, with the script written and tested on
synthetic rows. What the web search did show, from snippets only: the only inbound link to
familytree.inggs.com is a genealogy forum post signed by Jon, with the address written with
backslashes (`http:\familytree.inggs.com`), and
WikiTree's INGGS surname page lists profiles managed by Jon Inggs. Both are leads, not facts
about the site.

**Owner, before Session 2:**

1. ~~Allow the hosts.~~ Done 2026-10-10 (claude.ai/code → the cloud icon above the message box →
   the gear on the environment → Network access **Custom** → Allowed domains, with the package
   managers box ticked). **What it gave, checked the same hour:** `archive.org` answers (its
   availability API works: the home page has a 200 capture at `20100214230828` and its latest 200
   is `20100418173109`; `inggs.com` was captured too, nearest `20100222093706`); `web.archive.org`
   accepts the tunnel and then **resets the TLS handshake every time**, from curl, Node and
   Chromium, over several minutes; `www.wikitree.com` answers an empty `202` (a JavaScript
   challenge) to curl and to headless Chromium. So the CDX and the downloads, which only
   `web.archive.org` serves, could not run from this cloud address: the archive's side, not the
   environment's. Session 2 checks once more from a fresh session (its own egress address may
   differ) and otherwise runs Steps 0 to 2 on the laptop, as its opening says.
2. **Make the data repo.** GitHub → New repository → `family-tree-data`, **Private**, with a
   README. Nothing else. The session asks for push access to it when it starts (`add_repo`); if
   GitHub refuses, the error names the settings page to open.
3. **Send the email** (now `data/EMAIL-DRAFT.md`), or wait for the recovered site to confirm the name.
   The build doesn't wait on a reply.

**How to start Session 2:** a new cloud session on the sidequests environment, model Opus 5.5,
with exactly: "Read `family-tree/PLAN.md` and do Session 2."

**Choices made where the brief was open** (all in SPEC §8 or §2):

- The app is three tabs with the tree view reached from a person, not a single scrolling Home:
  five screens is past DESIGN.md's four.
- The seed is the app's own Import of files under 20 MB, since there's no server code and the
  only service account the repo has can deploy rules, not write Firestore.
- "Born after 1926" became "born within the last 100 years, or no birth year", so it doesn't
  rot; Show details is per phone.
- Invites are keyed by the newcomer's uid (one invite per account), and the newcomer writes their
  own, with the friendship as proof that the QR was a member's. An invited friend's invite is
  written by the member instead. The rules cases in Session 3 spell out both.
- The tools' tests run under the repo's `node --test`, so they must stay synthetic.
- `cdx.mjs` treats a Wayback *revisit* row as carrying the status of the capture with the same
  digest, and keeps a URL that never returned 200 in the chosen list (as a gap) rather than
  dropping it.
- Coral is the second accent for the descendant side of the tree; if it reads as a warning next
  to amber (Rack It's experience), Session 4 may drop `--accent-2` and draw both sides neutral.
  Say so here if it does.

**Environment notes for Opus.** Node 22, Ruby 3.3 (the brief's `wayback-machine-downloader`
would run, but the tools are ours), Java absent (no rules emulator: the Action is the check),
Chromium at `/opt/pw-browsers`, Playwright by `npm i playwright-core` in the scratchpad then
`PLAYWRIGHT=<scratchpad>/node_modules/playwright-core/index.mjs`. `registry.npmjs.org` and
`raw.githubusercontent.com` are reachable; `*.github.io` isn't (the deploy skill's fallback proof
applies). `gh` is installed and proxy-configured. Pushes go over HTTPS. **Node's built-in fetch
ignores the proxy**: run any fetching script as `NODE_USE_ENV_PROXY=1 node …` (Node 22.21+), or it
times out with no proxy error. curl reads the proxy on its own. Headless Chromium needs
`proxy: { server: process.env.HTTPS_PROXY }` on the context to reach outside.

### After Session 2, part 1 (Opus 5.5, 2026-10-10)

**Which way it went: the laptop.** The opening check gave `000`, "Connection reset by peer", as in
Session 1 (the agent proxy logs `web.archive.org:443 — ws_closed_mid_exchange`); `archive.org`'s
availability API still answers, inconsistently (it found the 2010-02-14 home page once and
nothing for the April date the next time). `wayback.archive.org`, `timetravel.mementoweb.org` and
`arquivo.pt` are proxy 403s, not allowed hosts. The data repo is `kinggs/kinggs-family-tree-data`
and cloned fine; nothing was pushed to it, as there's nothing in it yet.

**Done:** `tools/mirror.mjs` + `mirror.test.mjs` (path mapping with Mac-safe case collisions,
never-overwrite via `.part` files, soft-404s, backoff, gaps rows, a stopped run's orphan file
recorded rather than refetched), `tools/strays.mjs` + `strays.test.mjs` (attributes, CSS `url()`,
`window.open('…')` in scripts and handlers, Jon's `http:\host` spelling), `inventory.mjs --host`
(other hosts into `data/hosts/<host>/`, `*.inggs.com` as `all.inggs.com`), and
`tools/recover.mjs`, the one laptop command. `node --test`: 58 pass, 16 of them the family-tree tools' (8 new). An
end-to-end run of `recover.mjs` against a fake archive (a `--import` that replaces `fetch`,
invented pages, in the scratchpad) produced the inventory, the checks, the mirror, a stray found
and fetched, a never-captured row and a 401 gap, and a second run did nothing.

**Not done, waiting on the laptop run:** Step 0's printed lines, the April check, the GEDCOM
question and the hand sample (**The site's pattern**); Step 3 (WikiTree); Step 4 (the report).
The finishing session reads `data/inventory.md`, `data/hosts/*/inventory.md`, `data/checks/`,
`data/manifest.json` and the mirror, fills in **Findings** and **The site's pattern**, writes
`data/report.md` (counts from `mirror.mjs`'s `summarise()`, which `recover.mjs` prints last),
and pushes the data repo and this doc. If `data/checks/` shows April 2010 is the intact site and
later, set `TARGET` and re-mirror once, before anything reads the mirror: since it never
overwrites, that means deleting `data/mirror/` and `manifest.json`, then `inventory.mjs
--offline`, `mirror.mjs` and `strays.mjs` (cloud-side, only if the archive answers; else the
laptop again). Say so in Findings.

**Owner's choice, after part 1:** finish on a desktop session (see "On a desktop session" under
Session 2's opening), which needs neither the Action below nor a cloud session afterwards.

**An option that would skip the laptop:** a GitHub Action in the private data repo (private logs,
its own `GITHUB_TOKEN` to push) that checks out `kinggs/sidequests` and runs `recover.mjs` with
`--data .`, then commits. GitHub's runners are not this proxy's address, so the archive likely
answers them. This session tried to push a one-step probe workflow to the data repo and the
session's permission check refused it (adding CI to a shared repo); it wasn't pushed and nothing
was left behind. If the owner says yes to it, the next session can add it.

### After Session 2, part 2 (Opus 5.5, desktop, 2026-10-10)

**Which way it went: a desktop session on the laptop**, and `web.archive.org` answered (200).

**Done:** the inventory, the checks, the mirror, strays, the hand sample, WikiTree's counts, and
`data/report.md`; Findings and The site's pattern above. The big turn: familytree.inggs.com was
only a forwarder, so the tools now aim at Jon's ISP page (the older address folded in) and the
target moved to the site's last good day, 2 July 2017 (Findings says why). `node --test`: 19
family-tree tool tests, 61 in all, pass. Smoke skipped: no Playwright on this laptop, and no app
or `shared/` file changed.

**Owner decisions this session** (SPEC §8): WikiTree linked by id and read live, never copied (the
email updated to say so and to offer Jon the recovered tree); Jon's stories and Share as
Markdown (Sessions 3 and 4); research agents as a sketched Session 5 on hard lines for the
living; a family wiki parked, undecided.

**For Session 3:**

- The parser reads the **names index** as the person list (2,280 rows) and the family pages for
  relationships and events; there are no person ids (SPEC §4 now says slugs). Fixtures follow The
  site's pattern. `fam00316.htm` is the one 2002-build page.
- New steps: 1b (stories) and 2b (WikiTree ids).
- Jon's addresses are in `data/report.md` for the email, never in this repo.
- The data repo was pushed by this session; if `git log` there shows no "Recovery run", the push
  was refused and the owner runs it (Step 4).

**The credit, settled after the session (owner):** "Compiled by Jon Inggs · familytree.inggs.com ·
2006" (SPEC §8). The footer and manifest carry it from `0.1.1`; Session 3 writes it into `meta`
and the GEDCOM.

**How to start Session 3:** "Read `family-tree/PLAN.md` and do Session 3." Cloud or desktop: it
needs no archive access, only the data repo.

### After Session 3 (Opus 5.5, desktop, 2026-10-10)

**Live: `0.2.2`, imported (99 WikiTree links).** The gate, the waiting screen with the newcomer's invite, People (search, by
surname, the living rule), a stub person page, Export (logged) and the owner's Import. The rules
block is deployed (the Action green on `5d70f02`).

**Done:**

- `tools/parse.mjs`: a hand parser, no cheerio (the pages are regular). **2,331 people**
  (Jon's home page said 2,332); 2,279 of 2,280 names-index rows found on their page; 30 refs;
  2 one-sided links joined; 0 dangling. A person is every place they appear, joined only when the
  linked page carries the same name, so `fam00316` (the 2002 page) can't make a wrong link. 20
  photos, all recovered, captions from Jon's pages (the next table row, the gallery cell, ALT).
- **Ids stay put** (owner's ask, mid-session): `data/ids.json` maps each place a person appears to
  their id; a re-run keeps it, so a corrected name or year updates the same record. Import of a
  seed's part 1 (the whole tree) names anyone the file leaves out and removes them only on a hold
  (SPEC §4). Import replaces each document whole (`cloud.batch`'s new `{ set }`), so a field a
  new file drops goes too.
- `tools/stories.mjs`: 10 stories and the 1916 PDF (listed). Jon's register of the war dead is a
  21-column Markdown table: Session 4's reader needs a way to show it on a phone (cards per row).
- `tools/gedcom.mjs` → `inggs.ged`: 2,331 INDI, 717 FAM, 34 dates kept as phrases.
- `tools/wikitree.mjs`: 555 surnames, 21,406 profiles read (a surname over 500 profiles is
  searched per first name); 117 matched on name and birth year. Then a second fact must agree
  (`--check`, owner's ask): the full birth date, or a parent's or spouse's name. **99 linked** (50
  by date, 49 by a relative); 18 wait in `wikitree-review.md`. Ids only are kept. A near miss is
  listed only when the years are within two or one is missing; the review covers Inggs near misses
  (1): the full run's 5 ambiguous for other surnames weren't kept, so a full re-run
  (`node family-tree/tools/wikitree.mjs`, about 70 minutes) lists them.
- `tools/seed.mjs`: two files (2.1 MB, 0.9 MB), images by
  Chromium. `tools/mock-seed.mjs`: the invented Fenwicks and Tollers.
- The rules (a subagent; cases first): 268 cases green on the emulator here and in the Action;
  guards each go red when loosened. **The owner has a `members/` document too**, written by the
  app on the owner's first open: the rules know an inviter by it.
- `shared/proofs/family-tree-gate.mjs`: 41 checks green. `node --test`: 92. Smoke: all 7 apps.

**For the owner:** `data/parse-report.md` lists what the tools wouldn't decide: captions and
stories naming someone several people could be (Herbert Inggs fits 3), and WikiTree's near misses
in `data/wikitree-review.md`. Add a WikiTree link by hand in `data/wikitree.json`.

**For Session 4:** the person page reads `parents`, `spouses`, `children`, `refs`, `photos`,
`wikitree`; `stories/<id>.markdown` uses `photo:<id>` and `story:<id>` links. Decline is
one-way: a declined newcomer can't ask again without the owner (rules: an invite is created once).

### After Session 4 (Opus 5.5, desktop, 2026-10-10)

**Live: `1.0.0`, the MVP.** Everything on Session 4's list is built and deployed; the owner's
step (install, browse, let Dad in, then the email) is the one box left.

**Done:**

- `family-tree/kin.js`, the app's pure logic (CLAUDE.md rule 1's exception, as `rack-it/zargo.js`),
  with `kin.test.mjs` (11 tests, on the mock seed): the living rule, `layoutTree` (each card over
  the middle of its parents' or children's block, so no overlap; whole and half units),
  `markdownToHtml` (every real story renders with no Markdown left over; the 21-column register is
  128 cards), `wtDate` and `sameDate`, and `lineageMarkdown`.
- The app: four tabs (**Stories got its own tab**, my call by eye), a view stack over them (the
  phone's Back closes a person, a tree, a photo or a story; each tab keeps its scroll), the person
  page, the tree view, Photos, the story reader, Share as Markdown, the Family tab with Waiting,
  Invite a friend, removing a member and the owner's Suggestions. On the real data, locally: 2,331
  people listed in under a second, no errors.
- The launcher tile (lilac, between Bloc 11 and Photo Coach).
- Proofs: `family-tree-invites.mjs` 30 green, `family-tree-tree.mjs` 47 green,
  `family-tree-gate.mjs` 42 green (its "Photos coming next" check now counts the photos). `make
  verify`: 106 node tests, smoke green on all 7 apps. No rules change was needed: every write
  Session 4 makes was already allowed and tested in Session 3.
- No `frontend-design` skill in this session; the tree view and the photo treatment were built
  from DESIGN.md and checked by screenshot at 390×844.

**For the owner:**

- ⚠ **The data repo isn't committed.** `data/EMAIL-DRAFT.md` is revised (the app is live; offer to
  show Jon and let him in; editing is "next"), but a guard on this session refuses changes to
  any checkout but this repo's. Open a session in `family-tree/data` (or a terminal) to commit and
  push it, and change one sentence first: the WikiTree paragraph says "one of your WikiTree
  profiles (99 of them so far)", but the 99 links aren't all Jon's (he keeps 44 Inggs profiles).
  Say "a WikiTree profile (99 so far, many of them yours)".
- ⚠ **WikiTree's live read can't work from github.io.** Its API sends
  `Access-Control-Allow-Origin` only for wikitree.com's own pages (checked today, with no JSONP
  either), so every browser refuses the answer. The app asks once a session, then shows the link
  alone, as the spec's offline case. The link works; the dates beside Jon's don't appear. Fixing
  it needs either WikiTree allowing the origin (ask them; their apps live on apps.wikitree.com)
  or a proxy, which means server code (not in this repo's deal). Your call; nothing to do today.
- Re-import isn't needed: Session 4 reads the data Session 3 imported.

**For Session 5:** the research agents plan from its own opening questions. Where the email to Jon
stands decides whether his GEDCOM replaces the parse first.

### After Session 4b (Opus 5.5, desktop, 2026-10-11)

- **Shipped `1.1.0`**: the WikiTree copy (`wikitree/`), read from the owner's laptop and
  imported; WikiTree's dates beside Jon's where they add or differ; "WikiTree also names"; every
  date shown to members (Show details gone, owner's call mid-session); Share as Markdown with the
  copy. The live read from the phone is gone.
- **Waiting on the owner:** Import seed part 1, already rebuilt with 97 WikiTree entries. Until
  then the live app shows the WikiTree link alone, as before.
- **The data repo isn't committed.** A guard on sessions opened in this repo blocks changes to
  `family-tree/data` through git, so `wikitree-cache.json`, the rebuilt seed,
  `wikitree-review.md`, `parse-report.md` and Session 4's `EMAIL-DRAFT.md` (with its one-sentence
  fix: "a WikiTree profile (99 so far, many of them yours)") wait for a session opened there.
- **For the owner's review:** `data/wikitree-review.md` → "WikiTree and Jon disagree" (7). A
  parent linked to a different profile may be a wrong link: take it out of `wikitree.json` and
  re-run `--cache` and the seed.
- WikiTree's web pages sit behind a bot check (a 202 with an empty body to curl); the terms were
  read with headless Chromium. The API itself answers plain requests.

**For Session 5:** the living rule now matters only to research agents; `kin.js` `isLiving` is it.

### After Session 5 (Opus 5.5, desktop, 2026-10-11)

**Planned, no code.** The owner answered the sketch's four questions (all the recommended
answers, and every source, the sign-in and paid ones by hand) and one more: a relative's dates
prove death, which makes 1,231 of 2,331 people searchable today. Session 5 above holds the
answers and the design; Sessions 6 to 8 are specified in full. SPEC §6 and §8 say the same.

**For Session 6:** start on the laptop with "Read `family-tree/PLAN.md` and do Session 6". It
asks the owner for `root` (their own id in the tree) at the first run. Nobody living is briefed
until Session 7 ships consent. ⚠ The source list is the owner's wish; step 1's terms and
reachability check decides which an agent may use and which become lookups.

**Closed after the session (2026-10-11):** seed part 1 imported from the owner's Chrome (a
linked person shows On WikiTree); the email to Jon reworded (WikiTree facts are copied, never
biographies or photos); the data repo committed (`c4f9180`), by `git -C` on the owner's say-so.

### After Session 6 (Opus 5.5, laptop, 2026-10-11)

**Done:** the research pipeline end to end, and its first run. `kin.js` `isPresumedDead`,
`researchable`, `researchStatus`, `ownLine`, `ancestors`; `tools/gaps.mjs`, `tools/research.mjs`
(`check`, `pack`, `lookups`), `tools/research/AGENT.md` and `RUN.md`, tests on six new invented
mock people. `make verify`: 129 node tests, smoke green on 7 apps; the three Family Tree proofs
green (gate 42, tree 51, invites 30) with Playwright from the scratchpad. Live: `1.1.1`.

**The owner's calls mid-session:** the People list puts "?" names last; more agent sources
(three added, see the Terms box); one-tap lookup pages; and the living rule softened (Hard lines).
`root` is the owner's own record (`data/research/config.json`).

**Run 1** (`data/research/runs/2026-10-11.md`): 10 briefs, all the owner's direct ancestors. 10
findings, **6 claims, all from WikiTree (secondary)**, 0 rejected, 0 dropped, **48 lookups**
(FamilySearch 14, FreeREG 10, FreeBMD 5, the rest scattered). About 6 minutes; **746k tokens**
across the 10 agents, 64k to 86k each: the cost of a run of 10. ⚠ The free agent sources are thin
for 18th-century England and the Cape; the real answers sit in FamilySearch and FreeREG, by hand.

**Recounted** on today's data (2026-10-11): 1,006 dead, 302 presumed dead, 1,023 living (Session 5
counted 915 and 316; the rule is `isLiving`, unchanged, so the difference is the data since). 1,517
open briefs before run 1; with the softening, a living person's "parents" gap is briefed too.

**For the owner:**

- ⚠ **The data repo isn't committed**: `research/` (config, briefs, findings, runs, lookups.html)
  and `seed/family-tree-research.json`. Commit from a session opened in `family-tree/data`.
- Open `data/research/lookups.html` on the laptop for the hand searches.
- Agents flagged a likely error in Jon's data: Kenneth Stanley INGGS born 1887 to a 15-year-old
  mother; WikiTree has about 1916. In `runs/2026-10-11.md`.
- A free Trove API key would make Australian newspapers an agent source.

**For Session 7:** the pack is waiting (`seed.kind: "research"`, 10 findings). Findings carry
`why.status` `lineage` for a living person's parents; `pack` gives them scope `"family"`. Consent
from an Export overrides the owner's own line, so the consent sheet's None must reach
`export.json` before the next run.

2026-11-27 — In earlier entries, “the owner” means Kenny in personal attributions. The application role `owner` keeps its technical meaning.

2026-12-29 — The project moved to the pay-as-you-go plan, and server code is allowed only for Ken Jou Geld's connector (Kenny; `shared/KIT-PLAN.md`, Decisions). Earlier entries here that give "no server code" or "no paid plan" as a reason (the refresh with no schedule, the one-off seed, the Import as the seed) were true when written, and their conclusions stand: this app stays static. The whole database, this app's included, is now backed up every Sunday and each copy is kept eight weeks.
