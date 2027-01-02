// Draws the cat: 8 stages, and a column for every drawing of it, one sheet per coat. node tools/cat/draw.mjs <out folder> [preview.png]
import{B,mix}from'./pixels.mjs';
const C=48,G=44,OUT='#080a14',INK='#10131f';
export const POSES=['idle','idle2','blink','happy','sleep','walk','walk2','wash','wash2','stretch','yawn','loaf','loaf2','crouch','crouch2','leap','bat','bat2','roll','roll2','look','eat','eat2'];
// The moving pictures, drawn in the second half of this file. src/creature/moves.ts says how they are played.
export const MORE=[...'01234567'].map(i=>'walk-'+i).concat([...'012345'].map(i=>'run-'+i),[...'012345'].map(i=>'sit-'+i),'ear','jump-up','jump-down','stand-0','stand-1','rise','settle','bow','bow-claws','hind','yawn-0','ear-wash','ear-wash-2','scratch','scratch-2','scratch-3','knead','knead-2','sleep-2','flop','flop-2','flop-3','wiggle','wiggle-2','bat-up','roll-3','roll-4','back','up','down','eat-3',[...'0123'].map(i=>'climb-'+i),'held','held-2','held-3','push','push-2').flat();
export const STAGES=['box','kitten','young','cat','runner','scholar','keeper','lantern'];
const pal=(b,l,d,x={})=>({b,l,d,m:l,e:'#c3cc6a',n:'#c98a8a',ear:d,...x});
const GREY={b:'#4b4b57',l:'#6b6b79',d:'#34343e'};
// A recolour: pixels of the base fur inside a shape become another fur, keeping their light and shade.
const dye=(r,c,to,inside)=>r.map((v,x,y)=>v&&inside(x,y)?(v==c.b?to.b:v==c.l?to.l:v==c.d?to.d:v):v);
const oval=(cx,cy,rx,ry)=>(x,y)=>((x-cx)/rx)**2+((y-cy)/ry)**2<=1;
const bands=(b,c)=>dye(b,c,{b:c.s,l:c.b,d:c.s},(x,y)=>(x+(y>>2))%4==0);
export const COATS={
 // White, grey over both eyes with a white blaze, a grey smudge to the nose, two spots on the side, grey tail
 patches:{...pal('#dcdee6','#f8f7f4','#a4a8bb',{n:'#2c2c35',ear:'#dfa49c',e:'#b9c46a',tail:GREY}),
  head(h,c,x,y,r,ry){dye(h,c,GREY,(a,b)=>(a<x-r*.15&&b<y-ry*.5)||oval(x+r*.6,y-ry*.42,r*.56,ry*.78)(a,b)||(a>x+r*.1&&b<y-ry*.8));dye(h,c,GREY,oval(x-r*.28,y+ry*.05,r*.26,ry*.5))},nose(h,x,y,r,ry){h.rect(Math.round(x)-2,Math.round(y+ry*.3),3,2,GREY.b)},
  body(b,c,x,y,rx,ry){dye(b,c,GREY,oval(x+rx*.38,y-ry*.35,rx*.34,ry*.5));dye(b,c,GREY,oval(x-rx*.18,y-ry*.55,rx*.26,ry*.42))}},
 night:pal('#3d466b','#66719c','#272e4c',{e:'#f2b066',tint:1}),
 black:pal('#2a2b35','#555868','#191a21',{e:'#d8c04f',n:'#4a4450'}),
 tuxedo:{...pal('#2a2b35','#555868','#191a21',{n:'#d08f8f',paw:'#eceae6',e:'#b9c46a'}),
  head(h,c,x,y,r,ry){dye(h,c,{b:'#eceae6',l:'#ffffff',d:'#b4b6c2'},(a,b)=>oval(x-1,y+ry*.62,r*.55,ry*.5)(a,b)||(Math.abs(a-x+.5)<1&&b>y-ry*.4))},
  body(b,c,x,y,rx,ry,p){dye(b,c,{b:'#eceae6',l:'#ffffff',d:'#b4b6c2'},p=='sit'?oval(x-rx*.45,y-ry*.2,rx*.42,ry*.6):oval(x-rx*.7,y+ry*.5,rx*.5,ry*.6))}},
 grey:pal('#7b8294','#a6adbd','#555b6c',{e:'#e0b04e',n:'#5b5560'}),
 tabby:{...pal('#8a7a68','#b3a28b','#63564a',{s:'#54483e',e:'#b9c46a',m:'#d9cdb9'}),head:stripeHead,body:bands},
 ginger:{...pal('#cf8344','#eeb277','#9a5a2c',{s:'#a9602d',e:'#c3cc6a',m:'#f4dcc0',paw:'#f4dcc0'}),head:stripeHead,body:bands},
 cream:{...pal('#dccbb2','#f3e8d5','#b09c82',{e:'#86b9e6',n:'#4a3a36',ear:'#4f4038',tail:{b:'#5f4c42',l:'#806a5d',d:'#43352e'},paw:'#5f4c42'}),
  head(h,c,x,y,r,ry){dye(h,c,{b:'#5f4c42',l:'#806a5d',d:'#43352e'},(a,b)=>oval(x-.5,y+ry*.25,r*.6,ry*.6)(a,b)||b<y-ry*.85)}},
 tortie:{...pal('#2f2b31','#58505a','#1d1a1f',{e:'#d8c04f'}),
  head(h,c,x,y,r){dye(h,c,{b:'#c77a3f',l:'#e6a66c',d:'#8f532a'},(a,b)=>a>x&&(a+b)%7<6)},
  body(b,c,x,y,rx,ry){const o={b:'#c77a3f',l:'#e6a66c',d:'#8f532a'};dye(b,c,o,oval(x+rx*.3,y-ry*.3,rx*.35,ry*.45));dye(b,c,o,oval(x-rx*.4,y+ry*.2,rx*.3,ry*.4));dye(b,c,{b:'#d8c9b4',l:'#efe5d6',d:'#a5978a'},oval(x-rx*.05,y-ry*.65,rx*.15,ry*.25))}},
};
function stripeHead(h,c,x,y,r,ry){dye(h,c,{b:c.s,l:c.s,d:c.s},(a,b)=>b<y-ry*.35&&b>y-ry*1.05&&(Math.abs(Math.round(a-x))==0||Math.abs(Math.round(a-x))==3));dye(h,c,{b:c.m,l:c.m,d:c.m},oval(x-1,y+ry*.6,r*.42,ry*.34))}
const TINT={runner:{b:'#38566a',l:'#5f8698',d:'#22384a',ear:'#22384a'},scholar:{b:'#4b4f63',l:'#7a7f96',d:'#303345',ear:'#303345',e:'#9db8ff'},keeper:{b:'#5a4c55',l:'#8a7680',d:'#3b323b',ear:'#3b323b'},lantern:{b:'#8a95b8',l:'#c4cde6',d:'#5a6488',ear:'#5a6488',e:'#ffd08a'}};

