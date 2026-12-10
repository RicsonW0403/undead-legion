// A screenshot of a page. Usage: node tools/shot.mjs <url> <out.png> [WxH=390x844 | W H] [waitMs=3000] [jsBeforeShot]
// With no arguments (or only a base URL, default http://localhost:5178, the dev server): the Undead Legion scene set,
// the forest on a phone, a small phone and a landscape phone, and hell on a landscape phone, saved as
// shots/scene-{forest-390x844,forest-320x568,forest-844x390,hell-844x390}.png.
// Source tools/env.sh first on this machine (Chromium's libraries).
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { chromium } from 'playwright';

const args = process.argv.slice(2);
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });

async function shot(url, out, size = '390x844', wait = '3000', js) {
  const [width, height] = size.split('x').map(Number);
  mkdirSync(dirname(out), { recursive: true });
  const page = await browser.newPage({ viewport: { width, height } });
  const logs = [];
  page.on('console', m => { if (m.type() !== 'debug') logs.push(`[${m.type()}] ${m.text()}`); });
  page.on('pageerror', e => logs.push(`[pageerror] ${e.message}`));
  await page.goto(url);
  await page.waitForTimeout(+wait);
  if (js) { const r = await page.evaluate(js); if (r !== undefined) console.log('eval:', JSON.stringify(r)); }
  await page.screenshot({ path: out });
  if (logs.length) console.log(logs.slice(-30).join('\n'));
  await page.close();
}

if (args.length >= 2) {
  const [url, out, ...rest] = args;
  // The size as one WxH argument, or as two numbers W H.
  if (/^\d+$/.test(rest[0] ?? '') && /^\d+$/.test(rest[1] ?? '')) await shot(url, out, `${rest[0]}x${rest[1]}`, ...rest.slice(2));
  else await shot(url, out, ...rest);
} else {
  const base = args[0] ?? 'http://localhost:5178';
  for (const [scene, size] of [['forest', '390x844'], ['forest', '320x568'], ['forest', '844x390'], ['hell', '844x390']]) {
    const out = `shots/scene-${scene}-${size}.png`;
    await shot(`${base}/?scene=${scene}`, out, size, '1200');
    console.log(out);
  }
}
await browser.close();
