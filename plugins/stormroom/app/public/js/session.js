import { $, answered, api, current, esc, gate, setMeta, showView, state } from './core.js';
import { docToHtml, renderPendingMermaid } from './doc.js';
import { renderWorkflow } from './workflow.js';
import { list } from './overview.js';
import { copyText } from './drawer.js';

export const ago = (iso) => {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  return s < 60 ? 'just now' : s < 3600 ? `${Math.round(s / 60)} min ago` : s < 86400 ? `${Math.round(s / 3600)} h ago`
    : s < 7 * 86400 ? `${Math.round(s / 86400)} d ago` : new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
};
export function sessionView() {
  const sess = state.data?.session || {};
  const st = sess.status;
  const g = gate();
  const unanswered = g ? g.questions.filter((q) => !answered(q)).length : 0;
  if (g && unanswered) return { cls: 'turn', label: 'Your turn', nav: `${g.questions.length - unanswered}/${g.questions.length}` };
  if (st?.state === 'working') return { cls: 'working', label: 'Working', nav: 'Working' };
  if (st?.state === 'paused') return { cls: 'paused', label: 'Paused', nav: 'Paused' };
  if (g && sess.listening) return { cls: 'working', label: 'Answers ready to send', nav: 'Send' };
  if (sess.listening) return { cls: 'idle', label: 'Done · listening', nav: 'Listening' };
  if (st) return { cls: 'offline', label: 'Done · not listening', nav: 'Done' };
  return { cls: 'offline', label: 'No activity yet', nav: '' };
}
const FAVICON = { turn: '#e8424f', working: '#2f6fde', idle: '#1e8a4c', paused: '#b7791f', offline: '#8a8a92' };
const notifyOn = () => { try { return localStorage.getItem('es:notify') === '1' && Notification.permission === 'granted'; } catch { return false; } };
let lastTurn = null;
export function renderNavSession() {
  const v = sessionView();
  const sess = state.data?.session || {};
  setMeta('navGate', v.nav, v.cls === 'turn' ? 'hot' : '');
  const conn = $('#conn');
  const text = v.cls === 'offline' ? 'Not connected' : v.cls === 'idle' ? 'Listening' : v.label === 'Answers ready to send' ? 'Ready to send' : v.label;
  conn.className = `conn ${v.cls}`;
  conn.innerHTML = `${v.cls === 'working' ? '<span class="spin"></span>' : '<i></i>'}<span id="connText">${esc(text)}</span>`;
  conn.title = v.cls === 'offline' || !sess.listening ? `No Claude Code session is listening. Click to copy ${resumeCmd()}, then run it in Claude Code.` : 'Open the session';
  updateTitle(v);
  const turnKey = `${state.slug}:${v.cls}`;
  if (lastTurn && lastTurn !== turnKey && lastTurn.startsWith(`${state.slug}:`) && v.cls === 'turn' && document.hidden && notifyOn()) {
    const n = new Notification('Stormroom: your turn', { body: gate() ? `Gate ${gate().gate} · ${gate().title || gate().step}` : state.slug, tag: 'es-turn' });
    n.onclick = () => { focus(); showView('gate'); n.close(); };
  }
  lastTurn = turnKey;
}
export function updateTitle(v = sessionView()) {
  const prefix = v.cls === 'turn' ? '● Your turn · ' : v.cls === 'working' ? '◐ ' : '';
  const title = `${prefix}${state.unread ? `(${state.unread}) ` : ''}${state.slug ? `${state.slug} · ` : ''}Stormroom`;
  if (document.title !== title) document.title = title;
  const href = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><circle cx="8" cy="8" r="7" fill="${FAVICON[v.cls]}"/></svg>`)}`;
  if ($('#favicon').getAttribute('href') !== href) $('#favicon').setAttribute('href', href);
}
function renderBell() {
  const b = $('#bell');
  if (!('Notification' in window)) return;
  const on = notifyOn();
  b.hidden = false;
  b.classList.toggle('on', on);
  b.title = on ? 'Desktop notification when it is your turn: on' : 'Notify me when it is my turn';
  b.setAttribute('aria-label', b.title);
  b.setAttribute('aria-pressed', String(on));
}
export const resumeCmd = () => `/stormroom:listen ${state.slug}`;
export function renderSession() {
  const box = $('#sessionCard');
  if (!box || !state.data) return;
  const sess = state.data.session || {};
  const st = sess.status;
  const v = sessionView();
  const key = JSON.stringify([v, st, sess.listening, sess.messageWaiting, !!gate()]);
  if (box.dataset.key !== key) {
    box.dataset.key = key;
    box.innerHTML = `<div class="scard">
      <div class="shead"><span class="sstate ${v.cls}">${v.cls === 'working' ? '<span class="spin"></span>' : ''}${esc(v.label)}</span>
        <h2>${esc(st?.title || 'Claude Code')}</h2>${st?.at ? `<span class="muted small" data-ago="${esc(st.at)}" title="${esc(new Date(st.at).toLocaleString())}">${ago(st.at)}</span>` : ''}</div>
      ${st?.message ? `<div class="smsg doc">${docToHtml(st.message)}</div>` : !st ? '<p class="muted small" style="margin-bottom:0">No session activity yet.</p>' : ''}
      <p class="hint" style="margin-bottom:0">${!sess.listening && st?.state !== 'working' ? `Not connected: run <span class="cmd" data-copycmd="${esc(resumeCmd())}" title="Click to copy">${esc(resumeCmd())}</span> in Claude Code${sess.messageWaiting ? ' (a message is waiting)' : ''}. ` : ''}Questions or instructions for Claude go in <a href="#" data-gochat>Chat</a>.</p></div>`;
    renderPendingMermaid(box);
  } else {
    box.querySelectorAll('[data-ago]').forEach((el) => (el.textContent = ago(el.dataset.ago)));
  }
  renderNavSession();
  renderChat();
}

