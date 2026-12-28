// The dressing room on real phone sizes, the way a child uses it: every tab,
// cut, print and colour can be tapped and changes what is seen; nothing is cut
// off or covered; what was picked is worn on the cards, in the battle and after
// closing the game; backing out changes nothing; without the 3D it says so.
//
//   python3 -m http.server 8777 --directory .
//   node dev/dress-check.mjs                    # all at once, about a minute
//   node dev/dress-check.mjs small              # iphone, small, battle or gone
//
// Needs the npm install line at the top of dev/play-check.mjs.
import { chromium } from 'playwright';
import { existsSync, mkdirSync, readFileSync } from 'fs';

const BASE = process.env.BASE || 'http://127.0.0.1:8777';
const IPHONE = { width: 844, height: 390, insets: { left: 47, right: 47, bottom: 21 } };
const PARTS = { iphone: IPHONE, small: { width: 640, height: 300, insets: {} }, battle: IPHONE, gone: IPHONE };
const CDN = {
  'https://unpkg.com/react@18.3.1/umd/react.production.min.js': 'node_modules/react/umd/react.production.min.js',
  'https://unpkg.com/react-dom@18.3.1/umd/react-dom.production.min.js': 'node_modules/react-dom/umd/react-dom.production.min.js',
  'https://unpkg.com/@babel/standalone@8.1.9/babel.min.js': 'node_modules/@babel/standalone/babel.min.js',
};
for (const f of Object.values(CDN)) if (!existsSync(f)) { console.error(`missing ${f}: run the npm install line at the top of dev/play-check.mjs`); process.exit(2); }
mkdirSync('dev/shots', { recursive: true });
const must = (ok, why) => { if (!ok) throw new Error(why); };
const chrome = process.env.CHROME || (existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined);
const browser = await chromium.launch({ executablePath: chrome, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });

async function toTrainers(page) {
  await page.goto(`${BASE}/index.html`);
  await page.locator('text=TAP TO START').click({ timeout: 30000 });
  await page.waitForTimeout(800);
  await page.mouse.click(10, 10);                             // skip the intro
  await page.waitForTimeout(400);
  await page.locator('text=PLAY ▶').click({ force: true });
}
const face = (page, name) => page.locator(`img[alt="${name}"]`).getAttribute('src');
const dressUp = async (page, name) => { await page.locator(`img[alt="${name}"]`).click(); await page.locator('text=Dress up!').click(); };
const ready = page => page.locator('[data-dressing="ready"]').waitFor();
// What the model has on, straight from the pieces being drawn, and a picture of it all.
const wearing = page => page.evaluate(() => window.room.showing().sort());
const looks = (page, behind) => page.evaluate(b => window.room.picture(2.5, 0.6, b ? 3.6 : 0.35), behind);

async function fits(page, where) {
  const wrong = await page.evaluate(() => {
    const corners = [...document.querySelectorAll('.corner-button')].map(b => b.getBoundingClientRect());
    return [...document.querySelectorAll('[data-dressing] button')].flatMap(b => {
      const r = b.getBoundingClientRect(), name = b.innerText.trim().replace(/\s+/g, ' ') || b.title;
      if (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) return [`${name} is off the screen`];
      if (r.width < 30 || r.height < 28) return [`${name} is only ${Math.round(r.width)}x${Math.round(r.height)}`];
      if (corners.some(c => Math.min(c.right, r.right) - Math.max(c.left, r.left) > 1 && Math.min(c.bottom, r.bottom) - Math.max(c.top, r.top) > 1)) return [`a corner button covers ${name}`];
      if (b.dataset.cut || b.dataset.slot) { const ink = document.createRange(); ink.selectNodeContents(b); if (ink.getBoundingClientRect().width > r.width + 1) return [`"${name}" does not fit its button`]; }
      return [];
    });
  });
  must(!wrong.length, `${where}: ${wrong.join('; ')}`);
}

