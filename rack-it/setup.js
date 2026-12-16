import { cloud } from "../shared/cloud.js";
import * as Z from "./zargo.js";
import { people } from "../shared/people.js";
import { ui } from "../shared/ui.js";
import { APP_ID, DRILL_BLURB, DRILL_GIST, DRILL_LABEL, DRILL_ORDER, GAME_BLURB, GAME_GIST, GAME_LABEL, GAME_ORDER, LOOSE, el, isDrill } from "./core.js";
import { paintSetupTour } from "./tour.js";
import { paintDrillCard, renderDrillSetup, startDrill } from "./drill.js";
import { eightQuotas, startMatch } from "./live.js";
import { DEFAULT_RACKS, LIVE_POINTS, P, activePlayers, cfg, confirmersOf, expectedEightPoints, expectedShareA, friendMode, gameOf, handicapOf, matches, nameOf, namesOr, other, pointsGame, rackGame, ratedOffered, show } from "./app.js";

// ---------- session setup ----------
// One page (SPEC §13.3): Game, Players, then Length, Handicap and Break folded to one row
// each showing the default, and Start pinned below. A repeat of last night is Game, two
// names, Start.
const GAME_KEY = "rack-it.game";   // the last game picked, per phone
//   mode      race | fixed | open. A race in racks (Trad-Nine, or the Racks lever) is "race".
//   raceTo    the race length: racks for a race in racks, points for a Golden-Nine points race.
//   raceOther the race length is typed in rather than a chip.
//   handicap  off | scoring | racks.  form: a Racks handicap as unequal targets, or a head start.
//   rated     the Rated switch, on the Start sheet (Session 8): off (a friendly) unless both players
//             have an account and it's switched on. ratedPair: the pair it was switched on for, so
//             it holds through a cancelled sheet and a swap, and a new pair starts over.
//   tour      Score it in Rack It (2.31.0): { id, key, name, round, race, names: { a, b }, uids } while
//             setup plays a tournament's match. Game, players, race and handicap are then locked.
const setup = { game:"league", a:null, b:null, mode:"race", breaker:"a", raceTo:5, raceOther:false,
  handicap:"scoring", form:"targets", rated:false, ratedPair:"", tour:null };
// A side's player, as P() gives it: a tournament's opponent this phone doesn't know reads the
// name the tournament keeps (TOURNAMENT.md Session 4), so the picker is never needed.
const SP = side => P(setup[side], setup.tour ? setup.tour.names[side] : undefined);
const pairKey = () => [setup.a, setup.b].map(String).sort().join("|");
// The odds sentence as renderSetup last wrote it: in the open Handicap fold and on the Start sheet.
let oddsLine = "";
// The chosen game's two sentences, moved into its row of the open Game fold by renderSetup.
const gameBlurb = document.createElement("span");
gameBlurb.className = "gblurb";
// The foot's line over Start: only a drill's, the club's or a fixture's (Session 8).
function footHint(t){ el.setupHint.textContent = t; el.setupHint.classList.toggle("hidden", !t); }
// Rated is offered when both players have an account, never for a tournament's fixture.
const ratedIsOffered = () => !setup.tour && ratedOffered(SP("a"), SP("b"));
// The Rated switch's words: who has to confirm, or that it's a friendly.
function ratedWords(){
  if(!setup.rated) return "Off · a friendly";
  const a = SP("a"), b = SP("b");
  // You start it, but you aren't playing: you score it (Session 8 step 4), and both players confirm.
  const scoring = !people.isMe(a.id) && !people.isMe(b.id);
  const signers = confirmersOf([a, b]);
  return `On · moves ratings once ${scoring ? signers.join(" and ") : namesOr(signers)} confirm${scoring && signers.length > 1 ? "" : "s"}`;
}
const HCP_LABEL = { off: "Off", scoring: "Scoring", racks: "Racks" };
const RACK_RACE_MAX = 15;     // the race chart's range
const GOLD_RACE = 35;         // the Golden-Nine points race chip
const EIGHT_RACE = 50;        // the Ten-Point-Eight points race chip
const raceChip = () => setup.game === "tenpoint" ? EIGHT_RACE : GOLD_RACE;
function storedGame(){
  try { const g = localStorage.getItem(GAME_KEY); return GAME_LABEL[g] || DRILL_LABEL[g] ? g : "league"; }
  catch(e){ return "league"; }
}
// A race counted in racks rather than points: Trad-Nine always, any game with the Racks lever.
const racesRacks = ctx => rackGame(gameOf(ctx)) || handicapOf(ctx) === "racks";
const setupRacks = () => rackGame(setup.game) || setup.handicap === "racks";
// A race counted in points: Golden-Nine or Ten-Point-Eight, without the Racks lever.
const ptsRace = () => pointsGame(setup.game) && setup.handicap !== "racks" && setup.mode === "race";
// Scoring needs points to share, so not Trad-Nine or Trad-Eight. Racks needs a race or a rack
// count, so not an open match, and not a race to points.
function hcpAllowed(h){
  if(h === "scoring") return !rackGame(setup.game);
  if(h === "racks") return !(setup.handicap !== "racks" && (setup.mode === "open" || ptsRace()));
  return true;
}
// Each game's defaults: 11-Point-Nine a rough 5-rack race with the scoring handicap; Golden-Nine
// and Ten-Point-Eight 5 fixed racks with scoring; Trad-Nine and Trad-Eight a level race to 5.
// The Racks lever is a race to 5 in racks.
function applyLengthDefaults(){
  setup.mode = pointsGame(setup.game) && setup.handicap !== "racks" ? "fixed" : "race";
  setup.raceTo = 5;
  setup.raceOther = false;
  setup.form = "targets";
  el.racksIn.value = DEFAULT_RACKS;
  el.raceN.value = 9;
}
function applyGameDefaults(){
  setup.handicap = rackGame(setup.game) ? "off" : "scoring";
  setup.breaker = "a";
  applyLengthDefaults();
}

