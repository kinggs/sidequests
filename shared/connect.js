// shared/connect.js — the Connect part: My QR, scan to connect, Friends, join links (KIT.md).
//
//   import { connect } from "../shared/connect.js";   // reads ?i=<code> and ?join the moment it loads
//   await cloud.init("rack-it");
//   connect.handleInvite({ app: "rack-it", appName: "Rack It", onDone }); // first, before the app's own start
//                                                     // onDone({ uid, name, self, already }) after a connect link,
//                                                     // onDone({ join: true }) after a join link or a dead connect link,
//                                                     // onDone(null) for Not now. join: false (Family Tree) ignores ?join.
//   connect.showQR({ app: "rack-it" });               // My QR, in the app's look: its icon.svg, its --accent (icon: false for plain)
//   connect.showJoinQR({ app: "rack-it" });           // Invite to this app: the join link, ?join, which never expires,
//                                                     // and Print a poster. Name and line from the app's manifest.json
//   connect.showQR({ app, onFriend: uid => …, onClose }) // …and who scanned it (people.pick's Scan)
//   const qr = connect.showQR({ app, game: { id, title } })  // a Game QR: "Join Kenny's match", ?g=<id>&i=<code>
//   qr.say("Rolf joined · lilac side"); qr()             // …a line under it, from the app watching its match; close
//   await connect.scan({ app, title })                // the camera reads their QR in the app → its code, or null
//                                                     // (My QR's "Or scan theirs" uses it: the friendship is made from their code)
//   connect.showFriends();                            // Friends: each one's card (note, met, tags), Remove
//   connect.showProfile({ onClose });                 // your name and photo; Delete my account
//   connect.avatar(uid, 36)                           // <span>: their photo in a neutral ring, or their initial
//
// Meeting someone: you open My QR, they point their camera at it, and the link opens this
// app at ?i=<code>. Signed in, they're connected at once; signed out, a card says who it's
// from and offers Sign in with Google, and they're connected when they come back. The QR is
// the consent, so nobody accepts anything. A friendship belongs to the account, so it shows
// in every app with Connect. Built on cloud.account; the rules are in firestore.rules.
//
// Joining an app: a join link is only the app's address with ?join. Nothing is stored or read,
// so it never expires and connects you to nobody: a poster can carry it. Signed in, the app
// just opens (onDone({ join: true }); Sessions Loyalty makes your card). Signed out, a card says
// "Join Rack It" and offers Sign in with Google. A connect link whose code has expired, or never
// existed, falls through to the same: you're not connected to anyone, but you can use the app.

import { cloud } from "./cloud.js";
import { phone } from "./phone.js";
import { ui } from "./ui.js";
import qrcode from "./vendor/qrcode.js";

const KEY = "connect.invite";   // the scanned code, kept through the Google sign-in redirect
const GAME = "connect.game";    // a Game QR's match id, kept beside it
const JOIN = "connect.join";    // a join link: { path, at }, kept only through the sign-in redirect

// Before anything else: save the code (or the join) and take it out of the address bar, so a
// reload or a shared screenshot doesn't carry it, and the sign-in redirect can't lose it.
(function keepCode(){
  try {
    const url = new URL(location.href);
    const code = url.searchParams.get("i"), game = url.searchParams.get("g"), join = url.searchParams.has("join");
    if (code === null && !join) return;
    if (code !== null){
      if (code) localStorage.setItem(KEY, code);
      if (game) localStorage.setItem(GAME, game); else localStorage.removeItem(GAME);
      url.searchParams.delete("i");
      url.searchParams.delete("g");
    }
    if (join){ keepJoin(); url.searchParams.delete("join"); }
    history.replaceState(history.state, "", url.toString().replace("mock=&", "mock&").replace(/mock=$/, "mock"));
  } catch {}
})();
const savedCode = () => { try { return localStorage.getItem(KEY) || ""; } catch { return ""; } };
const savedGame = () => { try { return localStorage.getItem(GAME) || ""; } catch { return ""; } };
const forget = () => { try { localStorage.removeItem(KEY); localStorage.removeItem(GAME); } catch {} };
// The join is saved for this page only (localStorage is shared by every app on the site) and for
// an hour at most, and taking it forgets it: an ordinary open later never reads as a join.
function keepJoin(){ try { localStorage.setItem(JOIN, JSON.stringify({ path: location.pathname, at: Date.now() })); } catch {} }
function takeJoin(){
  try {
    const j = JSON.parse(localStorage.getItem(JOIN) || "null");
    localStorage.removeItem(JOIN);
    return !!j && j.path === location.pathname && Date.now() - j.at < 3600e3;
  } catch { return false; }
}
const forgetJoin = () => { try { localStorage.removeItem(JOIN); } catch {} };

const tap = ui.tap;

