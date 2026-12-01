// shared_preferences on Tapframe (spec › Shims › storage): an in-memory store seeded from the
// `storage` map of `seed/storage.json`, for both the legacy `SharedPreferences` and the newer
// `SharedPreferencesAsync` / `WithCache` APIs. Nothing reaches the browser's storage; a reset
// reloads the page and starts from the seeds again.
import 'dart:convert';

import 'package:shared_preferences_platform_interface/in_memory_shared_preferences_async.dart';
import 'package:shared_preferences_platform_interface/shared_preferences_async_platform_interface.dart';
import 'package:shared_preferences_platform_interface/shared_preferences_platform_interface.dart';
import 'package:shared_preferences_platform_interface/types.dart';

import 'bridge/bridge.dart' as tapframe;

const String _module = 'shared_preferences';

/// `SharedPreferences` (legacy) stores keys with this prefix unless the app calls `setPrefix`.
const String legacyPrefix = 'flutter.';

/// A seed value as the app reads it: seeds are strings (DECISIONS C7), so JSON numbers, booleans
/// and string lists become typed values (`"3"` → 3, `"true"` → true, `'["a"]'` → ['a']); anything
/// else, including JSON strings and objects, stays the text as written.
Object seedValue(String raw) {
  try {
    final Object? v = jsonDecode(raw);
    if (v is bool || v is int || v is double) return v!;
    if (v is List && v.every((Object? e) => e is String)) return v.cast<String>().toList();
  } catch (_) {
    // not JSON: the text
  }
  return raw;
}

/// The seeds by key, typed with [seedValue].
Map<String, Object> seededValues() => tapframe
    .seedStorage('storage')
    .map((String k, String v) => MapEntry<String, Object>(k, seedValue(v)));

class TapframeSharedPreferences {
  /// Called by Flutter's web plugin registrant before the app's `main`.
  static void registerWith([Object? registrar]) {
    final Map<String, Object> seeds = seededValues();
    SharedPreferencesStorePlatform.instance = _LegacyStore(<String, Object>{
      for (final MapEntry<String, Object> e in seeds.entries) '$legacyPrefix${e.key}': e.value,
    });
    SharedPreferencesAsyncPlatform.instance = _AsyncStore(seeds);
  }
}

class _LegacyStore extends InMemorySharedPreferencesStore {
  _LegacyStore(Map<String, Object> data) : super.withData(data);

  @override
  Future<Map<String, Object>> getAllWithParameters(GetAllParameters parameters) {
    tapframe.logOnce(_module, 'getInstance');
    return super.getAllWithParameters(parameters);
  }

  @override
  Future<bool> setValue(String valueType, String key, Object value) {
    tapframe.logOnce(_module, 'set$valueType');
    return super.setValue(valueType, key, value);
  }

  @override
  Future<bool> remove(String key) {
    tapframe.logOnce(_module, 'remove');
    return super.remove(key);
  }
}

final class _AsyncStore extends InMemorySharedPreferencesAsync {
  _AsyncStore(Map<String, Object> data) : super.withData(data);

  @override
  Future<Map<String, Object>> getPreferences(
    GetPreferencesParameters parameters,
    SharedPreferencesOptions options,
  ) {
    tapframe.logOnce(_module, 'getAll');
    return super.getPreferences(parameters, options);
  }
}
