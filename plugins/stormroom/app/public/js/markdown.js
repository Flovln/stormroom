import { esc } from './core.js';

export function inlineMd(text) {
  return esc(text)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, url) =>
      /^https?:/.test(url) ? `<a href="${url}" target="_blank" rel="noopener">${label}</a>` : label);
}

export function mdToHtml(md) {
  const lines = md.split('\n');
  const out = [];
  const cells = (row) => row.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
  for (let i = 0; i < lines.length;) {
    const line = lines[i];
    if (/^\s*\|/.test(line)) {
      const rows = [];
      while (i < lines.length && /^\s*\|/.test(lines[i])) rows.push(lines[i++]);
      const [head, ...body] = rows.filter((r) => !/^\s*\|[\s:|-]+\|\s*$/.test(r));
      out.push(`<div class="tablewrap"><table><thead><tr>${cells(head).map((c) => `<th${c.length <= 18 && cells(head).length <= 5 ? ' class="nw"' : ''}>${inlineMd(c)}</th>`).join('')}</tr></thead>
        <tbody>${body.map((r) => `<tr>${cells(r).map((c) => `<td>${inlineMd(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
    } else if (/^\s*- /.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*- /.test(lines[i])) items.push(lines[i++].replace(/^\s*- /, ''));
      out.push(`<ul>${items.map((x) => `<li>${inlineMd(x)}</li>`).join('')}</ul>`);
    } else if (/^#{3,6} /.test(line)) {
      out.push(`<h4>${inlineMd(line.replace(/^#+ /, ''))}</h4>`);
      i++;
    } else if (line.trim()) {
      const para = [];
      while (i < lines.length && lines[i].trim() && !/^\s*(\||- |#)/.test(lines[i])) para.push(lines[i++]);
      out.push(`<p>${inlineMd(para.join(' '))}</p>`);
    } else {
      i++;
    }
  }
  return out.join('');
}
