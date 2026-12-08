# @tapframe/devices

Device presets (screen size, status and bottom bar heights, look) and generic SVG phone frame
drawings for Tapframe. The player bundles them; the CLI uses them to check `--device`.

```sh
npm install @tapframe/devices@beta
```

```ts
import { devices, DEFAULT_DEVICE, FRAME_COLORS, renderFrameSvg } from '@tapframe/devices';
import presets from '@tapframe/devices/devices.json' with { type: 'json' };
```

ESM and CJS. See spec › **Shared contracts › Device presets**.

MIT licence.