const eye=(b,x,y,m,w,e)=>{
 if(m=='open'||m=='wide'||m=='side'){b.rect(x,y,w,3,e);if(m=='wide')b.rect(x+(w>3?1:0),y,w>3?2:2,3,INK);else b.rect(x+(m=='side'?0:1),y,w>3?2:1,3,INK);b.set(x+(m=='side'?w-1:0),y,mix(e,'#ffffff',.5))}
 else if(m=='blink')b.rect(x,y+1,w,1,INK);
 else{const u=m=='happy';b.set(x,y+(u?1:2),INK);b.set(x+w-1,y+(u?1:2),INK);b.rect(x+1,y+(u?0:3),w-2,1,INK)}};
function head(x,y,r,c,m,st,o={}){const b=new B(C,C),ry=r*.84,ew=Math.max(3,Math.round(r*.42)),eh=Math.round(r*.85)*(o.flat?.45:1),shut=m!='open'&&m!='wide'&&m!='side';
 for(const s of[-1,1]){const ex=x+s*r*(o.flat?.72:.58);const F=o.flick&&s>0;b.poly([[ex-ew,y-ry*.45],[ex+s*ew*(F?1.5:.5),y-ry-eh*(F?.35:.75)],[ex+ew,y-ry*.45]],s<0?c.l:c.b)}
 b.ell(x,y,r,ry,c.b,{l:c.l,d:c.d});c.head?.(b,c,x,y,r,ry);
 for(const s of[-1,1]){const ex=x+s*r*(o.flat?.72:.58);if(!(o.flick&&s>0))b.poly([[ex-ew*.35,y-ry*.55],[ex+s*ew*.35,y-ry-eh*.3],[ex+ew*.45,y-ry*.55]],c.ear)}
 c.nose?.(b,x,y,r,ry);
 // a closed eye on dark fur needs a lighter line to be seen
 const w=r>8?4:3,L=Math.round(x-r*.62),R=Math.round(x+r*.62-w+1),Y=Math.round(y-1);
 const ink=(X)=>{const t=new B(C,C);eye(t,X,Y,m,w,c.e);if(shut)t.map(v=>v&&dark(b.get(X+1,Y+1))?'#8f93a6':v);b.put(t,0,0)};ink(L);ink(R);
 b.rect(Math.round(x)-1,Math.round(y+ry*.42),2,1,c.n);if(o.mouth)b.rect(Math.round(x)-2,Math.round(y+ry*.6),3,o.mouth,'#9c3f4d');if(o.tongue)b.rect(Math.round(x)-1,Math.round(y+ry*.42)+1,2,2,'#e58a94');
 const fr=dark(c.b)?'#c9d3ee':'#3d4468';if(st=='scholar')for(const X of[L-1,R-1]){b.rect(X,Y-1,w+2,1,fr);b.rect(X,Y+3,w+2,1,fr);b.rect(X,Y,1,3,fr);b.rect(X+w+1,Y,1,3,fr)}
 b.outline(OUT);return b}
const dark=v=>{if(!v)return false;const n=parseInt(v.slice(1),16);return((n>>16)*.3+((n>>8)&255)*.59+(n&255)*.11)<110};
function wear(b,st,x,y,r){const w=Math.round(r*1.5),X=Math.round(x-w/2),Y=Math.round(y+r*.8);
 if(st=='young'||st=='cat')b.rect(X,Y,w,1,'#f2b066');
 if(st=='runner'){b.rect(X,Y,w,2,'#d9566a');b.rect(X,Y,w,1,'#f0808c')}
 if(st=='keeper'){b.rect(X,Y,w+1,3,'#8c3a45');b.rect(X,Y,w+1,1,'#b4535c');b.rect(X+w-3,Y+3,3,4,'#8c3a45')}
 if(st=='lantern'){b.rect(X,Y,w,1,'#4b3a3a');b.rect(x-2,Y+1,5,6,'#3a2c30');b.rect(x-1,Y+2,3,4,'#ffd08a');b.set(x,Y+3,'#fff6de')}}
