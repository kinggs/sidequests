import { cloud } from "../shared/cloud.js";
import * as Z from "./zargo.js";
import { people } from "../shared/people.js";
import { ui } from "../shared/ui.js";
import { GAME_LABEL, LOOSE, buzz, el } from "./core.js";
import { resultFromMatch } from "./tour.js";
import { SP, plannedMatch, racesRacks, setup } from "./setup.js";
import { openSummary } from "./history.js";
import { DEFAULT_RACKS, KIND_LABEL, LIVE_POINTS, P, WIN_KINDS, bankInto, cfg, confirmersOf, eightWins, expectedShareA, firstName, foulPoints, freshSetup, friendMode, gameOf, gameRackPoints, handicapOf, isEight, lastPage, leagueRackPoints, myUid, namesOr, newBanked, newRack, openPage, other, pointsGame, rackGame, rackOf, ratedOffered, rememberSeats, show, sideName } from "./app.js";

// ---------- live session ----------
let live = null;

async function startMatch(){
  const a = SP("a"), b = SP("b");
  const plan = a && b ? plannedMatch() : null;
  if(!plan) return;
  // Not playing: you're its scorer. uids stays the players only, as the ratings rule trusts it.
  const scorer = !people.isMe(a.id) && !people.isMe(b.id) ? myUid() : null;
  const game = setup.game, handicap = setup.handicap;
  const { mode, targets, racks } = plan;
  freshSetup();
  // Beside the ids, the names as they are now and the accounts in it (KIT.md, What an app
  // stores), so the match reads without this phone's lists, and `by`, who scored it.
  const ids = [people.resolve(setup.a), people.resolve(setup.b)];
  const [nameA, nameB] = people.names(ids);
  // The Racks lever's head start: racks the underdog has already won when the match begins.
  const start = handicap === "racks" ? plan.start : null;
  const eA = expectedShareA(a.zargo, b.zargo);
  // Started from the loyalty app (?club): its id, so the club's phone knows the match, and the
  // venue, which the rules let only the club's staff set, and only as its scorer.
  const club = setup.club && scorer ? setup.club : null;
  setup.club = null;
  const fixture = setup.tour;
  setup.tour = null;
  // A fixture's accounts are the tournament's: this phone may not know the opponent.
  const uids = fixture ? ids.filter(x => fixture.uids.includes(x)) : people.uidsOf(ids);
  const id = (club && club.m) || cloud.newId();
  live = {
    id,
    game, handicap, start,
    playerA: ids[0], playerB: ids[1],
    nameA: a.name, nameB: b.name,
    H: eA / (1 - eA), eA,
    zargoBefore: { a: a.zargo, b: b.zargo },
    mode,
    targets,
    racksPlanned: mode === "fixed" ? racks : null,
    breaker: setup.breaker,
    rackNo: 1, rackAt: Date.now(),
    balls: {}, rack: newRack(), history: [],
    banked: newBanked(),
    rated: !!(setup.rated && ratedOffered(a, b)), uids,
    by: myUid(), scorer,
    rev: { n: 0, key: "" }, sent: [], phones: {}, log: {},
    autoShown: false
  };
  const s0 = startOf(live);
  await cloud.save("matches/" + id, Object.assign({
    game: live.game, handicap: live.handicap,
    playerA: ids[0], playerB: ids[1],
    names: { a: nameA || a.name, b: nameB || b.name },
    uids,
    by: (cloud.user && cloud.user.uid) || null,
    rated: live.rated,
    // Score it in Rack It (2.31.0): the fixture it plays, read back when it's saved.
    ...(fixture ? { tournament: fixture.id, fixture: fixture.key, tournamentName: fixture.name, round: fixture.round } : {}),
    ...(scorer ? { scorer } : {}),
    ...(club ? { venue: "sessions" } : {}),
    mode,
    targets,
    racksPlanned: live.racksPlanned,
    startedAt: Date.now(), endedAt: null,
    status: "live",
    zargoBefore: { a: a.zargo, b: b.zargo },
    zargoAfter: null,
    racks: {},
    totals: { a:0, b:0, racksA: s0.a, racksB: s0.b, dead:0, lead:0, winner: null }
  }, start ? { start } : {}));
  state.turn = live.breaker;   // the breaker shoots first
  rememberSeats(id, ids[0], ids[1]);
  el.done.classList.add("hidden");
  show("live");
  render();
  sync();
  followLive();
}

// live sync: the session document updates after every ball so a second phone can watch
// The rack in progress as the match document stores it.
function rackRecord(){
  return live.game === "league"
    ? { balls: live.balls, breaker: live.breaker, at: live.rackAt }
    : { winner: live.rack.winner, kind: live.rack.kind, fouls: live.rack.fouls,
        balls: live.rack.balls, pottedAt: live.rack.pottedAt, groups: live.rack.groups || { a: null },
        left: Z.ballsLeft(live.rack), breaker: live.breaker, at: live.rackAt };
}
function sync(extra){
  if(!live) return;
  const t = totals(), p = rackPoints(), r = racksWon();
  const rec = rackRecord();
  const now = { rackNo: live.rackNo, rec: JSON.parse(JSON.stringify(rec)), turn: state.turn };
  const change = describe(live.last, now);
  live.last = now;
  send(Object.assign({
    ["racks." + live.rackNo]: rec,
    turn: state.turn,
    totals: { a: t.a, b: t.b, racksA: r.a, racksB: r.b, dead: live.banked.dead + p.dead, lead: matchResult(t, r).lead, winner: null }
  }, extra || {}), change);
}

// ---------- one match, many phones: every write is a link (KIT-PLAN.md Session 8 step 3) ----------
// Every write to the live match carries rev: { n, key, was }, the next link of a chain: one more
// than the last n this phone knows, built on that key. Another phone's write moves the chain on, so
// a write built on an old link (offline, or a race lost by a second) is refused by the rules
// instead of rewinding the match. The match's watcher (followLive) then brings this phone up to
// date, and puts a single lost tap back if what it touched hasn't changed. log.<n> says who did
// what, for the echo strip; phones.<uid>.at is when each phone was last seen.
const newKey = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
function linkFields(say = ""){
  const me = myUid(), at = Date.now();
  const rev = { n: (live.rev.n || 0) + 1, key: newKey(), was: live.rev.key || "", by: me, at };
  live.rev = rev;
  return { rev, ["log." + rev.n]: { by: me, at, say, key: rev.key }, ["phones." + me]: { at } };
}
// Send a write to the live match as a link; a refusal means another phone moved it on.
function send(fields, change = {}){
  if(!live) return Promise.resolve(false);
  const link = linkFields(change.say || "");
  live.sent.push({ key: link.rev.key, n: link.rev.n, op: change.op || null, say: change.say || "" });
  if(live.sent.length > 40) live.sent.shift();
  const id = live.id;
  return cloud.patch("matches/" + id, Object.assign(fields, link)).then(() => true, e => {
    if(e && e.code === "permission-denied"){ catchUp(id); return false; }
    console.warn("[sync]", e); return false;
  });
}
// What a write did, in the echo strip's words ("7 to Gareth"), and the one change it made, so a
// refused tap can be put back if nothing else touched it.
function describe(was, now){
  if(!was) return {};
  const nm = side => side === "a" ? live.nameA : side === "b" ? live.nameB : "";
  if(now.rackNo !== was.rackNo) return { say: "Rack " + now.rackNo };
  const a = was.rec || {}, b = now.rec || {};
  const balls = [...new Set([...Object.keys(a.balls || {}), ...Object.keys(b.balls || {})])]
    .filter(k => (a.balls || {})[k] !== (b.balls || {})[k]);
  if(live.game === "league" && balls.length === 1){
    const k = balls[0], to = (b.balls || {})[k];
    return { say: to === "dead" ? `${k} dead` : to ? `${k} to ${nm(to)}` : `${k} back on the table`,
      op: { type: "ball", n: k, from: (a.balls || {})[k] || null, to: to || null } };
  }
  if(b.winner && !a.winner) return { say: `Rack to ${nm(b.winner)}${b.kind && KIND_LABEL[b.kind] ? " · " + KIND_LABEL[b.kind] : ""}` };
  if(a.winner && !b.winner) return { say: "Rack win undone" };
  for(const side of ["a", "b"]) if(((b.fouls || {})[side] || 0) > ((a.fouls || {})[side] || 0)) return { say: "Foul by " + nm(side) };
  if(balls.length === 1) return { say: (b.balls || {})[balls[0]] ? `${balls[0]} potted` : `${balls[0]} back` };
  if(b.left !== a.left && b.left != null) return { say: `${b.left} left` };
  if(b.breaker !== a.breaker) return { say: nm(b.breaker) + " breaks" };
  if(now.turn !== was.turn) return { say: nm(now.turn) + " to shoot", op: { type: "turn", from: was.turn, to: now.turn } };
  return { say: balls.length ? "Rack changed" : "" };
}
// A write's promise settles when the server answers, which offline is never: wait three seconds,
// then carry on, as the write still lands in order when the signal comes back.
const settled = p => Promise.race([p, new Promise(r => setTimeout(() => r(true), 3000))]);

