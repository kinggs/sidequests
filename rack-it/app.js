import { cloud } from "../shared/cloud.js";
import * as Z from "./zargo.js";
import { phone } from "../shared/phone.js";
import { people } from "../shared/people.js";
import { connect } from "../shared/connect.js";
import { ui } from "../shared/ui.js";
import { APP_ID, LOOSE, el } from "./core.js";
import { joinTour, listTours, openTour, paintSetupTour, paintTourCards, renderTour, renderTours, stopTours, tourPath, watchTours } from "./tour.js";
import { drillPlayer, drills, drillsWord, historyRows, listDrills, paintDrillCard, paintSpot, renderDrillSetup, renderDrillSum, startDrill, stopDrills, watchDrills } from "./drill.js";
import { dropLive, eightQuotas, enterWatch, live, rackResults, resumeMatch, scoreLine, startMatch, startOf, stopWatch, watching, weightOf } from "./live.js";

// ---------- data ----------
// The rating engine and the rack scoring it reads live in zargo.js, pure and tested
// (zargo.test.mjs). These wrappers hand it this app's config.
let db = { config: Z.DEFAULT_CONFIG };
const cfg = () => db.config || Z.DEFAULT_CONFIG;
const withGames = Z.withGames;
const LIVE_POINTS = () => Z.livePoints(cfg());
// A match document without these predates v3: it was league, with the scoring handicap.
const gameOf = Z.gameOf;
const handicapOf = doc => (doc && doc.handicap) || "scoring";
const withMatchFields = doc => Object.assign({}, doc, { game: gameOf(doc), handicap: handicapOf(doc) });
const DEFAULT_RACKS = 5;   // the setup default, and the notional length of an open match

const GAME_LABEL = { league: "11-Point-Nine", golden: "Golden-Nine", standard: "Trad-Nine",
  eight: "Trad-Eight", tenpoint: "Ten-Point-Eight" };
// Picker order: the three nine-ball games, then the two 8-ball ones.
const GAME_ORDER = ["standard", "golden", "league", "eight", "tenpoint"];
// Two sentences a game, for the picker: what it is, then how it's scored. Broad brushstrokes —
// the rules in full are SPEC §2.
// One line a game for the dropdown's own rows, so all five fit a screen; the two sentences go
// under the row once a game is chosen.
const GAME_GIST = {
  standard: "Pot 1 to 9 in order \u00b7 one rack, one win",
  golden:   "Nine-ball \u00b7 10, 7 or 4 for the win, fouls score",
  league:   "Nine-ball \u00b7 every ball scores, 11 a rack",
  eight:    "Your group, then the 8 \u00b7 one rack, one win",
  tenpoint: "Your group, then the 8 \u00b7 10 points a rack"
};
const GAME_BLURB = {
  standard: "Nine-ball as the club plays it: pot 1 to 9 in order and the 9 wins the rack. One rack is one rack, in a race, breaks alternating.",
  golden:   "Nine-ball that pays for how you win: 10 for a break and run, 7 for a table run, 4 for any other win. Fouls hand the other player points, and a third foul loses the rack.",
  league:   "The house nine-ball: every ball scores, 1 each and 3 for the 9, so a rack is worth 11 points. Play on until all nine balls are off the table.",
  eight:    "8-ball as the club plays it: clear your group, then the 8 in a called pocket. One rack is one rack, in a race, breaks alternating.",
  tenpoint: "8-ball scored by points: the winner takes 10, the loser 1 for each ball of their own group that's down. Matches run to a set number of racks."
};
// Drills (2.27.0, SPEC §2.5): solo, scored by the run and tracked over time. They sit under the
// five games in the dropdown and never touch a rating. Spot 9: the object ball on the spot, pot
// 1 to 9 in a row; a miss ends the run and its score is how many went in, 0 to 9. The drill's
// score is the average a run, so a 3.6 drill can be beaten next week.
const DRILL_LABEL = { spot9: "Spot 9" };
const DRILL_ORDER = ["spot9"];
const DRILL_GIST = { spot9: "Solo drill \u00b7 1 to 9 off the spot, a miss ends the run" };
const DRILL_BLURB = { spot9: "On your own: put each ball on the spot and pot 1 to 9 in a row. A miss ends the run, and its score is how many went in. Play as many runs as you like; the drill scores your average a run." };
const isDrill = g => !!DRILL_LABEL[g];
const isEight = g => g === "eight" || g === "tenpoint";
// Scored in points, so Length is in points and the Scoring lever has something to share out.
const pointsGame = g => g === "golden" || g === "tenpoint";
// One rack is one rack: nothing to share, so Scoring isn't offered and a race is in racks.
const rackGame = g => g === "standard" || g === "eight";
// The ways to win a rack, in button order (SPEC §2). "fouls" and "intentional" also end a
// Golden-Nine rack, and "foul8" an 8-ball one, but from the Foul button. "8 on the break" only
// shows where the house plays it as a win (config eightOnBreak).
const EIGHT_KINDS = [["run", "Break & run"], ["eight", "8 on the break"], ["win", "Win"]];
const WIN_KINDS = {
  golden:   [["big", "Big Golden"], ["small", "Small Golden"], ["win", "Win"]],
  standard: [["run", "Break & run"], ["nine", "9 on the break"], ["win", "Win"]],
  eight:    EIGHT_KINDS,
  tenpoint: EIGHT_KINDS
};
const KIND_LABEL = { big: "Big Golden", small: "Small Golden", win: "Win", run: "Break & run",
  nine: "9 on the break", fouls: "Three fouls", intentional: "Intentional foul",
  eight: "8 on the break", foul8: "Lost on the 8" };
const eightWins = game => isEight(game) && (cfg().games[game].eightOnBreak || "spot") === "win";
const other = Z.other;
const newRack = Z.newRack, rackOf = Z.rackOf, newBanked = Z.newBanked, bankInto = Z.bankInto;
const foulPoints = n => Z.foulPoints(n, cfg());
const gameRackPoints = (game, rack) => Z.gameRackPoints(game, rack, cfg());
const leagueRackPoints = balls => Z.leagueRackPoints(balls, cfg());
const expectedShareA = Z.expectedShareA;
const expectedEightPoints = pA => Z.expectedEightPoints(pA, cfg());

// Players are the household's shared people (shared/people.js): names and colours are the
// same in every app. Rack It keeps only its numbers — zargo, robustness, sessions (matches
// played) — in ratings/<id>, one document a player, keyed by the id people.resolve() gives:
// the account's uid once someone has claimed, else their person id (KIT-PLAN.md Session 3).
// Until 2.7.0 they all sat in state/main.players, keyed by whatever id was current then.
// The owner's phone moves them over once (migrateRatings); until it has, every phone reads
// the old map through resolve(), so the numbers are the same either way.
let stateLoaded = false, ratingsLoaded = false;
let ratings = {};          // ratings/<id>, as watched
let legacyPlayers = {};    // state/main.players, until it's moved; its old entries carry names for people.js
let legacyView = {};       // the same, keyed by resolved id
let unsubRatings = null;
async function loadState(){
  const s = await cloud.load("state/main");
  legacyPlayers = (s && s.players) || {};
  db = { config: withGames(s && s.config) };
  // Merge-save adds config.games beside the old config.points, which stays readable. Only the
  // household writes it; friend mode reads it as it is.
  if(!friendMode){
    if(!s) await cloud.save("state/main", { config: db.config });
    else if(!(s.config && s.config.games))
      cloud.save("state/main", { config: { games: db.config.games } }).catch(e => console.warn("[config]", e));
  }
  stateLoaded = true;
  people.poke();
  relegacy();
  migrateRatings();
}
function watchRatings(){
  if(unsubRatings) unsubRatings();
  if(friendMode){ ratingsLoaded = true; return watchRatingIds(); }
  unsubRatings = cloud.watchList("ratings", rows => {
    const next = {};
    for(const { id, _updatedAt, ...st } of rows) next[id] = st;
    ratings = next;
    ratingsLoaded = true;
    rekeyStats();
    migrateRatings();
    if(started) rerender();
  }, {}, e => console.warn("[ratings]", e));
}

// Two old ids that turn out to be one person: the better-established numbers win, and on a
// tie the entry under the surviving id.
function relegacy(){
  const view = {};
  for(const [old, st] of Object.entries(legacyPlayers)){
    if(!st || !Number.isFinite(st.zargo)) continue;
    const id = people.resolve(old), cur = view[id];
    const keep = { zargo: st.zargo, robustness: st.robustness || 0, sessions: st.sessions || 0 };
    if(!cur || keep.sessions > cur.sessions || (keep.sessions === cur.sessions && id === old)) view[id] = keep;
  }
  legacyView = view;
}
// A player's numbers: their ratings document, over the old map until that's moved.
const statsOf = id => {
  const r = people.resolve(id), st = Object.assign({}, legacyView[r], ratings[r]);
  return Number.isFinite(st.zargo) ? st : null;
};
// Every player with numbers, by resolved id.
function allStats(){
  const out = {};
  for(const id of new Set([...Object.keys(legacyView), ...Object.keys(ratings)])){
    if(people.resolve(id) !== id) continue;   // an old key, waiting for rekeyStats
    const st = statsOf(id);
    if(st) out[id] = st;
  }
  return out;
}

function savePlayer(id, fields){
  const r = people.resolve(id);
  ratings[r] = Object.assign({}, ratings[r], fields);
  return cloud.save("ratings/" + r, fields);
}

// Once, on the owner's phone: every state/main.players entry to ratings/<resolved id>, then
// state/main.players goes. Only once the people list has come from the server, since that's
// what resolve() reads. A number already in ratings/ (a match saved on a phone that got
// 2.7.0 first) is newer, so it stays. starters/ are read through resolve() and stay put.
let migrating = false;
async function migrateRatings(){
  if(migrating || !owner || !stateLoaded || !ratingsLoaded || !people.ready || !Object.keys(legacyPlayers).length) return;
  migrating = true;
  try {
    relegacy();
    const have = {};
    for(const { id, _updatedAt, ...st } of await cloud.list("ratings")) have[id] = st;
    for(const [id, st] of Object.entries(legacyView)){
      const f = {};
      for(const k of ["zargo", "robustness", "sessions"]) if(have[id] === undefined || have[id][k] === undefined) f[k] = st[k];
      if(Object.keys(f).length) await savePlayer(id, f);
    }
    await cloud.deleteFields("state/main", ["players"]);
    console.info("[ratings] moved", Object.keys(legacyView).length, "players from state/main to ratings/");
    legacyPlayers = {};
    relegacy();
  } catch(e){ console.warn("[ratings] migration", e); }
  migrating = false;
}

