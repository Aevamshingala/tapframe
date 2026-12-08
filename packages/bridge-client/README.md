# @tapframe/bridge-client (internal)

Not published to npm for now. The tiny library shims use to talk to the player: it sends bridge
messages (`haptics.*`, `share.open`, `purchase.sheet`, …) from the app inside the runtime iframe and
waits for replies with timeouts. The React Native shims bundle it at build time; the Dart shims carry
a synced copy of the same protocol (`dart/tool/sync-bridge.mjs`).

```sh
pnpm --filter @tapframe/bridge-client build
pnpm --filter @tapframe/bridge-client test
```

See spec › **Shared contracts › Bridge messages**.
