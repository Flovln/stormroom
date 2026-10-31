// Connectors: how stormroom publishes a plan's slices to a tracker. A connector is a folder with
// `connector.json` (the contract below) and `adapter.md` (prose the publish skill follows for the
// tool's quirks). Bundled connectors live in the plugin's `connectors/`; a project can add or
// override one in `.stormroom/connectors/<id>/`. No dependencies.
import fs from 'node:fs';
import path from 'node:path';

export const CAPABILITIES = ['readContainer', 'listChildren', 'createItem', 'linkBlocks', 'comment'];
export const REQUIRED = ['createItem'];
const ID = /^[a-z0-9][a-z0-9-]*$/;

export function validateManifest(m) {
  const problems = [];
  const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  if (!isObject(m)) return ['manifest must be a JSON object'];
  if (m.schemaVersion !== 1) problems.push('schemaVersion must be 1');
  if (typeof m.id !== 'string' || !ID.test(m.id)) problems.push('id must be lowercase letters, digits and "-"');
  if (typeof m.name !== 'string' || !m.name.trim()) problems.push('name is required');
  if (m.kind !== 'tracker') problems.push('kind must be "tracker"');
  if (!isObject(m.container) || !Array.isArray(m.container.refPatterns) || !m.container.refPatterns.length) {
    problems.push('container.refPatterns must be a non-empty array of regular expressions with a "key" group');
  } else {
    for (const p of m.container.refPatterns) {
      try {
        if (!new RegExp(p).source.includes('(?<key>')) problems.push(`refPattern ${p} has no (?<key>…) group`);
      } catch (e) {
        problems.push(`refPattern ${p} is invalid: ${e.message}`);
      }
    }
  }
  if (!isObject(m.item) || typeof m.item.label !== 'string') problems.push('item.label is required');
  if (!isObject(m.capabilities)) problems.push('capabilities must be an object');
  else {
    for (const c of Object.keys(m.capabilities)) if (!CAPABILITIES.includes(c)) problems.push(`unknown capability ${c}`);
    for (const c of REQUIRED) if (!m.capabilities[c]) problems.push(`capability ${c} is required`);
    for (const [c, v] of Object.entries(m.capabilities)) {
      if (!isObject(v) || !Array.isArray(v.tools) || !v.tools.length) problems.push(`capabilities.${c}.tools must list at least one tool`);
    }
  }
  if (typeof m.adapter !== 'string') problems.push('adapter must name the adapter file');
  return problems;
}

function readDir(root, source) {
  let entries = [];
  try { entries = fs.readdirSync(root, { withFileTypes: true }); } catch { return []; }
  return entries.filter((d) => d.isDirectory()).map((d) => {
    const dir = path.join(root, d.name);
    let manifest = null;
    let problems = [];
    try {
      manifest = JSON.parse(fs.readFileSync(path.join(dir, 'connector.json'), 'utf8'));
      problems = validateManifest(manifest);
      if (!problems.length && !fs.existsSync(path.join(dir, manifest.adapter))) problems.push(`adapter file ${manifest.adapter} is missing`);
    } catch (e) {
      problems = [e.code === 'ENOENT' ? 'connector.json is missing' : `invalid connector.json (${e.message})`];
    }
    return { id: manifest?.id || d.name, dir, source, manifest, problems };
  });
}

// Bundled connectors first; a project connector with the same id replaces the bundled one.
export function listConnectors(pluginDir, projectDir) {
  const byId = new Map();
  for (const c of readDir(path.join(pluginDir, 'connectors'), 'plugin')) byId.set(c.id, c);
  if (projectDir) for (const c of readDir(path.join(projectDir, '.stormroom', 'connectors'), 'project')) byId.set(c.id, c);
  return [...byId.values()].sort((a, b) => a.id.localeCompare(b.id));
}

// Returns the container key from a key or link, or null when the text names no container.
export function parseRef(manifest, text) {
  const raw = String(text || '').trim();
  for (const p of manifest.container.refPatterns) {
    const m = new RegExp(p, 'i').exec(raw);
    if (m?.groups?.key) return manifest.container.uppercase ? m.groups.key.toUpperCase() : m.groups.key;
  }
  return null;
}

// Text sent to a tracker must read on its own: no session vocabulary, no local IDs.
// Reports candidate leaks for the skill to judge; `### S<n>` preview headings are allowed.
const SESSION_WORDS = /event.?storm|\bboard\b|glossary|\bsession\b|challenger|stormer|\bgate\b|\bslice|tech(nical)? plan/i;
const LOCAL_IDS = /\b(EV|CMD|ACT|POL|RM|EXT|AGG|TD|[SDQFR])[0-9]+(\.E[0-9]+)?\b/;

export function findLeaks(text) {
  return String(text).split('\n').flatMap((line, i) => {
    if (/^###\s+S\d+\b/.test(line)) return [];
    const hits = [SESSION_WORDS, LOCAL_IDS].map((re) => re.exec(line)?.[0]).filter(Boolean);
    return hits.length ? [{ line: i + 1, match: hits.join(', '), text: line.trim() }] : [];
  });
}