// Recent matches, newest first, so the lilac side lists who the teal player last played.
let recentMatches = [];
async function loadRecent(){
  // Friend mode already watches every match it may read.
  if(friendMode){ recentMatches = matches.filter(x => x.status !== "discarded"); return; }
  try {
    const ss = await cloud.list("matches", { orderBy: "startedAt", desc: true, limit: 60 });
    recentMatches = ss.filter(x => x.status !== "discarded");
    if(!el.scrSetup.classList.contains("hidden")) renderSetup();
  } catch(e){ console.warn("[recent]", e); }
}
// Who `of` played lately, newest first (everyone who played lately, with no `of`): the picker
// offers them first, so the last opponent is the top of the list.
function recentFor(of){
  const out = [];
  for(const m of recentMatches){
    const a = people.resolve(m.playerA), b = people.resolve(m.playerB);
    const opp = !of ? [a, b] : a === of ? [b] : b === of ? [a] : [];
    for(const x of opp) if(!out.includes(x)) out.push(x);
  }
  return out;
}

// You, as a player: on the household list, or in friend mode your own account.
const selfPlayable = me => !!me && (friendMode ? people.players().some(p => p.id === me) : activePlayers().includes(me));
function openSetup(){
  setup.tour = null;
  setup.game = storedGame();
  const me = people.meId();
  setup.a = selfPlayable(me) ? me : null;   // you, on the teal side
  setup.b = null;
  setup.rated = false;
  setup.touched = false;   // until you change a side, the people list arriving late still pre-picks you
  applyGameDefaults();
  el.foldGame.classList.remove("open");
  el.foldLen.classList.remove("open");
  el.foldHcp.classList.remove("open");
  renderSetup();
  show("setup");
  el.scrSetup.querySelector(".setupbody").scrollTop = 0;
  loadRecent();
}
// The settings card sits low in a scrolling column, so an opened fold's options can start below
// the visible area. Scroll the least that brings the whole fold into view.
function revealFold(fold){
  if(!fold.classList.contains("open")) return;
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  requestAnimationFrame(() =>
    fold.scrollIntoView({ block: "nearest", behavior: still ? "auto" : "smooth" }));
}
ui.tap(el.lenHead, () => { el.foldLen.classList.toggle("open"); revealFold(el.foldLen); });
ui.tap(el.hcpHead, () => { el.foldHcp.classList.toggle("open"); revealFold(el.foldHcp); });
ui.tap(el.gameHead, () => { el.foldGame.classList.toggle("open"); revealFold(el.foldGame); });
// One row a game inside the dropdown, built from GAME_ORDER so there's one list of games, not two;
// then the drills (2.27.0) under their own label, built the same way.
function gameOption(g, label, gist){
  const b = document.createElement("button");
  b.className = "gopt";
  b.dataset.game = g;
  const name = document.createElement("span");
  name.className = "gname";
  name.textContent = label;
  const desc = document.createElement("span");
  desc.className = "gdesc";
  desc.textContent = gist;
  b.append(name, desc);
  ui.tap(b, () => {
    setup.game = g;
    try { localStorage.setItem(GAME_KEY, g); } catch(e){}
    applyGameDefaults();
    proposeTargets();
    el.foldGame.classList.remove("open");   // picking one is the whole job of the dropdown
    renderSetup();
  });
  el.games.appendChild(b);
}
GAME_ORDER.forEach(g => gameOption(g, GAME_LABEL[g], GAME_GIST[g]));
const drillsLabel = document.createElement("h3");
drillsLabel.className = "lbl glbl";
drillsLabel.textContent = "Drills · on your own";
el.games.appendChild(drillsLabel);
DRILL_ORDER.forEach(g => gameOption(g, DRILL_LABEL[g], DRILL_GIST[g]));
// The typed race length, or null while the box doesn't hold a usable number.
const raceMax = () => setup.handicap === "racks" ? RACK_RACE_MAX : ptsRace() ? 200 : 30;
function typedRace(){
  const n = parseInt(el.raceN.value, 10);
  return n >= 1 && n <= raceMax() ? n : null;
}
el.raceLen.querySelectorAll("button").forEach(b => ui.tap(b, () => {
  setup.raceOther = b.dataset.n === "other";
  setup.raceTo = setup.raceOther ? typedRace() : +b.dataset.n;
  proposeTargets();
  renderSetup();
  if(setup.raceOther) el.raceN.focus();
}));
el.goldLen.querySelectorAll("button").forEach(b => ui.tap(b, () => {
  const len = b.dataset.len;
  if(len === "other" && !(setup.mode === "race" && setup.raceOther)) el.raceN.value = raceChip();
  setup.mode = len === "fixed" ? "fixed" : "race";
  setup.raceOther = len === "other";
  setup.raceTo = len === "fixed" ? 5 : setup.raceOther ? typedRace() : raceChip();
  proposeTargets();
  renderSetup();
  if(setup.raceOther) el.raceN.focus();
}));
el.raceN.addEventListener("input", () => { setup.raceTo = typedRace(); proposeTargets(); renderSetup(); });
el.hcps.querySelectorAll("button").forEach(b => ui.tap(b, () => {
  const h = b.dataset.h;
  if(h === setup.handicap || !hcpAllowed(h)) return;
  const wasRacks = setup.handicap === "racks";
  setup.handicap = h;
  // In and out of the Racks lever the length changes unit, so it starts again from the default.
  if(wasRacks || h === "racks") applyLengthDefaults();
  proposeTargets();
  renderSetup();
}));
el.raceForm.querySelectorAll("button").forEach(b => ui.tap(b, () => {
  setup.form = b.dataset.form;
  renderSetup();
}));
[el.tgtA, el.tgtB].forEach(inp => inp.addEventListener("input", () => renderSetup()));

