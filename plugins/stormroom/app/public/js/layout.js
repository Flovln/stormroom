import { $, state } from './core.js';
import { select } from './gate.js';
import { gotoChange } from './changes.js';
import { planModel, sectionState, setSectionReview } from './plan.js';
import { commentHere, stepComment, toggleCommentsPanel } from './comments.js';
import { renderMermaid } from './mermaid.js';

export async function downloadPng(div) {
  const code = div?.dataset.code;
  if (!code) return;
  try {
    const { svg } = await renderMermaid(`png-${Date.now()}`, `---\nconfig:\n  htmlLabels: false\n  flowchart:\n    htmlLabels: false\n---\n${code}`);
    const holder = Object.assign(document.createElement('div'), { innerHTML: svg });
    const el = holder.querySelector('svg');
    const vb = el.viewBox.baseVal;
    const w = Math.ceil(vb?.width || 1200);
    const h = Math.ceil(vb?.height || 800);
    el.setAttribute('width', w);
    el.setAttribute('height', h);
    el.style.maxWidth = 'none';
    const img = new Image();
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(el))}`;
    await img.decode();
    const canvas = Object.assign(document.createElement('canvas'), { width: w * 2, height: h * 2 });
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
    const slugTitle = (div.dataset.title || 'diagram').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'diagram';
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `${state.slug}-${slugTitle}.png` });
    document.body.append(a);
    a.click();
    a.remove();
    window.__lastPng = { w: canvas.width, h: canvas.height, size: blob.size };
  } catch (err) {
    alert(`PNG export failed: ${err.message || err}`);
  }
}

export let tableMode = 'cards';
export let planFocus = false;
export let fitQueued = false;
export function fitTables() {
  fitQueued = false;
  document.querySelectorAll('.tablewrap').forEach((w) => {
    if (!w.offsetParent) return;
    w.classList.remove('stacked', 'scrolls', 'wrapcells');
    if (w.scrollWidth <= w.clientWidth + 1) return;
    if ((w.querySelector('tr')?.children.length || 0) <= 4) {
      w.classList.add('wrapcells');
      if (w.scrollWidth <= w.clientWidth + 1) return;
      w.classList.remove('wrapcells');
    }
    w.classList.add(tableMode === 'cards' ? 'stacked' : 'scrolls');
  });
}
export function scheduleFit() {
  if (fitQueued) return;
  fitQueued = true;
  requestAnimationFrame(fitTables);
}
export function applyPlanLayout() {
  applyNotes();
  $('.plan-layout')?.classList.toggle('focus', planFocus);
  const btn = $('#planFocus');
  if (btn) btn.textContent = planFocus ? 'Show' : 'Hide';
  document.querySelectorAll('#tableMode button').forEach((b) => b.classList.toggle('on', b.dataset.tmode === tableMode));
  scheduleFit();
}
export function applyNotes() {
  document.querySelectorAll('details.note').forEach((d) => { if (!d.querySelector('.chg-upd, .chg-new, .chg-text')) d.open = state.notesOpen; });
  document.querySelectorAll('#notesMode button').forEach((b) => b.classList.toggle('on', (b.dataset.nmode === 'show') === state.notesOpen));
}
export let spy;
export function planSpy() {
  spy?.disconnect();
  spy = new IntersectionObserver((entries) => {
    const visible = entries.filter((x) => x.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
    if (!visible) return;
    state.planCurrent = visible.target.dataset.sec;
    document.querySelectorAll('#planToc a[data-goto]').forEach((a) => a.classList.toggle('cur', a.dataset.goto === state.planCurrent));
  }, { rootMargin: '0px 0px -65% 0px' });
  document.querySelectorAll('.psec').forEach((el) => spy.observe(el));
}

export function planKey(e) {
  if (e.target.closest('textarea, input, select') || e.metaKey || e.ctrlKey || e.altKey) {
    if (e.key === 'Escape') e.target.blur();
    return;
  }
  const nums = planModel.sections.map((x) => x.num);
  const i = Math.max(0, nums.indexOf(state.planCurrent));
  const key = e.key.toLowerCase();
  if (key === 'j' || key === 'k') {
    const next = nums[Math.min(nums.length - 1, Math.max(0, i + (key === 'j' ? 1 : -1)))];
    $(`#psec-${CSS.escape(next)}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    state.planCurrent = next;
  }
  if (key === 'a' && nums[i]) setSectionReview(nums[i], sectionState(nums[i]).q ? 'approve' : 'toggle');
  if (key === 'r' && nums[i] && sectionState(nums[i]).q) { e.preventDefault(); setSectionReview(nums[i], 'revise'); }
  if (key === 'c' && nums[i]) { e.preventDefault(); commentHere(nums[i]); }
  if (e.key === ']' || e.key === '[') { e.preventDefault(); stepComment(e.key === ']' ? 1 : -1); }
  if (key === 'm') { e.preventDefault(); toggleCommentsPanel(); }
  if (key === 'n') { e.preventDefault(); gotoChange(e.shiftKey ? -1 : 1); }
  if (key === 'o') { e.preventDefault(); $('#planFocus').click(); }
}

// Listeners and timers, started by main.js once every module is loaded.
export function init() {
  try { tableMode = localStorage.getItem('es:tableMode') || 'cards'; planFocus = localStorage.getItem('es:planFocus') === '1'; } catch {}
  document.addEventListener('click', (e) => { if (!e.target.closest('#planMenu')) $('#planMenu').open = false; });
  $('#planFocus').addEventListener('click', () => {
    planFocus = !planFocus;
    try { localStorage.setItem('es:planFocus', planFocus ? '1' : '0'); } catch {}
    applyPlanLayout();
  });
  $('#notesMode').addEventListener('click', (e) => {
    const m = e.target.closest('[data-nmode]')?.dataset.nmode;
    if (!m) return;
    state.notesOpen = m === 'show';
    try { localStorage.setItem('es:state.notesOpen', state.notesOpen ? '1' : '0'); } catch {}
    applyNotes();
    scheduleFit();
  });
  $('#tableMode').addEventListener('click', (e) => {
    const m = e.target.closest('[data-tmode]')?.dataset.tmode;
    if (!m) return;
    tableMode = m;
    try { localStorage.setItem('es:tableMode', m); } catch {}
    applyPlanLayout();
  });
  new ResizeObserver(scheduleFit).observe(document.querySelector('main'));
  document.addEventListener('toggle', scheduleFit, true);

}