const curve=a=>Array.from({length:22},(_,i)=>{const t=i/21,u=1-t;return[u*u*a[0]+2*u*t*a[2]+t*t*a[4],u*u*a[1]+2*u*t*a[3]+t*t*a[5]]});
const tail=(b,a,r,c)=>{const t=c.tail||c;curve(a).forEach(([x,y])=>b.ell(x,y,r,r,t.b,{l:t.l,d:t.d}));if(c.s)curve(a).forEach(([x,y],i)=>{if(i%6>3)b.ell(x,y,r*.9,r*.9,c.s)})};
function sit(f,c,k,st,tr){const b=new B(C,C),br=8.5*k,bh=10.5*k,hr=8.5*(k<.8?.82:k<.95?.92:1),hy=G-bh*2-hr*.28+(f=='idle2'?1:0),tx=25+br*.7,paw=c.paw||c.l;
 const up=f=='happy'||f=='bat'||f=='bat2';tail(b,up?[tx,G-3,tx+13*k,G-4,tx+(f=='bat2'?10:8)*k,G-20*k]:[tx,G-3,tx+13*k,G-1,tx+(f=='idle2'?10:9)*k,G-12*k],tr,c);
 b.ell(25,G-bh*.78,br,bh*.8,c.b,{l:c.l,d:c.d});b.ell(23,G-bh*1.25,br*.72,bh*.62,c.b,{l:c.l});c.body?.(b,c,25,G-bh*.78,br,bh*.8,'sit');
 const wash=f=='wash'||f=='wash2',bat=f=='bat'||f=='bat2';
 for(const x of[19,24]){if(x==19&&(wash||bat))continue;b.rect(x,G-bh*.75,3,bh*.75,x<20?c.l:c.b);b.rect(x-1,G-2,4,2,paw)}b.rect(23,G-bh*.6,1,bh*.6,c.d);
 if(bat){const d=f=='bat'?-6*k:3;b.poly([[18,G-bh*1.05],[21,G-bh*.7],[10,G-bh*.55+d],[9,G-bh*.9+d]],c.l);b.ell(9,G-bh*.72+d,2,2,paw)}
 b.outline(OUT);const hx=wash?21:bat?21:f=='look'?21:22,y=hy+(wash?(f=='wash'?2:3):0),m={blink:'blink',happy:'happy',yawn:'sleep',wash:'blink',wash2:'blink',bat:'wide',bat2:'wide',look:'side'}[f]||'open';
 b.put(head(hx,y,hr,c,m,st,{mouth:f=='yawn'?3:0,tongue:wash}),0,0);wear(b,st,hx,y,hr);
 if(wash){const p=new B(C,C),e=f=='wash'?0:-2;p.poly([[20,G-bh*.95],[23,G-bh*.7],[18,y+hr*.75+e],[14,y+hr*.9+e]],c.l);p.ell(16,y+hr*.72+e,2.4,2,paw);p.outline(OUT);b.put(p,0,0)}
 return b}
function loaf(f,c,k,st,tr){const b=new B(C,C);b.ell(26,G-7*k,14*k,7.4*k,c.b,{l:c.l,d:c.d});c.body?.(b,c,26,G-7*k,14*k,7.4*k,'loaf');const s=f=='sleep';tail(b,s?[26+13*k,G-4,26,G+1,26-10*k,G-2]:[26+12*k,G-3,26+16*k,G-2,26+17*k,G-8*k],s?2.1:tr,c);b.outline(OUT);const r=7.6*(k<.8?.85:1),x=26-9*k,y=G-(s?7.5:13)*k;b.put(head(x,y,r,c,s?'sleep':f=='loaf'?'open':'blink',st),0,0);if(!s)wear(b,st=='lantern'?'cat':st,x,y,r);return b}
function walk(c,k,n,st,tr){const b=new B(C,C),L=9*k,y=G-L-4*k,paw=c.paw||null;tail(b,[26+11*k,y-1,26+17*k,y-4,26+(n?15:17)*k,y-15*k],tr,c);
 (n?[[-9,-2],[-5,2],[7,-1],[11,2]]:[[-9,2],[-5,-2],[7,2],[11,-2]]).forEach(([x,d],i)=>{for(let j=0;j<L+2;j++)b.rect(26+x*k+d*j/L,y+2+j,Math.max(2,3*k|0),1,j>L-1&&paw?paw:i%2?c.d:c.b)});
 b.ell(26,y,13*k,5.4*k,c.b,{l:c.l,d:c.d});c.body?.(b,c,26,y,13*k,5.4*k,'walk');b.outline(OUT);const r=7.6*(k<.8?.85:1);b.put(head(26-12*k,y-6*k,r,c,'open',st),0,0);wear(b,st=='lantern'?'cat':st,26-12*k,y-6*k,r);return b}
// front end low, back end high: a long stretch, or ready to pounce
function low(f,c,k,st,tr){const b=new B(C,C),S=f=='stretch',r=7.6*(k<.8?.85:1),w=f=='crouch2'?1:0,ry=(S?15:10.5)*k+w,paw=c.paw||c.l,rx=26+8*k;
 tail(b,S?[rx+5*k,G-ry-1,rx+13*k,G-ry-4,rx+9*k,G-ry-15*k]:[rx+5*k,G-5,rx+14*k,G-3,rx+12*k,G-(w?13:9)*k],tr,c);
 b.rect(rx+1,G-ry,4*k,ry,c.d);b.rect(rx-4*k,G-ry,4*k,ry,c.b);b.rect(rx-5*k,G-2,5*k,2,paw);
 for(let i=0;i<=14;i++){const t=i/14;b.ell(26-8*k+16*k*t,G-5*k-(ry-5*k)*t*t,(5+t)*k,(4.6+t)*k,c.b)}
 b.map((v,x,y)=>v==c.b?(b.get(x,y-1)==null||b.get(x,y-2)==null?c.l:b.get(x,y+2)==null&&y<G-2?c.d:v):v);c.body?.(b,c,27,G-ry*.72,12*k,6.5*k,'low');
 const fx=26-(S?20:17)*k;b.rect(fx,G-3,12*k,3,c.l);b.rect(fx-1,G-3,3,3,paw);b.outline(OUT);const E=f=='eat'||f=='eat2',x=26-(S?10:11)*k,y=G-(S?8:E?(f=='eat'?8:7):9)*k;b.put(head(x,y,r,c,S?'happy':E?'blink':'wide',st,{flat:S,tongue:f=='eat2'}),0,0);return b}
