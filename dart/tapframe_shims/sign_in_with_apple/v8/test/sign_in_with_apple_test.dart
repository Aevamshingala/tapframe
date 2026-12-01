import 'package:flutter_test/flutter_test.dart';
import 'package:sign_in_with_apple/sign_in_with_apple.dart';
import 'package:sign_in_with_apple/src/tapframe/bridge/bridge.dart' show debugTapframeHost;
import 'package:sign_in_with_apple/src/tapframe/bridge/testing.dart';
import 'package:sign_in_with_apple/src/tapframe/sign_in_with_apple_tapframe.dart';

void main() {
  setUp(TapframeSignInWithApple.registerWith);
  tearDown(() => debugTapframeHost = null);

  test('signing in returns the demo user with demo tokens', () async {
    final AuthorizationCredentialAppleID c = await SignInWithApple.getAppleIDCredential(
      scopes: <AppleIDAuthorizationScopes>[
        AppleIDAuthorizationScopes.email,
        AppleIDAuthorizationScopes.fullName,
      ],
      state: 's1',
    );
    expect(c.userIdentifier, 'demo');
    expect(c.givenName, 'Demo');
    expect(c.familyName, 'User');
    expect(c.email, 'demo@example.com');
    expect(c.identityToken, 'tapframe-demo-id-token');
    expect(c.authorizationCode, isNotEmpty);
    expect(c.state, 's1');
  });

  test('options.user of the auth shim; scopes decide which fields are filled', () async {
    usePage(RecordingHost(manifest: manifestWith('sign_in_with_apple', 'auth', <String, Object?>{
      'user': <String, Object?>{'id': 'u1', 'name': 'Grace Brewster Hopper', 'email': 'g@example.com'},
    })));
    final AuthorizationCredentialAppleID full = await SignInWithApple.getAppleIDCredential(
      scopes: <AppleIDAuthorizationScopes>[AppleIDAuthorizationScopes.fullName],
    );
    expect(full.userIdentifier, 'u1');
    expect(full.givenName, 'Grace');
    expect(full.familyName, 'Brewster Hopper');
    expect(full.email, isNull);
  });

  test('available, authorized, and a keychain credential instead of an exception', () async {
    expect(await SignInWithApple.isAvailable(), isTrue);
    expect(await SignInWithApple.getCredentialState('demo'), CredentialState.authorized);
    expect((await SignInWithApple.getKeychainCredential()).username, 'demo@example.com');
  });
}
