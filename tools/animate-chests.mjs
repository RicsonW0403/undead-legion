// Regenerate the 6 x 2 opening sheets from the imported chest symbols.
// source tools/env.sh && node tools/animate-chests.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
try {
  const page = await browser.newPage();
  for (const kind of ['heal', 'gold', 'feature']) {
    const name = 'chest-' + kind + '.png';
    const src = readFileSync('src/art/' + name).toString('base64');
    const png = await page.evaluate(opening, {kind, src});
    writeFileSync('src/art/motion/' + name, Buffer.from(png, 'base64'));
  }
} finally {
  await browser.close();
}

async function opening({kind, src}) {
  const img = new Image();
  img.src = 'data:image/png;base64,' + src;
  await img.decode();
  const {width:w, height:h} = img;
  const gold = kind==='gold', heal = kind==='heal';
  const [left,corner,right,seam,depth,cx,shade,light] = {
    heal:[1,45,58,26,5,22,'#07523a','#64ff82'],
    gold:[5,45,56,29,5,24,'#a64703','#ffcd33'],
    feature:[5,53,65,35,4,28,'#510c79','#ec7aff'],
  }[kind];
  const pad = 24, fw=w+2*pad, fh=h+2*pad;
  const canvas = document.createElement('canvas');
  canvas.width=fw*6;
  canvas.height=fh*2;
  const g=canvas.getContext('2d');
  g.imageSmoothingEnabled=false;
  const box=(x,y,width,height,color)=>{
    g.fillStyle=color;
    g.fillRect(Math.round(x),Math.round(y),width,height);
  };
  // The outer edge travels further than the rear hinge. Include the clasp
  // in the moving front rail, and leave the lower cabinet planted.
  const side=x=>Math.max(0,Math.min(1,(x-corner)/(right-corner)));
  const clasp=x=>heal ? (x>=16 && x<27 ? 6 : 0) : (x>=19 && x<39 ? 2 : 0);
  // The original open chest has a low centre between its two gold ribs.
  // Continue the lacquered crown across that space at a constant height.
  const lid = document.createElement('canvas');
  if (gold) {
    lid.width=w;
    lid.height=h;
    const top=lid.getContext('2d');
    top.drawImage(img,0,0);
    const colors=['#200608','#780008','#bc0013','#ed0820','#ff5154','#ffb595','#8e3500','#ff9d02','#ffdf19','#ffff84'];
    const crown=[
      '0000000000000000000000000',
      '7661111111111111111111667',
      '6212333333333333333321678',
      '1234555444444444443216789',
      '2345554444433333322167899',
    ];
    crown.forEach((row,y)=>[...row].forEach((c,x)=>{
      top.fillStyle=colors[Number(c)];
      top.fillRect(x+20,y,1,1);
    }));
  }
  const poses=[0,.04,.19,.48,.8,1.06,1,.96,1,1,1,1];
  poses.forEach((p,i)=>{
    g.save();
    g.translate(i%6*fw+pad,Math.floor(i/6)*fh+pad);
    if (gold) {
      // Keep the crown rigid. Only the underside foreshortens towards the hinge.
      const down=Math.round((1-p)*14);
      g.drawImage(img,0,28,w,h-28,0,28,w,h-28);
      for(let x=0;x<w;x++){
        const sourceX=x+Math.round(3*(1-p)*side(x));
        const edge=Math.round(15+side(sourceX)*11);
        const height=edge-Math.round((1-p)*side(sourceX)*11);
        const visible=Math.max(0,28-height-down);
        if (visible) g.drawImage(img,x,height+down,1,visible,x,height+down,1,visible);
        // Raise the dome six pixels without stretching the clasp or moving the seam.
        const cap=7, extra=6;
        g.drawImage(lid,sourceX,0,1,1,x,down-extra,1,1);
        g.drawImage(lid,sourceX,1,1,cap-1,x,down-extra+1,1,cap-1+extra);
        g.drawImage(lid,sourceX,cap,1,edge-cap,x,down+cap,1,height-cap);
      }
    } else {
      for(let x=0;x<w;x++){
        const edge=seam-Math.round(depth*side(x));
        const cut=edge+clasp(x);
        g.drawImage(img,x,cut,1,h-cut,x,cut,1,h-cut);
        if(cut>edge) g.drawImage(img,heal?14:17,edge,1,cut-edge,x,edge,1,cut-edge);
        const gap=Math.round(p*(heal?15:18)*(1-.82*side(x)));
        if(x>=left && x<right && gap>0){
          box(x,edge-gap,1,gap,'#150e22');
          if(x>left+1 && x<right-1){
            // The rear wall stays in shadow. Faceted treasure catches the light at the lip.
            const colors=heal ? ['#08282c','#09583a','#13a454','#64ff82','#daffac']
              : ['#2c0c3a','#65118c','#b32ada','#ef8aff','#ffe6ac'];
            const distance=Math.abs(x-cx)/(corner-left);
            for(let j=1;j<gap;j++) {
              const glow=1-j/gap-distance*.62;
              const facet=Math.abs((x+2)%9-4);
              const face=j<=Math.max(0,5-facet+Math.floor(x/9)%3) && x<corner;
              const band=face ? (facet===0 || j===1 ? 4 : (x+2)%9<4 ? 3 : 2)
                : Math.max(0,Math.floor(glow*4));
              box(x,edge-j,1,1,colors[band]);
            }
          }
        }
        const top=-Math.round(p*(heal?6:8)*(1-.55*side(x)));
        g.drawImage(img,x,0,1,cut,x,top,1,cut-gap-top);
      }
      if(p>.15) {
        box(left+1,seam-1,corner-left,2,heal?'#dce3fa':'#ffe783');
        box(left+1,seam+1,corner-left,1,heal?'#474358':'#7f340b');
      }
    }
    // A short flash, then a rising plus, coin or jewel and trailing stars.
    if(i>=3 && i<=10) {
      const cy=seam-Math.round(6+(i-3)*4.4);
      g.globalAlpha=[.36,.75,1,.96,.86,.73,.48,.24][i-3];
      for(let j=0;j<5;j++){
        const x=cx+[-15,12,-9,18,6][j], y=cy+[4,-4,-10,8,10][j];
        const r=(i+j)%3+1;
        box(x-r,y,2*r+1,1,light);
        box(x,y-r,1,2*r+1,'#fffdec');
      }
      if(i>=4) {
        if(heal) {
          for(const [r,c] of [[3,shade],[2,light],[1,'#fff']]){
            box(cx-r,cy-r-3,2*r+1,2*r+7,c);
            box(cx-r-3,cy-r,2*r+7,2*r+1,c);
          }
        } else {
          if (gold) {
            for(let y=-7;y<=7;y++){
              const r=Math.min(6,9-Math.abs(y));
              box(cx-r,cy+y,2*r+1,1,"#531d0e");
            }
          }
          for(let y=-6;y<=6;y++){
            const r=gold ? Math.min(4,7-Math.abs(y)) : 6-Math.abs(y);
            box(cx-r,cy+y,2*r+1,1,shade);
            if(r) box(cx-r+1,cy+y,2*r-1,1,light);
            if(r>1) box(cx-r+1,cy+y,r-1,1,'#fff7cb');
            if(gold && Math.abs(y)<=3) box(cx,cy+y,1,1,"#b35306");
          }
        }
      }
    }
    g.restore();
  });
  return canvas.toDataURL().split(',')[1];
}
