const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');

function worker(fetch) {
  const handlers = {};
  const added = [];
  const page = { page: true };
  const cache = { match: async () => null, add: async request => added.push(request) };
  const caches = {
    open: async () => cache,
    match: async request => request === 'index.html' ? page : null,
  };
  const context = vm.createContext({
    self: { addEventListener: (type, fn) => { handlers[type] = fn; } },
    caches, fetch, Request: class { constructor(url, options) { this.url = url; this.mode = options.mode; } }, console,
  });
  vm.runInContext(readFileSync('sw.js', 'utf8'), context);
  return { handlers, context, added, page };
}

test('offline cache saves boot libraries before optional assets', async () => {
  const { context, added } = worker(async () => ({ json: async () => ['index.html', 'battle3d.js'] }));
  await context.saveWholeGame();
  assert.deepEqual(added.slice(0, 3).map(request => request.url), [
    'https://unpkg.com/react@18.3.1/umd/react.production.min.js',
    'https://unpkg.com/react-dom@18.3.1/umd/react-dom.production.min.js',
    'https://unpkg.com/@babel/standalone@8.1.9/babel.min.js',
  ]);
  assert.deepEqual(added.slice(0, 3).map(request => request.mode), ['cors', 'cors', 'cors']);
  assert.deepEqual(added.slice(3).map(request => request.url), ['index.html', 'battle3d.js']);
});

test('each time the game opens, saving goes on from where it stopped, one run at a time', async () => {
  const saved = new Set(['index.html']);
  const { handlers, context, added } = worker(async () => ({ json: async () => ['index.html', 'battle3d.js'] }));
  context.caches.open = async () => ({ match: async url => saved.has(url) || undefined, add: async request => { added.push(request); saved.add(request.url); } });
  const open = data => { const kept = []; handlers.message({ data, waitUntil: p => kept.push(p) }); return kept; };
  const kept = [...open('save'), ...open('save')];
  assert.equal(kept.length, 2);   // the worker is kept awake until the saving is done
  await Promise.all(kept);
  assert.equal(added.length, 4);   // three libraries and battle3d.js, each once
  assert.ok(!added.some(request => request.url === 'index.html'));
  await Promise.all(open('save'));
  assert.equal(added.length, 4);   // nothing left to save
  assert.equal(open('something else').length, 0);
});

test('offline fallback serves the app for navigation, never for a missing script', async () => {
  const { handlers, page } = worker(async () => { throw Error('offline'); });
  const respond = request => {
    let response;
    handlers.fetch({ request, respondWith: promise => { response = promise; } });
    return response;
  };
  assert.equal(await respond({ method: 'GET', mode: 'navigate' }), page);
  await assert.rejects(respond({ method: 'GET', mode: 'cors' }), /offline/);
});
