import { describe, it as test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SERVER = path.join(path.dirname(fileURLToPath(import.meta.url)), '../plugins/stormroom/app/server.mjs');
const PORT = 4871;
let dir;
let proc;

// Raw request, so the test controls the Host, Origin and path exactly.
function request(method, urlPath, { headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: PORT, method, path: urlPath, headers: { host: `127.0.0.1:${PORT}`, ...headers } }, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => resolve({ status: res.statusCode, type: res.headers['content-type'], body: data }));
    });
    req.on('error', reject);
    if (body) req.end(JSON.stringify(body));
    else req.end();
  });
}

describe('gate app server', () => {
  before(async () => {
    dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'stormroom-')));
    const board = path.join(dir, 'boards/demo');
    fs.mkdirSync(path.join(board, 'work'), { recursive: true });
    fs.mkdirSync(path.join(dir, '.stormroom'));
    fs.writeFileSync(path.join(dir, '.stormroom/config.json'), JSON.stringify({ discoveryRoot: 'boards', app: { port: PORT } }));
    fs.writeFileSync(path.join(board, 'board.md'), '# Demo\n\n## Status\n\n- **Pending decisions:** none\n');
    fs.writeFileSync(path.join(board, 'log.md'), '# Log\n');
    fs.writeFileSync(path.join(board, 'work/gate-1.json'), JSON.stringify({ gate: 1, step: 'timeline', questions: [{ id: 'Q1', type: 'choice', text: 'One or two?', options: ['One', 'Two'] }] }));
    proc = spawn(process.execPath, [SERVER], { cwd: dir, stdio: 'ignore' });
    for (let i = 0; i < 50; i++) {
      if (await request('GET', '/api/health').then((r) => r.status === 200).catch(() => false)) return;
      await new Promise((r) => setTimeout(r, 100));
    }
    throw new Error('server did not start');
  });

  after(() => {
    proc?.kill();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test('serves the UI files with their types', async () => {
    for (const [p, type] of [['/', 'text/html'], ['/app.css', 'text/css'], ['/js/main.js', 'text/javascript']]) {
      const r = await request('GET', p);
      assert.equal(r.status, 200, p);
      assert.ok(r.type.startsWith(type), `${p}: ${r.type}`);
    }
  });

  test('never serves files outside public/', async () => {
    for (const p of ['/../server.mjs', '/js/../../server.mjs', '/%2e%2e/lib/config.mjs', '/.stormroom/config.json']) {
      assert.equal((await request('GET', p)).status, 404, p);
    }
  });

  test('refuses a foreign Host header', async () => {
    assert.equal((await request('GET', '/api/features', { headers: { host: 'attacker.example:4871' } })).status, 403);
  });

  test('refuses a write from another origin, accepts one from the app', async () => {
    const answers = { gate: 1, answers: [{ id: 'Q1', status: 'answered', value: 'One' }] };
    const json = { 'content-type': 'application/json' };
    const foreign = await request('POST', '/api/features/demo/answers', { headers: { ...json, origin: 'https://attacker.example' }, body: answers });
    assert.equal(foreign.status, 403);
    const own = await request('POST', '/api/features/demo/answers', { headers: { ...json, origin: `http://127.0.0.1:${PORT}` }, body: answers });
    assert.equal(own.status, 200, own.body);
    assert.deepEqual(JSON.parse(own.body).decisions, ['D1']);
    assert.match(fs.readFileSync(path.join(dir, 'boards/demo/log.md'), 'utf8'), /D1 \[timeline\] Q1 One or two\? → One/);
  });

  test('sends the UI each connector, with no item link until its settings exist', async () => {
    const { connectors } = JSON.parse((await request('GET', '/api/features/demo')).body);
    assert.deepEqual(connectors.map((c) => [c.id, c.itemLabel, c.containerLabel, c.itemUrl]), [['jira', 'story', 'epic', null], ['markdown', 'story', 'folder', null]]);
  });

  test('keeps the text around a comment quote, trimmed, so the app can re-anchor it', async () => {
    const json = { 'content-type': 'application/json' };
    const long = 'x'.repeat(100);
    const r = await request('POST', '/api/features/demo/comments', { headers: json, body: { section: '3', quote: 'the cent', prefix: `${long}rounded to`, suffix: `per line${long}`, kind: 'question', text: 'Why?' } });
    assert.equal(r.status, 200, r.body);
    const c = JSON.parse(r.body);
    assert.equal(c.prefix, `${long}rounded to`.slice(-80));
    assert.equal(c.suffix, `per line${long}`.slice(0, 80));
    const bare = JSON.parse((await request('POST', '/api/features/demo/comments', { headers: json, body: { section: '3', quote: 'q', prefix: '  ', kind: 'question', text: 'Ok?' } })).body);
    assert.ok(!('prefix' in bare) && !('suffix' in bare));
  });

  test('refuses a write that is not JSON', async () => {
    assert.equal((await request('POST', '/api/features/demo/message', { headers: { 'content-type': 'text/plain' }, body: { text: 'hi' } })).status, 415);
  });
});
