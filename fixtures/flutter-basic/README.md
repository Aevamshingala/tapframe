# fixtures/flutter-basic

The Flutter app the Tapframe E2E tests build (spec › Testing › Fixture apps): the same screens and
buttons as `fixtures/expo-basic`, using the Flutter plugins the Dart shims cover, plus a long list for
the drag-to-scroll test. It's a standalone Flutter project with exact versions and a committed
`pubspec.lock`. It needs **Flutter 3.50.1** (several shims need Flutter 3.41 or newer).

```sh
flutter pub get                          # once
node ../../packages/cli/dist/bin.js doctor
node ../../packages/cli/dist/bin.js build
node ../../packages/cli/dist/bin.js preview --file dist/<file>.tapframe
```

Home has one button per shim (each writes into the result line), a counter stored with
`shared_preferences` (seeded to 3 by `demo/storage.json`), a fetch of `https://api.fixture.test/hello`
answered from `demo/network.har`, and 60 list rows to drag. `/details` tests routing;
`/settings/delete-account` is excluded in `tapframe.config.json`. There is no "Save image" button:
no Flutter plugin maps to the `media-library` shim in v1.

Semantics are always on (`ensureSemantics()`), so the tests find text in the DOM; ids come from
`Semantics(identifier:)`, read as the `flt-semantics-identifier` attribute.