// While this phone scores, it watches its own match. Another phone's link moves this one on.
function followLive(){
  if(!live) return;
  if(live.unwatch) live.unwatch();
  const id = live.id;
  live.unwatch = cloud.watch("matches/" + id, doc => { if(live && live.id === id) onLiveDoc(doc); },
    e => console.warn("[live]", e));
  seen("open");
}
function dropLive(){
  if(live && live.unwatch) live.unwatch();
  live = null;
  el.scoringFor.classList.add("hidden");
  document.documentElement.classList.remove("scoringfor");
  hideEcho();
  paintPresence();
}
// Re-read now: a refused write means the chain moved on; the watcher may not have said yet.
function catchUp(id){
  cloud.load("matches/" + id).then(doc => { if(live && live.id === id && doc) onLiveDoc(doc); }, e => console.warn("[live]", e));
}
function onLiveDoc(doc){
  if(!doc){ ui.toast("That match was deleted."); dropLive(); el.done.classList.add("hidden"); openPage(lastPage); return; }
  live.phones = doc.phones || {};
  live.log = doc.log || {};
  // A seat changed hands (a Game QR): the side's id, and the accounts in the match.
  for(const side of ["a", "b"]){
    const key = side === "a" ? "playerA" : "playerB", now = people.resolve(doc[key]);
    if(now && now !== live[key]){
      live[key] = now;
      const p = P(now, doc.names && doc.names[side]);
      if(p) live[side === "a" ? "nameA" : "nameB"] = p.name;
    }
  }
  live.uids = doc.uids || live.uids;
  paintPresence();
  if(doc.status !== "live"){
    // Another phone saved or discarded it: this phone stops scoring and says so.
    const by = doc.rev && doc.rev.by && doc.rev.by !== myUid() ? people.nameOf(doc.rev.by, "") : "";
    dropLive();
    watchOver(doc);
    if(by) el.doneBody.textContent = `${firstName(by)} ${doc.status === "discarded" ? "discarded" : "saved"} it. ` + el.doneBody.textContent;
    return;
  }
  const r = doc.rev || { n: 0, key: "" };
  // In step, or a snapshot of one of this phone's own writes arriving after its next tap.
  if((r.key || "") === (live.rev.key || "") || live.sent.some(x => x.key === r.key)) return render();
  // The chain moved on without us. Which of this phone's writes landed?
  const landedKey = s => live.log[s.n] && live.log[s.n].key === s.key;
  const lost = live.sent.filter(s => !landedKey(s));
  const base = lost.length ? lost[0].n - 1 : live.rev.n;
  const theirs = Object.entries(live.log).filter(([n, e]) => +n > base && e && e.by !== myUid()).sort((x, y) => x[0] - y[0]);
  const before = { rackNo: live.rackNo, balls: JSON.parse(JSON.stringify(live.balls)), rack: JSON.parse(JSON.stringify(live.rack)),
    turn: state.turn, breaker: live.breaker };
  const next = liveFromDoc(live.id, doc);
  if(!next) return;
  Object.assign(next, { unwatch: live.unwatch, sent: [], autoShown: live.autoShown && next.rackNo === live.rackNo });
  live = next;
  state.turn = doc.turn || live.breaker;
  // The other phone moved to the next rack (or back): this phone's rack-end card is stale.
  if(before.rackNo !== live.rackNo) el.done.classList.add("hidden");
  render();
  // One lost tap against one change of theirs: put it back if what it touched is as it was.
  if(lost.length === 1 && theirs.length <= 1 && reapply(lost[0].op)) return echo(theirs, null);
  echo(theirs, lost.length ? null : before);
  if(lost.length) ui.toast(lost.length === 1 ? "Your tap didn't count: the other phone got there first." : `Your last ${lost.length} taps didn't count.`);
}
// Put a refused tap back, if the ball or turn it changed is still as it was before it.
function reapply(op){
  if(!op || !live) return false;
  if(op.type === "ball" && live.game === "league" && (live.balls[op.n] || null) === op.from){
    push();
    if(op.to) live.balls[op.n] = op.to; else delete live.balls[op.n];
    render(); sync();
    return true;
  }
  if(op.type === "turn" && state.turn === op.from){ state.turn = op.to; render(); sync(); return true; }
  return false;
}

// ---- the echo strip: another phone changed the match in the last five seconds (ui.echo) ----
// "Melanie · 7 to Gareth" with Undo, which puts back the rack as it was before their change, as a
// normal write. A run of changes (this phone was away) is counted instead, with no Undo.
function echo(theirs, before){
  if(!theirs.length || !live) return;
  const [, e] = theirs[theirs.length - 1];
  const undo = theirs.length === 1 && before && before.rackNo === live.rackNo ? () => {
    if(!live || live.rackNo !== before.rackNo) return;
    push();
    live.balls = before.balls; live.rack = before.rack; live.breaker = before.breaker; state.turn = before.turn;
    render(); sync();
  } : null;
  // Over the presence row (there whenever another phone has written), never over a ball.
  paintPresence();
  const over = el.presence.classList.contains("hidden") ? null : el.presence.getBoundingClientRect();
  el.echo.style.top = (over ? over.top : el.matchbar.getBoundingClientRect().bottom) + "px";
  ui.echo(el.echo, { who: people.nameOf(e.by, "Someone"), say: e.say, count: theirs.length, undo });
}
function hideEcho(){ ui.echo(el.echo, null); }

// ---- light presence: when each phone in the match was last seen ----
// phones.<uid>.at, stamped on open, on hide and with every score. No heartbeat (KIT-PLAN.md).
function seen(why){
  if(!live || !myUid()) return;
  const me = myUid(), at = Date.now();
  live.phones = Object.assign({}, live.phones, { [me]: { at } });
  cloud.patch("matches/" + live.id, { ["phones." + me]: { at } }).catch(e => console.warn("[presence]", why, e));
}
document.addEventListener("visibilitychange", () => { if(document.visibilityState === "hidden") seen("hide"); });
// The avatars and "last seen" are ui.presence.
function paintPresence(){
  const n = ui.presence(el.presence, live ? live.phones : {}, { me: myUid(), name: uid => people.nameOf(uid, "Someone"), avatar: people.avatar });
  document.documentElement.classList.toggle("multi", n > 0);
}

// ---- the prototype scoring engine, wired to the session ----
// 1–7 solids, 8 black, 9 the yellow stripe. Only these are drawn: nine-ball's rack and its ball
// drop. 10–15 used to sit here for the 8-ball drop, one colour out of step with their solids.
const COLOURS = {1:"#f2c204",2:"#1b4fa0",3:"#cf1b1b",4:"#6b2fa0",5:"#e8730c",
                 6:"#0f7a3d",7:"#7a1f1f",8:"#14110f",9:"#f2c204"};
const ROWS = [[1],[2,3],[4,9,5],[6,7],[8]];
const DARK = [2, 4, 7, 8];   // balls that need a hairline ring to keep their edge on the dark ground

const state = { turn: "a" };

const nodes = {};
ROWS.forEach(row => {
  const r = document.createElement("div");
  r.className = "rackrow";
  row.forEach(n => {
    const b = document.createElement("button");
    b.className = "ball" + (n === 9 ? " striped" : "") + (DARK.includes(n) ? " darkball" : "");
    b.style.setProperty("--bc", COLOURS[n]);
    b.setAttribute("aria-label", "Ball " + n);
    if(n === 9) b.innerHTML = '<span class="stripe"></span>';
    const pip = document.createElement("span");
    pip.className = "pip";
    pip.textContent = n;
    b.appendChild(pip);
    bindBall(b, n);
    r.appendChild(b);
    nodes[n] = b;
  });
  el.rack.appendChild(r);
});

function bindBall(node, n){
  let timer = null, longFired = false, down = false, sx = 0, sy = 0;

  node.addEventListener("pointerdown", e => {
    if(!live) return;   // watch mode is read-only
    down = true; longFired = false; sx = e.clientX; sy = e.clientY;
    clearTimeout(timer);
    timer = setTimeout(() => {
      if(!down || !live) return;
      longFired = true;
      buzz([12,40,12]);
      push(); delete live.balls[n]; render(); sync();
    }, 450);
  });

  node.addEventListener("pointerup", e => {
    clearTimeout(timer);
    if(!down || !live) return;
    down = false;
    if(longFired) return;
    if(Math.abs(e.clientX - sx) > 40 || Math.abs(e.clientY - sy) > 40) return;
    buzz(9);
    push();
    cycle(n);
    render();
    sync();
  });

  node.addEventListener("pointercancel", () => { clearTimeout(timer); down = false; });
  node.addEventListener("click", e => e.preventDefault());
}

function cycle(n){
  const cur = live.balls[n];
  if(!cur)                      live.balls[n] = state.turn;
  else if(cur === state.turn)   live.balls[n] = "dead";
  else if(cur === "dead")       delete live.balls[n];
  else                          live.balls[n] = state.turn;
}

// Undo snapshots the current rack: the balls in 11-Point-Nine; fouls, the ball drop and the win elsewhere.
function push(){
  live.history.push(JSON.stringify(live.game === "league" ? live.balls : live.rack));
  if(live.history.length > 60) live.history.shift();
}
function pop(){
  const snap = JSON.parse(live.history.pop());
  if(live.game === "league") live.balls = snap; else live.rack = snap;
}

// ---- Golden-Nine and Trad-Nine: foul and win buttons ----
const winCols = { a: el.winArea.querySelector('.wincol[data-p="a"]'), b: el.winArea.querySelector('.wincol[data-p="b"]') };
const foulBtns = { a: el.winArea.querySelector('.foul[data-p="a"]'), b: el.winArea.querySelector('.foul[data-p="b"]') };

function foul(side){
  if(!live || live.game === "league" || live.rack.winner) return;
  buzz(9);
  push();
  live.rack.fouls[side]++;
  // Golden-Nine: the third foul gives 2 and the rack (1 + 1 + 2 is the win).
  if(live.game === "golden" && live.rack.fouls[side] >= 3){
    live.rack.winner = other(side);
    live.rack.kind = "fouls";
  }
  state.turn = other(side);   // ball in hand to the opponent
  render();
  sync();
}
function win(side, kind){
  if(!live || live.game === "league" || live.rack.winner) return;
  buzz(9);
  push();
  live.rack.winner = side;
  live.rack.kind = kind;
  render();
  sync();
}
// Take back the tap that ended the rack. After a resume there's no undo history, so
// work it out from the rack itself.
function undoWin(){
  if(!live || !live.rack.winner) return;
  if(live.history.length) pop();
  else {
    if(live.rack.kind === "fouls") live.rack.fouls[other(live.rack.winner)]--;
    live.rack.winner = null;
    live.rack.kind = null;
  }
  el.done.classList.add("hidden");
  render();
  sync();
}