// Once, on the owner's phone (2.11.0, KIT-PLAN.md Session 6b): every match with no `uids` (all
// from before 2.8.0) gets the accounts of its players, `names` if it has none, and its players'
// resolved ids (a uid once claimed), so a player reads it, and finds it on their own page, now
// that only the players and the owner can. Nothing else in the match changes. Only
// once the people list has come from the server, since resolve() and uidsOf() read it. Again
// after an import, which can bring old matches back.
const BACKFILL_KEY = "rack-it.uids-backfill.";
let backfilling = false;
async function backfillUids(){
  if(backfilling || !owner || friendMode || !people.ready || !cloud.user) return;
  const key = BACKFILL_KEY + cloud.user.uid;
  try { if(localStorage.getItem(key)) return; } catch(e){}
  backfilling = true;
  try {
    const ops = [];
    for(const m of await cloud.list("matches")){
      if(Array.isArray(m.uids)) continue;
      const ids = [m.playerA, m.playerB].map(people.resolve);
      const data = { uids: people.uidsOf(ids) };
      if(!m.names) data.names = { a: people.nameOf(ids[0], ""), b: people.nameOf(ids[1], "") };
      if(ids[0] && ids[0] !== m.playerA) data.playerA = ids[0];
      if(ids[1] && ids[1] !== m.playerB) data.playerB = ids[1];
      ops.push({ patch: "matches/" + m.id, data });
    }
    for(let i = 0; i < ops.length; i += 400) await cloud.batch(ops.slice(i, i + 400));   // a batch holds 500
    try { localStorage.setItem(key, "1"); } catch(e){}
    console.info("[backfill] gave", ops.length, "matches their uids");
  } catch(e){ console.warn("[backfill]", e); }
  backfilling = false;
}

// A player: the shared person, friend or guest, plus their numbers here. Someone added in
// another app, who has never played pool, starts at the starter rating. A match's own name
// for them stands in when this phone doesn't know them (another member's friend or guest).
function P(id, name){
  const person = people.get(id);
  if(!person && !name) return null;
  const r = person ? person.id : people.resolve(id);
  const st = statsOf(r) || {};
  return {
    id: r, name: person ? person.name : name, colour: people.colourOf(r), deleted: !!(person && person.deleted),
    kind: person ? person.kind : "account", email: (person && person.email) || "", uid: (person && person.uid) || "",
    zargo: Number.isFinite(st.zargo) ? st.zargo : cfg().startZargo,
    robustness: st.robustness || 0, sessions: st.sessions || 0
  };
}
const hasRating = id => !!statsOf(id);

// When two entries are merged, or someone claims and their id becomes their uid, the
// numbers follow them to the id that survives. If both ids have numbers, the
// better-established rating wins. The old document stays, unread.
function rekeyStats(){
  if(!stateLoaded || friendMode) return;
  relegacy();
  if(!ratingsLoaded) return;
  for(const [old, st] of Object.entries(ratings)){
    const id = people.resolve(old);
    if(id === old || !st || !Number.isFinite(st.zargo)) continue;
    const cur = ratings[id];
    if(cur && Number.isFinite(cur.zargo) && (cur.sessions || 0) >= (st.sessions || 0)) continue;
    savePlayer(id, { zargo: st.zargo, robustness: st.robustness || 0, sessions: st.sessions || 0 })
      .catch(e => console.warn("[rekey]", e));
  }
}

// ---------- screens ----------
// Keep the screen awake while scoring. One lock, re-taken when the app comes back —
// shared/phone.js holds it so every app in the repo does this the same way.
const keepAwake = on => phone.keepAwake(on);

// Four tabs (SPEC §13.1). Each page belongs to one; the live screen and the sign-in gate
// belong to none, so they hide the tab bar and the live strip.
const SCREENS = { gate: "scrGate", ratings: "scrRatings", person: "scrPerson", setup: "scrSetup",
  matches: "scrMatches", summary: "scrSummary", more: "scrMore", about: "scrAbout",
  live: "scrLive", drill: "scrDrill", drillsum: "scrDrillSum", tours: "scrTours", tournew: "scrTourNew", tour: "scrTour" };
const TAB_OF = { ratings: "ratings", person: "ratings", setup: "play", matches: "matches", summary: "matches",
  drillsum: "matches", more: "more", about: "more", tours: "play", tournew: "play", tour: "play" };
let current = "gate", lastPage = "ratings";
function show(scr){
  current = scr;
  if(TAB_OF[scr]) lastPage = scr;
  for(const [k, id] of Object.entries(SCREENS)) el[id].classList.toggle("hidden", k !== scr);
  el.tabbar.classList.toggle("hidden", !TAB_OF[scr]);
  el.tabbar.querySelectorAll("button").forEach(b => b.classList.toggle("sel", b.dataset.tab === TAB_OF[scr]));
  paintLiveBar();
  document.body.classList.toggle("scoring", scr === "live");
  keepAwake(scr === "live" || scr === "drill");
  if(scr === "live" || scr === "drill") phone.fullscreen();
}
// Re-render a page from the current data, then show it.
function openPage(scr){
  if(scr === "ratings") renderRatings();
  if(scr === "person") return renderPerson() && show("person");
  if(scr === "setup") renderSetup();
  if(scr === "matches") renderMatches();
  if(scr === "summary") return renderSummary() && show("summary");
  if(scr === "drillsum") return renderDrillSum() && show("drillsum");
  if(scr === "tours") renderTours();
  if(scr === "tour") return renderTour() && show("tour");
  show(scr);
}
// Whatever page is showing, drawn again: after a save, a rename, an import.
function rerender(){
  if(current === "ratings") renderRatings();
  if(current === "person" && !renderPerson()) openPage("ratings");
  if(current === "setup") renderSetup();
  if(current === "matches") renderMatches();
  if(current === "summary" && !renderSummary()) openPage("matches");
  if(current === "drillsum" && !renderDrillSum()) openPage("matches");
  if(current === "tours") renderTours();
  if(current === "tour" && !renderTour()) openPage("tours");
}

let setupFresh = true;   // Play starts a new setup after a match; otherwise it keeps your picks
function freshSetup(){ setupFresh = true; }
el.tabbar.querySelectorAll("button").forEach(b => ui.tap(b, () => {
  const tab = b.dataset.tab;
  if(tab === "play"){
    if(setupFresh){ setupFresh = false; openSetup(); } else openPage("setup");
  }
  if(tab === "ratings") openPage("ratings");
  if(tab === "matches") openPage("matches");
  if(tab === "more") openPage("more");
}));

// Match documents keep the ids they were started with; nameOf reads any of them as the
// person they are now. Deleted players keep their name in Matches but leave every picker.
// A match since 2.8.0 also keeps names: { a, b }, read when this phone doesn't know the player.
const nameOf = id => people.nameOf(id, "(deleted)");
function sideName(m, side){
  const p = people.get(side === "a" ? m.playerA : m.playerB);
  return (p && p.name) || (m.names && m.names[side]) || "(deleted)";
}
const activePlayers = () => people.active().map(p => p.id)
  .sort((x, y) => nameOf(x).localeCompare(nameOf(y)));
// Who Ratings lists: the household's people, your guests, and your friends once they have a
// rating; in friend mode, you too. Players who aren't on this phone's lists still have numbers;
// they just aren't listed.
const ratingIds = () => people.players().filter(p => p.kind !== "account" || hasRating(p.id) || people.isMe(p.id)).map(p => p.id);

// A rename, merge or new face from another phone or another app shows up here.
people.onChange(() => {
  if(!started || !stateLoaded) return;
  watchRatingIds();
  rekeyStats();
  migrateRatings();   // waits for the people list from the server
  backfillUids();     // so does this
  healClaims();
  rerender();
  paintLiveBar();
});

// ---------- every match, watched ----------
// One live list feeds Matches, a person's page, a summary and the live strip, so a match
// started on another phone shows up without a reload.
let matches = [], unsubMatches = null, liveDoc = null, inDoc = null, landed = false;
const LIVE_WINDOW = 24 * 3600 * 1000;
function watchMatches(){
  if(unsubMatches) unsubMatches();
  // Friend mode lists only the matches it plays in, which is the query its rule checks.
  const opts = friendMode ? { where: ["uids", "array-contains", cloud.user.uid] } : { orderBy: "startedAt", desc: true, limit: 300 };
  // Friend mode also lists the matches it scored for others (Session 8 step 4): a second query.
  let played = [], scoredFor = [];
  const offScored = friendMode ? cloud.watchList("matches", rows => { scoredFor = rows; got(played, true); },
    { where: ["scorer", "==", cloud.user.uid] }, e => console.warn("[matches]", e)) : null;
  const offPlayed = cloud.watchList("matches", rows => { played = rows; got(rows); }, opts, friendMode ? e => console.warn("[matches]", e) : undefined);
  unsubMatches = () => { offPlayed(); if(offScored) offScored(); };
  function got(rowsIn, fromScored){
    if(fromScored && !landed) return;
    const seen = new Set(rowsIn.map(x => x.id));
    const rows = friendMode ? [...rowsIn, ...scoredFor.filter(x => !seen.has(x.id))] : rowsIn;
    matches = friendMode ? rows.sort((x, y) => (y.startedAt || 0) - (x.startedAt || 0)) : rows;
    watchRatingIds();
    // Someone else's match you're in is the Home card (inDoc); the strip is the rest.
    const fresh = rows.filter(x => x.status === "live" && x.startedAt > Date.now() - LIVE_WINDOW);
    const theirs = x => x.by && x.by !== myUid() && (x.uids || []).includes(myUid());
    liveDoc = fresh.find(x => !theirs(x)) || null;
    inDoc = fresh.find(theirs) || null;
    noticeSeats();
    // Always opens on Play; a live match shows in the strip above the tabs.
    if(!landed){ landed = true; if(current === "gate") openSetupTab(); }
    healClaims();
    expireStale();
    paintLiveBar();
    if(current === "matches") renderMatches();
    if(current === "person") renderPerson();
    if(current === "summary") renderSummary();
  }
}
function openSetupTab(){ setupFresh = false; openSetup(); }

// The slim bar above the tabs: the match that's on, with Resume and Watch.
function paintLiveBar(){
  paintInCard();
  paintTourCards();
  offerSeats();
  const on = !!liveDoc && !live && !watching && !!TAB_OF[current];
  el.liveBar.classList.toggle("hidden", !on);
  paintPendBar();
  if(!on) return;
  const l = liveDoc, sc = boardScore(l);
  el.liveWho.textContent = `Live · ${sideName(l, "a")} ${sc.a}–${sc.b} ${sideName(l, "b")}`;
  el.resumeBtn.onclick = () => resumeMatch(l.id);
  el.watchBanner.onclick = () => enterWatch(l.id);
}
const checkLive = paintLiveBar;

// ---------- the owner ----------
// One member is the owner (members/<email>.role, set in the Firebase console). Only the owner
// deletes a match or a player, changes a saved match (so Rebuild), sets a starter rating
// after it exists, replaces everything on import, and removes an invite. The rules refuse
// those writes from anyone else (shared/firestore.rules); the app hides them. Since 2.11.0 the
// owner is the only one on the household path (handleUser); everyone else is in friend mode.
let owner = false;
function paintOwner(){
  el.rebuildBtn.classList.toggle("hidden", !owner || friendMode);
  el.ownerNote.classList.toggle("hidden", owner || friendMode);
  el.impReplace.classList.toggle("hidden", !owner);
  mountAccount();
  rerender();
}

