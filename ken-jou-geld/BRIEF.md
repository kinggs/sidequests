# Ken Jou Geld — Side Quest Brief

Dec 29, 2026 · Kenny Inggs

> **How to start a session:** "Read `ken-jou-geld/BRIEF.md` and start." Session 1 is design only: it ends with a spec and a plan in this folder, not an app.

Ken Jou Geld ("know your money", with Kenny's name sitting in it) is a new side quest: a personal finance tool, for Kenny first. App id and folder: `ken-jou-geld`. Use the `/sidequest` skill when it is time to scaffold, and follow `AGENTS.md` (one `index.html`, no build step, the shared kit, `shared/DESIGN.md`, a spec for the app, and a plan since this will span several sessions).

Two things here go beyond what `AGENTS.md` allows today, both Kenny's call on 2026-12-29 and both for the design session to work through and write back into `AGENTS.md` if adopted:

- **Server code and the paid plan.** `AGENTS.md` records "no paid plan and no server code" (2026-10-01). For this quest Kenny is open to a backend, as long as it stays within Firebase and is reasonably cheap.
- **A private app.** Every app is open to anyone signed in unless it has its own block in the rules. This one needs its own block: each person reaches only their own data.

**Do not build the app yet.** This session is design work. I want us to reach a validated design as quickly as possible: you research the uncertain parts, interview me, test the ideas against one real statement file, and write the spec. Stop for my approval before building anything beyond throwaway prototypes.

## What I'm after

Every morning I want a short session with Claude (often by voice, on my phone) where we go through my money: what happened since yesterday, what's coming up, and anything that needs a decision from me. Everything else exists to make that session fast and good.

The foundation is a structured database of my raw transactions. The conversation is only as good as the data under it, so the data comes first.

## The pieces

### 1. Feeds

Two sources, both landing in one store:

- **Bank statements.** I'm happy to download a statement from my banking app each day and upload it. Daily statements will overlap, so ingestion must be idempotent: the same transaction uploaded twice is stored once. Ask me which bank and which export formats I can get before choosing a parser.
- **Gmail, read-only.** Pick out financial emails: bills due, payment confirmations, receipts, renewals. Read-only access, nothing else. Some emails arrive long after the event (a booking platform emailing a month later), so items can be old and still new to us. Where possible, link an email to the transaction it relates to.

### 2. The store

- Raw transactions are immutable. Tags, categories, notes and review status sit in a layer on top and never overwrite the raw record.
- Every item (transaction or email) has a review status, so there is always a clear queue of unreviewed things.
- Keep provenance: which upload or email an item came from, and whether a tag came from a rule or from me.

### 3. Privacy

This repo is public, and this is my real financial data. Hard rules:

- The app requires sign-in. Only me for now; maybe one or two other people later, each seeing only their own data.
- All data is keyed to the signed-in user, with Firebase security rules that enforce it. Write the rules and test them (including a second test user who must be denied) before any real data is stored.
- No financial data, statement files, email content or secrets are ever committed to git. That includes sample and test data derived from my real statements.

The side quests already have private, per-person storage that other apps use (Family Tree is members only, and keeps its family data in a gitignored clone of a private repository). Look at how it works, tell me whether it is good enough for this, and propose improvements if not.

### 4. Rules engine

I want as much processing as possible to be predictable and automated, so that the AI is not re-doing the same thinking every morning.

- Rules are data, not code: a small record such as "merchant matches X, on a Friday, add tag Y".
- A simple deterministic engine runs rules on every new item as it arrives, and can be re-run over history when a rule is added or changed.
- A manual decision by me always beats a rule.
- Rules only ever write to the annotation layer.

### 5. Knowledge base

A set of markdown documents describing how I think about my money: philosophy, what matters to me, how I want things treated. The morning session loads these (all of them, or selectively, possibly as a skill) so Claude starts each day already knowing my approach.

These are personal, so work out where they should live given the public repo. I expect private storage, not git.

### 6. The morning ritual

It should feel like a ritual, and like clearing an inbox:

1. Rules run first and deal with everything obvious.
2. Claude walks me through what is left in the queue, with very few questions, interview style: "expected or a surprise?", "this tag or that one?".
3. At the end we capture learnings in two places. Anything I tagged by hand: can it become a rule? Anything I said about how I think about money: does it belong in the knowledge base?

I want to do this conversationally. If that turns out not to be possible for some step, I'm happy to tap buttons in the app instead, so the app should have a simple queue view regardless.

### 7. Agent interface and visuals

Claude needs a way to read the queue and write back tags, rules and knowledge updates during a chat. I also really want small visuals that appear inside the chat: yesterday's transactions, what we expect by the end of the week, a tiny graph. Something I can take in at a glance.

I don't know what is actually possible here, and I don't want you to assume. Investigate and report back:

- How can Claude in a chat session (including voice on mobile) read and write this data? A remote MCP connector is my guess. That needs a backend, and we don't have a server today (GitHub Pages is static, no build step). I'm open to adding one as long as it stays within the Firebase suite and is reasonably cheap, for example Cloud Functions. I think the `kennys-sidequests` project is already on the pay-as-you-go plan; confirm that, and if it isn't, I'm happy to move to it. Tell me which Firebase products you'd use, a rough monthly cost at my usage (one person, one session a day), and how it gets deployed alongside the existing push-to-main flow. Check current pricing; don't rely on memory.
- Can a connector return visuals that render inline in the chat? If so, how, and on which Claude surfaces?
- How should Gmail read-only access work: OAuth in the web app, Claude's own Gmail connector during the session, or something else? Compare them on privacy, effort and reliability.

Fallback for the visuals if inline is not feasible: a glance page on the site that I open on my phone.

## How I want this session to run

1. **Read the repo first**: conventions, the shared kit, the existing private storage, and how other quests use Firebase.
2. **Research the open questions** in sections 3 and 7. For each, give me the options, what you verified versus what you are guessing, and a recommendation.
3. **Interview me.** Short questions, a few at a time, A-or-B style where you can. Show me one or two concrete examples or ideas when asking, so I am reacting to something real.
4. **Validate with real data.** Ask me to upload one statement file. Parse it, then show me: the proposed transaction schema with a sample of my parsed rows, how dedup would work, two or three example rules derived from patterns actually in the file, and a mock of what tomorrow morning's session would look like on that data. Keep the file out of git.
5. **Write the spec and the plan** (`SPEC.md` and `PLAN.md` in this folder), with the build split into small phases where the first phase is useful by itself (I suggest: statement upload, the store, security rules, and the queue view). Then stop and wait for my go-ahead.

## Out of scope for now

- Direct bank API integrations
- Sending email, or any Gmail access beyond read-only
- Moving money or making payments
- Budgeting and forecasting features beyond "what do we expect this week"
- Sharing data between people