// Intentional foul (Golden-Nine only), from a long-press on Foul: confirmed first, because
// it costs the rack and 10 points, and a second one costs the match.
function askIntentional(side){
  if(!live || live.game !== "golden" || live.rack.winner) return;
  const me = side === "a" ? live.nameA : live.nameB, them = side === "a" ? live.nameB : live.nameA;
  const second = intentionalsBy(live.banked, side) >= 1;
  resetExtra();
  el.doneTitle.textContent = "Intentional foul by " + me + "?";
  el.doneBody.textContent = `${me} loses the rack and ${them} gets ${cfg().games.golden.points.intentional}. ` +
    (second ? `It's ${me}'s second, so ${them} wins the match.` : "A second one loses the match.");
  el.doneZargo.classList.add("hidden");
  el.doneNext.textContent = "Yes, intentional foul";
  el.doneNext.onclick = () => { el.done.classList.add("hidden"); win(other(side), "intentional"); };
  el.doneNext.classList.remove("hidden");
  el.doneAnyway.classList.add("hidden");
  el.doneBack.textContent = "Cancel";
  el.doneBack.onclick = null;
  el.doneBack.classList.remove("hidden");
  el.done.classList.remove("hidden");
  buzz([12,40,12]);
}
// 8-ball: losing on the 8 — potting it early, in the wrong pocket, on a foul, scratching with
// it or driving it off the table (WPA §3.8) — is a hold on Foul on the player who did it, the
// same gesture as Golden-Nine's intentional foul, confirmed because it hands over the rack.
function askLostOnEight(side){
  if(!live || !isEight(live.game) || live.rack.winner) return;
  const me = side === "a" ? live.nameA : live.nameB, them = side === "a" ? live.nameB : live.nameA;
  resetExtra();
  el.doneTitle.textContent = me + " lost it on the 8?";
  el.doneBody.textContent = `The 8 down early, in the wrong pocket, on a foul, scratched or off the ` +
    `table — any of those give rack ${live.rackNo} to ${them}.`;
  el.doneZargo.classList.add("hidden");
  el.doneNext.textContent = `Yes, ${them} wins it`;
  el.doneNext.onclick = () => { el.done.classList.add("hidden"); win(other(side), "foul8"); };
  el.doneNext.classList.remove("hidden");
  el.doneAnyway.classList.add("hidden");
  el.doneBack.textContent = "Cancel";
  el.doneBack.onclick = null;
  el.doneBack.classList.remove("hidden");
  el.done.classList.remove("hidden");
  buzz([12,40,12]);
}
const intentionalsBy = (banked, side) =>
  banked.points.filter(p => p.kind === "intentional" && p.winner === other(side)).length;

["a","b"].forEach(side => {
  const f = foulBtns[side];
  let timer = null, longFired = false, down = false, sx = 0, sy = 0;
  f.addEventListener("pointerdown", e => {
    if(!live) return;   // watch mode is read-only
    down = true; longFired = false; sx = e.clientX; sy = e.clientY;
    clearTimeout(timer);
    if(live.game === "golden" || isEight(live.game)) timer = setTimeout(() => {
      if(!down || !live) return;
      longFired = true;
      if(isEight(live.game)) askLostOnEight(side); else askIntentional(side);
    }, 600);
  });
  f.addEventListener("pointerup", e => {
    clearTimeout(timer);
    if(!down || !live) return;
    down = false;
    if(longFired) return;
    if(Math.abs(e.clientX - sx) > 40 || Math.abs(e.clientY - sy) > 40) return;
    foul(side);
  });
  f.addEventListener("pointercancel", () => { clearTimeout(timer); down = false; });
  f.addEventListener("click", e => e.preventDefault());
  f.addEventListener("contextmenu", e => e.preventDefault());
  winCols[side].querySelectorAll(".win").forEach(b => ui.tap(b, () => {
    if(!live || live.game === "league") return;
    win(side, WIN_KINDS[live.game][+b.dataset.i][0]);
  }, LOOSE));
});

// The ball drop, nine-ball only: 1–5 over 6–9, a log for replays and never the score — potting
// the 9 doesn't win the rack, and a potted ball doesn't change the shooter. Tapping a ball pots
// it for whoever is shooting and it leaves the strip; tapping its empty slot puts it back.
// 8-ball had fourteen of these cells and a group label a row, and keeping up with them mid-rack
// was hopeless: an 8-ball rack is now counted once, on the rack-end card (SPEC §2.4).
const dropCells = {};
const striped = n => n >= 9;
function dropCell(n, into, cells){
  const cell = document.createElement("button");
  cell.className = "dcell";
  cell.innerHTML = `<span class="ball${striped(n) ? " striped" : ""}${DARK.includes(n) ? " darkball" : ""}">${striped(n) ? '<span class="stripe"></span>' : ""}<span class="pip">${n}</span></span>`;
  cell.querySelector(".ball").style.setProperty("--bc", COLOURS[n]);
  ui.tap(cell, () => dropBall(n), LOOSE);
  into.appendChild(cell);
  cells[n] = cell;
}
function dropGroup(){
  const g = document.createElement("div");
  g.className = "dgroup";
  el.drop.appendChild(g);
  return g;
}
function dropRow(into){
  const r = document.createElement("div");
  r.className = "drow";
  into.appendChild(r);
  return r;
}
const dropNine = dropGroup();
dropNine.id = "dropNine";
[[1, 2, 3, 4, 5], [6, 7, 8, 9]].forEach(row => {
  const r = dropRow(dropNine);
  row.forEach(n => dropCell(n, r, dropCells));
});
function dropBall(n){
  if(!live || live.game === "league" || live.rack.winner) return;   // watching, or the rack is over
  buzz(9);
  push();
  if(live.rack.balls[n]){ delete live.rack.balls[n]; delete live.rack.pottedAt[n]; }
  else { live.rack.balls[n] = state.turn; live.rack.pottedAt[n] = Date.now(); }
  render();
  sync();
}
function paintDrop(rack){
  for(let n = 1; n <= 9; n++){
    const by = rack.balls[n];
    dropCells[n].classList.toggle("gone", !!by);
    dropCells[n].setAttribute("aria-label", by ? `Ball ${n}, potted. Tap to put it back` : `Ball ${n}`);
  }
}

// Paint the foul and win buttons for a game and a rack, live or watched. Each win column is
// captioned with its player, so nobody maps a column back to the score head.
function paintWinArea(game, rack, nA, nB){
  ["a","b"].forEach(side => {
    const col = winCols[side];
    const f = foulBtns[side];
    const n = rack.fouls[side];
    f.classList.toggle("has", n > 0);
    // Golden-Nine shows what the fouls gave away; Trad-Nine only counts them.
    f.innerHTML = game === "golden" && n ? `Foul <small>${n} · gave ${foulPoints(n)}</small>` : `Foul <small>${n}</small>`;
    f.setAttribute("aria-label", `Foul by ${side === "a" ? nA : nB}, ${n} this rack`);
    col.querySelector(".wincap").textContent = (side === "a" ? nA : nB) + " wins it";
    col.querySelectorAll(".win").forEach(b => {
      const [kind, label] = WIN_KINDS[game][+b.dataset.i];
      const pts = game === "golden" ? cfg().games.golden.points[kind] : null;
      b.innerHTML = pts ? `${label} <small>+${pts}</small>` : label;
      b.classList.toggle("chosen", rack.winner === side && rack.kind === kind);
      // WPA and CSI spot the 8 on the break and play on, so there's no button for it.
      b.classList.toggle("hidden", kind === "eight" && !eightWins(game));
    });
  });
}

function setTurn(p){
  if(!live || state.turn === p) return;
  buzz(16);
  state.turn = p;
  render();
  sync();
}
ui.tap(el.sideA, () => setTurn("a"), LOOSE);
ui.tap(el.sideB, () => setTurn("b"), LOOSE);

el.undo.addEventListener("click", () => {
  if(!live || !live.history.length) return;
  buzz(9);
  pop();
  render();
  sync();
});

el.breakFlip.addEventListener("click", () => {
  if(!live) return;
  live.breaker = live.breaker === "a" ? "b" : "a";
  render();
  sync();
});

el.next.addEventListener("click", rackComplete);
el.doneBack.addEventListener("click", () => { el.done.classList.add("hidden"); });

ui.hold(el.end, () => endMatch(), {
  tap: { when: () => !!watching, run: () => stopWatch() },
  holding: on => { if(!watching) el.end.querySelector("small").textContent = on ? "holding…" : "hold"; }
});

// Points in the rack in progress. In Trad-Nine a "point" is a rack won, so totals are racks.
function rackPoints(){
  if(!live) return { a:0, b:0, dead:0 };
  return live.game === "league" ? leagueRackPoints(live.balls) : gameRackPoints(live.game, live.rack);
}
function totals(){
  const p = rackPoints();
  return { a: live.banked.a + p.a, b: live.banked.b + p.b };
}
// Racks on the board: any head start, the racks banked, and the rack in progress once it has
// a winner. An 11-Point-Nine rack has one once the table is clear, or when `bank` says it's
// about to be banked as it stands; it goes to whoever took more of its live points.
const startOf = ctx => (ctx && ctx.start) || { a:0, b:0 };
function racksWon(bank){
  let w = null;
  if(live.game !== "league") w = live.rack.winner;
  else if(bank || resolvedCount() === 9){ const p = rackPoints(); w = p.a > p.b ? "a" : p.b > p.a ? "b" : null; }
  const s = startOf(live);
  return { a: s.a + live.banked.racksA + (w === "a" ? 1 : 0), b: s.b + live.banked.racksB + (w === "b" ? 1 : 0) };
}
// The same after banking, when the rack in progress no longer counts.
function bankedRacks(){
  const s = startOf(live);
  return { a: s.a + live.banked.racksA, b: s.b + live.banked.racksB };
}
const clamp1 = v => Math.max(-1, Math.min(1, v));