// ---------- auth gate ----------
// The gate stays hidden until auth state is actually known, so a signed-in
// user never sees a flash of the Sign in button while Firebase wakes up.
let started = false;
// Declared before handleUser, which runs signed out before the rest of this script (2.10.1).
let friendMode = false;              // signed in but not on /members (friend mode, below)
// The finish (2.29.0, maybeFinish): declared up here because the tournaments' watch can fire
// before the rest of this script has run.
const DAY = 24 * 3600 * 1000, finishing = new Set();
let accountSig = "";                 // what the header's avatar last showed (mountAccount)
const ratingWatches = new Map();     // friend mode's one listener a rating
let seatOffers = [], offering = false;   // a Game QR seat taken from a guest, to ask about (offerSeats)
// Run fn once the signed-in app is up (a Game QR's scan can finish before it is).
function whenStarted(fn){
  if(started && stateLoaded && landed) return fn();
  const t = setInterval(() => { if(started && stateLoaded && landed){ clearInterval(t); fn(); } }, 200);
  setTimeout(() => clearInterval(t), 20000);
}
async function handleUser(user){
  if(user){
    mountAccount();
    el.gate.classList.add("hidden");
    if(started) return;
    started = true;
    // One admin (KIT-PLAN.md Session 6b): the owner sees every match. Everyone else, a household
    // member included, plays in friend mode (startFriendMode), as do we when the role can't be
    // read (offline on a first run): it's what the rules allow anyone.
    let role;
    try { role = await cloud.role(); } catch(e){ console.warn("[role]", e); }
    if(role !== "owner"){ if(cloud.user === user) startFriendMode(); return; }
    try {
      owner = true;
      people.start({ household: true, legacy: () => stateLoaded ? legacyPlayers : null, onError: e => console.warn("[people]", e) });
      await loadState();
      paintOwner();
      backfillUids();
      landed = false;
      watchRatings();
      watchMatches();
      watchDrills();
      watchTours();
    } catch(e){
      el.gateErr.textContent = (e && e.code === "permission-denied")
        ? "This account couldn't reach the matches. Sign out and in again, and tell Kenny if it keeps happening."
        : "Couldn't load the cloud data: " + (e.message || e);
      el.gateErr.classList.remove("hidden");
      show("gate");
    }
  } else {
    started = false;
    stateLoaded = false;
    ratingsLoaded = false;
    ratings = {}; legacyPlayers = {}; legacyView = {};
    if(unsubRatings){ unsubRatings(); unsubRatings = null; }
    owner = false;
    friendMode = false;
    unwatchRatingIds();
    paintFriendMode();
    people.stop();
    if(unsubMatches){ unsubMatches(); unsubMatches = null; }
    matches = []; liveDoc = null;
    stopDrills();
    stopTours();
    mountAccount();
    el.gateErr.classList.add("hidden");
    el.gate.classList.remove("hidden");
    show("gate");
  }
}
// Links from the loyalty app (KIT-PLAN Session 10 step 4): ?club=<a>.<b>&m=<id> starts a match at
// the club for two members, the staff member scoring it; ?p=<id> opens that player's page (the
// member's card links here). Both are taken out of the address bar at once.
const askedFor = (() => {
  try {
    const url = new URL(location.href), q = url.searchParams;
    const club = q.get("club"), m = q.get("m"), p = q.get("p");
    if(club === null && p === null) return null;
    ["club", "m", "p"].forEach(k => url.searchParams.delete(k));
    history.replaceState(history.state, "", url.toString().replace("mock=&", "mock&").replace(/mock=$/, "mock"));
    const [a, b] = String(club || "").split(".");
    return { club: a && b ? { a, b, m: /^[A-Za-z0-9]{8,40}$/.test(m || "") ? m : null } : null, person: p || null };
  } catch(e){ return null; }
})();
async function followAsk(){
  if(!askedFor) return;
  const { club, person } = askedFor;
  // Players come from your friends, which load a moment after the app starts.
  const known = ids => ids.every(id => P(people.resolve(id)));
  for(let i = 0; i < 30 && !known(club ? [club.a, club.b] : [person]); i++) await new Promise(r => setTimeout(r, 200));
  if(person){
    if(known([person])) openPerson(people.resolve(person));
    else ui.toast("That player isn't on this phone's lists yet.");
  }
  if(!club) return;
  let staff = owner;
  if(!staff) try { staff = await cloud.account.clubStaff(myUid()); } catch(e){ console.warn("[club]", e); }
  if(!staff) return ui.toast("Only the club's staff start a match from Sessions.");
  if(!known([club.a, club.b])) return ui.toast("Connect with both players first: scan their QR in Sessions.");
  setup.a = people.resolve(club.a); setup.b = people.resolve(club.b); setup.touched = true;
  setup.club = { m: club.m };
  proposeTargets();
  openPage("setup");
}
await cloud.init(APP_ID);
// A scanned QR: connect first, over whatever's behind. A Game QR then shows its match.
connect.handleInvite({ app: APP_ID, appName: "Rack It", onDone: r => { if(r && r.game) whenStarted(() => joinMatch(r.game)); } });
handleUser(cloud.user);
cloud.onUser(handleUser);
whenStarted(followAsk);
ui.tap(el.signInBig, () => cloud.signIn().catch(e => {
  el.gateErr.textContent = "Sign-in failed: " + (e.message || e);
  el.gateErr.classList.remove("hidden");
}));

// ---------- your account: the avatar in each tab's header (ui.account) ----------
// Your profile's picture. Tapping it opens Profile, My QR and Friends (shared/connect.js),
// Export, Import (the owner's), Install on this phone and Sign out. More keeps the rest.
function mountAccount(){
  const user = cloud.user, me = user ? people.meId() : null, p = me ? people.get(me) : null;
  const installed = phone.installed();
  // Drawn again only when something it shows changed, so a repaint never swallows a tap.
  const sig = JSON.stringify([user && user.uid, me, p && [p.name, p.photo, people.colourOf(me)], owner, installed]);
  if(sig === accountSig) return;
  accountSig = sig;
  const extra = !user ? [] : [
    { label: "Profile", value: "profile", run: () => connect.showProfile() },
    { label: "My QR", value: "qr", run: () => connect.showQR({ app: APP_ID }) },
    { label: "Invite to this app", value: "invite", run: () => connect.showJoinQR({ app: APP_ID }) },
    { label: "Friends", value: "friends", run: () => connect.showFriends() },
    { label: "Export", value: "export", run: exportAll },
    ...(owner ? [{ label: "Import", value: "import", run: () => el.importFile.click() }] : []),
    ...(installed ? [] : [{ label: "Install on this phone", value: "install", run: async () => {
      const how = await phone.install();
      if(how) ui.sheet({ title: "Install", text: how });
    } }]),
  ];
  for(const host of document.querySelectorAll(".me-host"))
    ui.account(host, user, { onSignIn: () => cloud.signIn().catch(e => ui.toast("Sign-in failed: " + (e.message || e))),
      onSignOut: () => cloud.signOut(), extra,
      name: p ? p.name : "", avatar: me ? people.avatar(me, 48) : null });
}
people.onChange(mountAccount);

// ---------- friend mode (KIT-PLAN.md Sessions 6 and 6b) ----------
// Everyone but the owner: a player. The same four tabs, but only
// what the rules let a player reach: the matches with their uid in `uids` (one query with that
// filter and no orderBy; sorted here), ratings one at a time by id (theirs, their friends' and
// guests', and everyone in their matches), and the config. No Import or Rebuild. The
// picker holds you, your friends and your guests, never the household list (household: false).
async function startFriendMode(){
  friendMode = true;
  paintFriendMode();
  people.start({ household: false, onError: e => console.warn("[people]", e) });
  try { await loadState(); } catch(e){ console.warn("[config]", e); stateLoaded = true; }
  landed = false;
  watchRatings();
  watchMatches();
  watchDrills();
  watchTours();
}
function paintFriendMode(){
  mountAccount();
  el.rebuildBtn.classList.toggle("hidden", friendMode || !owner);
  el.ownerNote.classList.toggle("hidden", friendMode || owner);
}
// 2.10.x's "Before you play" note went in 2.11.0: only the players and the owner read a match
// now. Its "seen" flags go with it.
try { for(const k of Object.keys(localStorage)) if(k.startsWith("rack-it.household-note.")) localStorage.removeItem(k); } catch(e){}
// One listener a rating, since only the owner lists them. Kept in step with who this phone
// can name and who is in its matches; a rating nobody needs any more stops being watched.
function watchRatingIds(){
  if(!friendMode || !cloud.user) return;
  const want = new Set([cloud.user.uid, ...people.players().map(p => p.id)]);
  for(const m of matches) for(const id of [m.playerA, m.playerB]) if(id) want.add(people.resolve(id));
  for(const [id, off] of ratingWatches) if(!want.has(id)){ off(); ratingWatches.delete(id); }
  for(const id of want) if(!ratingWatches.has(id)) ratingWatches.set(id, cloud.watch("ratings/" + id, doc => {
    const next = Object.assign({}, ratings);
    if(doc){ const { _updatedAt, ...st } = doc; next[id] = st; } else delete next[id];
    ratings = next;
    if(started) rerender();
  }, e => console.warn("[ratings]", id, e)));
}
function unwatchRatingIds(){
  for(const off of ratingWatches.values()) off();
  ratingWatches.clear();
}


// ---------- ratings ----------
// Everyone, ranked by Zargo. People who haven't played yet go last, by name, unranked.
const fmtRob = n => String(Math.round((n || 0) * 10) / 10);
function renderRatings(){
  const played = id => P(id).sessions > 0;
  const ids = ratingIds().sort((x, y) =>
    (played(y) - played(x)) || (played(x) ? P(y).zargo - P(x).zargo : 0) || nameOf(x).localeCompare(nameOf(y)));
  el.playerList.innerHTML = "";
  el.noPlayers.classList.toggle("hidden", ids.length > 0 || !people.ready);
  let rank = 0;
  ids.forEach(id => {
    const p = P(id);
    const li = document.createElement("li");
    const b = document.createElement("button");
    b.className = "prow";
    const prov = p.robustness < cfg().provisionalRacks;
    b.innerHTML = `<span class="prank"></span><span class="pname"><span></span><span class="psub"></span></span><span class="pz"></span>`;
    b.querySelector(".prank").textContent = played(id) ? ++rank : "";
    b.querySelector(".prank").after(people.avatar(id, 40));
    const nm = b.querySelector(".pname span");
    nm.textContent = p.name;
    if(people.isMe(id)) nm.insertAdjacentHTML("beforeend", ' <span class="you">you</span>');
    // Robustness in plain words; amber only for provisional. A guest says so.
    const sub = b.querySelector(".psub");
    const racks = `${fmtRob(p.robustness)} ${p.robustness === 1 ? "rack" : "racks"}`;
    sub.textContent = (!played(id) ? "not played yet" : prov ? "provisional · " + racks : racks + " behind it") +
      (p.kind === "guest" ? " · guest" : "");
    sub.classList.toggle("prov", played(id) && prov);
    const z = b.querySelector(".pz");
    z.textContent = Math.round(p.zargo);
    z.classList.toggle("unplayed", !played(id));
    ui.tap(b, () => openPerson(id));
    li.appendChild(b);
    el.playerList.appendChild(li);
  });
}
// Add player: someone scans your QR there and then, or a guest with no phone (people.addPlayer),
// then their starter rating.
ui.tap(el.addPlayerBtn, async () => {
  const id = await people.addPlayer({ title: "Add player", app: APP_ID });
  if(!id) return;
  rerender();
  // A friend may already have numbers here, from a match another member scored.
  if(hasRating(id)) return openPerson(id);
  // In friend mode only a guest's starter is yours to write; a friend plays from the start.
  const kind = (people.get(id) || {}).kind;
  if(friendMode && kind !== "guest") return;
  openPlayerForm(id, { starter: true });
});

