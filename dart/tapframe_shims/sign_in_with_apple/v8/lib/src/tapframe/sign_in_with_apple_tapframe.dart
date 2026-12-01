// sign_in_with_apple on Tapframe (spec › Shims › auth): signing in returns `options.user` (default
// Demo User, demo@example.com) with demo tokens, without any dialog. The keychain credential is
// the same user with a demo password, since a shim never throws.
import 'package:sign_in_with_apple_platform_interface/sign_in_with_apple_platform_interface.dart';

import 'bridge/bridge.dart' as tapframe;

const String _module = 'sign_in_with_apple';

/// `options.user` of the `auth` shim, with the spec's defaults.
({String id, String name, String email}) demoUser() {
  final Map<String, Object?> u = tapframe.asMap(tapframe.shimOptions('auth')['user']) ?? const {};
  return (
    id: tapframe.asString(u['id']) ?? 'demo',
    name: tapframe.asString(u['name']) ?? 'Demo User',
    email: tapframe.asString(u['email']) ?? 'demo@example.com',
  );
}

class TapframeSignInWithApple extends SignInWithApplePlatform {
  /// Called by Flutter's web plugin registrant before the app's `main`.
  static void registerWith([Object? registrar]) {
    SignInWithApplePlatform.instance = TapframeSignInWithApple();
  }

  @override
  Future<bool> isAvailable() async => true;

  @override
  Future<AuthorizationCredentialAppleID> getAppleIDCredential({
    required List<AppleIDAuthorizationScopes> scopes,
    WebAuthenticationOptions? webAuthenticationOptions,
    String? nonce,
    String? state,
  }) async {
    tapframe.logOnce(_module, 'getAppleIDCredential');
    final user = demoUser();
    final int space = user.name.indexOf(' ');
    final bool name = scopes.contains(AppleIDAuthorizationScopes.fullName);
    return AuthorizationCredentialAppleID(
      userIdentifier: user.id,
      givenName: name ? (space < 0 ? user.name : user.name.substring(0, space)) : null,
      familyName: name && space >= 0 ? user.name.substring(space + 1) : null,
      authorizationCode: 'tapframe-demo-authorization-code',
      email: scopes.contains(AppleIDAuthorizationScopes.email) ? user.email : null,
      identityToken: 'tapframe-demo-id-token',
      state: state,
    );
  }

  @override
  Future<CredentialState> getCredentialState(String userIdentifier) async =>
      CredentialState.authorized;

  @override
  Future<AuthorizationCredentialPassword> getKeychainCredential() async {
    tapframe.logOnce(_module, 'getKeychainCredential');
    return AuthorizationCredentialPassword(username: demoUser().email, password: 'tapframe-demo');
  }
}
