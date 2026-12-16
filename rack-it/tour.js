import { cloud } from "../shared/cloud.js";
import * as Z from "./zargo.js";
import * as B from "./bracket.js";
import { people } from "../shared/people.js";
import { connect } from "../shared/connect.js";
import { ui } from "../shared/ui.js";
import { APP_ID, GAME_LABEL, LOOSE, el } from "./core.js";
import { rackResults, weightOf } from "./live.js";
import { applyGameDefaults, openSetup, proposeTargets, recentFor, renderSetup, selfPlayable, setup } from "./setup.js";
import { countedRacks } from "./history.js";
import { DAY, cfg, current, finishing, firstName, friendMode, matches, myUid, openPage, openShared, owner, ratings, show, statsOf, whenText } from "./app.js";

let tours = [], unsubTours = null;   // Tournaments (2.28.0): every one this phone may list, watched
let tourNew = null;                  // Start a tournament: what's been picked so far
// tourView: { mode: "path" | "draw", side, round (a column key), scrolled } — the page's place.
let tourId = null, tourDoc = null, tourGone = false, tourUnsub = null, tourView = { side: null, round: null }, tourStage = "";   // the open page
let fabSeen = null;   // the IntersectionObserver behind the Your match button (watchMyCard)
// ---------- tournaments (2.28.0, TOURNAMENT.md) ----------
// One document a tournament (tournaments/<id>): its settings, its entrants, the draw (seeds) and
// the results by fixture key. Who plays in every later match is worked out from those by
// bracket.js, the same way on every phone, so a result is one small write and correcting one
// fixes everything after it. The organiser (`by`) runs it: the settings, who's in, the draw,
// every result. From Session 3 (2.29.0) players enter their own and say Not right to one they
// didn't enter, and the organiser's phone rates the tournament when it finishes (§3.7).
const FORMAT_WORD = { single: "single elimination", double: "double elimination", robin: "round robin", groups: "groups, then a knockout" };
const SIDE_WORD = { W: "Winners' side", L: "Losers' side", G: "Groups" };
// The two halves of a groups tournament: the groups, then the knockout (side "W" in bracket.js).
const sideWord = (t, s) => t && t.format === "groups" ? (s === "G" ? "Groups" : "Knockout") : SIDE_WORD[s];
const TOUR_MAX = 32;
// A round robin takes 12 at most (66 matches); elimination 32.
const tourMax = t => t && t.format === "robin" ? B.ROBIN_MAX : TOUR_MAX;
const isRobin = t => !!t && t.format === "robin";
const isGroups = t => !!t && t.format === "groups";
// The fewest a format draws with: three, or six for groups (two groups of three).
const tourMin = t => isGroups(t) ? B.GROUPS_MIN : 3;
// "2 groups of 4, then a knockout of 4", for n in a groups tournament.
function groupsWords(n){
  const G = B.groupCount(n), lo = Math.floor(n / G), hi = Math.ceil(n / G);
  return `${G} groups of ${lo === hi ? lo : lo + " or " + hi}, then a knockout of ${2 * G}`;
}
// "Ann won", "Ann and Ben share first", or null while nobody has.
function winnerWords(t, places){
  const top = places.filter(s => s.place === 1);
  if(!top.length) return null;
  if(top.length === 1 || !isRobin(t)) return `${tName(t, top[0].id)} won`;
  return `${top.map(s => firstName(tName(t, s.id))).join(" and ").replace(/ and (?=.* and )/g, ", ")} share first`;
}
const safely = (fn, fallback) => { try { return fn(); } catch(e){ console.warn("[bracket]", e); return fallback; } };
const ordinal = n => n + ((n % 100 >= 11 && n % 100 <= 13) ? "th" : ({ 1: "st", 2: "nd", 3: "rd" })[n % 10] || "th");
const placeText = s => s.placeTo > s.place ? `${ordinal(s.place)}–${ordinal(s.placeTo)}` : ordinal(s.place);
const tourPath = id => "tournaments/" + id;
const meIn = t => { const ids = new Set([myUid(), people.meId()].filter(Boolean)); return (t.players || []).find(id => ids.has(id) || ids.has(people.resolve(id))) || null; };
const isMineTour = t => t.by === myUid() || (t.uids || []).includes(myUid());
const runsTour = t => !!t && (t.by === myUid() || owner);
const organiserName = t => firstName(t.byName || people.nameOf(t.by, "Someone"));
// Who may do what with one match's result (TOURNAMENT.md §3.5, §6). The organiser enters,
// changes and clears any, until the finish rates it. An entrant enters their own match while
// it's live, and changes their own entry until it's disputed or a later match depends on it.
// Not right is for a result you're in and didn't enter, while it's live.
const inFixture = (f, uid) => !!uid && (f.a === uid || f.b === uid);
const resultOf = (t, f) => (t.results || {})[f.key] || null;
function mayEnter(t, f){
  if(!t || t.ratedAt || !f.a || !f.b) return false;
  if(runsTour(t)) return f.status === "ready" || f.status === "done" || !!f.ignored;
  if(t.status !== "live" || !inFixture(f, myUid())) return false;
  if(f.status === "ready") return true;
  const r = f.status === "done" && resultOf(t, f);
  return !!r && r.by === myUid() && !r.wrongBy && safely(() => B.canClear(t, f.key), false);
}
function mayDispute(t, f){
  const r = f.status === "done" && resultOf(t, f);
  return !!r && t.status === "live" && !t.ratedAt && !runsTour(t) && inFixture(f, myUid()) && r.by !== myUid() && !r.wrongBy;
}
const disputes = t => Object.entries(t.results || {}).filter(([, r]) => r && r.wrongBy);
// "3–1 to Kenny", or "a walkover to Kenny".
function resultWords(t, f, r){
  const who = r.w === "b" ? f.b : f.a, me = who && who === meIn(t);
  const name = me ? "you" : tName(t, who);
  return r.wo ? `a walkover to ${name}` : `${Math.max(r.a, r.b)}–${Math.min(r.a, r.b)} to ${name}`;
}
const whoEntered = (t, r) => r.by === myUid() ? "You" : r.by === t.by ? organiserName(t) : firstName(people.nameOf(r.by, tNameOfUid(t, r.by)));
const tNameOfUid = (t, uid) => tName(t, (t.players || []).find(x => x === uid) || uid);

function watchTours(){
  if(unsubTours) unsubTours();
  const me = myUid();
  let inThem = [], mine = [];
  const got = () => {
    const byId = new Map();
    for(const t of [...inThem, ...mine]) byId.set(t.id, t);
    tours = [...byId.values()].sort((x, y) => (y.createdAt || 0) - (x.createdAt || 0));
    paintTourCards();
    if(current === "tours") renderTours();
    for(const t of tours) maybeFinish(t);
  };
  const warn = e => console.warn("[tournaments]", e);
  // The owner lists every tournament; anyone else the ones they're in, and the ones they run
  // without playing: the two queries the rules allow (TOURNAMENT.md §5).
  if(!friendMode){
    unsubTours = cloud.watchList("tournaments", rows => { inThem = rows; got(); }, { orderBy: "createdAt", desc: true, limit: 100 }, warn);
    return;
  }
  const a = cloud.watchList("tournaments", rows => { inThem = rows; got(); }, { where: ["uids", "array-contains", me] }, warn);
  const b = cloud.watchList("tournaments", rows => { mine = rows; got(); }, { where: ["by", "==", me] }, warn);
  unsubTours = () => { a(); b(); };
}
async function listTours(){
  if(!friendMode) return cloud.list("tournaments", { orderBy: "createdAt", desc: true });
  const me = myUid();
  const [a, b] = await Promise.all([cloud.list("tournaments", { where: ["uids", "array-contains", me] }),
    cloud.list("tournaments", { where: ["by", "==", me] })]);
  const byId = new Map([...a, ...b].map(t => [t.id, t]));
  return [...byId.values()].sort((x, y) => (y.createdAt || 0) - (x.createdAt || 0));
}

// An entrant's name: who they are to this phone, or the name the tournament keeps for them.
function tName(t, id){
  if(!id) return "Someone";
  const p = people.get(people.resolve(id));
  if(p && p.name) return p.name;
  const i = (t.players || []).indexOf(id);
  return (i >= 0 && t.names && t.names[i]) || "Someone";
}
function tAvatar(t, id, size = 36){
  const av = people.avatar(people.resolve(id), size);
  if(!people.get(people.resolve(id))) av.textContent = ([...tName(t, id)][0] || "?").toUpperCase();
  return av;
}
function raceText(t){
  const r = t.race || {}, w = r.w || 3, bits = [];
  if(t.format === "double" && r.l) bits.push(`losers' side ${r.l}`);
  if(r.f && !isRobin(t)) bits.push(`final ${r.f}`);
  return `Race to ${w}` + (bits.length ? ` · ${bits.join(" · ")}` : "");
}
const isHcp = t => !!t && t.handicap === "racks";
const tourLine = t => `${GAME_LABEL[t.game] || "Trad-Eight"} · ${FORMAT_WORD[t.format] || FORMAT_WORD.single} · ${raceText(t).toLowerCase()}${isHcp(t) ? " · handicapped" : ""}`;
// A match's two targets (TOURNAMENT.md §3.11): the race chart's when handicapped, else the race twice.
const targetsOf = f => f.targets || { a: f.race, b: f.race };
const level = f => { const g = targetsOf(f); return g.a === g.b; };
// "race to 3", or "race to 5 v 3" when the handicap makes the two targets differ.
const raceWords = f => { const g = targetsOf(f); return g.a === g.b ? `race to ${g.a}` : `race to ${g.a} v ${g.b}`; };
const stateOf = t => t.seeds ? safely(() => B.state(t), []) : [];
// The match this phone's player has next: ready, else the one they're waiting for.
function myFixture(t, st = stateOf(t)){
  const me = meIn(t);
  if(!me) return null;
  const mine = st.filter(f => (f.a === me || f.b === me) && f.status !== "bye");
  return mine.find(f => f.status === "ready") || mine.find(f => f.status === "waiting") || null;
}
function tourWhat(t){
  if(t.status === "open") return `Entries open · ${(t.players || []).length} in`;
  if(t.status === "done"){
    const top = safely(() => B.standings(t), []).find(s => s.place === 1);
    const w = winnerWords(t, safely(() => B.standings(t), []));
    return top ? (w && / share first$/.test(w) ? w.replace(/ share first$/, " shared first") : `Won by ${tName(t, top.id)}`) : "Ended early";
  }
  const st = stateOf(t), mine = myFixture(t, st);
  if(mine && mine.status === "ready") return "Live · your match is ready";
  const next = st.find(f => f.status === "ready");
  return next ? `Live · ${next.side === "L" ? "Losers' side, " + next.name.toLowerCase() : next.name}` : "Live";
}