// Race chart (ZARGO.md "Handicap levers"), from zargo.js.
const raceWin = Z.raceWin, raceChart = Z.raceChart;
const readTarget = inp => { const n = parseInt(inp.value, 10); return n >= 1 ? n : null; };

// Fill the target boxes from the length, the handicap and the ratings. Only called when one
// of those changes, so a target typed in by hand stays put otherwise.
function proposeTargets(){
  // A handicapped tournament's match (§3.11): the targets frozen at its Start, never today's.
  if(setup.tour && setup.tour.targets){ el.tgtA.value = setup.tour.targets.a; el.tgtB.value = setup.tour.targets.b; return; }
  const a = SP("a"), b = SP("b");
  if(!a || !b) return;
  const eA = expectedShareA(a.zargo, b.zargo);
  let t = null;
  if(setup.handicap === "racks"){
    if(setup.raceTo) t = raceChart(eA, setup.raceTo);
  } else if(setup.game === "league" && setup.mode === "race"){
    const racks = Math.max(1, parseInt(el.racksIn.value, 10) || DEFAULT_RACKS);
    const share = setup.handicap === "off" ? 0.5 : eA;
    t = { a: Math.round(LIVE_POINTS() * racks * share), b: Math.round(LIVE_POINTS() * racks * (1 - share)) };
  } else if(ptsRace() && setup.raceTo){
    const N = setup.raceTo;
    if(setup.handicap === "off") t = { a: N, b: N };
    else if(setup.game === "tenpoint"){
      // Ten-Point-Eight's loser keeps their balls, so the points can't be shared out of a
      // fixed pot: the favourite races to N and the other to N × their expected points a rack.
      const e = expectedEightPoints(eA), favA = e.a >= e.b;
      const k = Math.max(1, Math.min(N, Math.round(N * (favA ? e.b / e.a : e.a / e.b))));
      t = favA ? { a: N, b: k } : { a: k, b: N };
    } else {
      // Golden-Nine: the pair's combined 2N shared by expected rack-win share (ZARGO.md).
      const ta = Math.min(2 * N - 1, Math.max(1, Math.round(2 * N * eA)));
      t = { a: ta, b: 2 * N - ta };
    }
  }
  if(!t) return;
  el.tgtA.value = Math.max(1, t.a);
  el.tgtB.value = Math.max(1, t.b);
}

