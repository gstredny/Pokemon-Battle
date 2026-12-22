// The battle screen on real phone sizes: both players' moves are always on show,
// each on their own side, nothing covers anything else (`iphone large small 2d`);
// on the screens before it the corner buttons cover nothing (`before beforeSmall`);
// no long press or double tap selects words; every move's name in the game fits
// its button (`names`);
// a Pokemon stands perfectly still until it makes its move (`still`) and is back
// as it stood after any kind of move (`moves`). Screenshots go to dev/shots/screen-*.
//
//   python3 -m http.server 8777 --directory .
//   node dev/screen-check.mjs            # every size at once, about a minute
//   node dev/screen-check.mjs small 2d   # only these
//
// Needs the npm install line at the top of dev/play-check.mjs.
import { chromium } from 'playwright';
import { existsSync, mkdirSync, readFileSync } from 'fs';

const BASE = process.env.BASE || 'http://127.0.0.1:8777';
// CSS pixels, and what the camera bump and home bar take of them.
const SIZES = {
  iphone: { width: 844, height: 390, insets: { left: 47, right: 47, bottom: 21 }, sharp: true },
  large: { width: 932, height: 430, insets: { left: 59, right: 59, bottom: 21 } },
  small: { width: 640, height: 300, insets: {} },
  '2d': { width: 844, height: 390, insets: { left: 47, right: 47, bottom: 21 }, no3d: true },
  before: { width: 844, height: 390, insets: { left: 47, right: 47, bottom: 21 }, no3d: true, only: 'before' },
  beforeSmall: { width: 640, height: 300, insets: {}, no3d: true, only: 'before' },
  names: { width: 844, height: 390, insets: {}, no3d: true, only: 'names' },
  still: { width: 844, height: 390, insets: {}, only: 'still' },
  moves: { width: 844, height: 390, insets: {}, only: 'moves' },
};
// The widest and the tallest, and the longest names: whatever fits these fits all.
const TEAMS = (process.env.TEAMS || 'Whalley,Gyarados,Charizard,Mew,Blastoise,Gengar').split(',');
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

