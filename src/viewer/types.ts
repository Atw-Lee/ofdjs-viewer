import type { OFDDocument, Diagnostic } from '../core/document.js';
import type { OFDSource } from '../core/archive.js';

export interface ViewerOptions {
  container: HTMLElement;
  virtual?: boolean;
  scale?: number;
}

export type ViewerState = Readonly<{
  pageNumber: number;
  numPages: number;
  scale: number;
  rotation: number;
  virtual: boolean;
  loading: boolean;
  rendering: boolean;
  error: Error | null;
  diagnostics: readonly Diagnostic[];
}>;

export interface ViewerEvents {
  load: OFDDocument;
  change: ViewerState;
  pageChange: ViewerState;
  scaleChange: ViewerState;
  rotationChange: ViewerState;
  renderStart: { pageNumber: number };
  renderEnd: { pageNumber: number };
  diagnostics: readonly Diagnostic[];
  error: Error;
}

export interface ViewerActions {
  prevPage(): void;
  nextPage(): void;
  goToPage(page: number): void;
  setScale(scale: number): void;
  zoomIn(): void;
  zoomOut(): void;
  rotate(degrees: number): void;
  rotateRight(): void;
  rotateLeft(): void;
  fitToWidth(): Promise<void>;
  setVirtual(enabled: boolean): void;
}

export interface ViewerHandle extends ViewerActions {
  getState(): ViewerState;
  getPageNumber(): number;
  getPageCount(): number;
  on<K extends keyof ViewerEvents>(event: K, listener: (data: ViewerEvents[K]) => void): () => void;
}

export interface Viewer extends ViewerHandle {
  load(source: OFDSource | null): Promise<void>;
  destroy(): void;
}
