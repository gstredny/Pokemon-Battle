// Takes each place's picture for the "Where do you want to battle?" screen,
// arenas/thumbs/<id>.jpg (360x166), from the real 3D place with nobody in it.
// With the server from dev/README.md running:
//   node dev/place-picture.mjs snow desert
import { chromium } from 'playwright';
import { existsSync, mkdirSync, writeFileSync } from 'fs';
import { fileURLToPath } from 'url';
const ids = process.argv.slice(2);
if (!ids.length) { console.error('Name the places, e.g. node dev/place-picture.mjs snow'); process.exit(1); }
const base = process.env.BASE || 'http://127.0.0.1:8777';
const chrome = process.env.CHROME || (existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined);
const out = new URL('../arenas/thumbs/', import.meta.url);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: chrome, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
for (const id of ids) {
  const page = await browser.newPage({ viewport: { width: 720, height: 332 } });
  await page.goto(`${base}/dev/arena-harness.html?arena=${id}`);
  await page.waitForFunction(() => window.started || window.errors.length, null, { timeout: 60000 });
  const errors = await page.evaluate(() => window.errors);
  if (errors.length) { console.error(`${id}: ${errors.join('; ')}`); process.exitCode = 1; await page.close(); continue; }
  await page.addStyleTag({ content: '#bar{display:none!important} canvas{transition:none!important;opacity:1!important}' });
  // Send the trainers off, let the weather get going, then draw one clean frame.
  await page.evaluate(async () => {
    const s = window.scene;
    cancelAnimationFrame(s.raf); s.frame = () => {};
    for (const side of [1, 2]) s.trainers[side].root.visible = false;
    let now = performance.now(); performance.now = () => now; s.lastTime = now;
    const draw = s.renderer.render;
    for (let i = 0; i < 40; i++) {
      now += 50;
      s.renderer.render = (scene, camera) => { if (scene !== s.scene || i === 39) draw.call(s.renderer, scene, camera); };
      s.step();
      await new Promise(r => setTimeout(r, 0));
    }
    s.renderer.render = draw;
  });
  const png = (await page.screenshot({ type: 'png' })).toString('base64');
  // Shrink it to half size, and save it small.
  const jpg = await page.evaluate(async data => {
    const img = new Image(); img.src = 'data:image/png;base64,' + data; await img.decode();
    const c = document.createElement('canvas'); c.width = 360; c.height = 166;
    const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, 360, 166);
    return c.toDataURL('image/jpeg', 0.82).split(',')[1];
  }, png);
  writeFileSync(fileURLToPath(new URL(`${id}.jpg`, out)), Buffer.from(jpg, 'base64'));
  console.log(`arenas/thumbs/${id}.jpg`);
  await page.close();
}
await browser.close();