// What Start will play: mode, targets, head start. One place, so setup's words and the match agree.
function plannedMatch(){
  const game = setup.game, h = setup.handicap;
  const racks = Math.max(1, parseInt(el.racksIn.value, 10) || DEFAULT_RACKS);
  const typed = { a: readTarget(el.tgtA), b: readTarget(el.tgtB) };
  const typedOk = typed.a && typed.b;
  if(h === "racks"){
    if(!typedOk) return null;
    const n = Math.max(typed.a, typed.b);
    return setup.form === "start" && typed.a !== typed.b
      ? { mode: "race", targets: { a: n, b: n }, start: { a: n - typed.a, b: n - typed.b }, racks }
      : { mode: "race", targets: typed, start: { a: 0, b: 0 }, racks };
  }
  if(rackGame(game)) return setup.raceTo ? { mode: "race", targets: { a: setup.raceTo, b: setup.raceTo }, racks } : null;
  if(setup.mode !== "race") return { mode: setup.mode, targets: null, racks };
  if(pointsGame(game) && !setup.raceTo) return null;
  if(h === "off"){
    // No quotas: a plain race, the same number for both.
    const n = pointsGame(game) ? setup.raceTo : Math.round(LIVE_POINTS() * racks / 2);
    return { mode: "race", targets: { a: n, b: n }, racks };
  }
  return typedOk ? { mode: "race", targets: typed, racks } : null;
}

