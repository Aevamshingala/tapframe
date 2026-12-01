import 'package:flutter_test/flutter_test.dart';
import 'package:local_auth/local_auth.dart';
import 'package:local_auth/src/tapframe/bridge/bridge.dart' show debugTapframeHost;
import 'package:local_auth/src/tapframe/bridge/testing.dart';
import 'package:local_auth/src/tapframe/local_auth_tapframe.dart';

void main() {
  setUp(TapframeLocalAuth.registerWith);
  tearDown(() => debugTapframeHost = null);

  test("authenticate shows the player's prompt with the reason and returns its answer", () async {
    final RecordingHost page = usePage(RecordingHost(replies: <String, Object?>{
      'biometric.prompt': <String, Object?>{'success': true},
    }));
    expect(
      await LocalAuthentication().authenticate(localizedReason: 'Unlock your notes', biometricOnly: true),
      isTrue,
    );
    expect(page.sent.single.type, 'biometric.prompt');
    expect(page.sent.single.payload, <String, Object?>{'reason': 'Unlock your notes'});
  });

  test('a cancelled or unanswered prompt returns false (no exception)', () async {
    usePage(RecordingHost(replies: <String, Object?>{
      'biometric.prompt': <String, Object?>{'success': false},
    }));
    expect(await LocalAuthentication().authenticate(localizedReason: 'x'), isFalse);
    debugTapframeHost = null;
    expect(await LocalAuthentication().authenticate(localizedReason: 'x'), isFalse);
  });

  test('biometrics are available: fingerprint on the Android look, face on the iOS look', () async {
    usePage(RecordingHost(manifest: manifestWith('local_auth', 'biometrics', const {}, 'android')));
    expect(await LocalAuthentication().canCheckBiometrics, isTrue);
    expect(await LocalAuthentication().isDeviceSupported(), isTrue);
    expect(await LocalAuthentication().getAvailableBiometrics(), contains(BiometricType.fingerprint));
    usePage(RecordingHost(manifest: manifestWith('local_auth', 'biometrics', const {}, 'ios')));
    expect(await LocalAuthentication().getAvailableBiometrics(), contains(BiometricType.face));
    expect(await LocalAuthentication().stopAuthentication(), isTrue);
  });
}
