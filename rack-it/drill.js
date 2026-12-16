import { cloud } from "../shared/cloud.js";
import { people } from "../shared/people.js";
import { ui } from "../shared/ui.js";
import { DRILL_LABEL, LOOSE, SPOT_MAX, buzz, el, isDrill } from "./core.js";
import { footHint, renderSetup, setup } from "./setup.js";
import { openPerson, renderPerson } from "./history.js";
import { LIVE_WINDOW, P, current, freshSetup, friendMode, isLiveNow, matchRow, myUid, openPage, openSetupTab, owner, renderMatches, show, whenText } from "./app.js";

let drills = [], unsubDrills = null; // Spot 9 (2.27.0): every drill this phone may read, watched
let drill = null;                    // the drill this phone is logging: { id, doc }
// ---------- Spot 9, the solo drill (2.27.0, SPEC §2.5) ----------
// One player, one phone. Each run is one tap, its score 0 to 9, and the drill's score is the
// average a run. Every tap writes the document (drills/<id>), so a reload picks the drill back
// up from the card on Play. A drill never moves a rating; the chart on a person's page is
// where it counts.
const fmtAvg = x => (Math.round(x * 10) / 10).toFixed(1);
const runsWord = n => `${n} ${n === 1 ? "run" : "runs"}`;
const drillsWord = n => `${n} ${n === 1 ? "drill" : "drills"}`;
function drillTotals(runs){
  const n = runs.length, points = runs.reduce((s, r) => s + r, 0);
  return { runs: n, points, avg: n ? points / n : 0, best: n ? Math.max(...runs) : 0 };
}
const totalsOf = d => d.totals && Number.isFinite(d.totals.runs) ? d.totals : drillTotals(d.runs || []);
const drillPlayer = d => people.resolve((d.players && d.players[0]) || "");
const drillLabel = d => DRILL_LABEL[d.drill] || "Drill";
// The player's name now, or the name the drill was logged under when this phone doesn't know them.
function drillName(d){
  const p = people.get(drillPlayer(d));
  return (p && p.name) || (d.names && d.names[0]) || "(deleted)";
}
function watchDrills(){
  if(unsubDrills) unsubDrills();
  // Friend mode lists only the drills it's in, which is the query the rule checks.
  const opts = friendMode ? { where: ["uids", "array-contains", cloud.user.uid] } : { orderBy: "startedAt", desc: true, limit: 300 };
  unsubDrills = cloud.watchList("drills", rows => {
    drills = rows.slice().sort((x, y) => (y.startedAt || 0) - (x.startedAt || 0));
    paintDrillCard();
    if(current === "setup") renderSetup();
    if(current === "matches") renderMatches();
    if(current === "person") renderPerson();
    if(current === "drillsum") renderDrillSum();
  }, opts, e => console.warn("[drills]", e));
}
// A player's finished drills, oldest first: what the tiles and the chart read.
const doneDrillsFor = id => drills.filter(d => d.status === "done" && drillPlayer(d) === id && totalsOf(d).runs > 0)
  .sort((x, y) => (x.endedAt || x.startedAt || 0) - (y.endedAt || y.startedAt || 0));
const listDrills = () => friendMode
  ? cloud.list("drills", { where: ["uids", "array-contains", cloud.user.uid] }).then(r => r.sort((x, y) => (y.startedAt || 0) - (x.startedAt || 0)))
  : cloud.list("drills", { orderBy: "startedAt", desc: true });

// Setup for a drill: who's drilling, a line on where they stand, and Start. In friend mode you
// drill as yourself: the rules let an account log only its own drills (the owner logs anyone's).
function renderDrillSetup(){
  const a = P(setup.a);
  setup.rated = false;
  el.setupWarn.classList.add("hidden");
  const notYou = !!a && friendMode && !people.isMe(a.id);
  const mine = a ? doneDrillsFor(a.id) : [];
  const avgs = mine.map(d => totalsOf(d).avg);
  footHint(!a ? "Pick who's drilling, then Start. A clean run is 9."
    : notYou ? "Here you log your own drills. Pick yourself."
    : !mine.length ? `${a.name}'s first Spot 9. A miss ends the run; tap how many went in, 0 to 9.`
    : `${a.name}'s Spot 9 so far: best ${fmtAvg(Math.max(...avgs))} a run, last time ${fmtAvg(avgs[avgs.length - 1])}, over ${drillsWord(mine.length)}.`);
  el.startBtn.disabled = !a || notYou;
  el.startBtn.textContent = !a ? "Pick a player" : notYou ? "Pick yourself" : "Start";
}