// ---- looks: shared/theme.css's parts, plus these ----
const CSS = `
.cn-ov{position:fixed;inset:0;z-index:40;background:var(--ink-0,#0a0d11);color:var(--text,#e8edf3);display:flex;flex-direction:column;
  padding:max(16px,env(safe-area-inset-top)) 16px max(16px,env(safe-area-inset-bottom));overflow-y:auto;overscroll-behavior:contain}
.cn-ov *{box-sizing:border-box;touch-action:manipulation}
.cn-ov [hidden]{display:none !important}
.cn-mid{flex:1;width:100%;max-width:26rem;margin:0 auto;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;text-align:center}
.cn-top{width:100%;max-width:26rem;margin:0 auto;display:flex;flex-direction:column;gap:12px}
.cn-ov h2{font-family:var(--grot,inherit);font-size:1.4444rem;font-weight:600;letter-spacing:-.02em;line-height:1.25;margin:0}
.cn-ov p{margin:0;line-height:1.45}
.cn-ov .cn-dim{color:var(--dim,#a8b6c4);font-size:.9444rem}
.cn-ov button{width:100%;min-height:var(--tap,60px);font-size:1rem}
.cn-ov .cn-big{min-height:var(--tap-lg,76px);font-size:1.1111rem}
.cn-qr{background:#fff;border-radius:var(--r-card,18px);padding:0;width:min(82vw,46dvh,360px);aspect-ratio:1}
.cn-qr svg{display:block;width:100%;height:100%}
.cn-qr.cn-look{box-shadow:0 0 0 6px var(--frame,transparent)}
.cn-badge{display:block;width:52px;height:52px;margin-top:-10px;position:relative;border-radius:14px;box-shadow:0 0 0 4px var(--ink-0,#0a0d11)}
.cn-head{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:60px}
.cn-head button{width:auto;padding:0 18px}
.cn-ov input{width:100%}
.cn-ov .rows>li{cursor:default}
.cn-ov textarea{width:100%;font:inherit;font-size:1rem;color:var(--text,#e8edf3);background:var(--ink-2,#1b232e);border:none;
  border-radius:var(--r-ctl,14px);padding:14px;resize:vertical;-webkit-user-select:text;user-select:text}
.cn-ov textarea:focus{outline:2px solid var(--accent,#23d3b0)}
.cn-who{display:flex;justify-content:center;padding:4px 0}
.cn-add{display:flex;gap:10px}
.cn-add button{width:auto;padding:0 20px}
.cn-ov .chips button{width:auto;flex:0 1 auto;min-width:0;padding:0 18px}
.cn-warn{color:var(--warn,#ffc14d)}
.cn-leave{margin-top:28px;padding-top:16px;border-top:1px solid var(--line,rgba(232,237,243,.1));display:flex;flex-direction:column;gap:12px}
.cn-leave>div{display:flex;flex-direction:column;gap:12px}
.cn-av{display:inline-flex;align-items:center;justify-content:center;flex:none;box-sizing:border-box;width:var(--s);height:var(--s);
  border-radius:50%;padding:3px;background:var(--text-2,#c3ceda);overflow:hidden;font-family:var(--grot,inherit);font-weight:700;
  line-height:1;font-size:calc(var(--s) * .42);color:var(--ink-0,#0a0d11)}
.cn-scan video{display:block;width:min(100%,60dvh);aspect-ratio:1;object-fit:cover;border-radius:var(--r-card,18px);background:#000;margin:0 auto}
.cn-ov .rows>li.cn-fold{cursor:pointer;justify-content:space-between;min-height:var(--tap,60px);color:var(--dim,#a8b6c4);font-size:.8889rem;background:none}
.cn-fold .lbl{color:var(--faint,#7d8b99)}
.cn-ov .l1 small{font-size:.8333rem;font-weight:600;color:var(--dim,#a8b6c4);margin-left:8px}
.cn-av img{display:block;width:100%;height:100%;border-radius:50%;object-fit:cover;border:2px solid var(--ink-0,#0a0d11);background:var(--ink-0,#0a0d11)}
.cn-icon{display:block;width:72px;height:72px;border-radius:18px}
.cn-paper{width:100%;background:linear-gradient(var(--frame,#111) 0 12px,#fff 12px);color:#111;border-radius:var(--r-card,18px);
  padding:32px 20px 24px;display:flex;flex-direction:column;align-items:center;gap:12px;text-align:center;
  -webkit-print-color-adjust:exact;print-color-adjust:exact}
.cn-paper h2{font-size:1.7778rem;color:#111}
.cn-paper p{color:#222}
.cn-paper .cn-qr{width:min(100%,260px,34dvh);border-radius:0}
.cn-paper .cn-addr{font-size:.8889rem;font-weight:600;color:#111;overflow-wrap:anywhere}
@media print{
  @page{margin:15mm}
  html.cn-poster,html.cn-poster body{background:#fff !important;color:#111 !important;transition:none !important;position:static !important;height:auto !important;min-height:0 !important;overflow:visible !important}
  html.cn-poster body>:not(.cn-print){display:none !important}
  .cn-ov.cn-print{position:static;background:#fff;padding:0;overflow:visible}
  .cn-print .cn-noprint{display:none !important}
  .cn-print .cn-mid{max-width:none}
  .cn-paper{border-radius:0;padding:14mm 0 0;max-width:170mm;margin:0 auto;gap:6mm;background:linear-gradient(var(--frame,#111) 0 4mm,#fff 4mm)}
  .cn-paper h2{font-size:40pt}
  .cn-paper p{font-size:16pt}
  .cn-paper .cn-qr{width:120mm}
  .cn-paper .cn-icon{width:24mm;height:24mm}
  .cn-paper .cn-addr{font-size:14pt}
}
`;
function injectCss(){
  if (document.getElementById("cn-css")) return;
  const s = document.createElement("style");
  s.id = "cn-css";
  s.textContent = CSS;
  document.head.appendChild(s);
}
function overlay(html){
  injectCss();
  const ov = document.createElement("div");
  ov.className = "cn-ov";
  ov.setAttribute("role", "dialog");
  ov.setAttribute("aria-modal", "true");
  ov.innerHTML = html;
  document.body.appendChild(ov);
  return ov;
}
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// How an account looks: their photo in a neutral ring (the only colour on a person is their
// own, and an account has none yet), or their initial. Same shape as people.avatar.
function avatar(uid, size = 36, known = null){
  injectCss();
  const node = document.createElement("span");
  node.className = "cn-av";
  node.setAttribute("aria-hidden", "true");
  node.style.setProperty("--s", size + "px");
  const paint = p => {
    node.textContent = "";
    const initial = () => { node.textContent = ([...String((p && p.name) || "?").trim()][0] || "?").toUpperCase(); };
    if (p && p.photo){
      const img = document.createElement("img");
      img.alt = "";
      img.referrerPolicy = "no-referrer";
      img.decoding = "async";
      img.addEventListener("error", () => { img.remove(); initial(); });
      img.src = p.photo;
      node.append(img);
    } else initial();
  };
  paint(known);
  if (uid && !(known && known.photo)) cloud.account.profile(uid).then(p => p && paint(p));
  return node;
}

