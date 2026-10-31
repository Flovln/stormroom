import { $, api, esc, gate, showView, state } from './core.js';
import { act } from './gate.js';
import { sectionOf } from './board.js';
import { planTracking } from './doc.js';
import { hashMd, planVersion, review, splitPlan } from './plan.js';
import { refreshSession } from './session.js';
import { parseTable, rich } from './overview.js';
import { copyText } from './drawer.js';

export const wfKey = (k) => `es:wf:${state.slug}:${k}`;
export const wfGet = (k, d = null) => { try { const v = localStorage.getItem(wfKey(k)); return v === null ? d : JSON.parse(v); } catch { return d; } };
export const wfSet = (k, v) => { try { localStorage.setItem(wfKey(k), JSON.stringify(v)); } catch {} };

export function workflowModel() {
  const d = state.data || {};
  const board = d.board || '';
  const plan = d.plan || '';
  const slug = state.slug;
  const g = gate();
  const steps = [...sectionOf(board, 'Status').matchAll(/^\|\s*\d+ [^|]+\|\s*([A-Z ]+?)\s*\|/gm)].map((m) => m[1]);
  const stormDone = steps.length && steps.every((x) => x === 'DONE');
  const qs = parseTable(sectionOf(board, 'Open questions')).filter((r) => r.id);
  const productOpen = qs.filter((r) => !/^(ANSWERED|DEFERRED|CLOSED)/i.test(r.status || '') && !/^me$/i.test(r.owner || '')).length;
  const planStatus = plan.match(/^- \*\*Status:\*\*\s*(\w+)/m)?.[1] || '';
  const planGate = g && g.step === 'plan';
  const tracking = planTracking(plan);
  const briefs = plan ? splitPlan(plan).briefs : [];
  const publishedTo = (name) => briefs.filter((b) => tracking.get(b.id)?.items.some((i) => i.tracker.toLowerCase() === name.toLowerCase())).length;
  const published = briefs.filter((b) => tracking.get(b.id)?.items.length).length;
  const withSpec = briefs.filter((b) => tracking.get(b.id)?.openspec).length;
  const sections = plan ? splitPlan(plan).sections : [];
  let reviewDone = 0;
  try { const r = JSON.parse(localStorage.getItem(`es:review2:${slug}`)) || {}; reviewDone = sections.filter((x) => r[`sec${x.num}`] === hashMd(x.md)).length; } catch {}
  const manual = (k) => (wfGet(`manual:${k}`, false) ? 'done' : 'todo');
  const scenario = wfGet('scenario', 'tag');
  const items = [];
  const add = (group, it) => items.push({ group, ...it });

  add('Discover', { id: 'storm', title: 'Event Storming session', cmd: `/stormroom:storm ${slug}`,
    status: stormDone ? 'done' : g && g.step !== 'plan' && g.step !== 'publish' ? 'turn' : steps.some((x) => x !== 'PENDING') ? 'doing' : 'todo',
    detail: steps.length ? `${steps.filter((x) => x === 'DONE').length}/${steps.length} steps done` : 'Not started', run: !stormDone, link: 'overview' });
  add('Discover', { id: 'product', title: 'Product answers', status: !stormDone ? 'blocked' : productOpen ? 'turn' : 'done',
    detail: productOpen ? `${productOpen} question${productOpen === 1 ? '' : 's'} waiting on Product or Design` : 'No open question for Product', link: 'questions' });
  add('Discover', { id: 'prd', title: 'PRD updated with the session feedback', manual: true, status: manual('prd'), detail: 'Ask Product to fold the decisions that change the PRD back into it' });

  add('Plan', { id: 'plan', title: 'Technical plan', cmd: `/stormroom:plan ${slug}`,
    status: !stormDone ? 'blocked' : planStatus === 'READY' ? 'done' : planGate ? 'turn' : plan ? 'doing' : 'todo',
    detail: plan ? `${planStatus || 'DRAFT'} · v${planVersion()}${planGate ? ' · decisions waiting in the gate' : ''}` : 'Not written yet', run: stormDone && planStatus !== 'READY', link: plan ? 'plan' : null });
  add('Plan', { id: 'review', title: 'Review the plan', status: !plan ? 'blocked' : reviewDone >= sections.length && sections.length ? 'done' : reviewDone ? 'doing' : 'todo',
    detail: plan ? `${reviewDone}/${sections.length} sections reviewed` : 'Needs the plan', link: 'plan' });
  add('Plan', { id: 'spikes', title: 'Run the spikes', manual: true, status: !plan ? 'blocked' : manual('spikes'), detail: 'Time-boxed; fold each result back into the plan as a decision' });
  add('Plan', { id: 'techreview', title: 'Tech review with your tech lead', manual: true, status: !plan ? 'blocked' : manual('techreview'), detail: 'Architecture, security and scale review of plan sections 3 to 7' });

  const ready = planStatus === 'READY';
  if (scenario !== 'local') {
    const plural = (w) => (/[^aeiou]y$/.test(w) ? `${w.slice(0, -1)}ies` : `${w}s`);
    for (const c of state.data?.connectors || []) {
      const n = publishedTo(c.name);
      add('Deliver · Tracker', { id: `publish-${c.id}`, title: `Publish the ${plural(c.itemLabel)} to ${c.name}`, cmdTemplate: `/stormroom:publish ${slug} ${c.id} {REF}`,
        input: { key: 'ref', placeholder: c.placeholder, label: c.containerLabel, connector: c.id },
        status: !ready ? 'blocked' : briefs.length && n === briefs.length ? 'done' : n ? 'doing' : g?.step === 'publish' ? 'turn' : 'todo',
        detail: ready ? `${n}/${briefs.length} ${plural(c.itemLabel)} published` : 'Needs a READY plan', run: ready && n < briefs.length, link: 'slices' });
    }
    add('Deliver · Claude Tag', { id: 'tag', title: 'Implement each story in Claude Tag', manual: true, status: published ? manual('tag') : 'blocked',
      detail: 'Per story: /opsx:propose from the story, then Superpowers or /opsx:apply' });
  }
  if (scenario !== 'tag') {
    add('Deliver · Local', { id: 'openspec', title: 'Seed OpenSpec per slice', status: !ready ? 'blocked' : briefs.length && withSpec === briefs.length ? 'done' : withSpec ? 'doing' : 'todo',
      detail: ready ? `${withSpec}/${briefs.length} slices seeded` : 'Needs a READY plan',
      rows: ready ? briefs.map((b) => ({ id: b.id, title: b.title, done: !!tracking.get(b.id)?.openspec, extra: tracking.get(b.id)?.openspec || '',
        cmd: tracking.get(b.id)?.openspec ? `/stormroom:to-openspec ${slug} ${b.id} check` : `/stormroom:to-openspec ${slug} ${b.id}`,
        label: tracking.get(b.id)?.openspec ? 'Check' : 'Seed' })) : [] });
    add('Deliver · Local', { id: 'implement', title: 'Implement each change', manual: true, status: withSpec ? manual('implement') : 'blocked',
      detail: 'Per change: /opsx:continue <change>, then /opsx:apply <change>' });
  }
  return { items, scenario };
}

