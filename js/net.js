// Phone-to-phone messages over WebRTC (PeerJS). The public PeerJS broker only introduces the phones to each
// other. This file reports status codes, never text: every player has their own language.
(function(){
"use strict";
var PREFIX = "surikman-palermo-1-", LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ", TOKEN_KEY = "palermo-peer";
var BEAT = 2500, DEAD = 9000, PROBE = 3000, OPEN_LIMIT = 12000, MAX_IN = 4096, MAX_CONNS = 40;
// How long to wait for one dial. Mostly short: an offer sent just before the host came back is lost, a new one
// connects at once. Now and then longer, for slow links through a relay.
var DIAL = [4000, 4000, 8000, 4000, 4000, 12000];
var PING = '{"_":"ping"}', PONG = '{"_":"pong"}';

function randomCode(){
  var a = crypto.getRandomValues(new Uint32Array(4)), s = "";
  a.forEach(function(n){ s += LETTERS[n % LETTERS.length]; });
  return s;
}
// The broker lets the same token take an id back at once, so a reloaded host does not wait for its old session.
function hostToken(code){
  var saved = null;
  try{ saved = JSON.parse(localStorage.getItem(TOKEN_KEY)); }catch(e){}
  if(saved && saved.code===code && typeof saved.token==="string") return saved.token;
  var token = Array.from(crypto.getRandomValues(new Uint8Array(12)), function(b){ return b.toString(16).padStart(2,"0"); }).join("");
  try{ localStorage.setItem(TOKEN_KEY, JSON.stringify({code:code, token:token})); }catch(e){}
  return token;
}
function parse(raw, limit){
  if(typeof raw!=="string" || (limit && raw.length>limit)) return null;
  try{ var m = JSON.parse(raw); return m && typeof m==="object" && !Array.isArray(m) ? m : null; }catch(e){ return null; }
}
function put(conn, text){
  try{ if(!conn || !conn.open) return false; conn.send(text); return true; }catch(e){ return false; }
}
function shut(conn){ try{ conn.close(); }catch(e){} }
function backoff(n){ return Math.min(5000, 500*Math.pow(2, n)); }

// Runs beat() regularly and wake(gap) when the page returns from the background or the network is back.
function watch(beat, wake){
  var last = Date.now();
  function tick(){
    var gap = Date.now()-last; last = Date.now();
    if(gap>BEAT*2) wake(gap); else beat();
  }
  function back(){
    if(document.visibilityState!=="visible") return;
    var gap = Date.now()-last; last = Date.now(); wake(gap);
  }
  function online(){ last = Date.now(); wake(Infinity); }
  var timer = setInterval(tick, BEAT);
  document.addEventListener("visibilitychange", back);
  window.addEventListener("pageshow", back);
  window.addEventListener("online", online);
  return function(){
    clearInterval(timer);
    document.removeEventListener("visibilitychange", back);
    window.removeEventListener("pageshow", back);
    window.removeEventListener("online", online);
  };
}
function statusOnce(fn){ var was = null; return function(s){ if(s!==was){ was = s; if(fn) fn(s); } }; }

function host(o){
  var code = o.code || null, resumed = !!code, announced = false, closed = false;
  var peer = null, timer = null, fails = 0, seq = 0, links = {};
  var status = statusOnce(o.onStatus);

  function later(fn){ clearTimeout(timer); timer = setTimeout(function(){ if(!closed) fn(); }, backoff(fails++)); }

  function start(){
    clearTimeout(timer);
    if(!code) code = randomCode();
    if(peer){ var old = peer; peer = null; old.destroy(); }
    var p = peer = new Peer(PREFIX+code, {token:hostToken(code), debug:0});
    function mine(){ return !closed && peer===p; }
    status(announced ? "offline" : "connecting");
    p.on("open", function(){
      if(!mine()) return;
      clearTimeout(timer); fails = 0; status("online");
      if(!announced){ announced = true; o.onReady(code); }
    });
    p.on("connection", function(c){ if(mine()) accept(c); else shut(c); });
    p.on("disconnected", function(){ if(mine()){ status("offline"); later(relink); } });
    p.on("close", function(){ if(mine()){ status("offline"); later(start); } });
    p.on("error", function(e){
      if(!mine()) return;
      if(e.type==="unavailable-id" && !announced && !resumed) code = null;   // somebody else plays under this code
      if(p.destroyed) later(start);
      else if(p.disconnected) later(relink);
    });
    // no answer from the broker at all
    timer = setTimeout(function(){ if(mine() && !p.open) start(); }, OPEN_LIMIT);
  }
  function relink(){   // back to the broker, open data channels stay
    if(!peer || peer.destroyed) return start();
    if(!peer.disconnected) return;
    try{ peer.reconnect(); }catch(e){ return start(); }
    var p = peer;
    timer = setTimeout(function(){
      if(closed || peer!==p || p.open) return;
      try{ p.disconnect(); }catch(e){}
      later(relink);
    }, OPEN_LIMIT);
  }

  function accept(conn){
    if(Object.keys(links).length>=MAX_CONNS) return shut(conn);
    var id = "c"+(++seq), link = links[id] = {conn:conn, seen:Date.now(), open:false};
    conn.on("open", function(){ if(links[id]===link){ link.open = true; link.seen = Date.now(); } });
    conn.on("data", function(raw){
      if(links[id]!==link) return;
      link.seen = Date.now();
      var m = parse(raw, MAX_IN);
      if(!m) return;
      if(m._==="ping") return put(conn, PONG);
      if(m._) return;
      o.onMessage(id, m);
    });
    conn.on("close", function(){ end(id, link); });
    conn.on("error", function(){ if(!conn.open) end(id, link); });
  }
  function end(id, link){
    if(links[id]!==link) return;
    delete links[id]; shut(link.conn);
    if(link.open && !closed) o.onClose(id);
  }
  function beat(){
    var now = Date.now();
    Object.keys(links).forEach(function(id){
      var l = links[id];
      if(now-l.seen>(l.open ? DEAD : OPEN_LIMIT)) end(id, l); else put(l.conn, PING);
    });
  }
  function wake(gap){
    if(closed) return;
    var now = Date.now();   // silence while suspended says nothing about the others: give them time to answer
    if(gap>BEAT*2) Object.keys(links).forEach(function(id){ links[id].seen = Math.max(links[id].seen, now-DEAD+PROBE+BEAT); });
    beat();
    if(gap>10000 && peer && peer.open){ fails = 0; try{ peer.disconnect(); }catch(e){} }   // the broker socket may be a zombie
    else if(peer && !peer.open && fails>1){ fails = 0; later(peer.destroyed ? start : relink); }
  }
  var unwatch = watch(beat, wake);
  start();
  return {
    send:function(id, msg){ return !!links[id] && put(links[id].conn, JSON.stringify(msg)); },
    drop:function(id){ var l = links[id]; if(l){ delete links[id]; setTimeout(function(){ shut(l.conn); }, 300); } },   // let the last message out
    close:function(){
      if(closed) return;
      closed = true; clearTimeout(timer); unwatch();
      Object.keys(links).forEach(function(id){ shut(links[id].conn); }); links = {};
      if(peer) peer.destroy();
      try{ localStorage.removeItem(TOKEN_KEY); }catch(e){}
    }
  };
}

function join(o){
  var target = PREFIX+String(o.code).toUpperCase(), closed = false, everOnline = false;
  var peer = null, conn = null, timer = null, limit = null, probe = null, fails = 0, dials = 0, seen = 0;
  var status = statusOnce(o.onStatus);

  function lost(){ status(everOnline ? "offline" : "connecting"); }
  function retry(wait){
    clearTimeout(timer); clearTimeout(limit); clearTimeout(probe);
    if(conn){ var c = conn; conn = null; shut(c); }
    if(closed) return;
    timer = setTimeout(attempt, wait===undefined ? backoff(fails) : wait); fails++;
  }
  function attempt(){
    if(closed) return;
    clearTimeout(limit);
    limit = setTimeout(function(){ freshPeer(); lost(); retry(); }, OPEN_LIMIT);
    if(peer && peer.open) return dial();
    freshPeer();
    var p = peer = new Peer({debug:0});
    p.on("open", function(){ if(!closed && peer===p && !conn) dial(); });
    p.on("error", function(e){
      if(closed || peer!==p || (conn && conn.open)) return;
      if(e.type==="peer-unavailable"){ status(everOnline ? "offline" : "notfound"); return retry(1500); }
      lost(); retry();
    });
  }
  function freshPeer(){ if(peer){ var old = peer; peer = null; old.destroy(); } }
  function dial(){
    var c = conn = peer.connect(target, {reliable:true, serialization:"raw"});
    if(!c) return retry();
    clearTimeout(limit);
    limit = setTimeout(function(){ lost(); retry(300); }, DIAL[dials++ % DIAL.length]);
    function mine(){ return !closed && conn===c; }
    c.on("open", function(){
      if(!mine()) return;
      clearTimeout(limit); fails = dials = 0; seen = Date.now(); everOnline = true;
      put(c, JSON.stringify(o.hello()));
      status("online");
    });
    c.on("data", function(raw){
      if(!mine()) return;
      seen = Date.now();
      var m = parse(raw);
      if(!m) return;
      if(m._==="ping") return put(c, PONG);
      if(!m._) o.onMessage(m);
    });
    c.on("close", function(){ if(mine()){ lost(); retry(300); } });
    c.on("error", function(){ if(mine() && !c.open){ lost(); retry(); } });
  }
  function beat(){
    if(!conn || !conn.open) return;
    if(Date.now()-seen>DEAD){ lost(); retry(0); } else put(conn, PING);
  }
  function wake(){
    if(closed) return;
    if(conn && conn.open){
      var asked = Date.now(), c = conn;
      if(asked-seen>DEAD-PROBE) seen = asked-DEAD+PROBE+BEAT;
      put(c, PING); clearTimeout(probe);
      probe = setTimeout(function(){ if(conn===c && seen<asked){ lost(); retry(0); } }, PROBE);
    }else if(fails>1){ fails = 0; freshPeer(); retry(0); }
  }
  var unwatch = watch(beat, wake);
  status("connecting");
  attempt();
  return {
    send:function(msg){ return put(conn, JSON.stringify(msg)); },
    close:function(){
      if(closed) return;
      closed = true; clearTimeout(timer); clearTimeout(limit); clearTimeout(probe); unwatch();
      if(conn){ shut(conn); conn = null; }
      freshPeer();
    }
  };
}
globalThis.NET = {host:host, join:join};
})();
