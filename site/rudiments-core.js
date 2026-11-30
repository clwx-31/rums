/* Rudiment core: pattern parsing, stroke expansion, notation, search, phrases, timing.
   Pure functions, no DOM, so tests can load this file in Node. */
(function(root){
'use strict';
var OPP={R:'L',L:'R'};
var TUP={3:2/3,6:2/3};
var LV={1:0,2:0,4:0,8:1,16:2,32:3};
function rnd(x){return Math.round(x*1e6)/1e6}
function ext(o,x){var c={},k;for(k in o) c[k]=o[k];if(x) for(k in x) c[k]=x[k];return c}

/* Pattern language, right-hand lead:
   token  = [f|d] (R|L|-) [value] [.] [mods]
   f/d    = flam (one grace) or drag (two graces), always from the other hand
   value  = 2 4 8 16 32, sticky until changed; "-" is a rest
   mods   = > accent, _ tie to next, z buzz, ~16/~32 roll filled with doubles at that rate
   3[ ] 6[ ] = tuplet; "|" splits beams and parts, "/" splits parts only */
function parse(src){
  var toks=src.replace(/\[/g,'[ ').replace(/\]/g,' ]').replace(/([|\/])/g,' $1 ').trim().split(/\s+/);
  var notes=[],beams=[[]],parts=[[]],tuplets=[],tup=null,val=16,pos=0;
  toks.forEach(function(t){
    if(t==='|'||t==='/'){
      if(t==='|'&&beams[beams.length-1].length) beams.push([]);
      if(parts[parts.length-1].length) parts.push([]);
      return;
    }
    var m=/^([36])\[$/.exec(t);
    if(m){if(tup) throw new Error('Nested tuplet in '+src);tup={n:+m[1],from:notes.length,ratio:TUP[m[1]]};return}
    if(t===']'){if(!tup) throw new Error('Stray ] in '+src);tup.to=notes.length-1;tuplets.push(tup);tup=null;return}
    m=/^([fd]?)([RL-])(1|2|4|8|16|32)?(\.?)((?:~(?:16|32)|[z>_])*)$/.exec(t);
    if(!m) throw new Error('Bad token "'+t+'" in '+src);
    if(m[3]) val=+m[3];
    var mods=m[5],rm=/~(\d+)/.exec(mods);
    var n={i:notes.length,hand:m[2]==='-'?null:m[2],rest:m[2]==='-',val:val,dot:!!m[4],
      dur:4/val*(m[4]?1.5:1)*(tup?tup.ratio:1),b:rnd(pos),grace:m[1]||null,acc:mods.indexOf('>')>=0,
      buzz:mods.indexOf('z')>=0,tie:mods.indexOf('_')>=0,roll:rm?+rm[1]:0,
      beam:beams.length-1,part:parts.length-1,tup:tup?tuplets.length:-1};
    if(n.rest&&(n.grace||n.acc||n.roll||n.buzz)) throw new Error('Decorated rest in '+src);
    notes.push(n);beams[beams.length-1].push(n.i);parts[parts.length-1].push(n.i);
    pos+=n.dur;
  });
  if(tup) throw new Error('Unclosed tuplet in '+src);
  pos=rnd(pos);
  if(!beams[beams.length-1].length) beams.pop();
  if(!parts[parts.length-1].length) parts.pop();
  var spans=parts.map(function(pt,k){
    var a=notes[pt[0]].b,b=k+1<parts.length?notes[parts[k+1][0]].b:pos;
    return [a,b];
  });
  return {notes:notes,beams:beams,parts:parts,spans:spans,tuplets:tuplets,len:pos};
}

function mirror(p){
  var q=ext(p);
  q.notes=p.notes.map(function(n){return n.hand?ext(n,{hand:OPP[n.hand]}):ext(n)});
  return q;
}

/* One entry per stroke the player actually plays, graces included. */
function strokes(p){
  var out=[];
  function mk(h,n,lvl,x){return ext({h:h,b:n.b,lvl:lvl,g:0,note:n.i,part:n.part,beam:n.beam},x)}
  p.notes.forEach(function(n){
    if(n.rest) return;
    var o=OPP[n.hand];
    if(n.grace==='d'){out.push(mk(o,n,'grace',{g:2,gt:'d',pair:0}));out.push(mk(o,n,'grace',{g:1,gt:'d',pair:1}))}
    else if(n.grace==='f') out.push(mk(o,n,'grace',{g:1,gt:'f'}));
    if(n.roll){
      var sd=4/n.roll,cnt=Math.round(n.dur/sd);
      for(var k=0;k<cnt;k++) out.push(mk(Math.floor(k/2)%2?o:n.hand,n,k===0&&n.acc?'accent':'tap',{b:rnd(n.b+k*sd),roll:true,pair:k%2}));
    } else out.push(mk(n.hand,n,n.acc?'accent':'tap',n.buzz?{buzz:true,dur:n.dur}:null));
  });
  out.forEach(function(s,i){s.k=i});
  return out;
}

function sticking(st,marks){
  return st.map(function(s){
    var c=s.lvl==='grace'?s.h.toLowerCase():s.h;
    return marks&&s.lvl==='accent'?c+'>':c;
  }).join('');
}

function near(x){return Math.abs(x-Math.round(x))<1e-4}
function at(f,v){return Math.abs(f-v)<1e-4}
/* Count syllable for each stroke. Compound patterns count eighth notes 1-6. */
function countLabels(st,compound,len){
  var E=1e-6,bpb=len%4===0?4:len%3===0?3:Math.max(1,Math.round(len));
  if(compound) return st.map(function(s){
    if(s.lvl==='grace') return '';
    var e=s.b/0.5,i=Math.floor(e+E),f=e-i;
    return Math.abs(f)<E?String(i%6+1):at(f,0.5)?'&':'·';
  });
  var grid={};
  st.forEach(function(s){if(s.lvl==='grace') return;var i=Math.floor(s.b+E);(grid[i]=grid[i]||[]).push(rnd(s.b-i))});
  return st.map(function(s){
    if(s.lvl==='grace') return '';
    var i=Math.floor(s.b+E),f=rnd(s.b-i),fs=grid[i];
    if(f<E) return String(i%bpb+1);
    if(fs.every(function(x){return near(x*3)})) return at(f,1/3)?'trip':at(f,2/3)?'let':'·';
    if(fs.every(function(x){return near(x*8)})) return at(f,0.5)?'&':at(f,0.25)?'e':at(f,0.75)?'a':'·';
    return at(f,0.5)?'&':'·';
  });
}

/* ---------- notation (SVG string) ---------- */
function f1(x){return Math.round(x*10)/10}
function ln(x1,y1,x2,y2,c){return '<line class="'+c+'" x1="'+f1(x1)+'" y1="'+f1(y1)+'" x2="'+f1(x2)+'" y2="'+f1(y2)+'"/>'}
function rc(x,y,w,h){return '<rect class="bm" x="'+f1(x)+'" y="'+f1(y)+'" width="'+f1(Math.max(w,0))+'" height="'+h+'"/>'}
function ell(x,y,rx,ry,c){return '<ellipse class="'+c+'" cx="'+f1(x)+'" cy="'+f1(y)+'" rx="'+rx+'" ry="'+ry+'" transform="rotate(-20 '+f1(x)+' '+f1(y)+')"/>'}
function gw(n){return n.grace==='d'?25:n.grace==='f'?16:0}
function aw(n){return Math.max(16,26*Math.pow(n.dur/0.25,0.62))+(n.dot?5:0)}

function graceSvg(n,x,Y){
  var h=OPP[n.hand],s='';
  if(n.grace==='f'){
    var gx=x-13.5,gs=gx+3.3;
    s+=ell(gx,Y-1,3.6,2.6,'hd g')+ln(gs,Y-2,gs,Y-25,'gst');
    s+='<path class="fl" d="M'+f1(gs)+' '+(Y-25)+'c1 4 6 5 5 10"/>'+ln(gs-4,Y-11,gs+5,Y-19,'gsl');
    s+='<path class="tie" d="M'+f1(gx-1)+' '+(Y+4)+'Q'+f1((gx+x)/2)+' '+(Y+11)+' '+f1(x-4)+' '+(Y+5)+'"/>';
    s+='<text class="lt g l'+h+'" x="'+f1(gx)+'" y="'+(Y+30)+'">'+h+'</text>';
  } else {
    var g1=x-22,g2=x-13.5,s1=g1+3.3,s2=g2+3.3;
    s+=ell(g1,Y-1,3.6,2.6,'hd g')+ell(g2,Y-1,3.6,2.6,'hd g')+ln(s1,Y-2,s1,Y-24,'gst')+ln(s2,Y-2,s2,Y-24,'gst');
    s+=rc(s1,Y-25,s2-s1,2.2)+rc(s1,Y-21.4,s2-s1,2.2);
    s+='<path class="tie" d="M'+f1(g1-1)+' '+(Y+4)+'Q'+f1((g1+x)/2)+' '+(Y+12)+' '+f1(x-4)+' '+(Y+5)+'"/>';
    s+='<text class="lt g l'+h+'" x="'+f1(g1)+'" y="'+(Y+30)+'">'+h+'</text><text class="lt g l'+h+'" x="'+f1(g2+1)+'" y="'+(Y+30)+'">'+h+'</text>';
  }
  return s;
}

function notation(p,opt){
  opt=opt||{};
  var notes=p.notes,W=Math.max(240,opt.width||640),M=12,GAP=10,LH=100,TOP=60;
  var bw=p.beams.map(function(b){return b.reduce(function(s,i){return s+gw(notes[i])+aw(notes[i])},0)});
  var lines=[],cur=[],cw=0;
  bw.forEach(function(w,gi){
    var add=w+(cur.length?GAP:0);
    if(cur.length&&cw+add>W-2*M){lines.push(cur);cur=[];cw=0;add=w}
    cur.push(gi);cw+=add;
  });
  if(cur.length) lines.push(cur);
  var X=[],ends=[];
  lines.forEach(function(lg,li){
    var Y=TOP+li*LH,x=M;
    lg.forEach(function(gi,k){
      if(k) x+=GAP;
      p.beams[gi].forEach(function(i){var n=notes[i];x+=gw(n);X[i]={x:x+7,Y:Y,line:li};x+=aw(n)});
    });
    ends.push(x);
  });
  var width=Math.ceil(Math.max.apply(null,ends)+M),height=TOP+(lines.length-1)*LH+40;
  var beamed=[],runs=[];
  p.beams.forEach(function(b){
    var run=[];
    b.concat([-1]).forEach(function(i){
      var ok=i>=0&&!notes[i].rest&&LV[notes[i].val]>=1;
      if(ok){run.push(i);return}
      if(run.length>1){runs.push(run);run.forEach(function(j){beamed[j]=true})}
      run=[];
    });
  });
  function sx(i){return X[i].x+5.6}
  var out=[];
  lines.forEach(function(lg,li){var Y=TOP+li*LH;out.push(ln(M-6,Y,ends[li]+2,Y,'st'))});
  notes.forEach(function(n,i){
    var P=X[i],x=P.x,Y=P.Y,s0=x+5.6,top=Y-34,g=gw(n);
    var s='<g class="nt" data-n="'+i+'"><rect class="hl" x="'+f1(x-10-g)+'" y="'+(Y-55)+'" width="'+f1(20+g)+'" height="94" rx="5"/>';
    if(n.rest){
      s+='<g class="rs"><circle cx="'+f1(x)+'" cy="'+(Y-6)+'" r="2.5"/><path d="M'+f1(x+0.5)+' '+(Y-4.5)+'Q'+f1(x+4)+' '+(Y-3)+' '+f1(x+6)+' '+(Y-8)+'L'+f1(x+1.5)+' '+(Y+8)+'"/></g>';
    } else {
      if(n.grace) s+=graceSvg(n,x,Y);
      s+=ell(x,Y,6,4.3,'hd'+(n.val<=2?' op':''));
      s+=ln(s0,Y-1.5,s0,top,'stem');
      if(n.dot) s+='<circle class="dt" cx="'+f1(x+10.5)+'" cy="'+(Y-2.5)+'" r="1.8"/>';
      if(!beamed[i]) for(var k=0;k<LV[n.val];k++) s+='<path class="fl" d="M'+f1(s0)+' '+(top+k*7)+'c1 6 9 7 8 15"/>';
      if(n.roll) for(var k2=0;k2<LV[n.roll]-LV[n.val];k2++){var yy=Y-13-k2*5;s+=ln(s0-4.5,yy+3,s0+4.5,yy-3,'sl')}
      if(n.buzz) s+='<path class="zz" d="M'+f1(s0-4)+' '+(Y-21)+'h8l-8 8h8"/>';
      if(n.acc) s+='<path class="ac" d="M'+f1(x-5)+' '+(top-13.5)+'L'+f1(x+5)+' '+(top-10)+'L'+f1(x-5)+' '+(top-6.5)+'"/>';
      s+='<text class="lt l'+n.hand+'" x="'+f1(x)+'" y="'+(Y+30)+'">'+n.hand+'</text>';
    }
    out.push(s+'</g>');
  });
  runs.forEach(function(run){
    var top=X[run[0]].Y-34;
    for(var lv=1;lv<=3;lv++){
      var y=top+(lv-1)*7;
      run.forEach(function(a,j){
        if(LV[notes[a].val]<lv) return;
        var nb=j+1<run.length&&LV[notes[run[j+1]].val]>=lv,pb=j>0&&LV[notes[run[j-1]].val]>=lv;
        if(nb) out.push(rc(sx(a)-0.6,y,sx(run[j+1])-sx(a)+1.2,4.2));
        else if(!pb){
          var right=j===0?true:j===run.length-1?false:notes[run[j-1]].dur<=notes[run[j+1]].dur;
          out.push(rc(right?sx(a)-0.6:sx(a)-8.6,y,9.2,4.2));
        }
      });
    }
  });
  p.tuplets.forEach(function(t){
    var a=X[t.from],cx=(sx(t.from)+sx(t.to))/2,y=a.Y-39;
    for(var i=t.from;i<=t.to;i++) if(notes[i].acc&&Math.abs(X[i].x-cx)<11) y-=12;
    out.push('<text class="tn" x="'+f1(cx)+'" y="'+y+'">'+t.n+'</text>');
  });
  if(opt.rc) p.beams.forEach(function(b){
    var first=b.filter(function(i){return notes[i].roll})[0];
    if(first==null) return;
    var cnt=b.reduce(function(s,i){var n=notes[i];return s+(n.rest?0:n.roll?Math.round(n.dur/(4/n.roll)):1)},0);
    out.push('<text class="rcn" x="'+f1(X[first].x-4)+'" y="'+(X[first].Y-41)+'">'+cnt+'</text>');
  });
  notes.forEach(function(n,i){
    if(!n.tie||i+1>=notes.length||X[i+1].line!==X[i].line) return;
    var x1=X[i].x+4,x2=X[i+1].x-4,Y=X[i].Y;
    out.push('<path class="tie" d="M'+f1(x1)+' '+(Y+7)+'Q'+f1((x1+x2)/2)+' '+(Y+17)+' '+f1(x2)+' '+(Y+7)+'"/>');
  });
  var sc=opt.scale||1;
  return {width:width,height:height,lines:lines.length,
    svg:'<svg class="nsvg" viewBox="0 0 '+width+' '+height+'" style="width:'+Math.round(width*sc)+'px" role="img" aria-label="'+(opt.label||'Notation')+'">'+out.join('')+'</svg>'};
}

/* ---------- search ---------- */
var NUMS={one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9};
var NW=[['seventeen',17],['sixteen',16],['fifteen',15],['fourteen',14],['thirteen',13],['twelve',12],['eleven',11],['ten',10],['nine',9],['eight',8],['seven',7],['six',6],['five',5],['four',4],['three',3],['two',2],['one',1]];
function norm(s){
  s=String(s).toLowerCase().replace(/[‐-―_\-]/g,' ').replace(/no\.\s*/g,' ').replace(/[^a-z0-9 ]+/g,' ');
  s=s.replace(/\btwenty\s*(one|two|three|four|five|six|seven|eight|nine)\b/g,function(m,a){return String(20+NUMS[a])}).replace(/\btwenty\b/g,'20');
  NW.forEach(function(w){s=s.replace(new RegExp('\\b'+w[0]+'\\b','g'),String(w[1]))});
  return s.replace(/\s+/g,' ').trim();
}
function score(r,q){
  var nq=norm(q);
  if(!nq) return 0;
  var names=[r.name].concat(r.aka||[]).map(norm);
  var words=names.join(' ').split(' ').concat([String(r.n)]),joined=names.join('').replace(/ /g,'');
  var ok=nq.split(' ').every(function(t){return /^\d+$/.test(t)?words.indexOf(t)>=0:joined.indexOf(t)>=0});
  if(!ok) return -1;
  if(names.indexOf(nq)>=0) return 3;
  if(names.some(function(n){return n.indexOf(nq)===0})) return 2;
  return 1;
}
function search(list,q){
  return list.map(function(r){return {r:r,s:score(r,q)}})
    .filter(function(x){return x.s>=0})
    .sort(function(a,b){return b.s-a.s||a.r.n-b.r.n})
    .map(function(x){return x.r});
}

/* ---------- music phrase: one bar of time plus a fill, or a groove ---------- */
var TOMS=['sn','t1','t2','ft'],ACC=['t1','t2','ft'],SPLIT={'split-hh':'hh','split-ride':'rd','split-ft':'ft'};
function phrase(r,p,kit){
  var comp=r.m==='c',len=p.len,bar=comp?6:(4%len===0?4:3),st=strokes(p),nb=p.beams.length,fill=[];
  if(len<=bar+1e-9){
    var reps=Math.round(bar/len);
    for(var k=0;k<reps;k++) st.forEach(function(s){fill.push(ext(s,{b:rnd(s.b+k*len),beam:s.beam+k*nb,key:k+':'+s.note}))});
  } else st.forEach(function(s){if(s.b<bar-1e-9) fill.push(ext(s,{key:'0:'+s.note}))});
  var used=[];fill.forEach(function(s){if(used.indexOf(s.beam)<0) used.push(s.beam)});
  var G=used.length,map=r.mu.map,av={},ai=0;
  fill.forEach(function(s){
    var n=p.notes[s.note],v='sn';
    if(map==='around'){var gi=used.indexOf(s.beam);v=G===2?['t1','ft'][gi]:TOMS[Math.min(3,Math.floor(gi*4/G))]}
    else if(map==='accents'&&n.acc){if(!(s.key in av)) av[s.key]=ACC[ai++%3];v=av[s.key]}
    else if(SPLIT[map]) v=s.h==='R'?SPLIT[map]:'sn';
    s.v=v;
  });
  var ev=[],bars;
  function add(b,v,h,lvl){ev.push({b:rnd(b),v:v,h:h,lvl:lvl,g:0})}
  var kicks=comp?[0,3]:[0,2];
  if(r.mu.k==='fill'){
    for(var b=0;b<bar-1e-9;b=rnd(b+0.5)) add(b,b===0?'cr':'hh','R',b===0?'accent':'tap');
    (comp?[1.5,4.5]:[1,3]).forEach(function(x){if(x<bar) add(x,'sn','L','accent')});
    kicks.forEach(function(x){if(x<bar) add(x,'k','F','accent')});
    fill.forEach(function(s){ev.push(ext(s,{b:rnd(s.b+bar)}))});
    add(bar,'k','F','accent');
    bars=[{from:0,to:bar,label:'Time'},{from:bar,to:2*bar,label:'Fill'}];
  } else {
    fill.forEach(function(s){ev.push(s)});
    kicks.forEach(function(x){if(x<bar) add(x,'k','F','accent')});
    bars=[{from:0,to:bar,label:'Groove'}];
  }
  if(!kit){ev=ev.filter(function(e){return e.v!=='k'});ev.forEach(function(e){e.v='pad'})}
  ev.sort(function(a,b){return a.b-b.b||b.g-a.g});
  return {len:bars[bars.length-1].to,unit:comp?1.5:1,bar:bar,events:ev,bars:bars};
}

/* ---------- timing: tempo map plus event sequence, shared by every player ---------- */
function Transport(spb,t0){this.ab=0;this.at=t0;this.spb=spb}
Transport.prototype.time=function(b){return this.at+(b-this.ab)*this.spb};
Transport.prototype.beatAt=function(t){return this.ab+(t-this.at)/this.spb};
Transport.prototype.retempo=function(b,spb){this.at=this.time(b);this.ab=b;this.spb=spb};

/* track = {len, unit, events:[{b,...}] sorted, countIn, loop (bool or fn), offset, passes} */
function Seq(tr){this.tr=tr;this.ci=0;this.pass=-1;this.i=0;this.ended=false;this.pre=(tr.countIn||0)*tr.unit;this.off=tr.offset||0}
Seq.prototype.ps=function(p){return rnd(this.pre+p*this.tr.len-this.off)};
Seq.prototype.next=function(){
  var tr=this.tr;
  if(this.ci<(tr.countIn||0)){var k=this.ci++;return {kind:'count',n:k,abs:rnd(k*tr.unit)}}
  if(this.pass<0){
    this.pass=0;this.i=0;
    while(this.i<tr.events.length&&tr.events[this.i].b<this.off-1e-9) this.i++;
    return {kind:'pass',pass:0,abs:rnd(this.pre)};
  }
  if(this.i<tr.events.length){var e=tr.events[this.i++];return {kind:'ev',ev:e,pass:this.pass,abs:rnd(this.ps(this.pass)+e.b)}}
  if(this.ended) return null;
  var lp=typeof tr.loop==='function'?tr.loop():tr.loop;
  if(!lp||(tr.passes&&this.pass+1>=tr.passes)){this.ended=true;return {kind:'end',abs:this.ps(this.pass+1)}}
  this.pass++;this.i=0;
  return {kind:'pass',pass:this.pass,abs:this.ps(this.pass)};
};

/* Hands out events whose time falls inside the look-ahead window. A tempo change
   takes effect at the look-ahead horizon: queued notes keep their times and no
   later note can land in the past. */
function Scheduler(o){this.o=o;this.tr=new Transport(o.spb,o.t0);this.seq=new Seq(o.track);this.nx=this.seq.next();this.last=null}
Scheduler.prototype.pump=function(now,fire){
  var look=this.o.look||0.3;
  while(this.nx){
    var e=this.nx;
    if(e.kind==='pass'&&!e.seen){
      e.seen=true;
      if(this.o.program){
        var s=this.o.program(e.pass);
        if(s==null) e=this.nx={kind:'end',abs:e.abs};
        else if(Math.abs(s-this.tr.spb)>1e-12) this.tr.retempo(e.abs,s);
      }
    }
    var t=this.tr.time(e.abs);
    if(t>now+look) return true;
    fire(e,t,this.tr.spb);this.last=e.abs;
    this.nx=e.kind==='end'?null:this.seq.next();
  }
  return false;
};
Scheduler.prototype.setSpb=function(s,now){
  var tr=this.tr,b=this.last==null?tr.ab:this.last;
  if(now!=null&&this.nx){var h=Math.min(tr.beatAt(now+(this.o.look||0.3)),this.nx.abs);if(h>b) b=h}
  tr.retempo(b,s);
};

var api={OPP:OPP,rnd:rnd,parse:parse,mirror:mirror,strokes:strokes,sticking:sticking,countLabels:countLabels,
  notation:notation,norm:norm,score:score,search:search,phrase:phrase,Transport:Transport,Seq:Seq,Scheduler:Scheduler};
if(typeof module!=='undefined'&&module.exports) module.exports=api; else root.RudCore=api;
})(this);
