// flutter_secure_storage on Tapframe (spec › Shims › secure-storage): an in-memory key/value map
// seeded from the `secureStorage` map of `seed/storage.json`, separate from `storage`. The
// platform options (Android, Apple, web, …) are accepted and ignored.
import 'package:flutter_secure_storage_platform_interface/flutter_secure_storage_platform_interface.dart';

import 'bridge/bridge.dart' as tapframe;

const String _module = 'flutter_secure_storage';

class TapframeSecureStorage extends FlutterSecureStoragePlatform {
  TapframeSecureStorage([Map<String, String>? seed])
    : _data = Map<String, String>.of(seed ?? tapframe.seedStorage('secureStorage'));

  /// Called by Flutter's web plugin registrant before the app's `main`.
  static void registerWith([Object? registrar]) {
    FlutterSecureStoragePlatform.instance = TapframeSecureStorage();
  }

  final Map<String, String> _data;

  @override
  Future<void> write({
    required String key,
    required String value,
    required Map<String, String> options,
  }) async {
    tapframe.logOnce(_module, 'write');
    _data[key] = value;
  }

  @override
  Future<String?> read({required String key, required Map<String, String> options}) async {
    tapframe.logOnce(_module, 'read');
    return _data[key];
  }

  @override
  Future<bool> containsKey({required String key, required Map<String, String> options}) async {
    tapframe.logOnce(_module, 'containsKey');
    return _data.containsKey(key);
  }

  @override
  Future<void> delete({required String key, required Map<String, String> options}) async {
    tapframe.logOnce(_module, 'delete');
    _data.remove(key);
  }

  @override
  Future<Map<String, String>> readAll({required Map<String, String> options}) async {
    tapframe.logOnce(_module, 'readAll');
    return Map<String, String>.of(_data);
  }

  @override
  Future<void> deleteAll({required Map<String, String> options}) async {
    tapframe.logOnce(_module, 'deleteAll');
    _data.clear();
  }
}