async function tapEverything(page, size) {
  const before = await face(page, 'Georgie');
  await dressUp(page, 'Georgie');
  await ready(page);
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `dev/shots/dress-${size}-0.png` });
  const slots = await page.locator('[data-slot]').evaluateAll(l => l.map(b => b.dataset.slot));
  must(slots.length === 6, `${slots.length} tabs`);
  let taps = 0;
  for (const slot of slots) {
    await page.locator(`[data-slot="${slot}"]`).click();
    for (const kind of ['cut', 'print', 'colour']) {
      // Overalls have legs, bare heads no colour: start from a cut that has everything.
      if (kind !== 'cut' && await page.locator('[data-cut]').count()) await page.locator('[data-cut]').nth(slot === 'top' || slot === 'bottom' ? 0 : 1).click();
      const values = await page.locator(`[data-${kind}]`).evaluateAll((l, k) => l.map(b => b.dataset[k]), kind);
      const seen = new Map();
      for (const v of values) {
        await page.locator(`[data-${kind}="${v}"]`).click();
        const look = await looks(page, slot === 'back');
        must(!seen.has(look), `${slot}: ${kind} ${v} looks just like ${seen.get(look)}`);
        seen.set(look, v);
        taps++;
      }
    }
    await fits(page, slot);
    await page.screenshot({ path: `dev/shots/dress-${size}-${slot}.png` });
  }
  must(taps > 90, `only ${taps} taps`);
  // Overalls, then a skirt: the overalls come off.
  await page.locator('[data-slot="top"]').click(); await page.locator('[data-cut="dungarees"]').click();
  let on = await wearing(page);
  must(on.includes('top_dungarees') && !on.some(p => p.startsWith('bottom_')), `overalls with ${on}`);
  await page.locator('[data-slot="bottom"]').click(); await fits(page, 'bottoms under overalls'); await page.locator('[data-cut="skirt"]').click();
  on = await wearing(page);
  must(on.includes('bottom_skirt') && !on.includes('top_dungarees'), `a skirt with ${on}`);
  await page.locator('text=Surprise!').click();
  const surprise = await looks(page);
  await page.locator('text=Start over').click();
  must(surprise !== await looks(page), 'Start over changed nothing');
  return before;
}

const checks = {
  async iphone(page) { return checks.small(page, 'iphone'); },
  async small(page, size = 'small') {
    const before = await tapEverything(page, size);
    // Back out: nothing is kept.
    await page.locator('button', { hasText: '←' }).first().click();
    must(await face(page, 'Georgie') === before, 'backing out changed the picture');
    must(await page.evaluate(() => localStorage.getItem('outfits')) === null, 'backing out saved something');
    return 'every cut, print and colour looks different from the rest of its row; everything fits; backing out keeps nothing';
  },
  async battle(page) {
    const before = await face(page, 'Dora');
    await dressUp(page, 'Dora');
    await ready(page);
    await page.locator('[data-slot="hat"]').click(); await page.locator('[data-cut="crown"]').click();
    await page.locator('[data-slot="back"]').click(); await page.locator('[data-cut="cape"]').click(); await page.locator('[data-colour="blue"]').click();
    await page.waitForTimeout(700);
    await page.locator('text=Wear it!').click();
    const mine = await face(page, 'Dora');
    must(mine.startsWith('data:image/png') && mine.length > 4000 && mine !== before, 'the card kept the old picture');
    await page.screenshot({ path: 'dev/shots/dress-card.png' });
    // Close the game and come back: still on, and still what they fight in.
    await toTrainers(page);
    must(await face(page, 'Dora') === mine, 'forgotten after closing the game');
    await page.locator('img[alt="Dora"]').click(); await page.locator("text=I'm Dora!").click();
    await page.locator('img[alt="Misty"]').click();
    must(!(await page.locator('text=Dress up!').count()), 'Misty has no wardrobe but is offered one');
    await page.locator('img[alt="Winnie"]').click(); await page.locator("text=Let's GO!").click();
    must(await page.locator('img[alt="Dora"]').first().getAttribute('src') === mine, 'the pick screen shows the old clothes');
    for (const n of ['Whalley', 'Gyarados', 'Charizard', 'Mew', 'Blastoise', 'Gengar']) { await page.locator(`img[alt="${n}"]`).last().click(); await page.locator(`button:has-text("Pick ${n}!")`).click(); }
    await page.locator('text=Pick where to battle').click(); await page.locator('text=Stadium').first().click();
    await page.locator('text=BATTLE!').click(); await page.locator('text=Battle Start!').waitFor();
    await page.waitForFunction(() => window.battle?.trainers[1].root.getObjectByName('hat_crown') && window.battle.trainers[2].root.getObjectByName('hat_bow'));
    const seen = await page.evaluate(() => [1, 2].map(side => {
      const out = [];
      window.battle.trainers[side].root.traverse(o => { if (o.isMesh && o.visible) out.push(o.material.name.split(' ')[1]); });
      return out.filter(Boolean);
    }));
    for (const [side, want, not] of [[0, ['hat_crown', 'back_cape', 'top_tee', 'bottom_skirt'], ['hat_unicorn', 'back_tail']], [1, ['hat_bow', 'back_balloons', 'top_dungarees'], ['hat_crown', 'bottom_trousers', 'bottom_skirt']]]) {
      must(want.every(p => seen[side].includes(p)) && !not.some(p => seen[side].includes(p)), `player ${side + 1} fights in ${seen[side]}`);
    }
    const bare = await page.evaluate(() => [1, 2].flatMap(side => {
      const out = [];
      window.battle.trainers[side].root.traverse(o => { if (o.isMesh && o.material.name.split(' ')[0] === 'skin') out.push(o.material.color.getHexString()); });
      return out;
    }));
    must(bare.length > 4 && bare.every(c => c === bare[0] && c !== 'ffffff'), `skin not tanned in battle: ${bare}`);
    await page.waitForTimeout(1500);
    await page.screenshot({ path: 'dev/shots/dress-battle.png' });
    return 'worn on the cards, kept after closing the game, and worn in the battle';
  },
  async gone(page) {
    await dressUp(page, 'Winnie');
    await page.locator('text=The clothes did not load').waitFor();
    must(await page.locator('button:has-text("Wear it!")').isDisabled(), 'can wear clothes that did not load');
    await page.locator('button', { hasText: '←' }).first().click();
    await page.locator("text=I'm Winnie!").click();
    await page.locator('text=Player 2: Choose Your Trainer!').waitFor();
    return 'without the model it says so, and the game goes on';
  },
};

