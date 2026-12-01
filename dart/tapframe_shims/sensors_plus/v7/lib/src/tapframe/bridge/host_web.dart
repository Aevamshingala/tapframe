// The page through dart:js_interop: `window.__tapframe` (the client script's frozen API) and
// `window.__tapframe_boot` (session.js). Both are read on every call, never cached, so a shim used
// before the client script ran simply sees no player.
import 'dart:js_interop';
import 'dart:js_interop_unsafe';

import 'bridge.dart';

JSObject? _object(JSObject on, String name) {
  final JSAny? value = on.getProperty(name.toJS);
  return value != null && value.typeofEquals('object') ? value as JSObject : null;
}

TapframeHost? pageHost() {
  final JSObject? api = _object(globalContext, '__tapframe');
  return api == null ? null : _PageHost(api);
}

class _PageHost implements TapframeHost {
  _PageHost(this._api);

  final JSObject _api;

  @override
  Future<Object?>? send(String type, Map<String, Object?> payload) {
    final JSAny? result = _api.callMethod('send'.toJS, type.toJS, payload.jsify());
    if (result == null || !result.typeofEquals('object')) return null;
    return (result as JSPromise).toDart.then((JSAny? value) => value.dartify());
  }

  @override
  Object? get manifest => _object(_api, 'manifest').dartify();

  @override
  Object? get bootStorage {
    final JSObject? boot = _object(globalContext, '__tapframe_boot');
    return boot == null ? null : _object(boot, 'storage').dartify();
  }
}