// ---------- player form ----------
// Edit: a household person's name and colour, shared by every app, and for the owner the
// starter override and Delete. A friend's or guest's name isn't the household's to change, so
// theirs shows only the override. Starter: a new player's starter rating, the Zargo being
// Rack It's own.
const PALETTE = people.PALETTE;
let pfEditing = null, pfStarter = false, pfColour = PALETTE[5];
function openPlayerForm(id, { starter = false } = {}){
  pfEditing = id;
  pfStarter = starter;
  const p = P(id);
  if(!p) return;
  const own = p.kind === "household";
  el.pfTitle.textContent = starter ? "Starter rating for " + p.name : "Edit " + p.name;
  el.pfFields.classList.toggle("hidden", starter || !own);
  el.pfName.value = p.name;
  pfReady();
  pfColour = p.colour;
  // The starter override and Delete are the owner's; you can't delete yourself.
  el.pfZargoRow.classList.toggle("hidden", starter || !owner);
  el.pfZargo.value = Math.round(p.zargo);
  el.pfOwnerNote.classList.toggle("hidden", starter || owner);
  el.pfOwnerNote.textContent = own ? "Only the owner can change a starter rating or delete a player."
    : "Only the owner can change a starter rating.";
  if(starter) setupEstimator(id); else el.pfEst.classList.add("hidden");
  el.pfDelete.classList.toggle("hidden", starter || !own || !owner || people.isMe(id));
  el.pfShared.classList.toggle("hidden", starter || !own);
  el.pfCancel.classList.toggle("hidden", starter);
  el.pfSave.textContent = starter ? "Done" : "Save";
  el.pfNote.classList.add("hidden");
  el.pfColours.innerHTML = "";
  PALETTE.forEach(c => {
    const s = document.createElement("button");
    s.style.setProperty("--sw", c);
    s.classList.toggle("sel", c === pfColour);
    s.setAttribute("aria-label", "colour " + c);
    ui.tap(s, () => {
      pfColour = c;
      el.pfColours.querySelectorAll("button").forEach(x => x.classList.remove("sel"));
      s.classList.add("sel");
    });
    el.pfColours.appendChild(s);
  });
  el.pform.classList.remove("hidden");
}
function pfReady(){
  el.pfSave.disabled = !el.pfName.value.trim();
}
el.pfName.addEventListener("input", pfReady);
ui.tap(el.pfCancel, () => el.pform.classList.add("hidden"));
// A sign-in Gmail, and merging someone added twice, live in the sheet every app shares.
ui.tap(el.pfShared, () => {
  const id = pfEditing;
  el.pform.classList.add("hidden");
  // The sheet lets only you edit your own Cuescore link; anyone else's shows read-only.
  people.edit(id, { noun: "player", cuescore: true });
});
// Players are shared by every sidequests app, so a deleted player leaves every list and picker;
// their past matches keep their name. Owner only, behind the hold.
ui.hold(el.pfDelete, () => {
  if(!pfEditing || !owner) return;
  people.remove(pfEditing);
  el.pform.classList.add("hidden");
  rerender();
});
ui.tap(el.pfSave, async () => {
  const p = P(pfEditing);
  if(!p) return el.pform.classList.add("hidden");
  if(pfStarter){
    // Untouched, the estimate is the default start; either way it's written down, so the new
    // player shows on Ratings from now.
    const est = estUsed ? estimateZargo() : null;
    const zargo = est === null ? cfg().startZargo : est;
    if(!hasRating(p.id)){
      if(!friendMode) saveStarter(p.id, zargo);   // starters/ are the household's
      savePlayer(p.id, { zargo, robustness: 0, sessions: 0 }).catch(e => console.warn(e));
    }
  } else {
    const name = el.pfName.value.trim();
    if(p.kind === "household" && !name){ el.pfName.focus(); return; }
    const z = parseInt(el.pfZargo.value, 10);
    if(owner && Number.isFinite(z) && z !== Math.round(p.zargo)){
      const sure = await ui.sheet({ title: `Starter rating ${z}`,
        text: `${p.name}'s Zargo shows ${z} now. Rebuild ratings (under More) replays their matches from it.`,
        items: [{ label: `Set it to ${z}`, value: "yes", hold: true }] });
      if(sure !== "yes") return;
      saveStarter(p.id, z);
      savePlayer(p.id, { zargo: z }).catch(e => console.warn(e));
    }
    if(p.kind === "household") people.update(p.id, { name, colour: pfColour });
  }
  el.pform.classList.add("hidden");
  rerender();
});

// ---- starter-rating estimate (add mode only) ----
// A race to 9 finishing 9–n implies the stronger player wins racks 9/n times as
// often; Zargo's scale says 100 points apart = twice the points, so the gap is
// 100 × log2(9/n). Rough by design — it self-corrects with every rack played.
let estUsed = false;
function setupEstimator(newId){
  // Only someone who's actually played makes a yardstick.
  const ids = ratingIds().filter(id => id !== newId && hasRating(id)).sort((x, y) => nameOf(x).localeCompare(nameOf(y)));
  estUsed = false;
  el.pfEst.classList.toggle("hidden", ids.length === 0);
  if(!ids.length) return;
  el.estRef.innerHTML = "";
  ids.forEach(id => {
    const o = document.createElement("option");
    o.value = id;
    o.textContent = `${nameOf(id)} (${Math.round(P(id).zargo)})`;
    el.estRef.appendChild(o);
  });
  el.estRefScore.value = 9;
  el.estNewScore.value = 9;
  updateEstimate(false);
}
function estimateZargo(){
  const ref = P(el.estRef.value);
  if(!ref) return null;
  const rs = Math.min(9, Math.max(0.5, parseFloat(el.estRefScore.value) || 0.5));
  const ns = Math.min(9, Math.max(0.5, parseFloat(el.estNewScore.value) || 0.5));
  const gap = 100 * Math.log2(rs / ns);
  return Math.round(Math.min(900, Math.max(100, ref.zargo - gap)));
}
function updateEstimate(touched){
  if(touched) estUsed = true;
  el.estRefName.textContent = P(el.estRef.value) ? nameOf(el.estRef.value) : "—";
  const z = estimateZargo();
  el.estOut.textContent = !estUsed
    ? `Leave untouched to start at ${cfg().startZargo}.`
    : (z === null ? "" : `Starts at ${z}. Rough is fine — it self-corrects with every rack.`);
}
el.estRef.addEventListener("change", () => updateEstimate(estUsed));
el.estRefScore.addEventListener("input", () => updateEstimate(true));
el.estNewScore.addEventListener("input", () => updateEstimate(true));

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

// ---------- one match, many phones: the Game QR and seats (KIT-PLAN.md Session 8) ----------
// The Home card: someone else's live match you're in (a friend picked you at setup, or you took a
// seat). It's the invite; there are no notifications. Open shows the match.
const sideOfMe = m => sideOfUid(m, myUid());
const firstName = n => String(n || "").trim().split(/\s+/)[0] || "Someone";
const starterName = m => { const side = sideOfUid(m, m.by); return firstName(side ? sideName(m, side) : people.nameOf(m.by, "Someone")); };
function paintInCard(){
  const m = inDoc && !live && !watching ? inDoc : null;
  el.inCard.classList.toggle("hidden", !m);
  if(!m) return;
  const side = sideOfMe(m);
  el.inWho.textContent = `${starterName(m)}'s match · you're in`;
  el.inWhat.textContent = `Live · ${GAME_LABEL[gameOf(m)]}${side ? " · " + (side === "a" ? "teal" : "lilac") + " side" : ""}`;
  el.inOpen.onclick = () => openShared(m.id);
}
// A match you're a player in, started on another phone: score it too (Session 8 step 3).
function openShared(id){ resumeMatch(id); }

// Scanned a Game QR (?g=): you're in already, or you pick the guest seat that was you.
async function joinMatch(id){
  if(String(id).startsWith("t_")) return joinTour(String(id).slice(2));   // a Tournament QR (2.28.0)
  let m;
  try { m = await cloud.load("matches/" + id); }
  catch(e){ m = null; }
  if(!m || m.status !== "live"){
    return ui.sheet({ title: "That match has finished", text: "Ask them to show the QR again if there's another one on.", cancel: false,
      items: [{ label: "OK", value: true, primary: true }] });
  }
  if((m.uids || []).includes(myUid())) return openShared(id);
  const seats = ["a", "b"].filter(side => String(side === "a" ? m.playerA : m.playerB).startsWith("g_"));
  const who = starterName(m);
  // A late scorer (KIT-PLAN Session 10 step 5): a match with no scorer may take one, who isn't playing.
  const canScore = !m.scorer;
  if(!seats.length && !canScore){
    return ui.sheet({ title: `${who}'s match is full`, text: "Both sides already have a player with a phone, and someone is scoring.", cancel: false,
      items: [{ label: "OK", value: true, primary: true }] });
  }
  const sideWord = side => side === "a" ? "teal" : "lilac";
  const pickSeat = await ui.sheet({ title: `${who}'s match`,
    text: `${GAME_LABEL[gameOf(m)]} · ${lengthText(m)} · ${sideName(m, "a")} against ${sideName(m, "b")}. ` +
      (seats.length ? "Which one are you?" : "Both players have a phone.") + ` You'd be in ${who}'s Friends too.`,
    items: [...seats.map(side => ({ label: `I'm ${sideName(m, side)} · ${sideWord(side)} side`, value: side, primary: true })),
      ...(canScore ? [{ label: "Score this match", value: "score", primary: !seats.length }] : []),
      { label: "Not now", value: null }], cancel: false });
  if(!pickSeat) return;
  const me = myUid();
  if(pickSeat === "score"){
    try {
      await cloud.patch("matches/" + id, { scorer: me });
      ui.toast(`You're scoring ${who}'s match. Both players confirm a rated result.`);
      openShared(id);
    } catch(e){
      console.warn("[scorer]", e);
      ui.toast(e && e.code === "permission-denied" ? "Someone else is scoring it already." : "Couldn't start scoring: " + (e.message || e));
    }
    return;
  }
  try {
    await cloud.patch("matches/" + id, { [pickSeat === "a" ? "playerA" : "playerB"]: me, uids: [...(m.uids || []), me] });
    ui.toast(`You're in, on the ${sideWord(pickSeat)} side`);
    openShared(id);
  } catch(e){
    console.warn("[seat]", e);
    ui.toast(e && e.code === "permission-denied" ? "Someone else just took that seat." : "Couldn't take the seat: " + (e.message || e));
  }
}