// ---- Play: a card for each tournament you're in or running, and the Tournaments row ----
function paintTourCards(){
  // Runs signed out too, before the rest of this script: nothing here until there are tournaments.
  if(!tours.length){ el.tourCards.replaceChildren(); el.tourCards.classList.add("hidden"); el.toursSum.textContent = "Start one"; return; }
  const me = myUid();
  const on = tours.filter(t => (t.status === "open" || t.status === "live") && isMineTour(t));
  el.toursSum.textContent = on.length ? `${on.length} on` : "Start one, or see yours";
  const cards = on.slice(0, 2).map(t => {
    const c = document.createElement("div"), tx = document.createElement("span"), who = document.createElement("span"),
      what = document.createElement("small"), b = document.createElement("button");
    c.className = "resume"; tx.className = "t";
    who.textContent = t.by === me ? `${t.name} · you're running it` : `${organiserName(t)}'s tournament · you're in`;
    what.textContent = tourWhat(t);
    b.textContent = "Open";
    ui.tap(b, () => openTour(t.id));
    tx.append(who, what);
    c.append(tx, b);
    return c;
  });
  el.tourCards.replaceChildren(...cards);
  el.tourCards.classList.toggle("hidden", !cards.length);
}
ui.tap(el.toursBtn, () => openPage("tours"), LOOSE);
ui.tap(el.toursBack, () => openPage("setup"));
ui.tap(el.tourStartBtn, () => openTourNew());

// ---- the Tournaments page ----
function renderTours(){
  const rank = t => t.status === "live" ? 0 : t.status === "open" ? 1 : 2;
  const list = tours.slice().sort((x, y) => rank(x) - rank(y) || (y.createdAt || 0) - (x.createdAt || 0));
  el.noTours.classList.toggle("hidden", list.length > 0);
  el.tourList.replaceChildren(...list.map(t => {
    const li = document.createElement("li"), b = document.createElement("button"),
      top = document.createElement("span"), meta = document.createElement("span");
    b.className = "hrow" + (t.status === "done" ? "" : " live");
    top.className = "hscore"; meta.className = "lbl hmeta";
    top.textContent = t.name;
    meta.textContent = `${tourWhat(t)} · ${whenText(t.createdAt)}` + (isMineTour(t) ? "" : ` · ${organiserName(t)}'s`);
    b.append(top, meta);
    ui.tap(b, () => openTour(t.id));
    li.append(b);
    return li;
  }));
}

// ---- settings: one card of rows, each opening a sheet (start page and lobby alike) ----
function tourSettingRows(t, change){
  const row = (k, v, fn) => {
    const b = document.createElement("button"), kk = document.createElement("span"), vv = document.createElement("span");
    b.type = "button"; b.className = "foldhead";
    kk.className = "foldk lbl"; kk.textContent = k;
    vv.className = "foldv"; vv.textContent = v;
    b.append(kk, vv);
    ui.tap(b, fn, LOOSE);
    return b;
  };
  const choose = async (title, field, options) => {
    const v = await ui.sheet({ title, items: options.map(([value, label]) => ({ label, value, primary: t[field] === value })) });
    if(v !== null && v !== undefined && v !== t[field]) change({ [field]: v });
  };
  const rows = [
    row("Name", t.name, async () => { const v = await askTourName(t.name); if(v && v !== t.name) change({ name: v }); }),
    row("Game", GAME_LABEL[t.game], () => choose("Game", "game", [["eight", "Trad-Eight"], ["standard", "Trad-Nine"]])),
    row("Format", t.format === "double" ? "Double elimination" : isRobin(t) ? "Round robin" : isGroups(t) ? "Groups, then a knockout" : "Single elimination",
      () => choose("Format", "format", [["single", "Single elimination"], ["double", "Double elimination"],
        ["robin", `Round robin · everyone plays everyone, ${B.ROBIN_MAX} at most`],
        ["groups", `Groups, then a knockout · the top two of each group go through, ${B.GROUPS_MIN} to ${B.GROUPS_MAX}`]])),
    row("Race", raceText(t), async () => { const r = await askRace(t); if(r) change({ race: r }); }),
    row("Handicap", isHcp(t) ? "Race chart" : "Off", async () => {
      const v = await ui.sheet({ title: "Handicap", items: [
        { label: "Off · everyone races to the race", value: "off", primary: !isHcp(t) },
        { label: "Race chart · from the ratings at the start, the higher rated races to the race", value: "racks", primary: isHcp(t) }] });
      if(v && v !== (isHcp(t) ? "racks" : "off")) change({ handicap: v });
    })
  ];
  if(t.format === "double") rows.push(row("Final", t.final === "reset" ? "Decider if the losers' side wins" : "One final",
    () => choose("Final", "final", [["one", "One final"], ["reset", "Decider if the losers' side wins"]])));
  else if(!isRobin(t)) rows.push(row("Third place", t.third ? "Play-off" : "Off", () => choose("Third place", "third", [[false, "Off"], [true, "Play-off"]])));
  rows.push(row("Draw", t.seeding === "rating" ? "By rating" : "Random",
    () => choose("Draw", "seeding", [["random", "Random"], ["rating", "By rating · highest first, top two apart"]])));
  return rows;
}
function askTourName(cur){
  return ui.sheet({ title: "Name", body: close => {
    const wrap = document.createElement("div"), inp = document.createElement("input"), ok = document.createElement("button");
    wrap.className = "tsheet";
    inp.type = "text"; inp.maxLength = 40; inp.value = cur; inp.autocomplete = "off";
    ok.className = "primary"; ok.textContent = "Save";
    ui.tap(ok, () => close(inp.value.trim() || null));
    wrap.append(inp, ok);
    setTimeout(() => inp.focus(), 60);
    return wrap;
  } });
}
// − n + : a number on a row, for a race or a score. Never typed, so the keyboard stays down.
function stepper(label, value, min, max, onChange, { stack = false } = {}){
  const row = document.createElement("div"), who = document.createElement("span"), minus = document.createElement("button"),
    fig = document.createElement("b"), plus = document.createElement("button");
  row.className = "tstep" + (stack ? " stack" : ""); who.className = "who";
  if(typeof label === "string") who.textContent = label; else who.append(...label);
  minus.type = plus.type = "button";
  minus.textContent = "−"; plus.textContent = "+";
  minus.setAttribute("aria-label", "One fewer"); plus.setAttribute("aria-label", "One more");
  let v = value;
  const paint = () => { fig.textContent = String(v); minus.disabled = v <= min; plus.disabled = v >= max; };
  const set = n => { v = Math.max(min, Math.min(max, n)); paint(); onChange(v); };
  ui.tap(minus, () => set(v - 1), LOOSE);
  ui.tap(plus, () => set(v + 1), LOOSE);
  paint();
  row.append(who, minus, fig, plus);
  return Object.assign(row, { set });
}
function askRace(t){
  const r = t.race || {}, double = t.format === "double";
  let w = r.w || 3, l = r.l || w, f = r.f || w, lMoved = !!r.l, fMoved = !!r.f;
  return ui.sheet({ title: "Race", body: close => {
    const wrap = document.createElement("div"), ok = document.createElement("button"), note = document.createElement("p");
    wrap.className = "tsheet";
    note.className = "thint";
    note.textContent = "Racks to win a match. The losers' side is often one shorter, the final often longer.";
    const lRow = stepper("Losers' side", l, 1, 15, n => { l = n; lMoved = true; });
    const fRow = stepper("Final", f, 1, 15, n => { f = n; fMoved = true; });
    const wRow = stepper("Every match", w, 1, 15, n => {
      w = n;
      if(!lMoved){ l = n; lRow.set(n); lMoved = false; }
      if(!fMoved){ f = n; fRow.set(n); fMoved = false; }
    });
    ok.className = "primary"; ok.textContent = "Save";
    ui.tap(ok, () => {
      const out = { w };
      if(double && l !== w) out.l = l;
      if(f !== w && !isRobin(t)) out.f = f;
      close(out);
    });
    wrap.append(note, wRow, ...(double ? [lRow] : []), ...(isRobin(t) ? [] : [fRow]), ok);
    return wrap;
  } });
}

// ---- Who's in: chips of you, whoever played lately, friends and guests ----
function entrantChips(chosen, toggle){
  const me = people.meId();
  const order = [...new Set([me, ...chosen, ...recentFor(null)].filter(Boolean).map(people.resolve))];
  const rank = id => { const i = order.indexOf(id); return i < 0 ? Infinity : i; };
  const pool = people.players().filter(p => !p.deleted && (!friendMode || p.kind !== "household") && !(p.club && rank(p.id) === Infinity));
  const list = pool.sort((x, y) => rank(x.id) - rank(y.id) || String(x.name).localeCompare(String(y.name))).slice(0, 12);
  for(const id of chosen) if(!list.some(p => p.id === id) && people.get(id)) list.push(people.get(id));
  const chips = list.map(p => {
    const b = document.createElement("button"), n = document.createElement("span");
    b.type = "button";
    b.setAttribute("aria-pressed", String(chosen.includes(p.id)));
    n.textContent = p.name + (people.isMe(p.id) ? " (you)" : "");
    b.append(people.avatar(p.id, 36), n);
    ui.tap(b, () => toggle(p.id), LOOSE);
    return b;
  });
  const add = (label, fn) => { const b = document.createElement("button"); b.type = "button"; b.className = "add"; b.textContent = label; ui.tap(b, fn, LOOSE); return b; };
  chips.push(add("More players", async () => { const id = await people.pick({ title: "Add a player", exclude: chosen, app: APP_ID }); if(id) toggle(people.resolve(id), true); }));
  chips.push(add("+ Add a guest", async () => { const id = await people.addGuest(); if(id) toggle(people.resolve(id), true); }));
  return chips;
}

// ---- Start a tournament: one page, defaults first ----
function openTourNew(){
  const me = people.meId();
  tourNew = { name: `${firstName(people.nameOf(me, "My"))}'s tournament`, game: "eight", format: "single", final: "one", third: false,
    race: { w: 3 }, seeding: "random", players: me && selfPlayable(me) ? [people.resolve(me)] : [] };
  renderTourNew();
  show("tournew");
}
function renderTourNew(){
  const t = tourNew;
  if(!t) return;
  el.tnSettings.replaceChildren(...tourSettingRows(t, p => { Object.assign(t, p); renderTourNew(); }));
  el.tnChips.replaceChildren(...entrantChips(t.players, (id, add) => {
    if(t.players.includes(id)){ if(!add) t.players = t.players.filter(x => x !== id); }
    else if(t.players.length >= tourMax(t)) ui.toast(`${tourMax(t)} is the most ${isRobin(t) ? "a round robin" : "a tournament"} takes.`);
    else t.players = [...t.players, id];
    renderTourNew();
  }));
  const n = t.players.length;
  el.tnCount.textContent = String(n);
  el.tnHint.textContent = isGroups(t) && n >= B.GROUPS_MIN ? `${groupsWords(n)}. Opening it lets people join with the QR.`
    : isGroups(t) ? `Groups need ${B.GROUPS_MIN}. Open it now and the rest can join with the QR.`
    : n > tourMax(t) ? `A round robin takes ${B.ROBIN_MAX} at most: take ${n - tourMax(t)} out, or pick an elimination format.`
    : n >= 3 ? "Opening it lets people join with the QR. You draw and start when everyone's in."
    : "You need three to draw. Open it now and the rest can join with the QR.";
}
ui.tap(el.tnBack, () => { tourNew = null; openPage("tours"); });
ui.tap(el.tnOpen, () => openForEntries());
function openForEntries(){
  const t = tourNew;
  if(!t) return;
  const me = myUid(), meId = people.meId();
  const ids = [...new Set(t.players.map(people.resolve))];
  const accounts = new Set(people.uidsOf(ids));
  // The rules let a new tournament hold only you as an account; each friend goes in with a write
  // of their own after it (tourOrganises), in order, so nothing waits on anything.
  const first = ids.filter(id => !accounts.has(id) || id === me);
  const later = ids.filter(id => accounts.has(id) && id !== me);
  const race = { w: t.race.w || 3 };
  if(t.format === "double" && t.race.l) race.l = t.race.l;
  if(t.race.f) race.f = t.race.f;
  const doc = { name: t.name, game: t.game, format: t.format, final: t.format === "double" ? t.final : "one",
    third: t.format === "single" && !!t.third, race, seeding: t.seeding, ...(isHcp(t) ? { handicap: "racks" } : {}),
    by: me, byName: people.nameOf(meId, (cloud.user && cloud.user.displayName) || "Someone"),
    status: "open", createdAt: Date.now(), startedAt: null, endedAt: null,
    players: first, names: people.names(first).map((n, i) => n || tName(t, first[i])), uids: first.includes(me) ? [me] : [],
    seeds: null, results: {} };
  const id = cloud.newId();
  let failed = false;
  const oops = e => { console.warn("[tournament]", e); if(!failed){ failed = true; ui.toast("Couldn't save the tournament: " + (e.message || e)); } };
  cloud.save(tourPath(id), doc).catch(oops);
  const now = { players: [...doc.players], names: [...doc.names], uids: [...doc.uids] };
  for(const x of later){
    now.players.push(x); now.names.push(people.nameOf(x, "Player")); now.uids.push(x);
    cloud.patch(tourPath(id), { players: [...now.players], names: [...now.names], uids: [...now.uids] }).catch(oops);
  }
  tours = [{ id, ...doc, ...now }, ...tours];
  tourNew = null;
  openTour(id);
}

