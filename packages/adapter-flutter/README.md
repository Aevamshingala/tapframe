# @tapframe/adapter-flutter

The Flutter adapter of the [`tapframe`](https://www.npmjs.com/package/tapframe) CLI. It detects
Flutter projects, checks the Flutter SDK (3.22 or newer), reads the app's name and id, scans plugins
against the shim registry, and runs `flutter build web --release` in the build workspace with plugins
replaced by Tapframe's Dart shims (`dependency_overrides`) and the Roboto fallback font added. It also
provides the dev server command for `tapframe record`.

You normally use it through the CLI (`tapframe doctor`, `tapframe build`), which passes it the Dart
shims and fonts it ships. Installed automatically with `tapframe`.

```ts
import { createFlutterAdapter, detectProject, REGISTRY } from '@tapframe/adapter-flutter';
```

`assets/fonts/` holds `Roboto-Regular.ttf` with its Apache 2.0 `LICENSE.txt` and `NOTICE.md`.

See spec › **Flutter adapter** and **Shims › Flutter plugin map**.

MIT licence.
