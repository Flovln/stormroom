import { $, answered, api, clearDraft, current, esc, gate, loadDraft, optionsOf, parseHash, saveDraft, state } from './core.js';
import { fileCache, loadPreview } from './doc.js';
import { lastPlan, updatePlanReview } from './plan.js';
import { planKey } from './layout.js';
import { renderNavSession, renderSession, sendMessage } from './session.js';
import { renderWorkflow } from './workflow.js';
import { boardTitle, rich } from './overview.js';
import { buildIndex, closeRef, copyText, drawer, slackText } from './drawer.js';
import { viewerKey } from './viewer.js';
import { closePop, pop } from './comments.js';
import { backStack, goBack } from './back.js';
import { renderBoard } from './refresh.js';

export async function loadFeatures() {
  const features = await api('/api/features');
  $('#feature').innerHTML = features
    .map((f) => `<option value="${esc(f.slug)}"${f.openGate ? ` title="Gate ${esc(f.openGate)} open"` : ''}>${f.openGate ? '● ' : ''}${esc(f.slug)}</option>`)
    .join('');
  return features;
}

export async function select(slug) {
  const previousGate = state.slug === slug ? gate()?.gate : undefined;
  state.slug = slug;
  if (parseHash().slug !== slug || !parseHash().view) history.replaceState(null, '', `#${slug}/${state.view || 'overview'}`);
  $('#feature').value = slug;
  state.data = await api(`/api/features/${encodeURIComponent(slug)}`);
  fileCache.clear();
  state.refs = buildIndex(state.data.board || '', state.data.log || '');
  if (gate()?.gate !== previousGate) {
    const draft = gate() && loadDraft();
    state.answers = draft?.answers || {};
    state.idx = Math.min(draft?.idx || 0, (gate()?.questions.length || 1) - 1);
    if (gate()) state.sent = null;
  }
  render();
  renderSession();
  renderWorkflow();
  renderBoard();
}

export function setProgress() {
  const qs = gate()?.questions || [];
  const done = qs.filter((q) => answered(q)).length;
  $('#bar').style.width = qs.length ? `${(100 * done) / qs.length}%` : '0';
  $('#progressText').textContent = qs.length ? `${done}/${qs.length}` : '';
  const submit = $('#submit');
  if (submit) submit.disabled = done !== qs.length;
  document.querySelectorAll('.dot').forEach((d, i) => d.classList.toggle('done', answered(qs[i])));
  renderNavSession();
  if (typeof updatePlanReview === 'function' && lastPlan) updatePlanReview();
}

