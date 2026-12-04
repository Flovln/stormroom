import { $, api, current, esc, state } from './core.js';
import { cleanMd } from './diff.js';
import { chgCls, tipAttr } from './changes.js';
import { scheduleFit } from './layout.js';
import { NOTE_RE, rich } from './overview.js';
import { diagramError, getMermaid, renderMermaid } from './mermaid.js';

export function listHtml(lines, ms) {
  const root = { children: [] };
  const stack = [{ depth: -1, node: root }];
  for (const [k, raw] of lines.entries()) {
    const m = raw.match(/^(\s*)([-*]|\d+\.) (.*)$/);
    if (!m) {
      const last = stack.at(-1).node;
      if (last !== root) { last.text += ` ${raw.trim()}`; if (ms?.[k]) last.mark ||= ms[k]; }
      continue;
    }
    const depth = m[1].replace(/\t/g, '  ').length;
    while (stack.length > 1 && stack.at(-1).depth >= depth) stack.pop();
    const node = { text: m[3], ordered: /\d/.test(m[2]), children: [], mark: ms?.[k] || null };
    stack.at(-1).node.children.push(node);
    stack.push({ depth, node });
  }
  const item = (n) => {
    const note = !state.plainMode && n.text.match(NOTE_RE);
    if (note) {
      const verify = (n.text.match(/\(to verify\)/gi) || []).length;
      return `<li class="note-item"><details class="note"${state.notesOpen || n.mark ? ' open' : ''}>
        <summary>${esc(note[1])}${verify ? ` <mark class="verify">${verify} to verify</mark>` : ''}${n.mark ? ` <span class="chg">↻ changed</span>` : ''}</summary>
        <div class="note-body${chgCls(n.mark)}"${tipAttr(n.mark)}>${rich(note[2])}${draw(n.children)}</div></details></li>`;
    }
    return `<li>${n.mark ? `<span class="chg-text${chgCls(n.mark)}"${tipAttr(n.mark)}>${rich(n.text)}</span>` : rich(n.text)}${draw(n.children)}</li>`;
  };
  const draw = (items) => (items.length
    ? `<${items[0].ordered ? 'ol' : 'ul'}>${items.map(item).join('')}</${items[0].ordered ? 'ol' : 'ul'}>`
    : '');
  return draw(root.children);
}

// A long cell reads one clause per line instead of one wall of text.
export function cellHtml(c) {
  if (state.plainMode || plainLen(c) < 140) return rich(c);
  const parts = c.split(/(?<=;)\s+|(?<=\.)\s+(?=[A-Z(])/).filter((x) => x.trim());
  return parts.length > 1 ? parts.map((x) => `<span class="cl">${rich(x)}</span>`).join('') : rich(c);
}
export const plainLen = (t) => t.replace(/`/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\*\*/g, '').length;
// Minimum column widths by content: long text gets room, short columns stay compact.
export function colMins(headCells, bodyCells) {
  return headCells.map((_, ci) => {
    const lens = bodyCells.map((r) => plainLen(r[ci] || '')).sort((a, b) => a - b);
    if (!lens.length) return 0;
    const p80 = lens[Math.min(lens.length - 1, Math.floor(lens.length * 0.8))];
    const max = lens.at(-1);
    return p80 > 45 || max > 110 ? 300 : p80 > 18 || max > 45 ? 170 : 0;
  });
}

export function docToHtml(md, marks) {
  const lines = cleanMd(md).split('\n');
  const out = [];
  const cells = (row) => row.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
  const isList = (l) => /^\s*([-*]|\d+\.) /.test(l);
  const isBlock = (l) => /^(```|#{1,6} |\s*\||> )/.test(l) || isList(l);
  const pick = (idxs) => {
    let found = null;
    for (const x of idxs) {
      const m = marks?.get(x);
      if (m) { if (m.kind === 'upd') return m; found ||= m; }
    }
    return found;
  };
  const attrs = (m, extra = '') => ` class="${`${extra}${chgCls(m)}`.trim()}"${tipAttr(m)}`;
  let heading = '';
  for (let i = 0; i < lines.length;) {
    const line = lines[i];
    const fence = line.match(/^```(\w*)/);
    const h = line.match(/^(#{1,6}) (.*)$/);
    if (fence) {
      const start = i;
      const code = [];
      for (i++; i < lines.length && !/^```/.test(lines[i]); i++) code.push(lines[i]);
      i++;
      const m = pick(Array.from({ length: i - start }, (_, k) => start + k));
      out.push(fence[1] === 'mermaid' && state.plainMode
        ? `<p><em>[Diagram: ${esc(heading || 'diagram')}. Insert the PNG downloaded from the app.]</em></p>`
        : fence[1] === 'mermaid'
        ? `<div${attrs(m, 'diagram pending-mermaid')} data-title="${esc(heading)}" data-code="${esc(code.join('\n'))}"></div>`
        : `<pre${m ? attrs(m) : ''}>${esc(code.join('\n'))}</pre>`);
    } else if (h) {
      const level = Math.min(5, h[1].length + 1);
      heading = h[2].replace(/\*\*/g, '');
      const m = pick([i]);
      out.push(`<h${level}${m ? attrs(m) : ''}>${rich(h[2])}</h${level}>`);
      i++;
    } else if (/^\s*\|/.test(line)) {
      const rows = [];
      while (i < lines.length && /^\s*\|/.test(lines[i])) { rows.push({ line: lines[i], idx: i }); i++; }
      const [head, ...body] = rows.filter((r) => !/^\s*\|[\s:|-]+\|\s*$/.test(r.line));
      const headCells = cells(head.line);
      const bodyCells = body.map((r) => cells(r.line));
      const mins = state.plainMode ? [] : colMins(headCells, bodyCells);
      out.push(`<div class="tablewrap"><table><thead><tr>${headCells.map((c, ci) => `<th${c.length <= 18 && headCells.length <= 5 ? ' class="nw"' : ''}${mins[ci] ? ` style="min-width:${mins[ci]}px"` : ''}>${rich(c)}</th>`).join('')}</tr></thead>
        <tbody>${body.map((r, ri) => { const m = pick([r.idx]); return `<tr${m ? attrs(m) : ''}>${bodyCells[ri].map((c, ci) => `<td${state.plainMode ? '' : ` data-label="${esc(headCells[ci] || '')}"${!c.trim() || c.trim() === '-' ? ' data-empty' : ''}${plainLen(c) > 32 ? ' data-long' : ''}`}>${cellHtml(c)}</td>`).join('')}</tr>`; }).join('')}</tbody></table></div>`);
    } else if (isList(line)) {
      const items = [];
      const ms = [];
      while (i < lines.length && (isList(lines[i]) || (/^\s{2,}\S/.test(lines[i]) && items.length))) { ms.push(marks?.get(i) || null); items.push(lines[i++]); }
      out.push(listHtml(items, ms));
    } else if (/^> /.test(line)) {
      const quote = [];
      const idxs = [];
      while (i < lines.length && /^> /.test(lines[i])) { idxs.push(i); quote.push(lines[i++].slice(2)); }
      const m = pick(idxs);
      out.push(`<blockquote${m ? attrs(m) : ''}>${rich(quote.join(' '))}</blockquote>`);
    } else if (line.trim()) {
      const para = [];
      const idxs = [];
      while (i < lines.length && lines[i].trim() && !isBlock(lines[i])) { idxs.push(i); para.push(lines[i++]); }
      const m = pick(idxs);
      out.push(`<p${m ? attrs(m) : ''}>${rich(para.join(' '))}</p>`);
    } else {
      i++;
    }
  }
  return out.join('');
}

