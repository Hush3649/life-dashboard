import zlib from 'zlib';import fs from 'fs';
export class B{constructor(w,h){this.w=w;this.h=h;this.d=new Array(w*h).fill(null)}
set(x,y,c){x=Math.round(x);y=Math.round(y);if(x>=0&&y>=0&&x<this.w&&y<this.h)this.d[y*this.w+x]=c}
get(x,y){return x>=0&&y>=0&&x<this.w&&y<this.h?this.d[y*this.w+x]:null}
rect(x,y,w,h,c){for(let j=0;j<h;j++)for(let i=0;i<w;i++)this.set(x+i,y+j,c);return this}
ell(cx,cy,rx,ry,c,o={}){for(let y=Math.floor(cy-ry);y<=cy+ry;y++)for(let x=Math.floor(cx-rx);x<=cx+rx;x++){const dx=(x-cx)/rx,dy=(y-cy)/ry,r=dx*dx+dy*dy;if(r>1)continue;if(o.clip&&!o.clip(x,y))continue;const s=dx*.55+dy*.85;let k=c;if(o.d&&s>.5)k=o.d;if(o.l&&s<-.55)k=o.l;this.set(x,y,k)}return this}
poly(p,c){const ys=p.map(a=>a[1]);for(let y=Math.floor(Math.min(...ys));y<=Math.max(...ys);y++){const xs=[];for(let i=0;i<p.length;i++){const[a,b]=p[i],[e,f]=p[(i+1)%p.length];if((b<=y+.5&&f>y+.5)||(f<=y+.5&&b>y+.5))xs.push(a+(y+.5-b)/(f-b)*(e-a))}xs.sort((a,b)=>a-b);for(let i=0;i<xs.length;i+=2)for(let x=Math.round(xs[i]);x<xs[i+1];x++)this.set(x,y,typeof c=='function'?c(x,y):c)}return this}
line(x0,y0,x1,y1,c){const n=Math.max(Math.abs(x1-x0),Math.abs(y1-y0),1);for(let i=0;i<=n;i++)this.set(x0+(x1-x0)*i/n,y0+(y1-y0)*i/n,c);return this}
pts(s,c){s.split(' ').forEach(p=>{const[x,y]=p.split(',');this.set(+x,+y,c)});return this}
art(x,y,rows,pal){rows.forEach((r,j)=>[...r].forEach((k,i)=>pal[k]&&this.set(x+i,y+j,pal[k])));return this}
put(b,x,y,flip){for(let j=0;j<b.h;j++)for(let i=0;i<b.w;i++){const c=b.get(flip?b.w-1-i:i,j);if(c)this.set(x+i,y+j,c)}return this}
outline(c){const n=this.d.slice();for(let y=0;y<this.h;y++)for(let x=0;x<this.w;x++)if(!this.get(x,y)&&(this.get(x-1,y)||this.get(x+1,y)||this.get(x,y-1)||this.get(x,y+1)))n[y*this.w+x]=c;this.d=n;return this}
map(f){this.d=this.d.map((c,i)=>f(c,i%this.w,i/this.w|0));return this}
mirror(){for(let y=0;y<this.h;y++)for(let x=0;x<this.w/2;x++){const c=this.get(x,y);if(c)this.set(this.w-1-x,y,c)}return this}
png(f,s=1){const W=this.w*s,H=this.h*s,
pal=[...new Set(this.d.filter(Boolean))],small=pal.length<256,at=new Map(pal.map((c,i)=>[c,i+1]));
if(small){const raw=Buffer.alloc(H*(W+1));for(let y=0;y<H;y++)for(let x=0;x<W;x++)raw[y*(W+1)+1+x]=at.get(this.get(x/s|0,y/s|0))??0;return write(f,W,H,3,raw,Buffer.from([0,0,0,...pal.flatMap(rgb)]))}
const raw=Buffer.alloc(H*(W*4+1));for(let y=0;y<H;y++)for(let x=0;x<W;x++){const c=this.get(x/s|0,y/s|0);if(!c)continue;const o=y*(W*4+1)+1+x*4,v=rgb(c);raw[o]=v[0];raw[o+1]=v[1];raw[o+2]=v[2];raw[o+3]=255}
write(f,W,H,6,raw)}}
const write=(f,W,H,type,raw,pal)=>{const ch=(t,d)=>{const b=Buffer.concat([Buffer.from(t),d]),l=Buffer.alloc(4),r=Buffer.alloc(4);l.writeUInt32BE(d.length);r.writeUInt32BE(zlib.crc32(b)>>>0);return Buffer.concat([l,b,r])};const h=Buffer.alloc(13);h.writeUInt32BE(W);h.writeUInt32BE(H,4);h[8]=8;h[9]=type;
fs.writeFileSync(f,Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),ch('IHDR',h),...(pal?[ch('PLTE',pal),ch('tRNS',Buffer.from([0]))]:[]),ch('IDAT',zlib.deflateSync(raw,{level:9})),ch('IEND',Buffer.alloc(0))]))}
export const rgb=c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16));
export const hex=a=>'#'+a.map(v=>Math.max(0,Math.min(255,Math.round(v))).toString(16).padStart(2,'0')).join('');
export const mix=(a,b,t)=>{a=rgb(a);b=rgb(b);return hex(a.map((v,i)=>v+(b[i]-v)*t))};
export const lum=c=>{const[r,g,b]=rgb(c);return(.3*r+.59*g+.11*b)/255};
const M=[0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5];
export const bay=(x,y)=>(M[(y&3)*4+(x&3)]+.5)/16;
// dithered vertical ramp
export const ramp=(cs,y0,y1)=>(x,y)=>{let t=Math.max(0,Math.min(.9999,(y-y0)/(y1-y0)))*(cs.length-1),i=t|0,f=t-i;f=(f-.3)/.4;return f>bay(x,y)?cs[i+1]:cs[i]};
export const rnd=s=>()=>(s=(s*16807)%2147483647)/2147483647;
