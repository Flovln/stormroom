import { scheduleFit } from './layout.js';
import { renderChat } from './session.js';
import { renderWorkflow } from './workflow.js';
import { renderSliceGraph } from './views.js';
import { view } from './viewer.js';
import { closePop } from './comments.js';

export function $(s) { return document.querySelector(s); }
export function esc(s) { return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]); }
export const state = { slug: null, data: null, idx: 0, answers: {}, sent: null, focusText: false , briefChanges: {}, plainMode: false, notesOpen: false };

export const gate = () => state.data?.gate;
// Nav counts stay muted; attn marks the ones that need you (accent, hot or warn).
export function setMeta(id, text, attn = '') {
  const el = $(`#${id}`);
  el.textContent = text;
  el.className = `meta${attn && text ? ` attn ${attn}` : ''}`;
}
export const VIEWS = ['gate', 'chat', 'workflow', 'overview', 'timeline', 'slices', 'questions', 'glossary', 'plan', 'log'];
export function parseHash() {
  const [slug, view] = decodeURIComponent(location.hash.slice(1)).split('/');
  return { slug: slug || null, view: VIEWS.includes(view) ? view : null };
}
export function showView(view, push = true) {
  state.view = VIEWS.includes(view) ? view : 'overview';
  document.querySelectorAll('.view').forEach((el) => el.classList.toggle('on', el.dataset.view === state.view));
  document.querySelectorAll('.navi').forEach((el) => {
    el.classList.toggle('on', el.dataset.view === state.view);
    if (el.dataset.view === state.view) el.setAttribute('aria-current', 'page'); else el.removeAttribute('aria-current');
  });
  document.querySelector('main').classList.toggle('wide', state.view === 'plan');
  if (push && state.slug) history.replaceState(null, '', `#${state.slug}/${state.view}`);
  window.scrollTo(0, 0);
  if (state.view !== 'plan') closePop();
  scheduleFit();
  if (state.view === 'slices') renderSliceGraph();
  if (state.view === 'workflow' && state.data) renderWorkflow();
  if (state.view === 'chat' && state.data) { renderChat(); const l = $('#chatList'); if (l) l.scrollTop = l.scrollHeight; $('#compose')?.focus(); }
}
export const current = () => gate()?.questions[state.idx];
export const optionsOf = (q) => (q.type === 'yesno' ? ['Yes', 'No'] : q.type === 'choice' ? q.options : []);
export const needsNote = (q, a) => a?.status === 'answered' && Array.isArray(q.noteRequired) && q.noteRequired.includes(a.choice) && !a.note?.trim();
export const answered = (q) => isDone(state.answers[q.id]) && !needsNote(q, state.answers[q.id]);
export const isDone = (a) => !!a && (a.status === 'product' || a.status === 'skipped' || (a.status === 'answered' && !!a.value?.trim()));

export const draftKey = () => `es:${state.slug}:${gate()?.gate}`;
export function saveDraft() {
  try { localStorage.setItem(draftKey(), JSON.stringify({ answers: state.answers, idx: state.idx })); } catch {}
}
export function loadDraft() {
  try { return JSON.parse(localStorage.getItem(draftKey())); } catch { return null; }
}
export function clearDraft() {
  try { localStorage.removeItem(draftKey()); } catch {}
}

export async function api(url, options) {
  const res = await fetch(url, options);
  const body = await res.json();
  if (!res.ok) throw new Error(body.error || res.statusText);
  return body;
}