// ---- arriving through a QR ----
let inviteDone = false;
// appName is what the signed-out card calls the app the QR was opened in. A Game QR's scan ends
// as soon as the friendship is made (or was already there): onDone({ uid, name, game }) and the
// app shows the match. A join link, or a connect link that's dead, ends in onDone({ join: true })
// once they're signed in. join: false (a members-only app) leaves ?join to the app's own flow and
// keeps the plain "expired" card. Returns whether it took over the arrival.
function handleInvite({ app = "", appName = "", onDone, join: joins = true } = {}){
  const code = savedCode(), game = savedGame(), joined = takeJoin();
  if (inviteDone || (!code && !(joins && joined))) return false;
  inviteDone = true;
  const tell = result => { if (onDone) try { onDone(result && result.uid && game ? { ...result, game } : result); } catch {} };
  // A join link, signed in: nothing to say. The app opens as it would (a beat later, so the
  // app's own start is wired first).
  if (!code && cloud.user){ setTimeout(() => tell({ join: true }), 0); return true; }
  let mode = code ? "connect" : "join", expired = false;
  const ov = overlay(`<div class="cn-mid"></div>`);
  const mid = ov.querySelector(".cn-mid");
  const finish = result => { forget(); forgetJoin(); ov.remove(); off(); tell(result); };
  let busy = false;
  const off = (() => {
    // Signing in on this card brings the user back here, so connect then.
    let live = true;
    cloud.onUser(u => { if (live && u && ov.isConnected) go(); });
    return () => { live = false; };
  })();

  function card(html, buttons){
    mid.innerHTML = html;
    for (const [label, cls, fn] of buttons){
      const b = document.createElement("button");
      b.type = "button";
      b.className = cls;
      b.textContent = label;
      tap(b, fn);
      mid.append(b);
    }
  }
  // Once the outcome is known the code is spent, even if the app is closed on this card. A dead
  // code becomes a join: they're connected to nobody, but the app is theirs to use.
  const dead = () => {
    forget();
    if (!joins) return card(`<h2>This QR has expired.</h2><p class="cn-dim">Ask them to show it again.</p>`,
      [["OK", "primary cn-big", () => finish(null)]]);
    mode = "join"; expired = true;
    joinCard();
  };
  const trouble = e => card(`<h2>${mode === "join" ? "Couldn't sign in." : "Couldn't connect."}</h2><p class="cn-dim">${esc(e && e.code === "unavailable" ? "No signal. Try again when you have one." : (e && e.message) || e)}</p>`,
    [["Try again", "primary cn-big", go], ["Not now", "quiet", () => finish(null)]]);
  // Joining: signed out, Sign in with Google keeps the join through the redirect (and only then:
  // Not now, or closing the app on this card, leaves nothing behind).
  function joinCard(){
    const name = esc(appName || "this app");
    const gone = `<h2>This code has expired.</h2><p class="cn-dim">You're not connected to anyone, but you can still use ${name}.</p>`;
    if (cloud.user) card(gone, [["Continue", "primary cn-big", () => finish({ join: true })]]);
    else card(expired ? gone : `<h2>Join ${name}</h2><p class="cn-dim" data-k="about" hidden></p><p class="cn-dim">Sign in with Google to start.</p>`,
      [["Sign in with Google", "primary cn-big", () => { keepJoin(); cloud.signIn().catch(e => { forgetJoin(); trouble(e); }); }],
       ["Not now", "quiet", () => finish(null)]]);
    const about = mid.querySelector('[data-k="about"]'), head = mid.querySelector("h2");
    if (about) metaOf(app).then(m => { if (m.about && about.isConnected){ about.textContent = m.about; about.hidden = false; } });
    iconOf(app).then(src => {
      if (!src || !head.isConnected) return;
      const img = document.createElement("img");
      img.className = "cn-icon"; img.alt = ""; img.src = src;
      mid.prepend(img);
    });
  }

  async function go(){
    if (busy) return;
    if (mode === "join") return cloud.user ? finish({ join: true }) : joinCard();
    busy = true;
    mid.innerHTML = `<p class="cn-dim">Connecting…</p>`;
    try {
      if (!cloud.user){
        const inv = await cloud.account.lookupInvite(code);
        if (!inv) return dead();
        card(game ? `<h2>Join ${esc(inv.name)}'s ${gameNoun(game)}</h2>
          <p class="cn-dim">Sign in${appName ? ` to ${esc(appName)}` : ""}, and you'll join the ${gameNoun(game)} and each other's Friends.</p>`
          : `<h2>Connect with ${esc(inv.name)}</h2>
          <p class="cn-dim">${appName ? `Sign in to ${esc(appName)}, and you'll be in each other's Friends.`
            : "Sign in, and you'll be in each other's Friends."}</p>`,
          [["Sign in with Google", "primary cn-big", () => cloud.signIn().catch(e => trouble(e))],
           ["Not now", "quiet", () => finish(null)]]);
        mid.prepend(avatar(null, 96, { name: inv.name }));
        return;
      }
      const r = await cloud.account.accept(code, app);
      if (!r) return dead();
      forget();
      if (!r.self && !r.already) stampPlace(r.uid);
      if (game) return finish(r);
      if (r.self) return card(`<h2>That's your own QR.</h2><p class="cn-dim">Show it to someone else to connect.</p>`,
        [["OK", "primary cn-big", () => finish(r)]]);
      card(`<h2>${r.already ? "You're already connected with" : "You're connected with"} ${esc(r.name)}</h2>
        <p class="cn-dim">You're in each other's Friends now.</p>`, [["Done", "primary cn-big", () => finish(r)]]);
      mid.prepend(avatar(r.uid, 96, { name: r.name }));
    } catch (e){
      console.warn("[connect]", e);
      trouble(e);
    } finally { busy = false; }
  }
  go();
  return true;
}

