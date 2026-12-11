// Project configuration for stormroom: where boards live, which repos a feature touches,
// where domain docs go, the port of the gate app, per-connector settings and per-agent models.
// No dependencies.
//
// A config file is found by walking up from the working directory to the first
// `.stormroom/config.json`, then `~/.config/stormroom/config.json`. Without one, defaults apply.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const SCHEMA_VERSION = 1;
export const CONFIG_DIR = '.stormroom';
export const CONFIG_FILE = 'config.json';
export const DEFAULTS = { discoveryRoot: 'docs/discovery', domainDocsFolder: 'domain-docs', port: 4848 };
export const INTEGRATION_SLOTS = ['prdReview', 'domainDocs', 'productQuestions', 'implementation'];
export const AGENTS = ['archaeologist', 'challenger', 'modeler', 'planner', 'stormer'];
// The model aliases Claude Code accepts when it starts a subagent. Unset, an agent follows the session.
export const MODELS = ['sonnet', 'opus', 'haiku', 'fable'];

const REPO_NAME = /^[a-z0-9][a-z0-9._-]*$/i;
// A destination with a scheme (https://, confluence://) is a page or space a tool writes to, not a folder.
const URL_LIKE = /^[a-z][a-z0-9+.-]*:\/\//i;

export class ConfigError extends Error {
  constructor(problems, file) {
    super(`${file ? `${file}: ` : ''}${problems.join('; ')}`);
    this.name = 'ConfigError';
    this.problems = problems;
  }
}

export function findConfig(cwd, env = process.env, home = os.homedir()) {
  if (env.STORMROOM_CONFIG) return path.resolve(cwd, env.STORMROOM_CONFIG);
  for (let dir = path.resolve(cwd); ; dir = path.dirname(dir)) {
    const candidate = path.join(dir, CONFIG_DIR, CONFIG_FILE);
    if (fs.existsSync(candidate)) return candidate;
    if (path.dirname(dir) === dir) break;
  }
  const user = path.join(home, '.config', 'stormroom', CONFIG_FILE);
  return fs.existsSync(user) ? user : null;
}

export function validate(raw) {
  const problems = [];
  const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  if (!isObject(raw)) return ['config must be a JSON object'];

  if (raw.schemaVersion !== undefined) {
    if (!Number.isInteger(raw.schemaVersion) || raw.schemaVersion < 1) problems.push('schemaVersion must be a positive integer');
    else if (raw.schemaVersion > SCHEMA_VERSION) problems.push(`schemaVersion ${raw.schemaVersion} is newer than this plugin supports (${SCHEMA_VERSION}): update stormroom`);
  }
  if (raw.discoveryRoot !== undefined && (typeof raw.discoveryRoot !== 'string' || !raw.discoveryRoot.trim())) {
    problems.push('discoveryRoot must be a non-empty string');
  }
  if (raw.app !== undefined) {
    if (!isObject(raw.app)) problems.push('app must be an object');
    else if (raw.app.port !== undefined && !(Number.isInteger(raw.app.port) && raw.app.port >= 1024 && raw.app.port <= 65535)) {
      problems.push('app.port must be an integer between 1024 and 65535');
    }
  }
  if (raw.repos !== undefined) {
    if (!Array.isArray(raw.repos)) problems.push('repos must be an array');
    else {
      const seen = new Set();
      raw.repos.forEach((r, i) => {
        const at = `repos[${i}]`;
        if (!isObject(r)) return problems.push(`${at} must be an object`);
        if (typeof r.name !== 'string' || !REPO_NAME.test(r.name)) problems.push(`${at}.name must be letters, digits, ".", "_" or "-"`);
        else if (seen.has(r.name)) problems.push(`${at}.name "${r.name}" is duplicated`);
        else seen.add(r.name);
        if (typeof r.path !== 'string' || !r.path.trim()) problems.push(`${at}.path must be a non-empty string`);
        for (const key of ['description', 'hints']) {
          if (r[key] !== undefined && typeof r[key] !== 'string') problems.push(`${at}.${key} must be a string`);
        }
      });
    }
  }
  if (raw.guidelines !== undefined && !(Array.isArray(raw.guidelines) && raw.guidelines.every((g) => typeof g === 'string' && g.trim()))) {
    problems.push('guidelines must be an array of skill names');
  }
  if (raw.connectors !== undefined && !isObject(raw.connectors)) problems.push('connectors must be an object');
  if (raw.domainDocs !== undefined) {
    if (!isObject(raw.domainDocs)) problems.push('domainDocs must be an object');
    else if (raw.domainDocs.destination !== undefined && (typeof raw.domainDocs.destination !== 'string' || !raw.domainDocs.destination.trim())) {
      problems.push('domainDocs.destination must be a folder path or a URL');
    }
  }
  if (raw.integrations !== undefined) {
    if (!isObject(raw.integrations)) problems.push('integrations must be an object');
    else {
      for (const [slot, skill] of Object.entries(raw.integrations)) {
        if (!INTEGRATION_SLOTS.includes(slot)) problems.push(`integrations.${slot} is not a slot (${INTEGRATION_SLOTS.join(', ')})`);
        else if (typeof skill !== 'string' || !skill.trim()) problems.push(`integrations.${slot} must name a skill`);
      }
    }
  }
  if (raw.agents !== undefined) {
    if (!isObject(raw.agents)) problems.push('agents must be an object');
    else {
      for (const [name, a] of Object.entries(raw.agents)) {
        if (!AGENTS.includes(name)) problems.push(`agents.${name} is not an agent (${AGENTS.join(', ')})`);
        else if (!isObject(a)) problems.push(`agents.${name} must be an object`);
        else if (a.model !== undefined && !MODELS.includes(a.model)) problems.push(`agents.${name}.model must be one of ${MODELS.join(', ')}`);
      }
    }
  }
  return problems;
}

