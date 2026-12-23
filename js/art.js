// All pictures, drawn as inline SVG without any words: the town by night or day and the role emblems.
(function(){
"use strict";
var PAL = {
  night: {far:"#232a5c", walls:["#3a4390","#2f3778","#454fa3","#343d85"], roof:"#1d2350", edge:"#1d2350", dark:"#1a1f48", lit:"#ffd35c", dome:"#5560b8", tree:"#151a3d", door:"#1a1f48"},
  day:   {far:"#e9a06b", walls:["#f7c66b","#ee8d5a","#fbe3b4","#e8705a"], roof:"#a83f2d", edge:"#fff0cf", dark:"#6b2b3a", lit:"#6b2b3a", dome:"#2f8f8a", tree:"#22594a", door:"#6b2b3a"}
};
function rect(x,y,w,h,f){ return '<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="'+f+'"/>'; }
function path(d,f){ return '<path d="'+d+'" fill="'+f+'"/>'; }
function arch(x,y,w,h,f){ var r = w/2; return path("M"+x+" "+(y+h)+"V"+(y+r)+"a"+r+" "+r+" 0 0 1 "+w+" 0V"+(y+h)+"Z", f); }
function cypress(x,base,h,f){ return path("M"+x+" "+(base-h)+"C"+(x+11)+" "+(base-h*.55)+" "+(x+10)+" "+(base-6)+" "+x+" "+base+"C"+(x-10)+" "+(base-6)+" "+(x-11)+" "+(base-h*.55)+" "+x+" "+(base-h)+"Z", f); }
// x, width, top, wall colour, roof (g gable, s shed, f flat), indexes of lit windows
var HOUSES = [
  [-8,46,118,0,"s",[1]], [38,38,98,2,"g",[2]], [76,50,130,3,"f",[0]], [126,36,108,1,"g",[]],
  [236,40,124,3,"g",[1]], [276,48,104,0,"f",[4]], [324,36,128,2,"s",[]], [360,50,110,1,"g",[3]]
];
function house(h, p){
  var x=h[0], w=h[1], y=h[2], out = rect(x,y,w,200-y,p.walls[h[3]]);
  if(h[4]==="g") out += path("M"+(x-4)+" "+(y+1)+"L"+(x+w/2)+" "+(y-15)+"L"+(x+w+4)+" "+(y+1)+"Z", p.roof);
  if(h[4]==="s") out += path("M"+(x-3)+" "+(y+1)+"V"+(y-5)+"L"+(x+w+3)+" "+(y-13)+"V"+(y+1)+"Z", p.roof);
  if(h[4]==="f") out += rect(x-3,y-5,w+6,6,p.roof);
  var cols = w>44 ? 3 : 2, gap = w/cols, n = 0;
  for(var row=y+12; row<172; row+=25) for(var c=0;c<cols;c++,n++)
    out += arch(+(x+gap*(c+.5)-4).toFixed(1), row, 8, 13, h[5].indexOf(n)>=0 ? p.lit : p.dark);
  return out;
}
function church(p){
  var w = p.walls[2], s = p.walls[0];
  return rect(180,70,58,130,w) +                                             // nave
    rect(188,56,42,16,s) + path("M186 57a23 25 0 0 1 46 0Z",p.dome) +       // drum and dome
    rect(206.5,20,5,14,p.dome) + rect(202,24,14,4,p.dome) +
    [192,205,218].map(function(x){ return arch(x,60,7,11,p.dark); }).join("") +
    rect(176,70,66,6,p.roof) + '<circle cx="209" cy="98" r="10" fill="'+p.lit+'"/>' + rect(207.5,88,3,20,w) + rect(199,96.5,20,3,w) +
    arch(196,126,26,74,p.door) +
    rect(156,48,26,152,s) + path("M152 49L169 24L186 49Z",p.roof) +         // bell tower
    arch(162,58,14,24,p.dark) + '<path d="M164 78q1-12 5-12t5 12z" fill="'+p.lit+'"/>' + rect(154,88,30,4,p.roof) +
    arch(165,104,8,14,p.dark) + arch(165,130,8,14,p.dark);
}
globalThis.ART = {
  scene: function(kind){
    var night = kind!=="day", p = night ? PAL.night : PAL.day;
    var sky = night
      ? '<circle cx="312" cy="44" r="27" fill="#fff3cf"/><g fill="#ecd9a2"><circle cx="303" cy="37" r="6"/><circle cx="321" cy="52" r="4.5"/><circle cx="318" cy="31" r="3"/></g>' +
        '<g fill="#fff3cf">' + [[36,34,1.8],[82,58,1.3],[118,22,2],[252,22,1.4],[268,66,1.7],[372,26,1.8],[356,76,1.2],[58,14,1.2]].map(function(s){ return '<circle cx="'+s[0]+'" cy="'+s[1]+'" r="'+s[2]+'"/>'; }).join("") + '</g>'
      : '<circle cx="304" cy="56" r="42" fill="#ffd23f"/>';
    var far = path("M0 120L22 104H52V112H74V92H108V110H136V96H160V200H0Z M236 200V92H262V104H300V84H334V106H368V94H400V200Z", p.far);
    return '<svg class="scene scene-'+(night?"night":"day")+'" viewBox="0 0 400 200" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false">' +
      sky + far + church(p) + HOUSES.map(function(h){ return house(h,p); }).join("") +
      cypress(150,194,66,p.tree) + cypress(246,194,52,p.tree) + cypress(350,194,58,p.tree) +
      '<path d="M0 188Q60 180 128 186T262 184T400 187V201H0Z" fill="var(--ground,#14172e)"/></svg>';
  },
  role: function(role){
    var two = "var(--emblem-2,#fff)", g = {
      // hat over a shaded face, turned-up collar
      mafia: '<path d="M38 56h44v14a22 24 0 0 1-44 0z" fill="'+two+'"/><path d="M38 54h44v13H38z"/>' +
        '<path d="M14 112c2-20 14-26 28-29l18 17 18-17c14 3 26 9 28 29z"/>' +
        '<path d="M34 42l5-24c2-9 12-9 21-4 9-5 19-5 21 4l5 24z"/><path d="M33.500 36h53l1.500 8h-56z" fill="'+two+'"/><path d="M10 45c14 5 86 5 100 0 2 11-20 16-50 16S8 56 10 45z"/>',
      detective: '<path d="M72 79l11-11 27 27a7.800 7.800 0 0 1-11 11z"/><circle cx="49" cy="48" r="39"/><circle cx="49" cy="48" r="26" fill="'+two+'"/>' +
        '<path d="M32 48a17 17 0 0 1 17-17" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round"/>',
      doctor: '<path d="M40 34V24a10 10 0 0 1 10-10h20a10 10 0 0 1 10 10v10" fill="none" stroke="currentColor" stroke-width="9"/>' +
        '<rect x="10" y="32" width="100" height="74" rx="13"/><path d="M52 46h16v15h15v16H68v15H52V77H37V61h15z" fill="'+two+'"/>',
      citizen: '<path d="M12 112c0-27 17-38 48-38s48 11 48 38z"/><path d="M45 74l15 19 15-19z" fill="'+two+'"/>' +
        '<circle cx="60" cy="43" r="27"/><path d="M42 42a18 20 0 0 0 36 0c-14 0-22-4-26-10-2 5-5 8-10 10z" fill="'+two+'"/>'
    };
    return '<svg class="emblem" viewBox="0 0 120 120" fill="currentColor" aria-hidden="true" focusable="false">'+(g[role]||g.citizen)+'</svg>';
  }
};
})();