export const chatSeenKey = () => `es:chatSeen:${state.slug}`;
export function renderChat() {
  const list = $('#chatList');
  if (!list || !state.data) return;
  const sess = state.data.session || {};
  const st = sess.status;
  const chat = (sess.chat || []).slice(-80);
  const key = JSON.stringify(chat);
  if (list.dataset.key !== key) {
    const stick = !list.dataset.key || list.scrollHeight - list.scrollTop - list.clientHeight < 40;
    const keepTop = list.scrollTop;
    list.dataset.key = key;
    list.innerHTML = chat.length
      ? chat.map((c) => `<div class="bubble ${c.role === 'user' ? 'user' : 'assistant'}">${c.role === 'user' ? `<div>${esc(c.text)}</div>` : `<div class="doc">${docToHtml(c.text)}</div>`}<div class="when" title="${esc(new Date(c.at).toLocaleString())}">${c.role === 'user' ? 'You' : 'Claude'} · ${ago(c.at)}</div></div>`).join('')
      : '<p class="muted" style="margin:auto;text-align:center">No messages yet. Ask Claude anything about this feature.</p>';
    list.scrollTop = stick ? list.scrollHeight : keepTop;
    renderPendingMermaid(list);
  }
  const hint = sess.messageWaiting ? 'Waiting for Claude to read your message…'
    : !sess.listening && st?.state !== 'working' ? 'Not connected · messages wait for the next session'
    : st?.state === 'working' ? 'Claude is working; it reads your message when the current step ends · ↵ to send' : '↵ to send · ⇧↵ new line';
  if ($('#chatHint').textContent !== hint) $('#chatHint').textContent = hint;
  $('#chatSend').disabled = !!sess.messageWaiting;
  const lastAt = [...chat].reverse().find((c) => c.role === 'assistant')?.at || '';
  let seen = '';
  try { seen = localStorage.getItem(chatSeenKey()) || ''; } catch {}
  if (state.view === 'chat' && lastAt && lastAt !== seen) { try { localStorage.setItem(chatSeenKey(), lastAt); } catch {} seen = lastAt; }
  const unread = chat.filter((c) => c.role === 'assistant' && c.at > seen).length;
  setMeta('navChat', unread ? `${unread} new` : '', 'accent');
  state.unread = unread;
  updateTitle();
}
export async function sendMessage(text) {
  const t = $('#compose');
  const value = (text ?? t?.value ?? '').trim();
  if (!value) return;
  try {
    await api(`/api/features/${encodeURIComponent(state.slug)}/message`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: value }) });
    if (t && text === undefined) t.value = '';
    await refreshSession();
  } catch (e) {
    alert(`Not sent: ${e.message}`);
  }
}
export async function refreshSession() {
  if (!state.slug) return;
  try {
    const sess = await api(`/api/features/${encodeURIComponent(state.slug)}/session`);
    if (JSON.stringify(sess) === JSON.stringify(state.data.session)) return;
    state.data.session = sess;
    renderSession();
    renderWorkflow();
  } catch {}
}
// Listeners and timers, started by main.js once every module is loaded.
export function init() {
  $('#sessionCard').addEventListener('click', (e) => {
    if (e.target.closest('[data-gochat]')) { e.preventDefault(); return showView('chat'); }
    const b = e.target.closest('.cmd');
    if (b?.dataset.copycmd) copyText(b.dataset.copycmd, null).then(() => { b.textContent = 'Copied ✓'; setTimeout(() => (b.textContent = b.dataset.copycmd), 1400); });
  });
  $('#chatView').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.id === 'chatSend') return sendMessage();
    if (b.dataset.quick) return sendMessage(b.dataset.quick);
  });
  setInterval(() => document.visibilityState === 'visible' && refreshSession(), 4000);
  $('#bell').addEventListener('click', async () => {
    let on = false;
    if (!notifyOn()) on = (await Notification.requestPermission()) === 'granted';
    try { localStorage.setItem('es:notify', on ? '1' : '0'); } catch {}
    renderBell();
  });
  $('#conn').addEventListener('click', () => {
    if (state.data?.session?.listening) return showView('gate');
    copyText(resumeCmd(), null).then(() => { $('#connText').textContent = 'Command copied ✓'; setTimeout(renderNavSession, 1600); });
  });
  renderBell();

}
