# The gate: the node tests, then every app opened in a headless browser (shared/smoke.mjs).
# Smoke exits 2 when there is no Playwright; that is reported as a skip, not a failure.
# Pocket Editor's engine is Python, run by uv (which fetches Pillow and numpy itself); no uv, no run.
# SKIP=pocket-editor leaves that part out, said aloud: for when another session is building in
# that folder and a build here would write into its work.
# (Pocket Instruments' tests ran here until 2026-11-26, when it left for its own repository:
# GRADUATING.md.)
# Last, every shared/proofs/rack-it-*.mjs, one line of verdict each; exit 2 (no Playwright) is a
# skip. rack-it-same-match compares against OLD, by default origin/main: the build that is live.
# Only it gets OLD: rack-it-one-admin's old-build mode checks household-era reads the open rule
# retired, and fails 4 checks against any build since.
# SKIP=rack-it-proofs leaves them out.
# Before them, the Connect proofs (CONNECT_PROOFS: a scan, the two kinds of QR link, joining
# Sessions Loyalty), added 2026-12-08: a change to shared/connect.js could break a link or the
# poster while the smoke test, which only catches page errors, still passed. SKIP=connect-proofs
# leaves them out. The other proofs in shared/proofs/ still run by hand (its README).
#
# Two speeds (2026-12-01). `make check` is the everyday one, seconds: the node tests, then the
# smoke test for only the apps that differ from origin/main (every app if shared/ changed, none
# if no app did). `make verify` is the full gate, over ten minutes with Playwright: run it when
# shared/, the rules or Rack It changed, not after every edit.
#
# Both gates start with lint-docs (2026-12-14, the lean-docs pilot): AGENTS.md and the Rack It
# plan had grown until a session spent its first minutes reading reasoning and finished
# sessions. shared/lint-docs.sh holds them to the byte budgets in lean-docs.budget (a max only
# goes down), checks the plan names its history file, that no .md path is dead and that history
# files only grow. Under a second, no network, never CI (rule 5). Every failure names the
# repair: the lean-docs skill. SKIP=lint-docs leaves it out.
SKIP ?=
OLD ?= origin/main
CONNECT_PROOFS = connect-scan join-link loyalty-join
.PHONY: help check verify-and-fix verify status lint-docs deploy-connector
help:
	@echo "make check    the node tests, and the smoke test for the apps you changed (seconds)"
	@echo "make verify   the full gate: every app, the Connect proofs and every Rack It proof (over ten minutes)"
	@echo "              SKIP=pocket-editor  SKIP=connect-proofs  SKIP=rack-it-proofs  SKIP=lint-docs  leave a part out"
	@echo "make status   each app's version, its cache name, and whether they match"
	@echo "make lint-docs  the docs check, first in both gates (under a second): byte budgets in"
	@echo "              lean-docs.budget, the plan names its history, no dead .md paths, histories only grow"
	@echo "make deploy-connector  Ken Jou Geld's two functions: their tests, then their deploy, as you (firebase login)"
	@echo "              ONLY=myMoney  or  ONLY=myMoneyIngest  deploys one of them"

