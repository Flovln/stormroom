import { pushBack } from './back.js';
import { esc, state } from './core.js';
import { inlineMd } from './markdown.js';
import { diffMd } from './diff.js';
import { hashMd, parseBriefs, planModel, review } from './plan.js';

export const chgCls = (m) => (m ? ` chg-${m.kind}` : '');
export const tipAttr = (m) => (m?.prev ? ` title="Previously: ${esc(m.prev.slice(0, 300))}"` : '');

// Copies of what the user approved, so later edits can be shown as a diff.
export const snapKey = () => `es:snap:${state.slug}`;
export let snaps = {};
export let secChanges = {};

export function loadSnaps() { try { snaps = JSON.parse(localStorage.getItem(snapKey())) || {}; } catch { snaps = {}; } }
export function saveSnaps() { try { localStorage.setItem(snapKey(), JSON.stringify(snaps)); } catch {} }
export function backfillSnaps() {
  let dirty = false;
  for (const sec of planModel.sections) {
    const k = `sec${sec.num}`;
    if (review[k] === hashMd(sec.md) && snaps[k] !== sec.md) { snaps[k] = sec.md; dirty = true; }
  }
  for (const b of planModel.briefs) {
    if (review[b.id] === hashMd(b.md) && snaps[b.id] !== b.md) { snaps[b.id] = b.md; dirty = true; }
  }
  if (dirty) saveSnaps();
}
export const isBriefSection = (sec) => /slice brief/i.test(sec.title);
export function aggregateBriefChanges() {
  const sec11 = planModel.sections.find(isBriefSection);
  if (!sec11) return;
  const all = Object.values(state.briefChanges);
  if (all.length) secChanges[sec11.num] = { marks: new Map(), upd: all.reduce((x, c) => x + c.upd, 0), add: all.reduce((x, c) => x + c.add, 0), removed: all.flatMap((c) => c.removed) };
  else delete secChanges[sec11.num];
}
export function computeChanges() {
  secChanges = {};
  state.briefChanges = {};
  const sec11 = planModel.sections.find(isBriefSection);
  for (const sec of planModel.sections) {
    if (sec === sec11) continue;
    const k = `sec${sec.num}`;
    if (review[k] && review[k] !== hashMd(sec.md) && snaps[k] !== undefined) secChanges[sec.num] = diffMd(snaps[k], sec.md);
  }
  const k11 = sec11 && `sec${sec11.num}`;
  const old11 = k11 && review[k11] && snaps[k11] !== undefined ? parseBriefs(snaps[k11]) : null;
  const oldById = old11 ? Object.fromEntries(old11.map((b) => [b.id, b.md])) : {};
  for (const b of planModel.briefs) {
    const own = review[b.id] && snaps[b.id] !== undefined ? snaps[b.id] : undefined;
    const old = own ?? oldById[b.id];
    if (old !== undefined && old !== b.md) state.briefChanges[b.id] = diffMd(old, b.md);
    else if (old === undefined && old11 && !(b.id in oldById)) state.briefChanges[b.id] = diffMd('', b.md);
  }
  aggregateBriefChanges();
}
export const changeTotal = (ch) => (ch ? ch.upd + ch.add + ch.removed.length : 0);
export const prettyLine = (l) => (/^\s*\|/.test(l) ? l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim()).join(' · ') : l.replace(/^\s*([-*]|\d+\.|#+)\s+/, ''));
export const noCopyBar = () => '<div class="chgbar"><strong>↻ Changed since you reviewed it</strong><span class="muted">No earlier copy was saved, so the changes can\'t be highlighted. Review it once more to start tracking.</span></div>';
export const lostCopy = (key, hash) => !!review[key] && review[key] !== hash && snaps[key] === undefined;
export function chgBar(ch) {
  if (!changeTotal(ch)) return '';
  return `<div class="chgbar"><strong>↻ Changed since you reviewed it</strong>
    ${ch.upd ? `<span class="lgd"><i class="upd"></i>${ch.upd} updated</span>` : ''}${ch.add ? `<span class="lgd"><i class="new"></i>${ch.add} new</span>` : ''}
    ${ch.removed.length ? `<details class="rm"><summary>${ch.removed.length} removed</summary><ul>${ch.removed.map((l) => `<li>${inlineMd(prettyLine(l))}</li>`).join('')}</ul></details>` : ''}</div>`;
}
export function clearChangeMarks(root) {
  if (!root) return;
  root.querySelectorAll('.chg-upd, .chg-new').forEach((el) => {
    el.classList.remove('chg-upd', 'chg-new');
    if (el.title?.startsWith('Previously')) el.removeAttribute('title');
  });
  root.querySelectorAll('.chgbar').forEach((el) => el.remove());
}
export function gotoChange(dir = 1) {
  const els = [...document.querySelectorAll('#plan .chg-upd, #plan .chg-new')].filter((el) => el.offsetParent !== null);
  if (!els.length) return;
  let idx = state.chgIdx ?? -1;
  idx = dir > 0 ? (idx + 1) % els.length : (idx - 1 + els.length) % els.length;
  state.chgIdx = idx;
  pushBack('change');
  const el = els[idx];
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  el.classList.add('chg-flash');
  setTimeout(() => el.classList.remove('chg-flash'), 1500);
}
