import { $, answered, api, esc, state } from './core.js';
import { act } from './gate.js';
import { docToHtml } from './doc.js';
import { updatePlanReview } from './plan.js';
import { refreshSession } from './session.js';
import { list } from './overview.js';

export const commentCount = (num) => (state.data?.comments || []).filter((c) => c.section === num && c.status !== 'applied' && c.status !== 'answered').length;
export let commentForm = null;
export function openCommentForm(section, quote, brief) {
  commentForm = { section, quote: (quote || '').slice(0, 400), brief, kind: 'question', text: '', focus: true };
  renderComments();
  $('.cform textarea')?.closest('.psec')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}
export function renderComments() {
  const all = state.data?.comments || [];
  const active = document.activeElement?.closest?.('.cform') ? document.activeElement : null;
  const caret = active ? [active.selectionStart, active.selectionEnd] : null;
  document.querySelectorAll('.pthreads').forEach((box) => {
    const sec = box.dataset.sec;
    if (!box.querySelector(':scope > .clist')) box.innerHTML = '<div class="clist"></div><div class="chost"></div>';
    const listBox = box.querySelector(':scope > .clist');
    const host = box.querySelector(':scope > .chost');
    const list = all.filter((c) => c.section === sec);
    const listKey = JSON.stringify(list);
    if (listBox.dataset.key !== listKey) {
      listBox.dataset.key = listKey;
      listBox.innerHTML = list.map((c) => `<div class="cmt ${esc(c.kind)}">
        <div class="chead"><strong>${esc(c.id)}</strong><span class="tag ${c.kind === 'change' ? 'business' : 'model'}">${c.kind === 'change' ? 'Change request' : 'Question'}</span>
          ${c.brief ? `<span class="ref ref-s">${esc(c.brief)}</span>` : ''}<span class="cstat ${esc(c.status)}">${esc(c.status)}</span><span class="grow"></span>
          ${c.status === 'draft' ? `<button data-cact="delete" data-id="${esc(c.id)}">Delete</button>` : ''}</div>
        ${c.quote ? `<blockquote>${esc(c.quote)}</blockquote>` : ''}<div>${esc(c.text)}</div>
        ${c.reply ? `<div class="creply doc">${docToHtml(c.reply)}</div>` : ''}</div>`).join('');
    }
    const f = commentForm?.section === sec ? commentForm : null;
    const formKey = f ? `${f.kind}|${f.brief || ''}|${f.quote}` : '';
    if (host.dataset.key !== formKey) {
      host.dataset.key = formKey;
      host.innerHTML = f ? `<div class="cform">
        ${f.quote ? `<blockquote style="margin:0;padding-left:8px;border-left:3px solid var(--line);color:var(--muted)">${esc(f.quote)}</blockquote>` : ''}
        <div class="row"><span class="seg">${[['question', 'Question'], ['change', 'Change request']].map(([k, l]) => `<button data-ckind="${k}" class="${f.kind === k ? 'on' : ''}">${l}</button>`).join('')}</span>
          ${f.brief ? `<span class="ref ref-s">${esc(f.brief)}</span>` : ''}</div>
        <textarea data-cform placeholder="${f.kind === 'change' ? 'What should change?' : 'What do you want to know?'} (⌘↵ to save)"></textarea>
        <div class="row"><span class="muted small">Saved as a draft; send all drafts together from the footer.</span><span class="grow"></span>
          <button data-cact="cancel">Cancel</button><button class="primary" data-cact="save">Save comment</button></div></div>` : '';
      const ta = host.querySelector('textarea');
      if (ta) {
        ta.value = f.text || '';
        if (active || f.focus) {
          ta.focus();
          const [a, b] = caret || [ta.value.length, ta.value.length];
          ta.setSelectionRange(a, b);
          f.focus = false;
        }
      }
    }
  });
  document.querySelectorAll('#planToc a[data-goto]').forEach((a) => {
    const n = commentCount(a.dataset.goto);
    const cc = a.querySelector('.cc');
    if (n && !cc) a.insertAdjacentHTML('beforeend', `<span class="cc">💬${n}</span>`);
    else if (cc) { if (n) cc.textContent = `💬${n}`; else cc.remove(); }
  });
}
export async function commentAction(act, id) {
  const base = `/api/features/${encodeURIComponent(state.slug)}/comments`;
  const post = (url, body) => api(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  try {
    if (act === 'cancel') { commentForm = null; return renderComments(); }
    if (act === 'save') {
      const ta = $('.cform textarea');
      const text = (commentForm?.text ?? ta?.value ?? '').trim();
      if (!text) return ta?.focus();
      const c = await post(base, { section: commentForm.section, brief: commentForm.brief, quote: commentForm.quote, kind: commentForm.kind, text });
      commentForm = null;
      state.data.comments = [...(state.data.comments || []), c];
    }
    if (act === 'delete') {
      await post(`${base}/${id}`, { action: 'delete' });
      state.data.comments = state.data.comments.filter((c) => c.id !== id);
    }
    updatePlanReview();
  } catch (e) { alert(`Not saved: ${e.message}`); }
}
export async function sendPlanComments() {
  if (!state.data?.session?.listening && !confirm(`No Claude Code session is listening.\n\nQueue the comments? Claude handles them when you connect a session with /stormroom:listen ${state.slug}.`)) return;
  try {
    await api(`/api/features/${encodeURIComponent(state.slug)}/comments/send`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    state.data.comments = state.data.comments.map((c) => (c.status === 'draft' ? { ...c, status: 'sent' } : c));
    updatePlanReview();
    refreshSession();
  } catch (e) { alert(`Not sent: ${e.message}`); }
}
export const selBtn = $('#selComment');
export let selTarget = null;
// Listeners and timers, started by main.js once every module is loaded.
export function init() {
  $('#plan').addEventListener('click', (e) => {
    const k = e.target.closest('[data-ckind]');
    if (k && commentForm) {
      commentForm.kind = k.dataset.ckind;
      commentForm.focus = true;
      renderComments();
    }
  });
  $('#plan').addEventListener('input', (e) => {
    if (e.target.matches?.('textarea[data-cform]') && commentForm) commentForm.text = e.target.value;
  });
  $('#plan').addEventListener('keydown', (e) => {
    if (e.target.closest('.cform') && (e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); commentAction('save'); }
  });
  document.addEventListener('mouseup', (e) => {
    if (e.target === selBtn) return;
    setTimeout(() => {
      const sel = getSelection();
      const text = sel && !sel.isCollapsed ? sel.toString().trim() : '';
      const node = sel?.anchorNode?.nodeType === 1 ? sel.anchorNode : sel?.anchorNode?.parentElement;
      const sec = node?.closest?.('.psec .pbody') ? node.closest('.psec') : null;
      if (!text || text.length < 3 || !sec || state.view !== 'plan') { selBtn.style.display = 'none'; return; }
      const r = sel.getRangeAt(0).getBoundingClientRect();
      selTarget = { section: sec.dataset.sec, quote: text, brief: node.closest('.brief')?.dataset.brief || null };
      selBtn.style.display = 'block';
      selBtn.style.left = `${Math.max(8, Math.min(innerWidth - 130, r.right - 50))}px`;
      selBtn.style.top = `${Math.max(8, r.top - 38)}px`;
    }, 0);
  });
  selBtn.addEventListener('click', () => {
    selBtn.style.display = 'none';
    if (selTarget) openCommentForm(selTarget.section, selTarget.quote, selTarget.brief);
    getSelection()?.removeAllRanges();
  });
  addEventListener('scroll', () => (selBtn.style.display = 'none'), { passive: true });

  $('#copyConfluence').addEventListener('click', async (e) => {
    const plan = state.data?.plan || '';
    if (!plan) return;
    const btn = e.currentTarget;
    state.plainMode = true;
    let html;
    try {
      const title = plan.match(/^# (.+)$/m)?.[1] || 'Technical plan';
      html = `<h1>${esc(title)}</h1>${docToHtml(plan.replace(/^# .*\n/, ''))}`;
    } finally { state.plainMode = false; }
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([plan], { type: 'text/plain' }) })]);
    } catch {
      const div = Object.assign(document.createElement('div'), { innerHTML: html });
      div.style.cssText = 'position:fixed;left:-9999px';
      document.body.append(div);
      const range = document.createRange();
      range.selectNodeContents(div);
      getSelection().removeAllRanges();
      getSelection().addRange(range);
      document.execCommand('copy');
      getSelection().removeAllRanges();
      div.remove();
    }
    const n = (plan.match(/```mermaid/g) || []).length;
    btn.textContent = `Copied ✓${n ? ` · now download the ${n} diagram PNG${n === 1 ? '' : 's'} (⬇ PNG on each diagram)` : ''}`;
    setTimeout(() => (btn.textContent = 'Copy for Confluence'), 5000);
  });

}