async function open({ width, height, insets, no3d, only, sharp }, keep) {
  const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block' });
  const page = await context.newPage();
  keep(page);
  page.setDefaultTimeout(40000);
  page.errors = [];
  page.on('pageerror', e => page.errors.push(e.message));
  await (await context.newCDPSession(page)).send('Emulation.setSafeAreaInsetsOverride', { insets });
  for (const [url, file] of Object.entries(CDN)) await page.route(url, route => route.fulfill({ body: readFileSync(file), contentType: 'application/javascript' }));
  if (no3d) await page.route('**/battle3d.js', route => route.abort());
  // Keep hold of the battlefield the game makes, to see where its Pokemon are.
  // Most draw coarsely: a computer without a graphics card has several to keep going.
  await page.addInitScript(coarse => {
    let engine;
    Object.defineProperty(window, 'Battle3D', { get: () => engine, set(e) { const { create } = e; engine = Object.create(Object.getPrototypeOf(e), Object.getOwnPropertyDescriptors(e)); engine.create = o => { const s = window.__scene = create(o); if (coarse) { s.sharpness = 0.4; s.renderer.setPixelRatio(0.4); s.resize(); } return s; }; } });
  }, !sharp);
  await page.goto(`${BASE}/index.html`);
  await page.locator('text=TAP TO START').click({ timeout: 30000 });
  await page.waitForTimeout(800);
  await page.mouse.click(10, 10);                             // skip the intro
  await page.waitForTimeout(400);
  await page.locator('text=PLAY ▶').click({ force: true });
  const seen = async where => { if (only === 'before') await uncovered(page, where); };
  await page.locator('img[alt="Giovanni"]').click(); await seen('trainer 1'); await page.locator('img[alt="Giovanni"]').click(); await page.locator("text=I'm Giovanni!").click();
  await page.locator('img[alt="Georgie"]').click(); await seen('trainer 2'); await page.locator('img[alt="Georgie"]').click(); await page.locator("text=Let's GO!").click();
  for (const [i, n] of TEAMS.entries()) {
    if (i === 4 || i === 5) await seen(`pick ${i + 1}`);   // the box of whoever picks is lit and a little larger
    await page.locator(`img[alt="${n}"]`).last().click(); await page.locator(`button:has-text("Pick ${n}!")`).click();
  }
  await seen('picking');
  await page.evaluate(() => { for (const e of document.querySelectorAll('#root *')) if (e.scrollHeight > e.clientHeight) e.scrollTop = 90; });
  await seen('picking, scrolled');
  await page.locator('text=Pick where to battle').click();
  await page.locator('text=Stadium').first().click();
  await seen('the places');
  // Every move there is, on one long list of the game's own buttons, each with the longest small print.
  if (only === 'names') await page.evaluate(() => {
    const { movesOf } = BattleRules;
    BattleRules.movesOf = f => { const all = [...POKEDEX, ...KID_CARDS.map(monsterFromCard)].flatMap(p => p.attacks); return [...new Map(all.map(m => [m.name, m])).values()].map(move => ({ ...movesOf(f)[0], move: { ...move, power: 60, type: 'water' }, left: 12 })); };
  });
  await page.locator('text=BATTLE!').click();
  await page.locator('text=Battle Start!').waitFor();
  return page;
}
// The corner buttons cover no picture, button, box or words, and pressing long or
// tapping twice on any words or picture selects nothing.
async function uncovered(page, where) {
  await page.waitForTimeout(350);   // things grow a little as they are chosen
  await page.screenshot({ path: `dev/shots/screen-before-${page.viewportSize().width}-${where.replace(/\W+/g, '-')}.png` });
  const { covered, spots } = await page.evaluate(() => {
    const corners = [...document.querySelectorAll('.corner-button')].map(b => b.getBoundingClientRect()), covered = [], spots = [];
    for (const e of document.querySelectorAll('#root *')) {
      const words = [...e.childNodes].filter(n => n.nodeType === 3 && n.textContent.trim()).map(n => n.textContent.trim()).join(' ');
      if (e.closest('.corner-button, style') || !(words || e.matches('img, button') || parseFloat(getComputedStyle(e).borderTopWidth))) continue;
      const ink = document.createRange(); ink.selectNodeContents(e);
      const r = (words ? ink : e).getBoundingClientRect();   // the words themselves, not the empty line they sit on
      // What has scrolled out of its list is not on the screen.
      let { left, top, right, bottom } = r;
      for (let p = e.parentElement; p; p = p.parentElement) if (getComputedStyle(p).overflowY !== 'visible') { const c = p.getBoundingClientRect(); left = Math.max(left, c.left); top = Math.max(top, c.top); right = Math.min(right, c.right); bottom = Math.min(bottom, c.bottom); }
      if (right - left < 4 || bottom - top < 4) continue;
      if (corners.some(c => Math.min(c.right, right) - Math.max(c.left, left) > 1 && Math.min(c.bottom, bottom) - Math.max(c.top, top) > 1)) covered.push(words || e.alt || e.innerText.trim() || `the box round ${[...e.querySelectorAll('img')].map(i => i.alt).join(', ')}`);
      if (words && !e.closest('button') && spots.length < 4) spots.push([(left + right) / 2, (top + bottom) / 2]);
    }
    return { covered, spots };
  });
  must(!covered.length, `${where}: the corner buttons cover ${covered.join(', ')}`);
  must(spots.length, `${where}: found no words to press`);
  for (const [x, y] of spots) {
    await page.mouse.dblclick(x, y);
    await page.mouse.move(x - 60, y - 5); await page.mouse.down(); await page.mouse.move(x + 60, y + 40, { steps: 3 }); await page.mouse.up();
    const got = await page.evaluate(() => { document.execCommand('selectAll'); const s = getSelection().toString().trim(); getSelection().removeAllRanges(); return s; });
    must(!got, `${where}: words can be selected ("${got.slice(0, 40)}...")`);
  }
}
const canMove = page => page.waitForFunction(() => document.querySelector('[data-moves] button:not([disabled])'), null, { timeout: 45000 }).catch(() => { throw new Error('neither player has moves on their side to tap'); });

