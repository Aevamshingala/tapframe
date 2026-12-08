# @tapframe/adapter-expo

The Expo / React Native adapter of the [`tapframe`](https://www.npmjs.com/package/tapframe) CLI. It
detects Expo and React Native projects, checks the toolchain (Node, `expo`, the web packages
`react-dom react-native-web @expo/metro-runtime`), reads the app's name and id, scans dependencies
against the shim registry, and runs `expo export --platform web` in the build workspace with native
modules mapped to Tapframe's prebuilt shims. It also provides the dev server command for
`tapframe record`.

You normally use it through the CLI (`tapframe doctor`, `tapframe build`), which passes it the shim
folder it ships. Installed automatically with `tapframe`.

```ts
import { createExpoAdapter, detectors, REGISTRY } from '@tapframe/adapter-expo';
```

See spec › **Expo / React Native adapter** and **Shims › React Native module map**.

MIT licence.