export function render() {
  const el = $('#gate');
  const g = gate();
  $('#badge').textContent = g ? `Gate ${g.gate} · ${g.title || g.step}` : '';
  if (state.data.gateError) {
    el.innerHTML = `<div class="panel"><h2>Gate file unreadable</h2><p class="error">${esc(state.data.gateError)}</p>
      <p>Answer in the terminal instead: type <code>ask</code>.</p></div>`;
    return setProgress();
  }
  $('#gatebar').hidden = !g;
  if (!g) {
    el.innerHTML = state.sent ? `<p class="hint">Answers sent: ${esc(state.sent)}</p>` : '';
    return setProgress();
  }
  const q = current();
  const a = state.answers[q.id] || {};
  const opts = optionsOf(q);
  const otherIdx = opts.length;
  const showText = q.type === 'text' || (opts.length && a.choice === otherIdx) || a.noteOpen;
  const textValue = q.type === 'text' || a.choice === otherIdx ? a.value || '' : a.note || '';
  const placeholder = q.type === 'text' || a.choice === otherIdx ? 'Your answer… (Tab completes a glossary term)'
    : (q.noteRequired || []).includes(a.choice) ? 'What should change? (required)' : 'Note (optional)';
  const starters = q.type === 'text' ? q.starters || [] : [];

  const recs = g.questions.filter((x) => !/^F\d+$/.test(x.id) && x.recommended !== null && x.recommended !== undefined && !answered(x));
  const finds = g.questions.filter((x) => /^F\d+$/.test(x.id) && !answered(x));
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const bulk = recs.length || finds.length || g.step === 'product' ? `<div class="bulk">
      ${recs.length ? `<button data-act="acceptRecs">Accept ${plural(recs.length, 'recommendation')}</button>` : ''}
      ${finds.length ? `<button data-act="acceptFindings">Accept ${plural(finds.length, 'finding')}</button>` : ''}
      ${g.step === 'product' ? '<button data-act="copyGate">Copy for Slack / email</button>' : ''}</div>` : '';
  el.innerHTML = `
    ${bulk}
    ${g.summary?.length || g.stats ? `<div class="panel summary"><strong>What changed</strong>
      ${g.summary?.length ? `<ul>${g.summary.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>` : ''}
      ${g.stats ? `<div class="stats">${Object.entries(g.stats).map(([k, v]) => `<span class="chip">${esc(k)}: ${esc(v)}</span>`).join('')}</div>` : ''}
    </div>` : ''}
    <article class="card ${esc(q.kind)}">
      <div class="meta">
        <span class="id">${esc(q.id)}</span>
        <span class="tag ${esc(q.kind)}">${esc(q.kind || 'question')}</span>
        ${q.owner ? `<span class="tag">owner: ${esc(q.owner)}</span>` : ''}
        ${q.blocks?.length ? `<span class="tag">blocks ${esc(q.blocks.join(', '))}</span>` : ''}
        <span class="count">${state.idx + 1} / ${g.questions.length}</span>
      </div>
      <h2>${rich(q.text)}</h2>
      ${q.context ? `<p class="context">${rich(q.context)}</p>` : ''}
      ${opts.length ? `<div class="opts">
        ${(q.noteRequired ? opts : [...opts, 'Other…']).map((o, i) => `<button class="opt ${a.status === 'answered' && a.choice === i ? 'on' : ''}" data-choice="${i}">
          <kbd>${i + 1}</kbd><span>${esc(o)}</span>${q.recommended === i ? '<span class="rec">recommended · ↵</span>' : ''}</button>`).join('')}
      </div>` : ''}
      ${q.type === 'text' && q.recommended ? `<div class="opts"><button class="opt" data-act="useRec">
        <kbd>↵</kbd><span>${esc(q.recommended)}</span><span class="rec">recommended</span></button></div>` : ''}
      ${showText ? `<textarea id="text" placeholder="${placeholder}">${esc(textValue)}</textarea>
        <div class="helpers" id="helpers">${starters.map((s) => `<button data-starter="${esc(s)}">${esc(s)}…</button>`).join('')}</div>` : ''}
      <div class="actions">
        <button data-act="product" class="${a.status === 'product' ? 'on' : ''}"><kbd>P</kbd> Ask Product</button>
        <button data-act="skip" class="${a.status === 'skipped' ? 'on' : ''}"><kbd>S</kbd> Skip</button>
        ${opts.length ? `<button data-act="note" class="${a.noteOpen ? 'on' : ''}"><kbd>T</kbd> Add note</button>` : ''}
      </div>
      ${q.preview?.file ? `<details class="preview" open><summary>Preview · ${esc(q.preview.file)}${q.preview.section ? ` · ${esc(q.preview.section)}` : ''}</summary>
        <div class="pv" id="pv">Loading…</div></details>` : ''}
    </article>
    <nav class="dots">${g.questions.map((x, i) => `<button class="dot ${i === state.idx ? 'cur' : ''}" data-go="${i}" title="${esc(x.id)}" aria-label="${esc(x.id)}"></button>`).join('')}</nav>
    <div class="footer">
      <button data-act="prev">← Prev</button>
      <button data-act="next">Next →</button>
      <button id="submit" data-act="submit">Send answers <kbd>⌘↵</kbd></button>
    </div>
    <p class="hint"><kbd>1</kbd>–<kbd>9</kbd> choose · <kbd>↵</kbd> recommendation · <kbd>P</kbd> Product · <kbd>S</kbd> skip · <kbd>T</kbd> note · <kbd>←</kbd><kbd>→</kbd> move · <kbd>Esc</kbd> leave text</p>`;
  setProgress();
  if (q.preview?.file) loadPreview(q);
  const text = $('#text');
  if (text && state.focusText) {
    text.focus();
    text.setSelectionRange(text.value.length, text.value.length);
  }
  state.focusText = false;
}

