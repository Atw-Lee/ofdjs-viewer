import type { OFDDocument, RenderTask, Viewport } from '../index.js';

import type { ViewerState } from './types.js';

export function renderPages(doc: OFDDocument, stage: HTMLElement, options: ViewerState,
  hooks: {
    page: (n: number) => void;
    busy: (value: boolean) => void;
    start: (n: number) => void;
    rendered: (n: number) => void;
    failed: (error: unknown) => void;
  }) {
  const { virtual, pageNumber } = options;
  let target = pageNumber;
  let pinnedTop = -1;
  const slots: HTMLElement[] = [];
  const active = new Set<number>();
  let pending: number[] = [], stopped = false, running = false;
  let task: RenderTask | undefined, drawing = -1;

  function size(slot: HTMLElement, viewport: Viewport) {
    slot.style.width = viewport.width + 'px';
    slot.style.height = viewport.height + 'px';
  }
  function release(slot: HTMLElement) {
    const canvas = slot.querySelector('canvas');
    if (canvas) canvas.width = 0;
    slot.replaceChildren();
  }
  // Page offsets are relative to the positioned scroll container.
  function pageAt(y: number) {
    let lo = 0, hi = slots.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (slots[mid].offsetTop + slots[mid].offsetHeight <= y) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }
  function update() {
    if (stopped || !slots.length) return;
    const first = pageAt(stage.scrollTop), last = pageAt(stage.scrollTop + stage.clientHeight);
    if (stage.scrollTop !== pinnedTop) {
      pinnedTop = -1;
      if (virtual) hooks.page(first + 1);
    }
    if (stopped) return;
    for (const i of active) {
      if (i >= first - 1 && i <= last + 1) continue;
      if (drawing === i) task?.cancel();
      release(slots[i]);
      active.delete(i);
    }
    pending = [];
    for (let i = first; i <= last; i++) if (!active.has(i)) pending.push(i);
    for (const i of [last + 1, first - 1]) if (slots[i] && !active.has(i)) pending.push(i);
    if (!running && pending.length) void draw();
  }
  async function draw() {
    running = true;
    hooks.busy(true);
    while (!stopped && pending.length) {
      const i = pending.shift()!;
      drawing = i;
      active.add(i);
      const slot = slots[i];
      try {
        const n = virtual ? i + 1 : pageNumber;
        hooks.start(n);
        if (stopped) return;
        const page = await doc.getPage(n);
        if (stopped || !active.has(i)) continue;
        const viewport = page.getViewport(options);
        size(slot, viewport);
        const canvas = document.createElement('canvas');
        canvas.style.display = 'block';
        canvas.className = 'ofd-canvas';
        canvas.setAttribute('aria-label', `第 ${n} 页`);
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Canvas 2D unavailable');
        task = page.render({ canvasContext: ctx, viewport });
        await task.promise;
        if (stopped || !active.has(i)) { canvas.width = 0; continue; }
        slot.append(canvas);
        hooks.rendered(n);
      } catch (error) {
        if (!stopped && active.has(i)) {
          slot.textContent = `第 ${virtual ? i + 1 : pageNumber} 页渲染失败`;
          hooks.failed(error);
        }
      } finally {
        task = undefined;
        drawing = -1;
        update();
      }
      if (pending.length) await new Promise(resolve => setTimeout(resolve, 0));
    }
    running = false;
    if (!stopped) hooks.busy(false);
  }
  const observer = new ResizeObserver(update);
  function jump(n: number) {
    target = n;
    if (!slots.length || stopped) return;
    stage.scrollTop = slots[virtual ? n - 1 : 0].offsetTop - slots[0].offsetTop;
    pinnedTop = stage.scrollTop;
    update();
  }
  void doc.getPage(pageNumber).then(page => {
    if (stopped) return;
    const estimate = page.getViewport(options);
    const fragment = document.createDocumentFragment();
    for (let i = 0; i < (virtual ? doc.numPages : 1); i++) {
      const slot = document.createElement('div');
      slot.className = virtual ? 'ofd-slot' : 'ofd-single';
      slot.style.margin = i ? '20px auto 0' : '0 auto';
      size(slot, estimate);
      slots.push(slot);
      fragment.append(slot);
    }
    stage.append(fragment);
    jump(target);
    if (stopped || !virtual) return;
    stage.addEventListener('scroll', update);
    observer.observe(stage);
  }).catch(error => { if (!stopped) { hooks.busy(false); hooks.failed(error); } });
  function dispose() {
    stopped = true;
    observer.disconnect();
    stage.removeEventListener('scroll', update);
    task?.cancel();
    for (const i of active) release(slots[i]);
    stage.replaceChildren();
  }
  return { dispose, jump };
}