// A drill this phone left mid-way (its starter's, live, in the last day): a card on Play, and
// Open picks it back up where it was.
const liveDrillDoc = () => drills.find(d => d.status === "live" && d.by === myUid() && d.startedAt > Date.now() - LIVE_WINDOW) || null;
function paintDrillCard(){
  const d = drill ? null : liveDrillDoc();
  el.drillCard.classList.toggle("hidden", !d);
  if(!d) return;
  const t = totalsOf(d);
  el.drillCardWho.textContent = `${drillLabel(d)} · ${drillName(d)}`;
  el.drillCardWhat.textContent = `Live · ${runsWord(t.runs)}` + (t.runs ? ` · ${fmtAvg(t.avg)} a run` : "");
  el.drillCardOpen.onclick = () => resumeDrill(d.id);
}

function startDrill(){
  const a = P(setup.a);
  if(!a || !isDrill(setup.game) || (friendMode && !people.isMe(a.id))) return;
  const ids = [people.resolve(setup.a)];
  // Beside the player's id, their name now and the accounts in it (KIT.md, What an app stores).
  const doc = { drill: setup.game, players: ids, names: [people.names(ids)[0] || a.name], uids: people.uidsOf(ids), by: myUid(),
    status: "live", startedAt: Date.now(), endedAt: null, runs: [], totals: drillTotals([]) };
  const id = cloud.newId();
  freshSetup();
  drill = { id, doc };
  drills = [{ id, ...doc }, ...drills];
  cloud.save("drills/" + id, doc).catch(e => { console.warn("[drill]", e); ui.toast("Couldn't start the drill: " + (e.message || e)); });
  enterDrill();
}
function resumeDrill(id){
  const d = drills.find(x => x.id === id);
  if(!d) return ui.toast("That drill is gone.");
  const { id: _id, _updatedAt, ...doc } = d;
  drill = { id, doc };
  enterDrill();
}
function enterDrill(){
  el.drillDone.classList.add("hidden");
  show("drill");
  paintDrill();
  paintDrillCard();
}
function runChip(r, last){
  const c = document.createElement("span");
  c.textContent = String(r);
  c.className = (r === SPOT_MAX ? "clean" : "") + (last ? " last" : "");
  c.setAttribute("aria-label", r === SPOT_MAX ? "9, a clean run" : String(r));
  return c;
}
function paintDrill(){
  if(!drill) return;
  const d = drill.doc, runs = d.runs || [], t = drillTotals(runs), pid = drillPlayer(d);
  const name = document.createElement("span"), what = document.createElement("span");
  name.className = "dname";
  name.textContent = drillName(d) + (people.isMe(pid) ? " (you)" : "");
  what.className = "lbl";
  what.textContent = drillLabel(d);
  el.drillHead.replaceChildren(people.avatar(pid, 40), name, what);
  el.drillAvg.textContent = t.runs ? fmtAvg(t.avg) : "–";
  el.drillAvg.classList.toggle("none", !t.runs);
  el.drillSoFar.textContent = !t.runs ? "No runs yet. Ball on the spot, off you go."
    : `${runsWord(t.runs)} · ${t.points} potted · best run ${t.best}`;
  el.drillAsk.textContent = `Run ${t.runs + 1} · how many went in?`;
  el.drillRuns.replaceChildren(...runs.slice(-7).map((r, i, arr) => runChip(r, i === arr.length - 1)));
  el.drillUndo.disabled = !t.runs;
}
// The grid of ten: tap the run's score and the next run starts. 0 is a miss on the 1; 9 is clean.
for(let n = 0; n <= SPOT_MAX; n++){
  const b = document.createElement("button");
  b.type = "button";
  const big = document.createElement("span");
  big.textContent = String(n);
  b.append(big);
  if(n === 0 || n === SPOT_MAX){
    const sm = document.createElement("small");
    sm.textContent = n === 0 ? "miss" : "clean";
    b.append(sm);
  }
  b.setAttribute("aria-label", n === SPOT_MAX ? "9, a clean run" : n === 0 ? "0, missed the first ball" : `${n} potted`);
  ui.tap(b, () => logRun(n), LOOSE);
  el.spotGrid.appendChild(b);
}
function writeDrill(fields){
  Object.assign(drill.doc, fields);
  const i = drills.findIndex(x => x.id === drill.id);
  if(i >= 0) drills[i] = Object.assign({}, drills[i], fields);
  return cloud.patch("drills/" + drill.id, fields)
    .catch(e => { console.warn("[drill]", e); ui.toast("That didn't reach the cloud: " + (e.message || e)); });
}
function logRun(n){
  if(!drill || drill.doc.status !== "live") return;
  const runs = [...(drill.doc.runs || []), n];
  writeDrill({ runs, totals: drillTotals(runs) });
  buzz(16);
  paintDrill();
}
ui.tap(el.drillUndo, () => {
  if(!drill || !(drill.doc.runs || []).length) return;
  const runs = drill.doc.runs.slice(0, -1);
  writeDrill({ runs, totals: drillTotals(runs) });
  buzz(9);
  paintDrill();
}, LOOSE);
// End is a hold. With nothing logged the drill leaves no record; otherwise it's done, and the
// card says how it compares with the player's drills before it.
ui.hold(el.drillEnd, () => {
  if(!drill) return;
  const { id, doc } = drill, runs = doc.runs || [], pid = drillPlayer(doc);
  if(!runs.length){
    drill = null;
    drills = drills.filter(x => x.id !== id);
    cloud.delete("drills/" + id).catch(e => console.warn("[drill]", e));
    ui.toast("No runs logged, so nothing was kept.");
    openSetupTab();
    return;
  }
  const before = doneDrillsFor(pid).filter(x => x.id !== id).map(x => totalsOf(x).avg);
  const t = drillTotals(runs);
  writeDrill({ status: "done", endedAt: Date.now(), totals: t });
  buzz(16);
  const best = before.length ? Math.max(...before) : null;
  el.drillDoneTitle.textContent = `${drillName(doc)} · ${drillLabel(doc)}`;
  el.drillDoneAvg.textContent = fmtAvg(t.avg);
  el.drillDoneBody.textContent = `${fmtAvg(t.avg)} a run over ${runsWord(t.runs)}: ${t.points} potted, best run ${t.best}. ` +
    (best === null ? "The first one, so that's the number to beat."
      : t.avg > best + 1e-9 ? `A new best: it was ${fmtAvg(best)}.`
      : `Best so far ${fmtAvg(best)}, last time ${fmtAvg(before[before.length - 1])}.`);
  el.drillDone.classList.remove("hidden");
});
ui.tap(el.drillAgain, () => {
  const d = drill && drill.doc;
  el.drillDone.classList.add("hidden");
  drill = null;
  if(!d) return openSetupTab();
  setup.game = d.drill;
  setup.a = drillPlayer(d);
  setup.touched = true;
  startDrill();
});
ui.tap(el.drillDoneOk, () => {
  const pid = drill ? drillPlayer(drill.doc) : null;
  el.drillDone.classList.add("hidden");
  drill = null;
  freshSetup();
  // Done lands on the player's page: the tiles and the chart are what the drill is for.
  const p = pid && people.get(pid);
  if(p && !p.deleted) openPerson(pid); else openPage("matches");
});