check: lint-docs
	@node --test --test-reporter=dot
	@# Which apps: APP=<id> if given; else what differs from origin/main; else, when nothing
	@# differs (already pushed, or a fresh clone), what the last commit touched. A pass that
	@# opened no page must say so in capitals: that was the old gate's trap.
	@apps="$(APP)"; \
	[ -n "$$apps" ] || apps=$$( { git diff --name-only origin/main 2>/dev/null; git ls-files --others --exclude-standard; } | cut -d/ -f1 | sort -u ); \
	[ -n "$$apps" ] || { apps=$$(git diff --name-only HEAD~1 HEAD 2>/dev/null | cut -d/ -f1 | sort -u); [ -n "$$apps" ] && echo "Nothing differs from origin/main: checking what the last commit touched."; }; \
	if echo "$$apps" | grep -qx shared; then set --; echo "shared/ changed: smoke test for every app."; \
	else set -- $$(for a in $$apps; do [ "$$a" != _template ] && [ -f "$$a/index.html" ] && echo "$$a"; done); \
	  if [ $$# -eq 0 ]; then echo "NO PAGE OPENED: no app changed. To test one anyway: make check APP=<app-id>"; exit 0; fi; \
	  echo "Smoke test for: $$*"; fi; \
	node shared/smoke.mjs "$$@"; s=$$?; [ $$s -eq 2 ] && echo "Smoke test skipped: no Playwright." && exit 0; exit $$s

# The name Kenny's other repositories use for the everyday loop. Nothing here is auto-fixed.
verify-and-fix: check

# Ken Jou Geld's connector, the repo's only server code (AGENTS.md rule 1). It is deployed from the
# laptop under the maintainer's own login, not by CI: a CI deployer would need a key with broad
# deploy rights kept in GitHub, a bigger risk than the one it removes (2026-12-29). It deploys what is
# in this checkout, so it refuses one that isn't committed. It carries copies of engine.js and RITUAL.md, which `npm test` makes again.
# Both functions go, the connector and the email feed's way in; each needs its own secret to exist first.
FIREBASE = mise x npm:firebase-tools@15.38.0 -- firebase --project kennys-sidequests --non-interactive
CONNECTOR = ken-jou-geld/functions
deploy-connector:
	@if [ -n "$$(git status --porcelain -- $(CONNECTOR) ken-jou-geld/engine.js ken-jou-geld/RITUAL.md firebase.json)" ]; then echo "Not deployed: commit the connector's changes first."; exit 1; fi
	cp ken-jou-geld/engine.js $(CONNECTOR)/engine.js
	cp ken-jou-geld/RITUAL.md $(CONNECTOR)/ritual.md
	cd $(CONNECTOR) && mise x node@22 java@temurin-21 -- npm ci --no-audit --no-fund
	cd $(CONNECTOR) && mise x node@22 java@temurin-21 -- npm test
	$(FIREBASE) deploy --only functions:my-money$(if $(ONLY),:$(ONLY))

lint-docs:
	@if [ -n "$(filter lint-docs,$(SKIP))" ]; then echo "Lean-docs check skipped: SKIP."; else bash shared/lint-docs.sh; fi

status:
	@printf '%-18s %-9s %-28s %s\n' app version cache match; \
	for d in */; do a=$${d%/}; [ "$$a" = _template ] && continue; [ -f "$$a/index.html" ] && [ -f "$$a/sw.js" ] || continue; \
	  v=$$(grep -m1 -o 'APP_VERSION = "[0-9.]*"' "$$a/index.html" | cut -d'"' -f2); \
	  c=$$(grep -m1 -o 'CACHE = "[^"]*"' "$$a/sw.js" | cut -d'"' -f2); \
	  if [ "$$c" = "$$a-v$$v" ]; then m=ok; else m=MISMATCH; fi; \
	  printf '%-18s %-9s %-28s %s\n' "$$a" "$$v" "$$c" "$$m"; done

verify: lint-docs
	node --test
	@if [ -n "$(filter pocket-editor,$(SKIP))" ]; then echo "Pocket Editor tests skipped: SKIP."; elif command -v uv >/dev/null; then uv run -q pocket-editor/test_engine.py; else echo "Pocket Editor tests skipped: no uv."; fi
	@node shared/smoke.mjs; s=$$?; [ $$s -eq 2 ] && echo "Smoke test skipped: no Playwright." && exit 0; exit $$s
	@if [ -n "$(filter connect-proofs,$(SKIP))" ]; then echo "Connect proofs skipped: SKIP."; exit 0; fi; \
	fail=0; for n in $(CONNECT_PROOFS); do \
	  out=$$(OLD= node shared/proofs/$$n.mjs 2>&1); s=$$?; \
	  if [ $$s -eq 2 ]; then echo "$$n skipped: $$(echo "$$out" | tail -1)"; \
	  elif [ $$s -eq 0 ]; then echo "$$n: $$(echo "$$out" | tail -1)"; \
	  else echo "$$out" | tail -30; echo "$$n FAILED (exit $$s)"; fail=1; fi; \
	done; exit $$fail
	@if [ -n "$(filter rack-it-proofs,$(SKIP))" ]; then echo "Rack It proofs skipped: SKIP."; exit 0; fi; \
	fail=0; for p in shared/proofs/rack-it-*.mjs; do \
	  n=$$(basename $$p .mjs); \
	  if [ $$n = rack-it-same-match ]; then out=$$(OLD=$(OLD) node $$p 2>&1); else out=$$(OLD= node $$p 2>&1); fi; s=$$?; \
	  if [ $$s -eq 2 ]; then echo "$$n skipped: $$(echo "$$out" | tail -1)"; \
	  elif [ $$s -eq 0 ]; then echo "$$n: $$(echo "$$out" | tail -1)"; \
	  else echo "$$out" | tail -30; echo "$$n FAILED (exit $$s)"; fail=1; fi; \
	done; exit $$fail
