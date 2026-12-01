import 'dart:async';

import 'package:fake_async/fake_async.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:geolocator/geolocator.dart';
import 'package:geolocator/src/tapframe/bridge/bridge.dart' show debugTapframeHost;
import 'package:geolocator/src/tapframe/bridge/testing.dart';
import 'package:geolocator/src/tapframe/geolocator_tapframe.dart';

void main() {
  late RecordingHost page;
  setUp(() {
    page = usePage(RecordingHost());
    TapframeGeolocator.registerWith();
  });
  tearDown(() => debugTapframeHost = null);

  test('permission granted while in use, service on, precise', () async {
    expect(await Geolocator.checkPermission(), LocationPermission.whileInUse);
    expect(await Geolocator.requestPermission(), LocationPermission.whileInUse);
    expect(await Geolocator.isLocationServiceEnabled(), isTrue);
    expect(await Geolocator.getLocationAccuracy(), LocationAccuracyStatus.precise);
    expect(await Geolocator.getServiceStatusStream().first, ServiceStatus.enabled);
  });

  test('getCurrentPosition: the default London position; the icon shows for 2 s', () {
    fakeAsync((FakeAsync async) {
      Position? p;
      Geolocator.getCurrentPosition(
        locationSettings: AndroidSettings(accuracy: LocationAccuracy.high),
      ).then((Position v) => p = v);
      async.flushMicrotasks();
      expect(p!.latitude, 51.5072);
      expect(p!.longitude, -0.1276);
      expect(page.sent.single.payload, <String, Object?>{'active': true});
      async.elapse(const Duration(milliseconds: 1999));
      expect(page.sent, hasLength(1));
      async.elapse(const Duration(milliseconds: 1));
      expect(page.sent.last.payload, <String, Object?>{'active': false});
    });
  });

  test('options.coords; a stream emits once and keeps the icon on until cancelled', () async {
    page = usePage(RecordingHost(manifest: manifestWith('geolocator', 'location', <String, Object?>{
      'coords': <String, Object?>{'latitude': 48.8566, 'longitude': 2.3522},
    })));
    expect((await Geolocator.getLastKnownPosition())!.latitude, 48.8566);
    final List<Position> seen = <Position>[];
    final StreamSubscription<Position> sub = Geolocator.getPositionStream(
      locationSettings: const LocationSettings(distanceFilter: 10),
    ).listen(seen.add);
    await Future<void>.delayed(Duration.zero);
    expect(seen.single.longitude, 2.3522);
    expect(page.sent.last.payload, <String, Object?>{'active': true});
    await sub.cancel();
    expect(page.sent.last.payload, <String, Object?>{'active': false});
  });

  test("distance and bearing use the interface's maths; settings types are exported", () {
    expect(Geolocator.distanceBetween(51.5072, -0.1276, 48.8566, 2.3522), closeTo(343000, 2000));
    expect(Geolocator.bearingBetween(0, 0, 0, 1), closeTo(90, 0.001));
    expect(AppleSettings(activityType: ActivityType.fitness), isA<LocationSettings>());
    expect(WebSettings(maximumAge: Duration.zero), isA<LocationSettings>());
  });
}
