// Screenshot + smoke-test driver for Sky Courier.
// Usage: node tools/shot.mjs [start|play|land|end|live] [out.jpg]
// Live mode plays the game with scripted keys to verify the full loop.
import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const mode = process.argv[2] || 'start';
const out = process.argv[3];
const entry = '/home/hatch/workspace/makefun/best-flight-game-20261126-0057';
const query = mode === 'live' ? '' : `?shot=${mode}&seed=1`;
const url = `file://${entry}/game/index.html${query}`;

const browser = await chromium.launch({
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--allow-file-access-from-files'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
const requests = [];
page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push('CONSOLE: ' + m.text()); });
page.on('request', (r) => requests.push(r.url()));
await page.goto(url, { waitUntil: 'load', timeout: 30000 });
await page.waitForTimeout(800);
if (mode !== 'live') {
  try {
    await page.waitForFunction(() => window.__shotReady === true, null, { timeout: 8000 });
  } catch { console.log('NOTE: __shotReady not set'); }
  await page.waitForTimeout(400);
}

async function gameState() {
  return page.evaluate(() => {
    const g = window.__game;
    return g ? { state: g.state, score: g.score, mission: g.mission, rings: g.rings, fuel: g.fuel, speed: g.speed, alt: g.altitude } : null;
  });
}

if (mode === 'live') {
  console.log('initial:', JSON.stringify(await gameState()));
  // Start the flight with Enter.
  await page.keyboard.press('Enter');
  await page.waitForTimeout(500);
  console.log('after Enter:', JSON.stringify(await gameState()));
  // Hold throttle up + fly straight for a while.
  await page.keyboard.down('Shift');
  await page.waitForTimeout(6000);
  await page.keyboard.up('Shift');
  console.log('after 6s flight:', JSON.stringify(await gameState()));
  // Bank right briefly, then level.
  await page.keyboard.down('ArrowRight');
  await page.waitForTimeout(1500);
  await page.keyboard.up('ArrowRight');
  await page.waitForTimeout(2000);
  console.log('after bank:', JSON.stringify(await gameState()));
  // Pause and resume.
  await page.keyboard.press('p');
  await page.waitForTimeout(300);
  console.log('paused:', JSON.stringify(await gameState()));
  await page.keyboard.press('p');
  await page.waitForTimeout(300);
  console.log('resumed:', JSON.stringify(await gameState()));
  // Restart.
  await page.keyboard.press('r');
  await page.waitForTimeout(300);
  console.log('after restart:', JSON.stringify(await gameState()));
}

console.log('STATE:', JSON.stringify(await gameState()));
console.log('ERRORS:', errors.length ? errors.join(' | ') : 'none');
console.log('NETWORK REQUESTS:', requests.length ? requests.join(' | ') : 'none');
if (out) {
  await page.screenshot({ path: out, type: 'jpeg', quality: 85 });
  console.log('saved', out);
}
await browser.close();
