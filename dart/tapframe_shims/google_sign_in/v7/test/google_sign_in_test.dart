import 'package:flutter_test/flutter_test.dart';
import 'package:google_sign_in/google_sign_in.dart';
import 'package:google_sign_in/src/tapframe/bridge/bridge.dart' show debugTapframeHost;
import 'package:google_sign_in/src/tapframe/bridge/testing.dart';
import 'package:google_sign_in/src/tapframe/google_sign_in_tapframe.dart';

void main() {
  // GoogleSignIn.instance is a process-wide singleton, so these run in order on one instance.
  setUpAll(() async {
    usePage(RecordingHost(manifest: manifestWith('google_sign_in', 'auth', <String, Object?>{
      'user': <String, Object?>{'id': 'u7', 'name': 'Ada Lovelace', 'email': 'ada@example.com'},
    })));
    TapframeGoogleSignIn.registerWith();
    await GoogleSignIn.instance.initialize(clientId: 'demo.apps.googleusercontent.com');
  });
  tearDownAll(() => debugTapframeHost = null);

  test('no session yet: lightweight sign-in finds nobody; authenticate is supported', () async {
    expect(await GoogleSignIn.instance.attemptLightweightAuthentication(), isNull);
    expect(GoogleSignIn.instance.supportsAuthenticate(), isTrue);
  });

  test('authenticate signs in options.user and reports it on authenticationEvents', () async {
    final Future<GoogleSignInAuthenticationEvent> event = GoogleSignIn.instance.authenticationEvents.first;
    final GoogleSignInAccount account = await GoogleSignIn.instance.authenticate();
    expect(account.email, 'ada@example.com');
    expect(account.id, 'u7');
    expect(account.displayName, 'Ada Lovelace');
    expect(account.authentication.idToken, 'tapframe-demo-id-token');
    expect(await event, isA<GoogleSignInAuthenticationEventSignIn>());
    expect((await GoogleSignIn.instance.attemptLightweightAuthentication())?.email, 'ada@example.com');
  });

  test('authorization returns demo tokens without user interaction', () async {
    final GoogleSignInAccount account = await GoogleSignIn.instance.authenticate();
    final GoogleSignInClientAuthorization? auth = await account.authorizationClient
        .authorizationForScopes(<String>['email']);
    expect(auth?.accessToken, 'tapframe-demo-access-token');
    final GoogleSignInServerAuthorization? server = await account.authorizationClient
        .authorizeServer(<String>['email']);
    expect(server?.serverAuthCode, 'tapframe-demo-server-auth-code');
  });

  test('signOut forgets the session', () async {
    await GoogleSignIn.instance.signOut();
    expect(await GoogleSignIn.instance.attemptLightweightAuthentication(), isNull);
  });
}