export function renderWorkflow() {
  const box = $('#workflow');
  if (!box || !state.data) return;
  const focused = document.activeElement?.closest?.('#workflow input');
  if (focused) return;
  const { items, scenario } = workflowModel();
  const counted = items.filter((x) => x.status !== 'optional');
  const done = counted.filter((x) => x.status === 'done').length;
  const pct = counted.length ? Math.round((100 * done) / counted.length) : 0;
  const next = items.find((x) => x.status === 'turn') || items.find((x) => x.status === 'doing' && x.run) || items.find((x) => x.status === 'todo');
  $('#navWorkflow').textContent = `${done}/${counted.length}`;
  const sess = state.data.session || {};
  const requested = wfGet('requested', null);
  const icon = { done: '✓', doing: '◐', turn: '!', todo: '', blocked: '–' };
  const label = { done: 'Done', doing: 'In progress', turn: 'Your turn', todo: 'To do', blocked: 'Blocked' };
  const runBtn = (it, cmd) => `<button class="run" data-run="${esc(cmd || '')}" data-item="${esc(it.id)}" ${it.input ? `data-template="${esc(it.cmdTemplate)}"` : ''}>${requested?.cmd === cmd ? 'Sent ✓' : 'Run'}</button>`;
  const act = (it) => {
    const parts = [];
    if (it.link) parts.push(`<button data-go="${esc(it.link)}">Open</button>`);
    if (it.manual && it.status !== 'blocked') parts.push(`<button data-manual="${esc(it.id)}">${it.status === 'done' ? 'Undo' : 'Mark done'}</button>`);
    if (it.input && it.run) parts.push(`<input data-input="${esc(it.id)}" data-connector="${esc(it.input.connector || '')}" placeholder="${esc(it.input.placeholder)}" value="${esc(wfGet(`input:${it.id}`, ''))}">`, runBtn(it, ''));
    else if (it.run && it.cmd) parts.push(runBtn(it, it.cmd));
    return parts.join('');
  };
  const groups = [...new Set(items.map((x) => x.group))];
  box.innerHTML = `
    <div class="wf-top">
      <div class="ring" style="--p:${pct}">${pct}%</div>
      <div><strong>${done}/${counted.length}</strong> steps done<div class="muted small">Delivery path:
        <span class="seg" id="wfScenario">${[['tag', 'Claude Tag'], ['local', 'Local'], ['both', 'Both']].map(([k, l]) => `<button data-scenario="${k}" class="${scenario === k ? 'on' : ''}">${l}</button>`).join('')}</span></div></div>
      ${next ? `<div class="wf-next"><div><div class="lbl">Next</div><strong>${esc(next.title)}</strong><div class="muted small">${rich(next.detail || '')}</div></div><span class="grow" style="flex:1"></span>${act(next)}</div>` : '<div class="wf-next"><strong class="celebrate">✓ Everything is done</strong></div>'}
    </div>
    ${!sess.listening ? `<p class="wf-note hint">No Claude Code session is listening, so Run requests wait. Connect one: start Claude Code and run
      <span class="cmd" data-copycmd="/stormroom:listen ${esc(state.slug)}">/stormroom:listen ${esc(state.slug)}</span></p>` : '<p class="wf-note hint">Connected: Run sends the command to your Claude Code session.</p>'}
    ${groups.map((grp) => `<div class="wf-group"><h3>${esc(grp)}</h3>${items.filter((x) => x.group === grp).map((it) => `
      <div class="wf-item ${it.status} ${next === it ? 'next' : ''}">
        <span class="wf-ico" title="${label[it.status]}">${icon[it.status]}</span>
        <div><div class="wf-title">${esc(it.title)} <span class="muted small">· ${label[it.status]}</span></div>
          ${it.detail ? `<div class="wf-detail">${rich(it.detail)}</div>` : ''}
          ${it.cmd ? `<span class="wf-cmd">${esc(it.cmd)}</span>` : it.cmdTemplate ? `<span class="wf-cmd">${esc(it.cmdTemplate.replace('{REF}', `<${it.input?.label || 'reference'}>`))}</span>` : ''}</div>
        <div class="wf-act">${act(it)}</div>
        ${it.rows?.length ? `<div class="wf-sub">${it.rows.map((r) => `<div class="wf-row"><span class="ref ref-s">${esc(r.id)}</span><span class="grow">${esc(r.title.slice(0, 70))}${r.title.length > 70 ? '…' : ''}${r.extra ? ` <span class="muted small">· ${esc(r.extra)}</span>` : ''}</span>
          <span class="muted small">${r.done ? '✓ seeded' : 'to do'}</span><button class="${r.done ? '' : 'run'}" data-run="${esc(r.cmd)}" data-item="openspec">${requested?.cmd === r.cmd ? 'Sent ✓' : r.label}</button></div>`).join('')}</div>` : ''}
      </div>`).join('')}</div>`).join('')}`;
}

