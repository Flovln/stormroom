#!/usr/bin/env node
// stormroom gate app. Serves the answer UI and records answers into the board.
// No dependencies. Usage:
//   node server.mjs                                  serve the app (default http://127.0.0.1:4848)
//   node server.mjs config                           print the resolved configuration as JSON
//   node server.mjs connectors                       list connectors (bundled and project) with any problems
//   node server.mjs ref <connector> <key-or-link>    print the container key a reference names, or fail
//   node server.mjs leaks <file>                     list lines that would leak session vocabulary or local IDs
//   node server.mjs record <feature> <file>          record answers from a JSON file (terminal fallback)
//   node server.mjs wait <feature> [gate]            block until the gate's answers or a message from the app arrive
//   node server.mjs say <feature> <state> <title> [markdown-file]   publish the session state (and a reply) to the app
//   node server.mjs comment <feature> <C-id> <answered|applied|declined> [reply-file]   record the outcome of a plan comment
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig, ConfigError } from './lib/config.mjs';
import { listConnectors, parseRef, findLeaks } from './lib/connectors.mjs';

let CONFIG;
try {
  CONFIG = loadConfig();
} catch (e) {
  if (!(e instanceof ConfigError)) throw e;
  console.error(`stormroom config: ${e.message}`);
  process.exit(1);
}
const ROOT = CONFIG.discoveryRoot;
const PORT = CONFIG.port;
const HOST = '127.0.0.1';
const APP_DIR = path.dirname(fileURLToPath(import.meta.url));
const connectors = () => listConnectors(path.dirname(APP_DIR), CONFIG.baseDir);
const PUBLIC_DIR = path.join(APP_DIR, 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png' };

// Files of the UI, from public/ only.
function staticFile(pathname) {
  const file = path.resolve(PUBLIC_DIR, `.${pathname === '/' ? '/index.html' : pathname}`);
  const type = TYPES[path.extname(file)];
  if (!file.startsWith(`${PUBLIC_DIR}${path.sep}`) || !type || !fs.existsSync(file) || !fs.statSync(file).isFile()) return null;
  return { body: fs.readFileSync(file), type };
}
const SLUG = /^[a-z0-9][a-z0-9-]*$/;
const STATUSES = new Set(['answered', 'product', 'skipped']);
const DOC = /^[a-z0-9][a-z0-9._-]*\.md$/i;

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

function boardDir(slug) {
  if (!SLUG.test(slug)) throw new HttpError(400, `invalid feature "${slug}"`);
  const dir = path.join(ROOT, slug);
  if (!fs.existsSync(path.join(dir, 'board.md'))) throw new HttpError(404, `no board for "${slug}"`);
  return dir;
}

function gates(dir) {
  let files = [];
  try { files = fs.readdirSync(path.join(dir, 'work')); } catch { return []; }
  return files
    .map((f) => /^gate-(\d+)\.json$/.exec(f))
    .filter(Boolean)
    .map((m) => Number(m[1]))
    .sort((a, b) => a - b)
    .map((n) => ({ n, answered: files.includes(`answers-${n}.json`) }));
}

function openGate(dir) {
  return gates(dir).filter((g) => !g.answered).pop()?.n ?? null;
}

function readText(p) {
  try { return fs.readFileSync(p, 'utf8'); } catch { return ''; }
}

function glossaryTerms() {
  return [...readText(path.join(ROOT, 'glossary.md')).matchAll(/^\*\*(.+?)\*\*:/gm)].map((m) => m[1]).filter((t) => !t.startsWith('<'));
}

function listFeatures() {
  fs.mkdirSync(ROOT, { recursive: true });
  return fs.readdirSync(ROOT, { withFileTypes: true })
    .filter((d) => d.isDirectory() && SLUG.test(d.name) && fs.existsSync(path.join(ROOT, d.name, 'board.md')))
    .map((d) => ({ slug: d.name, openGate: openGate(path.join(ROOT, d.name)) }));
}

const STATES = new Set(['working', 'gate', 'idle', 'paused']);
const workPath = (dir, name) => path.join(dir, 'work', name);

function readJson(p) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; }
}

