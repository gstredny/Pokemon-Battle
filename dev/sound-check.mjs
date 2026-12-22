// Plays the real game in headless Chromium and listens: which sounds start,
// when, and what comes out of the speaker. Set up as for play-check.mjs, then:
//   node dev/sound-check.mjs            # a flat battle to the end, a few turns in 3D, and muted; all at once
//   node dev/sound-check.mjs 3d         # only one of them (2d, 3d, muted)
// Red if anything is made by the computer (an oscillator) or repeats itself (a
// loop), if a moment that should have a sound has none, if the game is not
// silent while it waits for a player, or if the sound distorts.
// Leaves each recording in dev/shots/sound-<name>.webm. Needs ffmpeg.
// BASE serves another copy of the game, to see this go red on an older version.
import { chromium } from 'playwright';
import { execFileSync } from 'child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';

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

// Runs in the page before the game: notes every sound that starts and records the speaker.
const listen = () => {
  const log = window.heard = [], names = new WeakMap(), t0 = performance.now();
  const now = () => (performance.now() - t0) / 1000;
  const fetched = window.fetch;
  window.fetch = async (...args) => {
    const response = await fetched(...args);
    const name = /sounds\/([\w-]+)\.mp3/.exec(String(args[0]?.url || args[0]))?.[1];
    if (name) { const read = response.arrayBuffer.bind(response); response.arrayBuffer = async () => { const bytes = await read(); names.set(bytes, name); return bytes; }; }
    return response;
  };
  const Base = window.BaseAudioContext.prototype;
  const decode = Base.decodeAudioData;
  Base.decodeAudioData = function (bytes, ok, fail) {
    const name = names.get(bytes);
    return decode.call(this, bytes, buffer => { names.set(buffer, name); ok?.(buffer); }, fail);
  };
  const oscillator = Base.createOscillator;
  Base.createOscillator = function () { log.push({ at: now(), name: 'OSCILLATOR' }); return oscillator.call(this); };
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (...args) {
    log.push({ at: now(), name: names.get(this.buffer) || 'UNKNOWN', loop: this.loop, lasts: this.buffer.duration / this.playbackRate.value });
    return start.apply(this, args);
  };
  const connect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (to, ...rest) {
    if (to instanceof AudioDestinationNode) {
      if (!window.recorder) {
        const tape = window.tape = this.context.createMediaStreamDestination(), chunks = [];
        const recorder = window.recorder = new MediaRecorder(tape.stream, { audioBitsPerSecond: 128000 });
        recorder.ondataavailable = e => chunks.push(e.data);
        window.recording = () => new Promise(done => {
          recorder.onstop = () => { const r = new FileReader(); r.onload = () => done(r.result.split(',')[1]); r.readAsDataURL(new Blob(chunks)); };
          recorder.stop();
        });
        // Without this the recorder skips the silences.
        const hum = this.context.createConstantSource();
        hum.offset.value = 0;
        connect.call(hum, tape);
        hum.start();
        recorder.start();
      }
      connect.call(this, window.tape);
    }
    return connect.call(this, to, ...rest);
  };
  window.clock = now;
};

