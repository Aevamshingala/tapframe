'use client';
import { useRef, useState } from 'react';
import { Tapframe, type TapframeElement } from '@tapframe/react';
import { RUNTIME_ORIGIN } from './runtime';

/** <Tapframe> with every callback; each event is listed on the page for the E2E tests. */
export function Demo() {
  const [shown, setShown] = useState(true);
  const [events, setEvents] = useState<string[]>([]);
  const player = useRef<TapframeElement>(null);
  const log = (line: string) => setEvents((list) => [...list, line]);

  return (
    <section>
      <p>
        <button type="button" onClick={() => setShown((s) => !s)}>
          {shown ? 'Hide demo' : 'Show demo'}
        </button>{' '}
        <button type="button" onClick={() => player.current?.stop()} disabled={!shown}>
          Stop demo
        </button>
      </p>
      {shown && (
        <Tapframe
          ref={player}
          src="/demo.tapframe"
          runtimeOrigin={RUNTIME_ORIGIN}
          controls="restart,back"
          className="demo"
          style={{ maxWidth: 360 }}
          onReady={() => log('ready')}
          onStart={() => log('start')}
          onScreen={(path) => log(`screen ${path}`)}
          onEnd={(reason) => log(`end ${reason}`)}
          onError={(code, message) => log(`error ${code}: ${message}`)}
        />
      )}
      <h2>Events</h2>
      <ol id="events">
        {events.map((line, i) => (
          <li key={i}>{line}</li>
        ))}
      </ol>
    </section>
  );
}
