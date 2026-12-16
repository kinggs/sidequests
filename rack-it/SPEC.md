# Rack It — spec

A phone-first scorer for five cue games — three nine-ball, two 8-ball — between any two
players, with one rating across all of them (**Zargo**) and handicaps that keep a mismatched
pair close, and one solo drill (**Spot 9**, §2.5) tracked over time. Matches sync to the cloud,
so any invited phone can score, resume or watch.
Invite-only: members sign in with Google. Anyone else who signs in gets My QR and Friends (§8.1).

This spec is the app as it is (2.36.0). The rating's reasoning is in [`ZARGO.md`](ZARGO.md); the
build sessions and their handovers are in [`V3-HISTORY.md`](V3-HISTORY.md); the look (dark system v2)
is in [`design/DESIGN.md`](design/DESIGN.md).

**Files.** `index.html` (the page), its `rack-it.css` and the modules it loads (`core.js`, `app.js`,
`setup.js`, `live.js`, `history.js`, `drill.js`, `tour.js`: the map is in [`V3-PLAN.md`](V3-PLAN.md)), `zargo.js` (the rating engine, pure), `zargo.test.mjs` (its
tests: `node --test` from the repo root), `bracket.js` and `bracket.test.mjs` (tournament brackets,
pure and tested: §5.1, [`TOURNAMENT.md`](TOURNAMENT.md) §4), `sw.js`, `manifest.json`, icons. The shared look,
tokens and the Space Grotesk fonts (self-hosted so they work with no signal) come from
`shared/theme.css` and `shared/fonts/`; `rack-it.css` keeps only Rack It's own parts. `design/`
is reference only.

---

## 1. Concepts

| Concept | Definition |
|---|---|
| **Player** | Anyone `shared/people.js` can name: a household person, a friend (an account, by QR) or a guest (a typed name). Rack It adds their numbers. |
| **Zargo** | One rating per player: odds on a rack. 100 apart, the stronger player expects to win two racks for every one. Starts at 500. |
| **Robustness** | How many racks' worth of evidence sits behind a Zargo. Under 30 the rating is **provisional**. |
| **Starter rating** | Where a player's Zargo begins before any match: 500, an estimate, or an override. |
| **Match** | One sitting between two players in one game: one or more racks, a length, a handicap, a result. |
| **Group** | 8-ball only: a player's set of seven, **solids** (1–7) or **stripes** (9–15). A rules word: since 2.4.0 the app doesn't track which is whose. |
| **Rack** | One game on the table. What it records depends on the game (§2). |
| **Handicap** | **Off**, **Scoring** (point quotas) or **Racks** (a race chart). Never enters the rating. |
| **Drill** | One player practising alone, scored by the run and tracked over time (2.27.0). Spot 9 is the first. A drill never moves a rating. |
| **Run** | One go at a drill: in Spot 9, balls 1 to 9 off the spot until a miss, scored 0 to 9. |

Words: **match**, never session; **Tied**, never "dead level".

## 2. The games

Five, in one dropdown, in this order everywhere: **Trad-Nine · Golden-Nine · 11-Point-Nine**,
then **Trad-Eight · Ten-Point-Eight**. Stored as `"standard"`, `"golden"`, `"league"`,
`"eight"` and `"tenpoint"`; a match without `game` is 11-Point-Nine.

| | Trad-Nine | Golden-Nine | 11-Point-Nine | Trad-Eight | Ten-Point-Eight |
|---|---|---|---|---|---|
| A rack records | winner, win kind, fouls, ball drop, breaker | the same | the state of balls 1–9, breaker | winner, win kind, fouls, breaker | the same, plus the loser's balls left |
| Scoring | one rack is one rack | 10 / 7 / 4 to the winner; fouls give 1, 1, 2 | 1 a ball, the 9 is 3 | one rack is one rack | 10 to the winner; the loser 1 a ball of their own group that's down, 0–7 |
| A rack ends | a win tap | a win tap, or a third foul | all nine balls resolved | a win tap, or a hold on Foul (lost it on the 8) | the same |
| Length | race to 3, 5 (default), 7 or N (1–30) | 5 fixed racks (default), race to 35 or N points (1–200) | race (default, about 5 racks), fixed racks or open | race to 3, 5 (default), 7 or N | 5 fixed racks (default), race to 50 or N points |
| Break | alternate | winner breaks | alternate | alternate | alternate |
| Handicap levers | Off (default), Racks | Off, Scoring (default), Racks | Off, Scoring (default), Racks | Off (default), Racks | Off, Scoring (default), Racks |

### 2.1 11-Point-Nine, the house variant

- Play continues until **all nine balls are off the table**. Sinking the 9 early ends nothing.
- Balls 1–8 score **1**, the 9 scores **3**: every rack is worth **11 live points**.
- A ball pocketed on a foul is **dead**: it stays down and scores for nobody.
- A rack should total 11 (`a + b + dead`). When it doesn't, the rack-end card warns (usually a
  mis-tap) and offers **Back to the rack** first and **Bank it anyway** second, since real racks
  sometimes go odd.
- Point values live in `config.games.league.points`, so a 10-point variant is one edit.

### 2.2 Golden-Nine

