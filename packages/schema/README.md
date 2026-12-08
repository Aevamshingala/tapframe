# @tapframe/schema

zod 4 schemas and TypeScript types shared by every Tapframe package: the `.tapframe` manifest and
hashes (format 1), `tapframe.config.json`, bridge messages between the app, runtime and player, and
device presets.

```sh
npm install @tapframe/schema@beta
```

```ts
import { Config, Manifest, BridgeMessage, Devices } from '@tapframe/schema';

const config = Config.parse(JSON.parse(text)); // applies defaults
```

`@tapframe/schema/mini` exports `ManifestMini` and `HashesMini`, built with `zod/mini` for size-bound
code; they accept, reject and default exactly like the main schemas.

ESM and CJS. See spec › **Shared contracts** and **CLI package › tapframe.config.json**.

MIT licence.
