import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { listConnectors, parseRef, findLeaks, validateManifest } from '../plugins/stormroom/app/lib/connectors.mjs';

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), '../plugins/stormroom');
const bundled = Object.fromEntries(listConnectors(PLUGIN).map((c) => [c.id, c]));

test('every bundled connector is valid', () => {
  assert.deepEqual(Object.keys(bundled), ['jira', 'markdown']);
  for (const c of Object.values(bundled)) assert.deepEqual(c.problems, [], `${c.id}: ${c.problems.join('; ')}`);
});

test('the Jira connector reads an epic from a key or a link, never from a bare board', () => {
  const jira = bundled.jira.manifest;
  assert.equal(parseRef(jira, 'proj-123'), 'PROJ-123');
  assert.equal(parseRef(jira, 'https://example.atlassian.net/browse/PROJ-123'), 'PROJ-123');
  assert.equal(parseRef(jira, 'https://example.atlassian.net/jira/software/projects/PROJ/boards/7?selectedIssue=PROJ-9'), 'PROJ-9');
  assert.equal(parseRef(jira, 'https://example.atlassian.net/jira/software/projects/PROJ/boards/7'), null);
});

test('the markdown connector takes a folder name', () => {
  const md = bundled.markdown.manifest;
  assert.equal(parseRef(md, 'invoicing-v0'), 'invoicing-v0');
  assert.equal(parseRef(md, '../escape'), null);
});

test('a project connector replaces the bundled one with the same id', () => {
  const project = fs.mkdtempSync(path.join(os.tmpdir(), 'stormroom-'));
  try {
    const dir = path.join(project, '.stormroom/connectors/markdown');
    fs.mkdirSync(dir, { recursive: true });
    const manifest = { ...bundled.markdown.manifest, name: 'Team notes' };
    fs.writeFileSync(path.join(dir, 'connector.json'), JSON.stringify(manifest));
    fs.writeFileSync(path.join(dir, 'adapter.md'), '# Team notes');
    const md = listConnectors(PLUGIN, project).find((c) => c.id === 'markdown');
    assert.equal(md.source, 'project');
    assert.equal(md.manifest.name, 'Team notes');
  } finally { fs.rmSync(project, { recursive: true, force: true }); }
});

test('validateManifest names what is wrong', () => {
  const problems = validateManifest({ schemaVersion: 1, id: 'X y', name: '', kind: 'wiki', container: { refPatterns: ['(no-key)'] }, item: {}, capabilities: { teleport: { tools: [] } } });
  for (const field of ['id', 'name', 'kind', 'no (?<key>', 'item.label', 'unknown capability teleport', 'createItem is required', 'teleport.tools', 'adapter']) {
    assert.ok(problems.some((p) => p.includes(field)), `expected a problem about ${field}: ${problems.join(' | ')}`);
  }
});

test('findLeaks flags session words and local IDs, and allows preview headings', () => {
  const text = ['### S5: Account Owner pays in the app', 'Invoices are rounded per line.', 'Decided in the session (D25).', 'Covers R14.E2 and EV3.', 'The whiteboard feature ships later.'].join('\n');
  assert.deepEqual(findLeaks(text).map((l) => l.line), [3, 4]);
});