function readChat(dir) {
  return readText(workPath(dir, 'chat.jsonl')).split('\n').filter(Boolean).slice(-60).map((l) => {
    try { return JSON.parse(l); } catch { return null; }
  }).filter(Boolean);
}

function appendChat(dir, entry) {
  fs.mkdirSync(path.join(dir, 'work'), { recursive: true });
  fs.appendFileSync(workPath(dir, 'chat.jsonl'), `${JSON.stringify({ ...entry, at: new Date().toISOString() })}\n`);
}

function session(dir) {
  let beat = null;
  try { beat = fs.statSync(workPath(dir, '.heartbeat')).mtimeMs; } catch {}
  return {
    status: readJson(workPath(dir, 'status.json')),
    chat: readChat(dir),
    listening: beat !== null && Date.now() - beat < 12000,
    messageWaiting: fs.existsSync(workPath(dir, 'inbox.json')),
  };
}

function postMessage(slug, body) {
  const dir = boardDir(slug);
  const text = String(body?.text ?? '').trim();
  if (!text) throw new HttpError(400, 'empty message');
  if (text.length > 8000) throw new HttpError(413, 'message too long');
  const inbox = workPath(dir, 'inbox.json');
  if (fs.existsSync(inbox)) throw new HttpError(409, 'a message is already waiting for Claude');
  fs.mkdirSync(path.join(dir, 'work'), { recursive: true });
  fs.writeFileSync(`${inbox}.tmp`, JSON.stringify({ text, at: new Date().toISOString() }));
  fs.renameSync(`${inbox}.tmp`, inbox);
  appendChat(dir, { role: 'user', text });
  return { ok: true };
}

