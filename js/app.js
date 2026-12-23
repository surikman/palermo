// Screens and the three ways to be in a game:
//   host   - runs the engine, sends every phone its own view
//   client - shows the view it received, sends taps
//   single - runs the engine, the phone goes around the table
(function(){
"use strict";
var E = globalThis.ENGINE, I = globalThis.I18N, t = I.t;
var PROTO = 1, KEEP_MS = 3*3600000, LOCK_MS = 4000, NAME_MAX = 16;
var KEY = {settings:"palermo-settings", session:"palermo-session", token:"palermo-token"};
var app = document.getElementById("app"), sheet = document.getElementById("sheet");

/* ---------- storage ---------- */
function read(k){ try{ return JSON.parse(localStorage.getItem(k)); }catch(e){ return null; } }
function write(k, v){ try{ if(v===null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); }catch(e){} }
var set = Object.assign({lang:I.guess(), mode:"multi", name:"", sound:true, people:[],
  opts:{mafia:0, detective:true, doctor:true, reveal:true, minutes:3}}, read(KEY.settings)||{});
function saveSet(){ write(KEY.settings, set); SOUND.enabled = set.sound; }
function newToken(){ var a = new Uint32Array(4); crypto.getRandomValues(a); return Array.from(a, function(x){ return x.toString(36); }).join(""); }
var token = read(KEY.token); if(typeof token!=="string"){ token = newToken(); write(KEY.token, token); }

/* ---------- DOM ---------- */
function h(tag, props){
  var el = document.createElement(tag);
  Object.keys(props||{}).forEach(function(k){
    var v = props[k];
    if(v===null || v===undefined || v===false) return;
    if(k.slice(0,2)==="on") el.addEventListener(k.slice(2), v);
    else if(k==="html") el.innerHTML = v;       // own SVG only, never a name
    else if(k==="value") el.value = v;
    else el.setAttribute(k, v===true ? "" : v);
  });
  (function add(list){ list.forEach(function(c){
    if(Array.isArray(c)) add(c); else if(c!==null && c!==undefined && c!==false) el.append(c);
  }); })(Array.prototype.slice.call(arguments, 2));
  return el;
}
function btn(cls, label, fn, props){ return h("button", Object.assign({type:"button", class:"btn "+cls, onclick:fn}, props||{}), label); }
function pic(kind){ return h("div", {class:"pic", html:ART.scene(kind)}); }
function emblem(role){ return h("div", {class:"emb", html:ART.role(role)}); }
function openSheet(nodes){ sheet.replaceChildren.apply(sheet, nodes); if(!sheet.open) sheet.showModal(); sheet.scrollTop = 0; }
function closeSheet(){ if(sheet.open) sheet.close(); }
sheet.addEventListener("click", function(e){ if(e.target===sheet) closeSheet(); });
function ask(title, yes){
  openSheet([h("h2",{},title), h("div",{class:"pair"}, btn("soft", t("back"), closeSheet), btn("bad", t("yes"), function(){ closeSheet(); yes(); }))]);
}

// While a finger is down the page is not redrawn, otherwise the button under it would vanish.
var pressed = false, later = null;
addEventListener("pointerdown", function(){ pressed = true; }, true);
["pointerup","pointercancel"].forEach(function(n){ addEventListener(n, function(){ pressed = false; if(later) setTimeout(function(){ if(!pressed && later){ var f = later; later = null; f(); } }, 60); }, true); });
document.addEventListener("visibilitychange", function(){ if(document.hidden) pressed = false; });

var shown = "";
function show(screen, sky, id, nodes, bar){
  var same = shown===screen+id, y = scrollY;
  shown = screen+id;
  document.body.dataset.screen = screen; document.body.dataset.sky = sky;
  app.replaceChildren.apply(app, nodes.filter(Boolean));
  if(bar && bar.filter(Boolean).length) app.append(h("div",{class:"bottombar"}, bar));
  document.getElementById("themeColor").content = getComputedStyle(document.body).backgroundColor;
  if(same) scrollTo(0, y);
  else { scrollTo(0, 0); var one = app.querySelector("h1"); if(one){ one.tabIndex = -1; one.focus({preventScroll:true}); } }
}

/* ---------- session ---------- */
var ses = null;     // {kind:"host",code,seats:[{id,token,name}],next,S} | {kind:"client",code} | {kind:"single",S}
var net = null, link = "connecting", conns = {}, online = {};
var remote = null;  // the last state a client received
var endsAt = 0, ui = {key:""}, holder = null;   // holder: who has the phone in a one-phone game
function save(){ if(ses){ ses.ts = Date.now(); write(KEY.session, ses); } else write(KEY.session, null); }
function stop(){
  if(net){ net.close(); net = null; }
  ses = null; remote = null; conns = {}; online = {}; holder = null; link = "connecting"; ui = {key:""}; heard = "";
  save(); closeSheet(); SOUND.awake(false);
}
function lang(l){ I.use(l); document.documentElement.lang = l; }

/* ---------- host ---------- */
function startHost(old){
  ses = old || {kind:"host", code:null, seats:[{id:"p0", token:token, name:set.name}], next:1, S:null};
  SOUND.awake(true); link = "connecting"; save(); render();
  net = NET.host({
    code:ses.code,
    onReady:function(c){ ses.code = c; save(); render(); },
    onStatus:function(s){ link = s; render(); },
    onClose:function(id){ var p = conns[id]; delete conns[id]; if(p && online[p]===id){ delete online[p]; push(); } },
    onMessage:hear
  });
}
function cleanName(n){ return String(n||"").replace(/[\u0000-\u001f\u200b-\u200f\u202a-\u202e]/g,"").replace(/\s+/g," ").trim().slice(0, NAME_MAX); }
function lower(n){ return n.toLocaleLowerCase(); }
function hear(id, m){
  if(!ses) return;
  if(m.t==="hello"){
    var no = function(why){ net.send(id, {t:"no", why:why}); };
    if(m.v!==PROTO) return no("version");
    if(typeof m.token!=="string" || m.token.length<8 || m.token.length>80) return;
    var name = cleanName(m.name) || "?";
    var seat = ses.seats.find(function(s){ return s.token===m.token; });
    if(seat && seat.id==="p0") return;
    if(!seat && ses.S){   // another browser or cleared storage: the same name gets its seat back, if it is free
      seat = ses.seats.find(function(s){ return s.id!=="p0" && !online[s.id] && lower(s.name)===lower(name); });
      if(!seat) return no("started");
      seat.token = m.token;
    }
    if(!seat){
      if(ses.seats.length>=E.MAX) return no("full");
      var base = name, n = 2;
      while(ses.seats.some(function(s){ return lower(s.name)===lower(name); })) name = base.slice(0, NAME_MAX-3)+" "+(n++);
      seat = {id:"p"+ses.next++, token:m.token, name:name};
      ses.seats.push(seat);
    }
    var before = online[seat.id];
    online[seat.id] = id; conns[id] = seat.id;
    if(before && before!==id){ delete conns[before]; net.drop(before); }
    return push();
  }
  var pid = conns[id];
  if(!pid) return;
  if(m.t==="act" && ses.S && m.a && typeof m.a==="object"){ if(E.act(ses.S, pid, m.a)) push(); }
  else if(m.t==="leave"){
    delete online[pid]; delete conns[id];
    if(!ses.S) ses.seats = ses.seats.filter(function(s){ return s.id!==pid; });
    push();
  }
}
function lobbyList(){ return ses.seats.map(function(s){ return {id:s.id, name:s.name, on:s.id==="p0" || !!online[s.id]}; }); }
function push(){   // the state changed: save, tell everybody, redraw
  if(!ses) return;
  save();
  if(ses.kind==="host" && net){
    var list = lobbyList(), now = Date.now();
    Object.keys(online).forEach(function(p){
      net.send(online[p], {t:"state", you:p, seats:list, view:ses.S ? E.viewFor(ses.S, p, now) : null});
    });
  }
  render();
}
function kick(id){
  var c = online[id];
  ses.seats = ses.seats.filter(function(s){ return s.id!==id; });
  if(c){ net.send(c, {t:"no", why:"kicked"}); delete online[id]; delete conns[c]; setTimeout(function(){ if(net) net.drop(c); }, 500); }
  push();
}
function control(type, more){ if(ses && ses.S && E.control(ses.S, Object.assign({key:E.key(ses.S), type:type}, more), Date.now())) push(); }
function endAll(){
  if(ses.kind==="host" && net){
    Object.keys(online).forEach(function(p){ net.send(online[p], {t:"no", why:"ended"}); });
    var n = net; net = null; setTimeout(function(){ n.close(); }, 700);
  }
  stop(); render();
}

/* ---------- client ---------- */
var refused = "";
function startClient(code){
  ses = {kind:"client", code:code}; remote = null; refused = ""; link = "connecting";
  SOUND.awake(true); save(); render();
  net = NET.join({
    code:code,
    hello:function(){ return {t:"hello", v:PROTO, token:token, name:set.name}; },
    onStatus:function(s){ link = s; render(); },
    onMessage:function(m){
      if(m.t==="no"){ stop(); refused = m.why; render(); }
      else if(m.t==="state"){ if(m.view) endsAt = Date.now()+m.view.left; remote = m; render(); }
    }
  });
}

/* ---------- what is on the screen ---------- */
function render(){
  if(pressed){ later = render; return; }
  lang(set.lang);
  if(!ses) return renderHome();
  if(ses.kind==="single") return renderSingle();
  if(ses.kind==="client"){
    if(!remote) return renderConnecting();
    if(!remote.view) return renderLobby(remote.seats, remote.you);
    return renderGame(remote.view, remote.seats);
  }
  if(!ses.S) return ses.code ? renderLobby(lobbyList(), "p0") : renderConnecting();
  endsAt = ses.S.endsAt;
  renderGame(E.viewFor(ses.S, "p0", Date.now()), lobbyList());
}
function send(a){
  a.key = ui.key;
  if(ses.kind==="client"){ if(!net.send({t:"act", a:a})) render(); }
  else if(E.act(ses.S, ses.kind==="host" ? "p0" : holder, a)) push();
}

function langPick(value, fn, label){
  return h("div",{class:"seg langs", role:"group", "aria-label":label || t("language")}, I.LANGS.map(function(l){
    return h("button",{type:"button", lang:l, title:I.NAMES[l], "aria-label":I.NAMES[l], "aria-pressed":String(l===value), onclick:function(){ fn(l); }}, l.toUpperCase());
  }));
}
function setLang(l){ set.lang = l; saveSet(); render(); }
function field(props){ return h("input", Object.assign({type:"text", maxlength:NAME_MAX, autocomplete:"off", autocorrect:"off", spellcheck:"false", enterkeyhint:"done"}, props)); }

/* Home */
var urlCode = cleanCode(new URLSearchParams(location.search).get("g")), typedCode = "", err = "";
function cleanCode(c){ c = String(c||"").toUpperCase().replace(/[^A-Z]/g,"").slice(0,4); return c; }
function renderHome(){
  var invited = urlCode.length===4;
  var multi = invited || set.mode==="multi";
  var name = field({id:"name", value:set.name, placeholder:t("yourName"), "aria-label":t("yourName"), oninput:function(e){ set.name = cleanName(e.target.value); saveSet(); }});
  function go(fn){
    set.name = cleanName(name.value); saveSet(); SOUND.unlock();
    if(!set.name){ err = "needName"; render(); document.getElementById("name").focus(); return; }
    err = ""; refused = ""; fn();
  }
  function join(c){ go(function(){ if(c.length!==4){ err = "needCode"; return render(); } urlCode = ""; history.replaceState(null, "", location.pathname); startClient(c); }); }
  var code = h("input",{class:"codein", type:"text", maxlength:4, value:typedCode, placeholder:"ABCD", "aria-label":t("code"), autocomplete:"off", autocorrect:"off", autocapitalize:"characters", spellcheck:"false", enterkeyhint:"go",
    oninput:function(e){ typedCode = cleanCode(e.target.value); if(e.target.value!==typedCode) e.target.value = typedCode; },
    onkeydown:function(e){ if(e.key==="Enter") join(typedCode); }});
  var top = [
    h("header",{class:"hero"}, langPick(set.lang, setLang), pic("night"), h("h1",{},"Palermo"), h("p",{class:"tag"},t("tagline"))),
    refused && h("p",{class:"notice", role:"alert"}, t("no_"+refused))
  ];
  var error = err && h("p",{class:"msg", role:"alert"}, t(err, {n:E.MIN}));
  if(invited) return show("home","night","join", top.concat([
    h("div",{class:"stack"}, name, error, btn("main big", t("joinGame",{c:urlCode}), function(){ join(urlCode); }),
      btn("clear", t("otherGame"), function(){ urlCode = ""; history.replaceState(null, "", location.pathname); render(); }))]));
  var mode = h("div",{class:"seg modes", role:"group"}, ["multi","single"].map(function(m){
    return h("button",{type:"button","aria-pressed":String(set.mode===m), onclick:function(){ set.mode = m; err = ""; saveSet(); render(); }}, t(m==="multi" ? "modeMulti" : "modeSingle"));
  }));
  var body = [mode, h("p",{class:"muted under"}, t(multi ? "modeMultiNote" : "modeSingleNote"))];
  var foot = [rules(), h("p",{class:"ver"}, "v"+document.documentElement.dataset.version)];
  if(multi) return show("home","night","multi", top.concat(body, [
    h("div",{class:"stack"}, name, error, btn("main big", t("create"), function(){ go(function(){ startHost(); }); }),
      h("p",{class:"or"}, t("orJoin")),
      h("div",{class:"joinrow"}, code, btn("soft", t("join"), function(){ join(typedCode); })))], foot));

  while(set.people.length<E.MIN) set.people.push({name:"", lang:set.lang});
  var n = set.people.length;
  body.push(h("section",{class:"panel"}, h("h2",{},t("players")+": "+n),
    h("div",{class:"names"}, set.people.map(function(p, i){
      return h("div",{class:"nm"},
        field({value:p.name, placeholder:t("player",{n:i+1}), "aria-label":t("player",{n:i+1}), oninput:function(e){ p.name = cleanName(e.target.value); saveSet(); }}),
        langPick(p.lang, function(l){ p.lang = l; saveSet(); render(); }, t("language")+": "+(p.name || t("player",{n:i+1}))),
        n>E.MIN && h("button",{type:"button", class:"x", "aria-label":t("remove",{n:p.name || t("player",{n:i+1})}), onclick:function(){ set.people.splice(i,1); saveSet(); render(); }}, "×"));
    })),
    n<E.MAX && btn("line", t("addPlayer"), function(){ set.people.push({name:"", lang:set.lang}); saveSet(); render(); })),
    options(n));
  show("home","night","single", top.concat(body, foot), [error, btn("main big", t("start"), function(){
    var list = set.people.map(function(p, i){ return {id:"p"+i, name:p.name || t("player",{n:i+1}), lang:p.lang}; });
    var names = list.map(function(p){ return lower(p.name); });
    SOUND.unlock();
    if(new Set(names).size!==names.length){ err = "sameNames"; return render(); }
    err = ""; refused = ""; ses = {kind:"single", S:E.newGame(list, set.opts)}; holder = null; SOUND.awake(true); push();
  })]);
}
function rules(){
  return h("details",{class:"rules"}, h("summary",{},t("howTo")), h("ol",{}, ["rule1","rule2","rule3","rule4"].map(function(k){ return h("li",{},t(k)); })));
}
function toggle(label, on, fn){
  return h("div",{class:"row"}, h("span",{class:"lbl"},label),
    h("button",{type:"button", class:"switch", role:"switch", "aria-checked":String(on), "aria-label":label, onclick:fn}, h("i",{})));
}
function stepper(label, note, value, down, up){
  return h("div",{class:"row"}, h("span",{class:"lbl"},label, note && h("small",{},note)), h("div",{class:"step"},
    h("button",{type:"button","aria-label":label+": "+t("less"), disabled:!down, onclick:down}, "−"), h("output",{},value),
    h("button",{type:"button","aria-label":label+": "+t("more"), disabled:!up, onclick:up}, "+")));
}
function options(n){
  var o = set.opts, max = E.maxMafia(Math.max(n, E.MIN)), m = Math.min(o.mafia, max);
  function put(k, v){ return function(){ o[k] = v; saveSet(); render(); }; }
  return h("section",{class:"panel"}, h("h2",{},t("settings")),
    stepper(t("mafiaCount"), m ? null : t("autoNote",{n:E.mafiaCount(Math.max(n, E.MIN), 0)}), m ? String(m) : t("auto"), m>0 && put("mafia", m-1), m<max && put("mafia", m+1)),
    toggle(t("detective"), o.detective, put("detective", !o.detective)),
    toggle(t("doctor"), o.doctor, put("doctor", !o.doctor)),
    toggle(t("revealOpt"), o.reveal, put("reveal", !o.reveal)),
    stepper(t("discussion"), null, o.minutes+" min", o.minutes>1 && put("minutes", o.minutes-1), o.minutes<10 && put("minutes", o.minutes+1)),
    toggle(t("sound"), set.sound, function(){ set.sound = !set.sound; saveSet(); render(); }));
}

/* Connecting, lobby */
function renderConnecting(){
  var host = ses.kind==="host";
  show("connect","night","", [h("div",{class:"center"}, pic("night"),
    h("h1",{class:"mid"}, host ? t("opening") : link==="notfound" ? t("notfound",{c:ses.code}) : t("connecting")))],
    [btn("soft", t("back"), function(){ stop(); render(); })]);
}
function banner(){
  if(!ses || ses.kind==="single" || link==="online" || (link==="connecting" && ses.kind==="host")) return null;
  return h("p",{class:"notice", role:"status"}, t(ses.kind==="host" ? "offlineHost" : "reconnecting"));
}
function gameUrl(){ return location.origin+location.pathname.replace(/index\.html$/,"")+"?g="+ses.code; }
function renderLobby(seats, you){
  var host = ses.kind==="host", n = seats.length, link0 = gameUrl();
  var q = qrcode(0,"M"); q.addData(link0); q.make();
  var shareBtn = btn("soft", t("share"), function(){
    if(navigator.share) navigator.share({title:"Palermo", url:link0}).catch(function(){});
    else if(navigator.clipboard) navigator.clipboard.writeText(link0).then(function(){ shareBtn.textContent = t("copied"); }).catch(function(){});
  });
  show("lobby","night","", [
    banner(),
    h("div",{class:"topbar"}, h("h1",{class:"mini"}, t("lobbyTitle")), langPick(set.lang, setLang)),
    h("p",{class:"code"}, ses.code),
    host && h("div",{class:"qr", html:q.createSvgTag({scalable:true, margin:8})}),
    host && h("p",{class:"muted under mid"}, t("lobbyHelp",{u:location.host+location.pathname.replace(/index\.html$/,"")})),
    host && shareBtn,
    h("section",{class:"panel"}, h("h2",{},t("players")+": "+n), h("ul",{class:"seats"}, seats.map(function(s){
      return h("li",{class:s.on ? "" : "gone"}, h("b",{},s.name),
        h("small",{}, [s.id===you && t("you"), s.id==="p0" && t("hostTag"), !s.on && t("away")].filter(Boolean).join(" · ")),
        host && s.id!=="p0" && h("button",{type:"button", class:"x", "aria-label":t("remove",{n:s.name}), onclick:function(){ ask(t("sure",{n:s.name}), function(){ kick(s.id); }); }}, "×"));
    }))),
    host && options(n), rules()
  ], host ? [
    h("p",{class:"muted mid"}, n<E.MIN ? t("needPlayers",{n:E.MIN}) : t("keepOpen")),
    btn("main big", t("start"), function(){ SOUND.unlock(); ses.S = E.newGame(ses.seats.map(function(s){ return {id:s.id, name:s.name}; }), set.opts); push(); }, {disabled:n<E.MIN}),
    btn("clear", t("endGame"), function(){ ask(t("endSure"), endAll); })
  ] : [h("p",{class:"mid"}, t("waitStart")), btn("clear", t("leave"), function(){ ask(t("leaveSure"), leave); })]);
}
function leave(){ if(net) net.send({t:"leave"}); var n = net; net = null; setTimeout(function(){ if(n) n.close(); }, 400); stop(); render(); }

/* Game: shared by all modes */
var heard = "";
function news(V){   // sound and vibration once per phase
  if(heard===V.key) return;
  var first = heard===""; heard = V.key;
  if(first && V.phase!=="roles") return;
  var loud = ses.kind!=="client";
  if(V.phase==="night"){ if(loud) SOUND.play("night"); }
  else if(V.phase==="morning"){ if(loud) SOUND.play("morning"); SOUND.buzz(200); }
  else if(V.phase==="vote" || V.phase==="verdict"){ if(loud) SOUND.play("vote"); SOUND.buzz(120); }
  else if(V.phase==="over"){ if(loud) SOUND.play(V.winner==="town" ? "win" : "lose"); SOUND.buzz([120,80,240]); }
}
function nameOf(V, id){ var p = V.players.find(function(x){ return x.id===id; }); return p ? p.name : "?"; }
function names(V, ids){ return ids.map(function(i){ return nameOf(V,i); }).join(", "); }
function isOwner(){ return ses.kind!=="client"; }

function renderSingle(){
  var S = ses.S, wait = E.waiting(S);
  if(S.phase==="roles" || S.phase==="night"){
    if(holder && wait.indexOf(holder)<0) holder = null;
    var p = E.get(S, holder || wait[0]);
    lang(p.lang || set.lang);
    if(!holder){
      if(S.phase==="night" && wait.length===S.order.length) news({key:E.key(S), phase:"night"});
      return show("pass","night",E.key(S)+p.id, [head({phase:S.phase, round:S.round}), h("div",{class:"center"}, pic("night"), h("p",{class:"over"},t("passTo")), h("h1",{class:"huge"},p.name), h("p",{class:"muted"},t("passNote")))],
        [btn("main big", t("itsMe",{n:p.name}), function(){ holder = p.id; ui = {key:""}; render(); })]);
    }
    return renderGame(E.viewFor(S, holder, Date.now()), null);
  }
  holder = null; endsAt = S.endsAt;
  renderGame(E.viewFor(S, null, Date.now()), null);
}

function head(V, own){
  var title = V.phase==="roles" ? "Palermo" : t(V.phase==="night" ? "night" : "day", {n:V.round});
  return h("div",{class:"topbar"}, h("b",{class:"when"}, V.phase==="over" ? "Palermo" : title),
    own && h("button",{type:"button", class:"tool", onclick:function(){ roleSheet(V); }}, t("myRole")),
    h("button",{type:"button", class:"tool", onclick:menu}, t("menu")));
}
function menu(){
  var owner = isOwner(), S = ses.S, alive = owner && S && S.phase!=="over" ? E.alive(S).filter(function(p){ return ses.kind==="single" || p.id!=="p0"; }) : [];
  openSheet([
    h("h2",{},t("menu")),
    h("div",{class:"row"}, h("span",{class:"lbl"},t("language")), langPick(set.lang, function(l){ setLang(l); lang(set.lang); menu(); })),
    toggle(t("sound"), set.sound, function(){ set.sound = !set.sound; saveSet(); menu(); }),
    rules(),
    alive.length>0 && h("details",{class:"rules"}, h("summary",{},t("removeTitle")), h("div",{class:"tiles"}, alive.map(function(p){
      return btn("soft", p.name, function(){ ask(t("sure",{n:p.name}), function(){ control("leave",{id:p.id}); }); }); }))),
    h("div",{class:"stack end"}, btn("bad", t(owner ? "endGame" : "leave"), function(){ ask(t(owner ? "endSure" : "leaveSure"), owner ? endAll : leave); }), btn("soft", t("close"), closeSheet))
  ].filter(Boolean));
}

// The secret is drawn only while the finger is down.
function holdCard(nodes, after){
  var card = h("div",{class:"hold", role:"button", tabindex:"0"});
  function closed(){ card.classList.remove("open"); card.replaceChildren(h("b",{},t("hold")), h("small",{},t("holdNote"))); }
  function open(e){ if(e.type==="pointerdown" && e.isPrimary===false) return; e.preventDefault(); card.classList.add("open"); card.replaceChildren.apply(card, nodes().filter(Boolean)); if(after) after(); }
  card.addEventListener("pointerdown", function(e){ try{ card.setPointerCapture(e.pointerId); }catch(x){} open(e); });
  ["pointerup","pointercancel","blur"].forEach(function(n){ card.addEventListener(n, closed); });
  card.addEventListener("keydown", function(e){ if(!e.repeat && (e.key===" " || e.key==="Enter")) open(e); });
  card.addEventListener("keyup", closed);
  card.addEventListener("contextmenu", function(e){ e.preventDefault(); });
  document.addEventListener("visibilitychange", closed, {once:true});
  closed();
  return card;
}
function roleNodes(V){
  var r = V.me.role, mates = V.players.filter(function(p){ return p.role==="mafia" && p.id!==V.me.id; });
  return [emblem(r), h("b",{class:"rolename"},t(r)), h("p",{},t("d_"+r)),
    r==="mafia" && V.me.alive && h("p",{class:"strong"}, mates.length ? t("mates",{n:mates.map(function(p){ return p.name; }).join(", ")}) : t("alone")),
    V.checks.length>0 && h("p",{class:"strong"}, t("checks")+": "+V.checks.map(function(c){ return nameOf(V,c.id)+" – "+t(c.mafia ? "isMafia" : "notMafia"); }).join(" "))];
}
function roleSheet(V){ openSheet([h("h2",{},t("roleTitle")), holdCard(function(){ return roleNodes(V); }), h("div",{class:"end"}, btn("soft", t("close"), closeSheet))]); }

function tiles(V, ids, sel, pick, extra){
  return h("div",{class:"tiles", role:"group"}, V.players.filter(function(p){ return p.alive; }).map(function(p){
    return h("button",{type:"button", class:"tile", "aria-pressed":String(sel===p.id), disabled:ids.indexOf(p.id)<0, onclick:function(){ pick(p.id); }}, p.name);
  }), extra);
}
function outCard(V, label){
  var id = V.last.out, p = V.players.find(function(x){ return x.id===id; });
  // a ghost knows every role, but this card says only what the whole table may hear
  return h("div",{class:"outcard"}, V.reveal && p.role && emblem(p.role), h("p",{class:"over"},label), h("h1",{class:"huge"},p.name),
    h("p",{class:"strong"}, V.reveal && p.role ? t("wasRole",{r:t(p.role)}) : t("secretRole")));
}
function roster(V){
  return h("ul",{class:"roster"}, V.players.map(function(p){
    return h("li",{class:p.alive ? "" : "dead"}, h("span",{},p.name), p.role && (V.phase==="over" || !p.alive || !V.me.alive) && h("small",{},t(p.role)));
  }));
}

function renderGame(V, seats){
  var multi = ses.kind!=="single", owner = isOwner(), hostName = multi ? seats[0].name : "";
  if(ui.key!==V.key){ ui = {key:V.key, sel:undefined, seen:false, at:Date.now()}; if(multi || V.phase!=="roles") closeSheet(); }
  if(multi || !holder) news(V);
  var top = [banner(), head(V, multi && V.phase!=="roles" && V.phase!=="over")];
  var ghost = multi && !V.me.alive && V.phase!=="over";
  function next(label){ return owner ? btn("main big", label, function(){ control("next"); }) : h("p",{class:"mid muted"}, t("waitHost",{n:hostName})); }
  function waitScreen(title, sky){
    var missing = multi && owner ? E.waiting(ses.S).filter(function(id){ return id!=="p0" && !online[id]; }) : [];
    show("wait", sky, V.key, top.concat([h("div",{class:"center"}, pic(sky), h("h1",{class:"mid"},title), h("p",{class:"muted"},t("waitN",{n:V.waiting})),
      ghost && ghostBox())]), missing.map(function(id){ return btn("soft", t("skip",{n:nameOf(V,id)}), function(){ control("skip",{id:id}); }); }));
  }
  function ghostBox(){ return h("section",{class:"panel ghost"}, h("h2",{},t("ghost")), h("p",{class:"muted"},t("ghostNote")), holdCard(function(){ return [roster(V)]; })); }

  if(V.phase==="roles"){
    if(V.done) return waitScreen(t("waitRoles"), "night");
    var ok = btn("main big", t("gotIt"), function(){ send({type:"ready"}); }, {disabled:!ui.seen});
    return show("role","night",V.key+holder, top.concat([h("h1",{class:"mid"},t("roleTitle")), holdCard(function(){ return roleNodes(V); }, function(){ ui.seen = true; ok.disabled = false; })]), [ok]);
  }
  if(V.phase==="night"){
    if(V.done || ghost) return waitScreen(t("waitTitle"), "night");
    var r = V.me.role;
    if(V.pick===null){
      // one phone: the same minimum time for everybody, so speed gives no role away
      var go = btn("main big", ui.sel ? t("confirmN",{n:nameOf(V,ui.sel)}) : t("confirm"), function(){ if(ui.sel) send({type:"pick", target:ui.sel}); });
      var free = multi ? 0 : ui.at+LOCK_MS-Date.now();
      go.disabled = !ui.sel || free>0;
      if(ui.sel && free>0) setTimeout(function(){ go.disabled = false; }, free);
      return show("night","night",V.key+holder, top.concat([h("h1",{class:"mid"},t("q_"+r)), h("p",{class:"muted mid"},t("n_"+r)),
        V.mates.map(function(m){ return h("p",{class:"strong mid"}, t("matePick",{a:nameOf(V,m.id), b:nameOf(V,m.target)})); }),
        tiles(V, V.ok, ui.sel, function(id){ ui.sel = id; render(); })].flat()), [go]);
    }
    var check = r==="detective" ? V.checks[V.checks.length-1] : null;
    return show("noted","night",V.key+holder, top.concat([h("div",{class:"center"}, h("p",{class:"over"},t("r_"+r)), h("h1",{class:"huge"},nameOf(V,V.pick)),
      h("p",{class:"strong"}, check ? t(check.mafia ? "isMafia" : "notMafia") : t("noted")))]), [btn("main big", t("hide"), function(){ send({type:"ready"}); })]);
  }
  if(V.phase==="morning") return show("morning","day",V.key, top.concat([h("div",{class:"center"}, pic("day"), h("p",{class:"over"},t("morning")),
    V.last.out ? outCard(V, t("victim")) : h("h1",{class:"mid"},t("noVictim")), ghost && ghostBox())]), [next(t("toDay"))]);

  if(V.phase==="day"){
    if(!multi && ui.pointing) return show("point","day",V.key+"p", top.concat([h("h1",{class:"mid"},t("pointTitle")), h("p",{class:"muted mid"},t("pointNote")),
      tiles(V, V.players.map(function(p){ return p.id; }), ui.sel, function(id){ ui.sel = id; render(); }, nobodyTile())]),
      [btn("main big", ui.sel===undefined ? t("confirm") : t("confirmN",{n:ui.sel===null ? t("nobody") : nameOf(V,ui.sel)}), function(){ control("out",{target:ui.sel}); }, {disabled:ui.sel===undefined}),
       btn("clear", t("back"), function(){ ui.pointing = false; render(); })]);
    show("day","day",V.key, top.concat([h("div",{class:"center"}, h("p",{class:"over", id:"dayTitle"}, t("discuss")), h("h1",{class:"clock", id:"clock"}, "")), roster(V), ghost && ghostBox()]),
      owner ? [h("div",{class:"pair"}, btn("soft", t("plusMin"), function(){ ui.rang = false; control("time"); }),
        btn("main", t("toVote"), function(){ if(multi) control("vote"); else { ui.pointing = true; ui.sel = undefined; render(); } }))]
        : [h("p",{class:"mid muted"}, t("waitHost",{n:hostName}))]);
    return clock();
  }
  if(V.phase==="vote"){
    if(V.done || ghost) return waitScreen(t("waitVotes"), "day");
    return show("vote","day",V.key, top.concat([h("h1",{class:"mid"},t("voteTitle")), h("p",{class:"muted mid"},t("voteNote")),
      tiles(V, V.ok, ui.sel, function(id){ ui.sel = id; render(); }, nobodyTile())]),
      [btn("main big", ui.sel===undefined ? t("confirm") : t("confirmN",{n:ui.sel===null ? t("nobody") : nameOf(V,ui.sel)}), function(){ send({type:"vote", target:ui.sel}); }, {disabled:ui.sel===undefined})]);
  }
  if(V.phase==="verdict") return show("verdict","day",V.key, top.concat([h("div",{class:"center"}, V.last.out ? outCard(V, t("outNow")) : [h("p",{class:"over"},t("verdictT")), h("h1",{class:"mid"},t("noOut"))]),
    voteTable(V, V.last.votes), ghost && ghostBox()]), [next(t("toNight"))]);

  // over
  var town = V.winner==="town";
  show("over", town ? "day" : "night", V.key, top.concat([h("div",{class:"center"}, pic(town ? "day" : "night"), h("h1",{class:"huge"},t(town ? "winTown" : "winMafia")), h("p",{},t(town ? "winTownNote" : "winMafiaNote"))),
    h("section",{class:"panel"}, h("h2",{},t("whoWas")), roster(V)), h("section",{class:"panel"}, h("h2",{},t("story")), story(V))]),
    owner ? [btn("main big", t("again"), again)] : [h("p",{class:"mid muted"}, t("waitAgain"))]);
}
function nobodyTile(){ return h("button",{type:"button", class:"tile wide", "aria-pressed":String(ui.sel===null), onclick:function(){ ui.sel = null; render(); }}, t("nobody")); }
function again(){
  heard = ""; ui = {key:""};
  if(ses.kind==="single"){ stop(); return render(); }
  ses.S = null;
  ses.seats = ses.seats.filter(function(s){ return s.id==="p0" || online[s.id]; });
  push();
}
function voteTable(V, votes){
  if(!votes) return null;
  var by = {};
  Object.keys(votes).forEach(function(v){ var k = votes[v]===null ? "" : votes[v]; (by[k] = by[k]||[]).push(v); });
  return h("section",{class:"panel"}, h("h2",{},t("votes")), h("ul",{class:"votes"}, Object.keys(by).sort(function(a,b){ return by[b].length-by[a].length; }).map(function(k){
    return h("li",{}, h("b",{},(k ? nameOf(V,k) : t("nobody"))+": "+by[k].length), h("small",{},names(V,by[k])));
  })));
}
function story(V){
  var roles = {}; V.players.forEach(function(p){ roles[p.id] = p.role; });
  return h("ol",{class:"story"}, V.log.map(function(l){
    if(l.kind==="left") return h("li",{}, h("p",{},t("l_left",{n:nameOf(V,l.out)})));
    if(l.kind==="vote") return h("li",{}, h("b",{},t("day",{n:l.round})), h("p",{},t("l_out",{n:l.out ? nameOf(V,l.out) : t("nobody")})));
    var picks = function(role){ return Object.keys(l.picks).filter(function(p){ return roles[p]===role; }); };
    var det = picks("detective")[0], sus = picks("citizen");
    return h("li",{}, h("b",{},t("night",{n:l.round})),
      h("p",{}, l.saved ? t("l_saved",{n:nameOf(V,l.victim)}) : l.victim ? t("l_victim",{n:nameOf(V,l.victim)}) : t("l_quiet")),
      l.guard && !l.saved && h("p",{},t("l_guard",{n:nameOf(V,l.guard)})),
      det && h("p",{},t("l_check",{n:nameOf(V,l.picks[det])})),
      sus.length>0 && h("p",{},t("l_suspects",{n:sus.map(function(p){ return nameOf(V,p)+" → "+nameOf(V,l.picks[p]); }).join(", ")})));
  }));
}

var beat = null;
function clock(){
  clearTimeout(beat);
  var el = document.getElementById("clock");
  if(!el || document.body.dataset.screen!=="day") return;
  var ms = Math.max(0, endsAt-Date.now()), s = Math.ceil(ms/1000), text = Math.floor(s/60)+":"+String(s%60).padStart(2,"0");
  if(el.textContent!==text){
    el.textContent = text;
    if(s<=5 && s>0 && isOwner()) SOUND.play("tick");
  }
  el.classList.toggle("up", s===0);
  if(s===0){
    document.getElementById("dayTitle").textContent = t("timeUp");
    if(!ui.rang){ ui.rang = true; if(isOwner()) SOUND.play("end"); SOUND.buzz([200,100,200]); }
  }
  else { ui.rang = false; beat = setTimeout(clock, 200); }
}

/* ---------- start ---------- */
saveSet();
var old = read(KEY.session);
if(old && old.ts && Date.now()-old.ts<KEEP_MS){
  if(old.kind==="client" && /^[A-Z]{4}$/.test(old.code) && (urlCode.length!==4 || urlCode===old.code)){ urlCode = ""; startClient(old.code); }
  else if(old.kind==="host" && old.code) startHost(old);
  else if(old.kind==="single" && old.S){ ses = old; SOUND.awake(true); render(); }
  else { ses = null; save(); render(); }
}
else render();
})();
