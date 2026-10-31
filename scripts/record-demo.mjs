#!/usr/bin/env node
// Records the README demo from the bundled example, on a throwaway copy so answering a gate
// never changes the committed board. Writes docs/media/demo.webp (animated, shown in the
// README) and .demo/demo.webm (full video, for a release). Needs Playwright's Chromium and img2webp.
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, '.demo');
const FRAMES = path.join(OUT, 'frames');
const PORT = 4865;
const URL = `http://127.0.0.1:${PORT}`;
const FEATURE = 'monthly-fee-invoicing';
const W = 1280;
const H = 800;

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(FRAMES, { recursive: true });
const project = fs.mkdtempSync(path.join(os.tmpdir(), 'stormroom-demo-'));
fs.cpSync(path.join(ROOT, 'examples/online-bank'), project, { recursive: true });
const server = spawn(process.execPath, [path.join(ROOT, 'plugins/stormroom/app/server.mjs')], { cwd: project, env: { ...process.env, STORMROOM_PORT: String(PORT) }, stdio: 'ignore' });

const frames = [];
let page;
const wait = (ms) => page.waitForTimeout(ms);
async function shot(ms) {
  const file = path.join(FRAMES, `${String(frames.length).padStart(3, '0')}.png`);
  await page.screenshot({ path: file });
  frames.push([file, ms]);
  await wait(Math.min(ms, 600));
}
async function caption(text) {
  await page.evaluate((t) => {
    let el = document.getElementById('demo-caption');
    if (!el) {
      el = Object.assign(document.createElement('div'), { id: 'demo-caption' });
      Object.assign(el.style, { position: 'fixed', left: '50%', bottom: '28px', transform: 'translateX(-50%)', zIndex: 99999, pointerEvents: 'none',
        background: 'rgba(17,19,26,.92)', color: '#fff', font: '600 19px/1.4 system-ui, sans-serif', padding: '11px 20px', borderRadius: '10px',
        boxShadow: '0 8px 28px rgba(0,0,0,.25)', maxWidth: '82%', textAlign: 'center' });
      document.body.appendChild(el);
    }
    el.textContent = t;
  }, text);
}
async function terminal(lines) {
  await page.evaluate((ls) => {
    document.getElementById('demo-term')?.remove();
    const el = Object.assign(document.createElement('div'), { id: 'demo-term' });
    Object.assign(el.style, { position: 'fixed', inset: '0', zIndex: 100000, background: '#0f1117', display: 'grid', placeItems: 'center' });
    el.innerHTML = `<pre style="margin:0;color:#e6e6e6;font:20px/1.7 ui-monospace,Menlo,monospace;background:#1a1d27;padding:36px 44px;border-radius:14px;box-shadow:0 20px 60px rgba(0,0,0,.5);min-width:820px">${ls.map((l) => (l.startsWith('>') ? `<span style="color:#7ee0a1">${l}</span>` : l.startsWith('#') ? `<span style="color:#8b93a7">${l}</span>` : l)).join('\n')}</pre>`;
    document.body.appendChild(el);
  }, lines);
}
const untilTerminalGone = () => page.evaluate(() => document.getElementById('demo-term')?.remove());
async function view(name) {
  await page.click(`#nav [data-view="${name}"]`);
  await wait(500);
}

