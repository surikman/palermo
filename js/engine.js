// Rules of the game. No DOM and no network: the same engine runs one-phone games and the host's phone.
// The full state S must never leave the host. Other phones only get viewFor(S, playerId).
(function(){
"use strict";
var MIN = 5, MAX = 14;

function random(){
  try{ var a = new Uint32Array(1); globalThis.crypto.getRandomValues(a); return a[0]/4294967296; }
  catch(e){ return Math.random(); }
}
function shuffle(list, rng){
  var a = list.slice();
  for(var i=a.length-1;i>0;i--){ var j = Math.floor(rng()*(i+1)), t = a[i]; a[i] = a[j]; a[j] = t; }
  return a;
}
function autoMafia(n){ return n>=12 ? 3 : n>=8 ? 2 : 1; }
function maxMafia(n){ return Math.max(1, Math.floor((n-1)/3)); }
function mafiaCount(n, wanted){ return wanted ? Math.min(wanted, maxMafia(n)) : autoMafia(n); }

// players: [{id,name,lang}], opts: {mafia (0 = automatic), detective, doctor, reveal, minutes}
function newGame(players, opts, rng){
  rng = rng || random;
  if(players.length<MIN || players.length>MAX) throw new Error("player count");
  var roles = [], i;
  for(i=0;i<mafiaCount(players.length, opts.mafia);i++) roles.push("mafia");
  if(opts.detective) roles.push("detective");
  if(opts.doctor) roles.push("doctor");
  while(roles.length<players.length) roles.push("citizen");
  roles = shuffle(roles, rng);
  var S = {
    v:1, phase:"roles", round:0, step:0, opts:Object.assign({}, opts), winner:null, endsAt:0,
    players:players.map(function(p, i){ return {id:p.id, name:p.name, lang:p.lang, role:roles[i], alive:true}; }),
    first:Math.floor(rng()*players.length), order:[], done:{}, picks:{}, seq:[], votes:{}, guarded:null, last:null, log:[]
  };
  enter(S, "roles");
  return S;
}
function get(S, id){ return S.players.find(function(p){ return p.id===id; }); }
function alive(S){ return S.players.filter(function(p){ return p.alive; }); }
function key(S){ return S.phase+S.step; }   // actions carry it, so a late tap cannot hit the next phase

function enter(S, phase){
  S.phase = phase; S.step++; S.done = {}; S.endsAt = 0;
  if(phase==="night"){ S.round++; S.picks = {}; S.seq = []; }
  if(phase==="vote") S.votes = {};
  // the phone goes around the table, starting with somebody else each time
  var n = S.players.length, from = (S.first+S.step) % n;
  S.order = S.players.map(function(p, i){ return S.players[(from+i)%n]; }).filter(function(p){ return p.alive; }).map(function(p){ return p.id; });
}
function waiting(S){
  return S.phase==="roles" || S.phase==="night" || S.phase==="vote" ?
    S.order.filter(function(id){ return get(S,id).alive && !S.done[id]; }) : [];
}

function allowed(S, me, target){
  var t = get(S, target);
  if(!t || !t.alive || !me.alive) return false;
  if(S.phase==="vote") return target!==me.id;
  if(me.role==="mafia") return t.role!=="mafia";
  if(me.role==="doctor") return target!==S.guarded;   // may protect themselves, but nobody twice in a row
  return target!==me.id;
}

function winner(S){
  var bad = alive(S).filter(function(p){ return p.role==="mafia"; }).length;
  return bad===0 ? "town" : bad>=alive(S).length-bad ? "mafia" : null;
}
function finish(S){
  S.winner = winner(S);
  if(S.winner) enter(S, "over");
  return !!S.winner;
}
// Most votes; `late` breaks a tie (mafia), otherwise a tie means nobody.
function top(targets, late){
  var n = {}, best = 0;
  targets.forEach(function(t){ var k = t===null ? "" : t; n[k] = (n[k]||0)+1; best = Math.max(best, n[k]); });
  var lead = Object.keys(n).filter(function(k){ return n[k]===best; });
  if(!lead.length) return null;
  if(lead.length===1) return lead[0] || null;
  return late ? targets.filter(function(t){ return lead.indexOf(t)>=0; }).pop() : null;
}

function advance(S){   // everybody is done: close the phase
  if(waiting(S).length) return;
  if(S.phase==="roles") enter(S, "night");
  else if(S.phase==="night"){
    var by = function(role){ return S.seq.filter(function(id){ var p = get(S,id); return p.alive && p.role===role; }).map(function(id){ return S.picks[id]; }); };
    var victim = top(by("mafia"), true), guard = by("doctor")[0] || null;
    if(victim && !get(S,victim).alive) victim = null;
    var saved = !!victim && victim===guard;
    S.guarded = guard;
    S.log.push({kind:"night", round:S.round, victim:victim, saved:saved, guard:guard, picks:Object.assign({}, S.picks)});
    S.last = {kind:"night", out:saved ? null : victim};
    if(S.last.out) get(S, victim).alive = false;
    if(!finish(S)) enter(S, "morning");
  }
  else if(S.phase==="vote") verdict(S, top(S.order.filter(function(id){ return id in S.votes; }).map(function(id){ return S.votes[id]; })), Object.assign({}, S.votes));
}
function verdict(S, out, votes){
  S.log.push({kind:"vote", round:S.round, out:out, votes:votes});
  S.last = {kind:"vote", out:out, votes:votes};
  if(out) get(S, out).alive = false;
  if(!finish(S)) enter(S, "verdict");
}

// What a player does. Returns true when something changed.
function act(S, id, a){
  var me = get(S, id);
  if(!me || !me.alive || !a || a.key!==key(S) || S.done[id]) return false;
  if(S.phase==="roles" && a.type==="ready") S.done[id] = true;
  else if(S.phase==="night" && a.type==="pick"){
    if(id in S.picks || !allowed(S, me, a.target)) return false;
    S.picks[id] = a.target; S.seq.push(id);
    return true;
  }
  else if(S.phase==="night" && a.type==="ready"){
    if(!(id in S.picks)) return false;
    S.done[id] = true;
  }
  else if(S.phase==="vote" && a.type==="vote"){
    if(a.target!==null && !allowed(S, me, a.target)) return false;
    S.votes[id] = a.target; S.done[id] = true;
  }
  else return false;
  advance(S);
  return true;
}

// What the owner of the game does: moving on, timer, players who went missing.
function control(S, c, now){
  if(!c || c.key!==key(S)) return false;
  var p = c.id ? get(S, c.id) : null;
  if(c.type==="next" && S.phase==="morning"){ enter(S, "day"); S.endsAt = now+S.opts.minutes*60000; }
  else if(c.type==="next" && S.phase==="verdict") enter(S, "night");
  else if(c.type==="time" && S.phase==="day") S.endsAt = Math.max(now, S.endsAt)+60000;
  else if(c.type==="vote" && S.phase==="day") enter(S, "vote");
  else if(c.type==="out" && S.phase==="day"){   // one phone: people point at each other, the result is typed in
    if(c.target!==null && !(get(S,c.target)||{}).alive) return false;
    verdict(S, c.target, null);
  }
  else if(c.type==="skip" && p && waiting(S).indexOf(p.id)>=0){ S.done[p.id] = true; advance(S); }
  else if(c.type==="leave" && p && p.alive && S.phase!=="over"){
    p.alive = false;
    S.log.push({kind:"left", round:S.round, out:p.id});
    if(!finish(S) && (S.phase==="roles" || S.phase==="night" || S.phase==="vote")) advance(S);
  }
  else return false;
  return true;
}

// Everything one player may know, and nothing more. Without an id: what everybody may see (one phone).
function viewFor(S, id, now){
  var me = get(S, id) || {id:null, role:null, alive:true}, over = S.phase==="over", night = S.phase==="night";
  var ghost = !me.alive, mafia = me.role==="mafia";
  var V = {
    key:key(S), phase:S.phase, round:S.round, winner:S.winner, reveal:S.opts.reveal,
    left:S.phase==="day" ? Math.max(0, S.endsAt-now) : 0,
    me:{id:me.id, role:me.role, alive:me.alive},
    players:S.players.map(function(p){
      var known = over || ghost || p.id===id || (mafia && p.role==="mafia") || (!p.alive && S.opts.reveal);
      return {id:p.id, name:p.name, alive:p.alive, role:known ? p.role : null};
    }),
    last:S.last, waiting:waiting(S).length, total:S.order.length, done:!!S.done[me.id], pick:night && id in S.picks ? S.picks[id] : null,
    checks:[], mates:[], ok:[], log:over ? S.log : null
  };
  if(me.role==="detective"){
    S.log.concat(night ? [{kind:"night", round:S.round, picks:S.picks}] : []).forEach(function(l){
      if(l.kind==="night" && id in l.picks) V.checks.push({round:l.round, id:l.picks[id], mafia:get(S,l.picks[id]).role==="mafia"});
    });
  }
  if(night && mafia) S.seq.forEach(function(p){ if(p!==id && get(S,p).role==="mafia") V.mates.push({id:p, target:S.picks[p]}); });
  if(me.id && me.alive && (night || S.phase==="vote")) V.ok = alive(S).filter(function(p){ return allowed(S, me, p.id); }).map(function(p){ return p.id; });
  return V;
}

globalThis.ENGINE = {MIN:MIN, MAX:MAX, autoMafia:autoMafia, maxMafia:maxMafia, mafiaCount:mafiaCount, newGame:newGame, act:act, control:control, viewFor:viewFor, waiting:waiting, key:key, get:get, alive:alive};
})();
