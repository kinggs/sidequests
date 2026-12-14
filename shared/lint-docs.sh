#!/usr/bin/env bash
# `make lint-docs`: keep the files an agent reads up front lean, and the history
# files honest. Driven by one table, lean-docs.budget at the repo root. Five checks:
#
#   budget    each listed file exists; over its max bytes it WARNs, over 1.5 times
#             its max it FAILs (ruled 2026-12-14: a hard cap made restoring one
#             missing fact mean trimming another)
#   ratchet   no max is higher than the same row's max at the base commit
#   pairing   a row's record (a plan's history file) exists, and the plan names
#             it in its first 15 lines (the Status line), by its repo path or
#             relative to the plan's folder (rack-it/V3-PLAN.md says V3-HISTORY.md)
#   dead ref  every repo-relative .md path (one with a folder: rack-it/SPEC.md,
#             shared/KIT.md) named in AGENTS.md and each listed file exists
#   records   no line deleted or changed in a record named in the table
#
# The base is `git merge-base HEAD origin/main` (local refs, no fetch), and the
# comparison is with the working tree, so uncommitted changes count.
#
# Environment:
#   ALLOW_BUDGET_RAISE=1   pass a deliberately raised max (Kenny's call); said aloud
#   ALLOW_ARCHIVE_EDIT=1   pass a typo fix in a record; said aloud
#   LINT_DOCS_BASE=<ref>   compare against another commit (for proving the
#                          ratchet and record checks before a table is on main)
#
# No network, well under a second, never a CI or required check (AGENTS.md rule 5).
# A check that cannot run FAILs, never skips. Exit 0 clean or with warnings only,
# 1 on any failure. The repair for every failure and warning is the lean-docs
# skill; each message names it, because a skill is not reliably invoked unasked.

set -uo pipefail

REPO=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)
cd "$REPO" || exit 2

TABLE=lean-docs.budget
# shellcheck disable=SC2016  # the backticks are literal text in the message
SKILL='follow the `lean-docs` skill (.claude/skills/lean-docs/SKILL.md)'
fails=0
warns=0
warn() { printf '  WARNING  lint-docs: %s; %s\n' "$1" "$SKILL" >&2; warns=$((warns + 1)); }
fail() { printf '  FAIL     lint-docs: %s; %s\n' "$1" "$SKILL" >&2; fails=$((fails + 1)); }
note() { printf '  note     lint-docs: %s\n' "$1" >&2; }
die()  { printf '  FAIL     lint-docs: %s\n' "$1" >&2; exit 1; }

command -v git >/dev/null 2>&1 || die 'git not found, so the ratchet and record checks cannot run'
[[ -f $TABLE ]] || die "$TABLE is missing. Run: git restore $TABLE"
if [[ -n ${LINT_DOCS_BASE:-} ]]; then
  base=$(git rev-parse --verify --quiet "$LINT_DOCS_BASE^{commit}") || die "LINT_DOCS_BASE=$LINT_DOCS_BASE is not a commit"
  note "comparing against LINT_DOCS_BASE=$LINT_DOCS_BASE, not the merge-base with origin/main"
else
  base=$(git merge-base HEAD origin/main 2>/dev/null) ||
    die 'no merge-base with origin/main (local refs). Run: git fetch origin, or set LINT_DOCS_BASE=<ref>'
fi

# ---- the table ---------------------------------------------------------------
# <path> <max-bytes> [<record-path>]     a file read up front
# elsewhere <file> <path.md>             a path in <file> that names another repo
files=()
records=()
declare -A max=() record=() elsewhere=()
while IFS= read -r line || [[ -n $line ]]; do
  read -r a b c _ <<<"${line%%#*}"
  [[ -n ${a:-} ]] || continue
  if [[ $a == elsewhere ]]; then
    [[ -n ${b:-} && -n ${c:-} ]] || { fail "$TABLE: an elsewhere row needs a file and a path: '$line'"; continue; }
    elsewhere["$b $c"]=unused
  elif [[ ${b:-} =~ ^[0-9]+$ ]]; then
    files+=("$a"); max[$a]=$b; record[$a]=${c:-}
    [[ -z ${c:-} ]] || records+=("$c")
  else
    fail "$TABLE: cannot read the row '$line' (want: <path> <max-bytes> [<record-path>])"
  fi
