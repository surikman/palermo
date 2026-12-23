// Sound, vibration and the wake lock.
(function(){
"use strict";
var SOUND = globalThis.SOUND = {enabled:true, unlock:unlock, play:play, buzz:buzz, awake:awake};
// iPhone, mainly as a Home Screen app: "playback" makes sound work in silent mode too, and an audio context
// that was in the background may stay silent for good, so the next tap replaces it with a new one.
var audio = null, stale = false;
function unlock(){
  if(!SOUND.enabled) return;
  unlockPlayer();
  try{
    if(navigator.audioSession) navigator.audioSession.type = "playback";
    var AC = window.AudioContext || window.webkitAudioContext;
    if(!AC) return;
    if(audio && (stale || audio.state==="closed")){ var old = audio; audio = null; if(old.state!=="closed") old.close().catch(function(){}); }
    stale = false;
    if(!audio){
      audio = new AC();
      var src = audio.createBufferSource(); src.buffer = audio.createBuffer(1,1,22050); src.connect(audio.destination); src.start(0);
    }
    if(audio.state!=="running"){
      var ctx = audio;
      ctx.resume().catch(function(){});
      setTimeout(function(){ if(audio===ctx && ctx.state!=="running") stale = true; }, 700);
    }
  }catch(e){}
}
document.addEventListener("visibilitychange", function(){
  if(document.visibilityState!=="visible"){ stale = !!audio; playerReady = false; }
  else if(audio && audio.state!=="running") audio.resume().catch(function(){});
});
document.addEventListener("touchend", unlock, true);
document.addEventListener("pointerup", unlock, true);   // after a reload any tap unlocks sound again
document.addEventListener("click", unlock, true);
// Notes: [frequency, start in s, length in s, wave, volume]
function playNotes(notes){
  if(!SOUND.enabled || !audio) return;
  if(audio.state!=="running"){   // still waking up: play as soon as it runs, but not if that takes too long
    var ctx = audio, asked = Date.now();
    ctx.resume().then(function(){ if(audio===ctx && ctx.state==="running" && Date.now()-asked<600) playNotes(notes); }).catch(function(){});
    return;
  }
  notes.forEach(function(n){
    var t = audio.currentTime + n[1], o = audio.createOscillator(), g = audio.createGain();
    o.type = n[3]||"square"; o.frequency.value = n[0];
    g.gain.setValueAtTime(n[4]||0.15, t); g.gain.exponentialRampToValueAtTime(0.001, t+n[2]);
    o.connect(g); g.connect(audio.destination); o.start(t); o.stop(t+n[2]);
  });
}

// Web Audio stays silent in the iPhone Home Screen app, so there the same notes are rendered
// to a WAV file and played by an ordinary audio element.
function isIOS(){ return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform==="MacIntel" && navigator.maxTouchPoints>1); }
function isInstalled(){ return navigator.standalone===true || matchMedia("(display-mode: standalone)").matches; }
var player = isIOS() && isInstalled() ? new Audio() : null, playerReady = false, wavs = {};
function wav(notes){
  var rate = 22050, len = notes.reduce(function(m,n){ return Math.max(m, n[1]+n[2]); }, 0) + 0.05, count = Math.ceil(len*rate);
  var v = new DataView(new ArrayBuffer(44+count*2)), text = function(at, t){ for(var i=0;i<t.length;i++) v.setUint8(at+i, t.charCodeAt(i)); };
  text(0,"RIFF"); v.setUint32(4,36+count*2,true); text(8,"WAVEfmt "); v.setUint32(16,16,true); v.setUint16(20,1,true); v.setUint16(22,1,true);
  v.setUint32(24,rate,true); v.setUint32(28,rate*2,true); v.setUint16(32,2,true); v.setUint16(34,16,true); text(36,"data"); v.setUint32(40,count*2,true);
  var mix = new Float32Array(count);
  notes.forEach(function(n){
    var vol = n[4]||0.15, from = Math.floor(n[1]*rate), size = Math.floor(n[2]*rate);
    for(var i=0;i<size;i++){
      var phase = (n[0]*i/rate)%1, wave = n[3]==="sawtooth" ? 2*phase-1 : n[3]==="triangle" ? 1-4*Math.abs(phase-0.5) : phase<0.5 ? 1 : -1;
      mix[from+i] += wave*vol*Math.pow(0.001/vol, i/size);
    }
  });
  for(var i=0;i<count;i++) v.setInt16(44+i*2, Math.max(-1,Math.min(1,mix[i]))*32767, true);
  var bytes = new Uint8Array(v.buffer), bin = "";
  for(i=0;i<bytes.length;i++) bin += String.fromCharCode(bytes[i]);
  return "data:audio/wav;base64," + btoa(bin);
}
function unlockPlayer(){   // the first play() must happen inside a tap
  if(!player || playerReady || !player.paused) return;
  player.src = wavs.silent = wavs.silent || wav([[440,0,.05,"square",.0011]]);
  player.play().then(function(){ playerReady = true; }).catch(function(){});
}
function play(id){
  if(!SOUND.enabled) return;
  if(!NOTES[id]) return;
  if(!player){ playNotes(NOTES[id]); return; }
  player.src = wavs[id] = wavs[id] || wav(NOTES[id]);
  player.play().then(function(){ playerReady = true; }).catch(function(e){ if(e.name!=="AbortError"){ playerReady = false; playNotes(NOTES[id]); } });
}
var NOTES = {
  night:   [[220,0,.7,"sawtooth",.2],[208,.45,.7,"sawtooth",.2],[147,.9,1.3,"sawtooth",.24],[156,.9,1.3,"sawtooth",.1]],
  morning: [[523,0,.3,"triangle",.4],[659,.14,.3,"triangle",.4],[784,.28,.3,"triangle",.4],[1047,.42,.7,"triangle",.4]],
  tick:    [[1175,0,.07,"square",.18]],
  end:     [[220,0,.35,"sawtooth",.3],[165,.3,.35,"sawtooth",.3],[110,.6,.7,"sawtooth",.3]],
  vote:    [[392,0,.14,"square",.16],[392,.2,.14,"square",.16],[587,.4,.35,"square",.16]],
  win:     [523,523,523,659,784,659,784,1047].map(function(f,i){ return [f, i*.14, i===7 ? .7 : .16, "square", .18]; }),
  lose:    [[392,0,.3,"sawtooth",.2],[370,.28,.3,"sawtooth",.2],[349,.56,.3,"sawtooth",.2],[330,.84,.9,"sawtooth",.2]]
};
function buzz(p){ try{ if(navigator.vibrate) navigator.vibrate(p); }catch(e){} }

// The browser drops the wake lock whenever the page is hidden, so it is requested again on return.
var wake = null, wakeWanted = false;
function awake(on){
  wakeWanted = !!on;
  if(!wakeWanted){ if(wake){ wake.release().catch(function(){}); wake = null; } return; }
  if(wake || !("wakeLock" in navigator) || document.visibilityState!=="visible") return;
  navigator.wakeLock.request("screen").then(function(l){
    if(!wakeWanted || wake){ l.release().catch(function(){}); return; }
    wake = l; l.addEventListener("release", function(){ if(wake===l) wake = null; });
  }).catch(function(){});
}
document.addEventListener("visibilitychange", function(){ if(wakeWanted && document.visibilityState==="visible") awake(true); });
})();
