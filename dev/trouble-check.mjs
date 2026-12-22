// What the game does when a phone or its connection lets it down, in the real
// game in headless Chromium. Set up as for play-check.mjs, then:
//   node dev/trouble-check.mjs                 # everything, two at a time
//   node dev/trouble-check.mjs picture slow    # only some of it
// BASE serves another copy of the game, to see a check go red on an older version.
import { chromium } from 'playwright';
import { existsSync, mkdirSync, readFileSync } from 'fs';

const BASE = process.env.BASE || 'http://127.0.0.1:8777';
mkdirSync('dev/shots', { recursive: true });
const CDN = {
  'https://unpkg.com/react@18.3.1/umd/react.production.min.js': 'node_modules/react/umd/react.production.min.js',
  'https://unpkg.com/react-dom@18.3.1/umd/react-dom.production.min.js': 'node_modules/react-dom/umd/react-dom.production.min.js',
  'https://unpkg.com/@babel/standalone@8.1.9/babel.min.js': 'node_modules/@babel/standalone/babel.min.js',
};
const chrome = process.env.CHROME || (existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined);
const browser = await chromium.launch({ executablePath: chrome, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
const must = (ok, why) => { if (!ok) throw new Error(why); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

const pages = {};
async function open(name, serviceWorkers = 'block') {
  const context = await browser.newContext({ viewport: { width: 844, height: 390 }, serviceWorkers });
  for (const [url, file] of Object.entries(CDN)) await context.route(url, route => route.fulfill({ body: readFileSync(file), contentType: 'application/javascript', headers: { 'access-control-allow-origin': '*' } }));
  const page = pages[name] = await context.newPage();
  return { context, page };
}
// From the title to the battle, in the Stadium (the smallest place).
async function toBattle(page, first = 'Pikachu') {
  await page.goto(`${BASE}/index.html`);
  await page.locator('text=TAP TO START').click({ timeout: 30000 });
  await page.mouse.click(10, 10);
  await page.locator('text=PLAY ▶').click();
  await page.locator('img[alt="Ash"]').click(); await page.locator("text=I'm Ash!").click();
  await page.locator('img[alt="Misty"]').click(); await page.locator("text=Let's GO!").click();
  for (const n of [first, 'Snorlax', 'Charizard', 'Mew', 'Lapras', 'Gengar']) { await page.locator(`img[alt="${n}"]`).last().click(); await page.locator(`button:has-text("Pick ${n}!")`).click(); }
  await page.locator('text=Pick where to battle').click();
  await page.locator('text=Stadium').first().click();
  await page.locator('text=BATTLE!').click();
  await page.locator('text=Battle Start!').waitFor({ timeout: 40000 });
}
const canMove = page => page.evaluate(() => [...document.querySelectorAll('button')].some(b => !b.disabled && /×\d/.test(b.textContent)));
const untilCanMove = (page, timeout = 40000) => page.waitForFunction(() => [...document.querySelectorAll('button')].some(b => !b.disabled && /×\d/.test(b.textContent)), null, { timeout });
const canAct = page => page.waitForFunction(() => document.querySelector('button[data-next]') || [...document.querySelectorAll('button')].some(b => !b.disabled && /×\d/.test(b.textContent)), null, { timeout: 40000 }).catch(() => { throw new Error('nothing to tap'); });
// One turn, sending out the next Pokemon first if one was knocked out.
const move = async page => {
  await canAct(page);
  const next = page.locator('button[data-next]');
  if (await next.count()) { await next.first().click(); await untilCanMove(page); }
  await page.locator('button:not([disabled])').filter({ hasText: /×\d/ }).first().click();
  await page.waitForTimeout(1500);
  await canAct(page);
};

const CHECKS = {
  async picture() {   // a Pokemon's picture fails to arrive the first time
    const { page } = await open('picture');
    let asked = 0;
    await page.route('**/battle3d.js', async route => { asked = 0; await route.continue(); });
    await page.route('**/pikachu.gif', route => (route.request().resourceType() === 'fetch' && asked++ === 0 ? route.abort() : route.continue()));
    await toBattle(page);
    await page.waitForFunction(() => document.querySelector('[data-side1]')?.dataset.side1 === 'sprite', null, { timeout: 40000 }).catch(() => { throw new Error('Pikachu never appeared'); });
    must(asked >= 2, `the picture was asked for ${asked} times`);
  },
  async slow() {      // the place takes 12 seconds to download
    const { page } = await open('slow');
    let there = false;
    await page.route('**/arenas/stadium/scene.glb', async route => { await sleep(12000); there = true; await route.continue(); });
    await toBattle(page);
    await sleep(3000);
    must(await page.locator('text=Getting the battlefield ready').count(), 'nothing says the place is still coming');
    await page.screenshot({ path: 'dev/shots/trouble-slow.png' });
    while (!there) { must(!(await canMove(page)), 'a move could be tapped before the battlefield was there'); await sleep(250); }
    await untilCanMove(page);
    must(!(await page.locator('text=Getting the battlefield ready').count()), 'it still says the place is coming');
  },
  async back() {      // the graphics chip is taken away for a moment: everything is drawn again as it was
    const { page } = await open('back');
    await page.goto(`${BASE}/dev/arena-harness.html?arena=stadium&p1=charizard.gif&p2=pikachu.gif`);
    await page.waitForFunction(() => window.started, null, { timeout: 40000 });
    await page.evaluate(() => { send(1); send(2); });
    await page.waitForFunction(() => window.scene.actors[1].card && window.scene.actors[2].card && window.scene.actors[2].scale === 1, null, { timeout: 60000 });
    // Frozen solid, so that the same picture can be compared before and after.
    await page.evaluate(() => { scene.ailing(1, 'frozen'); scene.ailing(2, 'frozen'); });
    await sleep(1500);
    const skin = () => page.evaluate(() => [1, 2].map(side => { const { out } = scene.actors[side].card.relief, px = new Uint8Array(out.width * out.height * 4); scene.renderer.readRenderTargetPixels(out, 0, 0, out.width, out.height, px); return Array.from(px.filter((_, i) => i % 97 === 0)); }));
    const before = await skin();
    await sleep(1200);
    const apart = (a, b) => a.map((side, s) => side.reduce((sum, v, i) => sum + Math.abs(v - b[s][i]), 0) / side.length);
    const moved = apart(before, await skin());
    must(Math.max(...moved) < 0.05, `a frozen Pokemon went on moving (${moved.map(v => v.toFixed(2))})`);
    must(before.every(side => side.some(v => v > 40)), 'the check read an empty picture');
    await page.screenshot({ path: 'dev/shots/trouble-before.png' });
    await page.evaluate(() => { window.chip = scene.renderer.getContext().getExtension('WEBGL_lose_context'); chip.loseContext(); });
    await sleep(800);
    await page.evaluate(() => chip.restoreContext());
    await sleep(2500);
    const off = apart(before, await skin());
    await page.screenshot({ path: 'dev/shots/trouble-after.png' });
    must(Math.max(...off) < 1, `the Pokemon came back looking different (${off.map(v => v.toFixed(2))})`);
    must(!(await page.evaluate(() => scene.failed)), 'the 3D battle gave up although the chip came back');
  },
  async gone() {      // the graphics chip is taken away for good, in the middle of an attack
    const { page } = await open('gone');
    await toBattle(page);
    await untilCanMove(page);
    await page.locator('button:not([disabled])').filter({ hasText: /×\d/ }).first().click();
    await page.waitForTimeout(250);
    await page.evaluate(() => document.querySelector('canvas').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext());
    await page.waitForFunction(() => !document.querySelector('canvas'), null, { timeout: 60000 }).catch(() => { throw new Error('the battle stayed on a dead 3D screen'); });
    await move(page); await move(page);
    await page.screenshot({ path: 'dev/shots/trouble-gone.png' });
  },
  async offline() {   // saving the game for offline play was cut short; opening the game again finishes it
    const { page, context } = await open('offline', 'allow');
    const files = JSON.parse(readFileSync('assets.json', 'utf8')).length;
    const saved = () => page.evaluate(async () => { const all = await caches.keys(); return all.length ? (await (await caches.open(all[0])).keys()).length : 0; });
    const until = async (n, seconds) => { for (let i = 0; i < seconds * 2; i++) { if (await saved() >= n) return true; await sleep(500); } return false; };
    await page.goto(`${BASE}/index.html`);
    must(await until(files, 60), `only ${await saved()} of ${files} files saved the first time`);
    // As if the phone had stopped it half way.
    await page.evaluate(async () => { const c = await caches.open((await caches.keys())[0]); for (const r of (await c.keys()).filter(r => /arenas|models/.test(r.url))) await c.delete(r); });
    const left = await saved();
    must(left < files - 50, 'the check did not remove enough');
    await page.reload();
    must(await until(files, 40), `after opening the game again ${await saved()} of ${files} files are saved (${left} before)`);
    await context.setOffline(true);
    await page.reload();
    await page.locator('text=TAP TO START').waitFor({ timeout: 20000 }).catch(() => { throw new Error('the game does not open offline'); });
  },
};

const names = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(CHECKS), failed = [];
names.forEach(n => { if (!CHECKS[n]) { console.error(`no check called "${n}"; there are ${Object.keys(CHECKS).join(', ')}`); process.exit(2); } });
const todo = [...names];
await Promise.all([0, 1].map(async () => {
  for (let n; (n = todo.shift());) {
    try { await CHECKS[n](); console.log(`  ok  ${n}`); } catch (err) {
      failed.push(n);
      console.log(`  FAILED  ${n}: ${err.message.split('\n')[0]} (${/trouble-check\.mjs:\d+/.exec(err.stack)?.[0]})`);
      await pages[n]?.screenshot({ path: `dev/shots/trouble-${n}-failed.png` }).catch(() => {});
    }
    await pages[n]?.context().close();   // or it goes on drawing and slows the others down
  }
}));
await browser.close();
console.log(failed.length ? 'FAILED' : 'PASSED');
process.exit(failed.length ? 1 : 0);