// ---- the tournament's page: the lobby while entries are open, then round by round ----
function openTour(id){
  closeTour();
  tourId = id;
  const known = tours.find(t => t.id === id);
  tourDoc = known ? { ...known } : null;
  tourView = { side: null, round: null };
  tourUnsub = cloud.watch(tourPath(id), doc => {
    if(tourId !== id) return;
    tourDoc = doc ? { id, ...doc } : null;
    tourGone = !doc;
    if(current === "tour" && !renderTour()){ ui.toast("That tournament has gone."); openPage("tours"); }
    if(tourDoc) maybeFinish(tourDoc);
  }, e => console.warn("[tournament]", e));
  openPage("tour");
  el.tBody.scrollTop = 0;   // only takes once the page shows: a hidden one keeps the last tournament's place
}
function closeTour(){
  if(tourUnsub){ tourUnsub(); tourUnsub = null; }
  hideFab();
  tourId = null; tourDoc = null; tourGone = false;
}
ui.tap(el.tBack, () => { closeTour(); openPage("tours"); });

const mk = (tag, cls, text) => { const n = document.createElement(tag); if(cls) n.className = cls; if(text !== undefined) n.textContent = text; return n; };
function renderTour(){
  if(!tourId) return false;
  const t = tourDoc;
  if(!t){
    if(tourGone) return false;
    el.tTitle.textContent = "Tournament";
    el.tBody.replaceChildren(mk("p", "dim", "Loading…"));
    el.tFoot.classList.add("hidden");
    return true;
  }
  el.tTitle.textContent = t.name || "Tournament";
  const body = [], foot = [];
  hideFab();
  if(t.status === "open") paintLobby(t, body, foot);
  else paintBracket(t, body, foot);
  el.tBody.replaceChildren(...body);
  el.tFoot.replaceChildren(...foot);
  el.tFoot.classList.toggle("hidden", !foot.length);
  // A new tournament, or the next stage of one (the draw, the finish), starts at the top.
  const stage = t.id + ":" + t.status;
  if(stage !== tourStage){ tourStage = stage; el.tBody.scrollTop = 0; }
  return true;
}
function saveTour(t, fields){
  Object.assign(tourDoc, fields);
  renderTour();
  return cloud.patch(tourPath(t.id), fields).catch(e => {
    console.warn("[tournament]", e);
    ui.toast(e && e.code === "permission-denied" ? "That change wasn't allowed." : "Couldn't save: " + (e.message || e));
  });
}

// ---- the lobby ----
function paintLobby(t, body, foot){
  const org = runsTour(t), me = myUid(), mine = meIn(t);
  body.push(mk("p", "lbl dim", tourLine(t)));
  const players = t.players || [];
  body.push(mk("h3", "lbl sechead", `Who's in · ${players.length}`));
  const list = mk("ul", "rows");
  for(const id of players){
    const li = mk("li"), who = mk("span", "who");
    who.append(mk("div", "l1", tName(t, id) + (id === mine ? " (you)" : "")),
      mk("div", "l2", id === t.by ? "running it" : String(id).startsWith("g_") ? "guest" : (t.uids || []).includes(id) ? "" : "no phone"));
    li.append(tAvatar(t, id, 36), who);
    if(org || id === mine){
      const more = mk("button", "more", "⋯");
      more.type = "button";
      more.setAttribute("aria-label", "More for " + tName(t, id));
      ui.menu(more, { title: tName(t, id), items: [{ label: !org ? "Hold to leave" : id === mine ? "Hold to take yourself out" : "Hold to remove",
        value: "rm", hold: true, run: () => removeEntrant(t, id) }] });
      li.append(more);
    }
    list.append(li);
  }
  if(!players.length) list.append(Object.assign(mk("li", "empty"), { textContent: "Nobody yet." }));
  body.push(list);
  if(org){
    const qr = mk("button", "quiet", "Show QR"), add = mk("button", "quiet", "Add players");
    ui.tap(qr, () => showTourQR(t));
    ui.tap(add, () => addEntrant(t));
    body.push(qr, add);
    // The settings stay editable until Start.
    const card = mk("div", "settings");
    card.append(...tourSettingRows(t, p => {
      // Switching format drops the setting that belongs only to the other one.
      if(p.format !== "double") p.final = "one";
      if(p.format === "double" || p.format === "robin") p.third = false;
      saveTour(t, p);
    }));
    body.push(mk("h3", "lbl sechead", "Settings"), card);
    const discard = mk("button", "quiet warnbtn", "Hold to discard");
    ui.hold(discard, async () => {
      await cloud.delete(tourPath(t.id)).catch(e => ui.toast("Couldn't discard it: " + (e.message || e)));
      closeTour();
      openPage("tours");
    });
    body.push(discard);
    const start = mk("button", "primary", "Draw and start");
    const over = players.length > tourMax(t), few = players.length < tourMin(t);
    start.disabled = few || over;
    ui.tap(start, () => drawAndStart(t));
    foot.push(mk("p", "thint", few && isGroups(t) ? `Groups need ${B.GROUPS_MIN} or more. Show the QR, or add players.`
      : few ? "Three or more to draw. Show the QR, or add players."
      : isGroups(t) ? `${groupsWords(players.length)}. Shows the groups first.`
      : over ? `A round robin takes ${B.ROBIN_MAX} at most: take ${players.length - tourMax(t)} out, or pick an elimination format.`
      : isRobin(t) ? `Everyone plays everyone: ${players.length * (players.length - 1) / 2} matches. Shows round 1 first.`
      : "Shows the draw first. Settings stay editable until Start."), start);
  } else if(mine){
    body.push(mk("p", "note", `You're in. Waiting for ${organiserName(t)} to start.`));
  }
}
function removeEntrant(t, id){
  const i = (t.players || []).indexOf(id);
  if(i < 0) return;
  const players = t.players.filter((_, j) => j !== i), names = (t.names || []).filter((_, j) => j !== i), uids = (t.uids || []).filter(x => x !== id);
  saveTour(t, { players, names, uids });
  if(id === myUid() && !runsTour(t)){ closeTour(); openPage("setup"); ui.toast("You've left it."); }
}
async function addEntrant(t){
  if((t.players || []).length >= tourMax(t)) return ui.toast(`${tourMax(t)} is the most ${isRobin(t) ? "a round robin" : "a tournament"} takes.`);
  const picked = await people.pick({ title: "Add a player", exclude: t.players || [], app: APP_ID });
  if(!picked) return;
  const id = people.resolve(picked);
  if((t.players || []).includes(id)) return ui.toast(`${tName(t, id)} is in already.`);
  const account = people.uidsOf([id]).length > 0;
  saveTour(t, { players: [...(t.players || []), id], names: [...(t.names || []), people.nameOf(id, "Player")],
    uids: account ? [...(t.uids || []), id] : [...(t.uids || [])] });
}
function showTourQR(t){
  const qr = connect.showQR({ app: APP_ID, game: { id: "t_" + t.id, title: `Join ${organiserName(t)}'s tournament` } });
  const seen = new Set(t.players || []);
  const off = cloud.watch(tourPath(t.id), d => {
    if(!d) return;
    (d.players || []).forEach((x, i) => {
      if(seen.has(x)) return;
      seen.add(x);
      qr.say(`${firstName((d.names && d.names[i]) || people.nameOf(x, "Someone"))} joined · ${d.players.length} in`);
    });
  }, e => console.warn("[tournament qr]", e));
  const timer = setInterval(() => { if(!document.querySelector(".cn-ov")){ clearInterval(timer); off(); } }, 500);
}
async function drawAndStart(t){
  if((t.players || []).length < tourMin(t)) return;
  const ratingsNow = {};
  for(const id of t.players){ const st = statsOf(id); if(st && Number.isFinite(st.zargo)) ratingsNow[id] = st.zargo; }
  // Handicapped (§3.11): every entrant's rating frozen at Start, 500 for anyone without one.
  const zargos = isHcp(t) ? Object.fromEntries(t.players.map(id => [id, id in ratingsNow ? Math.round(ratingsNow[id]) : B.NO_RATING])) : null;
  for(;;){
    const seeds = B.draw(t.players, { seeding: t.seeding, ratings: ratingsNow });
    const r1 = safely(() => B.state({ ...t, seeds, results: {}, ...(zargos ? { zargos } : {}) }).filter(f => (f.side === "W" || f.side === "R") && f.round === 1), []);
    const out1 = isRobin(t) ? B.sitsOut(seeds.length)[1] : null;
    const v = await ui.sheet({ title: "The draw", body: close => {
      const wrap = mk("div", "tsheet"), ul = mk("ul", "reclist");
      wrap.append(mk("p", "thint", `Round 1 · ${t.seeding === "rating" ? "by rating" : "drawn at random"}`));
      for(const f of r1){
        const li = mk("li");
        li.append(mk("span", "", f.status === "bye" ? `${tName(t, f.winner)} has a bye`
          : zargos && !level(f) ? `${tName(t, f.a)} ${f.targets.a} v ${tName(t, f.b)} ${f.targets.b}` : `${tName(t, f.a)} v ${tName(t, f.b)}`));
        ul.append(li);
      }
      if(out1) ul.append(Object.assign(mk("li"), { textContent: `${tName(t, seeds[out1 - 1])} sits this round out` }));
      // Groups: who's in each, rather than the first round.
      if(isGroups(t)){
        ul.replaceChildren(...safely(() => B.groups({ ...t, seeds, results: {} }), []).map(g =>
          Object.assign(mk("li"), { textContent: `Group ${g.group}: ${g.ids.map(id => tName(t, id)).join(", ")}` })));
        wrap.firstChild.textContent = `${groupsWords(seeds.length)} · ${t.seeding === "rating" ? "by rating" : "drawn at random"}`;
      }
      const go = mk("button", "primary", "Start"), again = mk("button", "quiet", "Redraw");
      ui.tap(go, () => close("start"));
      ui.tap(again, () => close("redraw"));
      wrap.append(ul);
      // The ratings the handicap is fixed from, so a wrong one is seen before Start.
      if(zargos){
        const zl = mk("ul", "reclist");
        for(const id of [...t.players].sort((x, y) => zargos[y] - zargos[x]))
          zl.append(Object.assign(mk("li"), { textContent: `${tName(t, id)} ${zargos[id]}${id in ratingsNow ? "" : " · no rating yet"}` }));
        wrap.append(mk("p", "thint", "Handicapped from these ratings, fixed at Start. Fix a guest's in Players first if one is wrong."), zl);
      }
      wrap.append(go, again);
      return wrap;
    } });
    if(v === "redraw") continue;
    if(v !== "start") return;
    // Someone may have joined while the draw was up: draw again with them in it.
    const fresh = tourDoc && tourDoc.id === t.id ? tourDoc : t;
    if(fresh.status !== "open") return;
    if((fresh.players || []).length !== t.players.length || fresh.players.some(x => !t.players.includes(x))){
      ui.toast("Someone joined while the draw was up. Here it is again.");
      return drawAndStart(fresh);
    }
    tourView = { side: null, round: null };
    saveTour(t, { seeds, status: "live", startedAt: Date.now(), results: {}, ...(zargos ? { zargos } : {}) });
    return;
  }
}