export function update(patch) {
  const q = current();
  state.answers[q.id] = { ...(state.answers[q.id] || {}), ...patch };
  saveDraft();
}

export function advance() {
  const qs = gate().questions;
  for (let step = 1; step <= qs.length; step++) {
    const i = (state.idx + step) % qs.length;
    if (!answered(qs[i])) {
      state.idx = i;
      saveDraft();
      return render();
    }
  }
  render();
  $('#submit')?.focus();
}

export function choose(i) {
  const q = current();
  const opts = optionsOf(q);
  if (!opts.length || i > opts.length) return;
  if (i === opts.length) {
    const prev = state.answers[q.id];
    update({ status: 'answered', choice: i, value: prev?.choice === i ? prev.value : '' });
    state.focusText = true;
    return render();
  }
  update({ status: 'answered', choice: i, value: opts[i] });
  if ((q.noteRequired || []).includes(i)) {
    update({ noteOpen: true });
    state.focusText = true;
    return render();
  }
  if (state.answers[q.id].noteOpen) return render();
  setTimeout(advance, 120);
  render();
}

export function insertAtCursor(text, replaceWord = false) {
  const ta = $('#text');
  if (!ta) return;
  let start = ta.selectionStart;
  if (replaceWord) start -= (ta.value.slice(0, start).match(/[\p{L}\p{N}-]*$/u) || [''])[0].length;
  ta.value = ta.value.slice(0, start) + text + ta.value.slice(ta.selectionEnd);
  ta.selectionStart = ta.selectionEnd = start + text.length;
  ta.focus();
  ta.dispatchEvent(new Event('input'));
}

export function suggestTerms(ta) {
  const word = (ta.value.slice(0, ta.selectionStart).match(/[\p{L}\p{N}-]{2,}$/u) || [''])[0].toLowerCase();
  const terms = word ? state.data.glossary.filter((t) => t.toLowerCase().startsWith(word) && t.toLowerCase() !== word).slice(0, 5) : [];
  const box = $('#helpers');
  box.querySelectorAll('.term').forEach((b) => b.remove());
  box.insertAdjacentHTML('beforeend', terms.map((t) => `<button class="term" data-term="${esc(t)}">${esc(t)}</button>`).join(''));
}

export async function submit() {
  const g = gate();
  if (!g.questions.every((q) => answered(q))) return;
  const answers = g.questions.map((q) => {
    const a = state.answers[q.id];
    return { id: q.id, status: a.status, value: a.status === 'answered' ? a.value.trim() : undefined,
      choice: a.status === 'answered' ? a.choice : undefined, note: a.note?.trim() || undefined };
  });
  try {
    const r = await api(`/api/features/${encodeURIComponent(state.slug)}/answers`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ gate: g.gate, answers }) });
    clearDraft();
    const range = r.decisions.length > 1 ? ` (${r.decisions[0]}–${r.decisions.at(-1)})` : r.decisions.length ? ` (${r.decisions[0]})` : '';
    state.sent = `${r.decisions.length} decisions${range}, ${r.product} for Product, ${r.skipped} skipped.${r.warning ? ` Warning: ${r.warning}.` : ''}`;
    await select(state.slug);
    loadFeatures().then(() => ($('#feature').value = state.slug));
  } catch (e) {
    alert(`Not sent: ${e.message}`);
  }
}

