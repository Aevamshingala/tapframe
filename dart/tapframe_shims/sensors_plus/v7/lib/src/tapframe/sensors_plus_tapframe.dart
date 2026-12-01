// sensors_plus on Tapframe (spec › Shims › sensors): each stream emits a fixed reading at 10 Hz,
// whatever `samplingPeriod` asks for. Readings come from `options.values` (`accelerometer`,
// `userAccelerometer`, `gyroscope`, `magnetometer`: `{ x, y, z }`; `barometer`: `{ pressure }`),
// defaulting to a phone held upright and still.
import 'dart:async';

import 'package:sensors_plus_platform_interface/sensors_plus_platform_interface.dart';

import 'bridge/bridge.dart' as tapframe;

const String _module = 'sensors_plus';

/// Spec › Shims › sensors.
const Duration readingInterval = Duration(milliseconds: 100);

const Map<String, List<double>> defaultReadings = <String, List<double>>{
  'accelerometer': <double>[0, 9.81, 0],
  'userAccelerometer': <double>[0, 0, 0],
  'gyroscope': <double>[0, 0, 0],
  'magnetometer': <double>[0, 22, -42],
};
const double defaultPressure = 1013.25;

/// `options.values.<sensor>` as x, y, z; a missing axis keeps its default.
List<double> reading(String sensor) {
  final Map<String, Object?>? v = tapframe.asMap(
    tapframe.asMap(tapframe.shimOptions('sensors')['values'])?[sensor],
  );
  final List<double> d = defaultReadings[sensor]!;
  return <double>[
    tapframe.asDouble(v?['x']) ?? d[0],
    tapframe.asDouble(v?['y']) ?? d[1],
    tapframe.asDouble(v?['z']) ?? d[2],
  ];
}

double pressure() =>
    tapframe.asDouble(
      tapframe.asMap(tapframe.asMap(tapframe.shimOptions('sensors')['values'])?['barometer'])?['pressure'],
    ) ??
    defaultPressure;

/// A broadcast stream that emits `make()` every [readingInterval] while someone listens.
Stream<T> _readings<T>(String fn, T Function() make) {
  tapframe.logOnce(_module, fn);
  Timer? timer;
  late final StreamController<T> controller;
  controller = StreamController<T>.broadcast(
    onListen: () {
      controller.add(make());
      timer = Timer.periodic(readingInterval, (_) => controller.add(make()));
    },
    onCancel: () => timer?.cancel(),
  );
  return controller.stream;
}

class TapframeSensors extends SensorsPlatform {
  /// Called by Flutter's web plugin registrant before the app's `main`.
  static void registerWith([Object? registrar]) {
    SensorsPlatform.instance = TapframeSensors();
  }

  @override
  Stream<AccelerometerEvent> accelerometerEventStream({
    Duration samplingPeriod = SensorInterval.normalInterval,
  }) => _readings('accelerometerEventStream', () {
    final List<double> r = reading('accelerometer');
    return AccelerometerEvent(r[0], r[1], r[2], DateTime.now());
  });

  @override
  Stream<UserAccelerometerEvent> userAccelerometerEventStream({
    Duration samplingPeriod = SensorInterval.normalInterval,
  }) => _readings('userAccelerometerEventStream', () {
    final List<double> r = reading('userAccelerometer');
    return UserAccelerometerEvent(r[0], r[1], r[2], DateTime.now());
  });

  @override
  Stream<GyroscopeEvent> gyroscopeEventStream({
    Duration samplingPeriod = SensorInterval.normalInterval,
  }) => _readings('gyroscopeEventStream', () {
    final List<double> r = reading('gyroscope');
    return GyroscopeEvent(r[0], r[1], r[2], DateTime.now());
  });

  @override
  Stream<MagnetometerEvent> magnetometerEventStream({
    Duration samplingPeriod = SensorInterval.normalInterval,
  }) => _readings('magnetometerEventStream', () {
    final List<double> r = reading('magnetometer');
    return MagnetometerEvent(r[0], r[1], r[2], DateTime.now());
  });

  @override
  Stream<BarometerEvent> barometerEventStream({
    Duration samplingPeriod = SensorInterval.normalInterval,
  }) => _readings('barometerEventStream', () => BarometerEvent(pressure(), DateTime.now()));
}
