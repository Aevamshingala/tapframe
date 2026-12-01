// For tests only: a page that records what the shims send and answers requests.
import 'dart:async';

import 'bridge.dart';

typedef Sent = ({String type, Map<String, Object?> payload});

class RecordingHost implements TapframeHost {
  RecordingHost({this.replies = const <String, Object?>{}, this.manifest, this.bootStorage});

  /// The reply per request type (anything not listed resolves to null, so the timeout value).
  final Map<String, Object?> replies;

  @override
  final Object? manifest;

  @override
  final Object? bootStorage;

  final List<Sent> sent = <Sent>[];

  List<String> get types => sent.map((Sent s) => s.type).toList();

  @override
  Future<Object?>? send(String type, Map<String, Object?> payload) {
    sent.add((type: type, payload: payload));
    return Future<Object?>.value(replies[type]);
  }
}

/// A manifest whose `shims` entry for [plugin] uses [shim] with [options].
Map<String, Object?> manifestWith(
  String plugin,
  String shim, [
  Map<String, Object?> options = const <String, Object?>{},
  String look = 'android',
]) => <String, Object?>{
  'platformLook': look,
  'shims': <String, Object?>{
    plugin: <String, Object?>{'shim': shim, 'options': options},
  },
};

/// Installs [host] for the test and returns it.
RecordingHost usePage(RecordingHost host) {
  debugTapframeHost = host;
  return host;
}
