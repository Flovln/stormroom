import { prettyLine } from './changes.js';

export const cleanMd = (md) => md.replace(/<!--[\s\S]*?-->/g, '');
export const normLine = (l) => l.trim().replace(/\s+/g, ' ');
export const skipLine = (l) => !normLine(l) || /^\|[\s:|-]+\|$/.test(normLine(l)) || /^```/.test(normLine(l));
export const lineTokens = (l) => new Set(normLine(l).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2));
export function similarity(a, b) {
  const A = lineTokens(a);
  const B = lineTokens(b);
  if (!A.size || !B.size) return 0;
  let n = 0;
  for (const t of A) if (B.has(t)) n++;
  return n / (A.size + B.size - n);
}

// Line diff of two markdown chunks. marks: new line index -> { kind: 'upd' | 'new', prev? }.
export function diffMd(oldMd, newMd) {
  const a = cleanMd(oldMd).split('\n');
  const b = cleanMd(newMd).split('\n');
  const na = a.map(normLine);
  const nb = b.map(normLine);
  let s = 0;
  while (s < a.length && s < b.length && na[s] === nb[s]) s++;
  let ea = a.length;
  let eb = b.length;
  while (ea > s && eb > s && na[ea - 1] === nb[eb - 1]) { ea--; eb--; }
  const n = ea - s;
  const m = eb - s;
  const marks = new Map();
  const removed = [];
  let upd = 0;
  let add = 0;
  const flush = (olds, news) => {
    const free = olds.filter((i) => !skipLine(a[i]));
    for (const j of news) {
      if (skipLine(b[j])) continue;
      let best = -1;
      let top = 0.35;
      for (const i of free) {
        const sc = similarity(a[i], b[j]);
        if (sc > top) { top = sc; best = i; }
      }
      if (best >= 0) { free.splice(free.indexOf(best), 1); marks.set(j, { kind: 'upd', prev: prettyLine(a[best]) }); upd++; }
      else { marks.set(j, { kind: 'new' }); add++; }
    }
    for (const i of free) removed.push(a[i].trim());
  };
  if (n * m > 16e6) {
    flush([...Array(n).keys()].map((i) => s + i), [...Array(m).keys()].map((j) => s + j));
  } else {
    const w = m + 1;
    const dp = new Uint16Array((n + 1) * w);
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        dp[i * w + j] = na[s + i] === nb[s + j] ? dp[(i + 1) * w + j + 1] + 1 : Math.max(dp[(i + 1) * w + j], dp[i * w + j + 1]);
      }
    }
    let i = 0;
    let j = 0;
    let olds = [];
    let news = [];
    while (i < n || j < m) {
      if (i < n && j < m && na[s + i] === nb[s + j]) { flush(olds, news); olds = []; news = []; i++; j++; }
      else if (i < n && (j >= m || dp[(i + 1) * w + j] >= dp[i * w + j + 1])) olds.push(s + i++);
      else news.push(s + j++);
    }
    flush(olds, news);
  }
  return { marks, removed, upd, add };
}
