// @tapframe/player: importing it defines <tap-frame> (ESM), and player.js is the same as an IIFE.
import { TapframeElement } from './element.js';

if (typeof customElements !== 'undefined' && !customElements.get('tap-frame')) {
  customElements.define('tap-frame', TapframeElement);
}

export { TapframeElement };
export type { State } from './lib/state.js';
export type { ErrorCode } from './lib/errors.js';
