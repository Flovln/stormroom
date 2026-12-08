import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadConfig, validate, ConfigError, DEFAULTS, SCHEMA_VERSION, INTEGRATION_SLOTS, AGENTS, MODELS } from '../plugins/stormroom/app/lib/config.mjs';

function sandbox() {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'stormroom-')));
  const write = (rel, content) => {
    const file = path.join(dir, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content));
    return file;
  };
  return { dir, write, home: path.join(dir, 'home'), clean: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

test('without a config file, defaults apply and paths resolve against the working directory', () => {
  const s = sandbox();
  try {
    const c = loadConfig({ cwd: s.dir, env: {}, home: s.home });
    assert.equal(c.configPath, null);
    assert.equal(c.discoveryRoot, path.join(s.dir, DEFAULTS.discoveryRoot));
    assert.equal(c.port, DEFAULTS.port);
    assert.equal(c.url, `http://127.0.0.1:${DEFAULTS.port}`);
    assert.deepEqual(c.repos, []);
    assert.deepEqual(c.domainDocs, { destination: path.join(s.dir, DEFAULTS.discoveryRoot, DEFAULTS.domainDocsFolder) });
    assert.deepEqual(c.agents, {});
  } finally { s.clean(); }
});

test('the nearest .stormroom/config.json up the tree wins and relative paths follow it', () => {
  const s = sandbox();
  try {
    s.write('.stormroom/config.json', { discoveryRoot: 'outer' });
    s.write('team/.stormroom/config.json', { discoveryRoot: 'notes/boards', repos: [{ name: 'api', path: '../api', description: 'REST API' }] });
    fs.mkdirSync(path.join(s.dir, 'team/deep/er'), { recursive: true });
    const c = loadConfig({ cwd: path.join(s.dir, 'team/deep/er'), env: {}, home: s.home });
    assert.equal(c.configPath, path.join(s.dir, 'team/.stormroom/config.json'));
    assert.equal(c.discoveryRoot, path.join(s.dir, 'team/notes/boards'));
    assert.deepEqual(c.repos, [{ name: 'api', path: path.join(s.dir, 'api'), description: 'REST API', hints: '' }]);
  } finally { s.clean(); }
});

test('the user-level config is the fallback and resolves relative paths against the working directory', () => {
  const s = sandbox();
  try {
    s.write('home/.config/stormroom/config.json', { discoveryRoot: 'boards', app: { port: 5000 } });
    const cwd = path.join(s.dir, 'project');
    fs.mkdirSync(cwd);
    const c = loadConfig({ cwd, env: {}, home: s.home });
    assert.equal(c.discoveryRoot, path.join(cwd, 'boards'));
    assert.equal(c.port, 5000);
  } finally { s.clean(); }
});

test('environment variables override the file', () => {
  const s = sandbox();
  try {
    s.write('.stormroom/config.json', { discoveryRoot: 'boards', app: { port: 5000 } });
    const c = loadConfig({ cwd: s.dir, env: { STORMROOM_PORT: '6001', STORMROOM_DISCOVERY_ROOT: 'elsewhere' }, home: s.home });
    assert.equal(c.port, 6001);
    assert.equal(c.discoveryRoot, path.join(s.dir, 'elsewhere'));
  } finally { s.clean(); }
});

test('STORMROOM_CONFIG points at an explicit file', () => {
  const s = sandbox();
  try {
    const file = s.write('custom/cfg.json', { discoveryRoot: 'x' });
    const c = loadConfig({ cwd: s.dir, env: { STORMROOM_CONFIG: file }, home: s.home });
    assert.equal(c.configPath, file);
    assert.equal(c.discoveryRoot, path.join(s.dir, 'x'));
  } finally { s.clean(); }
});

test('"~" expands to the home directory', () => {
  const s = sandbox();
  try {
    s.write('.stormroom/config.json', { repos: [{ name: 'api', path: '~/code/api' }] });
    const c = loadConfig({ cwd: s.dir, env: {}, home: s.home });
    assert.equal(c.repos[0].path, path.join(s.home, 'code/api'));
  } finally { s.clean(); }
});

test('validate reports every problem, with the offending field', () => {
  const problems = validate({
    schemaVersion: SCHEMA_VERSION + 1,
    discoveryRoot: '',
    app: { port: 80 },
    repos: [{ name: 'api', path: 'a' }, { name: 'api', path: 'b' }, { name: 'bad name', path: '' }],
    guidelines: [1],
    connectors: [],
  });
  assert.equal(problems.length, 8);
  for (const field of ['schemaVersion', 'discoveryRoot', 'app.port', 'duplicated', 'repos[2].name', 'repos[2].path', 'guidelines', 'connectors']) {
    assert.ok(problems.some((p) => p.includes(field)), `expected a problem about ${field}: ${problems.join(' | ')}`);
  }
});

test('an invalid file throws a ConfigError naming the file', () => {
  const s = sandbox();
  try {
    const file = s.write('.stormroom/config.json', '{ not json');
    assert.throws(() => loadConfig({ cwd: s.dir, env: {}, home: s.home }), (e) => e instanceof ConfigError && e.message.startsWith(file));
    s.write('.stormroom/config.json', { app: { port: 1 } });
    assert.throws(() => loadConfig({ cwd: s.dir, env: {}, home: s.home }), /app\.port/);
  } finally { s.clean(); }
});

test('integrations map known slots to skill names', () => {
  assert.deepEqual(validate({ integrations: { prdReview: 'mattpocock-skills:grilling' } }), []);
  const problems = validate({ integrations: { prdReview: '', teleport: 'x' } });
  assert.equal(problems.length, 2);
  assert.ok(problems[0].includes('must name a skill'));
  assert.ok(problems[1].includes(INTEGRATION_SLOTS.join(', ')));
});

test('domain docs go to a folder or a URL, never inside a repo', () => {
  const s = sandbox();
  try {
    s.write('.stormroom/config.json', { repos: [{ name: 'api', path: 'api' }], domainDocs: { destination: '~/docs/bank' } });
    assert.equal(loadConfig({ cwd: s.dir, env: {}, home: s.home }).domainDocs.destination, path.join(s.home, 'docs/bank'));
    const page = 'https://your-org.atlassian.net/wiki/spaces/ENG/pages/1';
    s.write('.stormroom/config.json', { domainDocs: { destination: page } });
    assert.equal(loadConfig({ cwd: s.dir, env: {}, home: s.home }).domainDocs.destination, page);
    s.write('.stormroom/config.json', { repos: [{ name: 'api', path: 'api' }], domainDocs: { destination: 'api/docs' } });
    assert.throws(() => loadConfig({ cwd: s.dir, env: {}, home: s.home }), /inside the repo "api"/);
    assert.deepEqual(validate({ domainDocs: { destination: '' } }), ['domainDocs.destination must be a folder path or a URL']);
    assert.deepEqual(validate({ domainDocs: 'docs' }), ['domainDocs must be an object']);
  } finally { s.clean(); }
});

test('agents pick a model per agent; unset ones follow the session', () => {
  const s = sandbox();
  try {
    s.write('.stormroom/config.json', { agents: { archaeologist: { model: 'sonnet' }, modeler: {} } });
    assert.deepEqual(loadConfig({ cwd: s.dir, env: {}, home: s.home }).agents, { archaeologist: { model: 'sonnet' } });
    assert.deepEqual(validate({ agents: { scribe: { model: 'opus' }, stormer: { model: 'gpt' }, planner: 'opus' } }), [
      `agents.scribe is not an agent (${AGENTS.join(', ')})`,
      `agents.stormer.model must be one of ${MODELS.join(', ')}`,
      'agents.planner must be an object',
    ]);
    assert.deepEqual(validate({ agents: [] }), ['agents must be an object']);
  } finally { s.clean(); }
});

test('the agents the config accepts are the plugin\'s agents', () => {
  const dir = path.join(path.dirname(new URL(import.meta.url).pathname), '../plugins/stormroom/agents');
  assert.deepEqual(fs.readdirSync(dir).map((f) => f.replace(/\.md$/, '')).sort(), [...AGENTS].sort());
});
