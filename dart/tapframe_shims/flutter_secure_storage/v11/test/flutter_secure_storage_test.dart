import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_secure_storage/src/tapframe/bridge/bridge.dart' show debugTapframeHost;
import 'package:flutter_secure_storage/src/tapframe/bridge/testing.dart';
import 'package:flutter_secure_storage/src/tapframe/flutter_secure_storage_tapframe.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  setUp(() {
    usePage(RecordingHost(bootStorage: <String, Object?>{
      'storage': <String, Object?>{'plain': 'x'},
      'secureStorage': <String, Object?>{'token': 'demo-token'},
    }));
    TapframeSecureStorage.registerWith();
  });
  tearDown(() => debugTapframeHost = null);

  test('reads the secureStorage seeds only, with any platform options', () async {
    const FlutterSecureStorage storage = FlutterSecureStorage(
      aOptions: AndroidOptions(),
      iOptions: IOSOptions(accessibility: KeychainAccessibility.first_unlock),
      webOptions: WebOptions(dbName: 'app'),
    );
    expect(await storage.read(key: 'token'), 'demo-token');
    expect(await storage.containsKey(key: 'plain'), isFalse);
  });

  test('write, readAll, delete and deleteAll work in memory', () async {
    const FlutterSecureStorage storage = FlutterSecureStorage();
    await storage.write(key: 'pin', value: '1234');
    expect(await storage.readAll(), <String, String>{'token': 'demo-token', 'pin': '1234'});
    await storage.delete(key: 'token');
    expect(await storage.read(key: 'token'), isNull);
    await storage.deleteAll();
    expect(await storage.readAll(), isEmpty);
    // Writing null deletes, as in flutter_secure_storage.
    await storage.write(key: 'a', value: 'b');
    await storage.write(key: 'a', value: null);
    expect(await storage.containsKey(key: 'a'), isFalse);
  });

  test('Cupertino protected data: unknown (null), as off iOS', () async {
    expect(await const FlutterSecureStorage().isCupertinoProtectedDataAvailable(), isNull);
  });
}
