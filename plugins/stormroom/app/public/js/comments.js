import { $, api, esc, showView, state } from './core.js';
import { docToHtml } from './doc.js';
import { folds, planModel, saveFolds, secFoldHash, updatePlanReview } from './plan.js';
import { refreshSession } from './session.js';
import { closeRef, drawer, openRef } from './drawer.js';
import { pushBack } from './back.js';

// Plan comments live on the line they quote: the quoted text is highlighted in place with a pin in the
// section's margin, threads open in a popover next to the line (the page never scrolls on its own), and
// the Comments panel lists them all. Anchors match the quote with its whitespace removed, so a quote
// copied from a selection still matches the DOM; prefix/suffix pick the right one when it repeats.
export const comments = () => state.data?.comments || [];
export const isOpenC = (c) => c.status === 'draft' || c.status === 'sent';
export const commentCount = (num) => comments().filter((c) => c.section === num && c.status !== 'applied' && c.status !== 'answered').length;
const squash = (s) => String(s || '').replace(/\s+/g, '');
const kindLabel = (k) => (k === 'change' ? 'Change request' : 'Question');
const PIN_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>';
let anchors = new Map();
let commentForm = null;
export let pop = null;

function commentRoot(c) {
  const sec = $(`#psec-${CSS.escape(c.section)}`);
  if (!sec) return null;
  return (c.brief && sec.querySelector(`#brief-${CSS.escape(c.brief)} .bbody`)) || sec.querySelector('.pbody');
}
// The text anchors are matched against: everything but change bars, diagrams and their buttons.
const textNodes = (root) => document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
  acceptNode: (n) => (n.parentElement.closest('.chgbar, svg, .expand, button') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
function textIndex(root) {
  const walker = textNodes(root);
  let text = '';
  const map = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const v = n.nodeValue;
    for (let i = 0; i < v.length; i++) if (!/\s/.test(v[i])) { text += v[i]; map.push([n, i]); }
  }
  return { text, map };
}
function findRange(c, cache) {
  const root = commentRoot(c);
  const q = squash(c.quote);
  if (!root || !q) return null;
  if (!cache.has(root)) cache.set(root, textIndex(root));
  const { text, map } = cache.get(root);
  const pre = squash(c.prefix);
  const suf = squash(c.suffix);
  let best = -1;
  let top = -1;
  for (let at = text.indexOf(q); at >= 0; at = text.indexOf(q, at + 1)) {
    const score = (pre && text.slice(Math.max(0, at - pre.length), at) === pre ? 2 : 0) + (suf && text.startsWith(suf, at + q.length) ? 1 : 0);
    if (score > top) { top = score; best = at; }
  }
  if (best < 0) return null;
  const [sn, so] = map[best];
  const [en, eo] = map[best + q.length - 1];
  const r = document.createRange();
  r.setStart(sn, so);
  r.setEnd(en, eo + 1);
  return r;
}
// Text around a range inside its section, saved with the comment to re-find the quote later.
function context(root, range) {
  let before = '';
  let after = '';
  const walker = textNodes(root);
  for (let n = walker.nextNode(); n && after.length < 200; n = walker.nextNode()) {
    const v = n.nodeValue;
    if (n === range.startContainer) before += v.slice(0, range.startOffset);
    if (n === range.endContainer) after += v.slice(range.endOffset);
    if (n !== range.startContainer && n !== range.endContainer) {
      const at = range.comparePoint(n, 0);
      if (at < 0) before = (before + v).slice(-200);
      else if (at > 0) after += v;
    }
  }
  const tidy = (s) => s.replace(/\s+/g, ' ');
  return { prefix: tidy(before).slice(-40), suffix: tidy(after).trimStart().slice(0, 40) };
}
const lineRect = (range) => [...range.getClientRects()].find((r) => r.height > 0) || null;
// Where a comment shows: its first highlighted line, else the closed brief or the section header.
function anchorRect(c) {
  const r = anchors.get(c.id)?.range;
  const line = r && lineRect(r);
  if (line) return line;
  const sec = $(`#psec-${CSS.escape(c.section)}`);
  const brief = c.brief && sec?.querySelector(`#brief-${CSS.escape(c.brief)}`);
  return (brief && !brief.open ? brief.querySelector('summary') : sec?.querySelector('.phead'))?.getBoundingClientRect() || null;
}
export function orderedComments() {
  const order = planModel.sections.map((x) => x.num);
  return comments().slice().sort((a, b) => {
    const s = order.indexOf(a.section) - order.indexOf(b.section);
    if (s) return s;
    const ra = anchors.get(a.id)?.range;
    const rb = anchors.get(b.id)?.range;
    if (ra && rb) return ra.compareBoundaryPoints(Range.START_TO_START, rb);
    return ra ? 1 : rb ? -1 : 0;
  });
}