done <"$TABLE"
(( ${#files[@]} > 0 )) || die "$TABLE lists no files: the table is broken. Run: git restore $TABLE"

declare -A base_max=()
have_base_table=0
if base_table=$(git show "$base:$TABLE" 2>/dev/null); then
  have_base_table=1
  while IFS= read -r line; do
    read -r a b _ <<<"${line%%#*}"
    [[ -n ${a:-} && $a != elsewhere && ${b:-} =~ ^[0-9]+$ ]] && base_max[$a]=$b
  done <<<"$base_table"
fi

# ---- budget, ratchet, pairing --------------------------------------------------
for f in "${files[@]}"; do
  if [[ ! -f $f ]]; then
    fail "$f is listed in $TABLE and does not exist. Restore it, or remove its row if it was retired"
    continue
  fi
  size=$(wc -c <"$f")
  # 1.5 times the max, in integers: size * 2 > max * 3.
  if (( size * 2 > max[$f] * 3 )); then
    fail "$f is $size bytes, over 1.5 times its budget of ${max[$f]}. Move shipped sessions, reasoning and superseded text to its history; do not raise the budget without Kenny"
  elif (( size > max[$f] )); then
    warn "$f is $size bytes, over its budget of ${max[$f]} by $(( size - max[$f] )) (it fails over 1.5 times). Move shipped sessions, reasoning and superseded text to its history soon"
  fi
  if [[ -n ${base_max[$f]:-} ]] && (( max[$f] > base_max[$f] )); then
    if [[ ${ALLOW_BUDGET_RAISE:-0} == 1 ]]; then
      note "ALLOW_BUDGET_RAISE=1: the budget of $f rises from ${base_max[$f]} to ${max[$f]} bytes. Say so in the commit message"
    else
      fail "$TABLE raises the budget of $f from ${base_max[$f]} to ${max[$f]} bytes. Put the max back and move text to the history; a raise Kenny has ruled runs with ALLOW_BUDGET_RAISE=1"
    fi
  fi
  r=${record[$f]}
  [[ -n $r ]] || continue
  dir=$(dirname "$f")
  rel=$r
  [[ $dir == . || $r != "$dir"/* ]] || rel=${r#"$dir"/}
  if [[ ! -f $r ]]; then
    fail "$f is paired with the history $r, which does not exist. Create it with the history header, or correct the row in $TABLE"
  elif ! head -n 15 "$f" | grep -qF -e "$r" -e "$rel"; then
    fail "$f does not name its history $r in its first 15 lines. Put the path back on the Status line"
  fi
done

# ---- dead references -----------------------------------------------------------
# A path counts when it has a folder, stands alone (after a space, a backtick, a
# bracket, a parenthesis or a quote, or at the start of a line) and is read from
# the repo root: rack-it/SPEC.md, shared/KIT.md, .claude/skills/x/SKILL.md. One
# inside a longer path or a URL (~/source/…, github.com/…/docs/X.md, ../x.md)
# names another place and is not read as this repo's. A bare name (SPEC.md) is
# relative to whatever it sits beside, so it is not checked.
refs_checked=0
mapfile -t ref_files < <(printf '%s\n' AGENTS.md "${files[@]}" | sort -u)
for f in "${ref_files[@]}"; do
  [[ -f $f ]] || continue
  while IFS= read -r p; do
    [[ -n $p ]] || continue
    refs_checked=$((refs_checked + 1))
    if [[ -n ${elsewhere["$f $p"]:-} ]]; then
      elsewhere["$f $p"]=used
      [[ ! -e $p ]] || fail "$TABLE says $p in $f names another repo, yet it exists here. Remove that elsewhere row"
    elif [[ ! -e $p ]]; then
      fail "$f names $p, which does not exist. Point it at where the text went (the history, if it moved), or remove the reference"
    fi
  done < <(grep -oE "(^|[][[:space:]\`(\"'])\.?[A-Za-z0-9_-]+(/[A-Za-z0-9_.-]+)*/[A-Za-z0-9_.-]+\.md" "$f" |
             sed -E "s/^[][[:space:]\`(\"']//" | sort -u)
done
for k in "${!elsewhere[@]}"; do
  [[ ${elsewhere[$k]} == used ]] || fail "$TABLE has an elsewhere row that no longer matches anything: '$k'. Remove it"
done

# ---- records only grow -----------------------------------------------------------
# Only lines that existed at the base are protected: a record new since the base
# has nothing to protect yet.
shrunk=
if (( ${#records[@]} > 0 )); then
  changed=$(git diff --no-renames --numstat "$base" -- "${records[@]}") || die "git diff against $base failed"
  shrunk=$(awk -F'\t' 'NF >= 3 && $2 != "0" { printf "%s (%s line(s) deleted or changed) ", $3, $2 }' <<<"$changed")
  shrunk=${shrunk% }
fi
if [[ -n $shrunk ]]; then
  if [[ ${ALLOW_ARCHIVE_EDIT:-0} == 1 ]]; then
    note "ALLOW_ARCHIVE_EDIT=1: existing lines changed in a history file: $shrunk. Say so in the commit message"
  else
    fail "history files are append-only and existing lines changed: $shrunk. Restore them (git restore --source=$(git rev-parse --short "$base") <file>) and append a dated note instead; a typo fix runs with ALLOW_ARCHIVE_EDIT=1"
  fi
fi

(( fails == 0 )) || exit 1
if (( have_base_table )); then ratchet='no budget raised'; else ratchet='no table at the base, so no ratchet to compare'; fi
if (( warns )); then within="$warns of ${#files[@]} files over budget with a warning"; else within="${#files[@]} files within budget"; fi
printf '  ok       lint-docs: %s (%s), %d .md references resolve, %d history file(s) only grew (base %s)\n' \
  "$within" "$ratchet" "$refs_checked" "${#records[@]}" "$(git rev-parse --short "$base")"