function leap(c,k,st,tr){const b=new B(C,C),y=27,paw=c.paw||c.l;tail(b,[26+10*k,y+2,26+18*k,y+2,26+19*k,y-5*k],tr,c);
 b.poly([[26-8*k,y],[26-5*k,y+4],[26-18*k,y+3],[26-18*k,y]],c.l);b.rect(26-20*k,y,3,3,paw);b.poly([[26+5*k,y+1],[26+11*k,y],[26+18*k,y+11*k],[26+14*k,y+12*k]],c.d);b.rect(26+14*k,y+11*k,4,2,paw);
 b.ell(26,y,13*k,5.2*k,c.b,{l:c.l,d:c.d});c.body?.(b,c,26,y,13*k,5.2*k,'walk');b.outline(OUT);const r=7.6*(k<.8?.85:1);b.put(head(26-11*k,y-5*k,r,c,'wide',st),0,0);wear(b,st=='lantern'?'cat':st,26-11*k,y-5*k,r);return b}
function roll(c,k,n,st,tr,lean){const b=new B(C,C),y=G-6*k,paw=c.paw||c.l;tail(b,[26+11*k,G-3,26+18*k,G-2,26+19*k,G-(n?10:5)*k],tr,c);b.ell(27,y,13*k,6.2*k,c.b,{l:c.l,d:c.d});c.body?.(b,c,27,y+4*k,13*k,6.2*k,'roll');
 [[-5,n?-2:1],[0,n?1:-2],[7,n?2:-1],[11,n?-1:2]].forEach(([x,d],i)=>{const h=8*k;for(let j=0;j<h;j++)b.rect(26+x*k+d*j/h,y-4*k-j,3,1,i%2?c.b:c.l);b.rect(26+x*k+d-.5,y-4*k-h-1,4,2,paw)});
 b.outline(OUT);const r=7.6*(k<.8?.85:1);const h=head(24,20,r,c,'happy',st),t=new B(C,C);const a=lean??(n?-1.25:-1.05),cs=Math.cos(a),sn=Math.sin(a),tx=26-12*k,ty=G-7*k;
 for(let j=0;j<C;j++)for(let i=0;i<C;i++){const X=i-tx,Y=j-ty,v=h.get(Math.round(24+X*cs+Y*sn),Math.round(20-X*sn+Y*cs));if(v&&v!=OUT)t.set(i,j,v)}t.outline(OUT);b.put(t,0,0);return b}
// The first stage: a box that looks out, shuffles about on hidden paws, and ducks
const box=(f,c)=>{const b=new B(C,C),mv=/walk|leap|crouch/.test(f),lift=f=='walk'||f=='walk2'?4:f=='leap'?8:0,tilt=f=='walk2'?1:0,hide=f=='sleep'||f=='loaf2',up={happy:1,stretch:4,yawn:2,look:2,idle2:1,bat:2,bat2:2,roll:3,roll2:1,crouch:-5,crouch2:-4,loaf:-4,eat2:-1}[f]||0;
 if(mv)for(const[x,d]of[[14,0],[19,1],[28,1],[33,0]]){const h=(d^tilt)?1:0;b.rect(x,G-lift-1,4,lift+1-h-(f=='leap'?4:0),c.l)};
 b.outline(OUT);
 if(!hide)b.put(head(23.5,24-up-lift,8,c,{blink:'blink',happy:'happy',yawn:'sleep',stretch:'happy',wash:'blink',wash2:'blink',look:'side',bat:'wide',bat2:'wide',crouch:'wide',crouch2:'wide',roll:'happy',roll2:'happy',eat:'blink',eat2:'blink'}[f]||'open','box',{mouth:f=='yawn'?2:0}),0,0);
 const x=new B(C,C),Y=-lift;x.rect(9,29+Y,30,15,'#4f4653');x.rect(9,29+Y,30,1,'#85748a');x.rect(33,30+Y,6,14,'#3a3340');x.rect(20,30+Y,6,14,'#5c5160');x.rect(9,43+Y,30,1,'#2b2632');x.poly([[9,29+Y],[4,34+Y],[8,36+Y],[13,30+Y]],'#6a5d6d');x.poly([[39,29+Y],[44,33+Y],[40,36+Y],[35,30+Y]],'#453c4a');x.outline(OUT);b.put(x,0,0);
 if(f=='bat'||f=='bat2'){const p=new B(C,C);p.rect(11,f=='bat'?24:30,4,8,c.l);p.rect(11,f=='bat'?23:36,4,3,c.paw||c.l);p.outline(OUT);b.put(p,0,0)}
 return b};