// A drill's row in Matches and on a person's page: the name and the average, then the drill, its
// runs, its best run and when. A live one of yours picks up where it was; the rest open the summary.
function drillRow(d, { from = "matches" } = {}){
  const t = totalsOf(d), on = d.status === "live";
  const li = document.createElement("li"), b = document.createElement("button");
  b.className = "hrow" + (on ? " live" : "");
  b.innerHTML = `<span class="hscore"><span class="won"></span><span class="fig"></span><span></span></span><span class="lbl hmeta"></span>`;
  const [who, fig, unit] = b.querySelector(".hscore").children;
  who.textContent = drillName(d);
  fig.textContent = t.runs ? fmtAvg(t.avg) : "–";
  unit.textContent = "a run";
  b.querySelector(".hmeta").textContent = on ? `Live · ${drillLabel(d)} · ${runsWord(t.runs)}`
    : `${drillLabel(d)} · ${runsWord(t.runs)} · best ${t.best} · ${whenText(d.startedAt)}`;
  b.setAttribute("aria-label", `${who.textContent}, ${drillLabel(d)}, ${t.runs ? fmtAvg(t.avg) + " a run" : "no runs yet"}.` + (on ? " Live." : ""));
  ui.tap(b, () => on && d.by === myUid() ? resumeDrill(d.id) : openDrillSum(d.id, from));
  li.appendChild(b);
  return li;
}
// Matches and drills in one list: live first, then newest.
function historyRows(ms, ds, from){
  const items = [...ms.map(s => ({ s, row: () => matchRow(s, { from }) })), ...ds.map(d => ({ s: d, row: () => drillRow(d, { from }) }))];
  items.sort((x, y) => (isLiveNow(y.s) - isLiveNow(x.s)) || ((y.s.startedAt || 0) - (x.s.startedAt || 0)));
  return items.map(i => i.row());
}