// Where everything on the screen is, and what is wrong with it.
const faults = (page, insets) => page.evaluate(({ left = 0, right = 0 }) => {
  const W = innerWidth, H = innerHeight, bad = [];
  const box = el => { const { left, top, right, bottom } = el.getBoundingClientRect(); return { left, top, right, bottom }; };
  const things = { message: box(document.querySelector('[data-message]')) };
  document.querySelectorAll('.corner-button').forEach(b => { things[b.title] = box(b); });
  for (const player of [1, 2]) {
    const list = document.querySelector(`[data-moves="${player}"]`);
    if (!list) { bad.push(`player ${player}'s moves are not on show`); continue; }
    const at = things[`player ${player}'s moves`] = box(list), buttons = [...list.querySelectorAll('button')];
    if (buttons.length !== 4) bad.push(`player ${player} has ${buttons.length} moves on show`);
    if (player === 1 ? at.right > W / 2 : at.left < W / 2) bad.push(`player ${player}'s moves are not on their own side`);
    for (const b of buttons) {
      const r = box(b), says = b.innerText.replace(/\s+/g, ' ').trim();
      if (r.bottom - r.top < 36) bad.push(`"${says}" is only ${Math.round(r.bottom - r.top)} high`);
      if (b.scrollHeight > b.clientHeight + 1 || b.scrollWidth > b.clientWidth + 1) bad.push(`"${says}" does not fit its button`);
      if (r.bottom > at.bottom + 1) bad.push(`"${says}" hangs out of its box`);
    }
    const card = list.previousElementSibling;
    if (card) things[`player ${player}'s card`] = box(card);
  }
  const all = Object.entries(things);
  for (const [name, r] of all) if (r.left < left || r.right > W - right || r.top < 0 || r.bottom > H) bad.push(`${name} is off the screen`);
  all.forEach(([a, p], i) => all.slice(i + 1).forEach(([b, q]) => {
    if (Math.min(p.right, q.right) - Math.max(p.left, q.left) > 1 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 1) bad.push(`${a} and ${b} overlap`);
  }));
  // The Pokemon stand clear of both columns.
  const sides = [1, 2].map(p => things[`player ${p}'s moves`]);
  if (window.__scene && sides[0] && sides[1]) for (const side of [1, 2]) {
    const { center } = window.__scene.actors[side];
    if (center.x < sides[0].right + 20 || center.x > sides[1].left - 20) bad.push(`player ${side}'s Pokemon stands behind the buttons`);
  }
  return bad;
}, insets);

// Every way each Pokemon is drawn while `during` goes on: one each means they stood still.
const poses = async (page, during) => {
  await page.evaluate(() => {
    const seen = window.__seen = { 1: new Set(), 2: new Set() }, { actors, camera } = window.__scene;
    const look = () => {
      if (window.__seen !== seen) return;
      for (const side of [1, 2]) {
        const { card } = actors[side];
        if (card) seen[side].add([...card.root.matrixWorld.elements, ...card.mesh.scale.toArray(), ...camera.matrixWorld.elements, camera.fov, card.shown, card.half, card.moves.uBend.value, card.moves.uBreath.value].map(n => Math.round(n * 2000)).join());
      }
      requestAnimationFrame(look);
    };
    look();
  });
  await during();
  return page.evaluate(() => { const { 1: a, 2: b } = window.__seen; window.__seen = null; return [a.size, b.size]; });
};
// This much of the battlefield's own time: a computer without a graphics card runs it slowly.
const sceneTime = async (page, seconds) => { const from = await page.evaluate(() => window.__scene.elapsed); await page.waitForFunction(t => window.__scene.elapsed > t, from + seconds, { timeout: 45000 }); };

