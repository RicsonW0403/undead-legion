const { chromium } = require('playwright'),
  fs = require('fs');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
  try {
    const p = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    p.on('console', (m) => {
      if (m.type() === 'log') console.log(m.text());
    });
    p.on('pageerror', console.error);
    await p.goto('http://localhost:5178/?mode=local', { waitUntil: 'networkidle' });
    await p.waitForFunction(() => window.__legion?.balanceShown != null);
    await p.evaluate(async () => {
      const { createScene } = await import('/src/scene.js'),
        { createOverlay } = await import('/src/overlay.js'),
        { playRound } = await import('/server/engine.ts'),
        { RULES, seededDraw } = await import('/server/legion-rules.ts'),
        { playbackBeats, stateAt, beatMs } = await import('/src/playback.js');
      const img = async (s) => {
        let i = new Image();
        i.src = '/src/art/' + s;
        await i.decode();
        return i;
      };
      const hellfire = await img('hellfire.webp'),
        kingdom = await img('kingdom.webp');
      await document.fonts.load('100px Jersey');
      function canvas(w, h) {
        const a = document.createElement('canvas');
        a.width = w;
        a.height = h;
        a.getBoundingClientRect = () => ({ width: w, height: h });
        return a;
      }
      const src = canvas(1920, 740),
        ov = canvas(1920, 1080),
        out = canvas(1920, 1080),
        g = out.getContext('2d');
      g.scale(1.5, 1.5);
      let clock = 0;
      const scene = createScene(src, { kingdom, hellfire, now: () => clock }),
        overlay = createOverlay(ov);
      scene.resize();
      overlay.resize();
      const d = seededDraw(36),
        ev = playbackBeats(
          playRound(RULES, (n, l) => (l === 'opening' ? 227899 : d(n, l)), {
            record: true,
            reelDraw: seededDraw(1036),
          }).events,
        ),
        st = ev.map((_, i) => stateAt(ev, i - 1)),
        l = scene.layout();

      function run(seed) {
        const draw = seededDraw(seed);
        return playbackBeats(
          playRound(RULES, (n, label) => (label === 'opening' ? 227899 : draw(n, label)), {
            record: true,
            reelDraw: seededDraw(seed + 1000),
          }).events,
        );
      }
      const montage = [run(1), ev, run(507)].map((beats, j) => {
        const i = beats.length - (j === 2 ? 1 : 2),
          beat = beats[i];
        return { state: stateAt(beats, i - 1), beat, duration: beatMs(beat) };
      });
      function win(j, ms) {
        const { state, beat, duration } = montage[j];
        art(1.07);
        shade(0.6);
        overlay.render(state, beat, ms / duration, 1);
        g.drawImage(ov, 0, 0, 1280, 720);
      }
      const clamp = (x) => Math.min(1, Math.max(0, x)),
        ease = (x) => 1 - (1 - clamp(x)) ** 3;
      function draw(i, u) {
        scene.render(st[i], ev[i], clamp(u), 1);
      }
      function art(z = 1) {
        const w = 1280 * z,
          h = (w * hellfire.height) / hellfire.width;
        g.drawImage(hellfire, (1280 - w) / 2, 360 - h / 2, w, h);
      }
      function battle(i, u, z = 1, fx = 0.5, fy = 0.5, story) {
        if (story) scene.render(story.before[i], story.a[i], clamp(u), 1);
        else draw(i, u);
        let r = l.window;
        let w = r.w / z,
          h = r.h / z;
        g.drawImage(src, r.x + fx * (r.w - w), r.y + fy * (r.h - h), w, h, 0, 0, 1280, 720);
      }
      function shade(a) {
        g.fillStyle = 'rgba(10,3,18,' + a + ')';
        g.fillRect(0, 0, 1280, 720);
      }
      const gold = ['#fffcd4', '#ffdb59', '#e98526'],
        white = ['#fff', '#fff1d6', '#efb990'];
      function word(str, x, y, fs, pal = gold, limit = 1190) {
        g.save();
        g.font = fs + 'px Jersey';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.lineJoin = 'round';
        let grad = g.createLinearGradient(0, y - fs * 0.35, 0, y + fs * 0.35);
        pal.forEach((v, i) => grad.addColorStop(i / (pal.length - 1), v));
        g.strokeStyle = '#120615';
        g.lineWidth = fs * 0.095;
        g.strokeText(str, x, y + fs * 0.055, limit);
        g.fillStyle = '#88301a';
        g.fillText(str, x, y + fs * 0.055, limit);
        g.strokeText(str, x, y, limit);
        g.fillStyle = grad;
        g.fillText(str, x, y, limit);
        g.restore();
      }
      function sparks(t, count = 90) {
        g.save();
        g.globalCompositeOperation = 'lighter';
        for (let i = 0; i < count; i++) {
          let u = (i * 0.618 + t * (0.19 + 0.04 * (i % 7))) % 1,
            x = (i * 557 + 80 * Math.sin(u * 3 + i) + 1280) % 1280,
            y = 750 - 800 * u,
            s = 2 + (i % 5);
          g.fillStyle = i % 3 ? '#ff5b1c' : '#ffd557';
          g.globalAlpha = Math.sin(Math.PI * u) * 0.78;
          g.fillRect(x, y, s, s * 1.4);
        }
        g.restore();
      }
      function lines(x, y, w) {
        g.fillStyle = '#ffc052';
        for (let i of [-1, 1]) {
          g.fillRect(x + i * 18, y - 1, i * w, 3);
          g.fillRect(x + i * (w + 18) - 3, y - 3, 7, 7);
        }
        g.save();
        g.translate(x, y);
        g.rotate(Math.PI / 4);
        g.fillRect(-7, -7, 14, 14);
        g.restore();
      }
      function vignette() {
        const gr = g.createRadialGradient(640, 348, 300, 640, 350, 790);
        gr.addColorStop(0, '#10001700');
        gr.addColorStop(1, '#050012ad');
        g.fillStyle = gr;
        g.fillRect(0, 0, 1280, 720);
      }

      const stories = [
        [3, 119000],
        [6, 196000],
      ].map(([seed, opening]) => {
        const d = seededDraw(seed);
        const a = playbackBeats(
          playRound(RULES, (n, l) => (l === 'opening' ? opening : d(n, l)), {
            record: true,
            reelDraw: seededDraw(1036),
          }).events,
        );
        return { a, before: a.map((_, i) => stateAt(a, i - 1)) };
      });
      const heroes = await Promise.all(
        ['infantry', 'heavyArmour', 'knight'].map((n) =>
          Promise.all([img('soldier-' + n + '-3.png'), img('motion/soldier-' + n + '-3.png')]),
        ),
      );
      function hero(j, x, y, h, u) {
        let [p, s] = heroes[j],
          k = h / p.height,
          w = s.width / 6,
          b = s.height / 2,
          f = Math.floor(10 * u) % 6;
        g.fillStyle = '#080315aa';
        g.beginPath();
        g.ellipse(x, y, h * 0.48, 18, 0, 0, 7);
        g.fill();
        g.drawImage(s, f * w, 0, w, b, x - (w * k) / 2, y - ((b + p.height) * k) / 2, w * k, b * k);
      }
      function fight(j, i, u, durations, z) {
        for (let d of durations) {
          if (u < d) {
            battle(i, u / d, z, 0.57, 0.57, stories[j]);
            return;
          }
          u -= d;
          i++;
        }
      }
      window.frame = (f) => {
        let t = f / 30;
        clock = t * 1000;
        g.fillStyle = '#100618';
        g.fillRect(0, 0, 1280, 720);
        g.imageSmoothingEnabled = false;

        if (t < 2) {
          art(1.14 - 0.06 * t);
          shade(0.47);
          vignette();
          for (let j of [0, 2, 1])
            hero(
              j,
              246 + j * 385 - 220 * (1 - ease((t - j * 0.12) * 2)),
              597,
              [295, 356, 333][j],
              t + j * 0.2,
            );
          sparks(t);
          word('UNDEAD LEGION', 640, 125, 153 + 10 * ease(t));
          lines(640, 210, 315);
        } else if (t < 3.5 || (t >= 6.5 && t < 8) || (t >= 11 && t < 12.5)) {
          let j = t < 4 ? 0 : t < 9 ? 1 : 2,
            u = t - [2, 6.5, 11][j],
            b = j === 2 ? hellfire : kingdom;
          let w = 1510 + u * 64,
            h = (w * b.height) / b.width;
          g.drawImage(b, -j * 108, 360 - h / 2, w, h);
          shade(0.57);
          vignette();
          hero(j, 265 + 55 * u - 125 * (1 - ease(u * 3)), 575, 419 + u * 17, u);
          sparks(t, 65);
          let x = 893 + 160 * (1 - ease(u * 4));
          word(['I', 'II', 'III'][j], x, 230, 80, white);
          lines(x, 285, 162);
          word(['INFANTRY', 'HEAVY ARMOUR', 'KNIGHT'][j], x, 383, 147, gold, 685);
        } else if (t < 6.5) fight(0, 18, t - 3.5, [0.6, 0.55, 0.55, 0.45, 0.85], 1);
        else if (t < 11) fight(1, 71, t - 8, [0.65, 0.62, 0.8, 0.93], 1.14);
        else if (t < 14.5) {
          fight(2, 129, t - 12.5, [0.72, 0.5, 0.78], 1.05);
        } else if (t < 16) {
          battle(132, (t - 14.5) / 1.5);
        } else if (t < 20) {
          let v = (t - 16) * 2;
          battle([133, 134, 139, 140, 143, 145, 147, 149][Math.floor(v)], v % 1);
        } else if (t < 21) {
          battle(150, (t - 20) * 0.85);
        } else if (t < 23) {
          win(0, 1290 + (t - 21) * 3250);
        } else if (t < 25) {
          win(1, 4330 + (t - 23) * 2700);
        } else if (t < 27.5) {
          win(2, 350 + (t - 25) * 1830);
        } else {
          const u = t - 27.5;
          art(1.09 - 0.025 * u);
          shade(0.55);
          vignette();
          sparks(t, 180);
          g.save();
          g.translate(640, 313);
          let z = 1.23 - 0.23 * ease(u * 3);
          g.scale(z, z);
          word('UNDEAD', 0, -83, 226, white, 1060);
          word('LEGION', 0, 90, 252, gold, 1000);
          lines(0, 213, 335);
          g.restore();
          g.globalAlpha = ease((u - 0.26) * 3);
          word('PLAY NOW', 640, 595, 72, white);
          g.globalAlpha = 1;
        }
        for (let cut of [0, 2, 3.5, 6.5, 8, 11, 12.5, 14.5, 16, 20, 21, 23, 25, 27.5])
          if (t >= cut && t < cut + 0.16) {
            g.fillStyle = 'rgba(255,196,102,' + 0.48 * (1 - (t - cut) / 0.16) ** 2 + ')';
            g.fillRect(0, 0, 1280, 720);
          }
        g.font = '24px Jersey';
        g.fillStyle = '#0c0712';
        g.fillRect(0, 691, 1280, 29);
        g.fillStyle = '#e8d6d1';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(
          t >= 21 && t < 27.5 ? 'SEPARATE ROUNDS   •   SELECTED WINS' : 'SELECTED GAMEPLAY HIGHLIGHTS',
          640,
          706,
        );
        if (t > 29.65) shade(clamp((t - 29.65) / 0.32));
        return out.toDataURL('image/jpeg', 0.94).split(',')[1];
      };
    });
    for (let f = 0; f < 900; f++) {
      const data = await p.evaluate((f) => window.frame(f), f);
      fs.writeFileSync('promo/frames/' + String(f).padStart(4, '0') + '.jpg', Buffer.from(data, 'base64'));
      if (f % 150 === 0) console.log(f);
    }
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