// Blocks until the gate's answers file or a message from the app exists, touching a heartbeat
// so the app knows a session is listening. Prints one JSON line and exits.
function waitFor(slug, gateN) {
  const dir = boardDir(slug);
  const beat = workPath(dir, '.heartbeat');
  const inbox = workPath(dir, 'inbox.json');
  const answers = gateN ? workPath(dir, `answers-${gateN}.json`) : null;
  fs.mkdirSync(path.join(dir, 'work'), { recursive: true });
  const stop = (code) => { try { fs.unlinkSync(beat); } catch {} process.exit(code); };
  for (const sig of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(sig, () => stop(0));
  const tick = () => {
    fs.writeFileSync(beat, String(Date.now()));
    if (answers && fs.existsSync(answers)) {
      console.log(JSON.stringify({ event: 'answers', gate: Number(gateN), file: answers }));
      return stop(0);
    }
    const msg = readJson(inbox);
    if (msg) {
      fs.unlinkSync(inbox);
      const prev = readJson(workPath(dir, 'status.json')) || {};
      fs.writeFileSync(workPath(dir, 'status.json'), JSON.stringify({ ...prev, state: 'working', title: 'Reading your message', message: '', at: new Date().toISOString() }, null, 2));
      console.log(JSON.stringify({ event: 'message', text: msg.text, from: 'the user, typed in the gate app' }));
      return stop(0);
    }
    setTimeout(tick, 1000);
  };
  tick();
}

function say(slug, state, title, file) {
  const dir = boardDir(slug);
  if (!STATES.has(state)) throw new Error('state must be working | gate | idle | paused');
  const message = file ? fs.readFileSync(file, 'utf8').trim() : '';
  fs.mkdirSync(path.join(dir, 'work'), { recursive: true });
  const status = { state, title: String(title || '').trim(), message, at: new Date().toISOString() };
  fs.writeFileSync(`${workPath(dir, 'status.json')}.tmp`, JSON.stringify(status, null, 2));
  fs.renameSync(`${workPath(dir, 'status.json')}.tmp`, workPath(dir, 'status.json'));
  if (message) appendChat(dir, { role: 'assistant', text: message });
  return status;
}

const COMMENT_KINDS = new Set(['question', 'change']);
const COMMENT_OUTCOMES = new Set(['answered', 'applied', 'declined']);
const readComments = (dir) => readJson(workPath(dir, 'plan-comments.json')) || [];
function writeComments(dir, list) {
  const file = workPath(dir, 'plan-comments.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(list, null, 2));
  fs.renameSync(`${file}.tmp`, file);
}

function addComment(slug, body) {
  const dir = boardDir(slug);
  const text = String(body?.text ?? '').trim();
  const kind = String(body?.kind ?? '');
  const section = String(body?.section ?? '').trim();
  if (!text || text.length > 4000) throw new HttpError(400, 'comment text is empty or too long');
  if (!COMMENT_KINDS.has(kind)) throw new HttpError(400, 'kind must be question or change');
  if (!/^[\w.-]{1,12}$/.test(section)) throw new HttpError(400, 'invalid section');
  const brief = body?.brief && /^S\d+$/.test(body.brief) ? body.brief : undefined;
  const list = readComments(dir);
  const n = Math.max(0, ...list.map((c) => Number(String(c.id).slice(1)) || 0)) + 1;
  // prefix/suffix: the text around the quote, so the app can re-find it when the same words appear twice.
  const around = (v, keepEnd) => (typeof v === 'string' && v.trim() ? (keepEnd ? v.slice(-80) : v.slice(0, 80)) : undefined);
  const prefix = around(body?.prefix, true);
  const suffix = around(body?.suffix, false);
  const comment = { id: `C${n}`, section, ...(brief && { brief }), kind, quote: String(body?.quote ?? '').trim().slice(0, 600), ...(prefix && { prefix }), ...(suffix && { suffix }), text, status: 'draft', at: new Date().toISOString() };
  writeComments(dir, [...list, comment]);
  return comment;
}

function editComment(slug, id, body) {
  const dir = boardDir(slug);
  const list = readComments(dir);
  const c = list.find((x) => x.id === id);
  if (!c) throw new HttpError(404, `no comment ${id}`);
  if (c.status !== 'draft') throw new HttpError(409, `${id} was already sent`);
  if (body?.action === 'delete') writeComments(dir, list.filter((x) => x.id !== id));
  else {
    const text = String(body?.text ?? '').trim();
    if (!text) throw new HttpError(400, 'empty comment');
    c.text = text;
    if (COMMENT_KINDS.has(body?.kind)) c.kind = body.kind;
    writeComments(dir, list);
  }
  return { ok: true };
}

function sendComments(slug) {
  const dir = boardDir(slug);
  const list = readComments(dir);
  const drafts = list.filter((c) => c.status === 'draft');
  if (!drafts.length) throw new HttpError(400, 'no draft comment to send');
  const inbox = workPath(dir, 'inbox.json');
  if (fs.existsSync(inbox)) throw new HttpError(409, 'a message is already waiting for Claude');
  const at = new Date().toISOString();
  for (const c of drafts) Object.assign(c, { status: 'sent', sentAt: at });
  writeComments(dir, list);
  const ids = drafts.map((c) => c.id);
  const text = `review: ${ids.length} plan comment${ids.length === 1 ? '' : 's'} to handle: ${ids.join(', ')} (work/plan-comments.json)`;
  fs.writeFileSync(`${inbox}.tmp`, JSON.stringify({ text, at }));
  fs.renameSync(`${inbox}.tmp`, inbox);
  appendChat(dir, { role: 'user', text: `Sent ${ids.length} plan comment${ids.length === 1 ? '' : 's'} for review: ${ids.join(', ')}` });
  return { sent: ids };
}

function resolveComment(slug, id, outcome, file) {
  const dir = boardDir(slug);
  if (!COMMENT_OUTCOMES.has(outcome)) throw new Error('outcome must be answered | applied | declined');
  const list = readComments(dir);
  const c = list.find((x) => x.id === id);
  if (!c) throw new Error(`no comment ${id}`);
  Object.assign(c, { status: outcome, reply: file ? fs.readFileSync(file, 'utf8').trim() : '', resolvedAt: new Date().toISOString() });
  writeComments(dir, list);
  return c;
}

function feature(slug) {
  const dir = boardDir(slug);
  const n = openGate(dir);
  let gate = null;
  let gateError = null;
  if (n !== null) {
    const raw = readText(path.join(dir, 'work', `gate-${n}.json`));
    try {
      gate = validateGate(JSON.parse(raw));
    } catch (e) {
      gateError = `work/gate-${n}.json: ${e.message}`;
    }
  }
  return {
    slug,
    board: readText(path.join(dir, 'board.md')),
    log: readText(path.join(dir, 'log.md')),
    glossaryMd: readText(path.join(ROOT, 'glossary.md')),
    plan: readText(path.join(dir, 'tech-plan.md')),
    session: session(dir),
    comments: readComments(dir),
    connectors: uiConnectors(),
    gate,
    gateError,
    glossary: glossaryTerms(),
  };
}

// What the UI needs from each valid connector. The item URL keeps {key}; it is null when a
// setting it needs (a Jira site, say) is not configured.
function uiConnectors() {
  return connectors().filter((c) => !c.problems.length).map(({ manifest: m }) => {
    const settings = CONFIG.connectors[m.id] || {};
    let missing = false;
    const itemUrl = m.item.url?.replace(/\{(\w+)\}/g, (t, k) => {
      if (k === 'key') return t;
      if (settings[k]) return String(settings[k]).replace(/^https?:\/\//, '');
      missing = true;
      return t;
    });
    return { id: m.id, name: m.name, itemLabel: m.item.label, containerLabel: m.container.label, placeholder: m.container.placeholder || '',
      refPatterns: m.container.refPatterns, uppercase: !!m.container.uppercase, itemUrl: itemUrl && !missing ? itemUrl : null };
  });
}

function validateGate(g) {
  if (!Number.isInteger(g.gate) || !g.step || !Array.isArray(g.questions)) {
    throw new Error('needs integer "gate", "step" and a "questions" array');
  }
  for (const q of g.questions) {
    if (!q.id || !q.text || !['choice', 'yesno', 'text'].includes(q.type)) {
      throw new Error(`question ${q.id ?? '?'} needs "id", "text" and a type of choice | yesno | text`);
    }
    if (q.type === 'choice' && !(Array.isArray(q.options) && q.options.length >= 2)) {
      throw new Error(`question ${q.id} needs at least 2 options`);
    }
  }
  return g;
}

// Appends decisions to log.md, lists the answers file under Pending decisions in board.md,
// and writes work/answers-<n>.json last (atomically), since the storm session waits on that file.
function record(slug, payload) {
  const dir = boardDir(slug);
  const n = Number(payload?.gate);
  const gatePath = path.join(dir, 'work', `gate-${n}.json`);
  const answersPath = path.join(dir, 'work', `answers-${n}.json`);
  if (!fs.existsSync(gatePath)) throw new HttpError(404, `no gate ${n}`);
  if (fs.existsSync(answersPath)) throw new HttpError(409, `gate ${n} is already answered`);
  if (!Array.isArray(payload.answers)) throw new HttpError(400, 'needs an "answers" array');

  const gate = validateGate(JSON.parse(readText(gatePath)));
  const questions = new Map(gate.questions.map((q) => [q.id, q]));
  const logPath = path.join(dir, 'log.md');
  const log = readText(logPath);
  let next = Math.max(0, ...[...log.matchAll(/\bD(\d+)\b/g)].map((m) => Number(m[1]))) + 1;
  const today = new Date().toISOString().slice(0, 10);
  const lines = [];

  const answers = payload.answers.map((a) => {
    const q = questions.get(a.id);
    if (!q) throw new HttpError(400, `unknown question ${a.id}`);
    if (!STATUSES.has(a.status)) throw new HttpError(400, `${a.id}: status must be answered | product | skipped`);
    if (a.status === 'answered' && !String(a.value ?? '').trim()) throw new HttpError(400, `${a.id}: empty answer`);
    if (a.status === 'skipped') return { id: a.id, status: a.status };
    const decision = `D${next++}`;
    const value = a.status === 'product' ? 'deferred to Product' : String(a.value).trim();
    const note = String(a.note ?? '').trim();
    lines.push(`- ${today} ${decision} [${gate.step}] ${q.id} ${q.text} → ${value}${note ? ` (${note})` : ''}`);
    return { id: a.id, status: a.status, decision, value, ...(note && { note }), ...(a.choice !== undefined && { choice: a.choice }) };
  });
  const missing = gate.questions.filter((q) => !answers.some((a) => a.id === q.id)).map((q) => q.id);
  if (missing.length) throw new HttpError(400, `unanswered: ${missing.join(', ')}`);

  if (lines.length) fs.appendFileSync(logPath, `${log && !log.endsWith('\n') ? '\n' : ''}${lines.join('\n')}\n`);

  const ids = answers.filter((a) => a.decision).map((a) => a.decision);
  const entry = `work/answers-${n}.json (${!ids.length ? 'no decisions' : ids.length === 1 ? ids[0] : `${ids[0]}–${ids.at(-1)}`})`;
  const boardPath = path.join(dir, 'board.md');
  const board = readText(boardPath);
  const pending = /^(- \*\*Pending decisions:\*\*)[ \t]*(.*)$/m;
  const warning = pending.test(board) ? null : 'board.md has no "Pending decisions" line';
  if (!warning) {
    fs.writeFileSync(boardPath, board.replace(pending, (_, key, current) => {
      const value = current.trim();
      return `${key} ${!value || value === 'none' ? entry : `${value}, ${entry}`}`;
    }));
  }

  const out = { gate: n, step: gate.step, submittedAt: new Date().toISOString(), answers };
  fs.writeFileSync(`${answersPath}.tmp`, JSON.stringify(out, null, 2));
  fs.renameSync(`${answersPath}.tmp`, answersPath);
  return { decisions: ids, product: answers.filter((a) => a.status === 'product').length,
    skipped: answers.filter((a) => a.status === 'skipped').length, ...(warning && { warning }) };
}

function send(res, status, body, type) {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(body);
}

const json = (res, status, data) => send(res, status, JSON.stringify(data), 'application/json');

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
      if (data.length > 1e6) reject(new HttpError(413, 'body too large'));
    });
    req.on('end', () => {
      try { resolve(JSON.parse(data)); } catch { reject(new HttpError(400, 'invalid JSON')); }
    });
  });
}