export function act(name) {
  const q = current();
  if (!q) return;
  const a = state.answers[q.id] || {};
  if (name === 'product') { update({ status: a.status === 'product' ? undefined : 'product' }); return a.status === 'product' ? render() : advance(); }
  if (name === 'skip') { update({ status: a.status === 'skipped' ? undefined : 'skipped' }); return a.status === 'skipped' ? render() : advance(); }
  if (name === 'note') { update({ noteOpen: !a.noteOpen }); state.focusText = !a.noteOpen; return render(); }
  if (name === 'useRec') { update({ status: 'answered', value: q.recommended }); return advance(); }
  if (name === 'prev' || name === 'next') {
    const n = gate().questions.length;
    state.idx = (state.idx + (name === 'next' ? 1 : n - 1)) % n;
    saveDraft();
    return render();
  }
  if (name === 'submit') return submit();
  if (name === 'acceptRecs' || name === 'acceptFindings') {
    for (const x of gate().questions) {
      if (answered(x)) continue;
      const finding = /^F\d+$/.test(x.id);
      if (name === 'acceptFindings' && finding) {
        const opts = optionsOf(x);
        const i = Math.max(0, opts.findIndex((o) => /^accept/i.test(o)));
        state.answers[x.id] = { status: 'answered', choice: i, value: opts[i] };
      } else if (name === 'acceptRecs' && !finding && x.recommended !== null && x.recommended !== undefined) {
        state.answers[x.id] = x.type === 'text'
          ? { status: 'answered', value: x.recommended }
          : { status: 'answered', choice: x.recommended, value: optionsOf(x)[x.recommended] };
      }
    }
    const next = gate().questions.findIndex((x) => !answered(x));
    if (next >= 0) state.idx = next;
    saveDraft();
    return render();
  }
  if (name === 'copyGate') {
    const g = gate();
    return copyText(slackText(`${boardTitle()}: questions for Product`, g.questions.map((x) => ({
      id: x.id, text: x.text, context: x.context, options: optionsOf(x), blocks: x.blocks || [] }))));
  }
}

// Listeners and timers, started by main.js once every module is loaded.
export function init() {
  $('#gate').addEventListener('click', (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.dataset.choice !== undefined) return choose(Number(t.dataset.choice));
    if (t.dataset.go !== undefined) { state.idx = Number(t.dataset.go); saveDraft(); return render(); }
    if (t.dataset.starter !== undefined) return insertAtCursor(`${t.dataset.starter} `);
    if (t.dataset.term !== undefined) return insertAtCursor(t.dataset.term, true);
    act(t.dataset.act);
  });

  $('#gate').addEventListener('input', (e) => {
    if (e.target.id !== 'text') return;
    const q = current();
    const a = state.answers[q.id] || {};
    const value = e.target.value;
    if (q.type === 'text') update({ status: value.trim() ? 'answered' : undefined, value });
    else if (a.choice === optionsOf(q).length) update({ value });
    else update({ note: value });
    suggestTerms(e.target);
    setProgress();
  });

  document.addEventListener('keydown', (e) => {
    if ($('#viewer').classList.contains('on')) return viewerKey(e);
    if (pop && e.key === 'Escape') { e.preventDefault(); return closePop(); }
    if (e.key === 'Backspace' && backStack.length && !e.target.closest('input, textarea, select, [contenteditable]')) { e.preventDefault(); return goBack(); }
    if ($('#drawer').classList.contains('on') && e.key === 'Escape') return closeRef();
    if (e.target.id === 'compose') {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); sendMessage(); }
      return;
    }
    if (state.view === 'plan') return planKey(e);
    if (state.view !== 'gate' || !gate()) return;
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); return submit(); }
    if (e.target.id === 'text') {
      if (e.key === 'Escape') e.target.blur();
      if (e.key === 'Tab') {
        const term = $('#helpers .term');
        if (term) { e.preventDefault(); insertAtCursor(term.dataset.term, true); }
      }
      return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey || e.target.tagName === 'SELECT') return;
    const q = current();
    if (/^[1-9]$/.test(e.key)) return choose(Number(e.key) - 1);
    const key = e.key.toLowerCase();
    if (e.key === 'Enter' && q.recommended !== undefined && q.recommended !== null) {
      e.preventDefault();
      return q.type === 'text' ? act('useRec') : choose(q.recommended);
    }
    if (key === 'p') return act('product');
    if (key === 's') return act('skip');
    if (key === 't') {
      e.preventDefault();
      if (q.type === 'text' || state.answers[q.id]?.choice === optionsOf(q).length) { $('#text')?.focus(); return; }
      return act('note');
    }
    if (e.key === 'ArrowRight') return act('next');
    if (e.key === 'ArrowLeft') return act('prev');
  });

  $('#feature').addEventListener('change', (e) => select(e.target.value));

}