function renderSetup(){
  const drill = isDrill(setup.game);
  paintDrillCard();
  // Rated: offered only when both players have an account (KIT-PLAN.md Session 5), and asked on
  // the Start sheet. A new pair starts over; a swap or a cancelled sheet keeps it.
  if(setup.rated && setup.ratedPair !== pairKey()) setup.rated = false;
  if(!ratedIsOffered()) setup.rated = false;
  if(!drill && !hcpAllowed(setup.handicap)){ setup.handicap = rackGame(setup.game) ? "off" : "scoring"; applyLengthDefaults(); }
  const league = setup.game === "league", golden = setup.game === "golden";
  const pts = pointsGame(setup.game), ten = setup.game === "tenpoint";
  const racksLever = setup.handicap === "racks", rackRace = setupRacks();
  el.gameName.textContent = drill ? DRILL_LABEL[setup.game] : GAME_LABEL[setup.game];
  // The chosen game's two sentences sit inside the open fold, under its own line (Session 8).
  gameBlurb.textContent = drill ? DRILL_BLURB[setup.game] : GAME_BLURB[setup.game];
  el.games.querySelectorAll("button").forEach(b => {
    const on = b.dataset.game === setup.game;
    b.classList.toggle("sel", on);
    if(on && gameBlurb.parentElement !== b) b.appendChild(gameBlurb);
  });
  // A drill (2.27.0) is one player and Start: the second slot, Length and Handicap step aside.
  el.pickColB.classList.toggle("hidden", drill);
  el.foldLen.classList.toggle("hidden", drill || !!setup.tour);
  el.foldHcp.classList.toggle("hidden", drill || !!setup.tour);
  el.pickALabel.textContent = drill ? "Who's drilling" : "Teal side";
  if(drill) setup.b = null;

  // ---- players: two slots, each filled from the picker (people.pick); you on teal ----
  const me = people.meId();
  // The people list can arrive after setup opens: pre-select you once it does.
  if(!setup.a && !setup.b && !setup.touched && selfPlayable(me)) setup.a = me;
  [["pickA","a"],["pickB","b"]].forEach(([box, side]) => {
    const id = setup[side], slot = el[box], n = document.createElement("span");
    slot.innerHTML = "";
    slot.classList.toggle("set", !!id);
    const known = !!(id && people.get(id)), tn = setup.tour && setup.tour.names[side];
    n.textContent = id ? (known || !tn ? nameOf(id) : tn) : "Pick a player";
    if(id){
      const av = people.avatar(id, 40);
      if(!known && tn) av.textContent = ([...tn][0] || "?").toUpperCase();
      slot.append(av);
    }
    slot.append(n);
  });

  paintWhoChips();
  paintSetupTour();
  if(drill) return renderDrillSetup();

  // ---- length ----
  el.modes.classList.toggle("hidden", !(league && !racksLever));
  el.modes.querySelectorAll("button").forEach(b => b.classList.toggle("sel", b.dataset.mode === setup.mode));
  el.goldLen.classList.toggle("hidden", !(pts && !racksLever));
  el.goldChip.textContent = "Race to " + raceChip();
  el.goldLen.querySelectorAll("button").forEach(b => b.classList.toggle("sel",
    b.dataset.len === (setup.mode === "fixed" ? "fixed" : setup.raceOther ? "other" : "chip")));
  el.raceLen.classList.toggle("hidden", !rackRace);
  el.raceLen.querySelectorAll("button").forEach(b =>
    b.classList.toggle("sel", setup.raceOther ? b.dataset.n === "other" : +b.dataset.n === setup.raceTo));
  el.raceNRow.classList.toggle("hidden", !((rackRace || ptsRace()) && setup.raceOther));
  el.raceNLabel.textContent = ptsRace() ? "Race to, points (1 to 200)" : `Race to, racks (1 to ${raceMax()})`;
  el.raceN.max = raceMax();
  el.lenRow.classList.toggle("hidden", rackRace || setup.mode === "open" || ptsRace());
  el.lenLabel.textContent = pts ? "Racks to play (a tie adds one)"
    : setup.mode === "race" ? "Rough length, racks" : "Racks to play";
  const racks = Math.max(1, parseInt(el.racksIn.value, 10) || DEFAULT_RACKS);
  const racksWord = n => n + (n === 1 ? " rack" : " racks");
  el.lenSummary.textContent =
      rackRace ? (setup.raceTo ? `Race to ${setup.raceTo}` : "Type a race length")
    : ptsRace() ? (setup.raceTo ? `Race to ${setup.raceTo} points` : "Type a points target")
    : pts ? `${racksWord(racks)}, a tie adds one`
    : setup.mode === "race" ? `Race, about ${racksWord(racks)}`
    : setup.mode === "fixed" ? racksWord(racks) : "Open, end any time";
  if((rackRace || ptsRace()) && !setup.raceTo) el.foldLen.classList.add("open");

  // ---- handicap ----
  el.hcps.querySelectorAll("button").forEach(b => {
    b.classList.toggle("sel", b.dataset.h === setup.handicap);
    b.disabled = !hcpAllowed(b.dataset.h);
  });
  const a = SP("a"), b = SP("b");
  const plan = a && b ? plannedMatch() : null;
  const showTargets = !!(a && b) && (racksLever || (setup.handicap === "scoring" && setup.mode === "race"));
  el.targetsRow.classList.toggle("hidden", !showTargets);
  el.tgtALabel.textContent = (a ? a.name : "Teal") + (racksLever ? " races to" : "'s target");
  el.tgtBLabel.textContent = (b ? b.name : "Lilac") + (racksLever ? " races to" : "'s target");
  const typed = { a: readTarget(el.tgtA), b: readTarget(el.tgtB) };
  const uneven = racksLever && typed.a && typed.b && typed.a !== typed.b;
  el.raceForm.classList.toggle("hidden", !(a && b && uneven));
  let chartLine = "", startLine = "";
  if(a && b && typed.a && typed.b){
    const n = Math.max(typed.a, typed.b);
    const dog = typed.a < typed.b ? a : b;
    chartLine = `${a.name} to ${typed.a}, ${b.name} to ${typed.b}`;
    startLine = `${dog.name} starts ${n - Math.min(typed.a, typed.b)} up in a race to ${n}`;
    el.formTargets.textContent = chartLine;
    el.formStart.textContent = startLine;
    el.raceForm.querySelectorAll("button").forEach(x => x.classList.toggle("sel", x.dataset.form === setup.form));
  }
  // Ten-Point-Eight over fixed racks has quotas rather than targets, so name them here.
  const tenQ = ten && setup.handicap === "scoring" && setup.mode === "fixed" && a && b
    ? eightQuotas({ game: "tenpoint", handicap: "scoring", mode: "fixed", racksPlanned: racks, eA: expectedShareA(a.zargo, b.zargo) })
    : null;
  el.hcpSummary.textContent = !(a && b) ? HCP_LABEL[setup.handicap]
    : racksLever ? (!plan ? "Racks · type both targets" : !uneven ? `Racks · level, both to ${typed.a}`
        : `Racks · ${setup.form === "start" ? startLine : chartLine}`)
    : tenQ ? `Scoring · ${a.name} ${tenQ.a}, ${b.name} ${tenQ.b}`
    : setup.handicap === "scoring" && plan && plan.targets ? `Scoring · ${a.name} ${plan.targets.a}, ${b.name} ${plan.targets.b}`
    : setup.handicap === "scoring" ? "Scoring · shared points"
    : plan && plan.targets ? `Off · both race to ${plan.targets.a}`
    : "Off · plain scores";

  if(a && b){
    const eA = expectedShareA(a.zargo, b.zargo);
    const H = eA / (1 - eA);
    // Zargo is odds on a rack, so the same H reads as points in 11-Point-Nine and racks elsewhere.
    const fav = H >= 1 ? a : b, dog = H >= 1 ? b : a;
    // Ten-Point-Eight's loser scores too, so its odds read as points a rack rather than a ratio.
    const e8 = ten && !racksLever ? expectedEightPoints(eA) : null;
    const odds = Math.max(H, 1 / H).toFixed(1) === "1.0" && !e8 ? "Near-level ratings, so an even match."
      : e8 ? `${a.name} expects ${e8.a.toFixed(1)} points a rack to ${b.name}'s ${e8.b.toFixed(1)}.`
      : `${fav.name} is expected to ${league && !racksLever ? "score" : "win"} ` +
        `${Math.max(H, 1 / H).toFixed(1)} ${league && !racksLever ? "points" : "racks"} for each 1 of ${dog.name}'s.`;
    let more = "";
    if(racksLever && typed.a && typed.b){
      const pct = Math.round(raceWin(eA, typed.a, typed.b) * 100);
      more = ` Racing ${typed.a} against ${typed.b}, ${a.name} wins the match ${pct}% of the time.`;
    } else if(setup.handicap === "off"){
      more = " Handicap off: plain scores decide it." + (setup.rated ? " Ratings still learn from the result." : "");
    } else if(tenQ){
      more = ` Over ${racksWord(racks)} that's quotas of ${tenQ.a} and ${tenQ.b}, and whoever finishes further past their own wins.`;
    } else if(ten && setup.mode === "race" && plan && plan.targets){
      more = ` So the race is ${plan.targets.a} against ${plan.targets.b}.`;
    } else if(golden && setup.mode === "race"){
      more = setup.raceTo ? ` The ${2 * setup.raceTo} points of two races to ${setup.raceTo} are shared out on that basis.` : "";
    } else if(golden){
      more = " The lead bar shares the points out on that basis.";
    } else if(setup.mode === "race"){
      more = " Targets share the points out on that basis.";
    }
    // The odds sit in the open Handicap fold, under the targets that change them, and on the
    // Start sheet (Session 8); the foot keeps only the lines that aren't about the handicap.
    oddsLine = odds + more;
    showShortRaceWarning(a, b, eA);
  } else {
    oddsLine = "";
    el.setupWarn.classList.add("hidden");
  }
  el.hcpOdds.textContent = oddsLine;
  el.hcpOdds.classList.toggle("hidden", !oddsLine);
  footHint((setup.club ? "At Sessions: you score it for the club. " : "")
    + (setup.tour ? `For ${setup.tour.name}: when it's saved, its racks are the result.` : ""));
  const scoring = !!(a && b) && !people.isMe(a.id) && !people.isMe(b.id);
  // In friend mode you score for two players only if you're connected to each (the rules check).
  const stranger = scoring && friendMode && [a, b].some(p => p.kind === "household");
  el.startBtn.disabled = !(a && b && plan) || stranger;
  el.startBtn.textContent = !(a && b) ? "Pick two players" : stranger ? "Pick friends or guests"
    : !plan ? "Set the length first" : scoring ? `Score it for ${a.name} and ${b.name}` : "Start";
}
// A slot opens the picker: on teal, you first then whoever played lately; on lilac, the teal
// player's recent opponents, the last one first. Scanning or adding a guest there fills it.
// The chip row (Session 8): one line under the slots, scrolling sideways. The teal player's recent
// opponents, last one first, then friends and guests by name, eight at most. Whoever is on teal
// isn't repeated; the lilac player shows chosen (tap to step out); you show only when you're on
// neither side, so a scorer can step back in. A chip fills the empty side, else takes lilac's
// place. It ends in Someone else: the picker, where Scan a new player and Add a guest live.
const CHIPS_MAX = 8;
let chipsSig = "";
function paintWhoChips(){
  const me = people.meId(), drill = isDrill(setup.game);
  const order = [...new Set((drill ? [me, ...recentFor(null)] : recentFor(setup.a)).filter(Boolean).map(people.resolve))];
  const rank = id => { const i = order.indexOf(id); return i < 0 ? Infinity : i; };
  const onSide = id => id === setup.a || id === setup.b;
  // The club's connections stay in the picker's Sessions fold unless they've played here lately.
  const lately = new Set(recentFor(null).map(people.resolve));
  const pool = people.players().filter(p => !p.deleted && (!friendMode || p.kind !== "household")
    && !(p.club && !lately.has(p.id)) && p.id !== setup.a && !(people.isMe(p.id) && onSide(p.id)));
  const list = pool.sort((x, y) => rank(x.id) - rank(y.id) || String(x.name).localeCompare(String(y.name)))
    .slice(0, CHIPS_MAX);
  if(setup.b && !list.some(p => p.id === setup.b) && people.get(setup.b)) list.push(people.get(setup.b));
  const sig = JSON.stringify([list.map(p => [p.id, p.name, p.photo]), setup.a, setup.b]);
  if(sig === chipsSig) return;
  chipsSig = sig;
  const chips = list.map(p => {
    const b = document.createElement("button");
    b.type = "button";
    b.setAttribute("aria-pressed", String(onSide(p.id)));
    b.append(people.avatar(p.id, 36));
    const n = document.createElement("span");
    n.textContent = p.name + (people.isMe(p.id) ? " (you)" : "");
    b.append(n);
    ui.tap(b, () => chipTap(p.id), LOOSE);
    return b;
  });
  const more = document.createElement("button");
  more.type = "button"; more.className = "add"; more.textContent = "Someone else";
  ui.tap(more, () => chooseSide(!setup.a ? "a" : "b"), LOOSE);
  chips.push(more);
  el.whoChips.replaceChildren(...chips);
  // The chosen chip in view: the row starts at the beginning otherwise.
  const chosen = el.whoChips.querySelector('[aria-pressed="true"]');
  el.whoChips.scrollLeft = 0;
  if(chosen) requestAnimationFrame(() => chosen.scrollIntoView({ block: "nearest", inline: "nearest" }));
}
function chipTap(id, fresh){
  if(setup.tour) return;
  id = people.resolve(id);
  setup.touched = true;
  if(isDrill(setup.game)){ setup.a = !fresh && setup.a === id ? null : id; return renderSetup(); }
  if(!fresh && (setup.a === id || setup.b === id)){
    if(setup.a === id) setup.a = null; else setup.b = null;
    proposeTargets(); renderSetup(); return;
  }
  if(setup.a === id || setup.b === id) return renderSetup();
  pickSide(!setup.a ? "a" : "b", id);
}
async function chooseSide(side){
  if(setup.tour) return;
  const recent = side === "a" ? [people.meId(), ...recentFor(null)] : recentFor(setup.a);
  const id = await people.pick({ title: isDrill(setup.game) ? "Who's drilling" : side === "a" ? "Teal side" : "Lilac side", recent, app: APP_ID });
  if(id && id !== setup[side]) pickSide(side, id);
  else renderSetup();
}
ui.tap(el.pickA, () => chooseSide("a"), LOOSE);
ui.tap(el.pickB, () => chooseSide("b"), LOOSE);
// Picking the player who's already on the other side swaps the two sides. The break stays
// with the person who had it.
function pickSide(side, id){
  setup.touched = true;
  if(isDrill(setup.game)){ setup.a = id; return renderSetup(); }
  const opp = other(side);
  if(setup[opp] === id){
    setup[opp] = setup[side];
    setup[side] = id;
    if(setup[opp]) setup.breaker = other(setup.breaker);
    else setup.breaker = "a";
  } else setup[side] = id;
  proposeTargets();
  renderSetup();
}
const FAIR_RACE_MIN = 8;   // points; below this one rack can decide the session

