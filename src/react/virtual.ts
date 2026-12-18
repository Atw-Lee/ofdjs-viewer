import type { OFDDocument, RenderTask, Viewport } from '../index.js';

export function virtualPages(doc: OFDDocument, stage: HTMLElement, host: HTMLElement,
  options: { scale: number; rotation: number }, current: { current: number },
  busy: (value: boolean) => void, rendered: () => void, failed: (error: unknown) => void) {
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
    current.current = first + 1;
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
    busy(true);
    while (!stopped && pending.length) {
      const i = pending.shift()!;
      drawing = i;
      active.add(i);
      const slot = slots[i];
      try {
        const page = await doc.getPage(i + 1);
        if (stopped || !active.has(i)) continue;
        const viewport = page.getViewport(options);
        size(slot, viewport);
        const canvas = document.createElement('canvas');
        canvas.className = 'ofd-canvas';
        canvas.setAttribute('aria-label', `第 ${i + 1} 页`);
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Canvas 2D unavailable');
        task = page.render({ canvasContext: ctx, viewport });
        await task.promise;
        if (stopped || !active.has(i)) { canvas.width = 0; continue; }
        slot.append(canvas);
        rendered();
      } catch (error) {
        if (!stopped && active.has(i)) {
          slot.textContent = `第 ${i + 1} 页渲染失败`;
          failed(error);
        }
      } finally {
        task = undefined;
        drawing = -1;
        update();
      }
      if (pending.length) await new Promise(resolve => setTimeout(resolve, 0));
    }
    running = false;
    if (!stopped) busy(false);
  }
  const observer = new ResizeObserver(update);
  busy(true);
  void doc.getPage(current.current).then(page => {
    if (stopped) return;
    const estimate = page.getViewport(options);
    const fragment = document.createDocumentFragment();
    for (let i = 0; i < doc.numPages; i++) {
      const slot = document.createElement('div');
      slot.className = 'ofd-slot';
      size(slot, estimate);
      slots.push(slot);
      fragment.append(slot);
    }
    host.append(fragment);
    stage.scrollTop = slots[current.current - 1].offsetTop - slots[0].offsetTop;
    stage.addEventListener('scroll', update);
    observer.observe(stage);
    update();
  }).catch(error => { if (!stopped) { busy(false); failed(error); } });
  return () => {
    stopped = true;
    observer.disconnect();
    stage.removeEventListener('scroll', update);
    task?.cancel();
    for (const i of active) release(slots[i]);
    host.replaceChildren();
  };
}
