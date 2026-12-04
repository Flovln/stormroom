import { $, answered, esc, gate, optionsOf, saveDraft, setMeta, showView, state } from './core.js';
import { act, setProgress, submit } from './gate.js';
import { cleanMd } from './diff.js';
import { aggregateBriefChanges, backfillSnaps, changeTotal, chgBar, clearChangeMarks, computeChanges, gotoChange, isBriefSection, loadSnaps, lostCopy, noCopyBar, saveSnaps, secChanges, snaps } from './changes.js';
import { docToHtml, renderPendingMermaid } from './doc.js';
import { commentCount, commentHere, goToComment, orderedComments, renderComments, sendPlanComments } from './comments.js';
import { briefHtml } from './brief.js';
import { pushBack } from './back.js';
import { applyPlanLayout, downloadPng, planSpy, scheduleFit } from './layout.js';
import { rich } from './overview.js';

export let lastPlan = null;
export let planModel = { sections: [], briefs: [] };
export let review = {};
export const planVersion = () => (state.data?.plan.match(/^- \*\*Version:\*\*\s*(\S+)/m) || [])[1] || '1';
export const reviewKey = () => `es:review2:${state.slug}`;
export const hashMd = (md) => { let h = 5381; for (let i = 0; i < md.length; i++) h = ((h << 5) + h + md.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
export const foldKey = () => `es:fold:${state.slug}`;
export let folds = {};
export const secFoldHash = (num) => hashMd(planModel.sections.find((x) => x.num === num)?.md || '');
// A fold you chose stays until that section's content changes; then it falls back to the default
// (reviewed sections folded, everything else open).
export function foldOf(num, st) {
  const f = folds[num];
  const def = st === 'approved' || st === 'reviewed';
  if (f === undefined) return def;
  if (typeof f === 'boolean') return st === 'changed' ? false : f;
  return f.h === secFoldHash(num) ? f.c : def;
}
export function loadFolds() { try { folds = JSON.parse(localStorage.getItem(foldKey())) || {}; } catch { folds = {}; } }
export function saveFolds() { try { localStorage.setItem(foldKey(), JSON.stringify(folds)); } catch {} }
export const secHash = (num) => hashMd(planModel.sections.find((x) => x.num === num)?.md || '');
export const briefHash = (id) => hashMd(planModel.briefs.find((x) => x.id === id)?.md || '');
export function localReview(key, hash) { const v = review[key]; return !v ? 'todo' : v === hash ? 'reviewed' : 'changed'; }
export function loadReview() { try { review = JSON.parse(localStorage.getItem(reviewKey())) || {}; } catch { review = {}; } }
export function saveReview() { try { localStorage.setItem(reviewKey(), JSON.stringify(review)); } catch {} }
export const readMins = (md) => Math.max(1, Math.round(md.split(/\s+/).length / 220));
export const verifyCount = (md) => (md.match(/\(to verify\)/gi) || []).length;

export function splitPlan(plan) {
  const parts = plan.replace(/<!--[\s\S]*?-->/g, '').split(/^## /m);
  const intro = parts.shift();
  const sections = parts.map((p) => {
    const [head, ...rest] = p.split('\n');
    const m = head.match(/^(\d+)\.\s*(.*)$/);
    return { num: m ? m[1] : head.trim(), title: (m ? m[2] : head).trim(), md: rest.join('\n') };
  });
  const briefs = parseBriefs(sections.find((x) => /slice brief/i.test(x.title))?.md || '');
  return { intro, sections, briefs };
}

export function parseBriefs(briefsMd) {
  return cleanMd(briefsMd).split(/^### /m).slice(1).map((chunk) => {
    const [head, ...rest] = chunk.split('\n');
    const m = head.match(/^(S\d+)\s*[:·–-]\s*(.*)$/);
    let body = rest.join('\n');
    const metaLine = body.match(/^- \*\*Release:\*\*.*$/m)?.[0] || '';
    body = body.replace(metaLine, '');
    const chips = metaLine.replace(/^- /, '').split(' · ').map((x) => x.replace(/\*\*/g, '').trim()).filter(Boolean);
    return { id: m?.[1] || head, title: m?.[2] || head, md: body, chips };
  });
}

export function sectionState(num) {
  const q = gate()?.questions.find((x) => x.id === `P${num}`);
  if (q) {
    const a = state.answers[q.id];
    if (a?.status !== 'answered') return { q, s: 'todo' };
    return { q, s: a.choice === 1 ? 'revise' : 'approved' };
  }
  return { q: null, s: localReview(`sec${num}`, secHash(num)) };
}

export function renderPlan() {
  const plan = state.data?.plan || '';
  if (plan === lastPlan) return updatePlanReview();
  lastPlan = plan;
  if (!plan) {
    $('#planCount').textContent = 'not written';
    $('#planToc').innerHTML = '';
    $('#planStats').innerHTML = '';
    $('#plan').innerHTML = `<div class="panel"><p class="muted">No technical plan yet. Run <code>/stormroom:plan ${esc(state.slug)}</code> once the board is done.</p></div>`;
    return;
  }
  loadReview();
  loadFolds();
  planModel = splitPlan(plan);
  loadSnaps();
  backfillSnaps();
  computeChanges();
  const status = plan.match(/^- \*\*Status:\*\*\s*(\w+)/m)?.[1] || '';
  $('#planTitle').textContent = (plan.match(/^# (.+)$/m)?.[1] || 'Technical plan').replace(/^Technical plan:\s*/i, '');
  $('#planSub').innerHTML = `${esc(status)} · v${esc(planVersion())} · ${readMins(plan)} min read`;
  const decisions = new Set(planModel.sections.find((x) => /decision/i.test(x.title))?.md.match(/\bTD\d+\b/g) || []).size;
  const spikes = (planModel.sections.find((x) => /spike/i.test(x.title))?.md.match(/^\|\s*SP\d+/gm) || []).length;
  const verify = verifyCount(plan);
  $('#planStats').innerHTML = [
    `<span class="status ${status === 'READY' ? 'ready' : 'notready'}">${esc(status || 'DRAFT')}</span>`,
    `<span class="chip">${planModel.briefs.length} slice briefs</span>`,
    `<span class="chip">${decisions} decisions</span>`,
    spikes ? `<span class="chip">${spikes} spikes</span>` : '',
    verify ? `<mark class="verify">${verify} to verify</mark>` : '',
    Object.keys(secChanges).length ? `<mark class="chgchip" data-jumpchg title="Jump to the first change">↻ ${Object.keys(secChanges).length} section${Object.keys(secChanges).length === 1 ? '' : 's'} changed since your review</mark>` : '',
  ].join('');
  $('#plan').innerHTML = planModel.sections.map((sec) => {
    const body = /slice brief/i.test(sec.title)
      ? planModel.briefs.map((b) => `<details class="brief" id="brief-${esc(b.id)}" data-brief="${esc(b.id)}" ${state.briefChanges[b.id] ? 'open' : ''}>
          <summary><span class="ref ref-s">${esc(b.id)}</span><span class="btitle">${rich(b.title)}</span>
            ${state.briefChanges[b.id] ? `<span class="chg">↻ ${changeTotal(state.briefChanges[b.id])} change${changeTotal(state.briefChanges[b.id]) === 1 ? '' : 's'}</span>` : ''}
            ${b.chips.map((c) => (/^Repos:/.test(c) ? `<span class="brepos">${rich(c)}</span>` : `<span class="chip small">${rich(c)}</span>`)).join('')}
            <button class="btick" data-btick="${esc(b.id)}">Mark reviewed</button></summary>
          <div class="bbody doc">${state.briefChanges[b.id] ? chgBar(state.briefChanges[b.id]) : lostCopy(b.id, hashMd(b.md)) && !secChanges[planModel.sections.find(isBriefSection)?.num] ? noCopyBar() : ''}${state.briefChanges[b.id] ? docToHtml(b.md, state.briefChanges[b.id].marks) : briefHtml(b.md)}</div></details>`).join('')
      : `<div class="doc">${docToHtml(sec.md, secChanges[sec.num]?.marks)}</div>`;
    const v = verifyCount(sec.md);
    return `<article class="psec" id="psec-${esc(sec.num)}" data-sec="${esc(sec.num)}">
      <header class="phead"><button class="fold" data-fold="${esc(sec.num)}" aria-label="Fold or unfold">▾</button><span class="pnum">${esc(sec.num)}</span><h3>${rich(sec.title)}</h3>
        <span class="pmeta">${readMins(sec.md)} min${v ? ` · <mark class="verify">${v} to verify</mark>` : ''}</span></header>
      <div class="pbody">${secChanges[sec.num] ? chgBar(secChanges[sec.num]) : !isBriefSection(sec) && lostCopy(`sec${sec.num}`, hashMd(sec.md)) ? noCopyBar() : isBriefSection(sec) && lostCopy(`sec${sec.num}`, hashMd(sec.md)) && !planModel.briefs.some((b) => state.briefChanges[b.id]) ? noCopyBar() : ''}${body}</div>
      <footer class="pactions" data-sec="${esc(sec.num)}"></footer></article>`;
  }).join('');
  renderPendingMermaid($('#plan'));
  updatePlanReview(true);
  planSpy();
  applyPlanLayout();
}

export function updatePlanReview(all = false) {
  if (!planModel.sections.length) return;
  const states = planModel.sections.map((sec) => ({ sec, ...sectionState(sec.num) }));
  const gated = states.some((x) => x.q);
  const done = states.filter((x) => x.s !== 'todo' && x.s !== 'changed').length;
  const briefsDone = planModel.briefs.filter((b) => localReview(b.id, briefHash(b.id)) === 'reviewed').length;
  const pct = Math.round((100 * done) / states.length);
  setMeta('planCount', `${done}/${states.length}`, gate()?.step === 'plan' && done < states.length ? 'hot' : '');
  for (const { sec, q, s: st } of states) {
    const art = $(`#psec-${CSS.escape(sec.num)}`);
    if (!art) continue;
    art.classList.remove('approved', 'reviewed', 'revise', 'changed');
    if (st !== 'todo') art.classList.add(st);
    const collapsed = foldOf(sec.num, st);
    art.classList.toggle('collapsed', collapsed);
    const chg = art.querySelector('.chg');
    if (st === 'changed' && !chg) art.querySelector('.pmeta').insertAdjacentHTML('beforebegin', '<span class="chg">↻ Changed since your review</span>');
    if (st !== 'changed' && chg) chg.remove();
    const foot = art.querySelector('.pactions');
    const a = q ? state.answers[q.id] || {} : {};
    const key = `${q ? 'g' : 'l'}:${st}`;
    if (!all && foot.dataset.key === key) continue;
    foot.dataset.key = key;
    foot.innerHTML = q
      ? `<button data-review="approve" class="${st === 'approved' ? 'on good' : ''}"><kbd>A</kbd> Approve</button>
         <button data-review="revise" class="${st === 'revise' ? 'on warn' : ''}"><kbd>R</kbd> Revise</button>
         ${st === 'revise' ? `<textarea data-note="${esc(q.id)}" placeholder="What should change? (required)">${esc(a.note || '')}</textarea>` : ''}`
      : `<button data-review="toggle" class="${st === 'reviewed' ? 'on good' : ''}"><kbd>A</kbd> ${st === 'reviewed' ? '✓ Reviewed' : st === 'changed' ? 'Review again' : 'Mark as reviewed'}</button>`;
    foot.insertAdjacentHTML('beforeend', `<span style="flex:1"></span><button data-comment="${esc(sec.num)}"><kbd>C</kbd> Comment</button>`);
  }
  document.querySelectorAll('.brief').forEach((el) => {
    const bs = localReview(el.dataset.brief, briefHash(el.dataset.brief));
    el.classList.toggle('reviewed', bs === 'reviewed');
    el.classList.toggle('changed', bs === 'changed');
    el.querySelector('.btick').textContent = bs === 'reviewed' ? '✓ Reviewed' : bs === 'changed' ? '↻ Changed · review again' : 'Mark reviewed';
  });
  const icon = { todo: '○', approved: '✓', reviewed: '✓', revise: '✎', changed: '↻' };
  const cur = state.planCurrent;
  $('#planToc').innerHTML = `<div class="toc-prog"><div class="ring" style="--p:${pct}">${pct}%</div>
      <div><strong>${done}/${states.length}</strong> sections reviewed<div class="muted small">${briefsDone}/${planModel.briefs.length} briefs reviewed</div></div></div>
    <ol>${states.map(({ sec, s: st }) => `<li><a href="#" data-goto="${esc(sec.num)}" class="${cur === sec.num ? 'cur' : ''}"><span class="st ${st}">${icon[st]}</span><span>${esc(sec.num)}. ${esc(sec.title)}</span>${changeTotal(secChanges[sec.num]) ? `<span class="cn" title="Changes since your review">↻${changeTotal(secChanges[sec.num])}</span>` : ''}${commentCount(sec.num) ? `<span class="cc">💬${commentCount(sec.num)}</span>` : ''}</a>
      ${/slice brief/i.test(sec.title) ? `<ol class="sub">${planModel.briefs.map((b) => `<li><a href="#" data-gobrief="${esc(b.id)}"><span class="st ${localReview(b.id, briefHash(b.id))}">${{ reviewed: '✓', changed: '↻' }[localReview(b.id, briefHash(b.id))] || '·'}</span><span>${esc(b.id)} ${esc(b.title.slice(0, 34))}${b.title.length > 34 ? '…' : ''}</span></a></li>`).join('')}</ol>` : ''}</li>`).join('')}</ol>
    <p class="hint"><kbd>J</kbd>/<kbd>K</kbd> next/previous section · <kbd>N</kbd> next change · <kbd>A</kbd> ${gated ? 'approve' : 'reviewed'}${gated ? ' · <kbd>R</kbd> revise' : ''} · <kbd>C</kbd> comment · <kbd>]</kbd> next comment · <kbd>M</kbd> comments</p>`;
  const foot = $('#planFoot');
  const g = gate();
  const left = g ? g.questions.filter((x) => !answered(x)).length : 0;
  const other = g ? g.questions.filter((x) => !/^P\d+$/.test(x.id) && !answered(x)).length : 0;
  foot.hidden = false;
  const drafts = (state.data?.comments || []).filter((c) => c.status === 'draft').length;
  const pendingC = (state.data?.comments || []).filter((c) => c.status === 'sent').length;
  const commentBar = drafts ? `<button class="primary" data-foot="sendComments">Send ${drafts} comment${drafts === 1 ? '' : 's'} to Claude</button>`
    : pendingC ? `<span class="muted small">${pendingC} comment${pendingC === 1 ? '' : 's'} with Claude…</span>` : '';
  const nChg = document.querySelectorAll('#plan .chg-upd, #plan .chg-new').length;
  const chgNav = nChg ? `<span class="chgnav"><strong>↻ ${nChg} change${nChg === 1 ? '' : 's'}</strong> to review <button data-foot="prevchg" title="Previous change (Shift+N)">↑</button><button data-foot="nextchg" title="Next change (N)">↓ Next</button></span>` : '';
  foot.innerHTML = chgNav + commentBar + (done === states.length && (!g || !left)
    ? `<span class="celebrate">✓ Plan fully ${gated ? 'answered' : 'reviewed'}</span><span class="grow"></span>
       ${g ? '<button class="primary" data-foot="send">Send answers</button>' : ''}`
    : `<span><strong>${done}/${states.length}</strong> sections · ${briefsDone}/${planModel.briefs.length} briefs</span>
       ${other ? `<span class="muted small">${other} technical question${other === 1 ? '' : 's'} left in the gate</span>` : ''}<span class="grow"></span>
       ${g ? `<button data-foot="gate">Open the gate</button><button class="primary" data-foot="send" ${left ? 'disabled' : ''}>Send answers</button>` : ''}`);
  renderComments();
  scheduleFit();
}

export function clearSectionChanges(num) {
  const art = $(`#psec-${CSS.escape(num)}`);
  clearChangeMarks(art);
  art?.querySelectorAll('.brief summary .chg').forEach((el) => el.remove());
  delete secChanges[num];
  if (isBriefSection(planModel.sections.find((x) => x.num === num) || {})) state.briefChanges = {};
}
export function refreshBriefBar() {
  const sec11 = planModel.sections.find(isBriefSection);
  const bar = sec11 && $(`#psec-${CSS.escape(sec11.num)} > .pbody > .chgbar`);
  if (!bar) return;
  if (secChanges[sec11.num]) bar.outerHTML = chgBar(secChanges[sec11.num]);
  else bar.remove();
}
export function goToNextUnreviewed(num) {
  const nums = planModel.sections.map((x) => x.num);
  const next = nums.slice(nums.indexOf(num) + 1).concat(nums).find((n) => ['todo', 'changed'].includes(sectionState(n).s));
  if (next) setTimeout(() => $(`#psec-${CSS.escape(next)}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 120);
}
export function setSectionReview(num, action) {
  const { q } = sectionState(num);
  if (q) {
    if (action === 'approve') state.answers[q.id] = { status: 'answered', choice: 0, value: optionsOf(q)[0] };
    if (action === 'revise') state.answers[q.id] = { ...(state.answers[q.id] || {}), status: 'answered', choice: 1, value: optionsOf(q)[1], noteOpen: true };
    saveDraft();
    setProgress();
    updatePlanReview();
    if (action === 'revise') $(`#psec-${CSS.escape(num)} textarea`)?.focus();
  } else if (action === 'toggle' || action === 'approve') {
    const wasDone = localReview(`sec${num}`, secHash(num)) === 'reviewed';
    const secMd = planModel.sections.find((x) => x.num === num);
    if (wasDone) { delete review[`sec${num}`]; delete snaps[`sec${num}`]; } else { review[`sec${num}`] = secHash(num); snaps[`sec${num}`] = secMd.md; clearSectionChanges(num); }
    saveReview();
    saveSnaps();
    delete folds[num];
    saveFolds();
    updatePlanReview();
    if (!wasDone) goToNextUnreviewed(num);
  }
  if (q && action === 'approve') { delete folds[num]; saveFolds(); updatePlanReview(); goToNextUnreviewed(num); }
}

// Listeners and timers, started by main.js once every module is loaded.
export function init() {
  $('#plan').addEventListener('click', (e) => {
    const tick = e.target.closest('[data-btick]');
    if (tick) {
      e.preventDefault();
      const bid = tick.dataset.btick;
      const done = localReview(bid, briefHash(bid)) === 'reviewed';
      if (done) { delete review[bid]; delete snaps[bid]; } else {
        review[bid] = briefHash(bid);
        snaps[bid] = planModel.briefs.find((x) => x.id === bid).md;
        clearChangeMarks($(`#brief-${CSS.escape(bid)}`));
        delete state.briefChanges[bid];
        $(`#brief-${CSS.escape(bid)} summary .chg`)?.remove();
        aggregateBriefChanges();
        refreshBriefBar();
      }
      saveReview();
      saveSnaps();
      if (!done) { const el = $(`#brief-${CSS.escape(bid)}`); if (el) el.open = false; }
      return updatePlanReview();
    }
    const fold = e.target.closest('[data-fold]') || (e.target.closest('.phead') && !e.target.closest('.ref, a, button') ? e.target.closest('.psec') : null);
    if (fold) {
      const num = fold.dataset.fold || fold.dataset.sec;
      const art = $(`#psec-${CSS.escape(num)}`);
      folds[num] = { c: !art.classList.contains('collapsed'), h: secFoldHash(num) };
      saveFolds();
      return updatePlanReview();
    }
    const b = e.target.closest('[data-review]');
    if (b) return setSectionReview(b.closest('.pactions').dataset.sec, b.dataset.review);
    const c = e.target.closest('[data-comment]');
    if (c) return commentHere(c.dataset.comment);
    const png = e.target.closest('[data-png]');
    if (png) { e.stopPropagation(); return downloadPng(png.closest('.diagram')); }
  });
  $('#plan').addEventListener('input', (e) => {
    const id = e.target.dataset?.note;
    if (!id) return;
    state.answers[id] = { ...(state.answers[id] || {}), note: e.target.value };
    saveDraft();
    setProgress();
  });
  $('#planToc').addEventListener('click', (e) => {
    const a = e.target.closest('a');
    if (!a) return;
    e.preventDefault();
    if (e.target.closest('.cc')) {
      const first = orderedComments().find((c) => c.section === a.dataset.goto && c.status !== 'applied' && c.status !== 'answered');
      if (first) return goToComment(first.id);
    }
    pushBack('toc');
    if (a.dataset.goto) {
      const art = $(`#psec-${CSS.escape(a.dataset.goto)}`);
      if (art?.classList.contains('collapsed')) { folds[a.dataset.goto] = { c: false, h: secFoldHash(a.dataset.goto) }; saveFolds(); updatePlanReview(); }
      art?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    if (a.dataset.gobrief) {
      const el = $(`#brief-${CSS.escape(a.dataset.gobrief)}`);
      if (el) { el.open = true; el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    }
  });
  $('#planStats').addEventListener('click', (e) => { if (e.target.closest('[data-jumpchg]')) { state.chgIdx = -1; gotoChange(1); } });
  $('#planFoot').addEventListener('click', (e) => {
    const act = e.target.closest('button')?.dataset.foot;
    if (act === 'gate') showView('gate');
    if (act === 'send') submit();
    if (act === 'sendComments') sendPlanComments();
    if (act === 'nextchg') gotoChange(1);
    if (act === 'prevchg') gotoChange(-1);
  });

}
