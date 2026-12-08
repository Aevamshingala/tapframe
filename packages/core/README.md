# @tapframe/core

Building blocks the [`tapframe`](https://www.npmjs.com/package/tapframe) CLI uses: pack and unpack
`.tapframe` files (zip with `manifest.json` first, plus `hashes.json`), SHA-256 hashing, loading and
validating `tapframe.config.json`, the temporary build workspace, injecting the client scripts into
`index.html`, and cleaning and scanning seed data (HAR files, storage) for secrets. Also the
`Adapter` interface the framework adapters implement.

Most people want the CLI, not this package.

```sh
npm install @tapframe/core@beta
```

```ts
import { loadConfig, pack, unpack, sha256Hex } from '@tapframe/core';
import { readZip } from '@tapframe/core/zip'; // zip reading with safety limits
import { harKey } from '@tapframe/core/har-key'; // request keys used for network replay
```

ESM and CJS. See spec › **Shared contracts** (file layout, manifest) and **CLI package › Build
pipeline**.

MIT licence.
