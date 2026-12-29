# Ken Jou Geld — history

Historical. Where this file disagrees with the code, `SPEC.md` or the plan, they win; append a
dated note here. Append-only: shipped sessions and their handover notes are added at the end.

## 2026-12-29 — The design session

Kenny and Claude, on the laptop. No app code. Output: `SPEC.md`, `PLAN.md`, this record, and a
Claude Design canvas of the loop and first screens with invented figures (private; Kenny has
the link). Tags below: **V** read on an official page that day, **R** reported by a third
party, **G** a guess.

### What the first real statement showed (counts and patterns only)

Kenny downloaded one FNB cheque account as CSV and as OFX. The files were read from a scratch
folder outside the repository and nothing from them is here beyond these patterns.

- Both files held the same 324 lines, about two months, in the same order, newest first. Two
  descriptions differed between them only in whitespace, so the line id collapses whitespace.
- CSV: a short header (name, account, balance), then date, amount, running balance,
  description. The balance chain held on every line: no breaks.
- OFX: SGML 1.02, Windows-1252, type, date posted, amount, a 32-character id, memo, and one
  closing balance for the file. No balance per line.
- The ids were unique and could not be reproduced by hashing obvious fields. Whether they
  repeat across downloads is **untested**; that is why the id never depends on them.
- Four pairs of lines were identical in date, amount and description (one merchant, small
  amounts). The running balance tells them apart; so does counting them (`n`).
- 85% of lines were card purchases: merchant (20 characters, cut short), masked card, day and
  month bought. Posting lagged the purchase by 2 days (54%), 3 (38%), or up to 6.
- 160 distinct descriptions after normalising; 25 of them made half of all lines; 98 card
  merchants appeared once. Many small merchants sit behind card-machine prefixes (`YOCO *`,
  `IK *`), and a debit order's reference can change month to month while its name does not, so
  rules match on "starts with", not "is".
- Simulating "one rule per merchant, made the first time it is seen": after a month, 65% of
  lines came from a merchant already seen, leaving about 2.5 first-time lines a day (0 to 8).
- One merchant's description could not say which of two services a line was for; its emailed
  receipt can. That is the clearest case for linking email to lines.
- Payments to another of the person's own accounts show only as outflows. That account's
  spending is invisible here, which is why the credit card is the second account (Session 6).

### Decisions and why

The table is `SPEC.md` §12. The reasons:

- **Flat lines, not double entry.** The brief already described raw rows with a layer on top,
  and double entry is harder to talk through by voice. Actual Budget and YNAB are flat;
  Beancount, hledger and Firefly III are double entry.
- **Tags and lenses.** Kenny has built finance tools before and saw categories against tags
  debated for months; he does not believe one system is good enough and wants to try several.
  One mechanism (a lens is a list of tags that exclude each other) makes a new system a change
  to one record and no item. `expected` and `surprise` became two tags in a lens.
- **Three learning loops** (`SPEC.md` §8). Kenny: critical. The first canvas showed only "make
  that a rule". The loop for Claude's notes and the loop for Kenny's own strategy, which he
  expects to change, had no visible place; now each has a home, a moment and a measure.
