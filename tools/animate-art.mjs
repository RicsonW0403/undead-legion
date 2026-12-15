// source tools/env.sh && node tools/animate-art.mjs
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'legion-'));
const out = 'src/art/motion';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
try {
  execFileSync(process.execPath, ['tools/import-art.mjs'], { env: { ...process.env, ANIMATION_SOURCES: dir } });
  const page = await browser.newPage();
  const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json')));
  for (const name of Object.keys(manifest)) {
    const src = readFileSync(join(dir, name + '.png')).toString('base64');
    const png = await page.evaluate(animate, { name, src });
    writeFileSync(join(out, name + '.png'), Buffer.from(png, 'base64'));
  }
} finally {
  await browser.close();
  rmSync(dir, { recursive: true, force: true });
}

async function animate({ name, src }) {
  const img = new Image();
  img.src = 'data:image/png;base64,' + src;
  await img.decode();
  const { width: w, height: h } = img;
  const [role, variant, rank] = name.split('-');
  const type = role === 'boss' ? role : variant;
  const level = rank ?? variant;
  const dir = role === 'soldier' ? 1 : -1;
  const slime = type === '1', zombie = type === '3', demon = type === '4';
  const mounted = type === '5' || type === 'knight';
  const pad = Math.ceil(h * (type === 'infantry' ? .95 : .7)), width = w + 2 * pad, height = h + 2 * pad;
  function canvas(x, y) {
    const c = document.createElement('canvas');
    c.width = x;
    c.height = y;
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = false;
    return g;
  }
  const sheet = canvas(width * 6, height * 2);
  const body = canvas(w,h), limb = canvas(w,h);
  body.drawImage(img,0,0);
  // Each entry gives shoulder, grip and the outline of the entire held item,
  // including the original hand and pommel. Coordinates use the imported grid.
  const sword = {
    infantry: [
      [18,20,26,25,[23,0,31,0,31,32,23,32,23,24,21,23,21,19,23,19]],
      [23,22,29,26,[25,0,34,0,34,34,27,34,26,29,26,24,24,23,24,19,25,19]],
      [27,23,34,27,[30,0,41,0,41,35,31,35,30,25,27,23,27,19,30,18]],
    ],
    heavyArmour: [
      [17,21,26,21,[23,0,30,0,30,19,21,19,21,16,23,16]],
      [22,22,30,21,[27,0,37,0,37,19,26,19,26,17,27,17]],
      [28,23,35,21,[31,0,44,0,44,19,30,18,30,16,31,16]],
    ],
    knight: [
      [25,17,31,13,[28,0,46,0,46,15,34,15,34,17,29,17,29,13,28,13]],
      [24,18,29,16,[25,0,44,0,44,15,32,16,30,19,26,19,26,15,25,15]],
      [27,21,32,17,[29,0,48,0,48,16,36,16,33,19,29,19]],
    ],
    2: [
      [15,19,10,21,[0,0,9,0,10,14,13,16,14,25,0,25]],
      [16,21,11,23,[0,0,10,0,10,14,14,18,14,28,0,28]],
      [19,22,12,25,[0,7,6,7,13,18,16,20,16,31,0,31]],
      [24,28,16,32,[0,7,6,7,15,22,20,25,20,38,0,38]],
      [26,30,18,36,[0,9,6,9,17,26,21,30,21,41,0,41]],
      [30,32,21,38,[0,6,7,6,20,24,25,30,27,44,0,44]],
      [32,35,22,41,[0,9,8,9,21,28,29,34,28,50,0,50]],
      [37,35,29,39,[0,35,8,15,15,17,18,34,23,31,33,40,31,46,26,45,0,63]],
    ],
    5: [
      [19,13,13,11,[4,0,10,0,15,9,16,13,11,13,4,4]],
      [19,14,14,12,[5,0,10,0,16,10,16,15,12,15,5,6]],
      [20,16,16,14,[2,0,8,0,18,12,18,16,14,16,2,6]],
      [29,21,23,18,[1,0,7,0,25,16,25,20,21,20,1,6]],
      null,null,null,
      [48,27,42,31,[0,54,39,24,46,28,45,36,35,40,0,61]],
    ],
  }[type]?.[level-1];
  // Shoulder and silhouette of the near arm, including cuffs and knuckles.
  const arm = zombie && [
    [18,14,[15,13,20,11,25,14,25,25,17,25,15,22]],
    [9,20,[0,17,6,17,11,19,10,23,8,26,0,26]],
    [12,20,[0,16,7,16,14,20,14,25,8,28,0,28]],
    [14,21,[0,20,9,17,15,20,17,26,12,34,0,34]],
    [15,21,[0,18,9,15,16,20,16,27,13,37,0,37]],
    [17,25,[0,22,8,19,18,22,21,30,18,44,0,44]],
    [19,27,[0,25,10,21,22,24,22,33,20,49,0,49]],
    [18,32,[0,32,11,25,19,29,23,35,16,54,0,55]],
  ][level-1];
  // The bracer, fist, haft and head move as one piece around the elbow.
  const hammer = role==='boss' && [
    [43,48,[0,51,27,51,28,62,36,45,41,44,49,47,51,56,41,70,31,72,42,82,28,94,0,94]],
    [44,47,[0,50,28,50,30,60,37,43,41,43,50,48,48,58,39,66,32,69,41,68,39,80,29,94,0,94]],
    [44,46,[0,46,28,46,30,57,37,43,41,43,50,48,46,59,39,65,33,68,40,66,39,80,28,92,0,92]],
  ][level-1];
  const rising = sword && level === '8';
  if (sword || arm || hammer) {
    const path = new Path2D();
    const outline = (sword || arm || hammer).at(-1);
    for (let j=0;j<outline.length;j+=2) path.lineTo(outline[j],outline[j+1]);
    path.closePath();
    for (let y=0;y<h;y++) for (let x=0;x<w;x++) {
      if (!body.isPointInPath(path,x+.5,y+.5)) continue;
      limb.drawImage(img,x,y,1,1,x,y,1,1);
      body.clearRect(x,y,1,1);
    }
  }
  if (arm) {
    // Retain the rounded shoulder under the rotating sleeve.
    const [sx,sy] = arm;
    const radius = Math.round(h*.105);
    body.save();
    body.beginPath();
    body.arc(sx,sy,radius,0,Math.PI*2);
    body.clip();
    body.drawImage(img,0,0);
    body.restore();
    if (level==='1') {
      body.drawImage(img,10,18,5,8,14,18,7,8);
      body.drawImage(img,18,25,6,3,18,23,6,5);
    }
  }
  if (rising && mounted) {
    // The blade hides the chest and upper legs. Continue the barding down to the hooves.
    body.clearRect(0,43,19,15);
    body.drawImage(img,48,34,13,16,21,33,14,18);
    body.drawImage(img,51,43,8,12,31,35,8,13);
    body.drawImage(img,30,48,8,10,23,43,8,10);
  }
  function cleanEdges(layer) {
    // Drop isolated remnants at the extraction boundary.
    const pixels = layer.getImageData(0,0,w,h);
    const seen = new Set();
    for (let p=0;p<w*h;p++) {
      if (seen.has(p) || !pixels.data[p*4+3]) continue;
      const group=[p];
      seen.add(p);
      for (const q of group) {
        for (const n of [q-1,q+1,q-w,q+w,q-w-1,q-w+1,q+w-1,q+w+1]) {
          if (seen.has(n) || !pixels.data[n*4+3] || Math.abs(n%w-q%w)>1) continue;
          group.push(n);
          seen.add(n);
        }
      }
      if (group.length<=8) for (const q of group) pixels.data[q*4+3]=0;
    }
    layer.putImageData(pixels,0,0);
  }
  if (sword || arm || hammer) cleanEdges(body);
  // Only early Death Knights swing behind their mounts. Knights and the
  // level-eight Death Knight draw the hand and sword in the foreground.
  const roar = type==='5' && [
    [24,24,3,30],[25,25,4,31],[29,26,5,34],
  ][level-5];
  const horse = type==='5' && !rising && canvas(w,h);
  if (horse) {
    const outline = [
      [0,9,9,9,15,15,17,30,0,30],
      [0,11,11,11,17,17,17,33,0,33],
      [0,10,10,10,19,17,21,36,0,36],
      [0,11,12,11,24,22,26,43,0,43],
      [0,0,26,0,30,15,30,28,20,34,0,36],
      [0,0,31,0,32,20,26,30,0,37],
      [0,0,35,0,36,24,27,33,0,40],
    ][level-1];
    const path = new Path2D();
    for (let j=0;j<outline.length;j+=2) path.lineTo(outline[j],outline[j+1]);
    path.closePath();
    for (let y=0;y<h;y++) for (let x=0;x<w;x++) {
      if (!horse.isPointInPath(path,x+.5,y+.5)) continue;
      horse.drawImage(body.canvas,x,y,1,1,x,y,1,1);
      if (roar) body.clearRect(x,y,1,1);
    }
  }
  // Wing roots and contours follow the outside of each demon's horns,
  // shoulder armour and fists. Keep the floor flames on the body layer.
  const wings = demon && [
    [[12,17, 0,6, 9,6, 11,14, 13,18, 10,20, 0,22],
     [28,17, 41,7, 31,7, 28,16, 31,20, 41,22]],
    [[12,18, 0,8, 8,8, 11,16, 14,20, 10,23, 0,23],
     [31,18, 46,9, 33,9, 30,18, 34,22, 46,23]],
    [[14,20, 0,10, 10,10, 14,18, 12,24, 0,27],
     [34,19, 50,6, 36,6, 35,15, 32,18, 37,25, 50,28]],
    [[20,21, 0,4, 15,4, 17,15, 22,20, 17,25, 17,34, 0,34],
     [46,21, 67,4, 49,4, 51,13, 45,20, 49,25, 50,34, 67,34]],
    [[23,19, 0,0, 26,0, 25,10, 29,15, 20,22, 19,26, 14,36, 0,36],
     [59,19, 84,0, 55,0, 62,9, 57,17, 61,21, 63,26, 65,36, 84,37]],
    [[25,22, 0,0, 27,0, 26,11, 29,19, 22,25, 18,31, 17,43, 0,43],
     [60,22, 90,0, 55,0, 62,12, 57,19, 61,23, 64,31, 65,42, 90,43]],
    [[33,22, 0,0, 41,0, 35,6, 34,16, 37,19, 30,25, 30,31, 25,38, 23,46, 0,46],
     [77,22, 111,0, 70,0, 78,7, 78,16, 75,19, 80,25, 82,36, 84,45, 111,45]],
    [[23,23, 0,0, 25,0, 24,12, 27,19, 21,26, 20,31, 15,45, 7,45, 6,51, 0,51],
     [63,23, 79,0, 56,0, 64,9, 60,20, 65,26, 68,36, 69,46, 79,46]],
  ][level-1].map(([x,y,...outline],side) => {
    const layer = canvas(w,h);
    const path = new Path2D();
    for (let j=0;j<outline.length;j+=2) path.lineTo(outline[j],outline[j+1]);
    path.closePath();
    for (let row=0;row<h;row++) for (let col=0;col<w;col++) {
      if (!layer.isPointInPath(path,col+.5,row+.5)) continue;
      layer.drawImage(img,col,row,1,1,col,row,1,1);
      body.clearRect(col,row,1,1);
    }
    cleanEdges(layer);
    return {x,y,side,layer};
  });
  if (wings) cleanEdges(body);
  // Tapered pixel ribbons follow the tip through release, contact and follow-through.
  function trail(angle, sweep, radius, thickness, color) {
    const steps = Math.ceil(Math.abs(sweep)*radius*2);
    for (let j=0; j<=steps; j++) {
      const t=j/steps, a=angle-sweep*(1-t);
      const depth=Math.ceil(thickness*Math.sin(t*2.65));
      for (let k=0;k<depth;k++) {
        sheet.globalAlpha=(.18+.82*t)*(1-k/(depth+1));
        sheet.fillStyle=k===0 ? '#fffce5' : color;
        sheet.fillRect(Math.round(Math.cos(a)*(radius-k)),Math.round(Math.sin(a)*(radius-k)),1,1);
      }
    }
    sheet.globalAlpha=1;
  }
  // Six breathing poses, then anticipation, draw-back, release, impact and recovery.
  const poses = [[0,0],[.55,0],[1,0],[.55,0],[0,0],[-.5,0],
    [.5,-.14],[1,-.32],[.25,.35],[0,1],[.6,.76],[.3,.23]];
  poses.forEach(([breath, strike], i) => {
    sheet.save();
    sheet.translate(i%6*width+pad, Math.floor(i/6)*height+pad);
    const crouch = Math.round(h * (slime ? .095 : .042) * breath);
    const sway = [0, 1, 1, 0, -1, -1][i] ?? 0;
    const lean = dir * (sway + strike * h * (mounted ? .12 : .16));
    const offset = y => Math.round(lean * Math.min(1, (h-y)/(.46*h)));
    const dy = y => Math.round(crouch * Math.min(1,(h-y)/(.55*h)));
    if (wings) {
      const step = i-6;
      // Gather, spread high, snap down, then fold and return.
      for (const {x,y,side,layer} of wings) {
        const sign = side ? -1 : 1;
        sheet.save();
        sheet.translate(x+offset(y),y+dy(y));
        sheet.rotate(sign*(i<6 ? -.09*breath : [.18,.66,.43,-.18,-.46,-.12][step]));
        if (i>=6) sheet.scale([.88,.86,1.05,1.15,.69,.9][step],1);
        sheet.drawImage(layer.canvas,-x,-y);
        sheet.restore();
      }
      // A pair of hot gusts breaks away from the leading wing.
      if (step>=2 && step<=4) {
        sheet.save();
        sheet.translate(offset(h*.4)+Math.round(w*.24),Math.round(h*.52));
        const reach = Math.round(w*.24+h*[.03,.16,.34][step-2]);
        for (let n=0;n<2;n++) {
          trail(Math.PI-.54+.25*n,-1.22+.2*n,reach-n*Math.ceil(h*.13),
            Math.ceil(h*.09),level>=7?'#ffaf32':'#ff4d48');
        }
        sheet.restore();
      }
    }
    // Keep the soles planted. Draw overlapping rows when stretching.
    for (let y=0; y<h; y++) {
      const dest = y+dy(y), rows = y+1+dy(y+1)-dest;
      if (!rows) continue;
      const spread = slime ? Math.round(w*(.055*breath+.13*strike)) : 0;
      const dx = offset(y)-spread;
      sheet.drawImage(i<6 && !demon ? img : body.canvas,0,y,w,1,dx,dest,w+spread*2,rows);
    }
    if (roar && i>=6) {
      const [neckX,neckY,mx,my] = roar;
      const step = i-6;
      sheet.save();
      sheet.translate(neckX+offset(neckY),neckY+dy(neckY));
      sheet.rotate([-.08,.14,.39,.32,.17,.04][step]);
      sheet.drawImage(horse.canvas,-neckX,-neckY);
      sheet.translate(mx-neckX,my-neckY);
      if (step>=2 && step<=4) {
        sheet.fillStyle='#230936';
        sheet.fillRect(-2,-1,6,3);
        sheet.fillStyle='#ffb6ff';
        sheet.fillRect(-2,0,5,1);
        // The waves travel toward the opposing platform as the jaw opens.
        sheet.rotate(-.23);
        for (let n=0;n<3;n++) {
          const r=5+5*n+5*(step-2);
          if (step===2 && n===2) continue;
          for (let j=-r;j<=r;j++) {
            const a=j/r*.68;
            const x=Math.round(-Math.cos(a)*r), y=Math.round(Math.sin(a)*r);
            sheet.globalAlpha=(step===4?.6:1)*(1-.45*Math.abs(j/r));
            sheet.fillStyle='#a227f5';
            sheet.fillRect(x-1,y,3,2);
            sheet.fillStyle='#ffeaff';
            sheet.fillRect(x,y,1,1);
          }
        }
      }
      sheet.restore();
    }
    if (hammer && i>=6) {
      const [ex,ey] = hammer;
      const step = i-6;
      // Raise the elbow first, hold the weight overhead, then drive down and rebound.
      const lift = [.38,1.22,1.02,.54,.34,.16][step];
      const angle = [.62,2.02,1.69,.34,.09,.29][step];
      const sx = ex+5, sy = ey-12;
      const dx = Math.round(5-5*Math.cos(lift)-12*Math.sin(lift));
      const dyArm = Math.round(-12-5*Math.sin(lift)+12*Math.cos(lift));
      sheet.save();
      sheet.translate(sx+offset(sy),sy+dy(sy));
      sheet.rotate(lift);
      sheet.drawImage(img,ex-6,ey-11,13,15,-11,1,13,15);
      sheet.restore();
      sheet.translate(ex+offset(sy)+dx,ey+dy(sy)+dyArm);
      // Two luminous arcs follow the hammer head, then erupt into sparks.
      if (step>=2 && step<=4) {
        const sweep = [-.53,-1.53,-.69][step-2];
        trail(2.4+angle,sweep,46,8,'#b037ff');
        trail(2.4+angle,sweep,36,4,'#efa4ff');
      }
      if (step===3 || step===4) {
        sheet.save();
        sheet.translate(-37,19);
        for (let n=0;n<11;n++) {
          const a=n*2.4, length=17+(n%4)*3+(step===4?7:0);
          for (let j=0;j<6;j++) {
            sheet.fillStyle=j<2?'#fffad6':n%2?'#ffc552':'#d980ff';
            sheet.fillRect(Math.round(Math.cos(a)*(length-j)),Math.round(Math.sin(a)*(length-j)),2,2);
          }
        }
        sheet.restore();
      }
      sheet.rotate(angle);
      sheet.drawImage(limb.canvas,-ex,-ey);
    }
    if (arm && i>=6) {
      const [sx,sy] = arm;
      const step = i-6;
      const lift = [.35,1.1,1.51,.8,-.12,.05][step];
      const push = level==='1' ? [0,3,6,8,5,1][step] : Math.round(h*[0,.015,.035,.045,.025,0][step]);
      if (level==='1') {
        for (let n=0;n<push;n++) sheet.drawImage(img,15,13,5,5,sx+offset(sy)-n-2,sy+dy(sy)-1,5,5);
      }
      sheet.translate(sx+offset(sy)-push,sy+dy(sy));
      const angle = level==='1' ? [.67,1.54,2.05,1.72,.95,.34][step] : lift;
      if (step===3 || step===4) {
        const radius = h*[.34,.31,.37,.41,.4,.4,.42,.44][level-1];
        for (let n=-1;n<=1;n++) trail(level==='1' ? angle+1.45 : 2.23+lift,-.69,radius+n*h*.065,2,'#c4e67e');
      }
      sheet.rotate(angle);
      sheet.drawImage(limb.canvas,-sx,-sy);
    }
    if (sword && i>=6) {
      sheet.save();
      const [sx,sy,gx,gy] = sword;
      const step = i-6;
      const ax = sx+offset(sy), ay = sy+dy(sy);
      const reach = Math.hypot(gx-sx,gy-sy)+h*(mounted ? .07 : .09);
      const pose = rising ? [.52,.85,.48,-.22,-.73,.11] : [-.24,-1.07,-.74,-.05,.68,.36];
      const extension = [.74,.94,1,1,.95,.76][step];
      const tx = Math.round(dir*reach*extension*Math.cos(pose[step]));
      const lift = type==='heavyArmour' ? [0,0,0,6,0,0][step] : 0;
      const ty = Math.round(reach*extension*Math.sin(pose[step]))-lift;
      const radius = Math.max(2,Math.round(h*(mounted ? .049 : .069)));
      const colors = type==='2' ? ['#180f1a','#77616c','#f7e4cd'] :
        type==='5' ? ['#110919','#482459','#bc8ed9'] : ['#15121d','#585773','#c6cbde'];
      sheet.translate(ax,ay);
      // The elbow folds under the wrist during anticipation and opens on contact.
      const elbow = Math.round((1.1-extension)*reach);
      for (let band=0;band<3;band++) {
        sheet.fillStyle=colors[band];
        const r=Math.max(1,radius-band);
        for (let j=0;j<=reach*2;j++) {
          const t=j/(reach*2);
          const x=Math.round(tx*t-dir*elbow*Math.sin(t*Math.PI)*.45);
          const y=Math.round(ty*t+elbow*Math.sin(t*Math.PI));
          sheet.fillRect(x-r,y-r-(band===2?1:0),2*r,2*r);
        }
      }
      sheet.translate(tx,ty);
      const tip = {
        infantry: [[25,0],[28,1],[33,0]], heavyArmour: [[25,0],[30,1],[34,2]],
        knight: [[38,0],[35,0],[42,0]],
        2: [[1,6],[1,7],[1,9],[1,9],[1,11],[2,8],[1,11],[1,58]],
        5: [[5,0],[6,1],[3,2],[3,1],null,null,null,[1,56]],
      }[type][level-1];
      const rest = Math.atan2(tip[1]-gy,tip[0]-gx);
      const turn = rising ? 1 : dir;
      const swing = rising ? 1.1 : mounted || type==='2' ? .96 : 1.51;
      const rotation = turn*[-.12,-.56,.05,swing,swing+.49,.32][step];
      if (step===3 || step===4) {
        const length = Math.hypot(tip[0]-gx,tip[1]-gy);
        trail(rest+rotation-turn*.13,turn*(step===3?1.3:.61),length,Math.ceil(h*.08),
          dir===1 ? '#69deff' : '#bf83ff');
      }
      sheet.rotate(rotation);
      sheet.drawImage(limb.canvas,-gx,-gy);
      if (type==='heavyArmour') {
        // The shield hides the grip in the source pose.
        sheet.fillStyle='#191527';
        sheet.fillRect(-3,-2,6,7);
        sheet.fillStyle='#737694';
        sheet.fillRect(-2,-2,4,5);
        sheet.fillStyle='#c5cce1';
        sheet.fillRect(-2,-2,4,2);
        sheet.fillStyle='#ffbb42';
        sheet.fillRect(-2,4,4,1);
      }
      sheet.restore();
      if (horse) {
        for (let y=0;y<h;y++) {
          const dest=y+dy(y), rows=y+1+dy(y+1)-dest;
          if (rows) sheet.drawImage(horse.canvas,0,y,w,1,offset(y),dest,w,rows);
        }
      }
      if (type==='heavyArmour') {
        // The shield is closest to the camera. Restore its face and rim with
        // exactly the same row offsets as the torso, over the entire sword arm.
        const [left,top,bottom] = [[15,19,43],[17,19,45],[22,18,45]][level-1];
        for (let y=top;y<bottom;y++) {
          const dest=y+dy(y), rows=y+1+dy(y+1)-dest;
          if (rows) sheet.drawImage(body.canvas,left,y,w-left,1,left+offset(y),dest,w-left,rows);
        }
      }
    }
    sheet.restore();
  });
  return sheet.canvas.toDataURL().split(',')[1];
}