// Average a run over several drills: every run counts once, so a long drill weighs more than a
// short one (2.27.1; it was the mean of the drills' averages, which let a 3-run drill count as
// much as a 30-run one).
function pooledAvg(ds){
  const t = ds.reduce((a, d) => { const x = totalsOf(d); return { runs: a.runs + x.runs, points: a.points + x.points }; }, { runs: 0, points: 0 });
  return t.runs ? t.points / t.runs : 0;
}
// The Spot 9 block on a person's page: best, last and the average a run over the last ten drills
// (all their runs pooled), then the chart, one dot a drill. Hidden until they've finished one.
function paintSpot(id){
  const mine = doneDrillsFor(id);
  el.perSpotHead.classList.toggle("hidden", !mine.length);
  el.perSpot.classList.toggle("hidden", !mine.length);
  el.perSpot.innerHTML = "";
  if(!mine.length) return;
  const avgs = mine.map(d => totalsOf(d).avg), last10 = mine.slice(-10);
  const tiles = document.createElement("div");
  tiles.className = "tiles";
  const tile = (v, label) => {
    const t = document.createElement("div"), b = document.createElement("b"), l = document.createElement("span");
    t.className = "tile"; b.textContent = v; l.className = "lbl"; l.textContent = label;
    t.append(b, l);
    return t;
  };
  tiles.append(tile(fmtAvg(Math.max(...avgs)), "best"), tile(fmtAvg(avgs[avgs.length - 1]), "last drill"),
    tile(fmtAvg(pooledAvg(last10)), `average, last ${last10.length}`));
  el.perSpot.append(tiles, spotChart(mine));
}
// Average a run, drill by drill, with a dotted line at the rolling average of the last ten. The
// axis is the drill's own 0 to 9, so a chart from one week reads like a chart from one year.
function spotChart(mine){
  const wrap = document.createElement("div");
  wrap.className = "chart";
  const host = el.scrPerson.querySelector(".homebody");
  const W = Math.max(280, Math.min(640, ((host && host.clientWidth) || 372) - 48)), H = 200;
  const L = 36, R = 16, T = 14, B = 30, iw = W - L - R, ih = H - T - B, n = mine.length;
  const avgs = mine.map(d => totalsOf(d).avg);
  const X = i => n === 1 ? L + iw / 2 : L + i / (n - 1) * iw;
  const Y = v => T + ih - v / SPOT_MAX * ih;
  const pt = (i, v) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`;
  const when = d => d.endedAt || d.startedAt || 0;
  const shortDate = ms => new Date(ms).toLocaleDateString(undefined, { day: "numeric", month: "short" });
  const dayOf = ms => new Date(ms).toDateString();
  const label = (x, y, anchor, text) => `<text x="${x}" y="${y}" text-anchor="${anchor}" font-size="15" font-weight="600" fill="var(--dim)">${text}</text>`;
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Average a run, drill by drill">`;
  for(const v of [0, 3, 6, 9]){
    s += `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)" stroke-width="1"/>`;
    s += label(L - 8, Y(v) + 5, "end", v);
  }
  s += label(X(0), H - 8, n === 1 ? "middle" : "start", shortDate(when(mine[0])));
  if(n > 1 && dayOf(when(mine[0])) !== dayOf(when(mine[n - 1]))) s += label(X(n - 1), H - 8, "end", shortDate(when(mine[n - 1])));
  if(n > 1){
    const roll = mine.map((_, i) => pooledAvg(mine.slice(Math.max(0, i - 9), i + 1)));
    s += `<polyline fill="none" stroke="var(--dim)" stroke-width="2" stroke-dasharray="4 5" points="${roll.map((v, i) => pt(i, v)).join(" ")}"/>`;
    s += `<polyline fill="none" stroke="var(--a)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" points="${avgs.map((v, i) => pt(i, v)).join(" ")}"/>`;
  }
  for(let i = 0; i < n; i++)
    s += `<circle cx="${X(i).toFixed(1)}" cy="${Y(avgs[i]).toFixed(1)}" r="${n > 30 ? 3.5 : 5.5}" fill="var(--a)" stroke="var(--ink-1)" stroke-width="2"/>`;
  s += `</svg>`;
  wrap.innerHTML = s;
  const cap = document.createElement("div");
  cap.className = "cap";
  cap.textContent = n === 1 ? "One drill so far. Each dot is a drill's average a run."
    : `${drillsWord(n)} · each dot is a drill's average a run · dotted line: the rolling average of the last ten`;
  wrap.appendChild(cap);
  return wrap;
}

