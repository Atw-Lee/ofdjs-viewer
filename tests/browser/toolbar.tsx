import React, { useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { OFDViewer, type OFDViewerRef } from '../../src/react/index';

function Example() {
  const ref = useRef<OFDViewerRef>(null);
  const [custom, setCustom] = useState(false);
  const [page, setPage] = useState(0);
  return <>
    <button onClick={() => ref.current?.nextPage()}>External next</button>
    <button onClick={() => setCustom(true)}>Show custom</button>
    <output>{page}</output>
    <OFDViewer ref={ref} source="/sample.ofd" style={{ height: 500 }}
      onStateChange={state => setPage(state.pageNumber)}
      toolbar={custom && (({ state, actions }) =>
        <button disabled={state.pageNumber === 1} onClick={actions.prevPage}>
          Back {state.pageNumber}/{state.numPages}
        </button>)}
    />
  </>;
}
const host = document.createElement('div');
document.body.replaceChildren(host);
createRoot(host).render(<React.StrictMode><Example /></React.StrictMode>);