function showShortRaceWarning(a, b, eA){
  const small = Math.min(parseInt(el.tgtA.value, 10) || 0, parseInt(el.tgtB.value, 10) || 0);
  if(setup.game !== "league" || setup.handicap !== "scoring" || setup.mode !== "race" || !small || small >= FAIR_RACE_MIN){
    el.setupWarn.classList.add("hidden");
    return;
  }
  const under = (parseInt(el.tgtA.value, 10) || 0) <= (parseInt(el.tgtB.value, 10) || 0) ? a : b;
  const share = Math.min(eA, 1 - eA);
  const racks = Math.ceil(FAIR_RACE_MIN / (LIVE_POINTS() * share));
  el.setupWarn.textContent =
    `${under.name} only needs ${small} points, so a single rack could decide it. ` +
    `About ${racks} racks would give both of you room to play.`;
  el.setupWarn.classList.remove("hidden");
}

el.racksIn.addEventListener("input", () => { proposeTargets(); renderSetup(); });
el.modes.querySelectorAll("button").forEach(b =>
  ui.tap(b, () => { setup.mode = b.dataset.mode; proposeTargets(); renderSetup(); }));
ui.tap(el.startBtn, async () => {
  if(isDrill(setup.game)) return startDrill();
  const a = SP("a"), b = SP("b");
  if(!(a && b && plannedMatch())) return;
  if(!(await chooseBreak())) return;
  startMatch();
});