// ---------- a drill's summary ----------
let drillSumId = null, drillSumFrom = "matches";
function openDrillSum(id, from){
  drillSumId = id;
  drillSumFrom = from || "matches";
  if(renderDrillSum()) show("drillsum"); else ui.toast("That drill is gone.");
}
function renderDrillSum(){
  const d = drills.find(x => x.id === drillSumId);
  if(!d) return false;
  const pid = drillPlayer(d), t = totalsOf(d), on = d.status === "live";
  const box = document.createElement("div"), name = document.createElement("div"), sub = document.createElement("div");
  name.className = "pername";
  name.textContent = drillName(d);
  sub.className = "perz";
  sub.textContent = `${drillLabel(d)} · ${whenText(d.startedAt)}` + (on ? " · live" : "");
  box.append(name, sub);
  el.dsHead.replaceChildren(people.avatar(pid, 72), box);
  el.dsAvg.textContent = t.runs ? `${fmtAvg(t.avg)} a run` : "No runs yet";
  el.dsMeta.textContent = t.runs ? `${runsWord(t.runs)} · ${t.points} potted · best run ${t.best}` : "";
  const mine = doneDrillsFor(pid), i = mine.findIndex(x => x.id === d.id), avgs = mine.map(x => totalsOf(x).avg);
  el.dsLine.textContent = on ? "Still going." : i < 0 ? ""
    : mine.length === 1 ? `${drillName(d)}'s first Spot 9.`
    : avgs[i] >= Math.max(...avgs) - 1e-9 ? `${drillName(d)}'s best Spot 9 of ${drillsWord(mine.length)}.`
    : `Drill ${i + 1} of ${mine.length}. The best is ${fmtAvg(Math.max(...avgs))} a run.`;
  el.dsRuns.replaceChildren(...(d.runs || []).map(r => runChip(r, false)));
  const mayDelete = owner || d.by === myUid();
  el.dsDelete.classList.toggle("hidden", !mayDelete);
  el.dsDeleteNote.classList.toggle("hidden", mayDelete);
  return true;
}
ui.tap(el.dsBack, () => openPage(drillSumFrom));
ui.hold(el.dsDelete, async () => {
  const d = drills.find(x => x.id === drillSumId);
  if(!d || !(owner || d.by === myUid())) return;
  try { await cloud.delete("drills/" + d.id); }
  catch(e){ console.warn("[drill]", e); ui.toast("Couldn't delete that drill."); return; }
  drills = drills.filter(x => x.id !== d.id);
  if(drill && drill.id === d.id) drill = null;
  ui.toast("Drill deleted.");
  openPage(drillSumFrom);
});
ui.tap(el.drillCardOpen, () => { const d = liveDrillDoc(); if(d) resumeDrill(d.id); });

function stopDrills(){
    if(unsubDrills){ unsubDrills(); unsubDrills = null; }
    drills = []; drill = null;
}

export { drillPlayer, drills, drillsWord, historyRows, listDrills, paintDrillCard, paintSpot, renderDrillSetup, renderDrillSum, startDrill, stopDrills, watchDrills };
