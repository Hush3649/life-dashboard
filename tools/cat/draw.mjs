// Draws the cat: 8 stages x 23 poses, one sheet per coat. node tools/cat/draw.mjs <out folder> [preview.png]
import{B,mix}from'./pixels.mjs';
const C=48,G=44,OUT='#080a14',INK='#10131f';
export const POSES=['idle','idle2','blink','happy','sleep','walk','walk2','wash','wash2','stretch','yawn','loaf','loaf2','crouch','crouch2','leap','bat','bat2','roll','roll2','look','eat','eat2'];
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
 for(const s of[-1,1]){const ex=x+s*r*(o.flat?.72:.58);b.poly([[ex-ew,y-ry*.45],[ex+s*ew*.5,y-ry-eh*.75],[ex+ew,y-ry*.45]],s<0?c.l:c.b)}
 b.ell(x,y,r,ry,c.b,{l:c.l,d:c.d});c.head?.(b,c,x,y,r,ry);
 for(const s of[-1,1]){const ex=x+s*r*(o.flat?.72:.58);b.poly([[ex-ew*.35,y-ry*.55],[ex+s*ew*.35,y-ry-eh*.3],[ex+ew*.45,y-ry*.55]],c.ear)}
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
function roll(c,k,n,st,tr){const b=new B(C,C),y=G-6*k,paw=c.paw||c.l;tail(b,[26+11*k,G-3,26+18*k,G-2,26+19*k,G-(n?10:5)*k],tr,c);b.ell(27,y,13*k,6.2*k,c.b,{l:c.l,d:c.d});c.body?.(b,c,27,y+4*k,13*k,6.2*k,'roll');
 [[-5,n?-2:1],[0,n?1:-2],[7,n?2:-1],[11,n?-1:2]].forEach(([x,d],i)=>{const h=8*k;for(let j=0;j<h;j++)b.rect(26+x*k+d*j/h,y-4*k-j,3,1,i%2?c.b:c.l);b.rect(26+x*k+d-.5,y-4*k-h-1,4,2,paw)});
 b.outline(OUT);const r=7.6*(k<.8?.85:1);const h=head(24,20,r,c,'happy',st),t=new B(C,C);const a=n?-1.25:-1.05,cs=Math.cos(a),sn=Math.sin(a),tx=26-12*k,ty=G-7*k;
 for(let j=0;j<C;j++)for(let i=0;i<C;i++){const X=i-tx,Y=j-ty,v=h.get(Math.round(24+X*cs+Y*sn),Math.round(20-X*sn+Y*cs));if(v&&v!=OUT)t.set(i,j,v)}t.outline(OUT);b.put(t,0,0);return b}
// The first stage: a box that looks out, shuffles about on hidden paws, and ducks
const box=(f,c)=>{const b=new B(C,C),mv=/walk|leap|crouch/.test(f),lift=f=='walk'||f=='walk2'?4:f=='leap'?8:0,tilt=f=='walk2'?1:0,hide=f=='sleep'||f=='loaf2',up={happy:1,stretch:4,yawn:2,look:2,idle2:1,bat:2,bat2:2,roll:3,roll2:1,crouch:-5,crouch2:-4,loaf:-4,eat2:-1}[f]||0;
 if(mv)for(const[x,d]of[[14,0],[19,1],[28,1],[33,0]]){const h=(d^tilt)?1:0;b.rect(x,G-lift-1,4,lift+1-h-(f=='leap'?4:0),c.l)};
 b.outline(OUT);
 if(!hide)b.put(head(23.5,24-up-lift,8,c,{blink:'blink',happy:'happy',yawn:'sleep',stretch:'happy',wash:'blink',wash2:'blink',look:'side',bat:'wide',bat2:'wide',crouch:'wide',crouch2:'wide',roll:'happy',roll2:'happy',eat:'blink',eat2:'blink'}[f]||'open','box',{mouth:f=='yawn'?2:0}),0,0);
 const x=new B(C,C),Y=-lift;x.rect(9,29+Y,30,15,'#4f4653');x.rect(9,29+Y,30,1,'#85748a');x.rect(33,30+Y,6,14,'#3a3340');x.rect(20,30+Y,6,14,'#5c5160');x.rect(9,43+Y,30,1,'#2b2632');x.poly([[9,29+Y],[4,34+Y],[8,36+Y],[13,30+Y]],'#6a5d6d');x.poly([[39,29+Y],[44,33+Y],[40,36+Y],[35,30+Y]],'#453c4a');x.outline(OUT);b.put(x,0,0);
 if(f=='bat'||f=='bat2'){const p=new B(C,C);p.rect(11,f=='bat'?24:30,4,8,c.l);p.rect(11,f=='bat'?23:36,4,3,c.paw||c.l);p.outline(OUT);b.put(p,0,0)}
 return b};
export function cat(coat,st,f){let c=COATS[coat];if(c.tint&&TINT[st])c={...c,...TINT[st]};
 if(st=='box')return box(f,c);const k={kitten:.68,young:.84}[st]||1,tr=(st=='lantern'?3.6:2.1)*(k<.8?.85:1);
 if(f=='sleep'||f=='loaf'||f=='loaf2')return loaf(f,c,k,st,tr);if(f=='walk'||f=='walk2')return walk(c,k,f=='walk2',st,tr);if(f=='stretch'||/^(crouch|eat)/.test(f))return low(f,c,k,st,tr);
 if(f=='leap')return leap(c,k,st,tr);if(f=='roll'||f=='roll2')return roll(c,k,f=='roll2',st,tr);return sit(f,c,k,st,tr)}
export const sheet=coat=>{const s=new B(C*POSES.length,C*STAGES.length);STAGES.forEach((a,j)=>POSES.forEach((f,i)=>s.put(cat(coat,a,f),i*C,j*C)));return s};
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