async function open(flat) {
  // Small in 3D: this browser draws without a graphics chip, and only the sound matters here.
  const context = await browser.newContext({ viewport: flat ? { width: 844, height: 390 } : { width: 568, height: 320 }, serviceWorkers: 'block' });
  for (const [url, file] of Object.entries(CDN)) await context.route(url, route => route.fulfill({ body: readFileSync(file), contentType: 'application/javascript' }));
  const page = await context.newPage();
  await page.addInitScript(listen);
  if (flat) await page.route('**/battle3d.js', route => route.abort());
  return page;
}
const TEAMS = ['Pikachu', 'Snorlax', 'Charizard', 'Gengar', 'Lapras', 'Scyther'];
async function toBattle(page, beforePlay = async () => {}) {
  await page.goto(`${BASE}/index.html`);
  await page.locator('text=TAP TO START').click({ timeout: 30000 });
  await sleep(3500);   // hear the intro
  await page.mouse.click(10, 10);
  await beforePlay();
  await page.locator('text=PLAY ▶').click({ force: true });   // it pulses, and never holds as still as Playwright wants
  await page.locator('img[alt="Ash"]').click(); await page.locator("text=I'm Ash!").click();
  await page.locator('img[alt="Misty"]').click(); await page.locator("text=Let's GO!").click();
  for (const n of TEAMS) { await page.locator(`img[alt="${n}"]`).last().click(); await sleep(250); await page.locator(`button:has-text("Pick ${n}!")`).click(); }
  await page.locator('text=Pick where to battle').click();
  await page.locator('text=Stadium').first().click();
  await page.locator('text=BATTLE!').click();
  await page.locator('text=Battle Start!').waitFor({ timeout: 40000 });
}
const over = page => page.locator('text=/WINS!|DRAW!/').count().then(n => n > 0);
const canAct = page => page.waitForFunction(() => document.querySelector('button[data-next]') || /WINS!|DRAW!/.test(document.body.innerText) || [...document.querySelectorAll('button')].some(b => !b.disabled && /×\d/.test(b.textContent)), null, { timeout: 40000 });
async function move(page) {
  await canAct(page);
  if (await over(page)) return;
  const next = page.locator('button[data-next]');
  if (await next.count()) { await next.first().click(); await sleep(600); await canAct(page); }
  await page.locator('button:not([disabled])').filter({ hasText: /×\d/ }).first().click().catch(() => {});
  await sleep(700);
  await canAct(page);
}
const heard = page => page.evaluate(() => window.heard);
const clock = page => page.evaluate(() => window.clock());

// Nothing computer-made, nothing repeating, and a sound for each of `moments`.
function wellMade(log, moments) {
  must(log.length > 20, `only ${log.length} sounds in the whole game`);
  const synth = log.filter(s => s.name === 'OSCILLATOR' || s.name === 'UNKNOWN').length;
  must(!synth, `${synth} computer-made sounds`);
  must(!log.some(s => s.loop), `something repeats for ever: ${log.find(s => s.loop)?.name}`);
  for (const [what, sound] of Object.entries(moments)) must(log.some(s => sound.test(s.name)), `no sound for ${what}`);
}
// The recording: silent from `from` to `to` (page seconds), and never at the very top of the scale.
async function record(page, name, quiet) {
  const { data, stopped } = await page.evaluate(async () => ({ stopped: window.clock(), data: await window.recording() }));
  const file = `dev/shots/sound-${name}.webm`;
  writeFileSync(file, Buffer.from(data, 'base64'));
  // The recorder starts a little late, so its place in time is worked out from its end.
  const seconds = execFileSync('sh', ['-c', 'ffmpeg -hide_banner -i "$0" -f null - 2>&1', file], { encoding: 'utf8' }).match(/time=(\d+):(\d+):([\d.]+)/g).pop().slice(5).split(':').reduce((sum, n) => sum * 60 + Number(n), 0);
  const from = stopped - seconds;
  writeFileSync(file.replace('.webm', '.json'), JSON.stringify({ from, quiet, log: await heard(page) }));
  const measure = (cut = '') => {
    const out = execFileSync('sh', ['-c', `ffmpeg -hide_banner -i "$0" -af ${cut}volumedetect -f null - 2>&1`, file], { encoding: 'utf8' });
    return Number(/max_volume: (-?[\d.]+)/.exec(out)?.[1] ?? NaN);
  };
  const all = measure();
  must(all > -20, `the speaker hardly moved (loudest ${all} dB)`);
  must(all < 0, `the sound distorts (loudest ${all} dB)`);
  const still = measure(`atrim=${(quiet[0] - from).toFixed(2)}:${(quiet[1] - from - 0.2).toFixed(2)},`);
  must(still < -55, `not silent while waiting for a player: ${still} dB`);
  return `loudest ${all} dB; waiting for a player ${still} dB`;
}

