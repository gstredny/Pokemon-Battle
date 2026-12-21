// Everything the game may load is on the offline list, and everything on the
// list exists: a file left off is a hole in the game with no connection.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const listed = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets.json'), 'utf8'));
// Folders and files that are only for working on the game.
const NOT_PLAYED = new Set(['dev', 'tests', 'docs', 'tools', 'node_modules', 'assets.json', 'sw.js', 'monster-card.html', 'vendor/GLTFExporter.min.js']);

function played(dir = '') {
  return fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap(entry => {
    const file = path.posix.join(dir, entry.name);
    if (entry.name.startsWith('.') || NOT_PLAYED.has(file) || /(\.md|LICENSE)$/.test(file)) return [];
    return entry.isDirectory() ? played(file) : [file];
  });
}

test('every file the game uses is saved for offline play', () => {
  const files = played();
  assert.ok(files.length > 200, `only ${files.length} files found`);
  assert.deepEqual(files.filter(f => !listed.includes(f)), []);
});

test('every file on the offline list exists, once', () => {
  assert.deepEqual(listed.filter(f => f !== './' && !fs.existsSync(path.join(ROOT, f))), []);
  assert.equal(new Set(listed).size, listed.length);
});

test('every place in the game has its picture', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const scenes = html.slice(html.indexOf('const SCENES = ['), html.indexOf('\n];', html.indexOf('const SCENES = [')));
  const ids = [...scenes.matchAll(/id: '(\w+)'/g)].map(m => m[1]);
  assert.ok(ids.length >= 10, `found ${ids.length} places`);
  assert.deepEqual(ids.filter(id => !listed.includes(`arenas/thumbs/${id}.jpg`)), []);
});
