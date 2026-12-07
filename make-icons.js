// Genera le icone PNG dell'app (linea che scende verso un traguardo, su fondo verde scuro) senza librerie: node make-icons.js
const fs = require('fs'), zlib = require('zlib');
function crc32(b){ let c, t=[]; for(let n=0;n<256;n++){ c=n; for(let k=0;k<8;k++) c = c&1 ? 0xEDB88320^(c>>>1) : c>>>1; t[n]=c>>>0; }
  let x=0xFFFFFFFF; for(const v of b) x = t[(x^v)&0xFF]^(x>>>8); return (x^0xFFFFFFFF)>>>0; }
function chunk(type, data){ const len=Buffer.alloc(4); len.writeUInt32BE(data.length); const td=Buffer.concat([Buffer.from(type), data]); const c=Buffer.alloc(4); c.writeUInt32BE(crc32(td)); return Buffer.concat([len, td, c]); }
function seg(px,py,ax,ay,bx,by){ const dx=bx-ax, dy=by-ay, t=Math.max(0,Math.min(1,((px-ax)*dx+(py-ay)*dy)/(dx*dx+dy*dy))); return Math.hypot(px-ax-t*dx, py-ay-t*dy); }
function png(S){
  const raw = Buffer.alloc(S*(S*4+1));
  const bg=[18,48,42], gold=[226,180,87], pale=[244,241,232];
  const P=[[-0.24,-0.16],[-0.08,0.0],[0.03,-0.06],[0.2,0.15]];
  for(let y=0;y<S;y++){ raw[y*(S*4+1)]=0; for(let x=0;x<S;x++){
    const u=x/S-0.5, v=y/S-0.5; let c=bg;
    if(Math.abs(v-0.24)<0.012 && Math.abs(u)<0.27) c=[60,96,86];
    for(let i=0;i<P.length-1;i++) if(seg(u,v,P[i][0],P[i][1],P[i+1][0],P[i+1][1])<0.032) c=pale;
    if(Math.hypot(u-0.2,v-0.15)<0.07) c=gold;
    const o=y*(S*4+1)+1+x*4; raw[o]=c[0]; raw[o+1]=c[1]; raw[o+2]=c[2]; raw[o+3]=255; } }
  const ih=Buffer.alloc(13); ih.writeUInt32BE(S,0); ih.writeUInt32BE(S,4); ih[8]=8; ih[9]=6;
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]), chunk('IHDR',ih), chunk('IDAT',zlib.deflateSync(raw)), chunk('IEND',Buffer.alloc(0))]);
}
fs.writeFileSync(__dirname+'/icons/icon-192.png', png(192));
fs.writeFileSync(__dirname+'/icons/icon-512.png', png(512));