// The starter's phone remembers which sides of its live matches are its guests, so when someone
// takes one by Game QR it can say who, and offer That was them for the guest's other games.
const SEATS_KEY = "rack-it.seats";
const readSeats = () => { try { return JSON.parse(localStorage.getItem(SEATS_KEY)) || {}; } catch(e){ return {}; } };
const writeSeats = v => { try { localStorage.setItem(SEATS_KEY, JSON.stringify(v)); } catch(e){} };
function rememberSeats(id, a, b){
  const g = x => String(x || "").startsWith("g_") ? x : null;
  if(!g(a) && !g(b)) return;
  writeSeats(Object.assign(readSeats(), { [id]: { a: g(a), b: g(b), at: Date.now() } }));
}
function noticeSeats(){
  const all = readSeats();
  let changed = false;
  for(const [id, sides] of Object.entries(all)){
    const m = matches.find(x => x.id === id);
    if(!m){ if(Date.now() - (sides.at || 0) > LIVE_WINDOW){ delete all[id]; changed = true; } continue; }
    for(const side of ["a", "b"]){
      const gid = sides[side], now = side === "a" ? m.playerA : m.playerB;
      if(!gid || now === gid) continue;
      sides[side] = null; changed = true;
      if(String(now).startsWith("g_")) continue;
      const who = people.nameOf(now, "Someone"), guest = (m.names && m.names[side]) || "the guest";
      ui.toast(`${firstName(who)} joined · ${side === "a" ? "teal" : "lilac"} side`);
      if(people.guests().some(g => g.id === gid)) seatOffers.push({ gid, uid: now, who, guest });
    }
    if(!sides.a && !sides.b){ delete all[id]; changed = true; }
  }
  if(changed) writeSeats(all);
}
// Asked once the phone isn't scoring: were the guest's other games theirs too?
async function offerSeats(){
  if(offering || !seatOffers.length || live || watching || !TAB_OF[current]) return;   // seatOffers first: this runs signed out before `live` exists
  offering = true;
  const o = seatOffers.shift();
  await people.claim(o.gid, { app: APP_ID, uid: o.uid, rewrite: claimRewrite,
    lead: `${firstName(o.who)} took ${o.guest}'s seat. ` }).catch(e => console.warn("[seat]", e));
  offering = false;
  if(seatOffers.length) offerSeats();
}

// The live screen's ⋯: Invite to this game shows the Game QR, which says who joined.
ui.tap(el.liveMore, async () => {
  const id = live ? live.id : watching ? watching.id : null;
  if(!id) return;
  const v = await ui.sheet({ title: "This match", items: [{ label: "Invite to this game", value: "invite" }] });
  if(v === "invite") inviteToGame(id);
}, LOOSE);
function inviteToGame(id){
  const me = people.meId();
  const qr = connect.showQR({ app: APP_ID, game: { id, title: `Join ${firstName(people.nameOf(me, "my"))}'s match` } });
  let seen = null, scorerSeen = null;
  const off = cloud.watch("matches/" + id, m => {
    if(!m) return;
    const now = [m.playerA, m.playerB];
    if(seen) now.forEach((x, i) => {
      if(x !== seen[i] && !String(x).startsWith("g_")) qr.say(`${firstName(people.nameOf(x, i ? m.names && m.names.b : m.names && m.names.a))} joined · ${i ? "lilac" : "teal"} side`);
    });
    if(seen && m.scorer && m.scorer !== scorerSeen) qr.say(`${firstName(people.nameOf(m.scorer, "Someone"))} is scoring`);
    seen = now; scorerSeen = m.scorer || null;
  }, e => console.warn("[invite]", e));
  const t = setInterval(() => { if(!document.querySelector(".cn-ov")){ clearInterval(t); off(); } }, 500);
}

// ---------- rated matches: confirming (KIT-PLAN.md Session 5) ----------
// A rated match is saved as pending, with endedBy, and moves nothing. The other player confirms it
// on their own phone: the strip above the tabs reads "Kenny 5–3 You · rated" with Confirm and Not
// right, while the scorer's says "Waiting for Melanie to confirm" with Withdraw. Confirm works the
// result out from the two ratings as they stand now and writes both ratings/ documents and the
// match in one batch. Not right and Withdraw leave it standing as a friendly.
const myUid = () => (cloud.user && cloud.user.uid) || "";
const ratedOffered = (a, b) => !!(a && b && a.uid && b.uid && a.uid !== b.uid);
const namesOr = list => list.length ? list.join(" or ") : "the other player";
// Setup's and the result card's players ({ uid, name }) who could confirm: everyone but you.
const confirmersOf = ps => ps.filter(p => p && p.uid && p.uid !== myUid()).map(p => p.name);
const sideOfUid = (m, uid) => people.resolve(m.playerA) === uid ? "a" : people.resolve(m.playerB) === uid ? "b" : null;
const uidName = (m, uid) => { const side = sideOfUid(m, uid); return side ? sideName(m, side) : people.nameOf(uid, "someone"); };
// A stored match's players with an account who didn't end it: the ones who may confirm.
const confirmers = m => (m.uids || []).filter(u => u !== m.endedBy && sideOfUid(m, u));
// Who still has to confirm: with a scorer both players sign (Session 8 step 4), one key each.
const stillToSign = m => confirmers(m).filter(u => !(m.confirms && m.confirms[u]));
const scorerOf = m => m.scorer ? firstName(people.nameOf(m.scorer, "someone")) : "";
let pendBusy = false;
function paintPendBar(){
  // TAB_OF first: the gate can paint before the rest of this script has run (top-level await).
  const ok = !!TAB_OF[current] && !live && !watching && !!myUid();
  const pending = ok ? matches.filter(m => m.status === "pending") : [];
  const ask = pending.find(m => stillToSign(m).includes(myUid()));
  const wait = ask ? null : pending.find(m => m.endedBy === myUid() || confirmers(m).includes(myUid()));
  const m = ask || wait;
  el.pendBar.classList.toggle("hidden", !m);
  if(!m) return;
  if(ask){
    const sc = boardScore(m), mine = sideOfUid(m, myUid());
    const who = side => side === mine ? "You" : sideName(m, side);
    el.pendWho.textContent = `${who("a")} ${sc.a}–${sc.b} ${who("b")} · rated` + (m.scorer ? ` · scored by ${scorerOf(m)}` : "") + daysLeft(m);
    el.pendGo.classList.remove("hidden");
    el.pendGo.onclick = () => confirmMatch(m.id);
    el.pendNo.textContent = "Not right";
    el.pendNo.onclick = () => standAsFriendly(m.id, "declinedBy");
  } else {
    const waiting = stillToSign(m).map(u => uidName(m, u));
    el.pendWho.textContent = `Waiting for ${m.scorer ? waiting.join(" and ") : namesOr(waiting)} to confirm` + daysLeft(m);
    el.pendGo.classList.add("hidden");
    // The scorer or whoever ended it may Withdraw; a player who has signed may still say Not right.
    const mine = m.endedBy === myUid();
    el.pendNo.textContent = mine ? "Withdraw" : "Not right";
    el.pendNo.onclick = () => standAsFriendly(m.id, mine ? "withdrawnBy" : "declinedBy");
  }
  el.pendWho.onclick = () => openSummary(m.id, "matches");
}
const stillPending = id => matches.find(x => x.id === id && x.status === "pending");
// A pending match nobody finished expires a week after it ended (KIT-PLAN Session 10 step 5):
// the first phone in it to see it then makes it a friendly, expired: true, as anyone in it may
// already Withdraw or say Not right. Until then the strip counts the days down.
const WEEK = 7 * 24 * 3600 * 1000;
const daysLeft = m => {
  if(typeof m.endedAt !== "number") return "";
  const d = Math.ceil((m.endedAt + WEEK - Date.now()) / (24 * 3600 * 1000));
  return d > 0 ? ` · ${d} day${d === 1 ? "" : "s"} left` : "";
};
const expiring = new Set();
function expireStale(){
  const me = myUid();
  if(!me) return;
  for(const m of matches){
    if(m.status !== "pending" || typeof m.endedAt !== "number" || m.endedAt > Date.now() - WEEK || expiring.has(m.id)) continue;
    const scorer = m.scorer === me, player = (m.uids || []).includes(me);
    if(!scorer && !player) continue;
    expiring.add(m.id);
    cloud.patch("matches/" + m.id, { status: "done", rated: false, expired: true, ...(scorer && !player ? { withdrawnBy: me } : {}) })
      .catch(e => { console.warn("[expire]", m.id, e); expiring.delete(m.id); });
  }
}
async function confirmMatch(id){
  const m = stillPending(id);
  if(!m || pendBusy || !stillToSign(m).includes(myUid())) return;
  pendBusy = true;
  try {
    // Both sign: not the last to confirm, so only your key goes in; ratings wait for the other.
    if(stillToSign(m).length > 1){
      await cloud.patch("matches/" + id, { ["confirms." + myUid()]: Date.now() });
      pendBusy = false;
      paintLiveBar();
      return;
    }
    // Friend mode reads both ratings as they stand now, rather than trust a listener to have
    // caught up: the confirm writes them, and the rules can't check the arithmetic.
    if(friendMode) for(const pid of new Set([people.resolve(m.playerA), people.resolve(m.playerB)])){
      const doc = await cloud.load("ratings/" + pid), next = Object.assign({}, ratings);
      if(doc){ const { _updatedAt, ...st } = doc; next[pid] = st; } else delete next[pid];
      ratings = next;
    }
    const a = P(people.resolve(m.playerA), m.names && m.names.a), b = P(people.resolve(m.playerB), m.names && m.names.b);
    const results = rackResults(gameOf(m), Z.matchPoints(m, cfg()).points);
    const z = Z.zargoOutcome({ za: a.zargo, zb: b.zargo, sessionsA: a.sessions, sessionsB: b.sessions,
      robustnessA: a.robustness, robustnessB: b.robustness }, results, cfg());
    const w = weightOf(results);
    await cloud.batch([
      { save: "ratings/" + a.id, data: { zargo: z.a.to, robustness: a.robustness + w, sessions: a.sessions + 1, match: id } },
      { save: "ratings/" + b.id, data: { zargo: z.b.to, robustness: b.robustness + w, sessions: b.sessions + 1, match: id } },
      { patch: "matches/" + id, data: { status: "done", zargoBefore: { a: z.a.from, b: z.b.from },
        zargoAfter: { a: z.a.to, b: z.b.to }, ratedAt: Date.now(), confirmedBy: myUid() } }
    ]);
  } catch(e){ console.warn("[confirm]", e); ui.toast("Couldn't confirm that match: " + (e.message || e)); }
  pendBusy = false;
  paintLiveBar();
}
// Not right (the opponent) or Withdraw (the scorer): it stands as a friendly, and nothing moves.
async function standAsFriendly(id, field){
  if(!stillPending(id) || pendBusy) return;
  pendBusy = true;
  try { await cloud.patch("matches/" + id, { status: "done", rated: false, [field]: myUid() }); }
  catch(e){ console.warn("[friendly]", e); ui.toast("Couldn't change that match: " + (e.message || e)); }
  pendBusy = false;
  paintLiveBar();
}

// ---------- matches ----------
// Live first, then newest (SPEC §13.5). Discarded matches don't show.
const MODE = { race: "race", fixed: "fixed racks", open: "open" };
const HCP = { off: "no handicap", scoring: "", racks: "racks handicap" };
function lengthText(s){
  const len = racesRacks(s) && s.targets ? "race to " + Math.max(s.targets.a, s.targets.b)
    : pointsGame(gameOf(s)) && s.mode === "race" && s.targets ? "race to points"
    : pointsGame(gameOf(s)) && s.racksPlanned ? s.racksPlanned + " racks"
    : MODE[s.mode] || s.mode;
  const h = rackGame(gameOf(s)) && handicapOf(s) === "off" ? "" : HCP[handicapOf(s)];
  return len + (h ? " · " + h : "");
}
// Today's matches by time, older ones by date.
function whenText(ms){
  if(!ms) return "";
  const d = new Date(ms), now = new Date();
  if(d.toDateString() === now.toDateString()) return "Today " + d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: d.getFullYear() === now.getFullYear() ? undefined : "numeric" });
}
// The score as the table saw it: racks (head start included) in a race of racks, else points.
function boardScore(s){
  const t = s.totals || { a:0, b:0 };
  return racesRacks(s) ? { a: t.racksA ?? t.a ?? 0, b: t.racksB ?? t.b ?? 0 } : { a: t.a || 0, b: t.b || 0 };
}
const isLiveNow = s => s.status === "live" && s.startedAt > Date.now() - LIVE_WINDOW;
const shownMatches = () => matches.filter(s => s.status !== "discarded")
  .sort((x, y) => (isLiveNow(y) - isLiveNow(x)) || (y.startedAt || 0) - (x.startedAt || 0));