// ---- My QR ----
// The code itself is the plain one, square modules at error correction M, dark on light with its
// quiet zone. The app's look goes around it (showQR, KIT-PLAN Session 10 step 5): a frame in its
// accent and its icon as a badge on the frame. An icon in the middle (at H) and round dots were
// tried and dropped: zbar and jsQR missed some codes either way, and which ones changed with the
// code (shared/proofs/qr-look.mjs keeps the check that the code is untouched and reads).
function qrSvg(text){
  const q = qrcode(0, "M");
  q.addData(text);
  q.make();
  const n = q.getModuleCount(), pad = 4;
  let d = "";
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c + pad} ${r + pad}h1v1h-1z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n + pad * 2} ${n + pad * 2}" shape-rendering="crispEdges" role="img" aria-label="QR code">
    <path fill="#000" d="${d}"/></svg>`;
}
// The app's icon for the badge, read once; null if it can't be read (the frame still shows).
const icons = new Map();
function iconOf(app){
  if (!app) return Promise.resolve(null);
  if (!icons.has(app)) icons.set(app, fetch(new URL(`../${app}/icon.svg`, import.meta.url))
    .then(r => r.ok ? r.text() : null)
    .then(t => t && t.includes("<svg") ? "data:image/svg+xml;base64," + btoa(unescape(encodeURIComponent(t))) : null)
    .catch(() => null));
  return icons.get(app);
}
// The app's look around a QR: the frame in its --accent (or colour), its icon as the badge.
// icon: false for the plain code; a string is the badge's own src.
function lookOf(app, icon = true, colour = ""){
  return {
    frame: icon === false ? "" : colour || getComputedStyle(document.documentElement).getPropertyValue("--accent").trim(),
    icon: icon === false ? Promise.resolve(null) : typeof icon === "string" ? Promise.resolve(icon) : iconOf(app),
  };
}
// Draw the link's code into a .cn-qr box, framed, and show the badge: My QR and Invite share it.
function paintQR(box, badge, link, frame, iconUrl){
  box.innerHTML = qrSvg(link);
  if (frame) box.style.setProperty("--frame", frame);
  box.classList.toggle("cn-look", !!frame);
  if (iconUrl && badge){ badge.src = iconUrl; badge.hidden = false; }
  box.hidden = false;
}
// The app's name and one line of what it is, from its manifest.json (name, description): the
// join card and the poster read them there, so each app keeps them in one place.
const metas = new Map();
function metaOf(app){
  if (!app) return Promise.resolve({ name: "", about: "" });
  if (!metas.has(app)) metas.set(app, fetch(new URL(`../${app}/manifest.json`, import.meta.url))
    .then(r => r.ok ? r.json() : null)
    .then(m => ({ name: String((m && m.name) || ""), about: String((m && m.description) || "") }))
    .catch(() => ({ name: "", about: "" })));
  return metas.get(app);
}
// The join link: the app's address and ?join, nothing else (?mock&join in a test tab).
function joinLink(app){
  const url = new URL(`../${app}/`, import.meta.url);
  url.search = cloud.mock ? "mock&join" : "join";
  return url.toString();
}
// A Game QR's id says what it's for: Rack It's tournaments are "t_<id>" (rack-it/TOURNAMENT.md §3.2).
const gameNoun = id => String(id || "").startsWith("t_") ? "tournament" : "match";
function linkFor(app, code, game = ""){
  const url = new URL(`../${app}/`, import.meta.url);
  if (cloud.mock) url.search = "mock";   // so a test tab opens the fake cloud too
  if (game) url.searchParams.set("g", game);
  url.searchParams.set("i", code);
  return url.toString().replace("mock=&", "mock&");
}

// onFriend(uid) hears who scanned it, a beat after "Connected with …" shows, and then it closes.
// onClose() runs whenever it closes.
// game: { id, title } makes it a Game QR: the headline is the title ("Join Kenny's match"), the
// link carries ?g=<id>, and it stays open when someone scans; the app says who joined (.say).
// icon: the app's icon.svg unless false; colour: the frame, the app's --accent unless given.
function showQR({ app = "", onFriend = null, onClose = null, game = null, icon = true, colour = "" } = {}){
  const ov = overlay(`
    <div class="cn-head"><span class="lbl">${game ? "Game QR" : "My QR"}</span><button type="button" class="quiet" data-k="close">Close</button></div>
    <div class="cn-mid">
      <div data-k="who"></div>
      <h2 data-k="name"></h2>
      <div class="cn-qr" data-k="qr" hidden></div>
      <img class="cn-badge" data-k="badge" alt="" hidden>
      <p class="cn-dim" data-k="msg">Making your code…</p>
      <p data-k="joined" hidden></p>
      <button type="button" class="quiet" data-k="copy" hidden>Copy link</button>
      <button type="button" class="quiet" data-k="theirs"${game ? " hidden" : ""}>Or scan theirs</button>
    </div>`);
  const q = s => ov.querySelector(`[data-k="${s}"]`);
  phone.fullscreen();
  phone.keepAwake(true);
  let unwatch = () => {}, timer = null;
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    ov.remove(); unwatch(); clearTimeout(timer); phone.keepAwake(false);
    if (onClose) try { onClose(); } catch (e) { console.warn("[connect]", e); }
  };
  tap(q("close"), close);
  close.say = text => { q("joined").hidden = !text; q("joined").textContent = text || ""; if (text && navigator.vibrate) navigator.vibrate(30); };

  const me = cloud.user;
  if (!me){ q("msg").textContent = "Sign in first."; return close; }
  cloud.account.me().then(p => {
    q("name").textContent = game ? game.title : (p && p.name) || me.displayName || "";
    q("who").replaceChildren(avatar(me.uid, 72, p));
  }).catch(() => {});

  const look = lookOf(app, icon, colour);
  Promise.all([cloud.account.invite(), look.icon]).then(([code, iconUrl]) => {
    if (!ov.isConnected) return;
    const link = linkFor(app, code, game && game.id);
    paintQR(q("qr"), q("badge"), link, look.frame, iconUrl);
    q("msg").textContent = game ? `Point their phone's camera at this. They join the ${gameNoun(game.id)} and your Friends in one go.`
      : "Point their phone's camera at this. Lasts a day.";
    q("copy").hidden = false;
    ov.dataset.link = link;
    tap(q("copy"), () => {
      const done = () => { q("copy").textContent = "Copied"; };
      if (navigator.clipboard) navigator.clipboard.writeText(link).then(done, () => { q("msg").textContent = link; });
      else q("msg").textContent = link;
    });
  }).catch(e => {
    console.warn("[connect] invite", e);
    q("msg").textContent = e && e.code === "unavailable" ? "Your code needs a signal the first time. Try again in a moment." : "Couldn't make your code: " + ((e && e.message) || e);
  });

  // Connected, either way round: say who, then hand them to onFriend and close.
  const connected = uid => cloud.account.profile(uid).then(p => {
    if (!ov.isConnected) return;
    // A Game QR stays up: the match may have another seat, and the app says who joined.
    if (game){ if (q("joined").hidden) close.say(`Connected with ${(p && p.name) || "them"}`); return; }
    const mid = ov.querySelector(".cn-mid");
    mid.innerHTML = `<h2>Connected with ${esc((p && p.name) || "them")}</h2><p class="cn-dim">You're in each other's Friends now.</p>`;
    mid.prepend(avatar(uid, 96, p));
    if (navigator.vibrate) navigator.vibrate(30);
    if (onFriend){
      timer = setTimeout(() => { try { onFriend(uid); } catch (e) { console.warn("[connect]", e); } close(); }, 1500);
    } else timer = setTimeout(close, 4000);
  });

  // Or scan theirs: their phone shows My QR, this one reads it, and the friendship is made from
  // their code, as their link would. While the scanner is up, the watch below stands aside.
  let scanning = false;
  tap(q("theirs"), async () => {
    scanning = true;
    const code = await scan({ app, title: "Scan their QR" });
    if (!code || !ov.isConnected){ scanning = false; return; }
    let r = null;
    try { r = await cloud.account.accept(code, app); }
    catch (e){ console.warn("[connect] accept", e); q("msg").textContent = "Couldn't connect: " + ((e && (e.code || e.message)) || e); }
    scanning = false;
    if (r && r.self) q("msg").textContent = "That's your own QR. Scan theirs.";
    else if (r){
      if (!r.already) cloud.account.saveFriend(r.uid, { metAt: Date.now(), ...(lastPlace() ? { metPlace: lastPlace() } : {}) })
        .catch(e => console.warn("[connect] card", e));
      connected(r.uid);
    } else if (!q("msg").textContent.startsWith("Couldn't")) q("msg").textContent = "That QR has expired. Ask them to open My QR again.";
  });

  // Someone just scanned it: say who, then close.
  let seen = null;
  unwatch = cloud.account.watchFriends(list => {
    const uids = new Set(list.map(f => f.uid));
    if (seen === null){ seen = uids; return; }
    const fresh = list.find(f => !seen.has(f.uid));
    seen = uids;
    if (!fresh || !ov.isConnected || scanning) return;
    // Your card for them: stamped now, since only the scanner's side was made with the pair.
    cloud.account.saveFriend(fresh.uid, { metAt: Date.now(), ...(lastPlace() ? { metPlace: lastPlace() } : {}) })
      .catch(e => console.warn("[connect] card", e));
    connected(fresh.uid);
  }, e => { q("msg").textContent = "Couldn't watch for new friends: " + (e.code || e.message); });
  return close;
}