// ---------- the match at a glance, Rated, and who breaks first (2.25.0, 2.26.0, Session 8) ----------
// Start opens one sheet: the match read back in one line (the settings card's own rows, word for
// word, so it can't disagree with them), both ratings, the odds, the Rated switch when it's
// offered, then who breaks first: the players lag and say who won, or the phone flips a coin and
// says who starts. Heads is teal, tails lilac, from crypto's randomness. It asks every time; the
// live screen's break chip still puts a wrong answer right.
function overviewOf(a, b){
  const box = document.createElement("div");
  box.className = "ovr";
  const line = document.createElement("p");
  line.className = "ovline";
  line.textContent = [el.gameName.textContent, el.lenSummary.textContent, el.hcpSummary.textContent].join(" · ");
  const prov = p => p.robustness < cfg().provisionalRacks;
  const rating = p => `${p.name} ${Math.round(p.zargo)}` + (prov(p) ? " ·\u00a0provisional" : "");
  const rates = document.createElement("p");
  rates.className = "ovrate" + (prov(a) || prov(b) ? " prov" : "");
  rates.textContent = `${rating(a)} · ${rating(b)}`;
  box.append(line, rates);
  return box;
}
async function chooseBreak(){
  const a = SP("a"), b = SP("b");
  if(!(a && b)) return false;
  const picked = await ui.sheet({
    title: `${a.name} v ${b.name}`,
    className: "brk",
    body: close => {
      const wrap = document.createElement("div");
      wrap.className = "brkbody";
      const odds = document.createElement("p");
      odds.className = "ovodds";
      odds.textContent = oddsLine;
      wrap.append(overviewOf(a, b), odds);
      // Rated: a switch here, where the match is read back, so it's asked at every Start.
      if(ratedIsOffered()){
        const sw = document.createElement("button");
        sw.type = "button"; sw.id = "ratedBtn"; sw.setAttribute("role", "switch");
        const k = document.createElement("span"), v = document.createElement("span");
        k.className = "foldk lbl"; k.textContent = "Rated";
        v.className = "foldv"; v.id = "ratedWho";
        sw.append(k, v);
        const paint = () => {
          sw.classList.toggle("on", setup.rated);
          sw.setAttribute("aria-checked", String(setup.rated));
          v.textContent = ratedWords();
          odds.textContent = oddsLine;
        };
        ui.tap(sw, () => {
          setup.rated = !setup.rated;
          setup.ratedPair = pairKey();
          renderSetup();
          paint();
        }, LOOSE);
        paint();
        wrap.append(sw);
      }
      const q = document.createElement("h3");
      q.className = "lbl sechead";
      q.textContent = "Who breaks first?";
      const box = document.createElement("div");
      box.className = "brkbody";
      wrap.append(q, box);
      const lag = (side, p) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.dataset.lag = side;
        const label = document.createElement("span");
        label.textContent = `${p.name} won the lag`;
        btn.append(people.avatar(p.id, 36), label);
        ui.tap(btn, () => close({ how: "lag", breaker: side }));
        return btn;
      };
      const coin = document.createElement("button");
      coin.type = "button";
      coin.dataset.coin = "flip";
      coin.textContent = "Flip a coin";
      ui.tap(coin, () => {
        const heads = (crypto.getRandomValues(new Uint8Array(1))[0] & 1) === 0;
        const side = heads ? "a" : "b", p = heads ? a : b;
        const disc = document.createElement("div");
        disc.className = "coin";
        disc.textContent = heads ? "H" : "T";
        const say = document.createElement("p");
        say.className = "coinsay";
        say.textContent = `${heads ? "Heads" : "Tails"} · ${p.name} breaks first`;
        const go = document.createElement("button");
        go.type = "button"; go.className = "primary"; go.dataset.coin = side;
        go.textContent = `${p.name} breaks`;
        ui.tap(go, () => close({ how: "coin", breaker: side }));
        box.replaceChildren(disc, say, go);
      });
      box.append(lag("a", a), lag("b", b), coin);
      return wrap;
    }
  });
  if(!picked) return false;
  setup.breaker = picked.breaker;
  return true;
}


export { SP, applyGameDefaults, footHint, openSetup, plannedMatch, proposeTargets, racesRacks, recentFor, renderSetup, selfPlayable, setup };
