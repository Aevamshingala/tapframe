// `noop` shim, built as CommonJS: Metro reads a named import as a property of `module.exports`, so
// the Proxy answers every name. An ES module's exports are fixed at build time and couldn't.
import { createNoopModule } from '../lib/noop.js';

declare const module: { exports: unknown };
module.exports = createNoopModule();
