// geolocator on Tapframe (spec › Shims › location): permission is always granted (while in use),
// the service is on, and every position is `options.coords` (default 51.5072, -0.1276). Reading a
// position shows the status bar's location icon for 2 s (`location.icon`); a position stream emits
// once and keeps the icon on until it's cancelled. Distance and bearing use the interface's maths.
import 'dart:async';

import 'package:geolocator_platform_interface/geolocator_platform_interface.dart';

import 'bridge/bridge.dart' as tapframe;

const String _module = 'geolocator';

const double defaultLatitude = 51.5072;
const double defaultLongitude = -0.1276;
const Duration iconDuration = Duration(seconds: 2);

/// The demo position: `options.coords` (`{ latitude, longitude }`) of the `location` shim.
Position demoPosition() {
  final Map<String, Object?>? c = tapframe.asMap(tapframe.shimOptions('location')['coords']);
  return Position(
    latitude: tapframe.asDouble(c?['latitude']) ?? defaultLatitude,
    longitude: tapframe.asDouble(c?['longitude']) ?? defaultLongitude,
    timestamp: DateTime.now(),
    accuracy: 5,
    altitude: 0,
    altitudeAccuracy: 0,
    heading: 0,
    headingAccuracy: 0,
    speed: 0,
    speedAccuracy: 0,
    hasAccuracy: true,
  );
}

class TapframeGeolocator extends GeolocatorPlatform {
  /// Called by Flutter's web plugin registrant before the app's `main`.
  static void registerWith([Object? registrar]) {
    GeolocatorPlatform.instance = TapframeGeolocator();
  }

  Timer? _iconTimer;
  int _streams = 0;

  void _icon(bool active) => tapframe.emit('location.icon', <String, Object?>{'active': active});

  /// Icon on now, off after [iconDuration] unless a stream still runs.
  void _flashIcon() {
    _icon(true);
    _iconTimer?.cancel();
    _iconTimer = Timer(iconDuration, () {
      if (_streams == 0) _icon(false);
    });
  }

  @override
  Future<LocationPermission> checkPermission() async => LocationPermission.whileInUse;

  @override
  Future<LocationPermission> requestPermission() async {
    tapframe.logOnce(_module, 'requestPermission');
    return LocationPermission.whileInUse;
  }

  @override
  Future<bool> isLocationServiceEnabled() async => true;

  @override
  Future<Position?> getLastKnownPosition({bool forceLocationManager = false}) async {
    tapframe.logOnce(_module, 'getLastKnownPosition');
    return demoPosition();
  }

  @override
  Future<Position> getCurrentPosition({LocationSettings? locationSettings}) async {
    tapframe.logOnce(_module, 'getCurrentPosition');
    _flashIcon();
    return demoPosition();
  }

  @override
  Stream<Position> getPositionStream({LocationSettings? locationSettings}) {
    tapframe.logOnce(_module, 'getPositionStream');
    late final StreamController<Position> controller;
    controller = StreamController<Position>(
      onListen: () {
        _streams++;
        _icon(true);
        controller.add(demoPosition());
      },
      onCancel: () {
        _streams--;
        if (_streams == 0 && !(_iconTimer?.isActive ?? false)) _icon(false);
      },
    );
    return controller.stream;
  }

  @override
  Stream<ServiceStatus> getServiceStatusStream() =>
      Stream<ServiceStatus>.value(ServiceStatus.enabled);

  @override
  Future<LocationAccuracyStatus> requestTemporaryFullAccuracy({required String purposeKey}) async =>
      LocationAccuracyStatus.precise;

  @override
  Future<LocationAccuracyStatus> getLocationAccuracy() async => LocationAccuracyStatus.precise;

  @override
  Future<bool> openAppSettings() async => true;

  @override
  Future<bool> openLocationSettings() async => true;
}
