import {
  forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState,
  type CSSProperties, type ReactNode
} from 'react';
import {
  createViewer, type OFDDocument, type OFDSource, type Diagnostic,
  type Viewer, type ViewerActions, type ViewerHandle, type ViewerState
} from '../index.js';
import { Toolbar } from './Toolbar.js';

export type OFDViewerRef = ViewerHandle;
export interface ToolbarProps {
  state: ViewerState;
  actions: ViewerActions;
}
export interface OFDViewerProps {
  source: OFDSource | null;
  virtual?: boolean;
  toolbar?: boolean | ((props: ToolbarProps) => ReactNode);
  initialScale?: number;
  className?: string;
  style?: CSSProperties;
  onLoad?: (document: OFDDocument) => void;
  onError?: (error: Error) => void;
  onDiagnostics?: (diagnostics: readonly Diagnostic[]) => void;
  onStateChange?: (state: ViewerState) => void;
}

export const OFDViewer = forwardRef<OFDViewerRef, OFDViewerProps>(function OFDViewer(
  { source, virtual = false, toolbar = true, initialScale = 1, className = '', style, ...callbacks }, ref
) {
  const container = useRef<HTMLDivElement>(null);
  const viewer = useRef<Viewer | null>(null);
  const initial = useRef({ scale: initialScale, virtual });
  const events = useRef(callbacks);
  const [state, setState] = useState<ViewerState>();
  useLayoutEffect(() => { events.current = callbacks; });
  useLayoutEffect(() => {
    const instance = createViewer({ container: container.current!, ...initial.current });
    viewer.current = instance;
    setState(instance.getState());
    instance.on('change', next => {
      setState(next);
      events.current.onStateChange?.(next);
    });
    instance.on('load', doc => events.current.onLoad?.(doc));
    instance.on('error', error => events.current.onError?.(error));
    instance.on('diagnostics', items => events.current.onDiagnostics?.(items));
    return () => {
      viewer.current = null;
      instance.destroy();
    };
  }, []);
  useImperativeHandle(ref, () => viewer.current!, []);
  useEffect(() => { viewer.current?.setVirtual(virtual); }, [virtual]);
  useEffect(() => {
    // The viewer reports load failures through its error event.
    void viewer.current?.load(source).catch(() => {});
  }, [source]);

  const actions = viewer.current;
  const diagnostics = state?.diagnostics ?? [];
  return <section className={`ofd-viewer ${className}`} style={style} aria-label="OFD 文档阅读器">
    {state && actions && (typeof toolbar === 'function'
      ? toolbar({ state, actions })
      : toolbar && <Toolbar state={state} actions={actions} />)}
    {state?.error && <div className="ofd-error" role="alert">{state.error.message}</div>}
    {diagnostics.length > 0 && <details className="ofd-diagnostics"><summary>兼容性提示 · {diagnostics.length}</summary><ul>{diagnostics.map((d, i) => <li key={i}>{d.message}</li>)}</ul></details>}
    <div className="ofd-host" ref={container} hidden={!state?.numPages} />
    {!state?.numPages && <div className="ofd-empty"><span>▤</span><h2>{state?.loading ? '正在打开文档' : '在浏览器中阅读 OFD'}</h2><p>选择一个 .ofd 文件开始预览</p></div>}
  </section>;
});
