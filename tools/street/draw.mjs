// The street on the home banner, in every night. Run: node tools/street/draw.mjs
import{B,mix,rnd,bay,ramp}from'../cat/pixels.mjs';
export const MOOD={
 rain:{bg:'#0a0d18',sky:['#090d1c','#101732','#1a2650','#26386b'],far:'#1a2549',farw:'#55649a',mid:'#121a35',near:'#0c1122',edge:'#27345f',dark:'#080b16',glass:'#0c1226',gr:'#0f1529',road:'#0b0f1e',lamp:'#ffcf8f',warm:'#f0a055',cool:'#86a8ff',strip:'#f0785a',wire:'#070a14',ref:.55,cap:0},
 snow:{bg:'#0b1224',sky:['#0d1731','#172750','#294478','#4a6aa6'],far:'#2a4174',farw:'#9db6de',mid:'#263760',near:'#1b2849',edge:'#4a629a',dark:'#101a33',glass:'#16213f',gr:'#a9bddf',road:'#4a619a',lamp:'#ffdca8',warm:'#ffb56a',cool:'#bfe0ff',strip:'#ff8a62',wire:'#0e1730',ref:.25,cap:'#e6eefb'},
 storm:{bg:'#0d0818',sky:['#0f0922','#1d1342','#352468','#563d94'],far:'#2b1f55',farw:'#7b66bd',mid:'#231a45',near:'#18112f',edge:'#45367c',dark:'#0d0820',glass:'#150e2c',gr:'#1d1538',road:'#130d28',lamp:'#ffe28a',warm:'#ffc15e',cool:'#b79cff',strip:'#ff6f91',wire:'#0a0618',ref:.6,cap:0},
 fog:{bg:'#0e1516',sky:['#1b282b','#2b3b3d','#3e514f','#546963'],far:'#3a4c4b',farw:'#7f968c',mid:'#223032',near:'#192527',edge:'#466059',dark:'#0e1617',glass:'#141f20',gr:'#33433f',road:'#1c2829',lamp:'#ffe0a8',warm:'#f5b56b',cool:'#9fd8c4',strip:'#e0705a',wire:'#121c1d',ref:.4,cap:0},
 stars:{bg:'#050a1a',sky:['#040818','#08122c','#10234d','#1f3f78'],far:'#12274c',farw:'#5b86c4',mid:'#16264a',near:'#0f1b38',edge:'#2f4a7c',dark:'#081024',glass:'#0c1730',gr:'#173039',road:'#0b1a2a',lamp:'#ffe3a6',warm:'#ffb765',cool:'#8ecbff',strip:'#ff7d63',wire:'#040818',ref:.45,cap:0},
 autumn:{bg:'#140b0a',sky:['#190e12','#33191b','#612f23','#a4582f'],far:'#4a261d',farw:'#c98a55',mid:'#3a211c',near:'#281512',edge:'#7a4630',dark:'#170b0a',glass:'#1f100d',gr:'#55361f',road:'#2a1913',lamp:'#ffd48a',warm:'#ffab52',cool:'#ffd9a8',strip:'#f2603d',wire:'#140909',ref:.4,cap:0},
 aurora:{bg:'#030f14',sky:['#03131a','#06262c','#0b3d42','#175a5b'],far:'#0f343a',farw:'#4fa596',mid:'#123038',near:'#0b2229',edge:'#2c666a',dark:'#06161b',glass:'#091c22',gr:'#2a5f60',road:'#0d2a30',lamp:'#ffe6b0',warm:'#ffb872',cool:'#7df5c5',strip:'#ff6f9c',wire:'#030f14',ref:.55,cap:0},
 still:{bg:'#060909',sky:['#050707','#070b0c','#0a1113','#10191b'],far:'#0c1416',farw:'#27393a',mid:'#0c1415',near:'#080d0e',edge:'#1d2c2d',dark:'#040606',glass:'#070c0d',gr:'#0c1314',road:'#080c0d',lamp:'#d5f2e8',warm:'#d9cf96',cool:'#9fdccb',strip:'#e2485c',wire:'#030505',ref:.6,cap:0},
 dawn:{bg:'#d5d8dc',sky:['#a3aebd','#b6bfca','#cbcfd4','#dfdad5'],far:'#b0b8c3',farw:'#c9ced5',mid:'#8b96a5',near:'#778292',edge:'#a5aeba',dark:'#5d6878',glass:'#6b7686',gr:'#b3bac3',road:'#c3c8ce',lamp:'#fff3dc',warm:'#ffdfae',cool:'#eef4ff',strip:'#c4574a',wire:'#6a7585',ref:.3,cap:0}};
