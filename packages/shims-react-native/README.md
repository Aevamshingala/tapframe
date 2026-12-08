# @tapframe/shims-react-native (internal)

Not published to npm for now. Web stand-ins for React Native native modules, one prebuilt entry per
shim (`auth`, `biometrics`, `camera`, `filesystem`, `haptics`, `location`, `media-library`,
`notifications`, `purchases`, `sensors`, `share`, `storage`, `noop`, …). They talk to the player
through `@tapframe/bridge-client`, which is bundled in; `react` and `react-native` come from the app.

The CLI copies `dist/` into its `assets/rn-shims/`, and the Expo adapter maps each module in its
registry (`@tapframe/adapter-expo` › `REGISTRY`) to one of these files during `tapframe build`.

```sh
pnpm --filter @tapframe/shims-react-native build
pnpm --filter @tapframe/shims-react-native test
```

See spec › **Shims** (ids and behaviour, React Native module map, writing a new shim).
