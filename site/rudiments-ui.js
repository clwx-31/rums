/* Drum Rudiments section: library, Start Here path, lessons and the shared rudiment player. */
(function(){
'use strict';
var FS=window.FirstSticks,C=window.RudCore,DATA=window.RUDIMENTS;
if(!FS||!C||!DATA) return;
var $=function(id){return document.getElementById(id)};
var LIST=DATA.list,BY={},FAM={},SH=DATA.startHere.map(function(s){return s.id});
DATA.families.forEach(function(f){FAM[f.id]=f});
LIST.forEach(function(r){BY[r.id]=r;r.P=C.parse(r.p)});
var vb=$('view-basics'),vr=$('view-rud');
var reduced=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
var HAND={R:'right hand',L:'left hand',F:'right foot'};
function esc(s){return String(s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
function clamp(x,a,b){return Math.max(a,Math.min(b,x))}
function cap(s){return s.charAt(0).toUpperCase()+s.slice(1)}
function spaced(st,marks){return st.map(function(s){return (s.lvl==='grace'?s.h.toLowerCase():s.h)+(marks&&s.lvl==='accent'?'>':'')}).join(' ')}

/* ---------- progress, saved per device ---------- */
var KEY='first-sticks-rudiments',store={done:{},lead:'R'};
try{
  var sv=JSON.parse(localStorage.getItem(KEY)||'null');
  if(sv&&typeof sv==='object'){if(sv.done&&typeof sv.done==='object') store.done=sv.done;if(sv.lead==='L') store.lead='L'}
}catch(e){}
function save(){try{localStorage.setItem(KEY,JSON.stringify(store))}catch(e){}}
function doneCount(){return LIST.filter(function(r){return store.done[r.id]}).length}

/* ---------- sounds: synthesised pad and kit ---------- */
var NBUF=null;
function nbuf(c){
  if(!NBUF||NBUF.sampleRate!==c.sampleRate){
    NBUF=c.createBuffer(1,c.sampleRate,c.sampleRate);
    var d=NBUF.getChannelData(0);for(var i=0;i<d.length;i++) d[i]=Math.random()*2-1;
  }
  return NBUF;
}
function dest(c,bus,pan){
  if(pan&&c.createStereoPanner){var p=c.createStereoPanner();p.pan.value=pan;p.connect(bus);return p}
  return bus;
}
function tone(c,bus,t,f,dur,vol,type,pan,fEnd){
  var o=c.createOscillator(),g=c.createGain();
  o.type=type||'sine';o.frequency.setValueAtTime(f,t);
  if(fEnd) o.frequency.exponentialRampToValueAtTime(fEnd,t+dur);
  g.gain.setValueAtTime(Math.max(vol,0.001),t);g.gain.exponentialRampToValueAtTime(0.0008,t+dur);
  o.connect(g);g.connect(dest(c,bus,pan));o.start(t);o.stop(t+dur+0.02);
}
function noise(c,bus,t,dur,vol,hp,pan,lp){
  var s=c.createBufferSource(),g=c.createGain(),f=c.createBiquadFilter(),node=f;
  s.buffer=nbuf(c);f.type='highpass';f.frequency.value=hp;s.connect(f);
  if(lp){var l=c.createBiquadFilter();l.type='lowpass';l.frequency.value=lp;f.connect(l);node=l}
  g.gain.setValueAtTime(Math.max(vol,0.001),t);g.gain.exponentialRampToValueAtTime(0.0008,t+dur);
  node.connect(g);g.connect(dest(c,bus,pan));s.start(t,Math.random()*0.5);s.stop(t+dur+0.02);
}
var PAN={L:-0.45,R:0.45};
var SND={
  click:function(c,bus,t,acc){tone(c,bus,t,acc?1760:1320,0.035,acc?0.2:0.12,'square',0)},
  /* Accent, tap and grace differ in level, length and brightness so they are easy to tell apart. */
  pad:function(c,bus,t,h,lvl,second){
    var pan=PAN[h]||0;
    if(lvl==='grace'){tone(c,bus,t,620,0.028,0.09,'triangle',pan,420);noise(c,bus,t,0.012,0.03,1800,pan,4500);return}
    if(lvl==='accent'){tone(c,bus,t,1000,0.075,0.8,'triangle',pan,560);noise(c,bus,t,0.04,0.34,1700,pan);return}
    tone(c,bus,t,860,0.045,second?0.24:0.28,'triangle',pan,520);noise(c,bus,t,0.02,0.09,2600,pan);
  },
  buzz:function(c,bus,t,h,lvl,dur){
    var pan=PAN[h]||0,step=0.024,n=clamp(Math.floor(Math.min(dur,0.4)/step),3,14),v=lvl==='accent'?0.5:0.26;
    for(var i=0;i<n;i++){
      var k=Math.pow(0.87,i);
      tone(c,bus,t+i*step,880-i*10,0.03,v*k,'triangle',pan,520);noise(c,bus,t+i*step,0.016,v*0.45*k,2400,pan);
    }
  },
  kit:function(c,bus,t,v,lvl){
    var g=lvl==='accent'?1:lvl==='grace'?0.22:0.45,m=Math.max(g,0.6);
    var pan={hh:-0.3,rd:0.4,ft:0.35,t1:-0.1,t2:0.1}[v]||0;
    switch(v){
      case 'sn':noise(c,bus,t,0.18,0.5*g,1400,pan);tone(c,bus,t,200,0.1,0.35*g,'triangle',pan,140);break;
      case 'hh':noise(c,bus,t,lvl==='accent'?0.09:0.05,0.24*m,7000,pan);break;
      case 'rd':noise(c,bus,t,0.45,0.13*m,6000,pan);tone(c,bus,t,3300,0.4,0.045*m,'triangle',pan);break;
      case 'cr':noise(c,bus,t,1.3,0.35,3800,pan);break;
      case 'k':tone(c,bus,t,150,0.28,0.9,'sine',0,45);break;
      case 't1':tone(c,bus,t,220,0.32,0.75*g,'sine',pan,132);noise(c,bus,t,0.03,0.12*g,1200,pan);break;
      case 't2':tone(c,bus,t,165,0.34,0.75*g,'sine',pan,100);noise(c,bus,t,0.03,0.12*g,1000,pan);break;
      case 'ft':tone(c,bus,t,105,0.4,0.8*g,'sine',pan,64);noise(c,bus,t,0.03,0.12*g,900,pan);break;
    }
  }
};

/* ---------- the one playback engine every rudiment tool uses ---------- */
/* Counters read by tests/browser.mjs. */
var dbg=window.RudDebug={plays:0,fired:0,late:0,audible:0,maxAudible:0,passes:0,skipped:0,lv:{},log:[],
  state:function(){return L?{id:L.r.id,mode:L.mode,playing:!!L.play,resume:L.resume,bpm:L.bpm}:null}};
var cur=null;
function stopAll(){if(cur) cur.stop(false)}
function play(o){
  var c=FS.audio();if(!c) return null;
  stopAll();
  var bus=c.createGain();bus.connect(c.destination);
  var sch=new C.Scheduler({track:o.track,spb:o.spb,t0:c.currentTime+0.25,look:0.3,program:o.program});
  var q=[],alive=true,timer=null,raf=0,h;
  dbg.plays++;dbg.audible++;dbg.maxAudible=Math.max(dbg.maxAudible,dbg.audible);
  function later(t,f){var i=q.length;q.push(null);while(i>0&&q[i-1].t>t){q[i]=q[i-1];i--}q[i]={t:t,f:f}}
  function fire(e,t,spb){
    var now=c.currentTime;
    dbg.fired++;if(t<now) dbg.late++;
    dbg.log.push({k:e.kind,abs:e.abs,t:t,spb:spb,now:now});if(dbg.log.length>400) dbg.log.shift();
    if(e.kind==='count'){SND.click(c,bus,t,e.n===0);later(t,function(){o.onCount&&o.onCount(e.n)})}
    else if(e.kind==='pass') later(t,function(){dbg.passes++;o.onPass&&o.onPass(e.pass,Math.round(60/spb))});
    else if(e.kind==='end') later(t,function(){stop(true)});
    else if(e.ev.click){if(!o.metro||o.metro()) SND.click(c,bus,t,e.ev.acc)}
    else{var ev=e.ev,tt=o.sound(ev,t,bus,spb,c);later(tt==null?t:tt,function(){o.vis&&o.vis(ev,e.pass)})}
  }
  function tick(){if(alive&&!sch.pump(c.currentTime,fire)&&timer){clearInterval(timer);timer=null}}
  function frame(){
    if(!alive) return;
    var now=c.currentTime;
    while(q.length&&q[0].t<=now){q.shift().f();if(!alive) return}
    raf=requestAnimationFrame(frame);
  }
  function stop(done){
    if(!alive) return;
    alive=false;
    if(timer) clearInterval(timer);
    cancelAnimationFrame(raf);q.length=0;
    var now=c.currentTime;
    try{bus.gain.cancelScheduledValues(now);bus.gain.setValueAtTime(bus.gain.value,now);bus.gain.linearRampToValueAtTime(0,now+0.015)}catch(e){}
    setTimeout(function(){try{bus.disconnect()}catch(e){}},150);
    dbg.audible--;
    if(cur===h) cur=null;
    FS.release(stop);
    if(o.onStop) o.onStop(!!done);
  }
  h={stop:stop,setBpm:function(b){if(alive) sch.setSpb(60/b,c.currentTime)}};
  cur=h;FS.claim(stop);
  timer=setInterval(tick,25);tick();
  raf=requestAnimationFrame(frame);
  return h;
}
function sortEv(evs){return evs.sort(function(a,b){return a.b-b.b||(b.click?1:0)-(a.click?1:0)||b.g-a.g})}
function clicks(b0,b1,unit){
  var out=[],x=Math.ceil(b0/unit-1e-9)*unit;
  for(;x<b1-1e-9;x=C.rnd(x+unit)) out.push({b:C.rnd(x-b0),click:true,acc:x<1e-9,g:9});
  if(!out.length||out[0].b>1e-9) out.unshift({b:0,click:true,acc:false,g:9});
  return out;
}

/* ---------- shared bits of markup ---------- */
function segField(id,label,opts,val){
  return '<div class="field"><span class="lab" id="'+id+'-l">'+label+'</span><div class="seg" id="'+id+'" role="group" aria-labelledby="'+id+'-l">'+
    opts.map(function(o){return '<button type="button" data-v="'+o[0]+'" aria-pressed="'+(o[0]===val)+'">'+o[1]+'</button>'}).join('')+'</div></div>';
}
function bpmField(id,v,label){
  return '<div class="field"><label class="lab" for="'+id+'">'+(label||'Tempo')+': <output id="'+id+'-o">'+v+'</output> bpm</label><div class="bpmrow">'+
    '<button type="button" class="tbtn sq" data-d="-5" data-for="'+id+'" aria-label="5 bpm slower">−5</button>'+
    '<input type="range" id="'+id+'" min="30" max="160" value="'+v+'">'+
    '<button type="button" class="tbtn sq" data-d="5" data-for="'+id+'" aria-label="5 bpm faster">+5</button></div></div>';
}
function bindSeg(id,fn){
  var el=$(id);if(!el) return;
  el.addEventListener('click',function(e){
    var b=e.target.closest('button[data-v]');if(!b) return;
    el.querySelectorAll('button').forEach(function(x){x.setAttribute('aria-pressed',String(x===b))});
    fn(b.dataset.v);
  });
}
function setSeg(id,v){var el=$(id);if(el) el.querySelectorAll('button').forEach(function(x){x.setAttribute('aria-pressed',String(x.dataset.v===v))})}
function bindBpm(id,get,set){
  var inp=$(id),out=$(id+'-o');
  function apply(v){v=clamp(Math.round(v),30,160);inp.value=v;out.textContent=v;set(v)}
  inp.addEventListener('input',function(){apply(+inp.value)});
  vr.querySelectorAll('[data-for="'+id+'"]').forEach(function(b){b.addEventListener('click',function(){apply(get()+(+b.dataset.d))})});
  return apply;
}
function stickHTML(r){
  return C.strokes(r.P).map(function(s){return '<span class="'+(s.lvl==='grace'?'g ':'')+'h'+s.h+'">'+(s.lvl==='grace'?s.h.toLowerCase():s.h)+'</span>'}).join('');
}
var KEYICON={
  acc:'<svg viewBox="0 0 24 16" aria-hidden="true"><path d="M5 3L19 8L5 13" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
  flam:'<svg viewBox="0 0 24 24" aria-hidden="true"><ellipse cx="8" cy="19" rx="3.5" ry="2.5" fill="currentColor" transform="rotate(-20 8 19)"/><path d="M11 18V5c1 3 5 4 4 8M7 11l9-5" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>',
  drag:'<svg viewBox="0 0 24 24" aria-hidden="true"><ellipse cx="6" cy="19" rx="3.2" ry="2.3" fill="currentColor" transform="rotate(-20 6 19)"/><ellipse cx="15" cy="19" rx="3.2" ry="2.3" fill="currentColor" transform="rotate(-20 15 19)"/><path d="M9 18V5M18 18V5" stroke="currentColor" stroke-width="1.5"/><path d="M9 5h9M9 9h9" stroke="currentColor" stroke-width="2"/></svg>',
  roll:'<svg viewBox="0 0 24 24" aria-hidden="true"><ellipse cx="9" cy="19" rx="4.5" ry="3.2" fill="currentColor" transform="rotate(-20 9 19)"/><path d="M13 18V2" stroke="currentColor" stroke-width="1.5"/><path d="M8 11l10-4M8 7l10-4" stroke="currentColor" stroke-width="2.2"/></svg>',
  tie:'<svg viewBox="0 0 24 16" aria-hidden="true"><path d="M3 5q9 10 18 0" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>'
};

/* ---------- library ---------- */
var libQuery='';
function libraryHTML(){
  var n=doneCount(),h='';
  h+='<nav class="crumbs" aria-label="Breadcrumb"><a href="#top">First Sticks</a><span aria-hidden="true">/</span><span>Drum Rudiments</span></nav>';
  h+='<header class="lhead"><span class="eyebrow">The 40 PAS International Drum Rudiments</span>';
  h+='<h1 class="lname big" id="rl-title" tabindex="-1">Drum Rudiments</h1>';
  h+='<p class="lede">Rudiments are the standard sticking patterns drummers practise, the way pianists practise scales. Every lesson works on a practice pad: pick one, hear it slowly, see which hand plays each note, then play along.</p>';
  h+='<div class="prog"><div class="pbar" aria-hidden="true"><span style="width:'+(n/LIST.length*100).toFixed(1)+'%"></span></div><span>'+n+' of '+LIST.length+' practiced</span></div></header>';
  h+='<section class="lstep" aria-labelledby="h-start"><h2 class="sh" id="h-start">Start here</h2><p>Five lessons, each adding one new skill. The whole library below is open as well, so you can jump in anywhere.</p><ol class="path">';
  DATA.startHere.forEach(function(s,i){
    var r=BY[s.id],d=!!store.done[r.id];
    h+='<li><a class="pcard'+(d?' done':'')+'" href="#r-'+r.id+'"><span class="eyebrow">Step '+(i+1)+' · PAS #'+r.n+'</span><b>'+esc(r.name)+'</b><span class="stk">'+stickHTML(r)+'</span><span>Adds: '+esc(s.adds)+'</span><span class="st">'+(d?'✓ Practiced':'Not practiced yet')+'</span></a></li>';
  });
  h+='</ol></section>';
  h+='<section class="lstep" aria-labelledby="h-lib"><h2 class="sh" id="h-lib">All 40 rudiments</h2>';
  h+='<div class="search"><label class="lab2" for="rb-q">Search by name, nickname or number</label><input type="search" id="rb-q" autocomplete="off" spellcheck="false" placeholder="Try “7 stroke roll”, “flammed mill” or “ratamacue”"><p class="note" id="rb-n" aria-live="polite"></p></div>';
  h+='<div id="rb-lib">';
  DATA.families.forEach(function(f){
    var rs=LIST.filter(function(r){return r.fam===f.id});
    h+='<section class="fam" data-fam="'+f.id+'" aria-labelledby="fam-'+f.id+'"><h3 id="fam-'+f.id+'">'+esc(f.name)+' <span class="fc">'+rs.length+'</span></h3><p class="note">'+esc(f.blurb)+' ('+esc(f.pas)+')</p><ul class="rlist">';
    rs.forEach(function(r){
      h+='<li data-id="'+r.id+'"><a class="ritem" href="#r-'+r.id+'"><span class="rn">#'+r.n+'</span><span class="rt"><b>'+esc(r.name)+'</b>'+
        (r.aka.length?'<small>'+esc(r.aka.join(' · '))+'</small>':'')+'<span class="stk">'+stickHTML(r)+'</span></span>'+
        '<span class="rd">'+(store.done[r.id]?'<span aria-hidden="true">✓</span><span class="sr">Practiced</span>':'')+'</span></a></li>';
    });
    h+='</ul></section>';
  });
  h+='</div><p class="note" id="rb-none" hidden>No rudiment matches that. Try a number such as “17”, or a nickname such as “buzz roll”.</p></section>';
  return h;
}
function bindLibrary(){
  var q=$('rb-q');
  q.value=libQuery;
  q.addEventListener('input',function(){libQuery=q.value;filter()});
  q.addEventListener('keydown',function(e){
    if(e.key!=='Enter') return;
    var res=C.search(LIST,q.value);
    if(q.value.trim()&&res.length){e.preventDefault();location.hash='r-'+res[0].id}
  });
  filter();
}
function filter(){
  var v=libQuery.trim(),res=C.search(LIST,v),ids={},any=false;
  res.forEach(function(r){ids[r.id]=1});
  vr.querySelectorAll('.rlist li').forEach(function(li){var on=!v||!!ids[li.dataset.id];li.hidden=!on;if(on) any=true});
  vr.querySelectorAll('.fam').forEach(function(f){f.hidden=!f.querySelector('li:not([hidden])')});
  var n=$('rb-n');
  if(!v) n.textContent='';
  else if(res.length) n.innerHTML=res.length+(res.length===1?' match. ':' matches. ')+'Best match: <a href="#r-'+res[0].id+'">'+esc(res[0].name)+'</a> (press Enter to open it).';
  else n.textContent='';
  $('rb-none').hidden=any;
}

/* ---------- lesson ---------- */
var L=null;
function unitOf(r){return r.m==='c'?1.5:1}
function derive(){
  var r=L.r;
  L.p=L.lead==='R'?r.P:C.mirror(r.P);
  L.st=C.strokes(L.p);
  L.cnt=C.countLabels(L.st,r.m==='c',L.p.len);
  L.accIdx={};
  L.st.filter(function(s){return s.lvl==='accent'}).forEach(function(s,i){L.accIdx[s.k]=i});
}
function famToolHTML(r){
  if(r.fam==='roll') return '<div class="tool famtool"><h3>Open, closed, open</h3>'+
    '<p class="dim">PAS says to practise every rudiment slow, then fast, then slow again. The click keeps a steady beat while the tempo climbs one step every few beats, peaks, and comes back down to where you started.</p>'+
    '<div class="controls">'+segField('rf-rise','Climb by',[['20','+20 bpm'],['30','+30 bpm'],['40','+40 bpm']],'30')+'<button type="button" class="btn" id="rf-go">Start the climb</button></div>'+
    '<p class="readout" id="rf-st" aria-live="polite">The climb starts at the tempo set in the player.</p></div>';
  if(r.fam==='diddle') return '<div class="tool famtool"><h3>Move the accents to the toms</h3>'+
    '<p class="dim">The taps stay on the snare. Choose a drum for each accent and play it on the kit to hear the paradiddle turn into a fill. On the pad, play the accents louder and imagine the drums.</p>'+
    '<div class="controls" id="rk-acc"></div><div class="row"><button type="button" class="btn" id="rk-go">Play on the kit</button><span class="readout" id="rk-st" aria-live="polite"></span></div></div>';
  if(r.fam==='flam') return '<div class="tool famtool"><h3>Hear the gap</h3>'+
    '<p class="dim">A flam is two sticks landing a split second apart. Compare a good flam with one that is too wide and one where both hands land together.</p>'+
    '<div class="controls">'+segField('rf-spread','Grace note',[['normal','Just before'],['wide','Too early'],['flat','Together (flat)']],'normal')+'<button type="button" class="btn" id="rf-one">Play one flam</button></div>'+
    '<div class="fpic" id="rf-pic" aria-hidden="true"></div><p id="rf-txt" aria-live="polite"></p><p class="dim">This setting also changes the player above, so you can hear a whole pattern played flat.</p></div>';
  var dd=r.id==='single-dragadiddle';
  return '<div class="tool famtool"><h3>Isolate the '+(dd?'double':'grace notes')+'</h3>'+
    '<p class="dim">'+(dd?'In the dragadiddle the drag is the quick double on the first note. ':'')+'Work in three steps: hear the quiet pairs on their own, then the notes without them, then put them back together. The player above uses this setting too.</p>'+
    '<div class="controls">'+segField('rf-iso','Step',[['graces','1 Pairs only'],['mains','2 Without pairs'],['full','3 Full phrase']],'full')+'<button type="button" class="btn" id="rf-go">Play</button></div>'+
    '<p id="rf-txt" aria-live="polite"></p></div>';
}
function card(x,eb,txt){return '<a class="ncard" href="#r-'+x.id+'"><span class="eyebrow">'+esc(eb)+'</span><b>'+esc(x.name)+'</b><span>'+esc(txt)+'</span></a>'}
function nextHTML(r){
  var sh=SH.indexOf(r.id),prev=LIST[r.n-2],next=LIST[r.n],h='',shown={};
  h+='<section class="lstep" aria-labelledby="rs6"><h2 class="sh" id="rs6">Up next</h2><div class="ncards">';
  if(sh>=0&&sh<SH.length-1){var s=BY[SH[sh+1]];h+=card(s,'Next in Start Here, step '+(sh+2),'Adds: '+DATA.startHere[sh+1].adds);shown[s.id]=1}
  else if(sh===SH.length-1) h+='<a class="ncard" href="#rudiments"><span class="eyebrow">Start Here complete</span><b>Choose any rudiment</b><span>You have met every skill the 40 rudiments use. Pick a family in the library.</span></a>';
  if(!shown[r.next]) h+=card(BY[r.next],'Builds on this technique',r.why);
  h+='</div><nav class="pn" aria-label="PAS order">'+(prev?'<a href="#r-'+prev.id+'">← #'+prev.n+' '+esc(prev.name)+'</a>':'<span></span>')+
    (next?'<a href="#r-'+next.id+'">#'+next.n+' '+esc(next.name)+' →</a>':'<a href="#rudiments">All rudiments →</a>')+'</nav></section>';
  return h;
}
function lessonHTML(r){
  var f=FAM[r.fam],sh=SH.indexOf(r.id),u=unitOf(r),h='';
  h+='<nav class="crumbs" aria-label="Breadcrumb"><a href="#top">First Sticks</a><span aria-hidden="true">/</span><a href="#rudiments">Drum Rudiments</a><span aria-hidden="true">/</span><span>'+esc(f.name)+'</span></nav>';
  h+='<header class="lhead"><span class="eyebrow">PAS #'+r.n+' · '+esc(f.name)+(sh>=0?' · Start here, step '+(sh+1)+' of '+SH.length:'')+'</span>';
  h+='<h1 class="lname" id="rl-title" tabindex="-1">'+esc(r.name)+'</h1>';
  if(r.aka.length) h+='<p class="aka">Also called '+r.aka.map(esc).join(', ')+'</p>';
  h+='<p class="lede">'+esc(r.sum)+'</p>';
  h+='<div class="row"><button type="button" class="tbtn mark" id="rl-done" aria-pressed="false"></button><span class="note" id="rl-done-note"></span></div></header>';

  h+='<section class="lstep" aria-labelledby="rs1"><h2 class="sh" id="rs1"><span class="n">1</span>See it</h2>';
  h+='<p>The notes show the rhythm and the letters under them show the hand: <span class="R">R</span> right, <span class="L">L</span> left. The strip underneath spells out every stroke, with a bar showing how high to start the stick.'+(r.pas?' '+esc(r.pas):'')+'</p></section>';

  h+='<div class="tool player" id="rl-player">';
  h+='<div class="nota" id="rl-nota"></div>';
  h+='<div class="skstrip" id="rl-strip" role="list" aria-label="Sticking, one box per stroke"></div>';
  h+='<dl class="key" id="rl-key"></dl>';
  h+='<h2 class="sh in" id="rs2"><span class="n">2</span>Hear it</h2>';
  h+='<div class="controls"><div class="row"><button type="button" class="btn" id="rl-play">Play</button><button type="button" class="tbtn" id="rl-restart" hidden>From the start</button></div>'+
    bpmField('rl-bpm',r.bpm)+segField('rl-lead','Lead hand',[['R','Right'],['L','Left']],store.lead)+segField('rl-acc','Accents',[['on','As written'],['off','All even']],'on')+'</div>';
  h+='<div class="row tg"><label class="check"><input type="checkbox" id="rl-metro" checked> Metronome</label><label class="check"><input type="checkbox" id="rl-count" checked> Count-in</label><label class="check"><input type="checkbox" id="rl-loop" checked> Loop</label></div>';
  h+='<p class="dim">'+(u===1?'The click is on every quarter note.':'The click is on every dotted quarter (three eighth notes), as in 6/8.')+' The count-in is four clicks. Starting at '+r.bpm+' bpm is slow on purpose.</p>';
  h+='<h2 class="sh in" id="rs3"><span class="n">3</span>Break it down</h2><p>'+esc(r.hands)+'</p>';
  h+='<div class="controls">'+segField('rl-sm','Step by',[['stroke','Stroke'],['part','Group']],'stroke')+
    '<div class="row"><button type="button" class="tbtn" id="rl-prev">◀ Back</button><button type="button" class="tbtn" id="rl-next">Next ▶</button></div>'+
    '<div class="field"><label class="lab" for="rl-part">Loop part</label><select id="rl-part"></select></div>'+
    (r.tr?'<button type="button" class="tbtn" id="rl-tricky">Loop the tricky part</button>':'')+'</div>';
  h+='<p class="status" id="rl-status" aria-live="polite">Press Next to walk through it one stroke at a time. Each step plays its sound.</p>';
  h+='<p class="dim keys">Keyboard: Space plays or pauses, the arrow keys step back and forward.</p></div>';

  h+='<section class="lstep" aria-labelledby="rs4"><h2 class="sh" id="rs4"><span class="n">4</span>Play it</h2>';
  h+='<div class="drill"><div class="row"><span class="chip">Start at '+r.drill.bpm+' bpm</span><button type="button" class="tbtn" id="rl-drill">Set up the drill and play</button></div><ol>'+
    r.drill.steps.map(function(s){return '<li>'+esc(s)+'</li>'}).join('')+'</ol>';
  h+='<p><strong>Goal:</strong> '+esc(r.goal)+'</p><p><strong>Common mistake:</strong> '+esc(r.mistake)+'</p></div>';
  h+=famToolHTML(r)+'</section>';

  h+='<section class="lstep" aria-labelledby="rs5"><h2 class="sh" id="rs5"><span class="n">5</span>Try it in music</h2>';
  h+='<h3>'+esc(r.mu.t)+'</h3><p>'+esc(r.mu.d)+'</p>';
  h+='<div class="tool"><div class="controls">'+segField('rm-kit','Play it on',[['pad','Practice pad'],['kit','Drum kit']],'pad')+bpmField('rm-bpm',r.drill.bpm)+
    '<label class="check"><input type="checkbox" id="rm-click" checked> Metronome</label></div>';
  h+='<p class="dim" id="rm-how"></p><div class="phr" id="rm-phr" aria-hidden="true"></div>';
  h+='<div class="row"><button type="button" class="btn" id="rm-play">Play phrase</button><span class="readout" id="rm-st" aria-live="polite"></span></div></div></section>';
  h+=nextHTML(r);
  return h;
}

function status(t){var s=$('rl-status');if(s) s.textContent=t}
function renderNota(){
  var el=$('rl-nota');if(!el||!L) return;
  var w=Math.max(260,el.clientWidth||640);
  var n=C.notation(L.p,{width:w,rc:L.r.rc,label:'Written notation for '+L.r.name+'. Sticking: '+spaced(L.st,true).replace(/>/g,' accent')});
  el.innerHTML=n.svg;
  el.firstChild.style.width=Math.round(n.width*clamp(w/n.width,1,1.7))+'px';
  L.nnotes=el.querySelectorAll('.nt');
  if(L.on!=null&&L.on>=0){var k=L.on;L.on=null;hi(k)}
  markSel();
}
function cellHTML(s,gs){
  var lab=L.cnt[s.k],lv=s.lvl==='grace'?'grace':(s.lvl==='accent'&&!L.even?'acc':'tap');
  var desc=(s.lvl==='grace'?(s.gt==='d'?'drag grace note, ':'flam grace note, '):'')+HAND[s.h]+(lv==='acc'?', accent':lv==='tap'?', tap':'')+
    (s.buzz?', buzz':'')+(s.roll?(s.pair?', second note of a double':', first note of a double'):'')+(lab?', count '+lab:'');
  return '<span class="sk '+lv+' h'+s.h+(s.buzz?' bz':'')+(gs?' gs':'')+'" data-s="'+s.k+'" role="listitem" aria-label="'+esc(desc)+'">'+
    '<i class="c">'+esc(lab||' ')+'</i><i class="m">'+(s.buzz?'z':lv==='acc'?'&gt;':' ')+'</i><b>'+s.h+'</b><i class="h"></i></span>';
}
function renderStrip(){
  var st=L.st,h='',i=0;
  while(i<st.length){
    var s=st[i],n2=st[i+1],gs=i>0&&st[i-1].part!==s.part;
    var pair=n2&&n2.note===s.note&&((s.roll&&s.pair===0&&n2.roll)||(s.gt==='d'&&s.pair===0&&n2.gt==='d'));
    if(pair){h+='<span class="pair'+(s.gt?' gp':'')+(gs?' gs':'')+'" role="presentation">'+cellHTML(s,false)+cellHTML(n2,false)+'</span>';i+=2}
    else{h+=cellHTML(s,gs);i++}
  }
  var el=$('rl-strip');el.innerHTML=h;
  L.cells=[];el.querySelectorAll('.sk').forEach(function(c){L.cells[+c.dataset.s]=c});
  if(L.on!=null&&L.on>=0){var k=L.on;L.on=null;hi(k)}
  markSel();
}
function renderKey(){
  var n=L.p.notes,items=[];
  function has(f){return n.some(f)}
  if(has(function(x){return x.acc})) items.push([KEYICON.acc,'Accent','A loud stroke from high, about 30 cm. Tall bar in the strip.']);
  items.push(['<span class="R">R</span><span class="L">L</span>','Tap','A plain note: a quiet stroke from low, about 5 cm. Short bar.']);
  if(has(function(x){return x.grace==='f'})) items.push([KEYICON.flam,'Flam grace note','The small note just before a main note. The other hand plays it very quietly from about 2 cm, landing a split second earlier. Smallest bar.']);
  if(has(function(x){return x.grace==='d'})) items.push([KEYICON.drag,'Drag','Two small notes before a main note: one hand bounces two quiet grace notes, then the other plays the main note. A bracket joins the pair.']);
  if(has(function(x){return x.roll})) items.push([KEYICON.roll,'Double strokes','Slashes through a stem mean: fill this note with doubles, two strokes per hand. Brackets in the strip mark each double.']);
  if(L.r.rc) items.push(['<i class="rcn">5</i>','Stroke count','The number over a roll is its total number of strokes, including the accent that ends it.']);
  if(has(function(x){return x.tie})) items.push([KEYICON.tie,'Tie','The curved line joins the roll to the note it ends on, with no gap.']);
  if(has(function(x){return x.buzz})) items.push(['<i class="rcn">z</i>','Buzz','A z on the stem: press the stick into the pad so it bounces many times.']);
  if(L.p.tuplets.length) items.push(['<i class="rcn">'+L.p.tuplets[0].n+'</i>','Tuplet','A 3 or 6 over a beam: fit that many notes evenly into the space of 2 or 4.']);
  if(has(function(x){return x.rest})) items.push(['<i class="rcn">𝄾</i>','Rest','Silence for that note value. Keep counting.']);
  if(has(function(x){return x.dot})) items.push(['<i class="rcn">•</i>','Dot','A dotted note lasts half as long again.']);
  $('rl-key').innerHTML=items.map(function(it){return '<div><dt>'+it[0]+'</dt><dd><b>'+it[1]+'.</b> '+it[2]+'</dd></div>'}).join('');
}
function renderParts(){
  var sel=$('rl-part'),h='<option value="all">Whole pattern</option>';
  L.p.parts.forEach(function(pt,i){
    h+='<option value="'+i+'-'+i+'">Group '+(i+1)+': '+spaced(L.st.filter(function(s){return s.part===i}))+'</option>';
  });
  var tr=L.r.tr;
  if(tr&&tr[0]!==tr[1]) h+='<option value="'+tr[0]+'-'+tr[1]+'">Groups '+(tr[0]+1)+' to '+(tr[1]+1)+'</option>';
  sel.innerHTML=h;
  sel.value=L.rg?L.rg[0]+'-'+L.rg[1]:'all';
}
function hi(k){
  if(L.on!=null&&L.on>=0){
    var a=L.cells&&L.cells[L.on];if(a) a.classList.remove('on');
    var an=L.nnotes&&L.st[L.on]&&L.nnotes[L.st[L.on].note];if(an) an.classList.remove('on');
  }
  L.on=k;
  if(k!=null&&k>=0){
    var c=L.cells&&L.cells[k];if(c) c.classList.add('on');
    var nn=L.nnotes&&L.st[k]&&L.nnotes[L.st[k].note];if(nn) nn.classList.add('on');
  }
}
function markSel(){
  if(!L||!L.cells) return;
  var part=L.selPart;
  L.cells.forEach(function(c,k){c.classList.toggle('sel',part!=null&&L.st[k].part===part)});
  if(L.nnotes) L.nnotes.forEach(function(g,i){g.classList.toggle('sel',part!=null&&L.p.notes[i].part===part)});
}
function rangeBeats(){var s=L.p.spans;return L.rg?[s[L.rg[0]][0],s[L.rg[1]][1]]:[0,L.p.len]}
function lessonTrack(o){
  var rg=o.range||rangeBeats(),b0=rg[0],b1=rg[1],evs=[];
  (o.strokes||L.st).forEach(function(s){if(s.b>=b0-1e-9&&s.b<b1-1e-9) evs.push({b:C.rnd(s.b-b0),g:s.g,s:s,kit:o.kit})});
  if(o.clicks!==false) evs=evs.concat(clicks(b0,b1,unitOf(L.r)));
  return {len:Math.max(C.rnd(b1-b0),0.25),unit:unitOf(L.r),events:sortEv(evs),countIn:o.countIn||0,offset:o.offset||0,loop:o.loop,passes:o.passes};
}
function isPair(s){return s.lvl==='grace'||(s.roll&&L.r.fam==='drag')}
function soundStroke(ev,t,bus,spb,c){
  var s=ev.s,lvl=s.lvl,tt=t,mu=ev.mu;
  if(!mu&&L.even&&lvl==='accent') lvl='tap';
  if(s.gt==='f'){
    var spread=mu?'normal':L.spread;
    tt=t-(spread==='flat'?0:spread==='wide'?0.09:clamp(spb*0.05,0.025,0.045));
    if(spread==='flat') lvl='accent';
  } else if(s.gt==='d') tt=t-s.g*clamp(spb*0.075,0.035,0.065);
  if(!mu&&L.r.fam==='drag'&&L.iso!=='full'&&(L.iso==='graces')!==isPair(s)){dbg.skipped++;return tt}
  dbg.lv[lvl]=(dbg.lv[lvl]||0)+1;
  var v=ev.v;
  if(ev.kit){var ai=L.accIdx[s.k];v=ai!=null?L.kitMap[ai]:'sn'}
  if(v&&v!=='pad') SND.kit(c,bus,tt,v,lvl);
  else if(s.buzz) SND.buzz(c,bus,tt,s.h,lvl,s.dur*spb);
  else SND.pad(c,bus,tt,s.h,lvl,s.roll&&s.pair===1);
  return tt;
}
/* Every lesson tool runs through here, so only one thing ever plays. */
function startMode(mode,o){
  var h=play({track:o.track,spb:o.spb,program:o.program,metro:o.metro,sound:o.sound||soundStroke,
    vis:o.vis||function(ev){hi(ev.s.k);L.lastB=ev.b},
    onCount:function(n){(o.say||status)('Count-in: '+(n+1)+' of '+o.track.countIn)},
    onPass:o.onPass,
    onStop:function(done){if(L&&L.play===h){L.play=null;L.mode=null;hi(-1);if(o.onStop) o.onStop(done);syncButtons()}}});
  if(h){L.play=h;L.mode=mode}
  syncButtons();
  return h;
}
function syncButtons(){
  if(!L) return;
  var m=L.play?L.mode:null,b;
  if((b=$('rl-play'))) b.textContent=m==='main'?'Pause':L.resume!=null?'Resume':'Play';
  if((b=$('rl-restart'))) b.hidden=!(L.resume!=null&&m!=='main');
  if((b=$('rf-go'))) b.textContent=L.r.fam==='roll'?(m==='ramp'?'Stop the climb':'Start the climb'):(m==='main'?'Stop':'Play');
  if((b=$('rk-go'))) b.textContent=m==='kit'?'Stop':'Play on the kit';
  if((b=$('rm-play'))) b.textContent=m==='music'?'Stop':'Play phrase';
}
function lessonPlay(o){
  o=o||{};
  var off=o.fromStart||L.resume==null?0:L.resume;
  L.resume=null;L.lastB=null;L.selPart=null;markSel();
  startMode('main',{track:lessonTrack({countIn:off===0&&L.count&&!o.noCount?4:0,offset:off,loop:function(){return L.loop}}),
    spb:60/L.bpm,metro:function(){return L.metro},
    onPass:function(p){status((L.rg?'Looping '+$('rl-part').selectedOptions[0].textContent:'Playing the whole pattern')+(p?', time '+(p+1)+'.':'.'))},
    onStop:function(done){if(done) status('Finished. Press Play to hear it again, or switch Loop on.')}});
}
function lessonPause(){
  if(!L.play||L.mode!=='main') return;
  var u=unitOf(L.r),res=L.lastB==null?null:Math.floor(L.lastB/u+1e-9)*u;
  L.play.stop(false);
  L.resume=res>0?res:null;
  status(L.resume!=null?'Paused. Resume carries on from the click you stopped on.':'Stopped.');
  syncButtons();
}
function restartIfPlaying(){
  L.resume=null;
  if(L.play&&L.mode==='main') lessonPlay({fromStart:true,noCount:true});
  else{if(L.play) stopAll();syncButtons()}
}
function describeStroke(s,i,n){
  var t='Stroke '+(i+1)+' of '+n+': '+HAND[s.h]+'. ';
  if(s.lvl==='grace') t+=s.gt==='d'?'Grace note '+(s.g===2?'1':'2')+' of the drag: a soft bounce from about 2 cm, just before the main note.':'Grace note of the flam: very quiet, from about 2 cm, landing a split second before the main note.';
  else if(s.buzz) t+=(s.lvl==='accent'?'Accented buzz':'Buzz')+': press the stick into the pad and let it bounce many times.';
  else{
    t+=s.lvl==='accent'&&!L.even?'Accent: a loud stroke from high, about 30 cm.':'Tap: a quiet stroke from low, about 5 cm.';
    if(s.roll) t+=s.pair?' Second note of a double: let the stick rebound and add a little finger.':' First note of a double: throw it from the wrist.';
  }
  if(L.cnt[s.k]) t+=' Count “'+L.cnt[s.k]+'”.';
  return cap(t);
}
function describePart(i){
  var ss=L.st.filter(function(s){return s.part===i}),main=ss.filter(function(s){return s.lvl!=='grace'});
  var nR=main.filter(function(s){return s.h==='R'}).length,nL=main.length-nR;
  var acc=main.filter(function(s){return s.lvl==='accent'}).length,gr=ss.length-main.length,dbl=ss.filter(function(s){return s.roll&&s.pair===1}).length;
  var t='Group '+(i+1)+' of '+L.p.parts.length+': '+spaced(ss,!L.even)+'. The '+HAND[ss[0].h]+' starts. ';
  t+='The right hand plays '+nR+(nR===1?' note':' notes')+' and the left '+nL+'. ';
  if(acc&&!L.even) t+=acc===1?'One accent. ':acc+' accents. ';
  if(dbl) t+=dbl+(dbl===1?' double':' doubles')+'. ';
  if(gr) t+=gr+' grace '+(gr===1?'note':'notes')+'. ';
  return t+'Press Loop part to repeat just this group.';
}
function step(d){
  if(L.play) stopAll();
  L.resume=null;
  if(L.sm==='stroke'){
    var n=L.st.length;
    L.step=L.step<0?(d>0?0:n-1):(L.step+d+n)%n;
    var s=L.st[L.step];
    L.selPart=null;markSel();
    startMode('step',{track:lessonTrack({range:[s.b,s.b+0.25],strokes:[s],clicks:false,loop:false}),spb:60/L.bpm,
      vis:function(){},onStop:function(){hi(s.k)}});
    hi(s.k);
    status(describeStroke(s,L.step,n));
  } else {
    var np=L.p.parts.length;
    L.pstep=L.pstep<0?(d>0?0:np-1):(L.pstep+d+np)%np;
    var i=L.pstep;L.selPart=i;markSel();
    startMode('step',{track:lessonTrack({range:L.p.spans[i],clicks:false,loop:false}),spb:60/L.bpm});
    status(describePart(i));
  }
  syncButtons();
}

/* ---------- family tools ---------- */
function renderKitAcc(){
  var el=$('rk-acc');if(!el) return;
  var acc=L.st.filter(function(s){return s.lvl==='accent'}),V=[['sn','Snare'],['t1','Tom 1'],['t2','Tom 2'],['ft','Floor tom']];
  if(!L.kitMap||L.kitMap.length!==acc.length) L.kitMap=acc.map(function(s,i){return ['t1','ft','t2','sn'][i%4]});
  el.innerHTML=acc.map(function(s,i){
    return '<div class="field"><label class="lab" for="rk-'+i+'">Accent '+(i+1)+': '+s.h+' on “'+L.cnt[s.k]+'”</label><select id="rk-'+i+'" data-i="'+i+'">'+
      V.map(function(v){return '<option value="'+v[0]+'"'+(L.kitMap[i]===v[0]?' selected':'')+'>'+v[1]+'</option>'}).join('')+'</select></div>';
  }).join('');
}
var FLAMTXT={
  normal:'Good flam: the grace note lands about {ms} ms before the main note. You hear one wide note, “fl-AM”.',
  wide:'Too early: about 90 ms apart, so you hear two separate notes, “fa-LAM”. Bring the grace stick lower and drop both sticks together.',
  flat:'Flat flam: both sticks land at the same moment from the same height. You hear one thick thud instead of “fl-AM”. Keep the grace stick low so it lands first.'
};
function renderFlam(){
  var pic=$('rf-pic');if(!pic) return;
  var spb=60/L.bpm,ms=L.spread==='flat'?0:L.spread==='wide'?90:Math.round(clamp(spb*0.05,0.025,0.045)*1000);
  var first=L.st.filter(function(s){return s.gt==='f'})[0],gh=first.h,mh=gh==='R'?'L':'R';
  var mx=250,gx=mx-ms*1.6,flat=L.spread==='flat',gy=flat?40:96;
  pic.innerHTML='<svg viewBox="0 0 320 150"><line x1="20" x2="300" y1="120" y2="120" class="fx"/>'+
    '<rect x="'+(gx-5)+'" y="'+gy+'" width="10" height="'+(120-gy)+'" rx="3" class="f'+gh+'"/>'+
    '<rect x="'+(mx-5+(flat?12:0))+'" y="40" width="10" height="80" rx="3" class="f'+mh+'"/>'+
    '<text x="'+(gx-8)+'" y="'+(gy-8)+'" class="ft" text-anchor="end">'+gh+' grace</text>'+
    '<text x="'+(mx+18)+'" y="36" class="ft">'+mh+' main</text>'+
    (ms?'<path d="M'+gx+' 134H'+mx+'" class="fa"/><text x="'+((gx+mx)/2)+'" y="148" class="ft" text-anchor="middle">'+ms+' ms</text>':'<text x="'+mx+'" y="140" class="ft" text-anchor="middle">same moment</text>')+'</svg>';
  $('rf-txt').textContent=FLAMTXT[L.spread].replace('{ms}',ms);
}
var ISOTXT={
  graces:'Pairs only: just the quiet doubles. Copy them on the pad with one hand: drop from low and let the stick bounce twice.',
  mains:'Without pairs: the pattern with its pairs taken out. Play these notes with their full heights and accents.',
  full:'Full phrase: everything together. Keep the pairs as quiet as they were on their own.'
};
function renderPhrase(){
  var el=$('rm-phr');if(!el) return;
  var ph=C.phrase(L.r,L.p,L.music.kit),cols=[],byB={},VC={sn:'Sn',hh:'HH',rd:'Ride',cr:'Crash',k:'Kick',t1:'T1',t2:'T2',ft:'FT',pad:''};
  ph.events.forEach(function(e){var key=e.b.toFixed(4);if(!(key in byB)){byB[key]=cols.length;cols.push({b:e.b,ev:[]})}e.col=byB[key];cols[e.col].ev.push(e)});
  var h='',bi=0,unit=ph.unit,per=Math.round(ph.bar/unit);
  cols.forEach(function(col,i){
    while(bi<ph.bars.length&&ph.bars[bi].from<=col.b+1e-6){h+='<span class="pbl">'+ph.bars[bi].label+'</span>';bi++}
    var q=col.b/unit,beat=Math.abs(q-Math.round(q))<1e-6?String(Math.round(q)%per+1):'';
    h+='<div class="pc" data-c="'+i+'"><i class="c">'+(beat||' ')+'</i>';
    col.ev.slice().sort(function(a,b){return (a.lvl==='grace'?0:1)-(b.lvl==='grace'?0:1)||'RLF'.indexOf(a.h)-'RLF'.indexOf(b.h)}).forEach(function(e){
      var lv=e.lvl==='accent'?'acc':e.lvl;
      h+='<span class="pl h'+e.h+' '+lv+'">'+(e.lvl==='grace'?e.h.toLowerCase():e.h)+(L.music.kit&&VC[e.v]&&e.lvl!=='grace'?'<small>'+VC[e.v]+'</small>':'')+'</span>';
    });
    h+='</div>';
  });
  el.innerHTML=h;L.ph=ph;L.pcols=el.querySelectorAll('.pc');
  $('rm-how').textContent=L.music.kit?'Each column is one moment in time: R and L are your hands, F is your right foot, and the small label names the drum.':
    'Pad version: everything your hands would play on the kit goes on the pad, kit accents stay loud, and your feet rest. Each column is one moment in time.';
}
function hiCol(i){
  if(L.pcol!=null&&L.pcols[L.pcol]) L.pcols[L.pcol].classList.remove('on');
  L.pcol=i;if(i!=null&&L.pcols[i]) L.pcols[i].classList.add('on');
}
function playMusic(){
  var ph=L.ph,evs=ph.events.map(function(e){return {b:e.b,g:e.g,s:e,v:e.v,mu:true,col:e.col}});
  evs=evs.concat(clicks(0,ph.len,ph.unit));
  startMode('music',{track:{len:ph.len,unit:ph.unit,events:sortEv(evs),countIn:4,loop:true},spb:60/L.music.bpm,
    metro:function(){return L.music.click},say:function(t){$('rm-st').textContent=t},
    vis:function(ev){hiCol(ev.col)},
    onPass:function(p){$('rm-st').textContent=ph.bars.length>1?'Bar 1: time, bar 2: fill'+(p?' · time '+(p+1):''):'Groove'+(p?' · time '+(p+1):'')},
    onStop:function(){hiCol(null);$('rm-st').textContent=''}});
}

/* ---------- lesson wiring ---------- */
function syncDone(){
  var d=store.done[L.r.id],b=$('rl-done');
  b.setAttribute('aria-pressed',String(!!d));
  b.textContent=d?'✓ Practiced':'Mark as practiced';
  $('rl-done-note').textContent=d?'Marked on '+d+'. Saved on this device.':'Progress is saved on this device.';
}
function renderLessonParts(){renderNota();renderStrip();renderKey();renderParts();renderKitAcc();renderFlam();renderPhrase()}
function openLesson(r){
  stopAll();
  L={r:r,lead:store.lead,bpm:r.bpm,even:false,metro:true,count:true,loop:true,rg:null,sm:'stroke',step:-1,pstep:-1,selPart:null,
    play:null,mode:null,resume:null,lastB:null,on:null,spread:'normal',iso:'full',rise:30,kitMap:null,music:{kit:false,bpm:r.drill.bpm,click:true}};
  derive();
  vr.innerHTML=lessonHTML(r);
  renderLessonParts();
  syncDone();syncButtons();
  if(r.fam==='drag') $('rf-txt').textContent=ISOTXT.full;

  $('rl-done').addEventListener('click',function(){
    if(store.done[r.id]) delete store.done[r.id]; else store.done[r.id]=new Date().toISOString().slice(0,10);
    save();syncDone();
  });
  $('rl-play').addEventListener('click',function(){if(L.play&&L.mode==='main') lessonPause(); else lessonPlay()});
  $('rl-restart').addEventListener('click',function(){lessonPlay({fromStart:true})});
  var setBpm=bindBpm('rl-bpm',function(){return L.bpm},function(v){
    L.bpm=v;
    if(L.play&&L.mode!=='ramp'&&L.mode!=='music') L.play.setBpm(v);
    if(r.fam==='flam') renderFlam();
  });
  bindSeg('rl-lead',function(v){
    L.lead=v;store.lead=v;save();derive();L.step=-1;L.pstep=-1;L.on=null;
    renderLessonParts();restartIfPlaying();
  });
  bindSeg('rl-acc',function(v){L.even=v==='off';renderStrip()});
  $('rl-metro').addEventListener('change',function(e){L.metro=e.target.checked});
  $('rl-count').addEventListener('change',function(e){L.count=e.target.checked});
  $('rl-loop').addEventListener('change',function(e){L.loop=e.target.checked});
  bindSeg('rl-sm',function(v){L.sm=v;L.step=-1;L.pstep=-1;L.selPart=null;markSel();
    status(v==='stroke'?'Press Next to walk through it one stroke at a time.':'Press Next to hear it one group at a time.')});
  $('rl-prev').addEventListener('click',function(){step(-1)});
  $('rl-next').addEventListener('click',function(){step(1)});
  $('rl-part').addEventListener('change',function(e){
    var v=e.target.value;L.rg=v==='all'?null:v.split('-').map(Number);
    L.selPart=L.rg&&L.rg[0]===L.rg[1]?L.rg[0]:null;markSel();
    restartIfPlaying();
  });
  if($('rl-tricky')) $('rl-tricky').addEventListener('click',function(){
    L.rg=r.tr.slice();renderParts();L.selPart=r.tr[0]===r.tr[1]?r.tr[0]:null;markSel();
    lessonPlay({fromStart:true});
  });
  $('rl-drill').addEventListener('click',function(){
    setBpm(r.drill.bpm);L.metro=L.count=L.loop=true;L.rg=null;
    ['rl-metro','rl-count','rl-loop'].forEach(function(id){$(id).checked=true});
    renderParts();L.selPart=null;markSel();
    $('rl-player').scrollIntoView({behavior:reduced?'auto':'smooth',block:'start'});
    lessonPlay({fromStart:true});
  });

  if(r.fam==='roll'){
    bindSeg('rf-rise',function(v){L.rise=+v});
    $('rf-go').addEventListener('click',function(){
      if(L.play&&L.mode==='ramp'){stopAll();return}
      var start=L.bpm,peak=Math.min(160,start+L.rise),up=[];
      for(var b=start;b<peak;b+=5) up.push(b);
      up.push(peak);
      var tempos=up.concat(up.slice(0,-1).reverse()),len=rangeBeats()[1]-rangeBeats()[0],pps=Math.max(1,Math.round(4/len));
      var st=$('rf-st');
      startMode('ramp',{track:lessonTrack({countIn:L.count?4:0,loop:true}),spb:60/start,metro:function(){return true},say:function(t){st.textContent=t},
        program:function(p){var i=Math.floor(p/pps);return i<tempos.length?60/tempos[i]:null},
        onPass:function(p,bpm){var i=Math.floor(p/pps);st.textContent=bpm+' bpm · '+(i<up.length-1?'speeding up (closing)':i===up.length-1?'fastest point':'slowing down (opening)')+' · step '+(i+1)+' of '+tempos.length},
        onStop:function(done){st.textContent=done?'Done: '+start+' → '+peak+' → '+start+' bpm. Repeat it until the fastest step sounds as even as the slowest.':'Stopped.'}});
    });
  } else if(r.fam==='diddle'){
    $('rk-acc').addEventListener('change',function(e){var i=+e.target.dataset.i;L.kitMap[i]=e.target.value});
    $('rk-go').addEventListener('click',function(){
      if(L.play&&L.mode==='kit'){stopAll();return}
      var st=$('rk-st');
      startMode('kit',{track:lessonTrack({kit:true,countIn:L.count?4:0,loop:true}),spb:60/L.bpm,metro:function(){return L.metro},say:function(t){st.textContent=t},
        onPass:function(){st.textContent='Taps on snare, accents on the drums you chose. Change them while it plays.'},onStop:function(){st.textContent=''}});
    });
  } else if(r.fam==='flam'){
    bindSeg('rf-spread',function(v){L.spread=v;renderFlam()});
    $('rf-one').addEventListener('click',function(){
      var first=L.st.filter(function(s){return s.gt==='f'})[0],pairS=L.st.filter(function(s){return s.note===first.note});
      startMode('step',{track:lessonTrack({range:[first.b,first.b+0.5],strokes:pairS,clicks:false,loop:false}),spb:60/L.bpm});
    });
  } else {
    bindSeg('rf-iso',function(v){L.iso=v;$('rf-txt').textContent=ISOTXT[v]});
    $('rf-go').addEventListener('click',function(){
      if(L.play&&L.mode==='main'){stopAll();L.resume=null;syncButtons();return}
      lessonPlay({fromStart:true});
    });
  }

  bindSeg('rm-kit',function(v){L.music.kit=v==='kit';var was=L.play&&L.mode==='music';renderPhrase();if(was) playMusic()});
  bindBpm('rm-bpm',function(){return L.music.bpm},function(v){L.music.bpm=v;if(L.play&&L.mode==='music') L.play.setBpm(v)});
  $('rm-click').addEventListener('change',function(e){L.music.click=e.target.checked});
  $('rm-play').addEventListener('click',function(){if(L.play&&L.mode==='music') stopAll(); else playMusic()});
}

/* ---------- routing ---------- */
var inRud=false;
function route(){
  var h=location.hash.slice(1);
  try{h=decodeURIComponent(h)}catch(e){}
  var lesson=h.indexOf('r-')===0&&BY[h.slice(2)];
  if(h==='rudiments'||lesson){
    stopAll();
    var first=!inRud;
    vb.hidden=true;vr.hidden=false;inRud=true;
    if(lesson) openLesson(lesson); else{L=null;vr.innerHTML=libraryHTML();bindLibrary()}
    window.scrollTo(0,0);
    var t=$('rl-title');if(t&&(routed||!first)) t.focus({preventScroll:true});
  } else if(inRud){
    stopAll();L=null;inRud=false;
    vr.hidden=true;vr.innerHTML='';vb.hidden=false;
    var el=h&&document.getElementById(h);
    if(el) el.scrollIntoView(); else window.scrollTo(0,0);
  }
  routed=true;
}
var routed=false,rt=0;
window.addEventListener('hashchange',route);
window.addEventListener('resize',function(){clearTimeout(rt);rt=setTimeout(function(){if(L&&!vr.hidden) renderNota()},150)});
document.addEventListener('keydown',function(e){
  if(!L||vr.hidden||e.metaKey||e.ctrlKey||e.altKey) return;
  if(/^(INPUT|SELECT|TEXTAREA|BUTTON|A)$/.test(e.target.tagName)) return;
  if(e.key===' '){e.preventDefault();$('rl-play').click()}
  else if(e.key==='ArrowRight'){e.preventDefault();step(1)}
  else if(e.key==='ArrowLeft'){e.preventDefault();step(-1)}
});
route();
})();