// One shape for every mode, so the bar reads the same whatever you're playing.
// Each player has a quota; the bar shows the gap between the two players' progress
// towards their own quota, as a share of the session ("MEL +26%"). pos runs -1..+1
// and is negative when player A — the left side — is ahead.
//   race:  the quotas are the targets. "Ahead" means closest to your own target, since
//          that decides the session and can disagree with the adjusted lead once targets
//          are rounded or edited.
//   fixed: each player's expected share of the live points over the planned racks.
//   open:  the same over the racks played so far — at least the default five, so an
//          early whitewash reads +40%, as it would in a five-rack race, not +200%.
// In fixed and open the gap is the adjusted lead divided by a positive constant, so the
// leader here is always the player who would win if the session stopped now.
//   Golden-Nine: a rack is worth 4 to 10, so the session's size is the points scored so far,
//          shared out by the expected rack-win share — floored at a plain win per planned
//          rack, so an early rack reads +40% as it does in 11-Point-Nine rather than +100%.
function quotas(ctx, t){
  const q8 = eightQuotas(ctx);
  if(q8) return q8;
  if(ctx.mode === "race") return ctx.targets && ctx.targets.a && ctx.targets.b ? ctx.targets : null;
  const racks = ctx.mode === "fixed" ? (ctx.racksPlanned || DEFAULT_RACKS)
    : Math.max(DEFAULT_RACKS, ctx.rackNo || 1);
  const pts = gameOf(ctx) === "golden"
    ? Math.max(t.a + t.b, cfg().games.golden.points.win * racks)
    : LIVE_POINTS() * racks;
  return { a: pts * ctx.eA, b: pts * (1 - ctx.eA) };
}
// Ten-Point-Eight's scoring handicap can't be a share of the rack's points, because the loser
// keeps their own balls: a quota is expected points a rack times the racks (zargo.js
// expectedEightPoints), and the winner is whoever finishes further past their own. Over a race
// to points the quota is simply the target. Null for any other game or lever.
// `racks` overrides the count the quota covers. The panels want the whole match — "10 of 43" is
// what you are playing for — but anything that decides who is ahead or who won has to pass the
// racks actually played (racksScored), or the spot is measured against racks nobody played.
function eightQuotas(ctx, racks){
  if(gameOf(ctx) !== "tenpoint" || handicapOf(ctx) !== "scoring" || !ctx.eA) return null;
  if(ctx.mode === "race") return ctx.targets && ctx.targets.a && ctx.targets.b ? ctx.targets : null;
  const n = racks !== undefined ? racks
    : ctx.mode === "fixed" ? (ctx.racksPlanned || DEFAULT_RACKS)
    : Math.max(DEFAULT_RACKS, ctx.rackNo || 1);
  return Z.eightQuota(ctx.eA, n, cfg());
}
// Racks whose points are on the board: the racks won by each side, less any head start, which is
// given rather than played. Every 8-ball rack has a winner, so this is the racks played.
function racksScored(ctx){
  const s = startOf(ctx), r = ctx.racks || { a: s.a, b: s.b };
  return Math.max(0, (r.a - s.a) + (r.b - s.b));
}
// The bar for Ten-Point-Eight's scoring handicap, in the same terms the match is decided in: the
// gap between the two shortfalls against a quota covering the racks played. It has to be this
// and not the ratio the other quota games use, because the ratio can name a different leader
// than the result — and a bar that disagrees with the final card is how you lose trust in both.
function eightSpotLead(t, ctx){
  if(gameOf(ctx) !== "tenpoint" || handicapOf(ctx) !== "scoring" || !ctx.eA) return null;
  if(ctx.mode === "race") return null;   // a race is a plain target; the generic bar reads it
  const played = racksScored(ctx);
  if(played < 1) return null;            // nothing banked yet, so there is no lead to show
  const d = Z.eightLead(t, eightQuotas(ctx, played));
  if(!d) return { pos: 0, num: "", aAhead: false };
  const n = Math.abs(d);
  // Full swing at a rack's winning points clear, the same size plainLead uses for this game.
  return { pos: clamp1(d / cfg().games.tenpoint.points.winner),
           num: n + (n === 1 ? " point" : " points"), aAhead: d < 0 };
}
// Handicap off: plain scores in the panels and a plain lead on the bar — racks in Trad-Nine,
// points in the games scored by points — full swing at a lead the size of the race, or of
// one player's share of the match.
function plainLead(t, ctx){
  const byRacks = racesRacks(ctx);
  const s = byRacks ? (ctx.racks || { a:0, b:0 }) : t;
  const d = s.b - s.a;   // positive means B is ahead
  if(!d) return { pos: 0, num: "", aAhead: false };
  const aAhead = d < 0, n = Math.abs(d);
  const race = ctx.mode === "race" && ctx.targets;
  const perRack = byRacks ? 1 : gameOf(ctx) === "golden" ? cfg().games.golden.points.win
    : gameOf(ctx) === "tenpoint" ? cfg().games.tenpoint.points.winner : LIVE_POINTS() / 2;
  const size = race ? Math.max(ctx.targets.a, ctx.targets.b)
    : perRack * Math.max(DEFAULT_RACKS, ctx.racksPlanned || ctx.rackNo || 1);
  const met = race && (s.a >= ctx.targets.a || s.b >= ctx.targets.b);
  const unit = byRacks ? (n === 1 ? " rack" : " racks") : (n === 1 ? " point" : " points");
  return { pos: met ? Math.sign(d) : clamp1(d / size), num: n + unit, aAhead };
}
function leadState(t, ctx){
  const tied = { pos: 0, num: "", aAhead: false };
  if(handicapOf(ctx) === "off") return plainLead(t, ctx);
  // The Racks lever: a race in racks. A head start reads as the shorter target it is, so
  // both ways of writing the same handicap show the same bar.
  if(handicapOf(ctx) === "racks"){
    const s = startOf(ctx), r = ctx.racks || { a: s.a, b: s.b };
    t = { a: r.a - s.a, b: r.b - s.b };
    ctx = Object.assign({}, ctx, { mode: "race", targets: ctx.targets && { a: ctx.targets.a - s.a, b: ctx.targets.b - s.b } });
  }
  const spot = eightSpotLead(t, ctx);
  if(spot) return spot;
  const q = quotas(ctx, t);
  if(!q) return tied;
  const fA = t.a / q.a, fB = t.b / q.b;
  const share = fB - fA;   // shares of the session; positive means B is ahead
  if(Math.abs(share) < 0.005) return tied;
  const aAhead = share < 0;
  if(ctx.mode === "race" && (fA >= 1 || fB >= 1)) return { pos: aAhead ? -1 : 1, num: "target met", aAhead };
  // Full swing at a quarter of the session clear, damped by how much has been played.
  // With a big handicap the weaker player's quota is short, so one early ball is a
  // huge slice of it — true, but it proves little, and an undamped bar lurches on it.
  const done = Math.min(1, (fA + fB) / 2);
  const pct = Math.min(100, Math.round(Math.abs(share) * 100));
  return { pos: clamp1(share / 0.25 * done), num: pct + "%", aAhead };
}

// The lead in two places: the rail fills from the centre towards the leader in their colour,
// and the match bar names them with the number ("Gareth +12%", "+6 points", "target met"),
// so the lead never rests on colour alone. Tied leaves both empty. `num` overrides the
// number (Golden-Nine's handicapped points, below).
function paintLead(t, ctx, nA, nB, num){
  const s = leadState(t, ctx);
  const side = s.aAhead ? "a" : "b";
  const text = s.num ? (num !== undefined ? num : /^\d/.test(s.num) ? "+" + s.num : s.num) : "";
  el.lead.textContent = "";
  if(s.num) el.lead.append(leadPart(s.aAhead ? nA : nB), " ", leadPart(text));
  el.lead.className = "lead" + (s.num ? " " + side : "");
  // a sliver stays visible when it's close
  const w = s.pos ? Math.max(3, Math.abs(s.pos) * 50) : 0;
  el.leadFill.style.left = (s.pos < 0 ? 50 - w : 50) + "%";
  el.leadFill.style.width = w + "%";
  el.leadFill.classList.toggle("b", s.pos > 0);
}
function leadPart(text){ const x = document.createElement("span"); x.textContent = text; return x; }
// The match bar's left label: the rack, "of N" when fixed, dead balls in 11-Point-Nine when
// there are any, and the points when a race is counted in racks.
function paintMatchBar(rackNo, planned, dead, pts){
  el.rackNo.textContent = `Rack ${rackNo}` + (planned ? ` of ${planned}` : "") +
    (dead ? ` · ${dead} dead` : "") + (pts ? ` · ${pts} pts` : "");
}
// Each player by initial, or by more letters when both share one: the break chip names a player
// in very little room.
function initials(nA, nB){
  const k = [...String(nA)][0] === [...String(nB)][0] ? 3 : 1;
  const short = n => [...String(n)].slice(0, k).join("");
  return { a: short(nA), b: short(nB) };
}
// The break chip names the breaker by initial, or by more letters when both share one.
function breakLabel(breaker, nA, nB){
  const short = n => initials(nA, nB)[n];
  el.breakFlip.textContent = `Break ⇄ ${short(breaker === "b" ? "b" : "a")}`;
  el.breakFlip.setAttribute("aria-label", `${breaker === "b" ? nB : nA} breaks. Tap to change`);
}