const results = await Promise.all(Object.keys(SIZES).filter(n => process.argv.length < 3 || process.argv.includes(n)).map(async name => {
  const size = SIZES[name];
  let page;
  try {
    await open(size, p => { page = p; });
    if (size.only === 'before') { must(!page.errors.length, page.errors.join('; ')); console.log(`PASS ${name}: the corner buttons cover nothing, and nothing can be selected`); return true; }
    await canMove(page);
    // Both Pokemon are out, and the opening camera move has come to rest.
    if (!size.no3d) {
      await page.waitForFunction(() => { const s = window.__scene; return s.introK >= 1 && [1, 2].every(n => s.actors[n].visible && s.actors[n].scale === 1 && s.actors[n].squash === 1 && s.actors[n].center); }, null, { timeout: 45000 });
      await sceneTime(page, 1);
      await canMove(page);
    }
    await page.screenshot({ path: `dev/shots/screen-${name}-1.png` });
    const wrong = size.only ? [] : await faults(page, size.insets);
    must(!wrong.length, wrong.join('; '));
    const first = await page.evaluate(() => [1, 2].filter(p => document.querySelector(`[data-moves="${p}"] button:not([disabled])`)).join());
    must(first === '1' || first === '2', `players who can move now: "${first}"`);
    const mine = page.locator(`[data-moves="${first}"] button:not([disabled])`).first();
    let said = '';
    if (size.only === 'names') {
      const { count, bad } = await page.evaluate(() => {
        const buttons = [...document.querySelectorAll('[data-moves="1"] button')];
        return { count: buttons.length, bad: buttons.filter(b => { const [, words] = b.children; return b.scrollHeight > b.clientHeight || b.offsetHeight > 48 || words.scrollWidth > words.clientWidth; }).map(b => b.innerText.split('\n').join(' ')) };
      });
      must(count > 90, `only ${count} move names were there to look at`);
      must(!bad.length, `these do not fit their buttons: ${bad.join(', ')}`);
      said = `all ${count} move names in the game fit their buttons`;
    } else if (size.no3d) {
      const now = () => page.evaluate(() => [...document.querySelectorAll('[data-fighter]')].map(p => p.src.startsWith('data:') && p.naturalWidth > 0 && p.dataset.fighter === 'still' ? 'still' : 'moving').join());
      must(await now() === 'still,still', 'a Pokemon moves while it waits');
      await mine.click();
      await page.waitForFunction(p => document.querySelectorAll('[data-fighter]')[p - 1].dataset.fighter === 'moving', first, { timeout: 5000 }).catch(() => { throw new Error('the attacker did not move'); });
      await canMove(page);
      must(await now() === 'still,still', 'a Pokemon still moves after its attack');
    } else if (size.only === 'still') {
      const waiting = await poses(page, () => sceneTime(page, 1.5));
      must(waiting.join() === '1,1', `while they wait the Pokemon are drawn ${waiting.join(' and ')} different ways`);
      await mine.click();
      const own = await page.evaluate(p => window.__scene.actors[p].card.ends.length > 1, first);
      await page.waitForFunction(([p, own]) => { const { card } = window.__scene.actors[p]; return own ? card.shown > 0 : card.life > 0.5; }, [first, own], { timeout: 15000 }).catch(() => { throw new Error('the attacker did not move'); });
      await page.screenshot({ path: `dev/shots/screen-${name}-2.png` });
      await canMove(page);
      await sceneTime(page, 2.5);   // the blow and the camera's lean have died away
      const again = await poses(page, () => sceneTime(page, 1));
      must(again.join() === '1,1', `after the attack they are drawn ${again.join(' and ')} different ways`);
      said = 'Pokemon stand still while they wait, move as they attack, and stand still again';
    } else if (size.only === 'moves') {
      // However a move goes, both end up standing as they stood.
      const left = await page.evaluate(async () => {
        const s = window.__scene, bad = [];
        s.pace = 3;
        for (const [what, ...how] of [['a dash', 'normal', 'attack', 'hit', { name: 'Quick Attack', power: 40 }], ['a dash that misses', 'normal', 'attack', 'miss', { name: 'Tackle', power: 40 }], ['a dodge', 'fire', 'attack', 'dodge', { name: 'Flamethrower', power: 90 }], ['a quake', 'ground', 'attack', 'hit', { name: 'Earthquake', power: 100, crit: true }], ['a heal', 'normal', 'heal'], ['a boost', 'normal', 'boost']]) {
          await s.attack(1, ...how);
          await s.hit(2);
          const from = s.elapsed;
          while (s.elapsed < from + 1.5) await new Promise(requestAnimationFrame);
          for (const side of [1, 2]) {
            const a = s.actors[side];
            if (a.acting || a.card.clock || a.card.life || a.offset.length() || a.rise || a.rot || a.bend || a.yaw || a.squash !== 1) bad.push(`after ${what} side ${side} is not back as it stood`);
          }
        }
        return bad;
      });
      must(!left.length, left.join('; '));
      said = 'after every kind of move both stand as they stood';
    } else {
      await mine.click();
      await canMove(page);   // now the other player's turn: everything is where it was
      const after = await faults(page, size.insets);
      must(!after.length, 'after a move: ' + after.join('; '));
    }
    must(!page.errors.length, page.errors.join('; '));
    console.log(`PASS ${name}: ${said || "both players' moves on show, nothing overlaps"}`);
    return true;
  } catch (err) {
    await page?.screenshot({ path: `dev/shots/screen-${name}-fail.png` }).catch(() => {});
    console.log(`FAIL ${name}: ${err.message.slice(0, 700)}${page?.errors.length ? ` | the page said: ${page.errors.join('; ').slice(0, 300)}` : ''}`);
    return false;
  }
}));
await browser.close();
if (!results.length) { console.error(`nothing to check: choose from ${Object.keys(SIZES).join(', ')}`); process.exit(2); }
process.exit(results.every(Boolean) ? 0 : 1);
