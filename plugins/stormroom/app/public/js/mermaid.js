import { esc } from './core.js';

export let mermaidLoad;
export function getMermaid() {
  mermaidLoad ||= import('https://cdn.jsdelivr.net/npm/mermaid@11.17.2/dist/mermaid.esm.min.mjs')
    .then(({ default: mm }) => {
      mm.initialize({ startOnLoad: false, securityLevel: 'strict', suppressErrorRendering: true,
        theme: matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'default' });
      return mm;
    })
    .catch(() => null);
  return mermaidLoad;
}
export const diagramError = (err, code) => (String(err?.message) === 'offline'
  ? `<pre>${esc(code)}</pre>`
  : `<p class="error small">Diagram error: ${esc(String(err?.message || err).split('\n')[0])}</p><details><summary class="small muted">Source</summary><pre>${esc(code)}</pre></details>`);
export let mermaidQueue = Promise.resolve();
export function renderMermaid(id, code) {
  const run = mermaidQueue.then(async () => {
    const mm = await getMermaid();
    if (!mm) throw new Error('offline');
    try {
      return await mm.render(id, code);
    } catch (err) {
      document.querySelectorAll(`#${id}, #d${id}`).forEach((el) => el.remove());
      throw err;
    }
  });
  mermaidQueue = run.catch(() => {});
  return run;
}
