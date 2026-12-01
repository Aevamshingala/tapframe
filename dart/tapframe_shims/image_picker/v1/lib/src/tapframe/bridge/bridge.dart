// The bridge every Dart shim uses to talk to the player (spec › Shims, How Dart shims reach the
// player). Same rules as packages/bridge-client: everything goes through the client script's
// `window.__tapframe`, replies are matched there by `replyTo`, and nothing here throws.
//
// This is the source copy (dart/tapframe_shims/_bridge/lib/). Each shim carries an identical copy
// in lib/src/tapframe/bridge/ so it stays a self-contained package; `pnpm dart:sync` copies it and
// adapter-flutter's tests fail when a copy differs.
import 'dart:async';

import 'host_stub.dart' if (dart.library.js_interop) 'host_web.dart' as page;

/// What the bridge reads from the page: the client script's API and the session's boot data.
abstract class TapframeHost {
  /// `window.__tapframe.send(type, payload)`; null when it isn't there or returned no promise.
  Future<Object?>? send(String type, Map<String, Object?> payload);

  /// `window.__tapframe.manifest`, as plain Dart data.
  Object? get manifest;

  /// `window.__tapframe_boot.storage` (the `seed/storage.json` maps), as plain Dart data.
  Object? get bootStorage;
}

/// Stands in for the page in tests. Null: the real page (none outside a browser).
TapframeHost? debugTapframeHost;

TapframeHost? _host() {
  try {
    return debugTapframeHost ?? page.pageHost();
  } catch (_) {
    return null;
  }
}

/// A request with a reply resolves with its timeout value after this (spec › Bridge messages).
const Duration replyTimeout = Duration(seconds: 60);

/// The default sample photo shipped with the runtime.
const String samplePhotoUrl = '/__tapframe/samples/photo.jpg';

/// What a request resolves to when the player doesn't answer, answers wrongly, or isn't there.
const Map<String, Map<String, Object?>> timeoutReplies = <String, Map<String, Object?>>{
  'share.open': <String, Object?>{'action': 'dismissed'},
  'purchase.sheet': <String, Object?>{'result': 'cancelled'},
  'biometric.prompt': <String, Object?>{'success': false},
  'camera.capture': <String, Object?>{'ok': true},
};

bool _validReply(String type, Map<String, Object?> r) {
  switch (type) {
    case 'share.open':
      return r['action'] == 'shared' || r['action'] == 'dismissed';
    case 'purchase.sheet':
      return r['result'] == 'purchased' || r['result'] == 'cancelled';
    case 'biometric.prompt':
      return r['success'] is bool;
    case 'camera.capture':
      return r['ok'] == true;
  }
  return false;
}

/// A JSON-like map with string keys, or null.
Map<String, Object?>? asMap(Object? value) {
  if (value is! Map) return null;
  return value.map((Object? k, Object? v) => MapEntry<String, Object?>('$k', v));
}

/// A non-empty, trimmed string, or null.
String? asString(Object? value) =>
    value is String && value.trim().isNotEmpty ? value.trim() : null;

/// A number as a double, or null.
double? asDouble(Object? value) => value is num ? value.toDouble() : null;

/// Sends an event (no reply), e.g. `haptics.impact`. Outside a demo it does nothing.
void emit(String type, [Map<String, Object?> payload = const <String, Object?>{}]) {
  try {
    _host()?.send(type, payload)?.then((_) {}, onError: (Object _) {}).ignore();
  } catch (_) {
    // no player: nothing to tell
  }
}

/// Sends a request and resolves with the player's reply, or with the timeout value when there is
/// no player, the reply isn't one this type allows, or nothing arrives within [timeout].
Future<Map<String, Object?>> request(
  String type,
  Map<String, Object?> payload, {
  Duration timeout = replyTimeout,
}) async {
  try {
    final Future<Object?>? reply = _host()?.send(type, payload);
    if (reply != null) {
      final Map<String, Object?>? r = asMap(await reply.timeout(timeout, onTimeout: () => null));
      if (r != null && _validReply(type, r)) return r;
    }
  } catch (_) {
    // no player or a broken reply: the timeout value
  }
  return Map<String, Object?>.of(timeoutReplies[type] ?? const <String, Object?>{});
}

/// The options of every `manifest.shims` entry that uses [shimId], merged in manifest order. One
/// shim id can stand in for several plugins (`auth`: google_sign_in and sign_in_with_apple).
Map<String, Object?> shimOptions(String shimId) {
  final Map<String, Object?> out = <String, Object?>{};
  try {
    final Map<String, Object?>? shims = asMap(asMap(_host()?.manifest)?['shims']);
    for (final Object? entry in shims?.values ?? const <Object?>[]) {
      final Map<String, Object?>? e = asMap(entry);
      final Map<String, Object?>? options = asMap(e?['options']);
      if (e != null && e['shim'] == shimId && options != null) out.addAll(options);
    }
  } catch (_) {
    // unreadable manifest: defaults
  }
  return out;
}

/// The manifest's platform look, `android` when unknown.
String platformLook() {
  try {
    return asMap(_host()?.manifest)?['platformLook'] == 'ios' ? 'ios' : 'android';
  } catch (_) {
    return 'android';
  }
}

/// A `seed/storage.json` map (`storage` or `secureStorage`), from the session's boot data.
Map<String, String> seedStorage(String kind) {
  final Map<String, String> out = <String, String>{};
  try {
    asMap(asMap(_host()?.bootStorage)?[kind])?.forEach((String k, Object? v) {
      if (v is String) out[k] = v;
    });
  } catch (_) {
    // no boot data: empty
  }
  return out;
}

/// URL of a file under `seed/files/`, e.g. `photos/cat.jpg` → `/__seed/files/photos/cat.jpg`.
String seedFileUrl(String path) {
  final Iterable<String> segments = path
      .replaceFirst(RegExp(r'^/*(seed/files/)?'), '')
      .split('/')
      .where((String s) => s.isNotEmpty && s != '.' && s != '..');
  return '/__seed/files/${segments.map(Uri.encodeComponent).join('/')}';
}

/// The `camera` shim's photo: `options.photo` from `seed/files/`, else the runtime's sample.
String photoUrl() {
  final String? photo = asString(shimOptions('camera')['photo']);
  return photo != null ? seedFileUrl(photo) : samplePhotoUrl;
}

final Set<String> _logged = <String>{};

/// Logs `[tapframe] <module>.<fn>` the first time it's called for that pair.
void logOnce(String module, String fn) {
  final String key = '$module.$fn';
  if (!_logged.add(key)) return;
  try {
    // ignore: avoid_print
    print('[tapframe] $key');
  } catch (_) {
    // no console
  }
}