// ---- Invite to this app: the join link as a QR, and a poster of it ----
// Anyone may show it: it holds no code, reads nothing, never expires and connects nobody. The
// app's name and line come from its manifest.json unless appName and about are given. Print a
// poster opens the same on a white sheet with the address in words; printing shows only that.
function showJoinQR({ app = "", appName = "", about = "", icon = true, colour = "" } = {}){
  const link = joinLink(app);
  const ov = overlay(`
    <div class="cn-head"><span class="lbl">Invite to this app</span><button type="button" class="quiet" data-k="close">Close</button></div>
    <div class="cn-mid">
      <h2 data-k="name"></h2>
      <p class="cn-dim" data-k="about" hidden></p>
      <div class="cn-qr" data-k="qr" hidden></div>
      <img class="cn-badge" data-k="badge" alt="" hidden>
      <p class="cn-dim" data-k="msg">Point a phone's camera at this to open the app. It never expires, and it doesn't connect them to you.</p>
      <button type="button" data-k="poster">Print a poster</button>
      <button type="button" class="quiet" data-k="copy">Copy link</button>
    </div>`);
  ov.dataset.link = link;
  const q = s => ov.querySelector(`[data-k="${s}"]`);
  phone.fullscreen();
  phone.keepAwake(true);
  let poster = null, closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    if (poster) poster.remove();
    document.documentElement.classList.remove("cn-poster");
    ov.remove(); phone.keepAwake(false);
  };
  tap(q("close"), close);
  const look = lookOf(app, icon, colour);
  const words = metaOf(app).then(m => ({ name: appName || m.name || "", about: about || m.about || "" }));
  words.then(w => {
    q("name").textContent = w.name;
    q("about").textContent = w.about; q("about").hidden = !w.about;
  });
  paintQR(q("qr"), null, link, look.frame, null);
  look.icon.then(src => { if (src && ov.isConnected){ q("badge").src = src; q("badge").hidden = false; } });
  tap(q("copy"), () => {
    const done = () => { q("copy").textContent = "Copied"; };
    if (navigator.clipboard) navigator.clipboard.writeText(link).then(done, () => { q("msg").textContent = link; });
    else q("msg").textContent = link;
  });

  // The poster: a white sheet, dark modules with their quiet zone, so it prints and scans.
  tap(q("poster"), async () => {
    if (poster) return;
    const [w, src] = await Promise.all([words, look.icon]);
    if (!ov.isConnected) return;
    poster = overlay(`
      <div class="cn-head cn-noprint"><span class="lbl">Poster</span><button type="button" class="quiet" data-k="back">Back</button></div>
      <div class="cn-mid">
        <div class="cn-paper" data-k="paper">
          <img class="cn-icon" data-k="icon" alt="" hidden>
          <h2 data-k="name"></h2>
          <p data-k="about" hidden></p>
          <div class="cn-qr" data-k="qr"></div>
          <p class="cn-call">Point your phone's camera at the code to open it.</p>
          <p class="cn-addr" data-k="addr"></p>
        </div>
        <button type="button" class="primary cn-big cn-noprint" data-k="print">Print</button>
      </div>`);
    poster.classList.add("cn-print");
    document.documentElement.classList.add("cn-poster");   // the print rules apply only while a poster is open
    const p = s => poster.querySelector(`[data-k="${s}"]`);
    if (look.frame) p("paper").style.setProperty("--frame", look.frame);
    if (src){ p("icon").src = src; p("icon").hidden = false; }
    p("name").textContent = w.name;
    p("about").textContent = w.about; p("about").hidden = !w.about;
    p("qr").innerHTML = qrSvg(link);
    p("addr").textContent = link;
    tap(p("back"), () => { poster.remove(); poster = null; document.documentElement.classList.remove("cn-poster"); });
    tap(p("print"), () => window.print());
  });
  return close;
}

