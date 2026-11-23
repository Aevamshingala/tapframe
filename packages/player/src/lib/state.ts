// Player state machine (spec › Player › JavaScript API `state`, Lifecycle).

export type State = 'idle' | 'loading' | 'running' | 'ended' | 'error';
export type Transition = 'start' | 'loaded' | 'fail' | 'end' | 'restart' | 'stop';

const TABLE: Record<State, Partial<Record<Transition, State>>> = {
  idle: { start: 'loading', fail: 'error', stop: 'idle' },
  loading: { loaded: 'running', fail: 'error', stop: 'idle' },
  running: { end: 'ended', restart: 'loading', fail: 'error', stop: 'idle' },
  ended: { start: 'loading', restart: 'loading', stop: 'idle' },
  error: { start: 'loading', restart: 'loading', stop: 'idle', fail: 'error' },
};

/** The next state, or null when the transition isn't allowed from `state`. */
export function nextState(state: State, t: Transition): State | null {
  return TABLE[state][t] ?? null;
}