// The container key a key or link names, by the connector's own patterns (the server's ref command
// does the same); null for text that names none, such as a bare Jira board link.
export function parseRef(connector, text) {
  const raw = String(text || '').trim();
  for (const p of connector?.refPatterns || []) {
    const m = new RegExp(p, 'i').exec(raw);
    if (m?.groups?.key) return connector.uppercase ? m.groups.key.toUpperCase() : m.groups.key;
  }
  return null;
}

export async function runCommand(cmd) {
  if (!cmd) return;
  const sess = state.data?.session || {};
  if (!sess.listening && !confirm(`No Claude Code session is listening.\n\nQueue "${cmd}"? It runs when you connect one with /stormroom:listen ${state.slug}.`)) return;
  try {
    await api(`/api/features/${encodeURIComponent(state.slug)}/message`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: `run: ${cmd}` }) });
    wfSet('requested', { cmd, at: new Date().toISOString() });
    await refreshSession();
    renderWorkflow();
  } catch (e) {
    alert(`Not sent: ${e.message}`);
  }
}

// Listeners and timers, started by main.js once every module is loaded.
export function init() {
  $('#workflow').addEventListener('click', (e) => {
    const b = e.target.closest('button, .cmd');
    if (!b) return;
    if (b.dataset.scenario) { wfSet('scenario', b.dataset.scenario); return renderWorkflow(); }
    if (b.dataset.go) return showView(b.dataset.go);
    if (b.dataset.manual) { wfSet(`manual:${b.dataset.manual}`, !wfGet(`manual:${b.dataset.manual}`, false)); return renderWorkflow(); }
    if (b.dataset.copycmd) return copyText(b.dataset.copycmd, null).then(() => { b.textContent = 'Copied ✓'; });
    if (b.dataset.run !== undefined) {
      let cmd = b.dataset.run;
      if (b.dataset.template) {
        const input = b.parentElement.querySelector('input');
        const v = parseRef(state.data?.connectors?.find((c) => c.id === input?.dataset.connector), input?.value);
        if (!v) { input?.focus(); input && (input.style.borderColor = 'var(--hot)'); return; }
        wfSet(`input:${b.dataset.item}`, v);
        cmd = b.dataset.template.replace('{REF}', v);
      }
      runCommand(cmd);
    }
  });
  $('#workflow').addEventListener('keydown', (e) => {
    if (e.target.matches('input') && e.key === 'Enter') e.target.parentElement.querySelector('button.run')?.click();
  });

}