const MOMENTS = {
  'the title': /^vs$/, 'a tap': /^tap$/, 'Pikachu': /^cry-mouse$/, 'Snorlax': /^cry-beast$/, 'Charizard': /^cry-dragon$/, 'Gengar': /^cry-ghost$/, 'Lapras': /^cry-whale$/, 'Scyther': /^cry-bug$/,
  'a ball opening': /^ball-open$/, 'an attack setting off': /^(move-|rush|quake|gust|rockfall)/, 'an attack landing': /^(land-|thunder|explosion)/, 'a blow': /^hit/,
};
const CHECKS = {
  async '2d'() {
    const page = await open(true);
    await toBattle(page);
    const started = await clock(page);
    await sleep(6000);
    const quiet = [started + 4, await clock(page)];
    for (let i = 0; i < 90 && !(await over(page)); i++) await move(page);
    must(await over(page), 'the battle never ended');
    await sleep(1500);
    const log = await heard(page);
    wellMade(log, { ...MOMENTS, 'a faint': /^faint$/, 'winning': /^cheer$/ });
    // Each Pokemon is heard as it comes out: two at the start.
    const out = log.filter(s => s.at > started - 1 && s.at < started + 3 && s.name.startsWith('cry-')).map(s => s.name);
    must(out.length === 2, `heard ${out.join(', ') || 'nobody'} come out at the start`);
    // A blow follows the attack setting off, not the other way round.
    const first = log.find(s => s.at > quiet[1] && s.name.startsWith('hit'));
    must(log.some(s => s.at < first.at - 0.3 && s.at > first.at - 1.2 && MOMENTS['an attack setting off'].test(s.name)), 'the first blow came without an attack');
    const kinds = new Set(log.filter(s => s.name.startsWith('hit')).map(s => s.name));
    must(kinds.size >= 3, `only ${[...kinds].join(', ')}: every blow sounds the same`);
    return `${log.length} sounds, ${new Set(log.map(s => s.name)).size} different; ${await record(page, '2d', quiet)}`;
  },
  async '3d'() {
    const page = await open(false);
    await toBattle(page);
    // Until both Pokemon are out and everything heard so far has died away.
    await page.waitForFunction(() => {
      const place = window.heard.findIndex(s => s.name === 'place-stadium');
      return place >= 0 && window.heard.slice(place).filter(s => s.name.startsWith('cry-')).length >= 2;
    }, null, { timeout: 40000 }).catch(() => { throw new Error('the place, or a Pokemon coming out, was not heard'); });
    const place = (await heard(page)).find(s => s.name === 'place-stadium');
    const until = Math.max(...(await heard(page)).map(s => s.at + (s.lasts || 0))) + 1;
    await sleep(Math.max(0, until - await clock(page)) * 1000);
    const from = await clock(page);
    await sleep(3000);
    const quiet = [from, await clock(page)];
    for (let i = 0; i < 3; i++) await move(page);
    const log = await heard(page);
    wellMade(log, { ...MOMENTS, 'a throw': /^throw$/ });
    must(log.filter(s => s.name === 'place-stadium').length === 1, 'the place was heard again');
    // Out of its ball, then its voice (a quarter of a second later, but this browser draws slowly).
    const ball = log.find(s => s.name === 'ball-open' && s.at > place.at), voice = log.find(s => s.name.startsWith('cry-') && s.at > ball.at);
    must(voice && voice.at - ball.at < 8, 'the ball opened but nobody was heard');
    return `${log.length} sounds, ${new Set(log.map(s => s.name)).size} different; ${await record(page, '3d', quiet)}`;
  },
  async muted() {
    const page = await open(true);
    let before = 0;
    await toBattle(page, async () => { await page.locator('button', { hasText: '🔊' }).first().click(); before = (await heard(page)).length; });
    for (let i = 0; i < 3; i++) await move(page);
    const after = (await heard(page)).slice(before);
    must(before > 0, 'nothing was heard before the mute button');
    must(!after.length, `muted, but still played ${after.map(s => s.name).join(', ')}`);
    return 'silent from the mute button on';
  },
};

const wanted = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(CHECKS);
let failed = 0;
await Promise.all(wanted.map(async name => {
  try { console.log(`PASS ${name}: ${await CHECKS[name]()}`); }
  catch (err) { failed++; console.log(`FAIL ${name}: ${err.message.split('\n')[0]}`); }
}));
await browser.close();
process.exit(failed ? 1 : 0);