// ---- scanning their QR in the app ----
// The camera where the phone can read a QR in the browser (BarcodeDetector: Android Chrome); a
// pasted link or code anywhere. Resolves with the code, or null. `app` is the app asking, for
// symmetry with showQR; the code is the same whichever app made it.
const CODE = /^[A-Za-z0-9]{8,40}$/;
function codeFrom(text){
  const t = String(text || "").trim();
  if (CODE.test(t)) return t;
  try { const c = new URL(t).searchParams.get("i"); if (c && CODE.test(c)) return c; } catch {}
  const m = t.match(/[?&]i=([A-Za-z0-9]{8,40})/);
  return m ? m[1] : null;
}
function scan({ app = "", title = "Scan their QR" } = {}){
  return new Promise(resolve => {
    const ov = overlay(`
      <div class="cn-head"><span class="lbl">${esc(title)}</span><button type="button" class="quiet" data-k="close">Close</button></div>
      <div class="cn-top cn-scan">
        <video playsinline muted autoplay hidden data-k="video"></video>
        <p class="cn-dim" data-k="msg">Point the camera at the QR on their phone.</p>
        <input type="text" placeholder="Or paste the link or code" aria-label="Paste the link or code" autocomplete="off" data-k="paste">
        <button type="button" data-k="use">Use what I pasted</button>
      </div>`);
    const q = s => ov.querySelector(`[data-k="${s}"]`);
    const video = q("video"), msg = q("msg"), paste = q("paste");
    let stream = null, timer = 0, done = false;
    const close = v => {
      if (done) return; done = true;
      cancelAnimationFrame(timer);
      if (stream) stream.getTracks().forEach(t => t.stop());
      ov.remove(); resolve(v || null);
    };
    const take = text => { const c = codeFrom(text); if (c) close(c); else { msg.textContent = "That isn't a sidequests QR or link."; msg.className = "cn-warn"; } };
    tap(q("close"), () => close(null));
    tap(q("use"), () => take(paste.value));
    paste.addEventListener("keydown", e => { if (e.key === "Enter") take(paste.value); });
    paste.addEventListener("paste", () => setTimeout(() => take(paste.value), 0));
    (async () => {
      if (!("BarcodeDetector" in window) || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia){
        msg.textContent = "This phone can't scan in the app. Scan with the camera app instead (the link opens here), or paste it.";
        return;
      }
      let detector;
      try {
        detector = new BarcodeDetector({ formats: ["qr_code"] });
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
      } catch {
        msg.textContent = "The camera isn't available here. Scan with the camera app instead (the link opens here), or paste it.";
        return;
      }
      if (done){ stream.getTracks().forEach(t => t.stop()); return; }
      video.srcObject = stream; video.hidden = false;
      try { await video.play(); } catch {}
      const look = async () => {
        if (done) return;
        try {
          const codes = await detector.detect(video);
          const hit = codes.map(c => codeFrom(c.rawValue)).find(Boolean);
          if (hit){ ui.buzz(30); return close(hit); }
        } catch {}
        timer = requestAnimationFrame(() => setTimeout(look, 120));
      };
      look();
    })();
  });
}

// ---- Friends, and each friend's card ----
// The card is yours alone (profiles/<you>/friends/<them>): a note, when and where you met,
// and tags. Tags you've used are offered again, and filter the list.
const CLUB = "sessions-loyalty";   // a pair the club's app made: folded under "Sessions"
const PLACE = "connect.place";   // the last place typed, offered for the next one
const lastPlace = () => { try { return localStorage.getItem(PLACE) || ""; } catch { return ""; } };
const keepPlace = p => { try { if (p) localStorage.setItem(PLACE, p); } catch {} };
const when = t => t ? new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "";
const whenFull = t => t ? new Date(t).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) : "";
const tagOf = t => String(t || "").trim().toLowerCase().replace(/\s+/g, " ").slice(0, 24);
const tagsUsed = list => [...new Set(list.flatMap(f => f.tags || []))].sort();

// Stamp where you met on a new card, from the last place you typed.
function stampPlace(uid){
  const place = lastPlace();
  if (place) cloud.account.saveFriend(uid, { metPlace: place }).catch(e => console.warn("[connect] place", e));
}

