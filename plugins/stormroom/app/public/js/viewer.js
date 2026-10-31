import { $ } from './core.js';

export const view = { scale: 1, x: 0, y: 0, gestures: false, base: 1, drag: null };
export function applyView() {
  $('#canvas').style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.scale})`;
  $('#vzoom').textContent = `${Math.round(view.scale * 100)}%`;
}
export function zoomAt(factor, cx, cy) {
  const scale = Math.min(10, Math.max(0.1, view.scale * factor));
  const k = scale / view.scale;
  view.x = cx - (cx - view.x) * k;
  view.y = cy - (cy - view.y) * k;
  view.scale = scale;
  applyView();
}
export function zoomCenter(factor) {
  const r = $('#stage').getBoundingClientRect();
  zoomAt(factor, r.width / 2, r.height / 2);
}
export function fitView() {
  const r = $('#stage').getBoundingClientRect();
  const svg = $('#canvas svg');
  const w = Number(svg.getAttribute('width')) || svg.getBBox().width;
  const h = Number(svg.getAttribute('height')) || svg.getBBox().height;
  view.scale = Math.min(r.width / w, r.height / h) * 0.95;
  view.x = (r.width - w * view.scale) / 2;
  view.y = (r.height - h * view.scale) / 2;
  applyView();
}
export function openViewer(title, svgHtml) {
  $('#vtitle').textContent = title || 'Timeline';
  $('#canvas').innerHTML = svgHtml;
  const svg = $('#canvas svg');
  const vb = svg.viewBox?.baseVal;
  if (vb?.width) {
    svg.setAttribute('width', vb.width);
    svg.setAttribute('height', vb.height);
  }
  svg.style.maxWidth = 'none';
  $('#viewer').classList.add('on');
  fitView();
}
export function closeViewer() {
  $('#viewer').classList.remove('on');
  $('#canvas').innerHTML = '';
}
export function viewerKey(e) {
  if (e.key === 'Escape') return closeViewer();
  if (e.key === '+' || e.key === '=') return zoomCenter(1.25);
  if (e.key === '-') return zoomCenter(0.8);
  if (e.key === '0') return fitView();
}

export const stage = $('#stage');
export const stagePoint = (e) => {
  const r = stage.getBoundingClientRect();
  return [e.clientX - r.left, e.clientY - r.top];
};
export const endDrag = () => { view.drag = null; stage.classList.remove('drag'); };
// Listeners and timers, started by main.js once every module is loaded.
export function init() {
  stage.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) {
      if (!view.gestures) zoomAt(Math.exp(-e.deltaY * 0.01), ...stagePoint(e));
    } else {
      view.x -= e.deltaX;
      view.y -= e.deltaY;
      applyView();
    }
  }, { passive: false });
  stage.addEventListener('gesturestart', (e) => { e.preventDefault(); view.gestures = true; view.base = view.scale; });
  stage.addEventListener('gesturechange', (e) => { e.preventDefault(); zoomAt((view.base * e.scale) / view.scale, ...stagePoint(e)); });
  stage.addEventListener('pointerdown', (e) => {
    view.drag = { x: e.clientX - view.x, y: e.clientY - view.y };
    stage.setPointerCapture(e.pointerId);
    stage.classList.add('drag');
  });
  stage.addEventListener('pointermove', (e) => {
    if (!view.drag) return;
    view.x = e.clientX - view.drag.x;
    view.y = e.clientY - view.drag.y;
    applyView();
  });
  stage.addEventListener('pointerup', endDrag);
  stage.addEventListener('pointercancel', endDrag);
  document.querySelector('.vbar').addEventListener('click', (e) => {
    const z = e.target.closest('button')?.dataset.z;
    if (z === 'in') zoomCenter(1.25);
    if (z === 'out') zoomCenter(0.8);
    if (z === 'fit') fitView();
    if (z === 'close') closeViewer();
  });
  document.addEventListener('click', (e) => {
    const div = e.target.closest('.diagram.zoomable');
    if (!div || e.target.closest('#viewer') || e.target.closest('.ref') || e.target.closest('[data-png]')) return;
    if (div) openViewer(div.dataset.title, div.querySelector('svg').outerHTML);
  });

}