// ---- live and done: Your path, then the whole draw (2.30.0, TOURNAMENT.md §3.8) ----
// Two views under one .seg. Your path (an entrant's default) is your matches top to bottom:
// played, the one you're in, one ahead "if you win". The whole draw shows one round across the
// screen with the next peeking in from the right, joined by lines, so who goes where is on
// screen without a tree. Both use one match card; tapping any card opens one match sheet.
// The final (and a decider) close the winners' side's rounds; third place is a last column.
const isFinal = f => f.key === "F" || f.key === "F2";
function sideOf(f){ return f.side === "L" ? "L" : f.side === "G" ? "G" : "W"; }
// A column of the draw: a round, a final, third place, or (groups) a whole group.
const roundKey = f => f.key === "T" ? "T" : f.key === "F2" ? "F2" : f.key === "F" ? "F" : f.side === "G" ? "G" + f.group : sideOf(f) + f.round;
const oneRound = name => ({ "Quarter-finals": "Quarter-final", "Semi-finals": "Semi-final" })[name] || name;
// "Quarter-final", "Losers' side · Round 2", "Winners' side final", "Final", "Third place".
function roundTitle(t, f){
  if(f.key === "T" || isFinal(f) || / side final$/.test(f.name)) return f.name;
  return (t.format === "double" ? SIDE_WORD[sideOf(f)] + " · " : "") + oneRound(f.name);
}
// Card geometry, in rem so a phone at its largest text still lines up: worked out, not measured.
const MC_H = 6, MC_GAP = .75, PEEK = 90, GUTTER = 28;
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

// The decider before anyone knows it's needed: a card that says so, never a sheet.
function deciderPlaceholder(t, st){
  if(t.format !== "double" || t.final !== "reset" || st.some(f => f.key === "F2")) return null;
  const F = st.find(f => f.key === "F");
  return F ? { key: "F2", side: "F", round: 2, slot: 1, name: "Decider", from: F.from, race: F.race, a: null, b: null,
    empty: [false, false], status: "waiting", phantom: true } : null;
}
// The rounds of one side, as columns: [{ k, name, list }].
function columnsOf(t, st, side){
  const cols = [];
  const list = st.filter(f => sideOf(f) === side && f.key !== "T");
  const dec = side === "W" ? deciderPlaceholder(t, st) : null;
  if(dec) list.push(dec);
  for(const f of list){
    const k = roundKey(f);
    let c = cols.find(x => x.k === k);
    if(!c) cols.push(c = { k, name: f.side === "G" ? "Group " + f.group : f.name, list: [] });
    c.list.push(f);
  }
  const T = side === "W" && st.find(f => f.key === "T");
  if(T) cols.push({ k: "T", name: "Third place", list: [T] });
  return cols;
}
// The match this phone's player is in now (ready, or waiting for an opponent), from their path.
const myNow = (t, me) => me ? (safely(() => B.path(t, me), []).find(s => s.step === "now") || null) : null;

function paintBracket(t, body){
  const org = runsTour(t), st = stateOf(t), me = meIn(t);
  const finished = safely(() => B.finished(t), false);
  const places = safely(() => B.standings(t), []);
  body.push(mk("p", "lbl dim", tourLine(t)));
  if(t.status === "done"){
    body.push(mk("p", "sumwin", winnerWords(t, places) || "Ended early"));
    if(!finished) body.push(mk("p", "thint", `${organiserName(t)} ended it before the last match.`));
  }
  if(me && t.status === "live"){
    const last = lastResultCard(t, st, me);
    if(last) body.push(last);
  }
  // The organiser settles each Not right: a card for each, above everything else.
  if(org && t.status === "live"){
    for(const [key] of disputes(t)){
      const f = st.find(x => x.key === key);
      if(!f || !f.result) continue;
      const card = mk("div", "resume tdispute"), tx = mk("span", "t"), go = mk("button", "", "Settle");
      tx.append(mk("span", "", `${firstName(tNameOfUid(t, f.result.wrongBy))} says not right`),
        mk("small", "", `${tName(t, f.a)} v ${tName(t, f.b)} · ${whoEntered(t, f.result)} entered ${resultWords(t, f, f.result)}`));
      ui.tap(go, () => openResult(t, f));
      card.append(tx, go);
      body.push(card);
    }
  }
  const pending = finishWords(t, st);
  if(pending) body.push(mk("p", "thint" + (pending.warn ? " warn" : ""), pending.text));
  const odd = safely(() => B.ignored(t), []).filter(k => k !== "F2" || st.some(f => f.key === "F2"));
  if(org && odd.length) body.push(mk("p", "thint warn", `${odd.length === 1 ? "One result doesn't" : odd.length + " results don't"} fit the draw any more. Tap ${odd.length === 1 ? "it" : "them"} in the draw to clear.`));
  // Your path | Whole draw: an entrant opens on their path, anyone else on the draw.
  if(!tourView.mode || (tourView.mode === "path" && !me)) tourView.mode = me ? "path" : "draw";
  if(me){
    const seg = mk("div", "seg");
    for(const [m, label] of [["path", "Your path"], ["draw", "Whole draw"]]){
      const b = mk("button", "", label);
      b.type = "button";
      b.setAttribute("aria-pressed", String(tourView.mode === m));
      ui.tap(b, () => { if(tourView.mode !== m){ tourView = { ...tourView, mode: m, scrolled: false }; renderTour(); } });
      seg.append(b);
    }
    body.push(seg);
  }
  if(tourView.mode === "path") paintPath(t, st, me, places, body);
  else paintDraw(t, st, me, body);
  // Groups: each group's table, the two going through marked once it's finished.
  if(isGroups(t)) for(const g of safely(() => B.groups(t), [])){
    const played = g.rows.some(r => r.played);
    body.push(mk("h3", "lbl sechead", `Group ${g.group}` + (g.finished ? " · done" : "")));
    const gl = mk("ul", "rows");
    for(const r of g.rows){
      const li = mk("li"), who = mk("span", "who"), d = r.rf - r.ra;
      who.append(mk("div", "l1", tName(t, r.id) + (r.id === me ? " (you)" : "")),
        mk("div", "l2 trec" + (r.through ? " thru" : ""), `${r.won}–${r.lost} · ${d > 0 ? "+" + d : d} ${Math.abs(d) === 1 ? "rack" : "racks"}` + (r.through ? " · through" : "")));
      li.append(mk("span", "tplace" + (played ? "" : " dim"), played ? placeText(r) : "—"), tAvatar(t, r.id, 36), who);
      gl.append(li);
    }
    body.push(gl);
  }
  // Standings: everyone placed once it's done; before that, who's still in and who's out.
  // A round robin's is a table from the first result: won–lost and rack difference a row.
  const robinT = isRobin(t), anyPlayed = robinT && places.some(s => s.played);
  body.push(mk("h3", "lbl sechead", robinT ? "Table" : t.status === "done" ? "Standings" : "Still in, and out"));
  const ul = mk("ul", "rows");
  for(const s of places){
    const li = mk("li"), who = mk("span", "who");
    who.append(mk("div", "l1", tName(t, s.id) + (s.id === me ? " (you)" : "")));
    if(robinT){
      // The record under the name, so a phone at its largest text never runs out of width.
      const d = s.rf - s.ra;
      who.append(mk("div", "l2 trec", `${s.won} won · ${s.lost} lost · ${d > 0 ? "+" + d : d} ${Math.abs(d) === 1 ? "rack" : "racks"}`));
      li.append(mk("span", "tplace" + (anyPlayed ? "" : " dim"), anyPlayed ? placeText(s) : "—"), tAvatar(t, s.id, 36), who);
    } else li.append(mk("span", "tplace" + (s.place ? "" : " dim"), s.place ? placeText(s) : t.status === "done" ? "—" : "still in"), tAvatar(t, s.id, 36), who);
    ul.append(li);
  }
  body.push(ul);
  if(org && t.status === "live"){
    const end = mk("button", "quiet warnbtn", "Hold to end early");
    ui.hold(end, () => finishTour(t, { early: true }));
    body.push(end);
    body.push(mk("p", "thint", "Ends it as it stands and moves the ratings. The matches left aren't played."));
  }
}

// ---- the match card: the same in both views ----
// opts: { ahead } for Your path's "if you win" step, with this phone's player put in the slot
// their match feeds; { now } marks the step you're in.
function matchCard(t, f, st, { ahead = null } = {}){
  const me = meIn(t), b = mk("button", "mc");
  b.type = "button";
  b.dataset.key = f.key;
  const r = f.status === "done" ? f.result : null;
  const yours = f.status === "ready" && !!me && (f.a === me || f.b === me);
  const wrong = r && r.wrongBy;
  let label = f.phantom ? "decider · if needed" : ahead ? (isRobin(t) || f.side === "G" ? "next" : "if you win")
    : f.ignored ? "doesn't fit" : wrong ? `${firstName(tNameOfUid(t, r.wrongBy))} says not right`
    : f.status === "bye" ? "bye" : r && r.wo ? "walkover" : r ? "played"
    : f.status === "ready" ? (yours ? "to play · you" : "to play") : "waiting";
  const lab = mk("span", "lbl mcst", label);
  if(f.status === "ready" && !f.ignored && !ahead) lab.classList.add("go");
  if(f.ignored || wrong) b.classList.add("odd");
  if(yours) b.classList.add("you");
  b.append(lab);
  for(const i of [0, 1]){
    let id = i ? f.b : f.a;
    if(!id && ahead && (f.from[i] || {}).winner === ahead) id = me;
    const row = mk("span", "mcp");
    if(id){
      row.append(tAvatar(t, id, 28), mk("span", "nm", tName(t, id)));
      if(f.winner === id && (r || f.status === "bye")){ row.classList.add("won"); row.querySelector(".nm").textContent += " ✓"; }
    } else {
      const src = f.from[i] || {}, key = src.winner || src.loser;
      const words = f.empty && f.empty[i] ? "No opponent" : slotWords(f, i, st);
      const nm = mk("span", "nm tbd" + (key && !(f.empty && f.empty[i]) ? " src" : ""), words);
      if(key) nm.dataset.src = key;
      row.append(mk("span", "ghost"), nm);
    }
    const sc = mk("b", "mcs");
    if(r && !r.wo) sc.textContent = String(i ? r.b : r.a);
    row.append(sc);
    b.append(row);
  }
  if(f.status === "bye" || f.phantom) b.classList.add("still");
  else ui.tap(b, e => {
    // A "Winner of Mel v Rolf" name goes back to that match; anywhere else opens this one.
    const src = e && e.target && e.target.closest && e.target.closest(".src");
    if(src && src.dataset.src) return jumpTo(t, src.dataset.src);
    openMatch(t, f);
  });
  return b;
}