function setHighlight(name, ranges) {
  if (window.CSS?.highlights) CSS.highlights.set(name, new Highlight(...ranges.filter(Boolean)));
}
let anchorQueued = false;
function scheduleAnchors() {
  if (anchorQueued) return;
  anchorQueued = true;
  requestAnimationFrame(renderAnchors);
}
function renderAnchors() {
  anchorQueued = false;
  const cache = new Map();
  anchors = new Map(comments().map((c) => [c.id, { range: findRange(c, cache) }]));
  setHighlight('cmt', comments().filter(isOpenC).map((c) => anchors.get(c.id).range));
  setHighlight('cmt-done', comments().filter((c) => !isOpenC(c)).map((c) => anchors.get(c.id).range));
  document.querySelectorAll('#plan .cpins').forEach((el) => el.remove());
  if (state.view !== 'plan') return;
  for (const art of document.querySelectorAll('#plan .psec:not(.collapsed)')) {
    const mine = comments().filter((c) => c.section === art.dataset.sec && (isOpenC(c) || anchors.get(c.id).range));
    if (!mine.length) continue;
    const base = art.getBoundingClientRect().top;
    const pins = [];
    for (const c of mine) {
      const r = anchorRect(c);
      if (!r) continue;
      const y = Math.round(r.top - base + r.height / 2 - 11);
      const near = pins.find((p) => Math.abs(p.y - y) < 24);
      if (near) near.list.push(c); else pins.push({ y, list: [c] });
    }
    art.insertAdjacentHTML('beforeend', `<div class="cpins">${pins.map(({ y, list }) => {
      const open = list.filter(isOpenC);
      const cls = [open.length ? 'open' : 'done', open.some((c) => c.kind === 'change') ? 'change' : '', list.every((c) => !anchors.get(c.id).range) ? 'orphan' : ''].join(' ');
      const label = `${list.length} comment${list.length === 1 ? '' : 's'}: ${list.map((c) => c.id).join(', ')}`;
      return `<button class="cpin ${cls}" data-cids="${esc(list.map((c) => c.id).join(' '))}" style="top:${y}px" title="${esc(label)}" aria-label="${esc(label)}">${PIN_ICON}${list.length > 1 ? `<span>${list.length}</span>` : ''}</button>`;
    }).join('')}</div>`);
  }
  if (pop?.mode === 'thread') renderPop();
}

export function renderComments() {
  scheduleAnchors();
  const open = comments().filter((c) => c.status !== 'applied' && c.status !== 'answered').length;
  $('#commentsN').textContent = open ? String(open) : '';
  document.querySelectorAll('#planToc a[data-goto]').forEach((a) => {
    const n = commentCount(a.dataset.goto);
    const cc = a.querySelector('.cc');
    if (n && !cc) a.insertAdjacentHTML('beforeend', `<span class="cc" title="Go to the first comment">💬${n}</span>`);
    else if (cc) { if (n) cc.textContent = `💬${n}`; else cc.remove(); }
  });
  if (drawer.stack.at(-1) === COMMENTS && $('#drawer').classList.contains('on')) renderCommentsPanel();
}

// Hovering a highlight or its pin emphasises both; clicking either opens the thread.
let hotKey = '';
function setHot(ids) {
  const key = ids.join(' ');
  if (key === hotKey) return;
  hotKey = key;
  setHighlight('cmt-hot', ids.map((id) => anchors.get(id)?.range));
  document.querySelectorAll('.cpin').forEach((p) => p.classList.toggle('hot', p.dataset.cids.split(' ').some((id) => ids.includes(id))));
  $('#plan').classList.toggle('on-cmt', !!ids.length);
}
function commentAt(x, y) {
  const ids = [];
  for (const [id, a] of anchors) {
    if (a.range && [...a.range.getClientRects()].some((r) => x >= r.left && x <= r.right && y >= r.top - 1 && y <= r.bottom + 1)) ids.push(id);
  }
  return ids;
}
let hoverFrame = 0;