function showFriends(){
  const ov = overlay(`
    <div class="cn-top">
      <div class="cn-head"><h2>Friends</h2><button type="button" class="quiet" data-k="close">Close</button></div>
      <input type="text" data-k="find" placeholder="Search" autocomplete="off" aria-label="Search friends" hidden>
      <div class="chips cn-tags" data-k="tags" hidden></div>
      <ul class="rows" data-k="list"><li class="empty">Loading…</li></ul>
    </div>`);
  const q = s => ov.querySelector(`[data-k="${s}"]`);
  let friends = [], names = {}, tag = "", clubOpen = false;
  const unwatch = cloud.account.watchFriends(list => {
    friends = list;
    Promise.all(list.map(f => cloud.account.profile(f.uid).then(p => { names[f.uid] = p; }))).then(paint);
    paint();
  }, e => { q("list").innerHTML = `<li class="empty">Couldn't load your friends: ${esc(e.code || e.message)}</li>`; });
  const close = () => { ov.remove(); unwatch(); };
  tap(q("close"), close);
  q("find").addEventListener("input", paint);

  function paint(){
    if (!ov.isConnected) return;
    const list = q("list"), find = q("find").value.trim().toLowerCase();
    q("find").hidden = friends.length < 6;
    const used = tagsUsed(friends);
    if (tag && !used.includes(tag)) tag = "";
    const box = q("tags");
    box.hidden = !used.length;
    box.replaceChildren(...used.map(t => {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = t;
      b.setAttribute("aria-pressed", String(t === tag));
      tap(b, () => { tag = tag === t ? "" : t; paint(); });
      return b;
    }));
    const shown = friends.filter(f => (!find || String((names[f.uid] || {}).name || "").toLowerCase().includes(find))
      && (!tag || (f.tags || []).includes(tag)));
    list.innerHTML = "";
    if (!friends.length){ list.innerHTML = `<li class="empty">No friends yet. Open My QR and let them scan it.</li>`; return; }
    if (!shown.length){ list.innerHTML = `<li class="empty">Nobody matches.</li>`; return; }
    // The club's connections (made by its app) fold under "Sessions", below the people you
    // play with, unless you're searching or filtering (KIT-PLAN Session 10 step 3).
    const folded = find || tag ? [] : shown.filter(f => f.app === CLUB);
    const row = f => {
      const p = names[f.uid];
      const li = document.createElement("li");
      li.append(avatar(f.uid, 44, p));
      const who = document.createElement("div");
      who.className = "who";
      who.innerHTML = `<div class="l1"></div><div class="l2"></div>`;
      who.firstChild.textContent = (p && p.name) || "…";
      if ((f.tags || []).includes("staff")){ const t = document.createElement("small"); t.textContent = "staff"; who.firstChild.append(t); }
      who.lastChild.textContent = f.note || [f.metPlace, when(f.metAt || f.since)].filter(Boolean).join(" · ");
      li.append(who);
      tap(li, () => openCard(f, p, used));
      return li;
    };
    for (const f of shown) if (!folded.includes(f)) list.append(row(f));
    if (folded.length){
      const li = document.createElement("li");
      li.className = "cn-fold";
      li.setAttribute("role", "button");
      li.setAttribute("aria-expanded", String(clubOpen));
      li.innerHTML = `<span class="lbl">Sessions</span><span>${folded.length} · ${clubOpen ? "Hide" : "Show"}</span>`;
      tap(li, () => { clubOpen = !clubOpen; paint(); });
      list.append(li);
      if (clubOpen) for (const f of folded) list.append(row(f));
    }
    const hint = document.createElement("li");
    hint.className = "empty";
    hint.textContent = "Tap someone for your note, where you met and tags.";
    list.append(hint);
  }
  return close;
}

function openCard(f, p, used){
  const name = (p && p.name) || "them";
  const ov = overlay(`
    <div class="cn-top">
      <div class="cn-head"><h2 data-k="name"></h2><button type="button" class="quiet" data-k="close">Close</button></div>
      <div class="cn-who" data-k="who"></div>
      <label class="lbl" for="cn-note">Note</label>
      <textarea id="cn-note" data-k="note" rows="3" maxlength="500" placeholder="Waiter, Tuesdays"></textarea>
      <span class="lbl">Met</span>
      <p data-k="met"></p>
      <input type="text" data-k="place" maxlength="60" placeholder="Where?" aria-label="Where you met" autocomplete="off">
      <span class="lbl">Tags</span>
      <div class="chips" data-k="tags"></div>
      <div class="cn-add"><input type="text" data-k="newtag" maxlength="24" placeholder="New tag" aria-label="New tag" autocomplete="off">
        <button type="button" class="quiet" data-k="addtag">Add</button></div>
      <p class="cn-dim">Only you see this card.</p>
      <button type="button" class="primary cn-big" data-k="save">Save</button>
      <button type="button" class="quiet warnbtn" data-k="remove">Hold to remove</button>
      <p class="cn-warn" data-k="msg" hidden></p>
    </div>`);
  const q = s => ov.querySelector(`[data-k="${s}"]`);
  q("name").textContent = name;
  q("who").append(avatar(f.uid, 72, p));
  q("note").value = f.note || "";
  q("met").textContent = whenFull(f.metAt || f.since) || "Not stamped";
  q("place").value = f.metPlace || lastPlace();
  const chosen = new Set(f.tags || []);
  const offered = new Set([...used, ...chosen]);
  const paintTags = () => q("tags").replaceChildren(...[...offered].sort().map(t => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = t;
    b.setAttribute("aria-pressed", String(chosen.has(t)));
    tap(b, () => { chosen.has(t) ? chosen.delete(t) : chosen.add(t); paintTags(); });
    return b;
  }));
  paintTags();
  const addTag = () => {
    const t = tagOf(q("newtag").value);
    if (!t) return;
    offered.add(t); chosen.add(t);
    q("newtag").value = "";
    paintTags();
  };
  tap(q("addtag"), addTag);
  q("newtag").addEventListener("keydown", e => { if (e.key === "Enter") addTag(); });
  const say = m => { q("msg").hidden = !m; q("msg").textContent = m || ""; };
  const close = () => ov.remove();
  tap(q("close"), close);
  tap(q("save"), () => {
    addTag();
    const place = q("place").value.trim().slice(0, 60);
    keepPlace(place);
    cloud.account.saveFriend(f.uid, { note: q("note").value.trim().slice(0, 500), tags: [...chosen].slice(0, 12), metPlace: place })
      .then(close, e => say("Couldn't save: " + (e.code || e.message)));
  });
  ui.hold(q("remove"), () => {
    cloud.account.unfriend(f.uid).then(close, e => say("Couldn't remove: " + (e.code || e.message)));
  });
  return close;
}