// ---- The moving pictures ----
const HEAD=(k)=>7.6*(k<.8?.85:1);
/** A drawing turned about a point, a little at a time, with its outline drawn again. */
const turned=(h,cx,cy,a,tx=cx,ty=cy)=>{const t=new B(C,C),cs=Math.cos(a),sn=Math.sin(a);for(let j=0;j<C;j++)for(let i=0;i<C;i++){const X=i-tx,Y=j-ty,v=h.get(Math.round(cx+X*cs+Y*sn),Math.round(cy-X*sn+Y*cs));if(v&&v!=OUT)t.set(i,j,v)}return t.outline(OUT)};
/** Columns moved up or down in proportion, so that a body can slope without losing its light or patches. */
const slope=(b,x0,y0,x1,y1)=>{const t=new B(C,C);for(let x=0;x<C;x++){const d=Math.round(y0+(y1-y0)*Math.max(0,Math.min(1,(x-x0)/(x1-x0))));for(let y=0;y<C;y++){const v=b.get(x,y-d);if(v)t.set(x,y,v)}}return t};
const leg=(b,x0,y0,x1,y1,w,col,paw,bend=0)=>{const n=40,mx=(x0+x1)/2+bend,my=(y0+y1)/2;for(let i=0;i<=n;i++){const t=i/n,u=1-t,x=u*u*x0+2*u*t*mx+t*t*x1,y=u*u*y0+2*u*t*my+t*t*y1;b.rect(x-w/2,y,w,1,col)}b.rect(x1-w/2-1,y1-1,w+1,2,paw)};
/** On four feet, seen from the side. Feet are [x from the joint, height off the ground], near side first. */
function quad(c,k,st,tr,o){const b=new B(C,C),L=9*k,len=o.len||1,y=G-L-4*k+(o.y||0),F=o.front||0,R=o.rear||0,paw=c.paw,w=Math.max(2,3*k|0),sx=26-8.5*k*len,rx=26+8.5*k*len,T=o.tail||[17,-4,16,-15];
 tail(b,[rx+2.5*k,y+R-1,26+T[0]*k,y+R+T[1]*k,26+T[2]*k,y+R+T[3]*k],tr,c);
 const draw=([dx,up],X,Y,col,bend)=>leg(b,X,Y,X+dx*k,G-1-(up||0)*k,w,col,paw||col,bend*k);
 draw(o.hind[1],rx+1,y+R+1,c.d,2);draw(o.fore[1],sx+2,y+F+1,c.d,-(o.fore[1][1]||0)*.5);draw(o.hind[0],rx-2,y+R+1,c.b,2);draw(o.fore[0],sx-1,y+F+1,c.l,-(o.fore[0][1]||0)*.5);
 const t=new B(C,C);t.ell(26,y,13*k*len,(o.fat||5.4)*k,c.b,{l:c.l,d:c.d});c.body?.(t,c,26,y,13*k*len,(o.fat||5.4)*k,'walk');b.put(slope(t,sx,F,rx,R),0,0);b.outline(OUT);
 if(o.bare)return b;
 const r=HEAD(k),H=o.head||[0,0],x=26-12*k*len+H[0]*k,hy=y-6*k+F+H[1]*k;b.put(head(x,hy,r,c,o.m||'open',st,o.h),0,0);if(!o.h?.flat&&H[1]<5)wear(b,st=='lantern'?'cat':st,x,hy,r);return b}
// A foot is on the ground for three fifths of a step, going back, and in the air for the rest, going forward.
const step=(p,S,H)=>{p-=Math.floor(p);return p<.6?[-S+2*S*p/.6,0]:[S-2*S*(p-.6)/.4,H*Math.sin(Math.PI*(p-.6)/.4)]};
const strideOf=(c,k,i,st,tr)=>{const p=i/8,s=Math.sin(p*4*Math.PI);return quad(c,k,st,tr,{hind:[step(p,5,2.5),step(p+.5,5,2.5)],fore:[step(p+.25,5,3),step(p+.75,5,3)],y:s>.5?-.6:0,head:[-.5*Math.cos(p*4*Math.PI),s*.6],tail:[17,-4,16+1.8*Math.sin(p*2*Math.PI),-14.5+Math.cos(p*2*Math.PI)]})};
const GALLOP=[
 {len:1.16,y:-3,front:0,rear:0,hind:[[9,3],[11,5]],fore:[[-9,5],[-11,7]],tail:[17,-2,22,-4]},
 {len:1.08,y:-1,front:1.5,rear:-1.5,hind:[[7,6],[9,7]],fore:[[-5,0],[-8,2]],tail:[18,-4,21,-8]},
 {len:.95,y:0,front:1.5,rear:-2.5,hind:[[-1,6],[2,7]],fore:[[2,0],[-1,0]],tail:[17,-5,19,-11]},
 {len:.84,y:-2,front:0,rear:-1,hind:[[-8,3],[-6,4]],fore:[[7,3],[5,4]],tail:[17,-4,20,-9]},
 {len:.92,y:0,front:-2.5,rear:1.5,hind:[[-4,0],[-7,0]],fore:[[0,7],[-3,8]],tail:[17,-3,21,-6]},
 {len:1.06,y:-1,front:-2.5,rear:1,hind:[[4,0],[7,0]],fore:[[-6,8],[-8,9]],tail:[17,-2,22,-4]}];
