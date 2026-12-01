/// Optional in-app package (spec › Flutter adapter › tapframe_flutter).
library;

/// What the app can ask about the demo.
class Tapframe {
  Tapframe._();

  /// True in a Tapframe build: `tapframe build` passes `--dart-define=TAPFRAME=true`. A constant,
  /// so code behind `if (Tapframe.isDemo)` is left out of normal builds.
  static const bool isDemo = bool.fromEnvironment('TAPFRAME');
}
