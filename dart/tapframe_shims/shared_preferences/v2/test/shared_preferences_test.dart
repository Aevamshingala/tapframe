import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:shared_preferences/src/tapframe/bridge/bridge.dart' show debugTapframeHost;
import 'package:shared_preferences/src/tapframe/bridge/testing.dart';
import 'package:shared_preferences/src/tapframe/shared_preferences_tapframe.dart';

void main() {
  setUp(() {
    usePage(RecordingHost(bootStorage: <String, Object?>{
      'storage': <String, Object?>{
        'name': 'Ada',
        'count': '3',
        'ratio': '0.5',
        'onboarded': 'true',
        'tags': '["a","b"]',
        'quoted': '"7"',
      },
      'secureStorage': <String, Object?>{'token': 'secret'},
    }));
    TapframeSharedPreferences.registerWith();
    // SharedPreferences caches its instance across tests in a process.
    SharedPreferences.resetStatic();
  });
  tearDown(() => debugTapframeHost = null);

  test('seedValue types JSON numbers, booleans and string lists; other text stays text', () {
    expect(seedValue('3'), 3);
    expect(seedValue('0.5'), 0.5);
    expect(seedValue('false'), false);
    expect(seedValue('["x"]'), <String>['x']);
    expect(seedValue('"7"'), '"7"');
    expect(seedValue('{"a":1}'), '{"a":1}');
    expect(seedValue('hello'), 'hello');
  });

  test('legacy SharedPreferences reads the storage seeds (not secureStorage) and keeps writes', () async {
    final SharedPreferences prefs = await SharedPreferences.getInstance();
    expect(prefs.getString('name'), 'Ada');
    expect(prefs.getInt('count'), 3);
    expect(prefs.getDouble('ratio'), 0.5);
    expect(prefs.getBool('onboarded'), isTrue);
    expect(prefs.getStringList('tags'), <String>['a', 'b']);
    expect(prefs.containsKey('token'), isFalse);
    await prefs.setInt('count', 4);
    await prefs.remove('name');
    final SharedPreferences again = await SharedPreferences.getInstance();
    expect(again.getInt('count'), 4);
    expect(again.getString('name'), isNull);
  });

  test('SharedPreferencesAsync and WithCache read the same seeds', () async {
    final SharedPreferencesAsync prefs = SharedPreferencesAsync();
    expect(await prefs.getString('name'), 'Ada');
    expect(await prefs.getInt('count'), 3);
    await prefs.setString('city', 'Paris');
    expect(await prefs.getString('city'), 'Paris');
    final SharedPreferencesWithCache cached = await SharedPreferencesWithCache.create(
      cacheOptions: const SharedPreferencesWithCacheOptions(),
    );
    expect(cached.getBool('onboarded'), isTrue);
  });

  test('no boot data: empty preferences', () async {
    usePage(RecordingHost());
    TapframeSharedPreferences.registerWith();
    SharedPreferences.resetStatic();
    expect((await SharedPreferences.getInstance()).getKeys(), isEmpty);
  });
}