// In race mode each panel carries that player's own run-in, next to their score.
const needText = (got, tgt) => got >= tgt ? "target met" : `needs ${tgt - got} of ${tgt}`;
function resolvedCount(){
  let r = 0;
  for(let k = 1; k <= 9; k++) if(live.balls[k]) r++;
  return r;
}
// A race is over once either player meets their target: in racks for a race in racks (with the
// rack in progress, `bank` as in racksWon), otherwise in points.
function targetReached(t, bank){
  if(live.mode !== "race" || !live.targets) return false;
  const s = racesRacks(live) ? racksWon(bank) : t;
  return s.a >= live.targets.a || s.b >= live.targets.b;
}

// The rack-end card is one element reused by every question the live screen asks, so each card
// clears the extra row (Ten-Point-Eight's group chips and ball stepper) before drawing itself.
function resetExtra(){
  el.doneExtra.innerHTML = "";
  el.doneExtra.classList.add("hidden");
}

function rackComplete(){
  if(!live) return;
  const p = rackPoints();
  const sum = p.a + p.b + p.dead;
  const need = LIVE_POINTS();
  const t = totals();
  const finished = targetReached(t, true) ||
    (live.mode === "fixed" && live.banked.racks + 1 >= live.racksPlanned);
  const goOn = finished ? () => { bankRack(); declare(); } : () => { bankRack(); nextRack(); };
  const goOnLabel = finished ? "Declare the result" : "Start rack " + (live.rackNo + 1);

  if(sum !== need){
    // Soft warning: the total is almost always a mis-tap, but real racks go odd
    // (a ball off the table, a ball nobody saw drop), so let it through on purpose.
    const left = 9 - resolvedCount();
    resetExtra();
    el.doneTitle.textContent = left
      ? left + (left === 1 ? " ball still on the table" : " balls still on the table")
      : "That's " + sum + ", not " + need;
    el.doneBody.innerHTML = `${live.nameA} ${p.a}, ${live.nameB} ${p.b}, ${p.dead} dead — ` +
      `<span class="warn">${sum}</span> instead of ${need}. ` +
      (left ? `Bank it now and this rack counts as it stands.`
            : `Usually a mis-tap, so it's worth a look. If the rack really did play out that way, ` +
              `bank it as it stands.`);
    el.doneNext.textContent = "Back to the rack";
    el.doneNext.onclick = () => { el.done.classList.add("hidden"); };
    el.doneNext.classList.remove("hidden");
    el.doneAnyway.className = "ghost warnbtn";
    el.doneAnyway.textContent = finished ? "Bank it and declare" : "Bank it anyway";
    el.doneAnyway.onclick = goOn;
    el.doneAnyway.classList.remove("hidden");
    el.doneBack.classList.add("hidden");
  } else {
    resetExtra();
    el.doneTitle.textContent = "Rack " + live.rackNo + " done";
    el.doneBody.textContent = `${live.nameA} ${p.a}, ${live.nameB} ${p.b}, ${p.dead} dead. Adds up to ${need}.`;
    el.doneNext.textContent = goOnLabel;
    el.doneNext.onclick = goOn;
    el.doneNext.classList.remove("hidden");
    el.doneAnyway.classList.add("hidden");
    el.doneBack.textContent = "Back to the rack";
    el.doneBack.onclick = null;
    el.doneBack.classList.remove("hidden");
  }
  el.doneZargo.classList.add("hidden");
  el.done.classList.remove("hidden");
  buzz([18,60,18]);
}

// Every game but 11-Point-Nine: a win tap (or a third Golden-Nine foul, or a hold on Foul)
// ends the rack. No 11-point check, straight to the next rack, with the tap still undoable
// from here. In Ten-Point-Eight the card also carries the rack's one open question: the
// loser's group, and how many of their balls are down.
function gameRackEnd(){
  if(!live || !live.rack.winner) return;
  const w = live.rack.winner, wName = w === "a" ? live.nameA : live.nameB;
  const l = other(w), lName = l === "a" ? live.nameA : live.nameB;
  const p = rackPoints(), t = totals(), r = racksWon();
  const forfeit = live.game === "golden" && live.rack.kind === "intentional" &&
    intentionalsBy(live.banked, other(w)) >= 1;
  const finished = forfeit || targetReached(t) ||
    (live.mode === "fixed" && live.banked.racks + 1 >= live.racksPlanned);
  // Ten-Point-Eight's one count: how many of the loser's own balls were left on the table. It
  // decides their points, so the card asks before it lets the next rack start.
  const ten = live.game === "tenpoint";
  const left = ten ? Z.ballsLeft(live.rack) : null;
  const askLeft = ten && left === null;

  resetExtra();

  el.doneTitle.textContent = `Rack ${live.rackNo} to ${wName}`;
  el.doneBody.textContent = forfeit
    ? `A second intentional foul by ${w === "a" ? live.nameB : live.nameA}, so ${wName} wins the match.`
    : askLeft
    ? `${KIND_LABEL[live.rack.kind] || "Win"}. Count ${lName}'s own balls still on the table — ` +
      `every one of theirs that's down is a point to them.`
    : ten
    ? `${live.nameA} ${p.a} · ${live.nameB} ${p.b} — ${left} of ${lName}'s left, ${7 - left} down. ` +
      `Match ${t.a}–${t.b}, racks ${r.a}–${r.b}.`
    : live.game === "golden"
    ? `${KIND_LABEL[live.rack.kind]}: ${live.nameA} +${p.a}, ${live.nameB} +${p.b}. ` +
      `Match ${t.a}–${t.b}, racks ${r.a}–${r.b}.`
    : `${KIND_LABEL[live.rack.kind]}. Racks ${live.nameA} ${r.a}, ${live.nameB} ${r.b}.`;
  if(ten) paintBallsLeft(lName, left);
  el.doneZargo.classList.add("hidden");
  el.doneNext.textContent = finished ? "Declare the result" : "Start rack " + (live.rackNo + 1);
  el.doneNext.onclick = () => { bankRack(); finished ? lastRackBanked() : nextRack(); };
  el.doneNext.classList.toggle("hidden", askLeft);   // the count comes first: it is the loser's score
  el.doneAnyway.classList.add("hidden");
  el.doneBack.textContent = "Undo that";
  el.doneBack.onclick = undoWin;
  el.doneBack.classList.remove("hidden");
  el.done.classList.remove("hidden");
  buzz([18,60,18]);
}

// Ten-Point-Eight's rack-end card: eight numbers, 0 to 7, for the loser's own balls still on
// the table. One tap, and it can be re-tapped while the card is up; Undo covers it too, because
// push() snapshots the whole rack.
function paintBallsLeft(lName, left){
  el.doneExtra.classList.remove("hidden");
  const cap = document.createElement("p");
  cap.className = "cap";
  cap.textContent = `${lName}'s own balls left on the table`;
  const nums = document.createElement("div");
  nums.className = "nums";
  for(let n = 0; n <= 7; n++){
    const b = document.createElement("button");
    b.textContent = n;
    b.classList.toggle("sel", n === left);
    b.setAttribute("aria-label", `${n} of ${lName}'s balls left, so ${7 - n} down and ${7 - n} to them`);
    ui.tap(b, () => setBallsLeft(n), LOOSE);
    nums.appendChild(b);
  }
  el.doneExtra.append(cap, nums);
}
function setBallsLeft(n){
  if(!live || live.game !== "tenpoint" || !live.rack.winner || n < 0 || n > 7) return;
  buzz(9);
  push();
  live.rack.left = n;
  render();
  sync();
  gameRackEnd();
}

// Golden-Nine's and Ten-Point-Eight's scheduled racks can end level; both settle that with one
// more rack.
function lastRackBanked(){
  const t = { a: live.banked.a, b: live.banked.b };
  if(!pointsGame(live.game) || live.mode !== "fixed" || matchResult(t, bankedRacks()).winner !== null) return declare();
  resetExtra();
  el.doneTitle.textContent = `Tied after ${live.banked.racks} racks`;
  el.doneBody.textContent = `${live.nameA} ${t.a}, ${live.nameB} ${t.b}. ` +
    `${GAME_LABEL[live.game]} settles a tie with one more rack.`;
  el.doneZargo.classList.add("hidden");
  el.doneNext.textContent = "Play a deciding rack";
  el.doneNext.onclick = () => {
    live.racksPlanned++;
    nextRack({ racksPlanned: live.racksPlanned });
  };
  el.doneNext.classList.remove("hidden");
  el.doneAnyway.classList.add("hidden");
  el.doneBack.textContent = "Call it a tie";
  el.doneBack.onclick = declare;
  el.doneBack.classList.remove("hidden");
  el.done.classList.remove("hidden");
}

function bankRack(){
  sync();  // final write of the completed rack, before it moves into banked
  bankInto(live.banked, live.game, rackPoints(), live.game === "league" ? null : live.rack);
}

function nextRack(extra){
  // Golden-Nine: the winner of the last rack breaks. 11-Point-Nine and Trad-Nine alternate.
  const last = live.banked.points[live.banked.points.length - 1];
  live.balls = {};
  live.rack = newRack();
  live.history = [];
  live.rackNo++;
  live.rackAt = Date.now();
  live.breaker = live.game === "golden" && last && last.winner ? last.winner
    : live.breaker === "a" ? "b" : "a";   // flip via the meta button
  state.turn = live.breaker;
  live.autoShown = false;
  el.done.classList.add("hidden");
  render();
  sync(extra);
}