- **Flows and states are separate facts; nothing is invented to fit.** Kenny has seen an email
  say one thing and a statement another. Three camps were found. Plain-text accounting treats
  a balance as a checked fact and an error when the sum disagrees
  ([Beancount](https://beancount.github.io/docs/balance_assertions_in_beancount/), V), with a
  `pad` entry generated to force agreement. Budgeting apps reconcile by creating an adjustment
  entry ([YNAB](https://support.ynab.com/en_us/balance-adjustments-a-guide-rko4OwILs.md),
  [Actual](https://actualbudget.org/docs/accounts/reconciliation), R). Aggregators treat a
  balance as a snapshot with an age ([Plaid](https://plaid.com/docs/balance/troubleshooting), R).
  The spec takes the first and third and refuses the second: an invented line would break
  "raw is what the bank said".
- **Server code stays here.** The security rules and the shared kit live in this repo, so a
  graduate would still depend on it for both. The function reverses "no paid plan and no server
  code" (2026-10-01) for this app only; `AGENTS.md` records it when the function lands.
- **A token per person.** Claude accepts a static header on a custom connector (V,
  [docs](https://claude.com/docs/connectors/custom/add-unlisted.md)). Hand-rolling an OAuth
  server for one person adds risk and stops nothing the token does not. Cost per use: none. The
  larger risk is the function itself: the Admin SDK bypasses the rules, so scoping is all code.
- **Gmail by a script in the person's own account.** Reading mail bodies needs a restricted
  scope; an app in Testing loses its grant every 7 days and a personal account cannot be
  Internal (V, [Google](https://support.google.com/cloud/answer/15549945)). A script in the
  account avoids a stored mailbox token and verification, and suits two or three people. Its
  risks: it is authorised for the whole mailbox, and it fails quietly, hence the heartbeat.
- **Facts, a snippet and a link for email.** The body stays in Gmail: less at rest.
- **CSV daily.** It carries the running balance, which proves completeness.

### Research: the connector, visuals and voice

- Custom connectors: added on web or desktop, Streamable HTTP, public HTTPS. Sign-in may be
  none, OAuth, a pre-registered client, or a static header (V, link above).
- Limits: about 150,000 characters a result, 240 seconds a call (V,
  [building](https://claude.com/docs/connectors/building/index.md)).
- Connectors work on the phone and in voice mode (V,
  [voice](https://support.claude.com/en/articles/11101966-use-voice-mode)); custom ones in
  voice are not named (G: they do). Tools start at "needs approval"; set trusted ones to always.
- Inline cards from a connector (MCP Apps, `ui://`): documented for web, desktop and phone, but
  one help page also says they are not on mobile yet (V, conflicting:
  [this](https://claude.com/docs/connectors/interactive.md) against
  [this](https://support.claude.com/en/articles/13454812-use-interactive-connectors-in-claude)).
  Claude's own drawn visuals do not render on the phone apps (V,
  [visuals](https://support.claude.com/en/articles/13979539-custom-visuals-in-chat-and-cowork)).
  Hence: text first, one card tried on the real phone, Today as the fallback.
- Tool design: few tools at the level of the work, read apart from write, readable names over
  ids, plain text plus structured content (V,
  [Anthropic](https://www.anthropic.com/engineering/writing-tools-for-agents)).

### Research: Firebase

- A 2nd gen HTTP function is a Cloud Run service; the function URL is enough, no Hosting (V).
- At one session a day the free allowances leave about a hundredfold headroom; expect $0, under
  $0.50 a month. Likeliest costs: container images without a cleanup policy, more than six
  secret versions (V, [Cloud Run pricing](https://cloud.google.com/run/pricing),
  [Firestore quotas](https://firebase.google.com/docs/firestore/quotas)). A budget alerts and
  does not cap.
- Google runs a managed Firestore MCP server with raw document access as the signed-in Google
  identity (V, [docs](https://docs.cloud.google.com/firestore/native/docs/use-firestore-mcp)).
  Not used: it reaches the whole project and has no tools at the level of this work.
- Unverified until built: streaming on `onRequest` (sidestepped by JSON responses), cold start,
  the exact deploy roles, whether the project is already on the paid plan.

### Prior art

- Connectors for finance backends: Actual Budget (community servers such as
  [actual-mcp](https://github.com/giorgiobrullo/actual-mcp), with dozens of tools, R) and
  Firefly III ([server](https://github.com/horsfallnathan/firefly-iii-mcp-server), a mode with
  a few meta-tools). Both wrap an API; this app builds a few tools around the session.
- Email to transactions: [dwata](https://github.com/brainless/dwata) has a model build an
  extraction template per sender, which is where rules per sender came from; LedgeIt runs rules
  first and a model when unsure (R). Nobody publishes accuracy, so the trial measures it on
  Kenny's own mailbox.
- Gmail's `category:purchases` search and schema.org order markup may separate much of the
  financial mail cheaply (V that they exist; G that they are enough).

### Private storage: was Family Tree's enough?

No. Family Tree shares one tree among approved members and the admin writes it. This app needs
a corner per person that nobody else reaches, the admin included. The nearest thing already
here is `/profiles/{uid}/{sub}/{doc}` ("yours alone"); the new block follows it, adds
write-once raw collections, and takes the app out of the generic owner rule. What Family Tree
does teach: keep real data out of git by keeping it somewhere git cannot reach.

## Dated notes

(none yet)

**2026-12-29, later in the same session.** After the first push Kenny gave an example the
system must allow without new code: one morning, "separate my spending from my wife's", learned
over time, where weekday daytime spending is probably one person's and weekends are shared. It
showed three gaps, now in `SPEC.md` §4, §5 and §9. Rules could not see which card was used.
There was no way for Claude to label widely without either a rule or Kenny's word, so a tag can
now be a **guess**: the weakest provenance, shown as unsure, replaced by any rule or decision.
And Claude had `find` but nothing to count and total with, so `summarise` was added. Lenses
start on trial so an experiment never turns into questions in the queue until it is kept.

**2026-12-29, the fourth loop.** Kenny, after the example above: when a morning shows that the
data model or a feed is missing something, that should start a Claude Code session to improve
the tool itself, and the loops must be talked about and drawn everywhere, because the app "is
fundamentally a learning engine for all of us". So `SPEC.md` §8 now has four loops, not three
(the "three learning loops" in the entry above is superseded): rules, Claude's notes, Kenny's
strategy, and the tool. A gap is written in general words so it can enter this public repo
unchanged, and starting the build stays Kenny's act.
