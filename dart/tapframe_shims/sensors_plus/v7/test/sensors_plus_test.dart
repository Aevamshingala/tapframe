import 'package:flutter_test/flutter_test.dart';
import 'package:sensors_plus/sensors_plus.dart';
import 'package:sensors_plus/src/tapframe/bridge/bridge.dart' show debugTapframeHost;
import 'package:sensors_plus/src/tapframe/bridge/testing.dart';
import 'package:sensors_plus/src/tapframe/sensors_plus_tapframe.dart';

void main() {
  setUp(TapframeSensors.registerWith);
  tearDown(() => debugTapframeHost = null);

  test('accelerometer: the upright default, at 10 Hz whatever samplingPeriod asks', () async {
    final Stopwatch clock = Stopwatch()..start();
    final List<AccelerometerEvent> events = await accelerometerEventStream(
      samplingPeriod: SensorInterval.gameInterval,
    ).take(3).toList();
    expect(events.first.y, closeTo(9.81, 0.001));
    expect(events.first.x, 0);
    // First reading at once, then every 100 ms.
    expect(clock.elapsedMilliseconds, greaterThanOrEqualTo(190));
  });

  test('options.values sets each sensor; a missing axis keeps its default', () async {
    usePage(RecordingHost(manifest: manifestWith('sensors_plus', 'sensors', <String, Object?>{
      'values': <String, Object?>{
        'gyroscope': <String, Object?>{'x': 0.5, 'z': -1},
        'barometer': <String, Object?>{'pressure': 990},
      },
    })));
    final GyroscopeEvent g = await gyroscopeEventStream().first;
    expect(<double>[g.x, g.y, g.z], <double>[0.5, 0, -1]);
    expect((await barometerEventStream().first).pressure, 990);
    final MagnetometerEvent m = await magnetometerEventStream().first;
    expect(m.y, 22);
    expect((await userAccelerometerEventStream().first).x, 0);
  });

  test('streams are broadcast and stop their timer when the last listener cancels', () async {
    final Stream<GyroscopeEvent> s = gyroscopeEventStream();
    expect(s.isBroadcast, isTrue);
    final GyroscopeEvent a = await s.first;
    final GyroscopeEvent b = await s.first;
    expect(a.x, b.x);
  });
}