// ---- Your path ----
function paintPath(t, st, me, places, body){
  const steps = safely(() => B.path(t, me), []);
  const ol = mk("ol", "tpath");
  let nowLi = null;
  const nowKey = (steps.find(s => s.step === "now") || {}).key || null;
  for(const s of steps){
    const li = mk("li", "tps " + s.step);
    li.append(mk("span", "tdot"), mk("h3", "lbl tpt", roundTitle(t, s) + (s.step === "now" ? " · now" : "")));
    li.append(matchCard(t, s, st, s.step === "ahead" ? { ahead: nowKey } : {}));
    if(s.step === "now"){
      nowLi = li;
      if(s.status === "ready" && mayEnter(t, s)){
        const go = mk("button", "primary", "Enter the result");
        ui.tap(go, () => openResult(t, s));
        li.append(go);
        if(mayScore(t, s)){
          const sc = mk("button", "", liveFixtureMatch(t, s) ? "Being scored in Rack It" : "Score it in Rack It");
          ui.tap(sc, () => liveFixtureMatch(t, s) ? openShared(liveFixtureMatch(t, s).id) : scoreFixture(t, s));
          li.append(sc);
        }
      } else if(s.status === "ready"){
        li.append(mk("p", "thint", `${organiserName(t)} enters the result`));
      }
    }
    ol.append(li);
  }
  body.push(ol);
  const mine = places.find(p => p.id === me);
  if(isRobin(t)){ if(mine && t.status === "done") body.push(mk("p", "tpend", mine.place === 1 && mine.placeTo === 1 ? "You won" : `You finished ${placeText(mine)}`)); }
  else if(mine && mine.place) body.push(mk("p", "tpend", mine.place === 1 ? "You won" : `You're out · finished ${placeText(mine)}`));
  // It opens scrolled to the step you're in.
  if(nowLi && !tourView.scrolled){
    tourView.scrolled = true;
    requestAnimationFrame(() => nowLi.isConnected && nowLi.scrollIntoView({ block: "center", behavior: "auto" }));
  }
}

// ---- the whole draw: one round across, the next peeking in ----
function paintDraw(t, st, me, body){
  const double = t.format === "double", sides = double ? ["W", "L"] : isGroups(t) ? ["G", "W"] : ["W"];
  const now = myNow(t, me);
  const nowAt = (now && st.find(f => f.key === now.key && f.status === "ready")) || st.find(f => f.status === "ready")
    || [...st].reverse().find(f => f.status === "done") || st[0];
  if(!tourView.side || !sides.includes(tourView.side)) tourView.side = nowAt ? (nowAt.key === "T" ? "W" : sideOf(nowAt)) : "W";
  if(sides.length > 1){
    const seg = mk("div", "seg");
    for(const s of sides){
      const b = mk("button", "", sideWord(t, s));
      b.type = "button";
      b.setAttribute("aria-pressed", String(tourView.side === s));
      ui.tap(b, () => { tourView = { ...tourView, side: s, round: null }; renderTour(); });
      seg.append(b);
    }
    body.push(seg);
  }
  const cols = columnsOf(t, st, tourView.side);
  if(!cols.length) return;
  // A side opens on its match to play (yours first), else on the last round with a result.
  if(!tourView.round || !cols.some(c => c.k === tourView.round)){
    const here = (nowAt && cols.some(c => c.k === roundKey(nowAt)) && roundKey(nowAt))
      || (cols.find(c => c.list.some(f => f.status === "ready")) || {}).k
      || ([...cols].reverse().find(c => c.list.some(f => f.status === "done")) || cols[0]).k;
    tourView.round = here;
  }
  const ci = cols.findIndex(c => c.k === tourView.round), cur = cols[ci], nxt = cols[ci + 1] || null;
  const go = d => { const c = cols[ci + d]; if(c){ tourView = { ...tourView, round: c.k }; renderTour(); } };
  // The round row: ‹ Round 1 of 4 · then the quarter-finals ›
  const row = mk("div", "tround"), prev = mk("button", "quiet", "‹"), fwd = mk("button", "quiet", "›"), mid = mk("div", "trm");
  prev.type = fwd.type = "button";
  prev.setAttribute("aria-label", "The round before"); fwd.setAttribute("aria-label", "The next round");
  prev.disabled = ci <= 0; fwd.disabled = !nxt;
  ui.tap(prev, () => go(-1)); ui.tap(fwd, () => go(1));
  const m = /^Round (\d+)$/.exec(cur.name);
  mid.append(mk("b", "lbl", m ? `Round ${m[1]} of ${cols.length}` : `${cur.name} · ${ci + 1} of ${cols.length}`),
    mk("small", "", !nxt ? (cur.k[0] === "G" ? "then the knockout" : "the last round") : nxt.k === "F2" ? "then the decider, if needed"
      : nxt.k[0] === "G" ? `then group ${nxt.k.slice(1)}`
      : nxt.k === "T" ? "then the third-place match" : /^Round /.test(nxt.name) ? `then ${nxt.name.toLowerCase()}` : `then the ${nxt.name.toLowerCase()}`));
  row.append(prev, mid, fwd);
  body.push(row);

  // Positions, in rem, relative to the round on screen: it stacks from the top; a next-round card
  // sits midway between its two feeders, level with its one feeder, or below the one before it.
  const step = MC_H + MC_GAP, y = new Map();
  cur.list.forEach((f, i) => y.set(f.key, i * step));
  const feedersOf = f => (f.from || []).map(s => s.winner).filter(k => k && y.has(k) && cur.list.some(g => g.key === k));
  const placed = [];
  if(nxt){
    let floor = 0;
    for(const f of nxt.list){
      const fd = feedersOf(f);
      let at = fd.length ? fd.reduce((s, k) => s + y.get(k), 0) / fd.length : floor;
      at = Math.max(at, floor);
      placed.push({ f, at, fd });
      floor = at + step;
    }
  }
  const height = Math.max(cur.list.length * step, ...placed.map(p => p.at + step)) - MC_GAP;
  const wrap = mk("div", "tdraw" + (nxt ? "" : " solo"));
  wrap.style.height = height + "rem";
  const colCur = mk("div", "tcol cur"), colNext = nxt ? mk("div", "tcol peek") : null;
  for(const f of cur.list){ const c = matchCard(t, f, st); c.style.top = y.get(f.key) + "rem"; colCur.append(c); }
  wrap.append(colCur);
  if(nxt){
    const myKey = now ? now.key : null;
    for(const p of placed){
      const c = matchCard(t, p.f, st);
      c.style.top = p.at + "rem";
      colNext.append(c);
      // The lines: out of each feeder, along to the middle, into the card. Yours in the accent.
      const mid = p.at + MC_H / 2;
      for(const k of p.fd){
        const from = y.get(k) + MC_H / 2, acc = k === myKey ? " acc" : "";
        wrap.append(line("h a" + acc, from, 0), line("v" + acc, Math.min(from, mid), Math.abs(from - mid)));
      }
      if(p.fd.length) wrap.append(line("h b" + (p.fd.includes(myKey) ? " acc" : ""), mid, 0));
    }
    wrap.append(colNext);
  }
  // Swiping sideways does what the arrows do.
  let sx = null, sy = 0;
  wrap.addEventListener("pointerdown", e => { sx = e.clientX; sy = e.clientY; });
  wrap.addEventListener("pointerup", e => {
    if(sx === null) return;
    const dx = e.clientX - sx, dy = e.clientY - sy;
    sx = null;
    if(Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1);
  });
  wrap.addEventListener("pointercancel", () => { sx = null; });
  body.push(wrap);
  watchMyCard(t, now, cols, cur);
}
// A 2px line in the gutter between the two columns: `top` and `len` in rem.
function line(kind, top, len){
  const n = mk("i", "tl " + kind);
  n.style.top = top + "rem";
  if(len) n.style.height = len + "rem";
  return n;
}

// ---- Your match: a button that brings the draw back to your match when it's off screen ----
function watchMyCard(t, now, cols, cur){
  const fab = el.tFab;
  if(fabSeen){ fabSeen.disconnect(); fabSeen = null; }
  if(!now || t.status !== "live"){ fab.classList.add("hidden"); return; }
  fab.replaceChildren(tAvatar(t, meIn(t), 36), mk("span", "", "Your match"), mk("span", "chev", "›"));
  fab.onclick = null;
  if(!fab.dataset.wired){ fab.dataset.wired = "1"; ui.tap(fab, () => { const n = myNow(tourDoc, meIn(tourDoc)); if(n) jumpTo(tourDoc, n.key); }); }
  // After this render's nodes are on the page (renderTour attaches them once painting is done).
  queueMicrotask(() => {
    if(!el.tBody.querySelector(".tdraw")) return;
    const card = cur.list.some(f => f.key === now.key) && el.tBody.querySelector(`.tcol.cur .mc[data-key="${now.key}"]`);
    if(!card){ fab.classList.remove("hidden"); return; }
    fab.classList.add("hidden");
    if(fabSeen) fabSeen.disconnect();
    fabSeen = new IntersectionObserver(es => { for(const e of es) fab.classList.toggle("hidden", e.isIntersecting); }, { root: el.tBody });
    fabSeen.observe(card);
  });
}
function hideFab(){ if(fabSeen){ fabSeen.disconnect(); fabSeen = null; } el.tFab.classList.add("hidden"); }

// Move the draw to a match and pulse it once: from the sheet's "The winner plays", a card's
// "Winner of …" name, or the Your match button.
function jumpTo(t, key){
  const st = stateOf(t), f = st.find(x => x.key === key) || (key === "F2" ? deciderPlaceholder(t, st) : null);
  if(!f) return;
  tourView = { ...tourView, mode: "draw", side: f.key === "T" || isFinal(f) ? "W" : sideOf(f), round: roundKey(f) };
  renderTour();
  const card = el.tBody.querySelector(`.tcol.cur .mc[data-key="${key}"]`);
  if(!card) return;
  card.scrollIntoView({ block: "center", behavior: reduced() ? "auto" : "smooth" });
  card.classList.remove("pulse");
  void card.offsetWidth;
  card.classList.add("pulse");
}