/** Sitting up, with everything that can move on its own. */
function upright(c,k,st,tr,o={}){const b=new B(C,C),br=8.5*k,bh=10.5*k,hr=8.5*(k<.8?.82:k<.95?.92:1),by=o.breath||0,hy=G-bh*2-hr*.28+(o.hy||0),tx=25+br*.7,paw=c.paw||c.l,T=o.tail||[9,12];
 tail(b,[tx,G-3,tx+(T[2]||13)*k,G-1,tx+T[0]*k,G-T[1]*k],tr,c);
 b.ell(25,G-bh*.78,br+by,bh*.8,c.b,{l:c.l,d:c.d});b.ell(23,G-bh*1.25-by*.5,br*.72+by*.5,bh*.62,c.b,{l:c.l});c.body?.(b,c,25,G-bh*.78,br,bh*.8,'sit');
 for(const x of[19,24]){if(x==19&&o.arm)continue;b.rect(x,G-bh*.75,3,bh*.75,x<20?c.l:c.b);b.rect(x-1,G-2,4,2,paw)}b.rect(23,G-bh*.6,1,bh*.6,c.d);b.outline(OUT);
 const hx=22+(o.hx||0),h=o.tilt?turned(head(24,24,hr,c,o.m||'open',st,o.h),24,24,o.tilt,hx,hy):head(hx,hy,hr,c,o.m||'open',st,o.h);b.put(h,0,0);if(!o.tilt)wear(b,st,hx-(o.hx||0)*.5,hy,hr);
 const limb=(q,foot,r=2)=>{const p=new B(C,C);p.poly(q,c.l);p.ell(foot[0],foot[1],r+.4,r,paw);p.outline(OUT);b.put(p,0,0)};
 if(o.arm){const[ax,ay]=o.arm,X=hx+ax*hr,Y=hy+ay*hr,S=G-bh*1.05;limb([[19,S],[23,S+bh*.35],[X+2,Y+2],[X-1.5,Y+.5]],[X,Y])}
 if(o.kick){const[ax,ay]=o.kick,X=hx+ax*hr,Y=hy+ay*hr;limb([[28*1,G-bh*.75],[31,G-bh*.35],[X+2.5,Y+1],[X,Y-1]],[X+1,Y],1.8)}
 return b}
/** Curled up or lying down, and how full of air it is. */
function curled(c,k,tr,st,a){const b=new B(C,C);b.ell(26,G-7*k-a*.5,14*k,7.4*k+a*.5,c.b,{l:c.l,d:c.d});c.body?.(b,c,26,G-7*k-a*.5,14*k,7.4*k+a*.5,'loaf');tail(b,[26+13*k,G-4,26,G+1,26-10*k,G-2],2.1,c);b.outline(OUT);b.put(head(26-9*k,G-7.5*k,HEAD(k),c,'sleep',st),0,0);return b}
/** Flat out on its side. */
function flop(c,k,tr,st,a,tw){const b=new B(C,C),y=G-5*k,r=HEAD(k),paw=c.paw||c.l;tail(b,[26+11*k,G-3,26+18*k,G-1,26+(19-tw)*k,G-(3+tw*3)*k],tr,c);b.ell(27,y-a*.5,13*k,5.2*k+a*.5,c.b,{l:c.l,d:c.d});c.body?.(b,c,27,y-a*.5,13*k,5.2*k+a*.5,'loaf');b.outline(OUT);
 const p=new B(C,C);for(const[x,d]of[[2,-7-tw],[13,-9+tw]])leg(p,26+x*k,y+2*k,26+(x+d)*k,G-1,Math.max(2,2.2*k),c.l,paw);p.outline(OUT);b.put(p,0,0);
 b.put(turned(head(24,24,r,c,'sleep',st,{}),24,24,-.5,26-13*k,G-6.2*k),0,0);return b}
/** Front end down, back end up, by how much. */
function bow(c,k,tr,st,a,o={}){const q=new B(C,C),r=HEAD(k),paw=c.paw||c.l,rx=26+8*k,ry=(10.5+4.5*a)*k,w=o.sway||0;
 tail(q,[rx+5*k,G-ry-1,rx+13*k,G-ry-4*a,rx+(9+(o.tip||0))*k,G-ry-(3+12*a)*k],tr,c);
 q.rect(rx+1+w,G-ry,4*k,ry,c.d);q.rect(rx-4*k+w,G-ry,4*k,ry,c.b);q.rect(rx-5*k,G-2,5*k,2,paw);
 for(let i=0;i<=14;i++){const t=i/14;q.ell(26-8*k+(16*k+w)*t,G-5*k-(ry-5*k)*t*t,(5+t)*k,(4.6+t)*k,c.b)}
 q.map((v,x,y)=>v==c.b?(q.get(x,y-1)==null||q.get(x,y-2)==null?c.l:q.get(x,y+2)==null&&y<G-2?c.d:v):v);c.body?.(q,c,27,G-ry*.72,12*k,6.5*k,'low');
 const f=o.reach??17+3*a,[u1,u2]=o.paws||[0,0];for(const[dx,u,col]of[[3,u2,c.b],[0,u1,c.l]]){q.rect(26-(f-dx)*k,G-3-u,12*k,3,col);q.rect(26-(f-dx)*k-1,G-3-u,3,3,paw)}q.outline(OUT);
 q.put(head(26-(11-a)*k+(o.hx||0),G-(9-a+(o.up||0))*k,r,c,o.m||'wide',st,{flat:o.flat,...o.h}),0,0);return q}
/** Up a wall on its left: the walking body stood on end, with the head kept the right way up. */
function climb(c,k,st,tr,i){const p=i/4,a=x=>[5*Math.cos(2*Math.PI*(p+x)),Math.max(0,2.5*Math.sin(2*Math.PI*(p+x)))],w=quad(c,k,st,tr,{bare:1,y:2,hind:[a(.5),a(0)],fore:[a(0),a(.5)],tail:[14,3,17,i%2?8:4]}),b=new B(C,C);
 for(let y=0;y<C;y++)for(let x=0;x<C;x++){const v=w.get(x,y);if(v)b.set(C-1-y,x+3,v)}const r=HEAD(k);b.put(head(3+13*k,29-15*k+(i%2?0:1),r,c,'open',st),0,0);return b}
