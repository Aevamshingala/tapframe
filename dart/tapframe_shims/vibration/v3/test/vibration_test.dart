import 'package:flutter_test/flutter_test.dart';
import 'package:vibration/src/tapframe/bridge/bridge.dart' show debugTapframeHost;
import 'package:vibration/src/tapframe/bridge/testing.dart';
import 'package:vibration/src/tapframe/vibration_tapframe.dart';
import 'package:vibration/vibration.dart';
import 'package:vibration/vibration_presets.dart';

void main() {
  late RecordingHost page;
  setUp(() {
    page = usePage(RecordingHost());
    TapframeVibration.registerWith();
  });
  tearDown(() => debugTapframeHost = null);

  test('every vibration is one haptics.impact; amplitude sets the style', () async {
    await Vibration.vibrate();
    await Vibration.vibrate(amplitude: 40);
    await Vibration.vibrate(amplitude: 255);
    await Vibration.vibrate(pattern: <int>[0, 100, 50, 100], intensities: <int>[0, 60, 0, 60]);
    await Vibration.vibrate(preset: VibrationPreset.singleShortBuzz);
    expect(page.types, List<String>.filled(5, 'haptics.impact'));
    expect(page.sent.map((Sent s) => s.payload['style']), <String>[
      'medium',
      'light',
      'heavy',
      'light',
      'heavy', // singleShortBuzz: intensity 255
    ]);
  });

  test('the device can vibrate with amplitude control; cancel sends nothing', () async {
    expect(await Vibration.hasVibrator(), isTrue);
    expect(await Vibration.hasAmplitudeControl(), isTrue);
    expect(await Vibration.hasCustomVibrationsSupport(), isTrue);
    await Vibration.cancel();
    expect(page.sent, isEmpty);
  });
}
