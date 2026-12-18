import { getDocument, type OFDDocument } from '../core/document.js';
import { renderPages } from './pages.js';
import type { Viewer, ViewerEvents, ViewerOptions, ViewerState } from './types.js';
export type * from './types.js';

function clampScale(value: number) {
  return Math.max(.1, Math.min(4, value));
}

export function createViewer({ container, virtual = false, scale = 1 }: ViewerOptions): Viewer {
  const stage = document.createElement('div');
  stage.className = 'ofd-stage';
  // Essential layout also works without the optional React stylesheet.
  Object.assign(stage.style, { position: 'relative', overflow: 'auto', height: '100%', boxSizing: 'border-box' });
  container.append(stage);

  let state: ViewerState = {
    pageNumber: 1, numPages: 0, virtual, scale: Number.isFinite(scale) ? clampScale(scale) : 1,
    rotation: 0, loading: false, rendering: false, error: null, diagnostics: []
  };
  let doc: OFDDocument | undefined;
  let request: AbortController | undefined;
  let pages: ReturnType<typeof renderPages> | undefined;
  let destroyed = false;
  type Event = keyof ViewerEvents;
  const listeners: { [K in Event]: Set<(payload: ViewerEvents[K]) => void> } = {
    change: new Set(), load: new Set(), pageChange: new Set(), scaleChange: new Set(),
    rotationChange: new Set(), renderStart: new Set(), renderEnd: new Set(),
    diagnostics: new Set(), error: new Set()
  };
  function on<K extends Event>(event: K, listener: (payload: ViewerEvents[K]) => void) {
    const group = listeners[event];
    group.add(listener);
    return () => { group.delete(listener); };
  }
  function emit<K extends Event>(event: K, data: ViewerEvents[K]) {
    listeners[event].forEach(listener => listener(data));
  }
  function update(patch: Partial<ViewerState>) {
    const before = state;
    state = { ...state, ...patch };
    stage.setAttribute('aria-busy', String(state.loading || state.rendering));
    emit('change', state);
    if (before.pageNumber !== state.pageNumber) emit('pageChange', state);
    if (before.scale !== state.scale) emit('scaleChange', state);
    if (before.rotation !== state.rotation) emit('rotationChange', state);
  }
  function fail(reason: unknown) {
    const error = reason instanceof Error ? reason : new Error(String(reason));
    update({ error, loading: false });
    emit('error', error);
    return error;
  }
  function redraw(patch: Partial<ViewerState>) {
    if (destroyed) return;
    pages?.dispose();
    pages = undefined;
    update(doc ? { ...patch, rendering: true, error: null } : patch);
    if (!doc || pages) return;
    const loaded = doc;
    pages = renderPages(loaded, stage, state, {
      page(pageNumber) {
        if (pageNumber !== state.pageNumber) update({ pageNumber });
      },
      busy(rendering) {
        if (rendering !== state.rendering) update({ rendering });
      },
      start: pageNumber => emit('renderStart', { pageNumber }),
      rendered(pageNumber) {
        const diagnostics = [...loaded.diagnostics];
        update({ diagnostics });
        emit('diagnostics', diagnostics);
        emit('renderEnd', { pageNumber });
      },
      failed: fail
    });
  }
  function clear() {
    request?.abort();
    pages?.dispose();
    pages = undefined;
    doc?.destroy();
    doc = undefined;
  }
  const load: Viewer['load'] = async source => {
    if (destroyed) throw new Error('Viewer destroyed');
    clear();
    request = new AbortController();
    const { signal } = request;
    update({ loading: source !== null, rendering: false, numPages: 0, pageNumber: 1, error: null, diagnostics: [] });
    if (source === null) return;
    let result: OFDDocument;
    try {
      result = await getDocument(source, { signal });
    } catch (error) {
      if (signal.aborted) return;
      throw fail(error);
    }
    if (signal.aborted) { result.destroy(); return; }
    doc = result;
    redraw({ loading: false, numPages: doc.numPages });
    if (!signal.aborted) emit('load', result);
  };
  function goToPage(pageNumber: number) {
    if (!doc || !Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > doc.numPages) return;
    if (state.virtual && pages) {
      if (pageNumber !== state.pageNumber) update({ pageNumber });
      pages?.jump(pageNumber);
    } else if (pageNumber !== state.pageNumber) redraw({ pageNumber });
  }
  function setScale(value: number) {
    if (Number.isFinite(value) && value > 0 && clampScale(value) !== state.scale) redraw({ scale: clampScale(value) });
  }
  function rotate(degrees: number) {
    if (!Number.isFinite(degrees) || degrees % 90 || degrees % 360 === 0) return;
    redraw({ rotation: ((state.rotation + degrees) % 360 + 360) % 360 });
  }
  async function fitToWidth() {
    if (!doc) return;
    const loaded = doc, { pageNumber } = state;
    try {
      const page = await loaded.getPage(pageNumber);
      if (doc !== loaded || pageNumber !== state.pageNumber) return;
      const style = getComputedStyle(stage);
      const width = stage.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      setScale(width / page.getViewport({ rotation: state.rotation }).width);
    } catch (error) {
      if (doc === loaded) fail(error);
    }
  }
  return {
    load, on, goToPage, setScale, rotate, fitToWidth,
    getState: () => state,
    getPageNumber: () => state.pageNumber,
    getPageCount: () => state.numPages,
    prevPage: () => goToPage(state.pageNumber - 1),
    nextPage: () => goToPage(state.pageNumber + 1),
    zoomIn: () => setScale(state.scale + .25),
    zoomOut: () => setScale(Math.max(.1, state.scale - .25)),
    rotateRight: () => rotate(90),
    rotateLeft: () => rotate(-90),
    setVirtual(enabled) {
      if (enabled !== state.virtual) redraw({ virtual: enabled });
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      clear();
      stage.remove();
      for (const group of Object.values(listeners)) group.clear();
    }
  };
}