function openThread(ids) {
  const list = orderedComments().filter((c) => ids.includes(c.id));
  if (!list.length) return;
  pop = { mode: 'thread', ids: list.map((c) => c.id) };
  state.cCur = list[0].id;
  renderPop(true);
}
function openCompose(form) {
  commentForm = { kind: 'question', text: '', ...form };
  pop = { mode: 'compose' };
  const draft = { id: '_new', ...commentForm };
  setHighlight('cmt-new', [form.range || findRange(draft, new Map())]);
  renderPop(true);
}
export function closePop() {
  const wasCompose = pop?.mode === 'compose';
  pop = null;
  commentForm = null;
  state.cCur = null;
  setHighlight('cmt-new', []);
  $('#cpop').hidden = true;
  if (wasCompose || document.activeElement?.closest?.('#cpop')) document.activeElement?.blur?.();
}
function placePop(rect, sec) {
  const box = $('#cpop');
  const body = sec?.querySelector('.pbody')?.getBoundingClientRect();
  const w = box.offsetWidth;
  const maxRight = innerWidth - 12 - ($('#drawer').classList.contains('on') ? $('#drawer').offsetWidth : 0);
  const left = Math.max(12, Math.min((body?.right ?? rect.right) - w, maxRight - w));
  const h = box.offsetHeight;
  const below = rect.bottom + 8;
  const top = below + h > innerHeight - 8 && rect.top - h - 8 > 8 ? rect.top - h - 8 : below;
  box.style.left = `${left + scrollX}px`;
  box.style.top = `${top + scrollY}px`;
}
function commentHtml(c) {
  const orphan = !anchors.get(c.id)?.range;
  return `<div class="cmt ${esc(c.kind)}">
    <div class="chead"><strong>${esc(c.id)}</strong><span class="tag ${c.kind === 'change' ? 'business' : 'model'}">${kindLabel(c.kind)}</span>
      ${c.brief ? `<span class="ref ref-s">${esc(c.brief)}</span>` : ''}<span class="cstat ${esc(c.status)}">${esc(c.status)}</span><span class="grow"></span>
      ${c.status === 'draft' ? `<button data-pop="delete" data-id="${esc(c.id)}">Delete</button>` : ''}</div>
    ${c.quote && orphan ? `<div class="small muted">The quoted text has changed since:</div><blockquote>${esc(c.quote)}</blockquote>` : ''}
    <div>${esc(c.text)}</div>
    ${c.reply ? `<div class="creply doc">${docToHtml(c.reply)}</div>` : c.status === 'sent' ? '<div class="small muted">With Claude…</div>' : ''}</div>`;
}
function renderPop(first = false) {
  const box = $('#cpop');
  if (!pop) return;
  if (pop.mode === 'thread') {
    const all = orderedComments();
    const list = pop.ids.map((id) => all.find((c) => c.id === id)).filter(Boolean);
    if (!list.length) return closePop();
    const i = all.findIndex((c) => c.id === list[0].id);
    box.innerHTML = `<div class="pophead"><strong>${list.length === 1 ? 'Comment' : `${list.length} comments`}</strong>
        <span class="muted small">${i + 1} of ${all.length}</span><span class="grow"></span>
        <button data-pop="prev" title="Previous comment ([)" aria-label="Previous comment">‹</button><button data-pop="next" title="Next comment (])" aria-label="Next comment">›</button>
        <button data-pop="close" title="Close (Esc)" aria-label="Close">✕</button></div>
      ${list.map(commentHtml).join('')}`;
    box.hidden = false;
    placePop(anchorRect(list[0]), $(`#psec-${CSS.escape(list[0].section)}`));
    if (first) box.focus({ preventScroll: true });
    return;
  }
  const f = commentForm;
  box.innerHTML = `<div class="pophead"><strong>New comment</strong>${f.brief ? `<span class="ref ref-s">${esc(f.brief)}</span>` : ''}<span class="muted small">§${esc(f.section)}</span>
      <span class="grow"></span><button data-pop="close" title="Close (Esc)" aria-label="Close">✕</button></div>
    ${f.quote ? `<blockquote class="cq">${esc(f.quote)}</blockquote>` : '<p class="muted small" style="margin:0">On the whole section.</p>'}
    <div class="cform">
      <div class="row"><span class="seg">${[['question', 'Question'], ['change', 'Change request']].map(([k, l]) => `<button data-ckind="${k}" class="${f.kind === k ? 'on' : ''}">${l}</button>`).join('')}</span></div>
      <textarea data-cform placeholder="${f.kind === 'change' ? 'What should change?' : 'What do you want to know?'} (⌘↵ to save)"></textarea>
      <div class="row"><span class="muted small">Saved as a draft; send drafts together.</span><span class="grow"></span>
        <button data-pop="cancel">Cancel</button><button class="primary" data-pop="save">Save</button></div></div>`;
  box.hidden = false;
  const ta = box.querySelector('textarea');
  ta.value = f.text;
  placePop(f.rect, $(`#psec-${CSS.escape(f.section)}`));
  ta.focus({ preventScroll: true });
}