function endMatch(){
  if(!live) return;
  if(live.game !== "league") return endGameMatch();
  const p = rackPoints();
  const resolved = resolvedCount();

  // A complete, correct rack that just hasn't been banked still counts, no questions.
  if(resolved === 9 && p.a + p.b + p.dead === LIVE_POINTS()){ bankRack(); return finishMatch(true); }
  // Nothing tapped in this rack, so there's nothing to lose by dropping it.
  if(resolved === 0) return finishMatch(false);
  // Part-played, or all nine down but not adding up: ask rather than bin it quietly.
  askAboutPartRack(p, resolved);
}

// Every game but 11-Point-Nine: a rack with a winner counts; one without has no result, so it's
// dropped, and End says so when fouls were already given in it.
// Racks still unplayed once the rack in progress is settled. Only a fixed length has a count;
// a race is "unfinished" until someone meets their target, and an Open match never is, because
// it ends exactly when the scorer says it does.
function racksLeft(){
  if(live.mode !== "fixed") return 0;
  return Math.max(0, (live.racksPlanned || DEFAULT_RACKS) - (live.banked.racks + (live.rack.winner ? 1 : 0)));
}
function moreToPlay(){
  if(live.mode === "fixed") return racksLeft() > 0;
  if(live.mode === "race" && live.targets) return !targetReached(totals(), true);
  return false;
}
// What's left, for the End card. Empty when the match is at its full length.
function leftToPlayText(){
  if(live.mode === "fixed"){
    const n = racksLeft(), planned = live.racksPlanned || DEFAULT_RACKS;
    return n ? `That leaves ${n} of the ${planned} racks unplayed.` : "";
  }
  return moreToPlay() ? "Neither of you has reached the target yet." : "";
}

// End is a hold, and a hold is easy to land by accident: the first real 8-ball match was ended
// on rack two of five by a stray press, and before 2.2.4 that took no confirmation at all when
// the rack in progress was untouched. Ending early can't be undone from the table, so ask
// whenever the match still has racks in it, or the rack in progress would be dropped with
// fouls in it. A match already at its full length still ends on the hold alone, as it did.
// (11-Point-Nine goes through endMatch, not here, and is deliberately untouched: CLAUDE.md
// requires it to behave identically, same taps, same numbers.)
function endGameMatch(){
  const f = live.rack.fouls, drops = !live.rack.winner && !!(f.a || f.b);
  const go = () => { const banked = !!live.rack.winner; if(banked) bankRack(); finishMatch(banked); };
  if(!moreToPlay() && !drops) return go();

  const p = rackPoints();
  resetExtra();
  el.doneTitle.textContent = "End the match?";
  el.doneBody.textContent = [
    live.rack.winner ? `Rack ${live.rackNo} has a winner, so it counts.`
      : drops ? `Rack ${live.rackNo} has no winner yet, so it's dropped` +
          (live.game === "golden" && (p.a || p.b)
            ? `, with the foul points in it (${live.nameA} +${p.a}, ${live.nameB} +${p.b}).` : ".")
      : `Rack ${live.rackNo} hasn't been scored yet, so there's nothing in it to lose.`,
    leftToPlayText()
  ].filter(Boolean).join(" ");
  el.doneNext.textContent = drops ? "End without rack " + live.rackNo : "End the match";
  el.doneNext.onclick = go;
  el.doneNext.classList.remove("hidden");
  el.doneAnyway.classList.add("hidden");
  el.doneZargo.classList.add("hidden");
  el.doneBack.textContent = "Back to the rack";
  el.doneBack.onclick = null;
  el.doneBack.classList.remove("hidden");
  el.done.classList.remove("hidden");
}

// The rack in progress is worth points to someone. Dropping it is still the default
// (spec: abandoned mid-rack), but the scorer can count it if it's a real result.
function askAboutPartRack(p, resolved){
  const left = 9 - resolved;
  resetExtra();
  el.doneTitle.textContent = "End the match?";
  el.doneBody.innerHTML = left
    ? `Rack ${live.rackNo} isn't finished — <span class="warn">${left}</span> ` +
      `${left === 1 ? "ball" : "balls"} still on the table, ` +
      `${live.nameA} ${p.a}, ${live.nameB} ${p.b}, ${p.dead} dead. ` +
      `It's dropped unless you say otherwise.`
    : `Rack ${live.rackNo} totals <span class="warn">${p.a + p.b + p.dead}</span>, ` +
      `not ${LIVE_POINTS()} — ${live.nameA} ${p.a}, ${live.nameB} ${p.b}, ${p.dead} dead. ` +
      `It's dropped unless you say otherwise.`;
  el.doneNext.textContent = "End without rack " + live.rackNo;
  el.doneNext.onclick = () => finishMatch(false);
  el.doneNext.classList.remove("hidden");
  el.doneAnyway.className = "ghost warnbtn";
  el.doneAnyway.textContent = "Count rack " + live.rackNo + ", then end";
  el.doneAnyway.onclick = () => { bankRack(); finishMatch(true); };
  el.doneAnyway.classList.remove("hidden");
  el.doneZargo.classList.add("hidden");
  el.doneBack.textContent = "Back to the rack";
  el.doneBack.onclick = null;
  el.doneBack.classList.remove("hidden");
  el.done.classList.remove("hidden");
}

// `banked` says whether the rack in progress was just banked, so a change of mind on the result
// card knows whether to move on to the next rack or pick the same one back up.
async function finishMatch(banked){
  el.doneAnyway.classList.add("hidden");
  live.balls = {}; live.rack = newRack(); live.history = [];

  if(live.banked.racks === 0){
    // Zero complete racks: discard silently, ratings untouched.
    await settled(send({ status: "discarded", endedAt: Date.now() }, { say: "Discarded" }));
    dropLive();
    el.done.classList.add("hidden");
    openPage("ratings");
    return;
  }
  // Nothing is written until Save, so an End that shouldn't have happened is still recoverable.
  declare(live.game !== "league" && moreToPlay() ? () => resumeFromEnd(!!banked) : null);
}

// Take the match back up from the result card. The banked rack counted, so move on to the next
// one; an unbanked rack was dropped by End, so start the same rack number again.
function resumeFromEnd(banked){
  if(banked) return nextRack();
  live.balls = {}; live.rack = newRack(); live.history = [];
  live.autoShown = false;
  state.turn = live.breaker;
  el.done.classList.add("hidden");
  render();
  sync();
}

// Zargo is odds on a rack (ZARGO.md); zargo.js holds the update. The ratings before are the
// ones the match started with; matches played and robustness are each player's now.
const rackResults = (game, points) => Z.rackResults(game, points, cfg());
const weightOf = Z.weightOf;
function zargoOutcome(results){
  const pa = P(live.playerA, live.nameA), pb = P(live.playerB, live.nameB);
  return Z.zargoOutcome({ za: live.zargoBefore.a, zb: live.zargoBefore.b,
    sessionsA: pa.sessions, sessionsB: pb.sessions, robustnessA: pa.robustness, robustnessB: pb.robustness }, results, cfg());
}

// Who won, from points t and racks r (head start included). 11-Point-Nine and Golden-Nine with
// the scoring handicap: the adjusted lead. Handicap off: the plain difference, in racks for
// Trad-Nine. A race goes to whoever met their target — in racks for a race in racks, in points
// outside 11-Point-Nine. The Racks lever ended early: whoever is further through their own race.
// In Golden-Nine a second intentional foul loses the match whatever the score.
// lead is in B's favour when positive.
function matchResult(t, r){
  const byRacks = racesRacks(live);
  // Ten-Point-Eight's scoring handicap is a spot, not a ratio: each player's points against
  // their own quota, because the loser of a rack always scores their balls.
  // The quota covers the racks that were played, not the racks that were planned: ending a
  // five-rack match after one leaves both players short of a five-rack quota, the bigger quota
  // short by more, and the match would go to whoever was spotted the most however badly they
  // lost. `banked.racks` is what actually counted.
  const q8 = eightQuotas(live, live.banked.racks);
  let lead = live.handicap === "off" ? (byRacks ? r.b - r.a : t.b - t.a)
    : q8 ? Z.eightLead(t, q8)
    : t.b - t.a / live.H;
  if(live.handicap === "racks" && live.targets){
    const s = startOf(live);
    lead = (r.b - s.b) / (live.targets.b - s.b) - (r.a - s.a) / (live.targets.a - s.a);
  }
  const byLead = Math.abs(lead) < 0.001 ? null : (lead < 0 ? "a" : "b");
  if(live.game === "golden"){
    const outA = intentionalsBy(live.banked, "a") >= 2, outB = intentionalsBy(live.banked, "b") >= 2;
    if(outA !== outB) return { lead, winner: outA ? "b" : "a" };
  }
  if(live.mode === "race" && live.targets && (byRacks || live.game !== "league")){
    const got = byRacks ? r : t;
    const metA = got.a >= live.targets.a, metB = got.b >= live.targets.b;
    if(metA !== metB) return { lead, winner: metA ? "a" : "b" };
  }
  return { lead, winner: byLead };
}

// One line of result for a summary, a watcher or a rack-end card. m is the match (live or a
// document), for its game and handicap; racks include any head start.
function scoreLine(m, nA, nB, t){
  const game = gameOf(m), s = startOf(m);
  const racks = t.racksA !== undefined ? `, racks ${t.racksA || 0}–${t.racksB || 0}` : "";
  const head = s.a || s.b ? ` (${s.a ? nA : nB} started ${s.a || s.b} up)` : "";
  if(rackGame(game)) return `${GAME_LABEL[game]}: ${nA} ${t.racksA ?? t.a}, ${nB} ${t.racksB ?? t.b} in racks${head}.`;
  if(racesRacks(m)) return `${GAME_LABEL[game]}: racks ${nA} ${t.racksA || 0}, ${nB} ${t.racksB || 0}${head}. ` +
    (pointsGame(game) ? `Points ${t.a}–${t.b}.` : `Points ${t.a}–${t.b}, ${t.dead || 0} dead.`);
  if(pointsGame(game)) return `${GAME_LABEL[game]}: ${nA} ${t.a}, ${nB} ${t.b}${racks}.`;
  return `${nA} ${t.a}, ${nB} ${t.b}, ${t.dead || 0} dead.`;
}

