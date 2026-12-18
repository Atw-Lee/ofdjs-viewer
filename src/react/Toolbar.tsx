import type { ToolbarProps } from './index.js';

export function Toolbar({ state, actions }: ToolbarProps) {
  const { pageNumber: page, numPages, virtual, scale, loading, rendering } = state;
  return (
    <div className="ofd-toolbar">
      <span className="ofd-brand">OFD<span>JS</span></span><span className="ofd-divider" />
      <label className="ofd-virtual-toggle"><input type="checkbox" checked={virtual} onChange={e => { actions.setVirtual(e.target.checked); }} />连续显示全部页</label>
      {virtual ? <span>共 {numPages || '—'} 页</span> : <>
      <button aria-label="上一页" disabled={!numPages || page <= 1} onClick={() => actions.prevPage()}>←</button>
      <span className="ofd-pages"><input aria-label="页码" type="number" min={1} max={numPages || 1} value={page} disabled={!numPages} onChange={e => { const n = Number(e.target.value); if (numPages && Number.isInteger(n) && n >= 1 && n <= numPages) actions.goToPage(n); }} /> / {numPages || '—'}</span>
      <button aria-label="下一页" disabled={!numPages || page >= numPages} onClick={() => actions.nextPage()}>→</button></>}
      <span className="ofd-divider" />
      <button aria-label="缩小" disabled={!numPages || scale <= .1} onClick={() => actions.zoomOut()}>−</button>
      <span className="ofd-zoom">{Math.round(scale * 100)}%</span>
      <button aria-label="放大" disabled={!numPages || scale >= 4} onClick={() => actions.zoomIn()}>＋</button>
      <button disabled={!numPages} onClick={() => void actions.fitToWidth()}>适合宽度</button>
      <button aria-label="旋转页面" disabled={!numPages} onClick={() => actions.rotateRight()}>↻</button>
      <span className="ofd-status" role="status">{loading ? '正在读取…' : rendering ? '正在渲染…' : numPages ? 'Canvas · 本地渲染' : '等待打开文件'}</span>
    </div>
  );
}
