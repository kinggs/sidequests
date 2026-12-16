import { cloud } from "../shared/cloud.js";
import * as Z from "./zargo.js";
import { people } from "../shared/people.js";
import { ui } from "../shared/ui.js";
import { APP_ID, GAME_LABEL, GAME_ORDER, el } from "./core.js";
import { openTour } from "./tour.js";
import { drillPlayer, drills, historyRows, paintSpot } from "./drill.js";
import { scoreLine, startOf } from "./live.js";
import { racesRacks } from "./setup.js";
import { KIND_LABEL, P, allStats, cfg, confirmers, deleteMatch, fmtRob, friendMode, gameOf, gameRackPoints, keepMatch, leagueRackPoints, lengthText, matches, myUid, nameOf, namesOr, openPage, openPlayerForm, owner, pointsGame, rackGame, rackOf, rerender, savePlayer, show, shownMatches, sideName, started, uidName, whenText } from "./app.js";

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
    keepMatch(id, doc);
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


export { claimRewrite, countedRacks, healClaims, loadStarters, openPerson, openSummary, rebuildRatings, renderPerson, renderSummary, saveStarter };