function declare(resume){
  const t = { a: live.banked.a, b: live.banked.b }, r = bankedRacks();
  const { lead, winner } = matchResult(t, r);
  const results = rackResults(live.game, live.banked.points);
  const z = zargoOutcome(results);
  resetExtra();
  el.doneTitle.textContent = winner === null ? "Tied"
    : `${winner === "a" ? live.nameA : live.nameB} wins`;
  el.doneBody.textContent =
    `${live.banked.racks} rack${live.banked.racks === 1 ? "" : "s"}. ` +
    scoreLine(live, live.nameA, live.nameB,
      { a: t.a, b: t.b, dead: live.banked.dead, racksA: r.a, racksB: r.b });
  // A friendly moves nothing. A rated match moves the ratings as they stand when the other player
  // confirms, so the preview is worked out from today's numbers, not the ones the match started on.
  if(live.rated){
    const pa = P(live.playerA, live.nameA), pb = P(live.playerB, live.nameB);
    const zNow = Z.zargoOutcome({ za: pa.zargo, zb: pb.zargo, sessionsA: pa.sessions, sessionsB: pb.sessions,
      robustnessA: pa.robustness, robustnessB: pb.robustness }, results, cfg());
    const signers = confirmersOf([pa, pb]);
    el.doneZargo.textContent = `Rated · ratings move once ${live.scorer ? signers.join(" and ") + " confirm" : namesOr(signers) + " confirms"}. As things stand: ` +
      `${live.nameA} ${Math.round(zNow.a.from)} → ${Math.round(zNow.a.to)} · ` +
      `${live.nameB} ${Math.round(zNow.b.from)} → ${Math.round(zNow.b.to)}` +
      (zNow.cal ? ` · calibrating ${zNow.cal === "a" ? live.nameA : live.nameB}` : "");
  } else el.doneZargo.textContent = "Friendly · ratings unchanged";
  el.doneZargo.classList.remove("hidden");
  if(resume){
    // Not a warnbtn: going back to the table is the safe choice here, not the careful one.
    el.doneAnyway.className = "ghost";
    el.doneAnyway.textContent = "Back to the match";
    el.doneAnyway.onclick = resume;
    el.doneAnyway.classList.remove("hidden");
  } else el.doneAnyway.classList.add("hidden");
  el.doneNext.textContent = "Save match";
  el.doneNext.classList.remove("hidden");
  el.doneNext.onclick = () => finish("done", t, lead, winner, z, weightOf(results));
  el.doneBack.textContent = "Discard";
  el.doneBack.classList.remove("hidden");
  el.doneBack.onclick = () => finish("discarded", t, lead, winner, null);
  el.done.classList.remove("hidden");
}

async function finish(status, t, lead, winner, z, weight){
  const r = bankedRacks();
  const patch = {
    status, endedAt: Date.now(),
    totals: { a: t.a, b: t.b, racksA: r.a, racksB: r.b, dead: live.banked.dead, lead, winner }
  };
  // Saving moves no rating (KIT-PLAN.md Session 5). A friendly is done. A rated match waits
  // for the other player to confirm on their phone (confirmMatch), which moves both ratings.
  // Discarding never touches them either.
  if(status === "done"){
    patch.rated = !!live.rated;
    if(live.rated){ patch.status = "pending"; patch.endedBy = (cloud.user && cloud.user.uid) || null; }
  }
  const saved = await settled(send(patch, { say: status === "discarded" ? "Discarded" : "Saved" }));
  if(!saved){
    // Another phone changed the match while the result card was up: catch up, and End again.
    el.done.classList.add("hidden");
    ui.toast("The other phone changed the match first. Have a look, then end it again.");
    return;
  }
  const id = live.id;
  dropLive();
  if(status === "done") resultFromMatch(id);
  el.done.classList.add("hidden");
  el.doneZargo.classList.add("hidden");
  el.doneAnyway.classList.add("hidden");
  el.doneBack.onclick = null;
  el.doneBack.textContent = "Back to the rack";
  // A saved match opens its summary, ready to copy to Cuescore; a discarded one goes to Ratings.
  if(status === "done") openSummary(id, "matches"); else openPage("ratings");
}

function render(){
  if(!live) return;
  // Scoring for two others (Session 8 step 4): a banner over the panels.
  const forOthers = !!live.scorer && live.scorer === myUid();
  el.scoringFor.classList.toggle("hidden", !forOthers);
  document.documentElement.classList.toggle("scoringfor", forOthers);
  if(forOthers) el.scoringWho.textContent = `Scoring for ${firstName(live.nameA)} and ${firstName(live.nameB)}`;
  // The Game QR seats people only against its starter's friendships, so it's the starter's to show.
  el.liveMore.classList.toggle("hidden", live.by !== myUid());
  paintTurn(state.turn);
  el.nameA.textContent = live.nameA;
  el.nameB.textContent = live.nameB;
  const league = live.game === "league";
  showGameArea(live.game);

  if(!league){
    const t = totals(), r = racksWon();
    paintWinArea(live.game, live.rack, live.nameA, live.nameB);
    paintDrop(live.rack);
    const ctx = Object.assign({}, live, { racks: r });
    paintLead(t, ctx, live.nameA, live.nameB, paintGamePanels(live.game, ctx, t, r));
    // A Golden-Nine race in racks still scores points; they sit in the match bar.
    paintMatchBar(live.rackNo, live.mode === "fixed" && live.racksPlanned, 0,
      pointsGame(live.game) && racesRacks(live) ? `${t.a}–${t.b}` : "");
    breakLabel(live.breaker, live.nameA, live.nameB);
    el.undo.disabled = !live.history.length;
    // A win tap ends the rack; the card follows a moment later so the chosen button shows.
    if(!live.rack.winner) live.autoShown = false;
    else if(!live.autoShown){
      live.autoShown = true;
      setTimeout(gameRackEnd, 350);
    }
    return;
  }

  for(let n = 1; n <= 9; n++){
    const s = live.balls[n], node = nodes[n];
    node.classList.toggle("claimed", s === "a" || s === "b");
    node.classList.toggle("dead", s === "dead");
    paintOwn(node, s);
  }

  const t = totals(), p = rackPoints(), r = racksWon();
  paintLeaguePanels(live, t, r);
  paintLead(t, Object.assign({}, live, { racks: r }), live.nameA, live.nameB);
  // Racing in racks, the big numbers are racks, so this rack's points go in the match bar.
  paintMatchBar(live.rackNo, 0, live.banked.dead + p.dead, racesRacks(live) ? `${p.a}–${p.b}` : "");
  breakLabel(live.breaker, live.nameA, live.nameB);

  const resolved = resolvedCount();
  // A clear table takes the lead's place for that moment.
  if(resolved === 9){ el.lead.textContent = "Table clear"; el.lead.className = "lead"; }
  el.undo.disabled = !live.history.length;

  // when the table clears, show the 11-point check (re-arms if a ball is cleared again)
  if(resolved < 9) live.autoShown = false;
  else if(!live.autoShown){
    live.autoShown = true;
    setTimeout(rackComplete, 350);
  }
}

// Turn shows three ways at once, and all three move together: the turn bar, the filled
// score panel and the body tint (DESIGN §5).
function paintTurn(turn){
  document.body.dataset.turn = turn;
  el.sideA.classList.toggle("on", turn === "a");
  el.sideB.classList.toggle("on", turn === "b");
}
// A claimed ball is flat in its player's colour, with the number in that player's ink.
function paintOwn(node, s){
  node.style.setProperty("--own", s === "b" ? "var(--b)" : "var(--a)");
  node.style.setProperty("--own-ink", s === "b" ? "var(--b-ink)" : "var(--a-ink)");
}
// 11-Point-Nine shows the diamond rack; every other game swaps it for the foul and win buttons,
// with the nine-ball drop under them, and Undo takes Next rack's room. The 8-ball games show the
// buttons alone: their one count is asked for at the end of the rack, not tapped during it.
function showGameArea(game){
  const league = game === "league", eight = isEight(game);
  el.rack.classList.toggle("hidden", !league);
  el.winArea.classList.toggle("hidden", league);
  el.winArea.classList.toggle("eight", eight);
  el.drop.classList.toggle("hidden", league || eight);
  el.next.classList.toggle("hidden", !league);
  el.controls.classList.toggle("game", !league);
}
// Panels for Golden-Nine and Trad-Nine: the score (points, or racks in a race in racks) and
// underneath either the run-in to a race target or the racks won.
// Golden-Nine over fixed racks with the scoring handicap has no target to run in to, so the
// handicap shows on the underdog's panel instead: their points times the favourite's odds
// ("×3.4 = 38"), which is exactly what the result compares with the favourite's points.
// Returns the match bar's lead number in those points ("+20"), or undefined.
function paintGamePanels(game, ctx, t, r){
  const racksText = n => n + (n === 1 ? " rack" : " racks");
  const s = racesRacks(ctx) ? r : t;
  el.rawA.textContent = s.a;
  el.rawB.textContent = s.b;
  const race = ctx.mode === "race" && ctx.targets;
  el.subA.textContent = race ? needText(s.a, ctx.targets.a) : racksText(r.a);
  el.subB.textContent = race ? needText(s.b, ctx.targets.b) : racksText(r.b);
  // Ten-Point-Eight over fixed racks: each player's points against their own quota, from rack one.
  const q8 = !race && eightQuotas(ctx);
  if(q8){
    el.subA.textContent = `${t.a} of ${q8.a}`;
    el.subB.textContent = `${t.b} of ${q8.b}`;
    return;
  }
  const x = golden9Handicap(ctx);
  if(!race && x){
    const adj = t[x.dog] * x.odds;
    el["sub" + x.dog.toUpperCase()].textContent = t[x.dog] ? `×${x.odds.toFixed(1)} = ${Math.round(adj)}` : `counts ×${x.odds.toFixed(1)}`;
    return "+" + Math.round(Math.abs(adj - t[other(x.dog)]));
  }
}
// Golden-Nine, not a race, scoring handicap, ratings not level: the underdog and the odds
// their points are multiplied by (the favourite's H, at least 1).
function golden9Handicap(ctx){
  if(gameOf(ctx) !== "golden" || handicapOf(ctx) !== "scoring" || ctx.mode === "race" || !ctx.eA) return null;
  const H = ctx.eA / (1 - ctx.eA), odds = Math.max(H, 1 / H);
  return odds.toFixed(1) === "1.0" ? null : { dog: H >= 1 ? "b" : "a", odds };
}
// 11-Point-Nine panels: points, and the run-in to a race target. With the Racks lever the race
// is in racks, so the big numbers are racks.
function paintLeaguePanels(ctx, t, r){
  const race = ctx.mode === "race" && ctx.targets;
  const s = racesRacks(ctx) ? r : t;
  el.rawA.textContent = s.a;
  el.rawB.textContent = s.b;
  el.subA.textContent = race ? needText(s.a, ctx.targets.a) : "";
  el.subB.textContent = race ? needText(s.b, ctx.targets.b)
    : (ctx.mode === "fixed" ? ctx.racksPlanned + " racks" : "open");
}