export function docSection(md, key, keepHeading = true) {
  const lines = md.split('\n');
  const keyRe = new RegExp(`^(#{1,6}) ${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w])`);
  const start = lines.findIndex((l) => keyRe.test(l));
  if (start < 0) return '';
  const level = lines[start].match(/^#+/)[0].length;
  let end = lines.findIndex((l, i) => i > start && /^#{1,6} /.test(l) && l.match(/^#+/)[0].length <= level);
  if (end < 0) end = lines.length;
  return lines.slice(keepHeading ? start : start + 1, end).join('\n');
}

export async function renderPendingMermaid(root) {
  const nodes = [...root.querySelectorAll('.pending-mermaid')];
  if (!nodes.length) return;
  const mm = await getMermaid();
  for (const [i, div] of nodes.entries()) {
    div.classList.remove('pending-mermaid');
    try {
      if (!mm) throw new Error('offline');
      div.innerHTML = `${(await renderMermaid(`doc-${Date.now()}-${i}`, div.dataset.code)).svg}<span class="expand">⤢ Expand</span>${root.closest?.('#plan') || root.id === 'plan' ? '<button class="png" data-png>⬇ PNG</button>' : ''}`;
      div.classList.add('zoomable');
    } catch (err) {
      div.innerHTML = diagramError(err, div.dataset.code);
    }
  }
}

export const fileCache = new Map();
export function fileText(name) {
  const key = `${state.slug}/${name}`;
  if (!fileCache.has(key)) {
    fileCache.set(key, api(`/api/features/${encodeURIComponent(state.slug)}/file/${encodeURIComponent(name)}`).then((r) => r.text));
  }
  return fileCache.get(key);
}
export async function loadPreview(q) {
  const box = $('#pv');
  if (!box) return;
  try {
    const text = await fileText(q.preview.file);
    if (current()?.id !== q.id || !document.body.contains(box)) return;
    const part = q.preview.section ? docSection(text, q.preview.section) : text;
    box.innerHTML = part ? docToHtml(part) : '<p class="muted">Section not found in the file.</p>';
    renderPendingMermaid(box);
    scheduleFit();
  } catch (e) {
    box.innerHTML = `<p class="error">${esc(e.message)}</p>`;
  }
}

// A brief's Tracking line: "<Tracker>: <key> · OpenSpec: <repo>:<change>", with "–" for nothing yet.
export function planTracking(plan) {
  const map = new Map();
  for (const m of (plan || '').matchAll(/^### (S\d+)\b[\s\S]*?^- \*\*Tracking:\*\*(.*)$/gm)) {
    const entries = m[2].split('·').map((e) => e.match(/^\s*([^:]+?):\s*(.+?)\s*$/)).filter((e) => e && !/^[–-]$/.test(e[2]));
    map.set(m[1], {
      items: entries.filter((e) => e[1] !== 'OpenSpec').map((e) => ({ tracker: e[1], key: e[2] })),
      openspec: entries.find((e) => e[1] === 'OpenSpec')?.[2] || '',
    });
  }
  return map;
}
export function trackerLink({ tracker, key }) {
  const c = state.data?.connectors?.find((x) => x.name.toLowerCase() === tracker.toLowerCase());
  const url = c?.itemUrl?.replace('{key}', encodeURIComponent(key));
  return url
    ? `<a class="tracker-key" href="${esc(url)}" target="_blank" rel="noopener" title="${esc(tracker)}">${esc(key)}</a>`
    : `<span class="tracker-key" title="${esc(tracker)}">${esc(key)}</span>`;
}