export async function commentAction(act, id) {
  const base = `/api/features/${encodeURIComponent(state.slug)}/comments`;
  const post = (url, body) => api(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  try {
    if (act === 'save') {
      const ta = $('#cpop textarea');
      const text = (ta?.value ?? '').trim();
      if (!text) return ta?.focus();
      const { section, brief, quote, prefix, suffix, kind } = commentForm;
      const c = await post(base, { section, brief, quote, prefix, suffix, kind, text });
      closePop();
      state.data.comments = [...comments(), c];
    }
    if (act === 'delete') {
      await post(`${base}/${id}`, { action: 'delete' });
      state.data.comments = comments().filter((c) => c.id !== id);
      if (pop?.mode === 'thread') pop.ids = pop.ids.filter((x) => x !== id);
    }
    updatePlanReview();
  } catch (e) { alert(`Not saved: ${e.message}`); }
}
export async function sendPlanComments() {
  if (!state.data?.session?.listening && !confirm(`No Claude Code session is listening.\n\nQueue the comments? Claude handles them when you connect a session with /stormroom:listen ${state.slug}.`)) return;
  try {
    await api(`/api/features/${encodeURIComponent(state.slug)}/comments/send`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    state.data.comments = comments().map((c) => (c.status === 'draft' ? { ...c, status: 'sent' } : c));
    updatePlanReview();
    refreshSession();
  } catch (e) { alert(`Not sent: ${e.message}`); }
}

// Comment on the paragraph being read (C, or a section's Comment button), not the end of the section.
export function commentHere(num) {
  const art = $(`#psec-${CSS.escape(num)}`);
  if (!art) return;
  const line = innerHeight * 0.3;
  const blocks = [...art.querySelectorAll('.pbody p, .pbody li, .pbody tr, .pbody blockquote, .pbody pre, .pbody h3, .pbody h4, .pbody h5')]
    .filter((el) => !el.querySelector('p, li, tr') && !el.closest('.diagram, .chgbar') && el.getClientRects().length && el.textContent.trim());
  const rects = blocks.map((el) => el.getBoundingClientRect());
  let i = rects.findIndex((r) => r.top <= line && r.bottom >= line);
  if (i < 0) i = rects.findLastIndex((r) => r.bottom > 0 && r.top < innerHeight);
  if (i < 0) return openCompose({ section: num, brief: null, quote: '', rect: art.querySelector('.phead').getBoundingClientRect() });
  const el = blocks[i];
  const t = el.innerText.replace(/\s+/g, ' ').trim();
  const quote = (t.match(/^.{20,160}?[.;:](?=\s|$)/)?.[0] || t.slice(0, 120)).trim();
  const brief = el.closest('.bbody') ? el.closest('.brief').dataset.brief : null;
  const draft = { id: '_new', section: num, brief, quote };
  const range = findRange(draft, new Map());
  const root = commentRoot(draft);
  openCompose({ ...draft, ...(range && root ? context(root, range) : {}), range, rect: (range && lineRect(range)) || rects[i] });
}

export function goToComment(id) {
  const c = comments().find((x) => x.id === id);
  if (!c) return;
  pushBack('comment');
  if (state.view !== 'plan') showView('plan');
  const art = $(`#psec-${CSS.escape(c.section)}`);
  if (art?.classList.contains('collapsed')) { folds[c.section] = { c: false, h: secFoldHash(c.section) }; saveFolds(); updatePlanReview(); }
  const brief = c.brief && $(`#brief-${CSS.escape(c.brief)}`);
  if (brief) brief.open = true;
  renderAnchors();
  const r = anchorRect(c);
  if (r) scrollTo({ top: scrollY + r.top - innerHeight * 0.3, behavior: 'smooth' });
  const range = anchors.get(id)?.range;
  setHighlight('cmt-hot', [range]);
  setTimeout(() => { if (!hotKey) setHighlight('cmt-hot', []); }, 1600);
  openThread([id]);
}
export function stepComment(dir) {
  const list = orderedComments();
  if (!list.length) return;
  let i = list.findIndex((c) => c.id === state.cCur);
  if (i >= 0) i = (i + dir + list.length) % list.length;
  else {
    const line = innerHeight * 0.3;
    const tops = list.map((c) => anchorRect(c)?.top ?? -Infinity);
    i = dir > 0 ? tops.findIndex((t) => t > line + 4) : tops.findLastIndex((t) => t < line - 4);
    if (i < 0) i = dir > 0 ? 0 : list.length - 1;
  }
  goToComment(list[i].id);
}

export const COMMENTS = '#comments';
const CFILTERS = [['all', 'All'], ['open', 'Unanswered'], ['draft', 'Drafts'], ['sent', 'With Claude'], ['answered', 'Answered'], ['applied', 'Applied'], ['declined', 'Declined']];
export function toggleCommentsPanel() {
  if ($('#drawer').classList.contains('on') && drawer.stack.at(-1) === COMMENTS) return closeRef();
  openRef(COMMENTS);
}
export function renderCommentsPanel() {
  const list = orderedComments();
  // Unanswered: drafts and comments still with Claude.
  const matches = (k, c) => k === 'all' || (k === 'open' ? isOpenC(c) : c.status === k);
  const count = (k) => list.filter((c) => matches(k, c)).length;
  const f = state.cfilter && count(state.cfilter) ? state.cfilter : 'all';
  const shown = list.filter((c) => matches(f, c));
  const drafts = count('draft');
  $('#dtitle').textContent = 'Comments';
  const groups = [...new Set(shown.map((c) => c.section))];
  $('#dbody').innerHTML = list.length ? `
    <div class="tools"><span class="seg cfilters">${CFILTERS.filter(([k]) => count(k)).map(([k, l]) => `<button data-cfilter="${k}" class="${f === k ? 'on' : ''}">${l} ${count(k)}</button>`).join('')}</span></div>
    ${drafts ? `<button class="csend" data-csend>Send ${drafts} draft${drafts === 1 ? '' : 's'} to Claude</button>` : ''}
    ${groups.map((num) => `<h4>${esc(num)}. ${esc(planModel.sections.find((x) => x.num === num)?.title || '')}</h4>
      ${shown.filter((c) => c.section === num).map((c) => `<button class="citem ${esc(c.kind)} ${isOpenC(c) ? '' : 'closed'}" data-goc="${esc(c.id)}">
        <span class="chead"><strong>${esc(c.id)}</strong><span class="tag ${c.kind === 'change' ? 'business' : 'model'}">${kindLabel(c.kind)}</span>${c.brief ? `<span class="tag">${esc(c.brief)}</span>` : ''}
          <span class="cstat ${esc(c.status)}">${esc(c.status)}</span>${c.quote && !anchors.get(c.id)?.range ? '<span class="chg">text changed</span>' : ''}</span>
        ${c.quote ? `<span class="cq">${esc(c.quote)}</span>` : ''}<span class="ctext">${esc(c.text)}</span></button>`).join('')}`).join('')}
    <p class="hint"><kbd>]</kbd> / <kbd>[</kbd> next or previous comment · <kbd>M</kbd> this panel · <kbd>⌫</kbd> back</p>`
    : '<p class="muted">No comments yet. Select text in the plan and press Comment, or press <kbd>C</kbd> on the paragraph you are reading.</p>';
}

export const selBtn = $('#selComment');
export let selTarget = null;
// Listeners and timers, started by main.js once every module is loaded.
export function init() {
  new ResizeObserver(scheduleAnchors).observe($('#plan'));
  $('#plan').addEventListener('mousemove', (e) => {
    if (hoverFrame) return;
    const { clientX: x, clientY: y, target } = e;
    hoverFrame = requestAnimationFrame(() => {
      hoverFrame = 0;
      const pin = target.closest?.('.cpin');
      setHot(pin ? pin.dataset.cids.split(' ') : commentAt(x, y));
    });
  });
  $('#plan').addEventListener('mouseleave', () => setHot([]));

  $('#cpop').addEventListener('click', (e) => {
    const k = e.target.closest('[data-ckind]');
    if (k && commentForm) {
      commentForm.kind = k.dataset.ckind;
      $('#cpop').querySelectorAll('[data-ckind]').forEach((b) => b.classList.toggle('on', b === k));
      $('#cpop textarea').placeholder = `${k.dataset.ckind === 'change' ? 'What should change?' : 'What do you want to know?'} (⌘↵ to save)`;
      return $('#cpop textarea').focus();
    }
    const b = e.target.closest('[data-pop]');
    if (!b) return;
    const act = b.dataset.pop;
    if (act === 'close' || act === 'cancel') return closePop();
    if (act === 'prev' || act === 'next') return stepComment(act === 'next' ? 1 : -1);
    commentAction(act, b.dataset.id);
  });
  $('#cpop').addEventListener('input', (e) => { if (e.target.matches('textarea[data-cform]') && commentForm) commentForm.text = e.target.value; });
  $('#cpop').addEventListener('keydown', (e) => {
    if (e.target.matches('textarea') && (e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); commentAction('save'); }
  });
  document.addEventListener('mousedown', (e) => {
    if (!pop || e.target.closest('#cpop, .cpin, #selComment, #drawer')) return;
    if (pop.mode === 'compose' && commentForm?.text.trim()) return;
    closePop();
  });

  document.addEventListener('mouseup', (e) => {
    if (e.target === selBtn || e.target.closest?.('#cpop')) return;
    setTimeout(() => {
      const sel = getSelection();
      const text = sel && !sel.isCollapsed ? sel.toString().trim() : '';
      const node = sel?.anchorNode?.nodeType === 1 ? sel.anchorNode : sel?.anchorNode?.parentElement;
      const sec = node?.closest?.('.psec .pbody') ? node.closest('.psec') : null;
      if (!text || text.length < 3 || !sec || state.view !== 'plan') { selBtn.style.display = 'none'; return; }
      const range = sel.getRangeAt(0).cloneRange();
      const r = range.getBoundingClientRect();
      const brief = node.closest('.bbody') ? node.closest('.brief').dataset.brief : null;
      const root = commentRoot({ section: sec.dataset.sec, brief });
      selTarget = { section: sec.dataset.sec, brief, quote: text.slice(0, 400), ...context(root, range), range, rect: lineRect(range) || r };
      selBtn.style.display = 'block';
      selBtn.style.left = `${Math.max(8, Math.min(innerWidth - 130, r.right - 50))}px`;
      selBtn.style.top = `${Math.max(8, r.top - 38)}px`;
    }, 0);
  });
  selBtn.addEventListener('click', () => {
    selBtn.style.display = 'none';
    if (selTarget) openCompose(selTarget);
    getSelection()?.removeAllRanges();
  });
  addEventListener('scroll', () => (selBtn.style.display = 'none'), { passive: true });
  $('#plan').addEventListener('click', (e) => {
    const pin = e.target.closest('.cpin');
    if (pin) { e.stopPropagation(); return openThread(pin.dataset.cids.split(' ')); }
    if (!getSelection()?.isCollapsed || e.target.closest('a, button, .ref, summary, textarea')) return;
    const ids = commentAt(e.clientX, e.clientY);
    if (ids.length) { e.stopPropagation(); openThread(ids); }
  }, true);

  $('#dbody').addEventListener('click', (e) => {
    const go = e.target.closest('[data-goc]');
    if (go) return goToComment(go.dataset.goc);
    const f = e.target.closest('[data-cfilter]');
    if (f) { state.cfilter = f.dataset.cfilter; return renderCommentsPanel(); }
    if (e.target.closest('[data-csend]')) sendPlanComments();
  });
  $('#commentsBtn').addEventListener('click', toggleCommentsPanel);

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
