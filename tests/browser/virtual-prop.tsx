import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { OFDViewer } from '../../src/react/index';

function Example() {
  const [enabled, setEnabled] = useState(true);
  return <>
    <button onClick={() => setEnabled(!enabled)}>Toggle virtual</button>
    <OFDViewer source="/sample.ofd" virtual={enabled} style={{ height: 500 }} />
  </>;
}
const host = document.createElement('div');
document.body.replaceChildren(host);
createRoot(host).render(<Example />);
