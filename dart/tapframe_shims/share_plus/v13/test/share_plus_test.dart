import 'package:flutter_test/flutter_test.dart';
import 'package:share_plus/share_plus.dart';
import 'package:share_plus/src/tapframe/bridge/bridge.dart' show debugTapframeHost;
import 'package:share_plus/src/tapframe/bridge/testing.dart';
import 'package:share_plus/src/tapframe/share_plus_tapframe.dart';

void main() {
  setUp(TapframeShare.registerWith);
  tearDown(() => debugTapframeHost = null);

  test("SharePlus.instance.share opens the player's sheet; shared → success", () async {
    final RecordingHost page = usePage(RecordingHost(replies: <String, Object?>{
      'share.open': <String, Object?>{'action': 'shared'},
    }));
    final ShareResult r = await SharePlus.instance.share(
      ShareParams(text: 'Look at this', title: 'My list'),
    );
    expect(r.status, ShareResultStatus.success);
    expect(page.sent.single.type, 'share.open');
    expect(page.sent.single.payload, <String, Object?>{'title': 'My list', 'text': 'Look at this'});
    await SharePlus.instance.share(ShareParams(uri: Uri.parse('https://example.com/x'), subject: 'S'));
    expect(page.sent.last.payload, <String, Object?>{'title': 'S', 'url': 'https://example.com/x'});
  });

  test('closing the sheet, or no player, gives dismissed', () async {
    usePage(RecordingHost(replies: <String, Object?>{
      'share.open': <String, Object?>{'action': 'dismissed'},
    }));
    expect((await SharePlus.instance.share(ShareParams(text: 'x'))).status, ShareResultStatus.dismissed);
    debugTapframeHost = null;
    expect((await SharePlus.instance.share(ShareParams(text: 'x'))).status, ShareResultStatus.dismissed);
  });

  test('the deprecated Share API still works, and argument checks stay', () async {
    final RecordingHost page = usePage(RecordingHost());
    // ignore: deprecated_member_use_from_same_package
    await Share.share('Hello', subject: 'Hi');
    expect(page.sent.single.payload, <String, Object?>{'title': 'Hi', 'text': 'Hello'});
    expect(() => SharePlus.instance.share(ShareParams()), throwsArgumentError);
  });
}
