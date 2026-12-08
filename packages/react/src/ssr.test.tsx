// @vitest-environment node
// Server rendering (spec › @tapframe/react): rendering on the server never touches `customElements`
// (or any other browser global), so the component works in Next.js server components and SSR.
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { Tapframe } from './index.js';

const TRAPPED = ['customElements', 'window', 'document', 'HTMLElement'] as const;

afterEach(() => {
  for (const name of TRAPPED) delete (globalThis as Record<string, unknown>)[name];
});

describe('server rendering', () => {
  it('renders <tap-frame> markup without touching browser globals', () => {
    const touched: string[] = [];
    for (const name of TRAPPED)
      Object.defineProperty(globalThis, name, {
        configurable: true,
        get: () => {
          touched.push(name);
          throw new Error(`${name} used during server rendering`);
        },
      });
    const html = renderToString(
      <Tapframe
        src="/demo.tapframe"
        device="pixel-8"
        autoplay="click"
        scale={0.5}
        startPath="/details"
        runtimeOrigin="http://localhost:4281"
        className="demo"
        style={{ maxWidth: 320 }}
        onReady={() => undefined}
        onScreen={() => undefined}
      />,
    );
    expect(touched).toEqual([]);
    expect(html).toBe(
      '<tap-frame class="demo" style="max-width:320px" src="/demo.tapframe" device="pixel-8" autoplay="click" scale="0.5" start-path="/details" runtime-origin="http://localhost:4281"></tap-frame>',
    );
  });

  it('omits unset props and escapes values', () => {
    expect(renderToString(<Tapframe src={'/a.tapframe?x="1"&y=<2>'} />)).toBe(
      '<tap-frame src="/a.tapframe?x=&quot;1&quot;&amp;y=&lt;2&gt;"></tap-frame>',
    );
  });
});