const isInside = (child, parent) => {
  const rel = path.relative(parent, child);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
};

const expandHome = (p, home) => (p === '~' ? home : p.startsWith('~/') ? path.join(home, p.slice(2)) : p);

// Returns the resolved configuration. Relative paths resolve against the project directory:
// the parent of `.stormroom/`, or the working directory for any other config location.
export function loadConfig({ cwd = process.cwd(), env = process.env, home = os.homedir() } = {}) {
  const file = findConfig(cwd, env, home);
  let raw = {};
  if (file) {
    try {
      raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (e) {
      throw new ConfigError([e.code === 'ENOENT' ? 'file not found' : `invalid JSON (${e.message})`], file);
    }
    const problems = validate(raw);
    if (problems.length) throw new ConfigError(problems, file);
  }

  const baseDir = file && path.basename(path.dirname(file)) === CONFIG_DIR ? path.dirname(path.dirname(file)) : path.resolve(cwd);
  const resolve = (p) => path.resolve(baseDir, expandHome(p, home));
  const port = Number(env.STORMROOM_PORT) || raw.app?.port || DEFAULTS.port;
  const discoveryRoot = env.STORMROOM_DISCOVERY_ROOT
    ? path.resolve(cwd, expandHome(env.STORMROOM_DISCOVERY_ROOT, home))
    : resolve(raw.discoveryRoot || DEFAULTS.discoveryRoot);
  const repos = (raw.repos || []).map((r) => ({ name: r.name, path: resolve(r.path), description: r.description || '', hints: r.hints || '' }));

  // Domain docs (glossary, ADRs) are documentation, not code: they never go into a repo.
  const destination = raw.domainDocs?.destination;
  const domainDocs = {
    destination: !destination ? path.join(discoveryRoot, DEFAULTS.domainDocsFolder) : URL_LIKE.test(destination) ? destination : resolve(destination),
  };
  if (destination && !URL_LIKE.test(destination)) {
    const repo = repos.find((r) => isInside(domainDocs.destination, r.path));
    if (repo) throw new ConfigError([`domainDocs.destination is inside the repo "${repo.name}": domain docs stay outside the repos`], file);
  }

  return {
    configPath: file,
    baseDir,
    schemaVersion: raw.schemaVersion ?? SCHEMA_VERSION,
    discoveryRoot,
    port,
    url: `http://127.0.0.1:${port}`,
    repos,
    domainDocs,
    guidelines: raw.guidelines || [],
    connectors: raw.connectors || {},
    integrations: raw.integrations || {},
    agents: Object.fromEntries(Object.entries(raw.agents || {}).filter(([, a]) => a.model).map(([name, a]) => [name, { model: a.model }])),
  };
}
