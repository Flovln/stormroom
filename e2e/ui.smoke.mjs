// Browser smoke test of the gate app on the committed example board: every view renders,
// diagrams draw, an ID chip opens the side panel, and the page logs no error.
// Run with `npm run e2e` (Playwright's Chromium, installed with `npx playwright install chromium`).
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 4859;
const URL = `http://127.0.0.1:${PORT}`;
const VIEWS = ['gate', 'chat', 'workflow', 'overview', 'timeline', 'slices', 'questions', 'glossary', 'plan', 'log'];

const server = spawn(process.execPath, [path.join(ROOT, 'plugins/stormroom/app/server.mjs')], {
  cwd: path.join(ROOT, 'examples/online-bank'),
  env: { ...process.env, STORMROOM_PORT: String(PORT) },
  stdio: 'ignore',
});

const failures = [];
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failures.push(what); };

try {
  for (let i = 0; i < 50; i++) {
    if (await fetch(`${URL}/api/health`).then((r) => r.ok).catch(() => false)) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

  await page.goto(`${URL}/#monthly-fee-invoicing`);
  await page.waitForSelector('#nav [data-view="gate"]');

  for (const view of VIEWS) {
    await page.click(`#nav [data-view="${view}"]`);
    const shown = await page.locator(`section.view[data-view="${view}"]`).isVisible();
    const text = (await page.locator(`section.view[data-view="${view}"]`).innerText()).trim();
    check(shown && text.length > 20, `view ${view} renders (${text.length} chars)`);
  }

  await page.click('#nav [data-view="timeline"]');
  await page.waitForSelector('section.view[data-view="timeline"] svg', { timeout: 15000 }).catch(() => {});
  check((await page.locator('section.view[data-view="timeline"] svg').count()) > 0, 'timeline diagrams render as SVG');

  await page.click('#nav [data-view="slices"]');
  const chip = page.locator('section.view[data-view="slices"] .ref').first();
  if (await chip.count()) {
    await chip.click();
    check(await page.locator('#drawer').isVisible(), 'an ID chip opens the side panel');
  } else check(false, 'slices view has an ID chip');

  check((await page.locator('section.view[data-view="slices"] .tracker-key').count()) >= 3, 'slices show the published story keys');

  await page.click('#nav [data-view="workflow"]');
  const wf = await page.locator('section.view[data-view="workflow"]').innerText();
  check(wf.includes('Publish the stories to Jira') && wf.includes('Publish the stories to Markdown'), 'workflow offers one publish step per connector');

  check(errors.length === 0, `no page errors${errors.length ? `: ${errors.slice(0, 3).join(' | ')}` : ''}`);
  await browser.close();
} finally {
  server.kill();
}
process.exit(failures.length ? 1 : 0);