const clients = new Set();

function watchBoards() {
  fs.mkdirSync(ROOT, { recursive: true });
  let timer;
  let changed = new Set();
  fs.watch(ROOT, { recursive: true }, (_, file) => {
    if (!file || /(^|\/)\.heartbeat$|\.tmp$/.test(String(file))) return;
    changed.add(String(file));
    clearTimeout(timer);
    timer = setTimeout(() => {
      const files = [...changed];
      changed = new Set();
      for (const res of clients) res.write(`data: ${JSON.stringify({ files })}\n\n`);
    }, 200);
  });
}

function serve() {
  const allowedHosts = new Set([`${HOST}:${PORT}`, `localhost:${PORT}`]);
  const allowedOrigins = new Set([...allowedHosts].map((h) => `http://${h}`));
  const server = http.createServer(async (req, res) => {
    try {
      // Only this page may talk to the app: a foreign Host header (DNS rebinding) or a write
      // from another site's page (cross-site request) is refused.
      if (!allowedHosts.has(req.headers.host)) throw new HttpError(403, 'forbidden host');
      if (req.method !== 'GET' && req.headers.origin && !allowedOrigins.has(req.headers.origin)) throw new HttpError(403, 'forbidden origin');
      const { pathname } = new URL(req.url, `http://${HOST}`);
      const parts = pathname.split('/').filter(Boolean).map(decodeURIComponent);

      if (req.method === 'GET' && !pathname.startsWith('/api/')) {
        const file = staticFile(pathname);
        if (file) return send(res, 200, file.body, file.type);
      }
      if (pathname === '/api/health') return json(res, 200, { ok: true, root: ROOT });
      if (pathname === '/api/features') return json(res, 200, listFeatures());
      if (pathname === '/api/events') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
        res.write(': connected\n\n');
        clients.add(res);
        req.on('close', () => clients.delete(res));
        return;
      }
      if (parts[0] === 'api' && parts[1] === 'features' && parts[2]) {
        if (req.method === 'GET' && parts.length === 3) return json(res, 200, feature(parts[2]));
        if (req.method === 'GET' && parts[3] === 'file' && parts[4] && parts.length === 5) {
          if (!DOC.test(parts[4])) throw new HttpError(400, 'markdown files in the board folder only');
          return json(res, 200, { name: parts[4], text: readText(path.join(boardDir(parts[2]), parts[4])) });
        }
        if (req.method === 'GET' && parts[3] === 'session' && parts.length === 4) return json(res, 200, session(boardDir(parts[2])));
        if (req.method === 'POST' && parts[3] === 'comments') {
          if (!String(req.headers['content-type']).startsWith('application/json')) throw new HttpError(415, 'JSON only');
          const body = await readBody(req);
          if (parts[4] === 'send') return json(res, 200, sendComments(parts[2]));
          if (parts[4]) return json(res, 200, editComment(parts[2], parts[4], body));
          return json(res, 200, addComment(parts[2], body));
        }
        if (req.method === 'POST' && parts[3] === 'message') {
          if (!String(req.headers['content-type']).startsWith('application/json')) throw new HttpError(415, 'JSON only');
          return json(res, 200, postMessage(parts[2], await readBody(req)));
        }
        if (req.method === 'POST' && parts[3] === 'answers') {
          if (!String(req.headers['content-type']).startsWith('application/json')) throw new HttpError(415, 'JSON only');
          return json(res, 200, record(parts[2], await readBody(req)));
        }
      }
      throw new HttpError(404, 'not found');
    } catch (e) {
      json(res, e.status || 500, { error: e.message });
    }
  });

  server.on('error', async (e) => {
    if (e.code !== 'EADDRINUSE') throw e;
    const running = await fetch(`http://${HOST}:${PORT}/api/health`).then((r) => r.ok).catch(() => false);
    console.log(running ? `Already running: http://${HOST}:${PORT}` : `Port ${PORT} is taken by another process`);
    process.exit(running ? 0 : 1);
  });
  server.listen(PORT, HOST, () => {
    watchBoards();
    console.log(`stormroom gates: http://${HOST}:${PORT} (boards in ${ROOT})`);
  });
}

