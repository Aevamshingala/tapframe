# fixtures/expo-basic

The Expo app the Tapframe E2E tests build (spec › Testing › Fixture apps). It's a standalone npm project
(not a pnpm workspace package), like a user's app.

```sh
npm ci                                   # once
node ../../packages/cli/dist/bin.js doctor
node ../../packages/cli/dist/bin.js build
node ../../packages/cli/dist/bin.js preview --file dist/<file>.tapframe
```

Home has one button per shim (each writes into the result line), a counter stored with AsyncStorage
(seeded to 3 by `demo/storage.json`), and a fetch of `https://api.fixture.test/hello` answered from
`demo/network.har`. `/details` tests routing; `/settings/delete-account` is excluded in
`tapframe.config.json`.