/** Carried by the scruff: everything hangs. */
function held(c,k,st,tr,i){const s=[-2,0,2][i],b=new B(C,C),y=27-(1-k)*8,paw=c.paw||c.l,r=HEAD(k);tail(b,[25+s*.6,y+9*k,26+s*1.5,y+16*k,(s<0?20:s>0?33:30),y+17*k],tr,c);
 leg(b,23,y+7*k,20+s*1.2,y+16*k,3,c.d,paw,-2);leg(b,27,y+7*k,26+s*1.2,y+17*k,3,c.b,paw,2);b.ell(25+s*.3,y,6.4*k,11*k,c.b,{l:c.l,d:c.d});c.body?.(b,c,25,y,6.4*k,11*k,'sit');leg(b,21,y-5*k,18+s*.8,y+4*k,3,c.l,paw,-1);leg(b,27,y-5*k,25+s*.8,y+5*k,3,c.b,paw,1);b.outline(OUT);b.put(head(24,y-13*k,r,c,i==1?'wide':'side',st,{}),0,0);wear(b,st=='lantern'?'cat':st,24,y-13*k,r);return b}
const SWAY=[[9,12],[10.5,11.5],[12,10],[10.5,11.5],[9,12],[7.5,12.5]];
function moving(f,c,k,st,tr){const[n,i]=[f.replace(/-\d$/,''),+f.slice(-1)||0],up=o=>upright(c,k,st,tr,o),four=o=>quad(c,k,st,tr,{hind:[[0,0],[2,0]],fore:[[0,0],[1,0]],...o}),low=(a,o)=>bow(c,k,tr,st,a,o);
 switch(f){
  case'ear':return up({h:{flick:1}});
  case'jump-up':return four({len:1.05,y:-2,front:-5,rear:3,hind:[[4,0],[6,0]],fore:[[-7,11],[-9,13]],m:'wide',tail:[16,2,20,7]});
  case'jump-down':return four({len:1.05,y:-5,front:4,rear:-4,hind:[[6,9],[8,11]],fore:[[-5,1],[-7,2]],m:'wide',tail:[16,-6,17,-13]});
  case'stand-0':return four({});case'stand-1':return four({tail:[18,-4,18.5,-14],head:[0,.6]});
  case'rise':return four({len:.9,front:-1,rear:3.5,hind:[[-3,0],[-1,0]],fore:[[0,0],[1,0]],tail:[17,2,19,-5]});
  case'settle':return four({y:4.5,len:1,hind:[[-4,0],[-2,0]],fore:[[-3,0],[-1,0]],fat:6,head:[1,1],tail:[16,1,18,-5]});
  case'bow':return low(.5,{m:'blink'});case'bow-claws':return low(1,{m:'happy',flat:1,tip:3,reach:21,paws:[1,0]});
  case'hind':return four({len:1.1,y:0,front:1,rear:-.5,hind:[[11,1],[1,0]],fore:[[-3,0],[-1,0]],m:'blink',head:[-1,-1],tail:[17,-3,19,-12]});
  case'yawn-0':return up({m:'blink',hy:-1,h:{mouth:1}});
  case'ear-wash':return up({m:'blink',hy:3,tilt:.3,arm:[-.55,-.55]});case'ear-wash-2':return up({m:'blink',hy:4,tilt:.38,arm:[-.75,.15]});
  case'scratch':return up({m:'blink',hx:2,hy:3,tilt:-.38,kick:[1,.05]});case'scratch-2':return up({m:'blink',hx:2,hy:3,tilt:-.38,kick:[1.1,.5]});case'scratch-3':return up({m:'happy',hx:2,hy:3,tilt:-.3,kick:[.9,.3]});
  case'knead':return low(.25,{m:'happy',up:3,paws:[3,0],reach:15});case'knead-2':return low(.25,{m:'happy',up:2.5,paws:[0,3],reach:15});
  case'sleep-2':return curled(c,k,tr,st,1.6);
  case'flop':return flop(c,k,tr,st,0,0);case'flop-2':return flop(c,k,tr,st,1.4,0);case'flop-3':return flop(c,k,tr,st,0,1.4);
  case'wiggle':return low(.1,{sway:1.5,tip:3});case'wiggle-2':return low(.1,{sway:-1,tip:-2});
  case'bat-up':return up({m:'wide',hx:-1,arm:[-1.25,-.35],tail:[13,18]});
  case'back':return up({m:'side',hx:5,hy:0});case'up':return up({m:'wide',hx:0,hy:-1,tilt:.3});case'down':return up({m:'open',hx:-2,hy:3});
  case'eat-3':return low(0,{m:'happy',up:-1});
  case'push':return four({len:1.02,front:-2,rear:2,hind:[[3,0],[6,0]],fore:[[-7,6],[-6,8]],m:'blink',head:[-1,1]});case'push-2':return four({len:1.08,front:-1,rear:1.5,hind:[[6,0],[1,0]],fore:[[-8,5],[-7,7]],m:'blink',head:[-2,1.5],tail:[17,-3,19,-12]});
  case'roll-3':case'roll-4':return roll(c,k,f=='roll-4',st,tr,f=='roll-3'?-.9:-1.45);
 }
 if(n=='walk')return strideOf(c,k,i,st,tr);if(n=='run')return quad(c,k,st,tr,{...GALLOP[i],m:'wide'});
 if(n=='sit')return up({tail:SWAY[i],breath:[0,.3,.6,.6,.3,0][i],hy:i==2||i==3?.6:0});
 if(n=='climb')return climb(c,k,st,tr,i);return held(c,k,st,tr,f=='held'?0:i-1)}