const [command, slug, file, ...rest] = process.argv.slice(2);
if (command === 'config') {
  console.log(JSON.stringify(CONFIG, null, 2));
} else if (command === 'connectors') {
  console.log(JSON.stringify(connectors().map(({ id, manifest, source, dir, problems }) => ({ id, name: manifest?.name, status: manifest?.status, source, dir, problems })), null, 2));
} else if (command === 'ref') {
  const c = connectors().find((x) => x.id === slug);
  if (!c) { console.error(`no connector "${slug}"`); process.exit(1); }
  if (c.problems.length) { console.error(`connector ${slug}: ${c.problems.join('; ')}`); process.exit(1); }
  const key = parseRef(c.manifest, file);
  if (!key) { console.error(`"${file}" names no ${c.manifest.container.label}`); process.exit(1); }
  console.log(key);
} else if (command === 'leaks') {
  const leaks = findLeaks(fs.readFileSync(slug, 'utf8'));
  for (const l of leaks) console.log(`${l.line}: [${l.match}] ${l.text}`);
  process.exit(leaks.length ? 1 : 0);
} else if (command === 'wait') {
  try { waitFor(slug, file); } catch (e) { console.error(`wait failed: ${e.message}`); process.exit(1); }
} else if (command === 'say') {
  try { console.log(JSON.stringify(say(slug, file, rest[0], rest[1]))); } catch (e) { console.error(`say failed: ${e.message}`); process.exit(1); }
} else if (command === 'comment') {
  try { console.log(JSON.stringify(resolveComment(slug, file, rest[0], rest[1]))); } catch (e) { console.error(`comment failed: ${e.message}`); process.exit(1); }
} else if (command === 'record') {
  try {
    console.log(JSON.stringify(record(slug, JSON.parse(fs.readFileSync(file, 'utf8')))));
  } catch (e) {
    console.error(`record failed: ${e.message}`);
    process.exit(1);
  }
} else {
  serve();
}
