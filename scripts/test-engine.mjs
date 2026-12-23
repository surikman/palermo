// Rules test: fixed situations, then thousands of random games. Run: node scripts/test-engine.mjs
import assert from "node:assert/strict";
import "../js/engine.js";
const E = globalThis.ENGINE, NOW = 1000;
const opts = {mafia:0, detective:true, doctor:true, reveal:true, minutes:3};
const people = n => Array.from({length:n}, (_, i) => ({id:"p"+i, name:"P"+i, lang:"en"}));
const A = (S, id, type, target) => E.act(S, id, {key:E.key(S), type, target});
const C = (S, type, more) => E.control(S, {key:E.key(S), type, ...more}, NOW);
const role = (S, r) => S.players.filter(p => p.role===r).map(p => p.id);
const ready = S => E.waiting(S).forEach(id => A(S, id, "ready"));
const night = (S, plan) => { E.waiting(S).forEach(id => {
  const v = E.viewFor(S, id, NOW); const want = plan(v.me.role, id);
  assert(A(S, id, "pick", v.ok.includes(want) ? want : v.ok[0])); });
  ready(S); };

for(const [n, m] of [[5,1],[7,1],[8,2],[11,2],[12,3],[14,3]]) assert.equal(role(E.newGame(people(n), opts), "mafia").length, m);
assert.throws(() => E.newGame(people(4), opts));

{ // a protected victim survives, and the doctor cannot repeat the choice
  const S = E.newGame(people(8), opts); ready(S); assert.equal(S.phase, "night");
  const c = role(S, "citizen")[0], d = role(S, "doctor")[0], det = role(S, "detective")[0], m = role(S, "mafia");
  assert(!A(S, m[0], "pick", m[1]), "mafia cannot pick mafia");
  assert(!A(S, c, "ready"), "no ready without a pick");
  assert(!E.act(S, c, {key:"roles1", type:"pick", target:d}), "late action is ignored");
  night(S, r => r==="detective" ? m[0] : c);
  assert.equal(S.phase, "morning"); assert.equal(S.last.out, null); assert(S.log[0].saved);
  assert.deepEqual(E.viewFor(S, det, NOW).checks, [{round:1, id:m[0], mafia:true}]);
  C(S, "next"); assert.equal(E.viewFor(S, c, NOW).left, 180000); C(S, "vote");
  assert(!A(S, c, "vote", c), "nobody votes for themselves");
  A(S, c, "vote", m[0]); A(S, m[0], "vote", c);
  E.waiting(S).forEach((id, i) => A(S, id, "vote", i%2 ? m[0] : c));
  assert.equal(S.phase, "verdict"); assert.equal(S.last.out, null, "tie: nobody");
  C(S, "next");
  assert(!E.viewFor(S, d, NOW).ok.includes(c));
  night(S, () => c);
  assert.equal(S.last.out, c);
}
{ // a view never leaks roles; ghosts see everything
  const S = E.newGame(people(9), {...opts, reveal:false}); ready(S);
  for(const p of S.players){
    const known = E.viewFor(S, p.id, NOW).players.filter(x => x.role).map(x => x.id).sort();
    assert.deepEqual(known, p.role==="mafia" ? role(S, "mafia").sort() : [p.id]);
  }
  const c = role(S, "citizen")[0], other = role(S, "citizen")[1];
  assert.deepEqual(E.viewFor(S, c, NOW).mates, []);
  assert(E.viewFor(S, null, NOW).players.every(p => !p.role), "the shared screen knows no roles");
  night(S, (r, id) => r==="mafia" ? c : r==="doctor" ? id : null);
  assert.equal(E.viewFor(S, other, NOW).players.find(p => p.id===c).role, null);
  assert(E.viewFor(S, c, NOW).players.every(p => p.role));
  assert.equal(E.viewFor(S, other, NOW).log, null);
}
{ // missing players: skipped mafia kills nobody, a leaving player cannot block the phase
  const S = E.newGame(people(8), opts); ready(S);
  role(S, "mafia").forEach(id => assert(C(S, "skip", {id})));
  E.waiting(S).slice(1).forEach(id => { A(S, id, "pick", E.viewFor(S, id, NOW).ok[0]); A(S, id, "ready"); });
  assert(C(S, "leave", {id:E.waiting(S)[0]}));
  assert.equal(S.phase, "morning"); assert.equal(S.last.out, null);
  role(S, "mafia").forEach(id => C(S, "leave", {id}));
  assert.equal(S.winner, "town");
}

const pick = a => a[Math.floor(Math.random()*a.length)];
console.log("players  mafia  town wins (random play)  avg nights");
for(let n=E.MIN; n<=E.MAX; n++){
  let town = 0, nights = 0; const N = 2000;
  for(let g=0; g<N; g++){
    let S = E.newGame(people(n), opts), guard = 0;
    while(S.phase!=="over"){
      assert(++guard<200, "endless game");
      S = JSON.parse(JSON.stringify(S));   // the state survives saving
      if(S.phase==="roles") ready(S);
      else if(S.phase==="night") E.waiting(S).slice().forEach(id => { A(S, id, "pick", pick(E.viewFor(S, id, NOW).ok)); A(S, id, "ready"); });
      else if(S.phase==="day"){ if(g%2) C(S, "vote"); else C(S, "out", {target:pick(E.alive(S)).id}); }
      else if(S.phase==="vote") E.waiting(S).slice().forEach(id => A(S, id, "vote", pick([null, ...E.viewFor(S, id, NOW).ok])));
      else assert(C(S, "next"));
    }
    town += S.winner==="town"; nights += S.round;
  }
  console.log(String(n).padStart(7), String(E.autoMafia(n)).padStart(6), (100*town/N).toFixed(0).padStart(10)+"%", (nights/N).toFixed(1).padStart(24));
}
console.log("OK");