// ---------- second-phone live view (read-only) ----------
let watching = null;

function enterWatch(id){
  if(watching) stopWatchSub();
  el.liveMore.classList.add("hidden");
  watching = { id, unsub: null };
  el.undo.style.display = "none";
  el.next.style.display = "none";
  el.controls.classList.add("watching");
  el.end.textContent = "Stop watching";
  el.done.classList.add("hidden");
  show("live");
  watching.unsub = cloud.watch("matches/" + id, doc => {
    if(!watching) return;
    if(!doc){ stopWatch(); return; }
    renderWatch(doc);
    if(doc.status !== "live") watchOver(doc);
  }, friendMode ? e => { console.warn("[watch]", e); if(watching) stopWatch(); } : undefined);
}
function stopWatchSub(){ if(watching && watching.unsub) watching.unsub(); }
function stopWatch(){
  stopWatchSub();
  watching = null;
  el.undo.style.display = "";
  el.next.style.display = "";
  el.controls.classList.remove("watching");
  el.end.innerHTML = "End<small>hold</small>";
  el.done.classList.add("hidden");
  openPage(lastPage);
}
function watchOver(doc){
  const t = doc.totals || { a:0, b:0, dead:0 };
  const w = t.winner;
  resetExtra();
  el.doneTitle.textContent = doc.status === "discarded" ? "Match discarded"
    : (w ? sideName(doc, w) + " wins" : "Match over");
  el.doneBody.textContent = scoreLine(doc, sideName(doc, "a"), sideName(doc, "b"), t);
  el.doneZargo.classList.add("hidden");
  el.doneAnyway.classList.add("hidden");
  el.doneNext.textContent = "Done";
  el.doneNext.classList.remove("hidden");
  el.doneNext.onclick = stopWatch;
  el.doneBack.classList.add("hidden");
  el.done.classList.remove("hidden");
}
function renderWatch(doc){
  const nA = sideName(doc, "a"), nB = sideName(doc, "b");
  const keys = Object.keys(doc.racks || {}).map(Number).filter(n => n > 0);
  const rackNo = keys.length ? Math.max(...keys) : 1;
  const rack = (doc.racks || {})[rackNo] || { balls: {} };
  const turn = doc.turn || "a";
  const t = doc.totals || { a:0, b:0, dead:0, lead:0 };
  const game = gameOf(doc);

  paintTurn(turn);
  el.nameA.textContent = nA;
  el.nameB.textContent = nB;
  showGameArea(game);

  if(game !== "league"){
    const zb = doc.zargoBefore || { a: 500, b: 500 };
    const r = { a: t.racksA || 0, b: t.racksB || 0 };
    const ctx = { game, handicap: handicapOf(doc), mode: doc.mode, targets: doc.targets, start: doc.start,
      racksPlanned: doc.racksPlanned, rackNo, eA: expectedShareA(zb.a, zb.b), racks: r };
    paintWinArea(game, rackOf(rack), nA, nB);
    if(!isEight(game)) paintDrop(rackOf(rack));
    paintLead(t, ctx, nA, nB, paintGamePanels(game, ctx, t, r));
    paintMatchBar(rackNo, doc.mode === "fixed" && doc.racksPlanned, 0, pointsGame(game) && racesRacks(ctx) ? `${t.a}–${t.b}` : "");
    breakLabel(rack.breaker, nA, nB);
    el.undo.disabled = true;
    return;
  }

  for(let n = 1; n <= 9; n++){
    const s = rack.balls[n], node = nodes[n];
    node.classList.toggle("claimed", s === "a" || s === "b");
    node.classList.toggle("dead", s === "dead");
    paintOwn(node, s);
  }

  const zb = doc.zargoBefore || { a: 500, b: 500 };
  const ctx = { game, handicap: handicapOf(doc), mode: doc.mode, targets: doc.targets, start: doc.start,
    racksPlanned: doc.racksPlanned, rackNo, eA: expectedShareA(zb.a, zb.b),
    racks: { a: t.racksA || 0, b: t.racksB || 0 } };
  paintLeaguePanels(ctx, t, ctx.racks);
  paintLead(t, ctx, nA, nB);
  paintMatchBar(rackNo, 0, t.dead || 0, "");
  breakLabel(rack.breaker, nA, nB);
  el.undo.disabled = true;
}

// Pick a live session back up on this phone — after a reload, or from another handset.
// The session document is the record; rebuild the in-memory `live` from it.
async function resumeMatch(id){
  let doc;
  try { doc = await cloud.load("matches/" + id); }
  catch(e){ console.warn("[resume]", e); ui.toast("Couldn't load that match."); return; }
  if(!doc){ ui.toast("That match is gone."); await refreshHome(); return; }
  if(doc.status !== "live"){ ui.toast("That match has already been finished."); await refreshHome(); return; }
  const next = liveFromDoc(id, doc);
  if(!next){
    ui.toast("One of those players has been deleted or merged, so this match can't be resumed.");
    return;
  }
  live = next;
  state.turn = doc.turn || live.breaker;
  el.done.classList.add("hidden");
  show("live");
  render();
  followLive();
}

// The in-memory match, rebuilt from its document: racks below the highest are banked, the highest
// is in progress, and undo history starts empty. Resume uses it, and so does a phone that another
// phone has moved on (followLive). null when a player has been deleted or merged away.
function liveFromDoc(id, doc){
  // Read the session's ids as whoever those people are now.
  const ida = people.resolve(doc.playerA), idb = people.resolve(doc.playerB);
  const nm = doc.names || {};
  const a = P(ida, nm.a), b = P(idb, nm.b);
  if(!a || !b || a.deleted || b.deleted || ida === idb) return null;

  const zb = doc.zargoBefore || { a: a.zargo, b: b.zargo };
  const eA = expectedShareA(zb.a, zb.b);
  const racks = doc.racks || {};
  // Every rack below the highest key was banked; the highest one is the rack in progress.
  const keys = Object.keys(racks).map(Number).filter(n => n > 0).sort((x, y) => x - y);
  const cur = keys.length ? keys[keys.length - 1] : 1;
  const game = gameOf(doc);
  const banked = newBanked();
  keys.filter(n => n < cur).forEach(n => {
    if(game === "league") return bankInto(banked, game, leagueRackPoints(racks[n] && racks[n].balls), null);
    const rack = rackOf(racks[n]);
    bankInto(banked, game, gameRackPoints(game, rack), rack);
  });
  const now = racks[cur] || {};

  const out = {
    id,
    game, handicap: handicapOf(doc), start: doc.start || null,
    playerA: ida, playerB: idb,
    nameA: a.name, nameB: b.name,
    H: eA / (1 - eA), eA,
    zargoBefore: zb,
    mode: doc.mode,
    targets: doc.targets,
    racksPlanned: doc.racksPlanned,
    breaker: now.breaker || "a",
    rackNo: cur, rackAt: now.at || Date.now(),
    balls: Object.assign({}, now.balls),
    rack: rackOf(now),
    history: [],            // undo doesn't survive a reload; the racks below are already banked
    banked,
    // A match started before 2.9.0 has no rated field: it's rated, as every match was then, when
    // both players have an account to confirm it with; otherwise it saves as a friendly.
    rated: doc.rated === undefined ? ratedOffered(a, b) : !!doc.rated,
    uids: doc.uids || people.uidsOf([ida, idb]),
    by: doc.by || null,
    scorer: doc.scorer || null,
    rev: { n: (doc.rev && doc.rev.n) || 0, key: (doc.rev && doc.rev.key) || "" },
    sent: [], phones: doc.phones || {}, log: doc.log || {},
    autoShown: false
  };
  out.last = { rackNo: cur, rec: JSON.parse(JSON.stringify(racks[cur] || {})), turn: doc.turn || out.breaker };
  return out;
}

function refreshHome(){ openPage(lastPage); }


export { dropLive, eightQuotas, enterWatch, live, rackResults, resumeMatch, scoreLine, startMatch, startOf, stopWatch, watching, weightOf };