// ---- Your profile ----
// Your name and photo, as your friends see them. A photo is shrunk to a 192px JPEG and kept
// in the profile document (Firebase Storage would need the paid plan), so it must stay
// under the rule's 60,000 characters.
const PHOTO_MAX = 60000;
async function shrink(file){
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, no) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => no(new Error("That file isn't a picture this phone can read."));
      i.src = url;
    });
    const S = 192, c = document.createElement("canvas");
    c.width = c.height = S;
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    c.getContext("2d").drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, S, S);
    for (const quality of [0.82, 0.7, 0.58, 0.45, 0.32]){
      const data = c.toDataURL("image/jpeg", quality);
      if (data.length <= PHOTO_MAX) return data;
    }
    throw new Error("That photo won't shrink small enough. Try another.");
  } finally { URL.revokeObjectURL(url); }
}

function showProfile({ onClose } = {}){
  const ov = overlay(`
    <div class="cn-top">
      <div class="cn-head"><h2>Profile</h2><button type="button" class="quiet" data-k="close">Close</button></div>
      <div class="cn-who" data-k="who"></div>
      <label class="lbl" for="cn-name">Name</label>
      <input type="text" id="cn-name" data-k="name" maxlength="60" autocomplete="off">
      <input type="file" data-k="file" accept="image/*" capture="user" hidden>
      <button type="button" class="quiet" data-k="pick">Take or pick a photo</button>
      <button type="button" class="quiet" data-k="google" hidden>Use my Google photo</button>
      <p class="cn-dim">Your name and photo show to the people you connect with.</p>
      <button type="button" class="primary cn-big" data-k="save" disabled>Save</button>
      <p class="cn-warn" data-k="msg" hidden></p>
      <div class="cn-leave">
        <button type="button" class="quiet warnbtn" data-k="hold">Hold to delete my account</button>
        <div data-k="confirm" hidden>
          <p class="cn-dim">This removes your profile, photo, friends, notes and guests, then signs you out.
            Matches you played keep your name. Type DELETE to go ahead.</p>
          <input type="text" data-k="typed" autocomplete="off" autocapitalize="characters" aria-label="Type DELETE">
          <button type="button" class="warnbtn" data-k="delete" disabled>Delete my account</button>
        </div>
      </div>
    </div>`);
  const q = s => ov.querySelector(`[data-k="${s}"]`);
  const say = m => { q("msg").hidden = !m; q("msg").textContent = m || ""; };
  const close = () => { ov.remove(); if (onClose) try { onClose(); } catch {} };
  tap(q("close"), close);
  const u = cloud.user;
  if (!u){ say("Sign in first."); return close; }

  let me = null, photo;   // photo: undefined = unchanged, "" = back to Google's, data URL = new
  const preview = () => {
    const shown = photo === undefined ? me && me.photo : (photo || (me && me.googlePhoto) || "");
    q("who").replaceChildren(avatar(null, 96, { name: q("name").value || (me && me.name), photo: shown }));
    q("google").hidden = !(me && me.googlePhoto) || (photo === undefined ? !(me && me.photo && me.photo !== me.googlePhoto) : !photo);
  };
  const ready = () => { q("save").disabled = !q("name").value.trim(); };
  cloud.account.me().then(p => {
    me = p || { name: u.displayName || "", photo: u.photoURL || "", googlePhoto: u.photoURL || "" };
    q("name").value = me.name;
    preview(); ready();
  }).catch(e => say("Couldn't load your profile: " + (e.code || e.message)));
  q("name").addEventListener("input", ready);

  tap(q("pick"), () => q("file").click());
  q("file").addEventListener("change", async () => {
    const f = q("file").files[0];
    q("file").value = "";
    if (!f) return;
    say("");
    try { photo = await shrink(f); preview(); } catch (e){ say(e.message); }
  });
  tap(q("google"), () => { photo = ""; preview(); });
  tap(q("save"), () => {
    const fields = { name: q("name").value.trim() };
    if (photo !== undefined) fields.photo = photo;
    q("save").disabled = true;
    cloud.account.saveMe(fields).then(close, e => { ready(); say("Couldn't save: " + (e.code || e.message)); });
  });

  ui.hold(q("hold"), () => { q("hold").hidden = true; q("confirm").hidden = false; q("typed").focus(); });
  q("typed").addEventListener("input", () => { q("delete").disabled = q("typed").value.trim().toUpperCase() !== "DELETE"; });
  tap(q("delete"), async () => {
    if (q("delete").disabled) return;
    q("delete").disabled = true;
    say("Deleting…");
    try {
      await cloud.account.deleteMe();
      try { localStorage.removeItem(PLACE); } catch {}
      ov.remove();
      const done = overlay(`<div class="cn-mid"><h2>Your account is deleted.</h2>
        <p class="cn-dim">Signing in again starts a new one.</p></div>`);
      const ok = document.createElement("button");
      ok.type = "button"; ok.className = "primary cn-big"; ok.textContent = "OK";
      tap(ok, () => { done.remove(); if (onClose) try { onClose(); } catch {} });
      done.querySelector(".cn-mid").append(ok);
    } catch (e){
      say("Couldn't finish deleting: " + (e.code || e.message) + ". Try again; what's gone stays gone.");
      q("delete").disabled = false;
    }
  });
  return close;
}

export const connect = { handleInvite, showQR, showJoinQR, scan, showFriends, showProfile, avatar };