// A slot with nobody in it yet says where they'll come from.
function slotWords(f, i, st){
  if(f.empty && f.empty[i]) return "bye";
  const src = f.from[i] || {};
  if(src.qual) return `${src.qual.place === 1 ? "Winner" : "Runner-up"} of group ${src.qual.group}`;
  const key = src.winner || src.loser;
  if(!key) return "to be drawn";
  const g = st.find(x => x.key === key);
  const what = !g ? "an earlier match" : g.a && g.b ? `${tName(tourDoc, g.a)} v ${tName(tourDoc, g.b)}` : matchName(g, st);
  return `${src.winner ? "Winner" : "Loser"} of ${what}`;
}
// An unplayed match by name: "semi-final 2", "round 3, match 1", "the winners' side final".
function matchName(g, st){
  const alone = st.filter(x => roundKey(x) === roundKey(g)).length <= 1, name = oneRound(g.name).toLowerCase();
  if(alone) return "the " + name;
  return /^round \d+$/.test(name) ? `${name}, match ${g.slot}` : `${name} ${g.slot}`;
}
const byWords = (t, r) => r.by ? ` by ${r.by === t.by ? organiserName(t) : firstName(people.nameOf(r.by, tNameOfUid(t, r.by)))}` : "";

// ---- the match sheet: for everyone ----
// How a player got to this match: "beat Greg 3–1", "lost to Mel 1–3", "had a bye", "drawn 3rd".
function gotHere(t, st, f, i){
  const src = f.from[i] || {}, id = i ? f.b : f.a;
  if(!id) return "";
  if(src.seed) return `drawn ${ordinal(src.seed)}`;
  if(src.qual) return src.qual.place === 1 ? `won group ${src.qual.group}` : `2nd in group ${src.qual.group}`;
  const g = st.find(x => x.key === (src.winner || src.loser));
  if(!g) return "";
  if(g.status === "bye") return "had a bye";
  const r = g.result;
  if(!r) return "";
  const other = src.winner ? g.loser : g.winner;
  if(r.wo) return src.winner ? `walkover against ${tName(t, other)}` : `walked over by ${tName(t, other)}`;
  const hi = Math.max(r.a, r.b), lo = Math.min(r.a, r.b);
  return src.winner ? `beat ${tName(t, other)} ${hi}–${lo}` : `lost to ${tName(t, other)} ${lo}–${hi}`;
}
// "the final", "the Losers' side, round 2", "the semi-final".
function roundWords(t, g){
  if(g.key === "T") return "the third-place match";
  if(isFinal(g) || / side final$/.test(g.name)) return "the " + g.name.toLowerCase().replace("winners'", "Winners'").replace("losers'", "Losers'");
  return t.format === "double" ? `the ${SIDE_WORD[sideOf(g)]}, ${g.name.toLowerCase()}` : "the " + oneRound(g.name).toLowerCase();
}
// The two where-next lines: The winner plays …, The loser … . A line that leads to a match is a
// row: tapping it closes the sheet and moves the draw there.
function whereNext(t, st, f, close){
  if(isRobin(t) || f.side === "G") return null;   // every match counts in the table; none leads anywhere
  const nx = safely(() => B.next(t, f.key), null);
  if(!nx) return null;
  const box = mk("div", "twn");
  const find = k => st.find(x => x.key === k) || (k === "F2" ? deciderPlaceholder(t, st) : null);
  const other = (g) => {
    const i = (g.from || []).findIndex(s => s.winner === f.key || s.loser === f.key);
    const j = i === 0 ? 1 : 0, id = j ? g.b : g.a;
    return id ? tName(t, id) : g.empty && g.empty[j] ? "nobody: a bye" : slotWords(g, j, st);
  };
  const add = (k, v, key) => {
    const r = mk(key ? "button" : "div", "twnr" + (key ? " go" : ""));
    if(key){ r.type = "button"; ui.tap(r, () => close({ kind: "jump", key })); }
    r.append(mk("span", "k", k), mk("span", "v", v));
    box.append(r);
  };
  const lsw = f.b ? firstName(tName(t, f.b)) : "the losers' side winner", wsw = f.a ? firstName(tName(t, f.a)) : "the winners' side winner";
  const g = nx.winner && find(nx.winner);
  if(g) add("The winner plays", `${other(g)}, in ${roundWords(t, g)}`, g.key);
  else if(nx.decider) add("The winner", `wins it, unless it's ${lsw}: then there's a decider`, null);
  else add("The winner", nx.top === 3 ? "finishes 3rd" : "wins the tournament", null);
  const l = nx.loser && find(nx.loser);
  if(l) add("The loser", l.key === "T" ? "plays for third place" : `drops to ${roundWords(t, l)}`, l.key);
  else if(nx.decider) add("The loser", `is 2nd, unless it's ${wsw}: then there's a decider`, null);
  else if(nx.out) add("The loser", `is out, ${placeText(nx.out)}`, null);
  return box;
}
async function openMatch(t, f){
  if(f.status === "bye" || f.phantom) return;
  // Whoever may enter a match that's ready goes straight to the steppers (§3.8's open point):
  // one tap, as before, with the where-next lines on top.
  if((f.status === "ready" && mayEnter(t, f)) || (f.ignored && runsTour(t))) return openResult(t, f);
  const st = stateOf(t), org = runsTour(t), r = f.status === "done" ? f.result : null;
  const clearable = org && !t.ratedAt && r && safely(() => B.canClear(t, f.key), false);
  const v = await ui.sheet({ title: roundTitle(t, f) + (f.key.includes("-") ? " · match " + f.slot : ""), body: close => {
    const wrap = mk("div", "tsheet");
    const state = r ? (r.wo ? "walkover" : "played") : f.status === "ready" ? "to play" : "waiting";
    wrap.append(mk("p", "lbl dim", `R${raceWords(f).slice(1)} · ${state}`));
    for(const i of [0, 1]){
      const id = i ? f.b : f.a, p = mk("div", "tsp");
      if(id){
        const nm = mk("div", "tspn"), how = gotHere(t, st, f, i);
        nm.append(mk("b", "", tName(t, id) + (f.winner === id && r ? " ✓" : "")), ...(how ? [mk("small", "", how)] : []));
        p.append(tAvatar(t, id, 48), nm);
        if(r && !r.wo) p.append(mk("b", "tsps" + (f.winner === id ? " won" : ""), String(i ? r.b : r.a)));
      } else p.append(mk("span", "ghost big"), mk("span", "dim", slotWords(f, i, st)));
      wrap.append(p);
    }
    if(r && r.by) wrap.append(mk("p", "thint", (r.wo ? "Walkover" : "Entered") + byWords(t, r) + (r.wrongBy ? ` · ${firstName(tNameOfUid(t, r.wrongBy))} says not right` : "")));
    // A waiting match says what it waits for, one tap away.
    if(f.status === "waiting"){
      const w = (f.from || []).map((s, i) => (!(i ? f.b : f.a) && (s.winner || s.loser)) || null).filter(Boolean)
        .map(k => st.find(x => x.key === k)).filter(g => g && g.status !== "done" && g.status !== "bye");
      for(const g of w){
        const row = mk("button", "twnr go");
        row.type = "button";
        row.append(mk("span", "k", "Waiting for"), mk("span", "v", g.a && g.b ? `${tName(t, g.a)} v ${tName(t, g.b)}` : roundTitle(t, g)));
        ui.tap(row, () => close({ kind: "jump", key: g.key }));
        wrap.append(row);
      }
    }
    const wn = whereNext(t, st, f, close);
    if(wn) wrap.append(wn);
    if(t.ratedAt && r) wrap.append(mk("p", "thint", "The tournament is rated, so its results stay as they are. The owner can put one right under Matches."));
    // The organiser's Change also settles a Not right (It stands) and explains a locked one.
    if(mayEnter(t, f) && r){ const b = mk("button", "", "Change"); ui.tap(b, () => close({ kind: "change" })); wrap.append(b); }
    if(clearable){ const b = mk("button", "quiet warnbtn", "Hold to clear the result"); ui.hold(b, () => close({ kind: "clear" })); wrap.append(b); }
    if(mayDispute(t, f)){ const b = mk("button", "quiet", "Not right"); ui.tap(b, () => close({ kind: "wrong" })); wrap.append(b); }
    return wrap;
  } });
  if(!v) return;
  if(v.kind === "jump") return jumpTo(t, v.key);
  if(v.kind === "change") return openResult(t, f);
  if(v.kind === "clear") return clearResult(t, f);
  if(v.kind === "wrong") return askNotRight(t, f);
}

