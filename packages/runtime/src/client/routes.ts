// client.js responsibilities 4–6: route events, excluded routes, player commands.
import { isStartPath } from '../lib/messages.js';

export const EXCLUDED_TOAST = 'Not available in this demo';
/**
 * One navigation can hit the same excluded path more than once (Flutter's Navigator 1 history
 * writes the new route with replaceState, then again with pushState after the first back): each
 * hit still goes back, but the toast shows once per path within this window (DECISIONS M2.6-b).
 */
export const EXCLUDED_TOAST_REPEAT_MS = 1000;

/** The app route for a location: `/app` prefix removed, `__s` (the session id) dropped from the query. */
export function appPath(loc: { pathname: string; search: string; hash: string }): string {
  const path = loc.pathname === '/app' ? '/' : loc.pathname.replace(/^\/app(?=\/)/, '');
  const params = new URLSearchParams(loc.search);
  params.delete('__s');
  const query = params.toString();
  return path + (query ? `?${query}` : '') + loc.hash;
}

/** `path === entry` or `path` starts with `entry + '/'` (no wildcards in Phase 1). Query and hash ignored. */
export function isExcluded(path: string, exclude: readonly string[]): boolean {
  const p = path.replace(/[?#].*$/, '');
  return exclude.some((e) => e !== '' && (p === e || p.startsWith(e.endsWith('/') ? e : `${e}/`)));
}

type Send = (type: string, payload?: unknown) => unknown;
type On = (type: string, fn: (payload: unknown) => void) => unknown;

/**
 * Wraps pushState/replaceState and listens to popstate: sends `app.route` when the path changes,
 * and for an excluded route goes back and shows the toast. Handles `system.back` / `system.navigate`.
 */
export function installRoutes(win: Window, exclude: readonly string[], send: Send, on: On): void {
  const { history } = win;
  let last = appPath(win.location);
  let toasted = { path: '', at: -Infinity };

  const changed = () => {
    const path = appPath(win.location);
    if (path === last) return;
    if (isExcluded(path, exclude)) {
      history.back();
      const now = Date.now();
      if (path !== toasted.path || now - toasted.at >= EXCLUDED_TOAST_REPEAT_MS)
        void send('toast.show', { text: EXCLUDED_TOAST });
      toasted = { path, at: now };
      return;
    }
    last = path;
    void send('app.route', { path });
  };

  const push = history.pushState;
  const replace = history.replaceState;
  history.pushState = function (...args: Parameters<History['pushState']>) {
    push.apply(this, args);
    changed();
  };
  history.replaceState = function (...args: Parameters<History['replaceState']>) {
    replace.apply(this, args);
    changed();
  };
  win.addEventListener('popstate', changed);

  on('system.back', () => history.back());
  on('system.navigate', (payload) => {
    const path = (payload as { path?: unknown } | null)?.path;
    if (!isStartPath(path)) return;
    push.call(history, null, '', `/app${path}`);
    const Pop = (win as Window & typeof globalThis).PopStateEvent;
    win.dispatchEvent(new Pop('popstate', { state: null }));
  });
}