export const W=860,H=184,G=140;
export function street(name,on,bare){const p=MOOD[name],b=new B(W,H),day=name=='dawn';const lit=k=>on.includes(k);
 const sk=ramp(p.sky,-10,G);for(let y=0;y<H;y++)for(let x=0;x<W;x++)b.set(x,y,sk(x,y));
 const glow=(cx,cy,rx,ry,c,s=.3)=>{for(let y=cy-ry|0;y<=cy+ry;y++)for(let x=cx-rx|0;x<=cx+rx;x++){const t=1-Math.hypot((x-cx)/rx,(y-cy)/ry);const o=b.get(x,y);if(t>0&&o){const q=t*3,i=Math.floor(q)+(q%1>bay(x,y)?1:0);if(i)b.set(x,y,mix(o,c,s*i/3))}}};
 // distant city
 {const q=rnd(41);let x=-4;while(x<W){const w=12+q()*22|0,d=Math.abs(((x+200)%430)-215)/215,h=14+q()*26+(1-d)*34|0;for(let j=G-h-14;j<G;j++)for(let i=x;i<x+w;i++)b.set(i,j,mix(p.far,p.sky[3],.35+.0*j));if(q()<.3)b.rect(x+(w>>1),G-h-22,1,8,mix(p.far,p.sky[3],.35));x+=w+(q()*6|0)}
  glow(330,G-20,330,70,p.sky[3],.35);x=0;while(x<W){const w=10+q()*18|0,h=12+q()*34|0;b.rect(x,G-h-8,w,h+8,p.far);for(let j=G-h-4;j<G-6;j+=4)for(let i=x+2;i<x+w-2;i+=3)if(q()<.13)b.set(i,j,q()<.35&&!day?mix(p.warm,p.far,.35):p.farw);x+=w+(q()*9|0)}}
 const face=(x,y,w,h,c=p.mid)=>{b.rect(x,y,w,h,c);b.rect(x,y,w,1,p.edge);b.rect(x+w-1,y+1,1,h-1,p.near);if(p.cap){b.rect(x-1,y-2,w+2,2,p.cap);for(let i=0;i<w;i+=5)b.rect(x+i,y,2+i%3,1,p.cap)}};
 const pane=(x,y,w,h,c)=>{b.rect(x,y,w,h,c||p.glass);b.rect(x,y,w,1,c?mix(c,'#ffffff',.25):p.near)};
 // ground
 b.rect(0,G,W,5,p.gr);b.rect(0,G,W,1,mix(p.gr,p.edge,.6));b.rect(0,G+5,W,1,p.dark);b.rect(0,G+6,W,H-G-6,p.road);
 // 0 the dark building behind the sidebar
 b.rect(0,0,76,G+1,p.bg);b.rect(75,0,1,G,p.near);
 // more street to the right
 {const q=rnd(77);for(const[x,w,h]of[[498,46,44],[552,64,30],[626,40,62],[672,70,34],[752,44,52],[802,60,38]]){face(x,G-h,w,h,p.near);for(let j=G-h+6;j<G-8;j+=9)for(let i=x+5;i<x+w-6;i+=9)pane(i,j,4,5,q()<.09&&!day?mix(p.warm,p.near,.35):0);b.rect(x+w*.4|0,G-9,6,9,p.dark)}}
 // 1 home: flats
 face(84,36,64,G-36);b.rect(96,28,12,8,p.near);b.rect(101,18,1,10,p.near);b.rect(98,20,7,1,p.near);
 for(let f=0;f<4;f++)for(let c=0;c<4;c++){const x=90+c*14,y=44+f*22;if(f==1&&(c==1||c==2))continue;pane(x,y,9,11);b.rect(x+4,y,1,11,p.near);b.rect(x-1,y+11,11,1,p.edge)}
 {const x=104,y=66,c=lit('home')?p.warm:0;if(c&&!day)glow(x+12,y+6,34,26,p.warm,.3);pane(x,y,23,12,c);if(c){for(let i=0;i<23;i++)for(let j=1;j<12;j++)if(Math.hypot(i-16,j-5)/13<bay(i,j)*1.2)b.set(x+i,y+j,mix(p.warm,p.lamp,.7));b.rect(x+15,y+4,4,2,p.lamp);b.rect(x+16,y+6,1,5,p.dark);b.pts(`${x+4},${y+8} ${x+3},${y+6} ${x+5},${y+5} ${x+4},${y+9} ${x+6},${y+7} ${x+2},${y+8}`,p.dark);b.rect(x+3,y+9,4,3,p.dark)}b.rect(x+11,y,1,12,p.near);b.rect(x-2,y+12,27,1,p.edge)}
 b.rect(112,G-15,10,15,p.dark);b.rect(110,G-17,14,2,p.edge);
 // 2 finance: late garage
 {const L=lit('money'),s=L?p.strip:mix(p.strip,p.mid,.8),u=L?p.lamp:p.near;if(L&&!day)glow(220,G-20,70,44,name=='still'?p.cool:p.lamp,.26);
  face(188,G-30,62,30,p.near);pane(193,G-22,20,14,L?mix(p.lamp,p.warm,.45):0);pane(225,G-22,20,14,L?mix(p.lamp,p.warm,.45):0);if(L){for(const x of[196,201,206,228,233,238])b.rect(x,G-16,2,8,mix(p.warm,p.dark,.45));b.rect(193,G-16,20,1,p.near);b.rect(225,G-16,20,1,p.near)}b.rect(215,G-20,8,20,L?mix(p.cool,p.near,.5):p.dark);b.rect(218,G-20,1,20,p.near);
  b.poly([[164,G-50],[276,G-50],[264,G-42],[176,G-42]],L?mix(p.lamp,p.near,.72):p.dark);b.rect(162,G-56,116,6,p.dark);b.rect(164,G-54,112,2,s);if(L)for(let x=164;x<276;x+=14)b.rect(x,G-54,1,2,p.dark);if(p.cap)b.rect(161,G-58,118,2,p.cap);
  for(const x of[184,216,248]){b.rect(x,G-48,9,2,u)}
  if(L)for(const x of[188,220,252])for(let j=0;j<44;j++)for(let i=-4-j*.32|0;i<=4+j*.32;i++)if(bay(x+i,j)<.26*(1-j/60)){const X=x+i,Y=G-45+j;b.set(X,Y,mix(b.get(X,Y),p.lamp,.3))}
  for(const x of[178,258]){b.rect(x,G-42,4,42,p.mid);b.rect(x,G-42,1,42,L?mix(p.lamp,p.mid,.55):p.edge)}
  for(const x of[188,244]){b.rect(x,G-15,9,15,p.dark);b.rect(x+1,G-13,7,4,L?p.cool:p.glass);b.rect(x,G-16,9,1,s);b.rect(x+9,G-12,1,8,p.dark)}if(L)glow(220,G-52,76,12,p.strip,.28)}
 // 3 fitness: gym
 {const L=lit('fit');if(L&&!day)glow(313,G-16,46,30,p.cool,.24);face(284,G-42,58,42);b.rect(290,G-36,20,2,L?p.cool:p.near);pane(289,G-28,48,18,L?mix(p.cool,p.mid,.42):0);for(const x of[300,312,324])b.rect(x,G-28,1,18,p.near);
  b.rect(293,G-20,1,10,p.dark);b.rect(290,G-20,8,1,p.dark);b.rect(290,G-22,1,5,p.dark);b.rect(297,G-22,1,5,p.dark);b.rect(304,G-13,6,1,p.dark);b.rect(305,G-12,1,2,p.dark);b.rect(316,G-22,1,12,p.dark);b.rect(317,G-12,6,2,p.dark);b.rect(328,G-16,6,6,p.dark);b.rect(289,G-10,48,10,p.mid);b.rect(327,G-28,10,28,L?mix(p.cool,p.near,.72):p.dark)}
 // 4 career: night school with a clock
 {const L=lit('career');face(354,G-46,54,46);b.rect(372,G-76,18,30,p.mid);b.rect(372,G-76,18,1,p.edge);for(let k=0;k<9;k++)b.rect(381-k,G-86+k,k*2,1,p.near);if(p.cap)for(let k=0;k<9;k++){b.set(381-k,G-86+k,p.cap);b.set(380+k,G-86+k,p.cap)}b.ell(380.5,G-66,5,5,day?'#e6e8ea':mix(p.lamp,p.mid,.35));b.rect(380,G-69,1,4,p.dark);b.rect(381,G-66,3,1,p.dark);
  for(let f=0;f<2;f++)for(const x of[359,367,393,400]){pane(x,G-38+f*17,5,10,L&&x==359&&!f?p.warm:0)}b.rect(376,G-16,10,16,p.dark);b.rect(374,G-18,14,2,p.edge)}
 // 5 tram stop
 {face(420,G-30,40,2,p.near);b.rect(418,G-32,44,2,p.near);if(p.cap)b.rect(418,G-34,44,2,p.cap);b.rect(421,G-28,2,28,p.near);b.rect(457,G-28,2,28,p.near);for(let y=G-26;y<G-5;y++)for(let x=424;x<456;x++)if((x+y)%7==0)b.set(x,y,p.edge);b.rect(427,G-8,22,2,p.edge);b.rect(429,G-6,1,6,p.near);b.rect(446,G-6,1,6,p.near);b.rect(428,G-28,24,1,p.lamp);if(!day)glow(440,G-18,34,26,p.lamp,.22);b.rect(466,G-44,1,44,p.near);b.rect(462,G-44,9,9,mix(p.cool,p.mid,.3));b.rect(464,G-42,5,1,p.dark);b.rect(466,G-42,1,5,p.dark)}
 if(bare)return b;
 // poles and wires
 const sag=(x0,y0,x1,y1,d)=>{for(let x=x0;x<=x1;x++){const t=(x-x0)/(x1-x0);b.set(x,y0+(y1-y0)*t+d*4*t*(1-t),p.wire)}};
 for(const[x,h]of[[156,112],[349,116],[490,108],[660,110],[790,112]]){b.rect(x,G-h,2,h,p.dark);b.rect(x-7,G-h+5,16,1,p.dark);b.rect(x-5,G-h+10,12,1,p.dark);if(p.cap)b.rect(x-7,G-h+4,16,1,p.cap)}
 for(const o of[0,5]){sag(76,20+o,156,33+o,7);sag(156,33+o,349,29+o,13);sag(349,29+o,490,37+o,10);sag(490,37+o,660,35+o,12);sag(660,35+o,790,33+o,10);sag(790,33+o,859,24+o,5)}
 // street lamps
 for(const x of[156,349,660]){b.rect(x-12,G-64,12,1,p.dark);b.rect(x-15,G-64,7,2,day?p.near:p.lamp);if(!day){for(let j=0;j<62;j++)for(let i=-3-j*.34|0;i<=3+j*.34;i++){const X=x-12+i,Y=G-62+j;if(bay(X,Y)<.34*(1-j/85))b.set(X,Y,mix(b.get(X,Y),p.lamp,.2))}glow(x-12,G-62,12,9,p.lamp,.4);glow(x-12,G+5,34,7,p.lamp,name=='snow'?.6:.42)}}
 // wet or snowy road
 {const s=b.d.slice();for(let y=G+6;y<H;y++)for(let x=76;x<W;x++){const t=(y-G-6)/(H-G-6),sx=x+Math.round(Math.sin(y*1.9+x/40)*1.4),sy=Math.round(G-2-(y-G-6)*1.5);const r=s[sy*W+sx]||p.road;let c=p.road;if(name=='snow')c=mix(p.gr,p.road,Math.min(1,t*1.6+.1));if(Math.sin(x/7+y*2.3)>-.35)c=mix(c,r,p.ref*(1-t));if(t>bay(x,y)*.62+.34)c=p.bg;b.set(x,y,c)}
  if(name!='snow')for(let x=90;x<W;x+=46)b.rect(x,G+21,20,1,mix(p.road,p.edge,.55))}
 b.rect(0,G,76,H-G,p.bg);return b}
export const PL=['home','money','fit'];
export function diff(a,b){const o=new B(W,H);o.d=b.d.map((c,i)=>c!=a.d[i]?c:null);return o}

// Every night in src/art/street, and how far down the sky reaches at each step across, for what moves in it.
import fs from'fs';import path from'path';
const at=path.join(import.meta.dirname,'../../src/art/street');
for(const m of Object.keys(MOOD)){const a=street(m,[]);a.png(`${at}/${m}.png`);for(const k of PL)diff(a,street(m,[k])).png(`${at}/${m}-${k}.png`)}
{const a=street('rain',[],true),sk=ramp(MOOD.rain.sky,-10,G),out=[];for(let x=0;x<W;x++){let y=0;while(y<G&&a.get(x,y)===sk(x,y))y++;out.push(y)}fs.writeFileSync(path.join(at,'skyline.json'),JSON.stringify(out)+'\n')}
