// google_sign_in on Tapframe (spec › Shims › auth): `authenticate` signs in `options.user`
// (default Demo User, demo@example.com) with demo tokens, without any dialog. Lightweight sign-in
// returns that user only after the visitor signed in during this session; sign-out and disconnect
// forget it. Authorization never needs the visitor.
import 'package:google_sign_in_platform_interface/google_sign_in_platform_interface.dart';

import 'bridge/bridge.dart' as tapframe;

const String _module = 'google_sign_in';

/// `options.user` of the `auth` shim, with the spec's defaults.
GoogleSignInUserData demoUser() {
  final Map<String, Object?> u =
      tapframe.asMap(tapframe.shimOptions('auth')['user']) ?? const <String, Object?>{};
  return GoogleSignInUserData(
    email: tapframe.asString(u['email']) ?? 'demo@example.com',
    id: tapframe.asString(u['id']) ?? 'demo',
    displayName: tapframe.asString(u['name']) ?? 'Demo User',
    photoUrl: tapframe.asString(u['photoUrl']),
  );
}

class TapframeGoogleSignIn extends GoogleSignInPlatform {
  /// Called by Flutter's web plugin registrant before the app's `main`.
  static void registerWith([Object? registrar]) {
    GoogleSignInPlatform.instance = TapframeGoogleSignIn();
  }

  bool _signedIn = false;

  AuthenticationResults _results() => AuthenticationResults(
    user: demoUser(),
    authenticationTokens: const AuthenticationTokenData(idToken: 'tapframe-demo-id-token'),
  );

  @override
  Future<void> init(InitParameters params) async {
    tapframe.logOnce(_module, 'initialize');
  }

  @override
  Future<AuthenticationResults?>? attemptLightweightAuthentication(
    AttemptLightweightAuthenticationParameters params,
  ) async => _signedIn ? _results() : null;

  @override
  bool supportsAuthenticate() => true;

  @override
  Future<AuthenticationResults> authenticate(AuthenticateParameters params) async {
    tapframe.logOnce(_module, 'authenticate');
    _signedIn = true;
    return _results();
  }

  @override
  bool authorizationRequiresUserInteraction() => false;

  @override
  Future<ClientAuthorizationTokenData?> clientAuthorizationTokensForScopes(
    ClientAuthorizationTokensForScopesParameters params,
  ) async => const ClientAuthorizationTokenData(accessToken: 'tapframe-demo-access-token');

  @override
  Future<ServerAuthorizationTokenData?> serverAuthorizationTokensForScopes(
    ServerAuthorizationTokensForScopesParameters params,
  ) async => const ServerAuthorizationTokenData(serverAuthCode: 'tapframe-demo-server-auth-code');

  @override
  Future<void> clearAuthorizationToken(ClearAuthorizationTokenParams params) async {}

  @override
  Future<void> signOut(SignOutParams params) async {
    tapframe.logOnce(_module, 'signOut');
    _signedIn = false;
  }

  @override
  Future<void> disconnect(DisconnectParams params) async {
    tapframe.logOnce(_module, 'disconnect');
    _signedIn = false;
  }
}