From the DUYA Legends Tour standard rules
([English rules page](https://alison-chang.com/duya-legends-tour-golden-nine-standard-rules/)):

- **Big Golden** (break and run) **10**. **Small Golden** (table run) **7**: a legal 9 on the
  break, the breaker pocketing the 9 by combination in their inning, or a player who takes over
  with the 1 and 9 on the table and clears. Any other win **4**.
- A player's first and second foul in a rack give the opponent **1** each; the third gives **2**
  and loses the rack. Rack It plays the 1 + 1 + 2 as *being* the win (kind `"fouls"`, worth 4),
  one config value if a club plays it differently.
- An **intentional foul** loses the rack and gives the opponent **10**; a second one loses the
  match, whatever the score.
- Matches are a scheduled number of racks; a tie after the last is settled by one more rack.
  Winner breaks. Balls stay off the table; only the 9 is respotted. Ball in hand after a foul.
- In practice (Sept 2026) organisers pair a rack count with a time limit, e.g. 35 racks or 210
  minutes. Rack It keeps fixed racks as the default and offers a **race to points** as a house
  option.

### 2.3 Trad-Nine

WPA nine-ball as played at Sessions Billiard Club: one rack is one rack, a race, alternate
break. Fouls are counted per player per rack so every game's screen looks the same; they never
score. Win kinds: **Break & run**, **9 on the break**, **Win**.

### 2.4 The two 8-ball games

Both play the same rack; only the scoring differs, the way organised 8-ball splits into
one-rack-one-win leagues (WPA, CSI/BCAPL, APA, every Fargo-rated league) and points-per-rack
ones (VNEA, USAPL). The rules the app assumes:

- Clear your group, then the 8 in a called pocket. Win kinds: **Break & run** and **Win**.
- **Losing on the 8** — pocketing it early, in the wrong pocket, on a foul, scratching with it,
  or driving it off the table (WPA §3.8) — hands the rack to the other player. It's a **hold on
  Foul** on the player who did it, confirmed, kind `foul8`.
- **The 8 on the break is spotted and play goes on** (WPA and CSI), so there's no button for it
  and a scratch while making it is just a foul. `config.games.<game>.eightOnBreak: "win"` brings
  a third button, **8 on the break**, back for a house that plays it APA's way.
- Fouls are counted per player per rack and never score; ball in hand happens on the table.
- **Alternate break.** (Winner breaks, APA's way, is a later option.)
- **Ten-Point-Eight** takes the one input every points system takes beyond the winner: how many
  of the loser's own group are down, 0 to 7, whoever potted them. The winner always gets 10.
  `config.games.tenpoint.points: { winner: 10, ball: 1, left: 0 }` — VNEA and CSI's 10-point
  system. `left: 1` makes it CSI's 17-point "ball count"; `winner: 14` makes it USAPL's. One
  edit, no migration.
- **The count is taken once, at the end of the rack** (§6), the way it's easiest to get right:
  the balls **left on the table** are the ones you can see and count, so a rack stores
  `left: 0–7` and the points are the other side of it, `7 − left`. `null` means nobody has said
  yet, and the rack-end card won't move on until somebody has.
- **Groups** aren't recorded. Which seven were whose doesn't change anybody's score once the
  loser's count is known, and asking cost a question a rack. Racks scored before 2.4.0 have
  `groups: { a: "solids" | "stripes" | null }` and a ball drop instead, and are still read that
  way: their loser's balls come off the drop, the group guessed from who potted what.

### 2.5 Spot 9, a solo drill (2.27.0)

Kenny's ask: a drill like Around the Clock's 180 for pool, logged on the phone and graphed
over time. It sits under the five games in the Game dropdown, under a **Drills · on your own**
label, stored as `"spot9"`.

- **The drill.** On your own. Put the object ball on the spot and pot it; then the next, 1 to 9,
  in a row. **A miss ends the run**, and the run's score is how many went in, 0 to 9: a clean
  run is 9. Play as many runs as you like. **The drill's score is the average a run**, to one
  decimal ("3.6 a run"), so a drill from one night can be beaten the next.
- **Logging is one tap a run** (Kenny's call, 2026-10-19): a grid of ten numbers, 0 to 9; tap
  the run's score and the next run starts. Which ball the miss came on isn't recorded beyond
  the score itself, since in Spot 9 the score *is* the ball you missed.
- **Open-ended.** There's no set number of runs: End (a hold) when you're done. A drill ended
  with no runs leaves no record.
- Setup, the screen, the lists and the chart are §5, §6.3 and §7; the record is §9.

## 3. Zargo

The full definition, the per-game weights and the known challenges are in
[`ZARGO.md`](ZARGO.md). The code is `zargo.js`. In short:

- `pA = 1 / (1 + 2^((Zb − Za) / 100))`, A's chance of winning one rack.
- Every counted rack gives A a result `r` and a weight `w`. **11-Point-Nine:** `r` is A's share
  of the rack's live points and `w = 1`, spread over the match by live points
  (`w_i = live_i / mean`), so a rack mostly lost to dead balls says less and the weights still
  sum to the rack count. **Every other game, 8-ball and 9-ball alike:** `r` is 1 or 0 by rack
  winner, `w = 0.5`. Points, fouls, the loser's balls and the kind of win never enter it, which
  is how FargoRate pools 8-ball and 9-ball into one number (ZARGO.md).
- A match moves ratings in one of three regimes, by matches played (`sessions` in the data):
  - **Calibration.** A player under 3 matches against one with 3 or more: solve the Zargo the
    observed mean `r` implies (`gap = 100 × log2(s / (1 − s))`, capped ±250) anchored on the
    known player, and move all of the way there on match 1, half on 2, a third on 3. The known
    player doesn't move.
  - **Settling.** Both under 3: the standard update boosted 4×, 3×, 2×, clamped ±120.
  - **Known.** `delta = K × Σ w_i × (r_i − pA)`, `K = 8`, clamped ±40. A's share is weighted by
    `2 × robustnessB / (robustnessA + robustnessB)`, and B's the other way round, so the
    better-established player moves less.
- `robustness += Σ w`. Under **30** the rating is provisional: still used, but it moves quickly.
- **Only a rated match moves ratings, once the opponent confirms it** (2.9.0, §6.1). A friendly
  uses the ratings for the handicap and moves nothing: not the Zargo, not robustness, not matches
  played. A stored match with no `rated` field is rated, since every match before 2.9.0 moved
  ratings. The update is worked out at confirmation, from the two ratings as they stand then.
- **Handicap never enters the update.** The racks are what happened.
- A discarded match never touches ratings; one with no complete rack is discarded silently.
- It isn't Fargo, and it isn't Cuescore's rating: About Zargo (More) says so in plain words.

### 3.1 Starter ratings

- New players start at **500** (`config.startZargo`).
- **Add player** offers an estimate: pick a player who has played, and a likely race-to-9
  score; the new rating is `their Zargo − 100 × log2(theirScore / newScore)`, between 100 and
  900. Untouched, it's 500.
- Editing a player allows a **starter rating override**, confirmed. Both write
  `starters/<id>` and `ratings/<id>`, so the number shows at once.

### 3.2 Rebuild ratings

More → **Rebuild ratings** replays every rated match in the order it was rated (`zargo.js`
`replay`: `ratedAt`, else `endedAt`, which is all a match from before 2.9.0 has), from each
player's starter rating, with the running matches played and robustness, exactly as confirming
did. Friendlies, pending matches and declined or withdrawn ones are skipped. It shows the change per player first ("Kenny 505 → 507") and the number
of match records that change; **Apply** writes each player's `ratings/<id>` and each match's
`zargoBefore` and `zargoAfter`.

- A player with no starter document starts from their first match's `zargoBefore`, or, if
  they've never played, from their current rating. Apply writes those down
  (`setBy: "rebuild"`).
- Old matches' player ids are read through `people.resolve`, so merges carry history.
- **Deleting a saved match rebuilds ratings straight away**, so it leaves no movement behind.
- **Counting a friendly as rated** (2.24.0, §6.1) rebuilds straight away too: the match replays at
  its `endedAt`, where it was played, so the rated matches after it move a little.
- Confirming a rated match updates the two players directly, so a rebuild normally changes nothing.
  ⚠ A match from before 2.9.0 that was left open across another was rated from the ratings it
  started on, but replays after the other one; Rebuild moves it slightly (KIT-PLAN Session 3, note 1).
  A confirmed match can't drift that way: it's rated from the ratings at confirmation and replayed
  at `ratedAt`.

## 4. Handicap and the lead bar

**Scoring** gives each player a quota. **Racks** makes the match a race in racks with a chart.
**Off** plays level and the plain score decides it. Scoring isn't offered for Trad-Nine or
Trad-Eight (no points to share). Racks isn't offered for an open 11-Point-Nine match or a race
to points; choosing it turns any other match into a **race in racks**, Length becomes Race to
3 · 5 · 7 · N (N 1–15), and leaving Racks resets Length to the game's default.

**Race chart.** The favourite races to N; the underdog's target is the one from 1 to N whose
race-win probability (a dynamic programme over `pA`) is nearest 50%, ties to the longer race.
At `pA` 0.65 a race to 7 becomes 7 against 4. Setup shows two readings and plays the one picked:
- **Targets:** `targets: { a: 7, b: 4 }`, `start: { a: 0, b: 0 }`.
- **Head start:** `targets: { a: 7, b: 7 }`, `start: { a: 0, b: 3 }`; the underdog's racks
  begin at 3. `totals.racksA/racksB` include the head start; points never do.

**Scoring quotas.** 11-Point-Nine race: `round(11 × racks × share)` each, editable. Fixed: each
player's expected share of the live points over the planned racks. Open: the same over the
racks played, floored at 5 racks. Golden-Nine fixed: the expected share of the points scored so
far, floored at 4 points a planned rack. Golden-Nine race to points: the pair's `2N` split
`a = round(2N × pA)`, `b = 2N − a`, editable. ⚠ That split assumes point share ≈ rack-win share;
check it against real matches. Setup warns when an 11-Point-Nine race target is under **8
points** (one rack could decide it) and suggests a length; it doesn't block.

**Ten-Point-Eight's quota is a spot, not a share**, because the loser of a rack keeps their own
balls and so has a floor. Expected points a rack are linear in `pA` instead
(`zargo.js` `expectedEightPoints`):

```
eA = 10 × pA + L̄ × (1 − pA)      eB = 10 × (1 − pA) + L̄ × pA      L̄ = config meanLoserBalls
```

(In general `win = winner + left × (7 − L̄)` and `lose = ball × L̄`, so the 17- and 14-point
configs work too.) Over fixed racks the quotas are `round(racks × eA)` and `round(racks × eB)`,
shown under each score as "31 of 42" from rack one, and the winner is whoever finishes further
past their own: `lead = (pointsB − quotaB) − (pointsA − quotaA)`. **The quota that decides the
match covers the racks actually played, not the racks planned** — the panels show the whole
match because that is what you are playing for, but a match ended early is judged on what was
played. Judging it on the planned racks inverts the result: both players fall short of a quota
meant for more racks, the bigger quota falls short by more, and the match goes to whoever was
spotted the most however badly they lost. Over a race to points the
favourite races to N and the other to `round(N × eUnderdog / eFavourite)`, editable. At a
160-point gap (`pA` 0.75) that's 8.4 points a rack to 5.1, quotas of 42 and 26 over five racks,
and a race to 50 against 30. ⚠ `meanLoserBalls: 3.5` is a guess until 50 racks are stored; every
rack holds its count, so it can then be measured.

**Off.** An 11-Point-Nine race is both to `round(11 × racks / 2)`; a Golden-Nine or
Ten-Point-Eight race to points is both to N; Trad-Nine and Trad-Eight race level, and
Ten-Point-Eight over fixed racks is decided by plain points.

**The lead** shows twice: the lead rail under the scores fills from the centre towards whoever
is ahead, in their colour, and the match bar names them with the gap ("Melanie +26%"). With a quota it reads the gap between the two players'
progress towards their own quota, as a share of the match ("MEL +26%"), capped at +100%; full
swing at a quarter of the match clear, damped by how much has been played, so an underdog's
first ball doesn't lurch it. **Ten-Point-Eight's scoring handicap is the exception:** its bar is
the quota spot in points ("KENNY +1 point"), over the racks played, because that is the number
that decides the match — a bar reading a share while the result reads a spot can name a
different leader than the final card, and then neither is believable. In a race it pegs at **target met**; "ahead" means closest to your
own target. A head start reads as the shorter target it equals. Off shows a plain lead: racks
in Trad-Nine ("MEL +1 rack"), points in the games scored by points ("KENNY +6 points"), full
swing at the race size, or at the winner's points per rack over the match's racks. Level leaves both empty.

**Who wins.** Scoring: the adjusted lead `pointsB − pointsA / H`, `H = pA / (1 − pA)`, or
Ten-Point-Eight's quota spot above. Off: the plain difference. A race: whoever met their target (racks in a race in racks, points otherwise).
The Racks lever ended early: whoever is further through their own race. Golden-Nine: a second
intentional foul loses the match whatever the score.

## 5. Play: setup

One page, defaults first, **Start** pinned below it and naming what's missing ("Pick two
players", "Set the length first"). An ordinary match is on one screen (2.35.0, V3-HISTORY Session
8): at 360×640 with two players picked and every fold closed, the slots, the chip row and the
settings card show with no scroll, and only the Tournaments row is below. The page scrolls when
an open fold needs the room, and opening a fold scrolls it into view. Top to bottom:

1. **Cards, only when something is live:** the match you're in, a drill left mid-way, tournament
   cards, a locked fixture (§5.1).
2. **The two slots**, Teal side and Lilac side, each showing its player's avatar and name, or
   "Pick a player". You're pre-selected on teal. A slot opens the picker (`people.pick`, §8): on
   teal you first, then whoever played lately; on lilac the teal player's recent opponents, the
   last one first; then everyone by name, with a search box past eight. **Scan a new player**
   opens My QR and picks whoever scans it; **Add a guest** takes a name. Picking the player who's
   on the other side swaps the two. Step yourself out (pick someone else on teal) and pick two
   others, and you **score it for them** (2.16.0): Start reads "Score it for Kenny and Rolf"
   (§6.2). In friend mode they must be your friends or guests ("Pick friends or guests").
3. **The chip row**, one line under the slots, scrolling sideways, with no heading: the teal
   player's recent opponents, last one first, then friends and guests by name, eight at most.
   Whoever is on teal isn't repeated; the lilac player shows chosen and, tapped, steps out. You
   show as a chip only when you're on neither side, so a scorer can step back in. Club
   connections stay in the picker's Sessions fold unless they've played lately. A chip fills the
   empty side, else takes lilac's place; the chosen chip scrolls into view. The row ends in
   **Someone else**, the picker for the empty side (lilac when both are full), where Scan a new
   player and Add a guest are. A friend picked here finds the match on their phone's Home (§7).
4. **One settings card: Game, Length, Handicap**, a row each showing the current choice, each
   opening on tap.
   - **Game**: the chosen game's name on the row. Open, it lists all five in order, a line each
     ("Nine-ball · every ball scores, 11 a rack"), the chosen one also carrying its two sentences
     on what the game is and how it scores, then the drills; picking one closes it. The last game
     picked is remembered per phone (`localStorage` `rack-it.game`).
   - **Length** and **Handicap** (§4). The Handicap row shows the proposal; open, the targets,
     both editable, and under them the **odds sentence**: how many racks (or points, in
     11-Point-Nine) the favourite expects for each one of the other's, "Near-level ratings, so an
     even match" when close, and with Racks the chance the higher-rated player wins the race as
     set. Ten-Point-Eight reads as points a rack ("Kenny expects 8.4 points a rack to Melanie's
     5.1"), since its loser scores too. A change to the targets changes it.
5. **The Tournaments row** (§5.1), last on the page.
6. **The foot**: the short-race warning when there is one, a line only for a drill, a table
   session ("At Sessions: you score it for the club") or a fixture, and Start.

**The Start sheet: the match read back, Rated, and who breaks first** (2.25.0, 2.26.0, 2.35.0).
**Start** opens one sheet, headed by the two names. Under them, one line read from the settings
card's own rows, word for word, so the two can't disagree: "11-Point-Nine · Race, about 5 racks ·
Scoring · Kenny 28, Mel 28". Then the ratings ("Kenny 505 · Mel 332 · provisional", amber when
either is under 30 racks) and the odds sentence. Then **Rated**, a switch (`#ratedBtn`,
`role="switch"`), only when both players have an account (a household person who has claimed, or
a friend; never a guest) and never for a fixture: "Off · a friendly", or "On · moves ratings once
Mel confirms"; flipping it changes the words in place. Rated is off at every new setup and for a
new pair, and holds through a swap or a cancelled sheet for the same pair. Then **Who breaks
first?** with two ways to answer: **Kenny won the lag** / **Melanie won the lag** (the players
lagged at the table and say who won), or **Flip a coin**: the phone flips one (heads teal, tails
lilac, from `crypto.getRandomValues`), shows the coin and "Tails · Melanie breaks first", and one
tap on **Melanie breaks** starts the match with her shooting. Cancel stays on setup. The sheet
asks every time; nothing about the answer is kept or stored, and the match carries only who broke
each rack, as before. The live screen's break chip (§6) still puts a wrong answer right. At
360×640 both lag buttons and the coin fit the sheet without a scroll, Rated offered or not.

**A drill** (2.27.0, §2.5): picking **Spot 9** in the dropdown turns the page into one player
and Start. The chips and the one slot (**Who's drilling**) pick who's at the table, you by
default; Length and Handicap step aside (the Game row stays), and the line above
Start says where that player stands ("Kenny's Spot 9 so far: best 4.2 a run, last time 3.1,
over 14 drills", or that it's their first). Start opens the drill screen with no sheet: nothing
to lag for. In friend mode you drill as yourself (the rules let an account log only its own
drills; Start reads "Pick yourself" otherwise); the owner logs a drill for anyone, a guest
included. A drill left mid-way shows as a card at the top of Play ("Spot 9 · Kenny", "Live · 7
runs · 3.4 a run"), and **Open** picks it up where it was.

The handicap isn't remembered: each game starts at its default. A friendly with a recent
opponent is three taps (the chip, Start, who won the lag), a rated one four (Rated on the sheet),
none needing a scroll. Play keeps your picks while you look at another tab and starts fresh after a
match has begun.

### 5.1 Tournaments (2.28.0, TOURNAMENT.md Sessions 2 and 3)

The plan and the sessions still to come are in [`TOURNAMENT.md`](TOURNAMENT.md); this is what's
built. The bracket is `bracket.js` (pure, tested): it works out who plays in every match from
the draw and the results, the same way on every phone, so nothing about the bracket is stored.

- **Play** has a **Tournaments** row under the cards, and a card for each tournament you're in
  or running that's open or live ("Kenny's tournament · you're in", "Entries open · 7 in",
  "Live · your match is ready"), two at most. The row opens the **Tournaments** page: every
  tournament you run or are in (the owner: all of them), live first, and **Start a tournament**.
- **Start a tournament** is one page, defaults first: a settings card (**Name** "Kenny's
  tournament", **Game** Trad-Eight or Trad-Nine, **Format** single or double elimination, or round
  robin (2.32.0: 3 to 12, everyone plays everyone; a table by wins, rack difference, then the
  match between two level, under each name "2 won · 1 lost · +3 racks"; TOURNAMENT.md §3.9), or
  groups, then a knockout (2.33.0: 6 to 32 in 2, 4 or 8 round robin groups from the draw in a snake;
  the top two of each into a single elimination knockout, winners against other groups'
  runners-up; the draw gets Groups | Knockout and each group a table; §3.10),
  **Race** to 3 with optional losers' side and final races, **Handicap** off or **Race chart**
  (2.34.0, TOURNAMENT.md §3.11: every entrant's rating frozen into `zargos` at Start, 500 for
  anyone without one, listed on the draw sheet; each match the race chart of §4 from those two
  numbers, the higher rated racing to the race and the other to the chart's shorter target, never
  a head start; the line ends "· handicapped"; the steppers run to each side's own target, "Ann
  races to 3, Ben to 1", "First to 3 v 1"; Score it in Rack It locks setup to Racks with those
  targets; at the finish the rated match carries `handicap: "racks"` and the targets, and rates
  the racks as any match does), **Final** one or a decider (double),
  **Third place** off or a play-off (single), **Draw** random or by rating), each row a sheet;
  then **Who's in**: chips of you (in by default), whoever played lately, friends and guests,
  **More players** and **+ Add a guest**, "7 in", up to 32. **Open for entries** saves it.
- **The lobby** (entries open): the settings in one line, who's in as rows, and for the
  organiser the settings card (editable until Start), **Show QR** (the Tournament QR, "Join
  Kenny's tournament", `?g=t_<id>`, which says "Greg joined · 8 in"), **Add players**, a row's
  `⋯` → **Hold to remove**, **Hold to discard** (deletes it), and **Draw and start** from three
  players. That shows round 1 first, with **Redraw** and **Start**; someone joining while it's up
  gets a fresh draw. An entrant sees "You're in. Waiting for Kenny to start." and may leave from
  their row's `⋯` before the draw.
- **Joining.** Scanning the Tournament QR makes the friendship (as My QR), then adds you and
  shows the lobby. After the draw it says "This tournament has started. Ask Kenny."
- **Live: Your path | Whole draw** (2.30.0, TOURNAMENT.md §3.8). On top, the Session 3 cards:
  your last result while it can still change ("Greg entered 3–1 to Greg" with **Not right**,
  "You entered 3–1 to you" with **Change**, "You said not right · Kenny settles it"), and the
  organiser's **Settle** card for each Not right. Then a `.seg`, for an entrant only: **Your
  path | Whole draw**, opening on Your path; anyone else sees the draw. The choice holds while
  the page is open.
  - **Your path**: one step a match you've been in (a bye counts), then the one you're in
    ("Semi-final · now", with **Enter the result** when you may, else "Kenny enters the
    result"), then one ahead, "if you win". Steps hang off a rail: a filled dot for played, the
    accent for now, hollow ahead. It ends "You're out · finished 5th–6th" or "You won", and
    opens scrolled to the step you're in.
  - **Whole draw**: in double elimination **Winners' side | Losers' side** (the final and any
    decider close the winners' side; third place is a last column). A round row, `‹` "Round 1
    of 4 · then the quarter-finals" `›`; a sideways swipe does the same. The round on screen
    fills the width less 90px, where the next round peeks in, each card joined to its feeders
    by 2px lines, the one from your match in the accent. After a save it moves to the next
    match to play. **Your match**, a button with your avatar, shows while your match is off
    screen and brings the draw back to it, with a pulse (none under reduced motion).
  - **The match card**, the same in both: a caps state ("played", "to play", "to play · you"
    with the only accent outline, "waiting", "bye", "walkover", "decider · if needed", in amber
    "Greg says not right" or "doesn't fit"), then a row a player: avatar, name, score. The winner
    is bold with a tick, the winning score in the accent. An unknown player is a dashed circle
    and where they come from ("Winner of Mel v Rolf", "Winner of semi-final 2"), which is a
    link back to that match; a bye's empty row is "No opponent". Long names ellipsise.
  - **The match sheet**, for anyone, on any card but a bye: the round and race, both players
    and how each got here ("beat Greg 3–1", "drawn 3rd"), the score, "entered by Greg", and
    two lines: **The winner plays** … and **The loser** … ("is out, 3rd–4th", "drops to the
    Losers' side, round 2"). A line that leads to a match is a row that jumps the draw there. A
    waiting match says what it waits for, one tap away. **Change**, **Hold to clear** and **Not
    right** appear for whoever may use them; everyone else reads. Whoever may enter a match
    that's ready goes straight to the steppers, with the two lines on top.
  Below, **Still in, and out**: places as soon as someone's out ("5th–6th"), then **Standings**.
- **Results.** The organiser taps any match with both players: two steppers, 0 to the race, and
  **Save** once exactly one has reached it; or **Walkover to Kenny**. After a save the page moves
  to the next match to play. Tap one with a result to change it or **Hold to clear the result**,
  unless a later match that depends on it has a result ("Clear that one first"). A stored result
  that no longer fits its match (its players changed, or someone entered a match they aren't
  in) is ignored by `bracket.js` and shown in amber for the organiser to clear.
- **A player enters their own** (2.29.0): the same steppers from **your match** or their match's
  row, without walkovers or clearing. It stands at once, "entered by Ann" on every phone. They
  may change their own entry until it's disputed or a later match depends on it. The opponent
  may say **Not right** to a result they didn't enter: it turns amber, and only the organiser
  then changes it, clears it or lets it stand (**It stands**).
- **Score it in Rack It** (2.31.0): from a ready match's sheet, or under **Enter the result** on
  Your path, for whoever may enter it and plays in it (or the organiser). Match setup opens locked
  to the fixture: a card on top with **Not now**, both players (an opponent this phone doesn't
  know reads the tournament's name), the game and race fixed, handicap off, no chips, no settings card and no Rated switch on its
  Start sheet. The
  match is a friendly carrying `tournament`, `fixture`, `tournamentName` and `round`; saved, its
  racks become the result (`match` names it), with no confirm. Its summary names the tournament
  and round, says it's rated when the tournament finishes, and has **Back to the tournament**.
  Discarded, the fixture is still to play. A result entered meanwhile wins; a match nobody won
  isn't a result.
- **The finish, and ratings** (2.29.0, TOURNAMENT.md §3.7). When the last match is in and no
  result is disputed, the organiser's phone finishes it (the next time it sees it, if a player
  entered the last one); **Hold to end early** finishes it as it stands. Finishing rates it:
  every result between two accounts that isn't a walkover becomes a rated match in Matches (one
  scored in Rack It is that match, marked rated)
  (`tour_<tournament>_<key>`, `entered: true`, `tournament`, `tournamentName`, `fixture`,
  `round`), in the order the results were entered, each from the ratings as they stand then,
  with its two ratings in the same batch. Its summary says "rated as part of Kenny's tournament,
  final". Each match's `ratedAt` is the finish (plus its place in that order), so Rebuild
  replays them there. A phone that stops halfway carries on the next time it sees the
  tournament, within a day. Once rated, its results can't change; the owner can put one right
  by deleting its match under Matches. A tournament that ended before 2.29.0 stays unrated.

## 6. The live screen

Full-bleed: no tab bar. The screen holds a wake lock and asks for fullscreen (`shared/phone.js`).

**Shared chrome**, top to bottom:
- A 5px **turn bar** in the shooter's colour.
- The **score head**: two panels, teal left and lilac right. The shooter's panel fills with their
  colour and shows a dot by the name; **tap a panel to make that player the shooter**. Turn
  always shows three ways at once: turn bar, filled panel, and the screen's ground tint. Under
  each score, the run-in to a race target ("needs 4 of 7", "target met") or the racks won.
- The 8px **lead rail** (§4).
- The **match bar**: "Rack 3" (and "of 5" when fixed, "· 1 dead" in 11-Point-Nine, "· 12–9 pts"
  when racing in racks), the lead in the leader's colour, and the **break chip** ("Break ⇄ G",
  the breaker's initial), which flips on tap. "Table clear" takes the lead's place when all
  nine are down.
- The match bar's **⋯** (the starter's phone only, 2.14.0) opens a sheet with **Invite to this
  game**: the Game QR (§8.1).
- Controls, three sizes so they can't be confused by feel: **Undo** (everything in the current
  rack, up to 60 steps), **Next rack** (11-Point-Nine only; elsewhere Undo takes its room), and
  **End**, which you **hold for 600ms** (a fill rises; let go to cancel; a buzz when it lands).

**11-Point-Nine.** The diamond rack of balls 1–9, sized by height as well as width. Tap a ball:
untouched → the shooter's; the shooter's → dead; dead → untouched; the other player's → the
shooter's. Claimed balls go flat in the player's colour; dead balls go grey with the number
struck through. Dark balls (2, 4, 7, 8) carry a hairline ring so their edge shows.
**Long-press** clears a ball. When all nine are resolved the rack-end card shows the 11-point
check with **Start rack N** (or **Declare the result**), or the odd-total warning (§2.1).

**Every other game.** The rack area becomes a row of two **Foul** buttons (that rack's count,
and in Golden-Nine what it gave away; amber once there's a foul), then a column per player
captioned "Gareth wins it", with its win buttons (Golden-Nine: Big Golden +10, Small Golden +7,
Win +4; Trad-Nine: Break & run, 9 on the break, Win; the 8-ball games: Break & run, Win, and
**8 on the break** only where `eightOnBreak` is `"win"`). A foul passes the shot to the
opponent. A win tap, or a third Golden-Nine foul, ends the rack and shows the
card with **Start rack N** and **Undo that**. A **hold on Foul**, confirmed, is Golden-Nine's
intentional foul and the 8-ball games' **lost it on the 8**. After the last scheduled Golden-Nine
or Ten-Point-Eight rack a tie offers **Play a deciding rack** (adds one to `racksPlanned`) or
**Call it a tie**.

**Ten-Point-Eight's rack-end card** asks the count before anything else: "Break & run. Count
Melanie's own balls still on the table", and eight numbers, 0 to 7, in two rows. **Start rack N**
is hidden until one is tapped, since that count is the loser's score. Tapped, the card reads
"Kenny 10 · Melanie 4 — 3 of Melanie's left, 4 down. Match 24–18, racks 3–1", and another number
re-answers it. Nothing is preset: a break and run can still leave the loser's balls down, because
both groups drop on the break.

**Golden-Nine's scoring handicap, live.** Over fixed racks there is no target to run in to, so
the underdog's panel shows their points times the favourite's odds instead ("×3.4 = 38", or
"counts ×3.4" before they score), and the match bar's lead is in those points ("Melanie +20").
That is the comparison that decides the match (§4, Who wins). Near-level ratings show nothing
extra. A Golden-Nine race to points shows "needs N of M", as 11-Point-Nine does.

**The ball drop** (Trad-Nine and Golden-Nine), above the controls under a hairline, as on a
stream: balls 1–5 over 6–9, a log for replays and never the score — potting the 9 wins nothing.
Tap a ball and it's potted by the shooter; its slot stays empty, and tapping the slot puts it
back. The shooter doesn't change, taps after the rack has a winner are ignored, a new rack
starts full, and Undo covers it.

**The 8-ball games have no drop.** Fourteen cells and a group label a row asked a scorer to keep
up with a rack ball by ball, which nobody does while playing, and a half-tapped drop scored
Ten-Point-Eight wrong. Both games show the foul and win buttons alone, taller for the room. The
one thing a scorer has to say is said once, when the rack is over and the table can be counted:
**Ten-Point-Eight's rack-end card asks how many of the loser's own balls are still on the
table** — eight numbers, 0 to 7, one tap — and holds back **Start rack N** until one is tapped,
because that count *is* the loser's points (`7 − left`). It can be re-tapped while the card is
up, and Undo covers it. Trad-Eight asks nothing: one rack is one rack.

**End.** A complete rack still counts. 11-Point-Nine: an untouched rack is dropped silently; a
part-played or odd rack asks, dropped by default with **Count rack N, then end** offered.
Every other game: a rack without a winner is dropped, and End says so if fouls had given points. Then the result card: winner, racks, score line, then
"Friendly · ratings unchanged", or for a rated match "Rated · ratings move once Melanie confirms.
As things stand: Kenny 505 → 507 · Melanie 332 → 330" ("calibrating" when it applies), **Save
match** or **Discard**. Saving opens the match's summary; discarding goes to Ratings.

### 6.1 Rated matches and confirming

- **Save** on a friendly sets `status: "done"` and writes no rating. On a rated match it sets
  `status: "pending"` and `endedBy` (the scorer's uid) and moves nothing.
- **The opponent's phone** shows a strip above the tabs, in amber: "Kenny 5–3 You · rated" with
  **Confirm** and **Not right**. Tapping the words opens the summary. **The scorer's** reads
  "Waiting for Melanie to confirm" with **Withdraw**. Whoever may confirm is any player in `uids`
  who didn't end it. A match with a scorer (§6.2) waits for both players.
- **Confirm** works the result out from the stored racks and the two ratings as they stand now,
  and writes in one batch: both `ratings/` documents (each with `match: <id>`) and the match
  `{ status: "done", zargoBefore, zargoAfter, ratedAt, confirmedBy }`.
- **Not right** or **Withdraw** writes `{ status: "done", rated: false }` with `declinedBy` or
  `withdrawnBy`. It stands as a friendly.
- A pending match can't be resumed. It expires after a week (2.21.0, §8.2).
- **Count it as rated** (2.24.0). Rated is off by default, so a match meant to count was easily
  played as a friendly; since 2.35.0 Rated is asked on the Start sheet at every Start (§5), right
  above who breaks first, so it is much harder to miss. For the ones that still slip, the owner puts it right from the summary of a finished friendly between
  two accounts with a rack that counted: **Hold to count it as rated** writes `rated: true` and
  `ratedBy` (the owner), drops `declinedBy`, `withdrawnBy` or `expired`, and rebuilds every rating
  at once (§3.2). Nobody is asked to confirm: only the owner may rewrite a saved match, and the
  result stood when it was played. The summary then reads "Zargo: Kenny 505 → 507 · Melanie 332 →
  330 · counted as rated by Kenny" on every phone. No `ratedAt` is written, so Rebuild replays the
  match where it was played, not when it was counted. Guests play friendlies only, so a guest's
  match never offers it.

### 6.2 A scorer, and both sign (2.16.0, KIT-PLAN Session 8 step 4)

- **Whoever starts a match they don't play in scores it**: the match carries `scorer: <uid>`
  and `by` is them; `uids` stays the two players only, because the ratings rule trusts it. The
  rules let them start it only connected to each player with an account.
- The scorer's live screen has a banner over the panels, "Scoring for Kenny and Rolf"
  (`.livestrip`, 44px, taken from the rack). Nothing else changes for them. They score, end it
  (`endedBy` is the scorer) and may **Withdraw**; they never confirm.
- The players find the match on Home and may score it too (§6, Two phones).
- **Both sign.** A rated match the scorer ended needs **every player who didn't end it** to
  confirm. The first player's Confirm adds only their own key (`confirms.<uid>: <ms>`) and moves
  nothing; their strip then says "Waiting for Rolf to confirm" with **Not right**. The last
  Confirm is §6.1's batch: both ratings and the match, in one write. Either player's **Not
  right** makes it a friendly at once. The players' strip reads "Kenny 5–3 You · rated · scored
  by Melanie". The scorer's reads "Waiting for Kenny and Rolf to confirm", then "Waiting for
  Rolf".
- The scorer's Matches lists what they scored: friend mode runs a second query
  (`where: ["scorer", "==", <uid>]`) beside its `uids` one.
- A match started before 2.9.0 and resumed on 2.9.0 has no `rated` field: it saves as rated when
  both players have an account, otherwise as a friendly.

### 6.3 The drill screen (2.27.0)

Full-bleed like the live screen, holding the wake lock and fullscreen, and never scrolling:

- The player's avatar and name across the top, with **Spot 9** as a caps label.
- The running **average a run** as the screen's one big figure, in teal (it's the drill's
  data), with "5 runs · 24 potted · best run 9" under it; a dash until the first run.
- The last seven runs as a row of chips, the newest filled, a clean 9 ringed.
- "Run 6 · how many went in?" over **the grid of ten**, 0 to 9, five a row and 76px tall; 0
  says *miss* and 9 says *clean*. One tap logs the run and the next begins. Every tap writes
  the document, so a reload loses nothing.
- **Undo** (the last run) on the left, and **End**, a 600ms hold, on the right.
- **End** with runs in it finishes the drill and shows the moment: the average, "4.2 a run over
  5 runs: 21 potted, best run 9", then how it compares ("A new best: it was 3.1", or "Best so
  far 4.2, last time 3.1", or that it's the first). **Play it again** starts another for the
  same player; **Done** opens the player's page, where the tiles and the chart are. End with
  no runs deletes the drill and goes back to setup.

One phone logs a drill; there's no chain and no second phone. A drill never moves a rating.

**Sync, Resume, Watch.** The match document is the record: every tap patches the current rack
(`cloud.patch("matches/<id>", { "racks.N": … })`) with `turn` and running totals, and offline
scoring lands later, in order.

**Two phones, one match** (2.15.0, KIT-PLAN Session 8 step 3). Every player may score, each on
their own phone: Open on the Home card (§7) resumes the match there. Every write is the next link
of a chain, `rev: { n, key, was, by, at }`: one more than the last `n` the phone knows, built on
that `key`. Another phone's write moves the chain on, so a write built on an old link (a phone
that was offline, or lost a race by a second) is refused by the rules instead of rewinding the
match. A plain counter isn't enough: a stale phone's third queued write would match it
(`shared/proofs/rev-probe.mjs`). Each phone watches the match while it scores:
- In step: nothing changes on screen.
- Another phone's change: this phone rebuilds the match from the document, and undo history
  starts again. The **echo strip** says what happened for five seconds, "Melanie · 7 to
  Gareth", with **Undo** (their change undone, as an ordinary write) while it's still the same
  rack. A run of changes reads "3 changes while you were away", with no Undo.
- This phone's tap was refused: one tap against one change of theirs is put back if the ball
  or turn it touched is as it was; otherwise "Your tap didn't count: the other phone got there
  first" (or "Your last 3 taps didn't count").
- The other phone moving to the next rack closes this phone's rack-end card. The other phone
  saving or discarding ends this phone's scoring with "Melanie saved it." A Save refused
  because the other phone changed the match first stays on the live screen: look, then End
  again.
- `log.<n>: { by, at, say, key }` records who made every change. **Light presence**:
  `phones.<uid>.at`, stamped on open, on hide and with every score (no heartbeat). With another
  phone in the match, a 44px row under the match bar shows its avatar and "Melanie last seen
  3 min ago" ("just now" under a minute); tap an avatar for the same in a sheet. The rack's
  ball size gives up those 44px.
- Words as CONNECT §6. Never "sync", "session", "lock", "host" or "client" on screen. **Resume** rebuilds the match from
the document on any phone: racks below the highest are banked, the highest is in progress, undo
history doesn't survive. A match whose player has been deleted or merged into the other can't
be resumed. **Watch** is the same screen read-only, updating live, with **Stop watching**; it
says when the match is saved or discarded. Deleting the match a phone is scoring or watching
drops it out cleanly.

## 7. The four tabs

What follows is the owner's view. Everyone else, household members included, gets the same
four tabs in friend mode (§8.2, 2.11.0).

**Play · Ratings · Matches · More**, 60px tall, along the bottom of every page but sign-in and
the live screen (and the same four in friend mode, §8.2): labels in caps, the selected tab in teal with a bar above it. The app always
opens on **Play** (Kenny's call, 2.0.1). While a match is live and this phone isn't scoring or
watching it, a **live strip** above the tabs shows "Live · Kenny 14–9 Melanie" with **Resume**
and **Watch**. A rated match waiting for confirmation has its own strip (§6.1). Someone else's
live match you're a player in is a card at the top of Play instead (2.14.0): "Kenny's match ·
you're in", "Live · 11-Point-Nine · lilac side", **Open**. There are no notifications; the card
is the invite. The newest 300 matches are watched as one live list, so the strip, Matches, a
person's page and a summary update without a reload.

**Ratings.** The household's people, your guests, and your friends who have a rating, ranked by
Zargo, one card each: rank, avatar, name ("you"), and the Zargo right-aligned in large figures.
Under the name, robustness in words: "41 racks behind it", or in amber "provisional · 22 racks";
a guest adds "· guest". People who haven't played go last, by name, unranked, "not played yet",
their number dimmed. Matches played counts rated matches only, so someone who has only played
friendlies (every guest, for one) is "not played yet". **Add player** under the list: **Scan a new player** or **Add a guest**, then
their starter rating (§3.1). It never puts anyone on Invites. Tap a row for their page.

**A person's page.** 72px avatar, Zargo with robustness, one line on what the number means
("Against someone on 497, Kenny would expect to win two racks for every one"), **Edit** (name,
colour, the shared sheet, and for the owner the starter rating override and **Hold to
delete player**; anyone else sees one line saying those are the owner's; a friend's or guest's
page offers Edit to the owner only, for the override), Cuescore (read-only;
Add or Change on your own page), the win record per game (finished matches, in picker order) and their matches.
The win record counts every finished match, friendlies and declined or withdrawn ones included
(Kenny's call, 2026-10-02: it's what happened at the table); pending ones aren't finished.
**Spot 9** (2.27.0), under Record once they've finished a drill: three tiles, **best** (their
best drill's average a run), **last drill** and **average, last 10** (every run in their last
ten drills pooled: total potted over total runs, so a long drill weighs more than a short one), then the chart: one dot a drill, average a run on a fixed 0 to 9 axis,
joined in teal, with the date of the first and last drill underneath and a dotted line at the
rolling average of the last ten, pooled the same way (the shape Around the Clock's Progress uses). Their drills
list among their matches below, by date.

**Matches.** Live (last 24 hours) first, then newest. Each row: names and score (racks in a race
in racks, head start included) with the winner's name in bold, then a caps line with game,
length and handicap, and when (a time today, else a date), or "tied". A live row is tinted teal
and reads "Live · 11-Point-Nine · rack 3". The caps line ends "· friendly" for a friendly and
"· waiting to confirm" for a pending rated match; a rated match says nothing extra. Discarded matches don't show. No Delete in the list:
a live row resumes; a finished one opens its summary. A player this phone doesn't know (another
member's friend or guest) reads by the match's own `names`, in every list and summary.
**Drills list here too** (2.27.0), in the same order: "Kenny **4.2** a run", then "Spot 9 · 12
runs · best 9 · Today 21:14"; a live one of yours reads "Live · Spot 9 · 7 runs" and picks up
where it was; any other opens the drill's summary.

**A drill's summary** (2.27.0): the player, "Spot 9 · when", the average a run large, "12 runs ·
43 potted · best run 9", where it stands among their drills ("Kenny's best Spot 9 of 14
drills"), every run as a chip, and **Hold to delete drill** for whoever logged it or the owner.

**Summary.** Winner, game, length, when, the score line, the Zargo movement (or "Friendly · ratings
unchanged", with who said it wasn't right or withdrew it, or "Rated · waiting for Melanie to
confirm"), the racks that
counted, **Copy for Cuescore** (§10), and for the owner **Hold to delete match** (anyone else
sees why it isn't there) and, on a finished friendly between two accounts, **Hold to count it as
rated** (§6.1).

**Your account** (2.12.0, `shared/DESIGN.md`): your profile's avatar sits top right on Play,
Ratings, Matches and More (`ui.account`). Tapping it opens a bottom sheet with your name, then
**Profile**, **My QR**, **Invite to this app** and **Friends** (§8.1), **Export**, **Import** (the owner's), **Install on
this phone** (until it's installed) and **Sign out**.

**More.** Rebuild ratings (owner), About Zargo, the version (friend mode drops Rebuild, §8.2), and
a line saying what moved under your picture. Import's **Hold to replace everything** is the
owner's too. (Invites, the members allowlist, went in 2.17.0: every app is open to anyone signed
in, and `/members` holds only the owner's role. KIT-PLAN Session 9.)

### 7.1 The owner

One member is the **owner**: `members/<email>.role: "owner"`, set by hand in the Firebase console.
Only the owner deletes a match, changes a saved match (so only the owner rebuilds ratings,
counts a friendly as rated or replaces everything on import), changes or deletes a starter
rating, deletes a player, and removes an invite. `shared/firestore.rules` enforces the Firestore writes; the app hides the
buttons from everyone else. **Since 2.11.0 the owner is Rack It's one admin** (KIT-PLAN Session
6b): only the owner runs the path this section describes, reads every match and lists ratings
and starters. Everyone else, a household member included, is a player in friend mode (§8.2).
⚠ People documents stay writable by any member.

**Hold to confirm.** End, deleting a match or a player, counting a friendly as rated, changing a
starter rating, removing an invite and replacing everything on import are a 600ms hold with a rising fill (`ui.hold`), never
a dialog or a second tap. Under reduced motion the fill appears at once; the hold stays 600ms.
The player form, Import and Rebuild open as bottom sheets.

## 8. People, Gmail and claiming

Players are the household's shared people (`shared/people.js`, `/sidequests/_shared/people/`),
the same list Around the Clock and Bloc 11 use. Rack It keeps only its numbers, in `ratings/<id>`.
Stored ids are read through `people.resolve`, so a merge in any app carries history with it.

- **Ids.** A claimed player's id is their account's `uid`; anyone unclaimed keeps their person
  id. `people.resolve` turns any stored id (an old person id, a merged one) into that, so
  ratings are keyed by it and old matches still find their players. When someone claims, their
  numbers are copied from `ratings/<person id>` to `ratings/<uid>`; the old document stays, unread.

- **Players** (`people.js`, KIT.md): the household's people, your Connect friends and your
  guests, one list in the picker. A friend's id is their uid and their name and photo are their
  profile's; a guest is `g_<id>`, a name kept under your account (`profiles/<you>/guests`), seen
  by nobody else. A household person who has claimed is also an account: the household's name
  and colour win.
- **That was them** (2.13.0, KIT-PLAN Session 8): a guest who has since joined is claimed from
  their page: pick the friend, then a hold. Every match you started with the guest becomes the
  friend's (that side's id becomes their uid and `uids` gains it; `names` keeps the guest's name,
  as it was at the table), and the guest points at the friend (`claimedBy`), so `people.resolve`
  leads there. Guests play friendlies only, so no rating is replayed; a friend with no rating
  takes the guest's starter (`ratings/<uid>` with `from: <g_id>`). Your other apps follow the next
  time each opens. Only the match's starter may, and only for someone they're connected to.
- **A Gmail is optional** (2.8.0). The shared sheet offers it when editing a household person, so
  they claim themselves on sign-in; adding a household person asks only for a name. Nothing here
  puts anyone on `/members`. A Gmail already on someone else is refused. Adding a name that's already on the list asks first.
- **Claiming.** On sign-in the account links to the person with its `uid`, else its email, and
  stamps `uid`, `claimedAt` and the Google `photoURL` (refreshed every sign-in). With no match,
  **Which player are you?** lists the unclaimed people (no Gmail first); picking one writes your
  email over theirs. **I'm not on the list** adds you under your Google first name. With nobody
  unclaimed you're added without asking.
- A claimed player's Gmail is locked ("Claimed by …"), for good. There's no Unclaim: records
  stored under the uid would be orphaned by it. A wrong claim is fixed by the owner editing the
  person document in the Firebase console.
- **Avatar** (`people.avatar(id, size)`): the photo in a 3px ring of the player's colour with a
  2px dark gap, or their initial on their colour. 36px in lists, 72px on a person's page.
- **Deleting** a player (owner only) is soft and shared by every app: they leave every list and
  picker, their matches keep their name. You can't delete yourself.
- ⚠ Any member can write any person; the Cuescore rule below is enforced in the app only.

### 8.1 Connect

Rack It is the pilot for Connect (`shared/connect.js`, `shared/KIT.md`). Friends belong to the
account, not to Rack It, so they show in every app with Connect.

- **My QR** (your account sheet, §7): your name, avatar and a large QR of
  `…/rack-it/?i=<code>`. It holds the screen on and goes fullscreen. The code lasts 24 hours
  and renews itself when you open My QR with under an hour left. **Copy link** sends it by
  message. When someone scans it while it's open, it says "Connected with …" and closes.
  It's framed in teal with Rack It's 9-ball as a badge on the frame (2.23.0, Session 10 step 5);
  the code inside is the plain one. **Or scan theirs** (2.18.0, KIT-PLAN Session 10 step 2): their phone shows My QR, this one's
  camera reads it in the app (`connect.scan`; a pasted link where the phone can't), and the
  friendship is made from their code, as their link would. So the picker's **Scan a new player**
  (behind setup's **Someone else**) and **Add player** work whichever phone does the scanning.
- **Scanning.** The link opens Rack It. The code is saved and taken out of the address bar
  before anything else, so it survives the Google sign-in. Signed in, you're connected at
  once: "You're connected with Kenny Inggs". Signed out, a card says who it's from and offers
  **Sign in with Google**. A dead code (expired, or never made) says "This code has expired.
  You're not connected to anyone, but you can still use Rack It", with **Sign in with Google**
  signed out or **Continue** signed in, and Rack It opens as for a join link (2.36.0). Your own
  code says so. A code is spent once its outcome is shown.
- **Invite to this app** (2.36.0, your account sheet; issue #4): Rack It's join link,
  `…/rack-it/?join`, as a QR in the app's look, with **Print a poster** (the name, its line from
  `manifest.json`, the QR and the address, on white). It never expires and connects nobody, so a
  club can pin it up. Signed out it opens "Join Rack It" and **Sign in with Google**; signed in,
  Rack It just opens.
- **Friends** (your account sheet): avatar, full name, and your note or where and
  when you met, newest first, with a search box from six friends and a chip for each tag
  you've used, which filters the list. Tap a row for their **card**, private to you: **Note**,
  **Met** (stamped at connect, with a place that defaults to the last one you typed, kept on
  this phone), **Tags** (the ones you've used, or a new one), **Save**, and **Hold to
  remove**.
- **The club** (2.19.0, KIT-PLAN Session 10 step 3). A friend the club's app made (the pair's
  `app` is `sessions-loyalty`: staff scanned you there) is a club connection. Friends and the
  picker fold them under **Sessions**, below the people you play with, unless you're searching
  or have played them lately; setup's chips leave them out until you have. A club connection
  who is on the club's staff list shows **staff** on their row: your phone checks
  `sessions-loyalty/staff/<uid>` once a day a friend and stamps the `staff` tag on your card for
  them (taken off again, if it put it there, when they leave the list). A staff member's Rack It
  QR makes an ordinary friend (Kenny, 2026-10-04).
- **A table session** (2.20.0, KIT-PLAN Session 10 step 4). Staff at Sessions start a match from a
  member's page in the loyalty app, which opens Rack It at `?club=<a>.<b>&m=<id>`: setup with both
  players picked, "At Sessions: you score it for the club.", and the staff member as the scorer
  (§ the scorer, `shared/CONNECT.md` §5). The match is saved with the loyalty app's id and
  `venue: "sessions"`, which the rules let only a scorer on the club's staff list (or the owner)
  set, at create, and nobody change. Its summary says "Logged at Sessions", Matches says "at
  Sessions", and the scorer's summary has **Back to Sessions** (the first player's page in the
  loyalty app). The loyalty app logs the points for playing once both players confirm; Rack It
  writes nothing of the loyalty app's. Someone who isn't staff following such a link is told
  "Only the club's staff start a match from Sessions."
- **A late scorer** (2.22.0, KIT-PLAN Session 10 step 5). Someone who scans the Game QR of a live
  match with no scorer, and isn't playing, is offered **Score this match** (beside any guest seat
  that's left). They become its scorer and score it on their phone; the starter's QR says "Cat is
  scoring"; both players then confirm a rated result, as for any scorer. With no seat and a scorer
  already, the match is full. The rules let only `scorer` change, from absent to the writer, who
  is connected to the starter and not playing.
- **A pending match expires** (2.21.0, KIT-PLAN Session 10 step 5). A week after a rated match
  ended with a confirm still missing, the first phone in it (a player's or the scorer's) to open
  Rack It makes it a friendly, `expired: true`; the summary says "Nobody confirmed in a week, so
  it counts as a friendly." Until then both strips count down: "Waiting for Ann to confirm · 4
  days left". The rules allow `expired` only on a friendly, once `endedAt` is a week old.
- **`?p=<id>`** (2.20.0) opens that player's page: the loyalty card's link to your Rack It rating.
- **Profile** (your account sheet): your name, and **Take or pick a photo**, shrunk
  to a 192px JPEG kept in the profile (under the rules' 60,000 characters), or **Use my
  Google photo**. Friends see this name and photo. **Hold to delete my account**, then type
  DELETE: your pairs, cards, guests, live code and profile go, one by one, and you're signed
  out. Matches you played keep your name. A friend's own card about you stays theirs, unseen.
- **The Game QR** (2.14.0, KIT-PLAN Session 8): the live screen's ⋯ → **Invite to this game**
  shows the My QR screen headed "Join Kenny's match", with the link
  `…/rack-it/?g=<match id>&i=<your code>`, so a scan makes the friendship first, as My QR does,
  then opens the match. Already a player in it, it just opens. Otherwise the join card lists the
  guest seats, "Which one are you?" ("I'm Dan · lilac side"), and taking one makes that side
  your uid (`seatSwap()`: that side and `uids`, nothing else; `names` keeps "Dan"). A match with
  no guest seat left says it's full. The Game QR says "Rolf joined · lilac side". The starter's
  phone remembers which of its live matches' sides were guests (`localStorage`
  `rack-it.seats`), and once it isn't scoring asks "Rolf took Dan's seat. That was Rolf?" for
  Dan's other games (§8, That was them). Only the starter shows the Game QR: a seat is taken
  only by someone connected to the match's starter.
- **Outsiders** play in friend mode (§8.2).

### 8.2 Friend mode

Everyone signed in but the owner (`cloud.role()` isn't `"owner"`, or can't be read): a pool
friend who isn't household (KIT-PLAN Session 6, 2.10.0), and since 2.11.0 a household member
too (Session 6b). The same four tabs, with only what the rules let a player reach:

- **Play**: the same setup. The picker holds you, your friends and your guests, never the
  household list, even for a household member (`people.start({ household: false })`). You play in
  every match you start: Start reads "You need to be one of the players" otherwise. **Rated** is
  offered against a friend, never a guest. Confirm, Not right and Withdraw work as in §6.1; the
  rules stop a player confirming their own result by any route.
- **Ratings**: you, your friends who have a rating, and your guests. Each rating is read on its
  own, by id (only the owner lists them), along with everyone in your matches.
- **Matches**: the matches with your uid in `uids`, newest first, read with one query
  (`where: ["uids", "array-contains", <uid>]`, no `orderBy`, sorted on the phone).
- **Your account sheet**: Profile, My QR, Invite to this app, Friends, Export (your matches and the ratings this
  phone reads), Install, Sign out. **More**: About Zargo. No Import or Rebuild.
- **Add player** (Ratings): Scan or Guest. A guest's starter estimate goes to `ratings/<g_id>`
  once, by the account that made the guest; nobody else writes it, and there's no `starters/`
  document. A friend plays from their own rating, or from 500.
- Only you, the other player and the owner read a match. 2.10.x's first-open note ("Kenny's
  household can see the matches you score here") went in 2.11.0, with its `localStorage` flags.
- A match from before 2.8.0 named its players by the household's person ids, which friend mode
  can't read. The owner's backfill (§9) rewrites them to the resolved ids and adds `names`, so it
  lists and counts on a player's own page like any other. An unclaimed person keeps their person
  id, read by `names`.
- Your own Cuescore link lives on the household's list, so friend mode doesn't offer it.

## 9. Data

All under `sidequests/rack-it/` in Firestore, via `shared/cloud.js`, guarded by
`shared/firestore.rules`. `cloud.role()` reads your own `members` document. **The owner** reads
and writes all of it (§7.1); there is no household tier (2.11.0 here, every app since Session 9).
**Every other account** (2.10.0, 2.11.0, §8.2) reads and
scores only the matches with its uid in `uids`, and lists them only with that filter. It starts a match only
as `by`, live, alone with a guest or against someone it's connected to. A player never changes
who's in a match; a pending match only finishes; a rated match is finished only by a player who
didn't end it, and its two ratings move only in that same batch (each naming the match). Anyone
signed in gets one rating, or `state/main`, by id. Anyone connected to a live match's starter
gets that match by id (never a list: the Game QR), and may take a guest's seat in it for
themselves (2.14.0). Only the owner lists ratings or starters,
writes `state/main`, a starter or a rating outside a confirmation, or rewrites a saved match. ⚠ The rules can't check the
arithmetic: the confirming phone works the ratings out, and the owner's Rebuild ratings remakes
them from the matches.

```
ratings/<id>                                                  // id: people.resolve(), a uid once claimed
  zargo, robustness, sessions                                   // sessions = rated matches played
  match                                                         // the match whose confirmation last wrote it (2.9.0)

state/main
  config:  { games: { league: { points: { low, nine }, w }, golden: { points: { big, small,
             win, foul: [1, 1, 2], intentional }, w }, standard: { w },
             eight: { w, eightOnBreak: "spot" | "win" },
             tenpoint: { points: { winner, ball, left }, meanLoserBalls, w, eightOnBreak } },
             K: 8, provisionalRacks: 30, startZargo: 500 }       // old config.points still read

starters/<id>                                                 // read through people.resolve
  zargo, setAt, setBy                                           // an email, or "rebuild"

matches/<id>
  game: "standard" | "golden" | "league" | "eight" | "tenpoint"  // missing = league
  handicap: "off" | "scoring" | "racks"                         // missing = scoring
  playerA, playerB                 // resolved ids when started: a uid, g_<id>, or a person id
  names: { a, b }                  // the names then, so it reads without this phone's lists (2.8.0)
  uids: [uid, …]                   // the accounts in it, zero to two: who besides the owner may read it
  by: uid                          // who started it
  mode: "race" | "fixed" | "open"
  targets: { a, b } | null         // points, or racks in a race in racks
  start: { a, b }                  // Racks lever only: the head start
  racksPlanned: n | null           // fixed racks
  rated: true | false              // the setup tick (2.9.0); missing = rated, as before 2.9.0
  startedAt, endedAt, status: "live" | "pending" | "done" | "discarded", turn: "a" | "b"
  endedBy: uid                     // a rated match: who saved it, so the other player confirms
  ratedAt, confirmedBy: uid        // a confirmed rated match: when, and who
  ratedBy: uid                     // a friendly the owner counted as rated later (2.24.0); no ratedAt
  declinedBy | withdrawnBy: uid    // a rated match that stands as a friendly instead
  scorer: uid                      // someone scoring it who isn't playing (2.16.0); never in uids
  confirms: { "<uid>": <ms> }      // both sign: players who confirmed a scorer's match, one key each
  zargoBefore: { a, b }, zargoAfter: { a, b } | null   // a rated match: the ratings at confirmation
                                   // (before 2.9.0, at the start); a friendly: the start's, after null
  racks: {
    "1": { balls: { "1": "a", …, "9": "dead" }, breaker, at }                     // 11-Point-Nine
    "1": { winner, kind: "big" | "small" | "win" | "fouls" | "intentional",
           fouls: { a, b }, balls: { "3": "a" }, pottedAt: { "3": <ms> }, breaker, at }  // Golden-Nine
    "1": { winner, kind: "run" | "nine" | "win", fouls, balls, pottedAt, breaker, at }    // Trad-Nine
    "1": { winner, kind: "run" | "win" | "eight" | "foul8", fouls,
           left: 0–7 | null,                    // Ten-Point-Eight: the loser's own balls still up
           balls: {}, pottedAt: {}, groups: { a: null },      // empty since 2.4.0; see below
           breaker, at }                                                                   // 8-ball
  }
  totals: { a, b, racksA, racksB, dead, lead, winner }
  rev: { n, key, was, by, at }     // the chain (2.15.0): every write to a live match is the next link
  log: { "<n>": { by, at, say, key } }   // who made each change, and the echo strip's words
  phones: { "<uid>": { at } }      // when each phone was last seen (light presence)

tournaments/<id>                 // 2.28.0 (§5.1, TOURNAMENT.md §5): one document a tournament
  name, game: "eight" | "standard", format: "single" | "double", final: "one" | "reset", third
  race: { w, l?, f? }              // racks; l and f only when they differ from w
  seeding: "random" | "rating", by: uid, byName   // the organiser
  status: "open" | "live" | "done", createdAt, startedAt, endedAt
  players: [id, …], names: [name, …], uids: [uid, …]   // entrants, side by side; the accounts among them
  seeds: [id, …] | null            // the draw, fixed at Start
  results: { "<key>": { ids: [a, b], a, b, w: "a" | "b", wo?, by: uid, at } }   // "W1-1", "L2-3", "F", "F2", "T"

drills/<id>                      // Spot 9 (2.27.0): one document a drill, written on every tap
  drill: "spot9"
  players: [id], names: [name]     // the one player (a uid, g_<id>, or a person id) and their name then
  uids: [uid, …], by: uid          // the accounts in it (none for a guest), and who logged it
  status: "live" | "done", startedAt, endedAt
  runs: [0–9, …]                   // every run's score, in order: the whole record
  totals: { runs, points, avg, best }   // derived from runs, stored so lists don't add it up
```

- **Tournaments** (`shared/firestore.rules`, its own block, cases in `shared/rules-check.mjs`): the
  organiser (`by`) reads one and changes anything but `by`, and deletes it while it's open; an
  entrant (in `uids`) reads it and lists with the uids filter, an organiser not playing with `by`.
  Starting one holds only you as an account; each friend goes in with a write of its own, the last
  in `uids`, someone the organiser is connected to. The organiser's friend gets an open one by id
  (the Tournament QR) and joins or leaves as exactly themselves. Results are written with
  `cloud.patch` on `results.<key>`, so two never clobber each other. While it's live an entrant
  changes the one result `entry` names: their own (over nothing or their own undisputed entry,
  no walkover), or only `wrongBy` as themselves on one they're in and didn't enter. The
  organiser claims the finish once (live to done, `ratedAt` within the hour, `ratedBy`
  themselves); after it only `name` and the growing `rated` note change. The claimer then
  creates each rated match (`tourRated`: id `tour_<id>_<key>`, the result's two accounts in
  order, no walkover) and writes its two ratings (`tourRating`), within a day of the claim. A
  fixture's match scored in Rack It (2.31.0): an entrant starts it against another account in the
  live tournament without being connected (`fixtureStarts`), always a friendly; at the finish the
  claimer marks it rated (`tourMarks`), touching only its rating fields.
- **Drills** (`shared/firestore.rules`, its own block): an account reads the drills with its uid in
  `uids`, lists them only with that filter, starts one only as itself (`by` and the one `players`
  and `uids` entry all its uid, live), writes a live one's runs and totals and ends it, never
  changing who's in it or a finished one, and deletes what it started. The owner reaches every
  drill and logs one for anyone. `shared/rules-check.mjs` holds the cases.
- In Trad-Nine and Trad-Eight `a` and `b` are racks. An 11-Point-Nine rack counts to whoever took
  more of its live points (an equal split counts for nobody). `racksA/racksB` include any head
  start.
- **Counted racks.** Every game but 11-Point-Nine: racks with a winner. 11-Point-Nine: every rack
  but a last one that End dropped (no balls at all, or points not in `totals`).
- A Ten-Point-Eight rack's points are derived, never stored per rack: the loser gets one for each
  of their own balls that's down, which is `7 − left` (`zargo.js` `loserBalls`). A rack from
  before 2.4.0 has no `left`, so it's read the way it was entered instead — the loser's own
  group's balls in `balls`, the group from `groups` or guessed from who potted what, capped at 7.
  Both paths are tested; nothing needs rebuilding.
- Writes: racks with `cloud.patch` per rack; `ratings`, `starters` and `state/main` with
  `cloud.save`. Confirming a rated match writes its two players' `ratings/` documents and the match
  in one `cloud.batch`; saving writes no rating.
- **The move to `ratings/` (2.7.0).** Ratings used to sit in `state/main.players`, keyed by the
  person id of the day. The owner's phone moves them once: each entry goes to
  `ratings/<resolve(id)>` (the better-established one when two old ids are one person, and
  never over a number already there), then `state/main.players` is deleted. Until then every
  phone reads the old map through `resolve`, so the numbers never change. Only once the people
  list has come from the server, since `resolve` reads it.
- Matches before 2.8.0 have no `names`, `uids` or `by`, and person ids of the day; they read
  through `resolve` as before. **The backfill (2.11.0)**: once the people list has come from the
  server, the owner's phone gives every match with no `uids` the accounts of its resolved players
  (`people.uidsOf`), `names` if it has none, and `playerA`/`playerB` as their resolved ids (Kenny's
  call, 2026-10-02, so a player's page counts them), in batches. Nothing else in the match changes.
  It runs once per owner per phone (`localStorage` `rack-it.uids-backfill.<uid>`), and again after
  an Import. Without it a player would lose every match from before 2.8.0.
- Offline: Firestore's persistent cache is on; `sw.js` caches the shell (`index.html`,
  `rack-it.css`, the modules, `zargo.js`, `bracket.js`, `shared/theme.css` and the two fonts, manifest, icons), network first.

**Export** downloads one JSON file: `app: "rack-it"`, `state` (the config), `people`, `ratings`,
`starters`, `matches`, `drills` (2.27.0), `tournaments` (2.28.0), and `account` (your profile, friends' cards and guests, `cloud.account.exportMe`). Import brings
`account` back only when it's yours, and never remakes a friendship.
It holds email addresses, so it never goes in the repo. **Import** accepts `app` `"rack-it"` or
`"fair-nine"` (1.x exports, whose matches sit under `sessions`), keeps document ids, and asks:
**Merge** adds what's missing (matches, drills and tournaments by id) and never overwrites; **Replace**
(confirmed) wipes matches, drills, tournaments, starters, ratings and `state/main` first. A file from before 2.7.0 carries its ratings in
`state.players`; they're read through `resolve` into `ratings/`. People go to the shared list
by adoption, never removed.

**The move from Fair Nine.** Until 1.5.0 the app lived at `fair-nine/` with data at
`sidequests/fair-nine/{state,sessions}`. 2.0.0 starts empty at `rack-it/`; the owner imports the
1.5.0 export with Replace, then runs Rebuild ratings once. The old Firestore data stays where
it was. `fair-nine/` now holds only a "Rack It has moved" page and a service worker that
clears Fair Nine's caches, unregisters itself and reloads its windows.

**Testing.** `?mock` runs against `shared/cloud-memory.js` (CLAUDE.md): a fake owner, fake data.
`?mock&role=member` makes the fake user a plain member, `?mock&as=<name>` someone who isn't on
`/members`. Two tabs test a QR scan: `?mock` on My QR, then `?mock&as=waiter&i=<code>`.

## 10. Cuescore

Cuescore is where Sessions Billiard Club keeps leagues, rankings and challenge matches. Its
[API](https://api.cuescore.com/) is read-only; challenges are entered by hand in a logged-in
account, so a static app can't upload results.

- A person can carry a `cuescoreId`: paste a profile link and the trailing number is kept. Only
  you set your own, never on Add player; anyone else's shows read-only ("Player 1234567", not a
  link, since a URL built from the number alone is unverified).
- **Copy for Cuescore** on a summary: one line with the score in racks, since Cuescore records
  frames, e.g. `Kenny 5–0 Melanie · 9-Ball · race to 5 · Sep 16, 2026`. Golden-Nine and
  11-Point-Nine say "9-Ball (Golden Nine)" and "9-Ball (11-Point-Nine)" and add the points;
  Trad-Eight says "8-Ball" and Ten-Point-Eight "8-Ball (10-point)", with the points. The
  race reads "race to 7 v 4", adds "Melanie started 3 up", or gives points or a rack count. With
  no clipboard the line is selected instead. **Open Cuescore challenges** links to
  cuescore.com/challenges/. ⚠ Check the shape against Cuescore's real challenge form.

## 11. Fitting the phone

- **Never scrolls while scoring.** Turn bar 5, score head 136, lead rail 8, match bar 48 and
  controls 76 (+16) are fixed; the rack takes what's left. Ball size:
  `clamp(52px, min(23vw, (100dvh − 349px − safe areas) / 5), 96px)`, `dvh` because it tracks
  Chrome's URL bar (90px on a 390×844 phone). Under 700px tall the score head drops to 116 (score
  52px), the match bar to 44 and the controls to 64, and the win area tightens. On a narrow
  phone the match bar's label and lead each take a second line rather than lose words.
- **Ball drop sizing** (nine-ball only). Two rows, so every target is a fifth of the width by
  60px (56 on a short phone), balls at 46px.
- **The 8-ball live screen** has the foul row and the win buttons and nothing else, so each win
  button may grow to 148px instead of 104 and the column centres what's left rather than leaving
  a hole above Undo. The rack-end card's eight numbers are a four-wide grid, 60px tall.
- **House minimums.** 18px base; nothing under 15px except tracked caps labels at 14px (Kenny's
  call, 2.1.0); targets 56px or more (60 on every page but the live screen's balls, 76 for the
  primary controls); dark; greys at 7:1 or better for anything read while playing and 4.5:1
  elsewhere, never dimmed with opacity; `touch-action: manipulation`; `prefers-reduced-motion`
  respected; taps on `pointerup`. Type is in `rem` off an 18px root so the phone's text size
  applies, except on the live screen, which stays in px.
- **Colour.** Teal is side A and lilac side B, and a player's colour only ever means that
  player. Amber only ever means careful or incomplete. No state rests on colour alone.
- **Installing.** The manifest asks for `fullscreen` then `standalone`, portrait, id
  `/sidequests/rack-it/`, with PNG icons at 192, 512 and maskable 512; without PNGs Chrome makes
  a shortcut that opens in a tab. Your account sheet carries **Install on this phone**. Chrome can't move an
  installed app to a new id, so everyone reinstalled once at 2.0.0.
- **Sign-in** shows its button only once the auth state is known, so it never flashes. An
  account that isn't on `/members` gets friend mode (§8.2).

## 12. Out of scope

- Charts and trend lines for matches and ratings (Spot 9 has its one chart, §7); shot-level
  stats beyond who broke and the ball drop.
- More drills, a drill with a set number of runs, which ball a Spot 9 run died on, two phones on
  one drill, and a drill in a match. The `drill` field and the record's shape leave room.
- A per-game rating, and an 11-Point-Nine point-share-to-rack-odds mapping (ZARGO.md ⚠).
- Uploading to Cuescore, and Cuescore ratings as starter hints.
- Club grouping; Golden-Nine's shot clock, time limit, early finish.
- Heyball (Trad-Eight's shape, with its own win kinds, when wanted); a winner-breaks option for
  the 8-ball games; average points a rack on a person's page.
- Whether the loser's balls in Ten-Point-Eight predict anything the rack winner doesn't
  (ZARGO.md challenge 11): the counts are stored so it can be tested later.

## 13. Decisions log

| When | Decision |
|---|---|
| v2 | Any two players, one Zargo each; Firestore; members allowlist managed in the app. |
| v2 | Ratings settle fast for players under 3 matches. Players are the shared people list. |
| 1.0.0 | Named Rack It. The per-rack update, with 11-Point-Nine weights spread by live points so old results are unchanged. |
| 1.1.0 | Golden-Nine and Trad-Nine as games in the same app, not new apps. Three-foul racks are the win. |
| 1.3.0 | One-screen setup; Off · Scoring · Racks; Racks makes a race in racks; favourite races to N. |
| 1.3.0 | Gmail required; claiming by uid or email, else a "Which player are you?" card; unclaim clears the Gmail. |
| 1.4.0 | Ball drop logged for replays, never scored. |
| 1.5.0 | Four tabs; live row resumes, Watch lives on the strip; summaries in racks for Cuescore. |
| 2.0.0 | Moved to `rack-it/` with data under `matches/`; the move is Export and Import. |
| 2.0.0 | Rating engine is a pure tested module (CLAUDE.md rule 1's exception). |
| 2.0.0 | Starter ratings get documents; ratings can be rebuilt; deleting a saved match rebuilds. |
| 2.0.1 | The app opens on Play, not Ratings. |
| 2.1.0 | Dark system v2 from claude.ai/design: the two player sides, Space Grotesk figures, the live screen's chrome down from 335px to 273px. Caps labels may be 14px. |
| 2.1.0 | End, delete match and delete player are holds, not dialogs. Delete leaves the Matches list for the summary. |
| 2.1.0 | An owner role: only the owner deletes or rewrites history, sets starters after the fact, or removes an invite. |
| 2.1.0 | Golden-Nine's scoring handicap shows live, as the underdog's handicapped points. |
| 2.2.0 | Two 8-ball games beside the three nine-ball ones: Trad-Eight (one rack is one rack) and Ten-Point-Eight (VNEA and CSI's 10-point system). Not 17- or 14-point. |
| 2.2.0 | The rack winner is all that rates, in every game, at `w = 0.5` — Fargo's way. Point share was rejected: the Ten-Point-Eight winner always has 10, so a share would only grade how badly the loser lost. |
| 2.2.0 | The 8 on the break is spotted and play goes on (WPA, CSI), and losing on the 8 is a hold on Foul. Alternate break in both games. |
| 2.2.0 | The 8-ball drop is fourteen balls in two rows with a group label each, and in Ten-Point-Eight it is the score. Cells may be 52px (51 on a 360 phone). |
| 2.2.0 | Ten-Point-Eight's scoring handicap is a quota spot, not a share, because the loser of a rack keeps their own balls. |
| 2.2.1 | Side B is lilac, not coral: coral read as an alarm colour next to amber `--warn`. Colour tokens only, no behaviour. |
| 2.2.2 | Setup scrolls when a fold is open, instead of the settings card being squeezed and clipping its own options under Start. Opening a fold scrolls it into view. |
| 2.2.3 | Ten-Point-Eight's quota is measured over the racks played, not the racks planned, so a match ended early no longer goes to the player who won nothing. Its lead bar is the same spot, in points. |
| 2.2.4 | End asks first when the match still has racks in it, and the result card offers **Back to the match** until you Save. 11-Point-Nine's End is unchanged. |
| 2.3.0 | Game is a dropdown with the two sentences that say what it is and how it scores, not five buttons: with five games the names alone stopped being enough. |
| 2.4.0 | The 8-ball drop is gone. Nobody taps fourteen balls mid-rack, and a half-tapped drop scored Ten-Point-Eight wrong; the rack-end card asks for the loser's balls *left on the table* instead, one tap, and the rack stores that count. |
| 2.5.0 | Connect, piloted here: My QR and Friends under More, and an outsider screen for accounts that aren't on `/members`, instead of a dead end. Friendships live outside `/sidequests/`, so the household can't read them. |
| 2.5.1 | The page is pinned to the screen (`position: fixed`), not sized by `100dvh`: on a real phone the tab bar could sit below the bottom edge on Play, leaving no way to More. The live screen still hides it. Friends says "Tap someone to remove them." |
| 2.6.0 | Connect's friend card (note, met, tags, tag filters), Profile with your own photo, and Delete my account. The photo lives in the profile document, since Storage needs the paid plan. Delete is a hold and a typed DELETE. |
| 2.7.0 | Ratings move from `state/main.players` to one `ratings/<id>` document a player, keyed by the resolved id, a uid once claimed: the ground Players and confirmed rated matches stand on. The owner's phone moves them once. Unclaim goes, since it would orphan records stored under a uid. Nothing changes on screen. |
| 2.9.0 | Rated matches and confirming (KIT-PLAN Session 5). Setup gains a **Rated** tick, off by default, offered when both players have an account. A friendly moves no rating; a rated match moves both only once the opponent confirms on their own phone, worked out from the ratings at that moment, in one batch. Not right or Withdraw leaves it a friendly. Rebuild replays rated matches by `ratedAt`, else `endedAt`; a match with no `rated` field is rated. For the social leagues, where a rating has to be agreed by both players. |
| 2.10.0 | Outsiders play in Rack It (KIT-PLAN Session 6): friend mode instead of the outsider screen. The rules open the matches an account plays in, starting one against a connection or a guest, and a rating only in the batch that confirms a rated match the other player ended. Ratings are read by id, matches with one `uids` query. A household member can no longer turn a friendly into a rated match. For pool friends who aren't family. |
| 2.11.0 | One admin, everyone else a player (KIT-PLAN Session 6b). The owner sees and rewrites every match; everyone else, a household member included, runs friend mode and reads only the matches they play in. The owner's phone backfills `uids` and `names` on matches from before 2.8.0, so the players keep them. The "Before you play" note goes: there's nothing left to warn about. Owner's call, 2026-10-02: "a family member is just another member". Other apps keep the household. |
| 2.36.0 | Two kinds of link (issue #4): **Invite to this app** in the account sheet shows the join link (`?join`, never expires, connects nobody) and prints a poster of it; a connect link whose code is dead opens Rack It anyway, connected to nobody. `onDone({ join: true })` needs nothing here. |
| 2.35.0 | Play, the match on one screen (V3-HISTORY Session 8): the slots first, then one sideways chip row ending in **Someone else**, then one settings card (Game, Length, Handicap), with Tournaments last. Rated moves to the Start sheet as a switch, so it is asked at every Start; the Break row goes and the sheet asks who breaks every time; the sheet reads the match back in one line; the odds move into the open Handicap fold. A friendly is three taps, a rated match four, neither needing a scroll at 360×640. The owner's four answers, 2026-11-20, each as recommended: Rated on the Start sheet; drop the Break row; slots, then one chip row; Tournaments at the bottom of Play. |
| 2.27.1 | Spot 9's **average, last 10** tile and the chart's dotted line pool every run in those drills (total potted over total runs) instead of averaging the drills' averages, which let a short drill count as much as a long one. Owner's ask: "the averages on the last couple of games seem out". |
| 2.27.0 | Spot 9, a solo drill (§2.5): pot 1 to 9 off the spot until a miss, one tap a run, scored by the average a run, with tiles and a chart on the player's page. It lives in the Game dropdown under a Drills label rather than a card or a fifth tab, records go in their own `drills/` collection with their own rule, and it never moves a rating. Owner's ask: "a solo player drill that scores points … graph it and track it over time", answered 2026-10-19: the first miss ends the run, one tap logs it, straight to main. |
| 2.26.0 | The Start sheet opens with the match at a glance: game, length, handicap, both ratings, rated or friendly, and the odds, read from the settings card's own rows, above the who-breaks-first question. Owner's ask: "a little overview screen, a confirmation overview screen". |
| 2.25.0 | Who breaks first: Start asks, with two answers. The players lagged and say who won, or the phone flips a coin and says who starts. The Break row shows the call and can ask early; it no longer flips blindly. Owner's ask: "prompt us for the starting player". |
| 2.24.0 | Count it as rated: the owner turns a finished friendly between two accounts into a rated match from its summary (a hold), with no confirmation asked, and ratings rebuild at once; the match replays where it was played. Rated is off by default, and matches meant to count were being played as friendlies. |
| 2.23.0 | My QR wears the app's look: a frame in its accent and its icon as a badge on the frame; the code inside is untouched (KIT-PLAN Session 10 step 5). |
| 2.22.0 | A late scorer: the Game QR offers Score this match on a live match with no scorer (KIT-PLAN Session 10 step 5). |
| 2.21.0 | A pending rated match expires a week after it ended: the first phone in it makes it a friendly (`expired`), and the strips count the days down (KIT-PLAN Session 10 step 5). |
| 2.20.0 | A table session (KIT-PLAN Session 10 step 4): staff start a match at Sessions from the loyalty app (`?club`), scored by them at `venue: "sessions"`; "Logged at Sessions" and Back to Sessions. `?p=<id>` opens a player's page. |
| 2.19.0 | Club connections fold under **Sessions** in Friends and the picker, and the club's staff show **staff** (KIT-PLAN Session 10 step 3). |
| 2.18.0 | My QR's **Or scan theirs** (KIT-PLAN Session 10 step 2): this phone scans the other's My QR in the app (`connect.scan`), and whoever it was is connected and, at setup, picked. |
| 2.17.0 | One admin everywhere (KIT-PLAN Session 9 step 4): Invites goes, and the owner's admin path is the only one that reads the household list (`household: true`). |
| 2.16.1 | The echo strip and presence come from `shared/ui.js` (`ui.echo`, `ui.presence`), shared with Zombie Dice. No change on screen. |
| 2.16.0 | A scorer, and both sign (KIT-PLAN Session 8 step 4): whoever starts a match they don't play in scores it, and a rated match then needs both players' Confirm; the first adds only their own key, the last is the batch. `uids` stays the players, so the ratings rule is untouched. The owner scoring someone else's match now waits for both, not either. |
| 2.15.0 | Two phones score one match (KIT-PLAN Session 8 step 3): every write is a link in a chain the rules check, so a stale phone is refused rather than rewinding the game; the probe showed a plain counter lets late queued writes land. The echo strip, Undo of the other phone's change, a lost tap put back when it still makes sense, and light presence (no heartbeat: six tables of three phones for three hours would be most of the free write quota). |
| 2.14.0 | Seats and the Game QR (KIT-PLAN Session 8 step 2): Who's playing is chips with Show QR and Add a guest; the live screen's ⋯ shows a Game QR; a scan connects you to the starter, then you take the guest seat that was you. A friend picked at setup finds the match as a card on Home. A live match is readable by the starter's friends, by id only, so the QR link is enough to join without opening anyone's match list. |
| 2.13.0 | That was them (KIT-PLAN Session 8 step 1): a guest who has since joined is claimed from their page, and the matches you started with them become theirs, through one rule shape (`seatSwap`) that Game QR seats will use too. A claimed guest's starter becomes the friend's only when the friend has no rating, so nothing earned is overwritten. |
| 2.12.0 | Rack It on the shared v3 look (KIT-PLAN Session 7 step 3): warm greys, the teal and lilac from the ramp, the Zargo figure 30px, bottom sheets for the player form, picker, Import and Rebuild, and your avatar's account sheet for Profile, My QR, Friends, Export, Import, Install and Sign out. Every two-tap "Sure?" and `confirm()` became a hold. The live screen changes only its greys and, through the ramp, a shade lighter teal (#2FD4B3) and lilac (#C0A5FF); it keeps its 40px tap slop, and its Undo, Next rack and Break stay on `click`. |
| 2.8.0 | Players (KIT-PLAN Session 4): setup's columns become two slots filled from a picker of household, friends and guests, with **Scan a new player** and **Add a guest** there and then. A match stores `names`, `uids` and `by`. Add player is Scan or Guest, then the starter. The Gmail is optional and nothing in Rack It invites anyone any more: adding a player was quietly putting them on `/members`, which is the household's list. |

2026-11-27 — In earlier entries, “the owner” means Kenny in personal attributions. The application role `owner` keeps its technical meaning.