// One row: the names and score, the winner in bold, then game, length and when. A live row
// resumes; a finished one opens its summary, which is where Delete lives (owner only).
function matchRow(s, { from = "matches" } = {}){
  const t = s.totals || {};
  const sc = boardScore(s);
  const li = document.createElement("li");
  const b = document.createElement("button");
  const on = s.status === "live";
  b.className = "hrow" + (on ? " live" : "");
  b.innerHTML = `<span class="hscore"><span></span><span class="fig"></span><span></span></span><span class="lbl hmeta"></span>`;
  const [nA, fig, nB] = b.querySelector(".hscore").children;
  nA.textContent = sideName(s, "a");
  nB.textContent = sideName(s, "b");
  fig.textContent = `${sc.a}–${sc.b}`;
  if(!on && t.winner) (t.winner === "a" ? nA : nB).classList.add("won");
  b.querySelector(".hmeta").textContent = on
    ? `Live · ${GAME_LABEL[gameOf(s)]} · rack ${Math.max(1, ...Object.keys(s.racks || {}).map(Number).filter(n => n > 0))}`
    : `${GAME_LABEL[gameOf(s)]} · ${lengthText(s)} · ${whenText(s.startedAt)}` + (t.winner ? "" : " · tied") +
      (s.status === "pending" ? " · waiting to confirm" : s.rated === false ? (s.tournament ? " · tournament" : " · friendly") : "") + (s.venue === "sessions" ? " · at Sessions" : "");
  b.setAttribute("aria-label", `${nA.textContent} ${sc.a}, ${nB.textContent} ${sc.b}. ` +
    (on ? "Live, tap to resume." : t.winner ? `${(t.winner === "a" ? nA : nB).textContent} won.` : "Tied."));
  ui.tap(b, () => on ? resumeMatch(s.id) : openSummary(s.id, from));
  li.appendChild(b);
  return li;
}

function renderMatches(){
  const rows = historyRows(shownMatches(), drills, "matches");
  el.histList.innerHTML = "";
  if(!rows.length){ el.histList.innerHTML = '<li class="empty">No matches yet.</li>'; return; }
  rows.forEach(li => el.histList.appendChild(li));
}

// Deleting a match: owner only, from its summary, behind the hold. A saved match moved
// ratings, so they're rebuilt without it.
async function deleteMatch(s){
  try { await cloud.delete("matches/" + s.id); }
  catch(e){ console.warn("[delete]", e); ui.toast("Couldn't delete that match."); return false; }
  if(Z.isRated(s)) rebuildRatings(null).catch(e => console.warn("[rebuild]", e));
  if(live && live.id === s.id){ dropLive(); el.done.classList.add("hidden"); }
  if(watching && watching.id === s.id) stopWatch();
  matches = matches.filter(x => x.id !== s.id);
  if(liveDoc && liveDoc.id === s.id) liveDoc = null;
  paintLiveBar();
  return true;
}

// ---------- a match's summary ----------
let summaryId = null, summaryFrom = "matches";
function openSummary(id, from){
  summaryId = id;
  summaryFrom = from || "matches";
  el.sumCopy.textContent = "Copy for Cuescore";
  if(renderSummary()){ show("summary"); return; }
  // Not in the watched list yet (just saved, or older than it reaches): read it once.
  cloud.load("matches/" + id).then(doc => {
    if(!doc){ ui.toast("That match is gone."); return openPage(summaryFrom); }
    matches = matches.concat([{ id, ...doc }]);
    if(renderSummary()) show("summary");
  }).catch(e => { console.warn("[summary]", e); ui.toast("Couldn't load that match."); });
}
ui.tap(el.sumBack, () => openPage(summaryFrom));

// The racks that counted (zargo.js): every Golden-Nine and Trad-Nine rack with a winner; for
// 11-Point-Nine, every rack but a last one dropped at End.
const countedRacks = s => Z.countedRacks(s, cfg());

function renderSummary(){
  const s = matches.find(x => x.id === summaryId);
  if(!s || s.status === "discarded") return false;
  const nA = sideName(s, "a"), nB = sideName(s, "b"), t = s.totals || {}, game = gameOf(s);
  el.sumWinner.textContent = s.status === "live" ? "Still being played"
    : t.winner ? `${t.winner === "a" ? nA : nB} won` : "Tied";
  el.sumMeta.textContent = `${GAME_LABEL[game]} · ${lengthText(s)} · ${whenText(s.startedAt)}` + (s.venue === "sessions" ? " · Logged at Sessions" : "")
    + (s.tournament ? ` · ${s.tournamentName || "a tournament"}${s.round ? " · " + s.round : ""}` : "");
  el.sumTour.classList.toggle("hidden", !s.tournament);
  el.sumTour.onclick = s.tournament ? () => openTour(s.tournament) : null;
  // The club's scorer goes back to the member's page in the loyalty app (KIT-PLAN Session 10 step 4).
  const clubBack = s.venue === "sessions" && s.scorer && s.scorer === myUid();
  el.sumClub.classList.toggle("hidden", !clubBack);
  if(clubBack) el.sumClub.href = `../sessions-loyalty/?member=${encodeURIComponent(people.resolve(s.playerA))}${cloud.mock ? "&mock" : ""}`;
  el.sumScore.textContent = scoreLine(s, nA, nB, t);
  const zb = s.zargoBefore, za = s.zargoAfter;
  el.sumZargo.textContent = s.tournament && s.rated === false && s.status === "done"
    ? `Counts for ${s.tournamentName || "the tournament"}: rated when it finishes.`
    : s.status === "pending"
    ? `Rated · waiting for ${namesOr(confirmers(s).map(u => uidName(s, u)))} to confirm. Ratings move once they do.`
    : s.rated === false
    ? s.expired ? "Nobody confirmed in a week, so it counts as a friendly. Ratings unchanged."
      : "Friendly · ratings unchanged" + (s.declinedBy ? ` · ${uidName(s, s.declinedBy)} said it wasn't right`
        : s.withdrawnBy ? ` · withdrawn by ${uidName(s, s.withdrawnBy)}` : "")
    : zb && za
    ? `Zargo: ${nA} ${Math.round(zb.a)} → ${Math.round(za.a)} · ${nB} ${Math.round(zb.b)} → ${Math.round(za.b)}` +
      (s.ratedBy ? ` · counted as rated by ${uidName(s, s.ratedBy)}` : "") +
      (s.tournament ? ` · rated as part of ${s.tournamentName || "a tournament"}${s.round ? ", " + s.round.toLowerCase() : ""}` : "")
    : "Zargo didn't move.";
  el.sumRacks.innerHTML = "";
  for(const { n, rec } of countedRacks(s)){
    const li = document.createElement("li");
    const left = document.createElement("span"), right = document.createElement("span");
    left.textContent = "Rack " + n;
    if(game === "league"){
      const p = leagueRackPoints(rec.balls);
      right.textContent = `${nA} ${p.a}, ${nB} ${p.b}` + (p.dead ? `, ${p.dead} dead` : "");
    } else {
      const r = rackOf(rec), p = gameRackPoints(game, r);
      right.textContent = `${r.winner === "a" ? nA : nB} · ${KIND_LABEL[r.kind] || "Win"}` +
        (pointsGame(game) ? ` · ${p.a}–${p.b}` : "");
    }
    li.append(left, right);
    el.sumRacks.appendChild(li);
  }
  if(!el.sumRacks.children.length) el.sumRacks.innerHTML = '<li><span>No racks counted</span></li>';
  el.sumCopyText.textContent = cuescoreLine(s);
  el.sumDelete.classList.toggle("hidden", !owner);
  el.sumDeleteNote.classList.toggle("hidden", owner);
  el.sumDelete.textContent = s.status === "live" ? "Hold to delete this live match" : "Hold to delete match";
  const rateable = canMakeRated(s);
  el.sumRate.classList.toggle("hidden", !rateable);
  el.sumRateNote.classList.toggle("hidden", !rateable);
  return true;
}
ui.hold(el.sumDelete, async () => {
  const s = matches.find(x => x.id === summaryId);
  if(!s || !owner) return;
  if(await deleteMatch(s)) openPage(summaryFrom);
});

// Counting a friendly as rated, later (2.24.0): the owner only, from the summary of a finished
// friendly between two accounts with a rack that counted. The setup's Rated tick is off by
// default, so a match meant to count is easily played as a friendly; this puts it right without
// asking the other player to confirm, since only the owner can. The match keeps its endedAt, so
// Rebuild replays it where it was played (zargo.js ratedOrder: ratedAt, else endedAt), and the
// ratings are rebuilt straight away, like a delete. A declined, withdrawn or expired match
// loses those marks: it stands as rated now.
function canMakeRated(s){
  if(!owner || !s || s.status !== "done" || s.rated !== false || s.tournament) return false;
  const a = people.resolve(s.playerA), b = people.resolve(s.playerB), uids = s.uids || [];
  return a !== b && uids.includes(a) && uids.includes(b) && countedRacks(s).length > 0;
}
let ratingBusy = false;
async function makeRated(s){
  if(ratingBusy || !canMakeRated(s)) return false;
  ratingBusy = true;
  el.sumRate.disabled = true;
  el.sumRate.textContent = "Counting it…";
  try {
    await cloud.patch("matches/" + s.id, { rated: true, ratedBy: myUid() });
    const marks = ["declinedBy", "withdrawnBy", "expired"].filter(k => s[k] !== undefined);
    if(marks.length) await cloud.deleteFields("matches/" + s.id, marks);
    Object.assign(s, { rated: true, ratedBy: myUid() });
    for(const k of marks) delete s[k];
    await rebuildRatings(null);
    ui.toast("Counted as rated. Ratings rebuilt.");
  } catch(e){
    console.warn("[rated]", e);
    ui.toast("Couldn't count that match: " + (e.message || e));
  }
  ratingBusy = false;
  el.sumRate.disabled = false;
  el.sumRate.textContent = "Hold to count it as rated";
  rerender();
  return true;
}
ui.hold(el.sumRate, () => {
  const s = matches.find(x => x.id === summaryId);
  if(s) makeRated(s);
});

// One line in the shape Cuescore's challenge form wants (SPEC §12.6): the two names, the
// discipline, the race and the score in racks, since Cuescore records frames.
const DISCIPLINE = { standard: "9-Ball", golden: "9-Ball (Golden Nine)", league: "9-Ball (11-Point-Nine)",
  eight: "8-Ball", tenpoint: "8-Ball (10-point)" };
