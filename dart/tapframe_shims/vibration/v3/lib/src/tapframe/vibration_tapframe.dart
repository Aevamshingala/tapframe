// vibration on Tapframe (spec › Shims › haptics): every vibration tells the player
// (`haptics.impact`), which shakes the phone. The strength follows the amplitude (1–255): up to
// 85 light, 170 and above heavy, otherwise medium. Patterns and presets count as one impact.
import 'package:vibration_platform_interface/vibration_platform_interface.dart';

import 'bridge/bridge.dart' as tapframe;

const String _module = 'vibration';

/// The `haptics.impact` style for an amplitude (-1: the device default, medium).
String impactStyle(int amplitude) {
  if (amplitude >= 170) return 'heavy';
  if (amplitude >= 1 && amplitude <= 85) return 'light';
  return 'medium';
}

class TapframeVibration extends VibrationPlatform {
  /// Called by Flutter's web plugin registrant before the app's `main`.
  static void registerWith([Object? registrar]) {
    VibrationPlatform.instance = TapframeVibration();
  }

  @override
  Future<bool> hasVibrator() async => true;

  @override
  Future<bool> hasAmplitudeControl() async => true;

  @override
  Future<bool> hasCustomVibrationsSupport() async => true;

  @override
  Future<void> vibrate({
    int duration = 500,
    List<int> pattern = const <int>[],
    int repeat = -1,
    List<int> intensities = const <int>[],
    int amplitude = -1,
    double sharpness = 0.5,
  }) async {
    tapframe.logOnce(_module, 'vibrate');
    final int strongest = intensities.isEmpty
        ? amplitude
        : intensities.reduce((int a, int b) => a > b ? a : b);
    tapframe.emit('haptics.impact', <String, Object?>{'style': impactStyle(strongest)});
  }

  @override
  Future<void> cancel() async {
    tapframe.logOnce(_module, 'cancel');
  }
}