export function cat(coat,st,f){let c=COATS[coat];if(c.tint&&TINT[st])c={...c,...TINT[st]};
 const more=!POSES.includes(f);if(st=='box')return more?new B(C,C):box(f,c);const k={kitten:.68,young:.84}[st]||1,tr=(st=='lantern'?3.6:2.1)*(k<.8?.85:1);
 if(more)return moving(f,c,k,st,tr);if(f=='sleep'||f=='loaf'||f=='loaf2')return loaf(f,c,k,st,tr);if(f=='walk'||f=='walk2')return walk(c,k,f=='walk2',st,tr);if(f=='stretch'||/^(crouch|eat)/.test(f))return low(f,c,k,st,tr);
 if(f=='leap')return leap(c,k,st,tr);if(f=='roll'||f=='roll2')return roll(c,k,f=='roll2',st,tr);return sit(f,c,k,st,tr)}
export const sheet=coat=>{const all=[...POSES,...MORE],s=new B(C*all.length,C*STAGES.length);STAGES.forEach((a,j)=>all.forEach((f,i)=>s.put(cat(coat,a,f),i*C,j*C)));return s};
// Food and toys, 16x16 each. Rows: biscuits, tuna, chicken, treat, then toys: yarn, mouse, feather. Food columns: full, half, gone.
const bowl=(c,l)=>{const b=new B(16,16);b.rect(2,10,12,1,l);b.rect(2,11,12,2,c);b.rect(3,13,10,1,c);b.rect(4,14,8,1,c);return b};
const PROPS=[
 n=>{const b=bowl('#4f6fa8','#86a4d8');if(n<2)[[4,9],[6,9],[8,9],[10,9],[12,9],...(n?[]:[[5,8],[7,8],[9,8],[11,8],[6,7],[8,7],[10,7]])].forEach(([x,y],i)=>{b.rect(x-1,y,2,1,i%2?'#a8693a':'#cf9358')});return b},
 n=>{const b=new B(16,16);b.rect(1,13,14,1,'#c9d0de');b.rect(3,14,10,1,'#8f98ad');if(n==2){b.rect(4,11,7,1,'#e9edf5');for(const x of[5,7,9])b.rect(x,10,1,3,'#e9edf5');b.rect(3,10,2,3,'#e9edf5');return b}
  const w=n?5:9;b.ell(8-(n?1.5:0),10,w/2+.5,2.6,'#7fa6c4',{l:'#b9d6e8',d:'#54789a'});b.poly([[11,10],[15,7],[15,13]],'#54789a');if(!n)b.set(5,9,INK);return b},
 n=>{const b=new B(16,16);b.rect(1,13,14,1,'#c9d0de');b.rect(3,14,10,1,'#8f98ad');b.rect(10,10,4,1,'#eee6d8');b.rect(13,9,2,3,'#eee6d8');if(n<2)b.ell(7+(n?1:0),10,n?2.6:4.4,n?2:3,'#c07f45',{l:'#e0a869',d:'#8d5629'});else b.rect(6,10,4,1,'#eee6d8');return b},
 n=>{const b=new B(16,16);if(n<2)b.art(5,n?12:10,n?['.ab.','abba']:['.aa...a','abbaaba','abbbbba','.aaa.aa'],{a:'#a95c4a',b:'#d98b70'});return b},
 ()=>{const b=new B(16,16);b.ell(8,10,4.6,4.6,'#d9566a',{l:'#f0808c',d:'#a83a4c'});b.line(5,8,11,12,'#a83a4c');b.line(6,13,11,7,'#f0a0a8');b.line(12,14,15,14,'#d9566a');return b},
 ()=>{const b=new B(16,16);b.ell(8,11.5,4.5,2.8,'#9aa0b4',{l:'#c6cad8',d:'#6c7288'});b.ell(6,8.5,1.6,1.6,'#d8a0a4');b.set(4,11,INK);b.set(3,12,'#d8a0a4');b.line(12,12,15,9,'#d8a0a4');return b},
 ()=>{const b=new B(16,16);b.line(8,0,8,6,'#8f98ad');b.poly([[8,5],[12,9],[9,15],[5,10]],'#4fb0a8');b.poly([[8,5],[8,14],[5,10]],'#8be0d4');b.line(8,6,8,13,'#2f7a78');b.rect(7,5,3,1,'#f2b066');return b},
];
export const props=()=>{const s=new B(48,16*PROPS.length);PROPS.forEach((f,j)=>[0,1,2].forEach(n=>s.put(f(n).outline(OUT),n*16,j*16)));return s};
const[,,out,prev]=process.argv;if(out){for(const k in COATS)sheet(k).png(`${out}/${k}.png`);props().png(`${out}/../cat-props.png`)}
if(prev){const z=new B(C*11,C*(2+2+2+Object.keys(COATS).length)),bg=(y,h,c)=>z.rect(0,y,z.w,h,c);bg(0,z.h,'#1b2547');bg(C*2,C*2,'#c4c9d0');
 POSES.forEach((f,i)=>{z.put(cat('patches','cat',f),i%11*C,(i/11|0)*C);z.put(cat('night','kitten',f),i%11*C,(2+(i/11|0))*C);z.put(cat('patches','box',f),i%11*C,(4+(i/11|0))*C)});
 Object.keys(COATS).forEach((k,j)=>['idle','walk','sleep','wash','stretch','loaf','crouch','leap','bat','roll'].forEach((f,i)=>z.put(cat(k,i==9?'keeper':'cat',f),i*C,(6+j)*C)));z.png(prev,3)}
