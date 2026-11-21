// client.js: served at /__tapframe/client.js and injected right after session.js (spec › Client script).
import { installClient, type ClientBoot } from './client/install.js';

installClient(window, (window as unknown as { __tapframe_boot?: ClientBoot }).__tapframe_boot);
