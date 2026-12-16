// Render optional reel art without changing the live blank mapping.
// source tools/env.sh && node tools/blank-options.mjs
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { writeFileSync } from 'node:fs';

const names=['crossed-bones','cracked-stone','broken-swords'];
function sprite(kind) {
  const ink='#160f1b', grid=Array.from({length:32},()=>Array(32).fill(null));
  const bone=['#5b4845','#8b7160','#b49b7e','#dbc7a6','#f6e8ca'];
  const rock=['#302937','#514958','#766f7a','#a39da1','#c8c4bd'];
  const steel=['#333044','#5d6070','#868b9d','#b1b5c0','#d6d8dc'];
  const bronze=['#482b29','#794631','#b07845','#d69e55'];
  const cracks=[[8,5],[9,6],[9,7],[10,8],[9,9],[9,10],[8,11],[10,9],[11,9],[20,21],[21,21],[22,22],[22,23],[21,24],[22,25],[23,26],[24,26],[24,27],[22,8],[23,9],[24,9],[25,10],[6,20],[7,20],[8,21]];
  for(const side of [-1,1]){
    const layer=grid.map(row=>row.map(()=>null));
    for(let y=0;y<32;y++)for(let x=0;x<32;x++){
      const u=side===1?x:31-x, d=u-y, t=u+y-31, a=Math.abs(t), b=Math.abs(d);
      let c=null;
      if(kind===0) {
        // Rounded double knuckles merge into a narrow shaft.
        const lobe=Math.hypot(a-19.5,b-3.5);
        if((a<20 && b<=(a>15?4:2)) || lobe<4.05) {
          c=bone[b===2? (d>0?4:1) : d<0?2:3];
          if(a>=16) {
            const h=(a-20)*Math.sign(-t)+(b-3)*Math.sign(d);
            c=bone[lobe>3.5? (h>0?3:0) : h>2?4:h< -1?1:3];
            if(b===0 && a>19)c=bone[1];
          }
          if((t===-8&&d===-1)||(t===-7&&d===0)||(t===10&&d===1))c=bone[1];
        }
      } else if(kind===1) {
        const outer=Math.min(5-b,20-a);
        if(outer>=0 && !(a>=17&&b>=4) && !(a===20&&d===0)) {
          c=rock[outer<2?(d>2||t< -17?4:0):outer===2?(d>0?3:1):2];
          if ((x*13+y*7)%19===0 && outer>2)c=rock[1];
        }
      } else {
        // Ragged broken ends, blunt steel facets, wrapped leather and bronze guards.
        const broken=side===1?[-17,-18,-17,-21,-20,-19,-18]:[-19,-18,-15,-16,-17,-21,-20];
        if(b<=3 && t>=broken[d+3] && t<=10) {
          c=steel[d===3?4:d>0?3:d===0?2:d===-3?2:1];
          if(t<=broken[d+3]+1)c=steel[4];
          if((t===-9&&d===-3)||(t===-10&&d===-2)) c=null;
        }
        if(t>=10 && t<=21 && b<=2)c=bronze[(t%4===0)?0:d>0?2:1];
        if(t>=9 && t<=12 && b<=7)c=bronze[t===9?3:t===10?2:1];
        if(t>=20 && t<=24 && b<=3 && a+b<27)c=bronze[t===20?3:d>0?2:1];
        if(t===11 && b<2)c=steel[2];
      }
      layer[y][x]=c;
    }
    for(let y=1;y<31;y++)for(let x=1;x<31;x++)if(layer[y][x]){
      for(let j=-1;j<=1;j++)for(let k=-1;k<=1;k++)
        if((kind!==0 || !j || !k) && (kind!==1 || !grid[y+j][x+k]))grid[y+j][x+k]=ink;
    }
    layer.forEach((row,y)=>row.forEach((c,x)=>{if(c)grid[y][x]=c}));
  }
  if(kind===1){
    for(const [x,y] of cracks)if(grid[y][x]&&grid[y][x]!==ink){
      grid[y][x]=rock[0];
      if(grid[y][x+1]===rock[2])grid[y][x+1]=rock[3];
    }
    for(let y=13;y<=18;y++)for(let x=13;x<=18;x++)grid[y][x]=rock[2];
    for(const [x,y] of [[14,16],[16,14],[17,17],[10,22],[21,11]])grid[y][x]=rock[1];
  }
  return grid;
}
const server=await createServer({server:{host:'127.0.0.1',port:5365}});
await server.listen();
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
try {
  const page=await browser.newPage();
  await page.route('**/compare',route=>route.fulfill({contentType:'text/html',body:'<body></body>'}));
  await page.goto(server.resolvedUrls.local[0]+'compare');
  const outputs=await page.evaluate(async grids=>{
    const {loadArt,drawInBox}=await import('/src/sprites.js');
    await loadArt();
    function canvas(w,h=w){
      const c=document.createElement('canvas');c.width=w;c.height=h;
      const g=c.getContext('2d');g.imageSmoothingEnabled=false;return g;
    }
    const board=canvas(900,406);
    board.fillStyle='#201926';board.fillRect(0,0,900,406);
    const images=grids.map((grid,i)=>{
      const raw=canvas(32),large=canvas(512);
      grid.forEach((row,y)=>row.forEach((c,x)=>{if(c){raw.fillStyle=c;raw.fillRect(x,y,1,1)}}));
      large.drawImage(raw.canvas,0,0,512,512);
      const left=i*300;
      board.fillStyle='#35283c';board.fillRect(left+8,8,284,390);
      board.drawImage(raw.canvas,left+54,22,192,192);
      board.fillStyle='#f9ecd6';board.font='bold 19px sans-serif';board.textAlign='center';
      board.fillText(['1   Crossed bones','2   Cracked stone X','3   Broken swords'][i],left+150,242);
      for(const [j,id] of ['sym-infantry','sym-heavyArmour','sym-knight','symCrystal',null].entries()){
        for(const [y,size,step] of [[274,44,54],[344,24,38]]){
          const x=left+150+(j-2)*step-size/2;
          if(id)drawInBox(board,id,x,y,size);
          else board.drawImage(raw.canvas,x,y,size,size);
        }
      }
      return large.canvas.toDataURL();
    });
    return [...images,board.canvas.toDataURL()];
  },names.map((_,i)=>sprite(i)));
  outputs.forEach((data,i)=>writeFileSync('src/art/exports/'+(names[i]??'blank-options')+'.png',Buffer.from(data.split(',')[1],'base64')));
} finally {await browser.close();await server.close()}