function cuescoreLine(s){
  const nA = sideName(s, "a"), nB = sideName(s, "b"), t = s.totals || {}, game = gameOf(s);
  const tg = s.targets, st = startOf(s);
  const race = racesRacks(s) && tg
      ? (tg.a === tg.b ? `race to ${tg.a}` : `race to ${tg.a} v ${tg.b}`) +
        (st.a || st.b ? `, ${st.a ? nA : nB} started ${st.a || st.b} up` : "")
    : s.mode === "race" && tg ? (tg.a === tg.b ? `race to ${tg.a} points` : `race to ${tg.a} v ${tg.b} points`)
    : s.mode === "fixed" && s.racksPlanned ? `${s.racksPlanned} racks`
    : "open";
  const racksA = t.racksA ?? (rackGame(game) ? t.a : 0) ?? 0, racksB = t.racksB ?? (rackGame(game) ? t.b : 0) ?? 0;
  const points = rackGame(game) ? "" : ` (points ${t.a || 0}–${t.b || 0})`;
  const date = s.startedAt ? new Date(s.startedAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "";
  return `${nA} ${racksA}–${racksB} ${nB} · ${DISCIPLINE[game]} · ${race}${points} · ${date}`;
}
ui.tap(el.sumCopy, async () => {
  const text = el.sumCopyText.textContent;
  try {
    await navigator.clipboard.writeText(text);
    el.sumCopy.textContent = "Copied";
  } catch(e){
    // No clipboard (an older browser, or not allowed): select the line so it can be copied by hand.
    const r = document.createRange();
    r.selectNodeContents(el.sumCopyText);
    const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
    el.sumCopy.textContent = "Selected: copy it from the box";
  }
});

// ---------- a person's page ----------
// Zargo with what it means, a win record per game, their matches, and Edit (SPEC §13.4).
let personId = null;
function openPerson(id){ personId = id; if(renderPerson()) show("person"); }
ui.tap(el.perBack, () => openPage("ratings"));
ui.tap(el.perEdit, () => personId && openPlayerForm(personId));
ui.tap(el.perCueEdit, async () => {
  if(!personId) return;
  await people.edit(personId, { noun: "player", cuescore: true });
  rerender();
});

ui.tap(el.perClaim, async () => {
  if(!personId) return;
  const uid = await people.claim(personId, { app: APP_ID, rewrite: claimRewrite });
  if(uid){ personId = uid; rerender(); }
});
// That was them: every match you started with that guest in it becomes the friend's, one side and
// uids each (the rules' seatSwap). Guests play friendlies only, so no rating is replayed; a friend
// with no rating takes the guest's starter. Also run when the guest took their seat by Game QR.
// One rewrite a guest at a time: the claim and the heal below can both start one.
const claiming = new Map();
function claimRewrite(gid, uid){
  if(!claiming.has(gid)) claiming.set(gid, rewriteClaim(gid, uid).finally(() => claiming.delete(gid)));
  return claiming.get(gid);
}
async function rewriteClaim(gid, uid){
  const me = myUid();
  const rows = await cloud.list("matches", { where: owner ? ["by", "==", me] : ["uids", "array-contains", me] });
  const ops = rows.filter(m => m.by === me && (m.playerA === gid || m.playerB === gid) && !(m.uids || []).includes(uid))
    .map(m => ({ patch: "matches/" + m.id, data: { [m.playerA === gid ? "playerA" : "playerB"]: uid, uids: [...(m.uids || []), uid] } }));
  for(let i = 0; i < ops.length; i += 400) await cloud.batch(ops.slice(i, i + 400));
  const g = await cloud.load("ratings/" + gid).catch(() => null);
  if(g && Number.isFinite(g.zargo) && !(await cloud.load("ratings/" + uid).catch(() => null)))
    await cloud.save("ratings/" + uid, { zargo: g.zargo, robustness: g.robustness || 0, sessions: g.sessions || 0, from: gid });
  console.info("[claim]", gid, "→", uid, "in", ops.length, "matches");
}
// A guest claimed in another app, or on another phone: your matches with them follow, once.
let healing = false;
const healed = new Set();
async function healClaims(){
  const me = myUid();
  if(healing || !me || !started) return;
  const todo = people.claimedGuests().filter(g => !healed.has(g.id)
    && matches.some(m => m.by === me && (m.playerA === g.id || m.playerB === g.id)));
  if(!todo.length) return;
  healing = true;
  try { for(const g of todo){ healed.add(g.id); await claimRewrite(g.id, g.claimedBy); } }
  catch(e){ console.warn("[claim]", e); }
  healing = false;
}

function renderPerson(){
  const id = people.resolve(personId);
  const person = people.get(id), p = P(id);
  if(!person || !p || person.deleted) return false;
  personId = id;
  const me = people.isMe(id);
  const prov = p.robustness < cfg().provisionalRacks;
  el.scrPerson.querySelector("h1").textContent = p.name;

  el.perHead.innerHTML = `<div><div class="pername"></div><div class="perz"></div></div>`;
  el.perHead.prepend(people.avatar(id, 72));
  el.perHead.querySelector(".pername").textContent = p.name + (me ? " (you)" : "");
  el.perHead.querySelector(".perz").innerHTML = `Zargo <b>${Math.round(p.zargo)}</b><br>` +
    (p.sessions ? `robustness ${fmtRob(p.robustness)}${prov ? ' · <span class="prov">provisional</span>' : ""}` : "not played yet");
  const z = Math.round(p.zargo);
  el.perAbout.textContent = `Against someone on ${z - 100}, ${p.name} would expect to win two racks for every one. ` +
    (!p.sessions ? "It starts moving with their first rated match."
      : prov ? `Only ${fmtRob(p.robustness)} racks so far, so it still moves quickly.`
      : "It moves a little after every rated match.");

  // Cuescore: your own link is yours to set; anyone else's reads only (SPEC §13.8).
  // A friend's or guest's name isn't the household's to edit; the owner still sets their starter.
  el.perEdit.classList.toggle("hidden", person.kind !== "household" && !owner);
  // Your guest, who has since joined: That was them (KIT-PLAN.md Session 8 step 1).
  const claimable = person.kind === "guest" && !person.claimedBy;
  el.perClaim.classList.toggle("hidden", !claimable);
  el.perClaimNote.classList.toggle("hidden", !claimable);
  el.perCue.textContent = person.cuescoreId ? `Player ${person.cuescoreId}` : "Not added";
  el.perCueEdit.classList.toggle("hidden", !me || friendMode);
  el.perCueEdit.textContent = person.cuescoreId ? "Change your Cuescore link" : "Add your Cuescore link";

  const theirs = shownMatches().filter(s => people.resolve(s.playerA) === id || people.resolve(s.playerB) === id);
  el.perRecord.innerHTML = "";
  for(const game of GAME_ORDER){
    const done = theirs.filter(s => s.status === "done" && gameOf(s) === game);
    if(!done.length) continue;
    let w = 0, l = 0, d = 0;
    for(const s of done){
      const side = people.resolve(s.playerA) === id ? "a" : "b";
      const win = s.totals && s.totals.winner;
      if(!win) d++; else if(win === side) w++; else l++;
    }
    const li = document.createElement("li");
    li.innerHTML = "<span></span><span></span>";
    li.children[0].textContent = GAME_LABEL[game];
    li.children[1].textContent = `won ${w}, lost ${l}` + (d ? `, tied ${d}` : "");
    el.perRecord.appendChild(li);
  }
  if(!el.perRecord.children.length) el.perRecord.innerHTML = "<li><span>No finished matches yet</span></li>";

  paintSpot(id);
  const theirDrills = drills.filter(d => drillPlayer(d) === id);
  el.perMatches.innerHTML = "";
  historyRows(theirs, theirDrills, "person").forEach(li => el.perMatches.appendChild(li));
  if(!theirs.length && !theirDrills.length) el.perMatches.innerHTML = '<li class="empty">No matches yet.</li>';
  return true;
}

ui.tap(el.aboutBtn, () => show("about"));
ui.tap(el.aboutBack, () => openPage("more"));

// ---------- starter ratings and Rebuild ----------
// A starter rating has its own document, starters/<personId>: { zargo, setAt, setBy }, so
// every rating can be replayed from it. ratings/<id> gets the number too, so it shows at once.
async function loadStarters(){
  const out = {};
  for(const { id, _updatedAt, ...st } of await cloud.list("starters")) out[id] = st;
  return out;
}
function saveStarter(id, zargo, setBy){
  return cloud.save("starters/" + id, { zargo, setAt: Date.now(),
    setBy: setBy || (cloud.user && cloud.user.email) || null }).catch(e => console.warn("[starter]", e));
}

// Every rating replayed from the rated matches, in the order they were rated (zargo.js replay).
// Old matches' player ids are read as who they are today. Someone with no starter document
// starts where their first match found them (a starter set before starters had documents),
// or, if they've never played, at the rating they hold; Apply writes those down, and every
// player's numbers to ratings/<id>.
async function planRebuild(){
  const [all, docs] = await Promise.all([cloud.list("matches"), loadStarters()]);
  const done = all.filter(Z.isRated).map(m => Object.assign({}, m,
    { playerA: people.resolve(m.playerA), playerB: people.resolve(m.playerB) }));
  const starters = {};
  for(const [id, st] of Object.entries(docs)){
    const r = people.resolve(id), cur = starters[r];
    if(Number.isFinite(st.zargo) && (!cur || (st.setAt || 0) >= (cur.setAt || 0))) starters[r] = st;
  }
  const derived = {};
  // A match from before 2.9.0 holds the ratings it started on; a confirmed one, those it was rated on.
  const byStart = done.slice().sort((x, y) => (x.ratedAt || x.startedAt || 0) - (y.ratedAt || y.startedAt || 0));
  for(const m of byStart) for(const side of ["a", "b"]){
    const id = side === "a" ? m.playerA : m.playerB, z = m.zargoBefore && m.zargoBefore[side];
    if(!starters[id] && !derived[id] && Number.isFinite(z)) derived[id] = { zargo: z };
  }
  for(const [id, st] of Object.entries(allStats()))
    if(!starters[id] && !derived[id] && !(st.sessions > 0)) derived[id] = { zargo: st.zargo };
  const result = Z.replay(done, Object.assign({}, derived, starters), cfg());
  const stored = new Map(done.map(m => [m.id, m]));
  const moved = (x, y) => !x || !y || Math.abs(x.a - y.a) > 1e-9 || Math.abs(x.b - y.b) > 1e-9;
  const changed = result.matches.filter(m => moved(m.before, stored.get(m.id).zargoBefore) || moved(m.after, stored.get(m.id).zargoAfter));
  return { result, derived, changed, count: result.matches.length };
}
async function applyRebuild(plan){
  for(const [id, st] of Object.entries(plan.derived)) await saveStarter(id, st.zargo, "rebuild");
  for(const [id, p] of Object.entries(plan.result.players))
    await savePlayer(id, { zargo: p.zargo, robustness: p.robustness, sessions: p.sessions });
  for(const m of plan.changed)
    await cloud.patch("matches/" + m.id, { zargoBefore: m.before, zargoAfter: m.after }).catch(e => console.warn("[rebuild]", e));
  rerender();
}
// Show the change per player first; Apply writes it. With no card (after a delete), apply at once.
async function rebuildRatings(card){
  const plan = await planRebuild();
  if(!card) return applyRebuild(plan);
  el.rbInfo.textContent = `Replays ${plan.count} rated ${plan.count === 1 ? "match" : "matches"} in the order they were rated, ` +
    "from each player's starter rating. Friendlies and handicaps never enter it.";
  el.rbList.innerHTML = "";
  const ids = Object.keys(plan.result.players).filter(id => people.get(id) && !people.get(id).deleted)
    .sort((x, y) => plan.result.players[y].zargo - plan.result.players[x].zargo);
  let moves = 0;
  for(const id of ids){
    const was = P(id).zargo, now = plan.result.players[id].zargo;
    const li = document.createElement("li");
    li.innerHTML = "<span></span><span></span>";
    li.children[0].textContent = nameOf(id);
    const same = Math.round(was) === Math.round(now);
    if(!same) moves++;
    li.children[1].textContent = same ? `${Math.round(now)}, no change` : `${Math.round(was)} → ${Math.round(now)}`;
    el.rbList.appendChild(li);
  }
  if(!ids.length) el.rbList.innerHTML = "<li><span>No rated matches yet</span></li>";
  const d = Object.entries(plan.derived).filter(([id]) => people.get(id));
  el.rbNote.textContent = (d.length ? "Starter ratings taken from their first match or their current rating: " +
      d.map(([id, st]) => `${nameOf(id)} ${Math.round(st.zargo)}`).join(", ") + ". " : "") +
    `${plan.changed.length} ${plan.changed.length === 1 ? "match record changes" : "match records change"}.`;
  const anything = moves || plan.changed.length || d.length;
  el.rbApply.disabled = !anything;
  el.rbApply.textContent = anything ? "Apply" : "Nothing to change";
  el.rbApply.onclick = async () => {
    el.rbApply.disabled = true;
    el.rbApply.textContent = "Applying…";
    try { await applyRebuild(plan); el.rebuild.classList.add("hidden"); }
    catch(e){ console.warn("[rebuild]", e); ui.toast("Couldn't apply: " + (e.message || e)); el.rbApply.disabled = false; el.rbApply.textContent = "Apply"; }
  };
  el.rebuild.classList.remove("hidden");
}
ui.tap(el.rebuildBtn, async () => {
  if(!owner) return;
  el.rebuildBtn.disabled = true;
  try { await rebuildRatings(true); }
  catch(e){ console.warn("[rebuild]", e); ui.toast("Couldn't rebuild: " + (e.message || e)); }
  el.rebuildBtn.disabled = false;
});
ui.tap(el.rbCancel, () => el.rebuild.classList.add("hidden"));

// ---------- export / import ----------
async function exportAll(){
  // Friend mode exports your matches and the ratings it can read; starters are the household's.
  const [all, starters] = friendMode
    ? [(await cloud.list("matches", { where: ["uids", "array-contains", cloud.user.uid] }))
        .sort((x, y) => (y.startedAt || 0) - (x.startedAt || 0)), {}]
    : await Promise.all([cloud.list("matches", { orderBy: "startedAt", desc: true }), loadStarters()]);
  const drillRows = await listDrills();
  const tourRows = await listTours().catch(e => { console.warn("[export] tournaments", e); return []; });
  const data = {
    app: APP_ID, appVersion: APP_VERSION, exportedAt: new Date().toISOString(),
    state: { config: cfg() },
    people: people.all(),
    ratings: allStats(),
    starters,
    matches: all.map(withMatchFields),
    drills: drillRows,   // Spot 9 (2.27.0)
    tournaments: tourRows,   // 2.28.0: the ones you run or are in (all of them, for the owner)
    // Your profile, friends' cards and guests (shared/connect.js); Import restores them.
    account: await cloud.account.exportMe().catch(e => { console.warn("[export] account", e); return null; })
  };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "rack-it-" + new Date().toISOString().slice(0, 10) + ".json";
  a.click();
  URL.revokeObjectURL(a.href);
}

// Import is also the move from Fair Nine (sidequests/fair-nine/sessions) to Rack It
// (sidequests/rack-it/matches): a 1.x export carries app "fair-nine" and its matches under
// "sessions". Document ids are kept either way.
const IMPORT_APPS = ["fair-nine", "rack-it"];
let pendingImport = null;
el.importFile.addEventListener("change", async () => {
  const f = el.importFile.files[0];
  el.importFile.value = "";
  if(!f) return;
  try {
    const data = JSON.parse(await f.text());
    const list = Array.isArray(data.matches) ? data.matches : data.sessions;
    if((data.app && !IMPORT_APPS.includes(data.app)) || !data.state || !(data.ratings || data.state.players) || !Array.isArray(list))
      throw new Error("not a Rack It (or Fair Nine) export");
    const drillList = Array.isArray(data.drills) ? data.drills : [];
    const tourList = Array.isArray(data.tournaments) ? data.tournaments : [];
    pendingImport = Object.assign({}, data, { matches: list, starters: data.starters || {}, drills: drillList, tournaments: tourList });
    const yours = data.account && cloud.user && data.account.uid === cloud.user.uid;
    el.impInfo.textContent =
      `${Object.keys(data.ratings || data.state.players).length} players, ${list.length} matches` +
      (drillList.length ? `, ${drillsWord(drillList.length)}` : "") +
      (tourList.length ? `, ${tourList.length} ${tourList.length === 1 ? "tournament" : "tournaments"}` : "") +
      (data.exportedAt ? `, exported ${data.exportedAt.slice(0, 10)}` : "") +
      ". Merge adds what's missing (by match id) and never overwrites. Replace wipes the cloud data first." +
      (yours ? " Your profile and friends' cards come back too; friendships themselves can't." : "");
    el.impChoice.classList.remove("hidden");
  } catch(e){
    el.impInfo.textContent = "";
    ui.toast("Couldn't read that file: " + (e.message || e));
  }
});
ui.tap(el.impCancel, () => { pendingImport = null; el.impChoice.classList.add("hidden"); });

// Your own account's part of an export: name, photo, friends' cards, guests. Never a
// friendship, and never from someone else's file (cloud.account.importMe refuses it).
async function importAccount(imp){
  if(!imp.account || !cloud.user || imp.account.uid !== cloud.user.uid) return;
  try { await cloud.account.importMe(imp.account); } catch(e){ console.warn("[import] account", e); }
}

// An export's numbers by resolved id: `ratings` from 2.7.0, `state.players` before it (read
// the way relegacy() reads it). Call after people.adopt, so resolve() knows the file's people.
function importedRatings(imp){
  const out = {};
  for(const [old, st] of Object.entries(imp.state.players || {})){
    if(!st || !Number.isFinite(st.zargo)) continue;
    const id = people.resolve(old), cur = out[id];
    const keep = { zargo: st.zargo, robustness: st.robustness || 0, sessions: st.sessions || 0 };
    if(!cur || keep.sessions > cur.sessions || (keep.sessions === cur.sessions && id === old)) out[id] = keep;
  }
  for(const [id, st] of Object.entries(imp.ratings || {}))
    if(st && Number.isFinite(st.zargo)) out[people.resolve(id)] = { zargo: st.zargo, robustness: st.robustness || 0, sessions: st.sessions || 0 };
  return out;
}

async function writeImportedMatch(s){
  const doc = withMatchFields(s);
  delete doc.id;
  delete doc._updatedAt;
  await cloud.save("matches/" + s.id, doc);
}
async function writeImportedDrill(d){
  const { id, _updatedAt, ...doc } = d;
  await cloud.save("drills/" + id, doc);
}
async function writeImportedTour(t){
  const { id, _updatedAt, ...doc } = t;
  await cloud.save(tourPath(id), doc);
}

ui.tap(el.impMerge, async () => {
  const imp = pendingImport;
  el.impChoice.classList.add("hidden");
  if(!imp) return;
  // Names go to the shared list (`people` in exports since 1.0; older ones carry them on
  // the players); the ratings stay here.
  people.adopt(imp.people);
  people.adopt(imp.state.players);
  for(const [id, st] of Object.entries(importedRatings(imp)))
    if(!hasRating(id)) await savePlayer(id, st);
  const haveStarters = await loadStarters();
  for(const [id, st] of Object.entries(imp.starters))
    if(!haveStarters[id] && st && Number.isFinite(st.zargo)) await cloud.save("starters/" + id, st);
  const existing = new Set((await cloud.list("matches")).map(s => s.id));
  for(const s of imp.matches) if(s.id && !existing.has(s.id)) await writeImportedMatch(s);
  const haveDrills = new Set((await cloud.list("drills")).map(d => d.id));
  for(const d of imp.drills) if(d.id && !haveDrills.has(d.id)) await writeImportedDrill(d);
  const haveTours = new Set((await cloud.list("tournaments")).map(t => t.id));
  for(const t of imp.tournaments || []) if(t.id && !haveTours.has(t.id)) await writeImportedTour(t);
  await importAccount(imp);
  pendingImport = null;
  await loadState();
  try { localStorage.removeItem(BACKFILL_KEY + cloud.user.uid); } catch(e){}
  backfillUids();
  rerender();
});

ui.hold(el.impReplace, async () => {
  const imp = pendingImport;
  if(!imp || !owner) return;
  el.impChoice.classList.add("hidden");
  for(const s of await cloud.list("matches")) await cloud.delete("matches/" + s.id);
  for(const d of await cloud.list("drills")) await cloud.delete("drills/" + d.id);
  for(const t of await cloud.list("tournaments")) await cloud.delete(tourPath(t.id));
  for(const s of await cloud.list("starters")) await cloud.delete("starters/" + s.id);
  for(const s of await cloud.list("ratings")) await cloud.delete("ratings/" + s.id);
  await cloud.delete("state/main");
  ratings = {}; legacyPlayers = {}; legacyView = {};
  people.adopt(imp.people);
  people.adopt(imp.state.players);
  await cloud.save("state/main", { config: imp.state.config || Z.DEFAULT_CONFIG });
  for(const [id, st] of Object.entries(importedRatings(imp))) await savePlayer(id, st);
  for(const [id, st] of Object.entries(imp.starters))
    if(st && Number.isFinite(st.zargo)) await cloud.save("starters/" + id, st);
  for(const s of imp.matches) if(s.id) await writeImportedMatch(s);
  for(const d of imp.drills) if(d.id) await writeImportedDrill(d);
  for(const t of imp.tournaments || []) if(t.id) await writeImportedTour(t);
  await importAccount(imp);
  pendingImport = null;
  await loadState();
  try { localStorage.removeItem(BACKFILL_KEY + cloud.user.uid); } catch(e){}
  backfillUids();
  rerender();
});

if("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");

export { DAY, DEFAULT_RACKS, DRILL_LABEL, GAME_LABEL, KIND_LABEL, LIVE_POINTS, LIVE_WINDOW, P, SP, WIN_KINDS, applyGameDefaults, bankInto, cfg, confirmersOf, countedRacks, current, eightWins, expectedShareA, finishing, firstName, footHint, foulPoints, freshSetup, friendMode, gameOf, gameRackPoints, handicapOf, isDrill, isEight, isLiveNow, lastPage, leagueRackPoints, matchRow, matches, myUid, namesOr, newBanked, newRack, openPage, openPerson, openSetup, openSetupTab, openShared, openSummary, other, owner, plannedMatch, pointsGame, proposeTargets, racesRacks, rackGame, rackOf, ratedOffered, ratings, recentFor, rememberSeats, renderMatches, renderPerson, renderSetup, selfPlayable, setup, show, sideName, statsOf, whenText };
