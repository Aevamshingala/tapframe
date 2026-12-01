import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:tapframe_shim_bridge/bridge.dart';

/// A page whose `send` answers with [reply] and records what was sent.
class FakeHost implements TapframeHost {
  FakeHost({this.reply, this.manifest, this.bootStorage, this.sendThrows = false});

  final Object? Function(String type, Map<String, Object?> payload)? reply;
  final bool sendThrows;
  final List<(String, Map<String, Object?>)> sent = <(String, Map<String, Object?>)>[];

  @override
  final Object? manifest;

  @override
  final Object? bootStorage;

  @override
  Future<Object?>? send(String type, Map<String, Object?> payload) {
    if (sendThrows) throw StateError('no player');
    sent.add((type, payload));
    final Object? r = reply?.call(type, payload);
    return r is Future<Object?> ? r : Future<Object?>.value(r);
  }
}

void main() {
  tearDown(() => debugTapframeHost = null);

  test('emit sends the event; without a page or with a throwing page it does nothing', () {
    final FakeHost host = FakeHost();
    debugTapframeHost = host;
    emit('haptics.impact', <String, Object?>{'style': 'light'});
    expect(host.sent.single.$1, 'haptics.impact');
    expect(host.sent.single.$2, <String, Object?>{'style': 'light'});
    debugTapframeHost = FakeHost(sendThrows: true);
    emit('toast.show'); // no throw
    debugTapframeHost = null;
    emit('toast.show'); // VM: no page
  });

  test('request resolves with a valid reply', () async {
    debugTapframeHost = FakeHost(reply: (_, __) => <Object?, Object?>{'action': 'shared'});
    expect(await request('share.open', <String, Object?>{}), <String, Object?>{'action': 'shared'});
  });

  test('request falls back to the timeout value: no page, wrong reply, error, timeout', () async {
    expect(await request('purchase.sheet', <String, Object?>{}), <String, Object?>{
      'result': 'cancelled',
    });
    debugTapframeHost = FakeHost(reply: (_, __) => <String, Object?>{'result': 'maybe'});
    expect((await request('purchase.sheet', <String, Object?>{}))['result'], 'cancelled');
    debugTapframeHost = FakeHost(reply: (_, __) => Future<Object?>.error(StateError('x')));
    expect((await request('biometric.prompt', <String, Object?>{}))['success'], false);
    debugTapframeHost = FakeHost(reply: (_, __) => Completer<Object?>().future);
    final Map<String, Object?> r = await request(
      'share.open',
      <String, Object?>{},
      timeout: const Duration(milliseconds: 10),
    );
    expect(r['action'], 'dismissed');
    debugTapframeHost = FakeHost(sendThrows: true);
    expect((await request('camera.capture', <String, Object?>{}))['ok'], true);
  });

  test('shimOptions merges every manifest entry with that shim id', () {
    debugTapframeHost = FakeHost(
      manifest: <Object?, Object?>{
        'shims': <Object?, Object?>{
          'google_sign_in': <Object?, Object?>{
            'shim': 'auth',
            'options': <Object?, Object?>{'user': 'a'},
          },
          'sign_in_with_apple': <Object?, Object?>{
            'shim': 'auth',
            'options': <Object?, Object?>{'extra': 1},
          },
          'geolocator': <Object?, Object?>{
            'shim': 'location',
            'options': <Object?, Object?>{'coords': 1},
          },
          'broken': 'x',
        },
      },
    );
    expect(shimOptions('auth'), <String, Object?>{'user': 'a', 'extra': 1});
    expect(shimOptions('camera'), <String, Object?>{});
  });

  test('platformLook, seedStorage, seedFileUrl and photoUrl', () {
    expect(platformLook(), 'android');
    expect(seedStorage('storage'), <String, String>{});
    expect(photoUrl(), samplePhotoUrl);
    debugTapframeHost = FakeHost(
      manifest: <Object?, Object?>{
        'platformLook': 'ios',
        'shims': <Object?, Object?>{
          'image_picker': <Object?, Object?>{
            'shim': 'camera',
            'options': <Object?, Object?>{'photo': 'photos/cat one.jpg'},
          },
        },
      },
      bootStorage: <Object?, Object?>{
        'storage': <Object?, Object?>{'a': '1', 'n': 2},
        'secureStorage': <Object?, Object?>{'token': 't'},
      },
    );
    expect(platformLook(), 'ios');
    expect(seedStorage('storage'), <String, String>{'a': '1'});
    expect(seedStorage('secureStorage'), <String, String>{'token': 't'});
    expect(photoUrl(), '/__seed/files/photos/cat%20one.jpg');
    expect(seedFileUrl('/seed/files/../a/./b.png'), '/__seed/files/a/b.png');
  });

  test('logOnce prints each module.fn once', () {
    final List<String> lines = <String>[];
    runZoned(
      () {
        logOnce('image_picker', 'pickImage');
        logOnce('image_picker', 'pickImage');
        logOnce('image_picker', 'pickMultiImage');
      },
      zoneSpecification: ZoneSpecification(
        print: (_, __, ___, String line) => lines.add(line),
      ),
    );
    expect(lines, <String>[
      '[tapframe] image_picker.pickImage',
      '[tapframe] image_picker.pickMultiImage',
    ]);
  });
}
