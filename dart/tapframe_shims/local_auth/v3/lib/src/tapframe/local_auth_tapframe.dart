// local_auth on Tapframe (spec › Shims › biometrics): `authenticate` shows the player's
// fingerprint (Android look) or face (iOS look) prompt (`biometric.prompt`) and returns its answer.
// A cancelled or unanswered prompt returns false rather than throwing LocalAuthException, since a
// shim never throws (local_auth documents false for a failed attempt without side effects).
import 'package:local_auth_platform_interface/local_auth_platform_interface.dart';

import 'bridge/bridge.dart' as tapframe;

const String _module = 'local_auth';

class TapframeLocalAuth extends LocalAuthPlatform {
  /// Called by Flutter's web plugin registrant before the app's `main`.
  static void registerWith([Object? registrar]) {
    LocalAuthPlatform.instance = TapframeLocalAuth();
  }

  @override
  Future<bool> authenticate({
    required String localizedReason,
    required Iterable<AuthMessages> authMessages,
    AuthenticationOptions options = const AuthenticationOptions(),
  }) async {
    tapframe.logOnce(_module, 'authenticate');
    final Map<String, Object?> reply = await tapframe.request('biometric.prompt', <String, Object?>{
      'reason': localizedReason,
    });
    return reply['success'] == true;
  }

  @override
  Future<bool> deviceSupportsBiometrics() async => true;

  @override
  Future<List<BiometricType>> getEnrolledBiometrics() async => <BiometricType>[
    if (tapframe.platformLook() == 'ios') BiometricType.face else BiometricType.fingerprint,
    BiometricType.strong,
  ];

  @override
  Future<bool> isDeviceSupported() async => true;

  @override
  Future<bool> stopAuthentication() async => true;
}