// ---- entering a result: two steppers, Save when exactly one side has reached the race ----
async function openResult(t, f){
  const has = !!(t.results || {})[f.key], org = runsTour(t), r0 = resultOf(t, f);
  if(t.ratedAt && f.status === "done"){
    return ui.sheet({ title: `${tName(t, f.a)} v ${tName(t, f.b)}`, text: `${whoEntered(t, r0 || {})} entered ${resultWords(t, f, f.result)}. ` +
      "The tournament is rated, so its results stay as they are. The owner can put one right under Matches.", cancel: false, items: [{ label: "OK", value: null, primary: true }] });
  }
  if(!org && mayDispute(t, f)) return askNotRight(t, f);
  if(!org && f.status === "done" && r0 && !mayEnter(t, f)){
    const text = r0.wrongBy ? `${r0.wrongBy === myUid() ? "You said" : firstName(tNameOfUid(t, r0.wrongBy)) + " says"} it isn't right. ${organiserName(t)} settles it.`
      : `${whoEntered(t, r0)} entered ${resultWords(t, f, r0)}. A later match depends on it now: ask ${organiserName(t)} to change it.`;
    return ui.sheet({ title: `${tName(t, f.a)} v ${tName(t, f.b)}`, text, cancel: false, items: [{ label: "OK", value: null, primary: true }] });
  }
  if(!mayEnter(t, f)) return;
  if(f.ignored && f.status !== "ready" && f.status !== "done"){
    const v = await ui.sheet({ title: "A result that doesn't fit", text: "The players in this match have changed since it was entered. Clear it, and enter it again once the match is played.",
      items: [{ label: "Hold to clear", value: "clear", hold: true }] });
    if(v === "clear") clearResult(t, f);
    return;
  }
  if(!f.a || !f.b) return;
  const clearable = has && safely(() => B.canClear(t, f.key), false);
  if(f.status === "done" && !clearable && r0 && r0.wrongBy){
    // A later match depends on it, so it can't change, but it can stand.
    const v = await ui.sheet({ title: `${tName(t, f.a)} v ${tName(t, f.b)}`,
      text: `${firstName(tNameOfUid(t, r0.wrongBy))} says not right. ${whoEntered(t, r0)} entered ${resultWords(t, f, r0)}. A later match depends on it: clear that one first to change this, or let it stand.`,
      items: [{ label: "It stands", value: "stands", primary: true }] });
    if(v !== "stands") return;
    tourDoc = { ...tourDoc, results: { ...(tourDoc.results || {}), [f.key]: (({ wrongBy, ...k }) => k)(r0) } };
    renderTour();
    return cloud.deleteFields(tourPath(t.id), ["results." + f.key + ".wrongBy"]).then(() => maybeFinish(tourDoc))
      .catch(e => { console.warn("[result]", e); ui.toast("Couldn't save that: " + (e.message || e)); });
  }
  if(f.status === "done" && !clearable){
    return ui.sheet({ title: `${tName(t, f.a)} v ${tName(t, f.b)}`, text: "A later match that depends on this one has a result. Clear that one first, then change this.",
      cancel: false, items: [{ label: "OK", value: null, primary: true }] });
  }
  const was = f.status === "done" && f.result && !f.result.wo ? f.result : null;
  let a = was ? was.a : 0, bb = was ? was.b : 0;
  const race = targetsOf(f);                  // each side's own target (§3.11); level unless handicapped
  const v = await ui.sheet({ title: `${f.name}${t.format === "double" && !isFinal(f) ? " · " + SIDE_WORD[sideOf(f)] : ""}`, body: close => {
    const wrap = mk("div", "tsheet"), save = mk("button", "primary", "Save");
    const wn = whereNext(t, stateOf(t), f, close);
    if(wn) wrap.append(wn);
    // A Not right to settle: say whose it is, and let it stand as it is.
    if(org && r0 && r0.wrongBy){
      wrap.append(mk("p", "thint warn", `${firstName(tNameOfUid(t, r0.wrongBy))} says not right. ${whoEntered(t, r0)} entered ${resultWords(t, f, r0)}. Let it stand, or change it.`));
      const stands = mk("button", "", "It stands");
      ui.tap(stands, () => close({ kind: "stands" }));
      wrap.append(stands);
    } else if(r0 && r0.by){
      wrap.append(mk("p", "thint", `${whoEntered(t, r0)} entered ${resultWords(t, f, r0)}.`));
    }
    const fits = () => (a === race.a) !== (bb === race.b);
    const paint = () => { save.disabled = !fits(); save.textContent = fits() ? `Save · ${a}–${bb}` : `First to ${race.a === race.b ? race.a : race.a + " v " + race.b}`; };
    const label = id => [tAvatar(t, id, 36), mk("span", "", tName(t, id))];
    const twin = firstName(tName(t, f.a)) === firstName(tName(t, f.b)), nm = id => twin ? tName(t, id) : firstName(tName(t, id));
    const hint = race.a === race.b ? `Race to ${race.a}.` : `${nm(f.a)} races to ${race.a}, ${nm(f.b)} to ${race.b}.`;
    wrap.append(mk("p", "thint", `${hint} Racks each, then Save.`),
      stepper(label(f.a), a, 0, race.a, n => { a = n; paint(); }, { stack: true }),
      stepper(label(f.b), bb, 0, race.b, n => { bb = n; paint(); }, { stack: true }));
    ui.tap(save, () => fits() && close({ kind: "score" }));
    wrap.append(save);
    if(mayScore(t, f) && !was){
      const sc = mk("button", "", "Score it in Rack It");
      ui.tap(sc, () => close({ kind: "rackit" }));
      wrap.append(sc);
    }
    // Walkovers and clearing are the organiser's.
    if(org){
      const same = firstName(tName(t, f.a)) === firstName(tName(t, f.b)), short = id => same ? tName(t, id) : firstName(tName(t, id));
      const woA = mk("button", "quiet", `Walkover to ${short(f.a)}`), woB = mk("button", "quiet", `Walkover to ${short(f.b)}`);
      ui.tap(woA, () => close({ kind: "wo", w: "a" }));
      ui.tap(woB, () => close({ kind: "wo", w: "b" }));
      wrap.append(woA, woB);
    }
    if(org && clearable){
      const clear = mk("button", "quiet warnbtn", "Hold to clear the result");
      ui.hold(clear, () => close({ kind: "clear" }));
      wrap.append(clear);
    }
    paint();
    return wrap;
  } });
  if(!v) return;
  if(v.kind === "jump") return jumpTo(t, v.key);
  if(v.kind === "rackit") return scoreFixture(t, f);
  if(v.kind === "clear") return clearResult(t, f);
  if(v.kind === "stands"){
    const { wrongBy: _w, ...kept } = r0;
    tourDoc = { ...tourDoc, results: { ...(tourDoc.results || {}), [f.key]: kept } };
    renderTour();
    return cloud.deleteFields(tourPath(t.id), ["results." + f.key + ".wrongBy"])
      .then(() => maybeFinish(tourDoc))
      .catch(e => { console.warn("[result]", e); ui.toast("Couldn't save that: " + (e.message || e)); });
  }
  const res = v.kind === "wo"
    ? { ids: [f.a, f.b], a: 0, b: 0, w: v.w, wo: true, by: myUid(), at: Date.now() }
    : { ids: [f.a, f.b], a, b: bb, w: a === race.a ? "a" : "b", by: myUid(), at: Date.now() };
  if(!B.validResult(t, f.key, res)) return ui.toast("That result doesn't fit this match.");
  const next = { ...t, results: { ...(t.results || {}), [f.key]: res } };
  // `entry` names the result an entrant's write touches (the rules check that one alone).
  // The tournament finishes on the organiser's phone, never in this write (maybeFinish).
  const fields = { ["results." + f.key]: res, entry: f.key };
  tourDoc = { ...tourDoc, results: next.results, entry: f.key };
  tourView = { ...tourView, side: null, round: null };   // on to the next match waiting to be played
  renderTour();
  cloud.patch(tourPath(t.id), fields)
    .then(() => maybeFinish(tourDoc && tourDoc.id === t.id ? tourDoc : next))
    .catch(e => { console.warn("[result]", e); ui.toast(e && e.code === "permission-denied" ? "That result can't be changed now." : "Couldn't save the result: " + (e.message || e)); });
}
// Not right (§3.5): the opponent flags a result they didn't enter; the organiser settles it.
async function askNotRight(t, f){
  const r = resultOf(t, f);
  const v = await ui.sheet({ title: `${tName(t, f.a)} v ${tName(t, f.b)}`,
    text: `${whoEntered(t, r)} entered ${resultWords(t, f, r)}. If that's wrong, say so: ${organiserName(t)} settles it.`,
    items: [{ label: "Not right", value: "wrong" }] });
  if(v !== "wrong") return;
  tourDoc = { ...tourDoc, results: { ...(tourDoc.results || {}), [f.key]: { ...r, wrongBy: myUid() } } };
  renderTour();
  cloud.patch(tourPath(t.id), { ["results." + f.key + ".wrongBy"]: myUid(), entry: f.key })
    .then(() => ui.toast(`${organiserName(t)} will settle it.`))
    .catch(e => { console.warn("[not right]", e); ui.toast("Couldn't send that: " + (e.message || e)); });
}
// Under Your match: the last result you're in, while it can still change. Someone else's entry
// gets Not right; your own gets Change; a disputed one says who settles it.
function lastResultCard(t, st, me){
  const mine = st.filter(f => f.status === "done" && f.result && f.a && f.b && (f.a === me || f.b === me))
    .sort((x, y) => (y.result.at || 0) - (x.result.at || 0));
  const f = mine[0];
  if(!f) return null;
  const r = f.result, opp = f.a === me ? f.b : f.a;
  const card = mk("div", "resume"), tx = mk("span", "t");
  let line = "", sub = `You v ${tName(t, opp)}`, label = "", act = null;
  if(r.wrongBy){
    line = r.wrongBy === myUid() ? "You said not right" : `${firstName(tNameOfUid(t, r.wrongBy))} says not right`;
    sub += ` · ${resultWords(t, f, r)} · ${organiserName(t)} settles it`;
    card.classList.add("tdispute");
  } else if(mayDispute(t, f) && safely(() => B.canClear(t, f.key), false)){
    line = `${whoEntered(t, r)} entered ${resultWords(t, f, r)}`;
    label = "Not right"; act = () => askNotRight(t, f);
  } else if(r.by === myUid() && mayEnter(t, f) && !runsTour(t)){
    line = `You entered ${resultWords(t, f, r)}`;
    sub += " · you can change it until the next match is in";
    label = "Change"; act = () => openResult(t, f);
  } else return null;
  tx.append(mk("span", "", line), mk("small", "", sub));
  card.append(tx);
  if(act){ const b = mk("button", "", label); ui.tap(b, act); card.append(b); }
  return card;
}
function clearResult(t, f){
  if(t.ratedAt) return;
  const { [f.key]: _gone, ...rest } = t.results || {};
  tourDoc = { ...tourDoc, results: rest, ...(t.status === "done" ? { status: "live", endedAt: null } : {}) };
  renderTour();
  cloud.deleteFields(tourPath(t.id), ["results." + f.key])
    .then(() => t.status === "done" ? cloud.patch(tourPath(t.id), { status: "live", endedAt: null }) : null)
    .catch(e => { console.warn("[result]", e); ui.toast("Couldn't clear it: " + (e.message || e)); });
}

// ---- Score it in Rack It (2.31.0, TOURNAMENT.md §3.5 item 3, Session 4) ----
// A ready match opens match setup with the game, both players and the race filled in and
// locked, handicap off (or a handicapped tournament's two targets, §3.11), no Rated tick. The match is an ordinary friendly carrying `tournament`,
// `fixture`, `tournamentName` and `round` (fixtureStarts in the rules lets two entrants who
// aren't connected start it). When it's saved its racks become the fixture's result, with
// `match` naming it; at the finish that match is marked rated instead of a second one written.
// Discarded, it leaves the fixture to play.
const mayScore = (t, f) => !!t && t.status === "live" && !t.ratedAt && f.status === "ready" && !f.ignored && !!f.a && !!f.b
  && (inFixture(f, myUid()) || runsTour(t)) && mayEnter(t, f);