const wanted = process.argv.slice(2);
const unknown = wanted.filter(n => !checks[n]);
if (unknown.length) { console.error(`no part ${unknown}; there are ${Object.keys(checks)}`); process.exit(2); }
const results = await Promise.all((wanted.length ? wanted : Object.keys(checks)).map(async name => {
  const { insets, ...viewport } = PARTS[name];
  const context = await browser.newContext({ viewport, serviceWorkers: 'block' });
  const page = await context.newPage(), errors = [];
  page.setDefaultTimeout(25000);
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && name !== 'gone') errors.push(m.text()); });
  await (await context.newCDPSession(page)).send('Emulation.setSafeAreaInsetsOverride', { insets });
  for (const [url, file] of Object.entries(CDN)) await page.route(url, route => route.fulfill({ body: readFileSync(file), contentType: 'application/javascript' }));
  if (name === 'gone') await page.route('**/winnie.glb', route => route.abort());
  await page.addInitScript(() => {
    let engine, room;
    // Keep hold of the battle, drawn coarsely, and of the dressing room.
    Object.defineProperty(window, 'Battle3D', { get: () => engine, set(e) { const { create } = e; engine = Object.create(Object.getPrototypeOf(e), Object.getOwnPropertyDescriptors(e)); engine.create = o => { const s = window.battle = create(o); s.renderer.setPixelRatio(0.5); return s; }; } });
    Object.defineProperty(window, 'openDressingRoom', { get: () => room, set(open) { room = async (...a) => (window.room = await open(...a)); } });
  });
  try {
    await toTrainers(page);
    const said = await checks[name](page);
    must(!errors.length, `errors: ${errors.join('; ').slice(0, 400)}`);
    console.log(`PASS ${name}: ${said}`);
    return true;
  } catch (err) {
    await page.screenshot({ path: `dev/shots/dress-${name}-failed.png` }).catch(() => {});
    console.log(`FAIL ${name}: ${err.message.slice(0, 600)}`);
    return false;
  }
}));
await browser.close();
process.exit(results.every(Boolean) ? 0 : 1);
