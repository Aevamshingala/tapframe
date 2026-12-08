# fixtures/expo-monorepo

The monorepo Expo app the Tapframe E2E tests build (M3.3). It's a standalone npm workspace (not a pnpm
workspace package of the Tapframe repo): one `npm ci` here hoists every dependency of `apps/demo` to
this folder's `node_modules`, and links `packages/greeting` there (a junction on Windows).

```sh
npm ci                                   # once, in this folder
cd apps/demo
node ../../../../packages/cli/dist/bin.js doctor
node ../../../../packages/cli/dist/bin.js build
node ../../../../packages/cli/dist/bin.js preview --file dist/<file>.tapframe
```

Home shows a string from the workspace package, a Haptics button (an `expo-haptics` shim resolved from
the hoisted `node_modules`) and a counter stored with AsyncStorage (seeded to 3 by
`apps/demo/demo/storage.json`). The dependency versions match `fixtures/expo-basic`.