const liveFixtureMatch = (t, f) => matches.find(m => m.status === "live" && m.tournament === t.id && m.fixture === f.key);
async function scoreFixture(t, f){
  if(!mayScore(t, f)) return;
  const going = liveFixtureMatch(t, f);
  if(going) return ui.toast("It's being scored already: open it from Play.");
  // Each account's rating, by id, so the match starts from it (an opponent may be no friend).
  for(const id of [f.a, f.b]){
    if(!(t.uids || []).includes(id) || statsOf(id)) continue;
    const doc = await cloud.load("ratings/" + id).catch(() => null);
    if(doc){ const { _updatedAt, ...st } = doc; ratings[id] = st; }
  }
  closeTour();
  openSetup();
  setup.game = t.game;
  setup.a = f.a; setup.b = f.b; setup.touched = true;
  // Handicapped and uneven (§3.11): Racks with the match's two targets, read as targets, not a head start.
  const tg = level(f) ? null : { ...f.targets };
  setup.tour = { id: t.id, key: f.key, name: t.name || "the tournament", race: f.race, targets: tg,
    round: roundTitle(t, f), names: { a: tName(t, f.a), b: tName(t, f.b) }, uids: (t.uids || []).filter(x => x === f.a || x === f.b) };
  applyGameDefaults();
  setup.handicap = tg ? "racks" : "off"; setup.mode = "race"; setup.raceTo = tg ? Math.max(tg.a, tg.b) : f.race;
  setup.raceOther = false; setup.rated = false; setup.form = "targets";
  proposeTargets();
  renderSetup();
}
// While setup plays a fixture: its card on top, and everything the tournament fixed set aside.
function paintSetupTour(){
  const tr = setup.tour;
  el.setupTour.classList.toggle("hidden", !tr);
  for(const n of [el.matchSettings, el.whoChips, el.tourCards, el.toursBtn.parentElement])
    n.classList.toggle("hidden", !!tr || (n === el.tourCards && !el.tourCards.children.length));
  if(!tr) return;
  el.setupTourWho.textContent = `${tr.name} · ${tr.round}`;
  el.setupTourWhat.textContent = `${GAME_LABEL[setup.game]} · ` + (tr.targets ? `race to ${tr.targets.a} v ${tr.targets.b} · handicapped` : `race to ${tr.race} · no handicap`)
    + " · rated when it finishes";
}
ui.tap(el.setupTourOff, () => { const id = setup.tour && setup.tour.id; setup.tour = null; if(id) openTour(id); else openSetup(); });
// A saved match that plays a fixture: its racks become the result, unless one is in already.
async function resultFromMatch(id){
  try {
    const m = await cloud.load("matches/" + id);
    if(!m || !m.tournament || !m.fixture || m.status !== "done") return;
    const doc = await cloud.load(tourPath(m.tournament));
    const t = doc && { id: m.tournament, ...doc };
    if(!t || t.status !== "live") return ui.toast("The tournament has finished, so this match stays a friendly.");
    const f = stateOf(t).find(x => x.key === m.fixture);
    const was = (t.results || {})[m.fixture];
    if(was && was.match === id) return;
    if(!f || was) return ui.toast(`A result was in already for this match, so ${t.name} keeps that one.`);
    const won = side => countedRacks(m).filter(r => r.rec.winner === side).length;
    const swap = people.resolve(m.playerA) === f.b;
    const a = swap ? won("b") : won("a"), b = swap ? won("a") : won("b");
    const res = { ids: [f.a, f.b], a, b, w: a > b ? "a" : "b", by: myUid(), at: Date.now(), match: id };
    if(!B.validResult(t, f.key, res)) return ui.toast(`Nobody reached ${level(f) ? f.race : "their target"}, so it isn't the result. Enter it on the tournament's page.`);
    await cloud.patch(tourPath(t.id), { ["results." + f.key]: res, entry: f.key });
    ui.toast(`${t.name}: ${resultWords(t, f, res)}, in.`);
  } catch(e){
    console.warn("[fixture result]", e);
    ui.toast("Couldn't put the result in the tournament: " + (e.message || e));
  }
}

// ---- the finish, and its ratings (TOURNAMENT.md §3.7) ----
// When the last match is in and nothing is disputed, the organiser's phone finishes it: one
// write claims it (status done, ratedAt, ratedBy), which the rules allow once, so two phones
// can never rate it twice. Then each counted result (two accounts, not a walkover) becomes an
// ordinary rated match, tour_<id>_<key>, in one batch with both players' ratings and the
// tournament's note that it's rated. They go in the order they were entered, each from the
// ratings as they stand then; each match's ratedAt is the finish plus its place in that order,
// so Rebuild ratings replays them at the finish, in the same order. A phone that stops halfway
// carries on next time it sees the tournament, within the day the rules allow.
function countedResults(t){
  const uids = new Set(t.uids || []);
  return stateOf(t).filter(f => f.status === "done" && f.result && !f.ignored && !f.result.wo
      && f.a && f.b && f.a !== f.b && uids.has(f.a) && uids.has(f.b))
    .sort((x, y) => (x.result.at || 0) - (y.result.at || 0) || x.key.localeCompare(y.key));
}
const unrated = t => countedResults(t).filter(f => !(t.rated || {})[f.key]);
function maybeFinish(t){
  if(!t || !t.id || finishing.has(t.id) || !myUid()) return;
  if(t.status === "live" && !t.ratedAt && t.by === myUid() && !disputes(t).length && safely(() => B.finished(t), false)) return finishTour(t);
  if(t.status === "done" && t.ratedBy === myUid() && Date.now() < t.ratedAt + DAY && unrated(t).length) return rateTour(t);
}
async function finishTour(t, { early = false } = {}){
  if(finishing.has(t.id) || t.ratedAt) return;
  if(disputes(t).length) return ui.toast("Settle the Not right first.");
  finishing.add(t.id);
  const at = Date.now(), claim = { status: "done", endedAt: at, ratedAt: at, ratedBy: myUid() };
  try { await cloud.patch(tourPath(t.id), claim); }
  catch(e){
    finishing.delete(t.id);
    console.warn("[finish]", e);
    if(early || e.code !== "permission-denied") ui.toast("Couldn't finish it: " + (e.message || e));
    return;
  }
  const done = { ...t, ...claim, rated: {} };
  if(tourDoc && tourDoc.id === t.id) tourDoc = { ...tourDoc, ...claim };
  renderTour();
  const top = !early && safely(() => B.standings(done), []).find(s => s.place === 1);
  if(top) ui.toast(`${tName(t, top.id)} wins ${t.name}`);
  finishing.delete(t.id);
  return rateTour(done);
}
async function rateTour(t){
  if(finishing.has(t.id)) return;
  finishing.add(t.id);
  const order = countedResults(t).map(f => f.key);
  let n = 0;
  try {
    for(const f of unrated(t)){ await rateResult(t, f, t.ratedAt + order.indexOf(f.key)); n++; }
    if(n) ui.toast(`${t.name}: ratings moved for ${n} ${n === 1 ? "match" : "matches"}.`);
  } catch(e){
    console.warn("[rate]", e);
    ui.toast("Couldn't move every rating yet. It carries on next time you open it.");
  }
  finishing.delete(t.id);
}
async function ratingNow(pid){
  const doc = await cloud.load("ratings/" + pid).catch(() => null);
  const st = doc && Number.isFinite(doc.zargo) ? doc : statsOf(pid) || {};
  return { zargo: Number.isFinite(st.zargo) ? st.zargo : cfg().startZargo, robustness: st.robustness || 0, sessions: st.sessions || 0 };
}
async function rateResult(t, f, ratedAt){
  const r = f.result, id = `tour_${t.id}_${f.key}`, [A, Bp] = [f.a, f.b];
  const racks = {};
  let n = 1;
  for(let i = 0; i < r.a; i++) racks[n++] = { winner: "a" };
  for(let i = 0; i < r.b; i++) racks[n++] = { winner: "b" };
  const m = { game: t.game, handicap: level(f) ? "off" : "racks", playerA: A, playerB: Bp, names: { a: tName(t, A), b: tName(t, Bp) },
    uids: [A, Bp], by: myUid(), rated: true, entered: true,
    tournament: t.id, tournamentName: t.name || "a tournament", fixture: f.key,
    round: (t.format === "double" && !isFinal(f) ? SIDE_WORD[sideOf(f)] + ", " + f.name.toLowerCase() : f.name),
    mode: "race", targets: { ...targetsOf(f) }, racksPlanned: null,
    startedAt: r.at || t.startedAt || ratedAt, endedAt: r.at || ratedAt, playedAt: r.at || ratedAt, status: "done", racks,
    totals: { a: r.a, b: r.b, racksA: r.a, racksB: r.b, dead: 0, lead: r.b - r.a, winner: r.w } };
  const a = await ratingNow(A), b = await ratingNow(Bp);
  const results = rackResults(t.game, Z.matchPoints(m, cfg()).points);
  const z = Z.zargoOutcome({ za: a.zargo, zb: b.zargo, sessionsA: a.sessions, sessionsB: b.sessions,
    robustnessA: a.robustness, robustnessB: b.robustness }, results, cfg());
  const w = weightOf(results);
  Object.assign(m, { zargoBefore: { a: z.a.from, b: z.b.from }, zargoAfter: { a: z.a.to, b: z.b.to }, ratedAt });
  // Scored in Rack It (Session 4): that match is marked rated, never a second one written. Its
  // racks were a and b, so the numbers are the same as for the typed result.
  const scoredId = r.match || null, mid = scoredId || id;
  const ra = { zargo: z.a.to, robustness: a.robustness + w, sessions: a.sessions + 1, match: mid };
  const rb = { zargo: z.b.to, robustness: b.robustness + w, sessions: b.sessions + 1, match: mid };
  await cloud.batch([
    scoredId ? { patch: "matches/" + scoredId, data: { rated: true, ratedAt, zargoBefore: m.zargoBefore, zargoAfter: m.zargoAfter } }
      : { save: "matches/" + id, data: m },
    { save: "ratings/" + A, data: ra },
    { save: "ratings/" + Bp, data: rb },
    { patch: tourPath(t.id), data: { ["rated." + f.key]: mid } }
  ]);
  ratings[A] = Object.assign({}, ratings[A], ra);
  ratings[Bp] = Object.assign({}, ratings[Bp], rb);
  t.rated = { ...(t.rated || {}), [f.key]: mid };
}
// What the page says while it waits to finish, or once it's rated.
function finishWords(t, st){
  if(t.status === "live" && safely(() => B.finished(t), false)){
    const d = disputes(t).length;
    if(d) return { warn: true, text: runsTour(t) ? "Every match is in. Settle the Not right and it finishes." : `Every match is in. It finishes once ${organiserName(t)} settles the Not right.` };
    return { text: t.by === myUid() ? "Every match is in. Finishing…" : `Every match is in. It finishes, and ratings move, when ${organiserName(t)} next opens Rack It.` };
  }
  if(t.status === "done" && t.ratedAt){
    const all = countedResults(t).length, left = unrated(t).length;
    if(!all) return { text: "No match here was between two players with the app, so no rating moved." };
    if(left) return { text: `Ratings moved for ${all - left} of ${all} matches. The rest move from ${t.ratedBy === myUid() ? "this phone" : organiserName(t) + "'s phone"}.` };
    return { text: `Rated: ${all} ${all === 1 ? "match" : "matches"} moved ratings, as of the finish. Walkovers and guests' matches don't count.` };
  }
  return null;
}

// ---- joining by the Tournament QR (?g=t_<id>): the friendship is made first, then this ----
async function joinTour(id){
  let t = null;
  try { t = await cloud.load(tourPath(id)); } catch(e){ t = null; }
  const me = myUid();
  if(t && (t.by === me || (t.uids || []).includes(me))) return openTour(id);
  if(!t || t.status !== "open"){
    return ui.sheet({ title: "This tournament has started", text: t ? `Ask ${organiserName(t)}.` : "Ask whoever's running it.", cancel: false,
      items: [{ label: "OK", value: true, primary: true }] });
  }
  if((t.players || []).length >= tourMax(t)) return ui.sheet({ title: `${organiserName(t)}'s tournament is full`, text: `${tourMax(t)} is the most it takes.`,
    cancel: false, items: [{ label: "OK", value: true, primary: true }] });
  const myName = people.nameOf(people.meId(), (cloud.user && cloud.user.displayName) || "Player");
  try {
    await cloud.patch(tourPath(id), { players: [...(t.players || []), me], uids: [...(t.uids || []), me], names: [...(t.names || []), myName] });
    ui.toast(`You're in. Waiting for ${organiserName(t)} to start.`);
    openTour(id);
  } catch(e){
    console.warn("[join]", e);
    ui.toast(e && e.code === "permission-denied" ? `Entries have closed. Ask ${organiserName(t)}.` : "Couldn't join: " + (e.message || e));
  }
}

function stopTours(){
    if(unsubTours){ unsubTours(); unsubTours = null; }
    tours = []; closeTour();
}

export { joinTour, listTours, openTour, paintSetupTour, paintTourCards, renderTour, renderTours, resultFromMatch, stopTours, tourPath, watchTours };