try {
  for (let i = 0; i < 50 && !(await fetch(`${URL}/api/health`).then((r) => r.ok).catch(() => false)); i++) await new Promise((r) => setTimeout(r, 100));
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: W, height: H }, recordVideo: { dir: OUT, size: { width: W, height: H } } });
  page = await context.newPage();
  await page.goto(`${URL}/#${FEATURE}/overview`);
  await page.waitForSelector('#nav [data-view="gate"]');
  await wait(1500);

  await terminal(['# stormroom: simulated Event Storming for Claude Code', '', '> /stormroom:storm monthly-fee-invoicing prd.md', '  Explore   stormer business · stormer edge   (in parallel)', '  Model     modeler: 30 events, 5 aggregates, 29 slices', '  Challenge challenger: 2 blocking, 13 major findings', '  Gate 1 · 8 questions · http://127.0.0.1:4848']);
  await shot(4200);
  await untilTerminalGone();

  await view('gate');
  await page.evaluate(() => document.querySelector('#gate article.card')?.scrollIntoView({ block: 'start' }));
  await page.mouse.wheel(0, -120);
  await caption('At each gate you decide: pick an option, add a note, or ask Product');
  await shot(2600);
  await page.keyboard.press('1');
  await shot(1400);
  await page.keyboard.press('1');
  await shot(1200);
  await page.keyboard.press('Meta+Enter');
  await wait(900);
  await caption('Answers are logged as decisions; the next agent applies them');
  await shot(2200);

  await view('overview');
  await caption('Overview: progress, coverage, summary and scope');
  await shot(2400);

  await view('timeline');
  await page.waitForSelector('section.view[data-view="timeline"] svg', { timeout: 15000 });
  await wait(800);
  await caption('The timeline the modeler built: events, commands, policies, hot spots');
  await shot(2400);
  await page.locator('section.view[data-view="timeline"] .diagram.zoomable').nth(1).click();
  await wait(700);
  await shot(1600);
  await page.keyboard.press('Escape');

  await view('slices');
  await caption('Vertical slices with rules, ✅ / ❌ examples and published story keys');
  await shot(2400);
  await page.mouse.wheel(0, 500);
  await wait(400);
  await shot(1200);
  await page.locator('section.view[data-view="slices"] .ref').first().click();
  await wait(500);
  await caption('Any ID opens everything that references it');
  await shot(2200);
  await page.click('#dclose');

  await view('questions');
  await caption('Open questions by owner, ready to send to Product');
  await shot(2000);

  await view('glossary');
  await caption('A shared glossary, one section per bounded context');
  await shot(2000);

  await view('plan');
  await wait(1500);
  await caption('A self-contained technical plan, reviewed section by section');
  await shot(2400);
  await page.mouse.wheel(0, 900);
  await wait(500);
  await shot(1200);
  await page.mouse.wheel(0, 900);
  await wait(500);
  await shot(1200);

  await view('workflow');
  await page.evaluate(() => [...document.querySelectorAll('#workflow *')].find((el) => /^Deliver/.test(el.textContent.trim()) && el.children.length === 0)?.scrollIntoView({ block: 'start' }));
  await page.mouse.wheel(0, -80);
  await caption('Then hand off: stories in Jira or markdown, or OpenSpec changes');
  await shot(2600);

  await view('log');
  await caption('Every decision and agent run is logged, with its token count');
  await shot(2400);

  await terminal(['> /stormroom:plan monthly-fee-invoicing', '  tech-plan.md · READY · 29 slice briefs · 8 decisions', '', '> /stormroom:publish monthly-fee-invoicing markdown invoicing-v0', '  3 stories created, linked by dependency', '', '# github.com/Flovln/stormroom']);
  await shot(4000);

  await context.close();
  await browser.close();
  const video = fs.readdirSync(OUT).find((f) => f.endsWith('.webm'));
  fs.renameSync(path.join(OUT, video), path.join(OUT, 'demo.webm'));

  const target = path.join(ROOT, 'docs/media/demo.webp');
  fs.mkdirSync(path.dirname(target), { recursive: true });
  execFileSync('img2webp', ['-loop', '0', '-lossy', '-q', '60', '-m', '6', ...frames.flatMap(([f, ms]) => ['-d', String(ms), f]), '-o', target], { stdio: 'ignore' });
  const total = frames.reduce((s, [, ms]) => s + ms, 0);
  console.log(`docs/media/demo.webp: ${frames.length} frames, ${(total / 1000).toFixed(1)} s, ${(fs.statSync(target).size / 1e6).toFixed(1)} MB`);
  console.log(`.demo/demo.webm: ${(fs.statSync(path.join(OUT, 'demo.webm')).size / 1e6).toFixed(1)} MB`);
} finally {
  server.kill();
  fs.rmSync(project, { recursive: true, force: true });
}
