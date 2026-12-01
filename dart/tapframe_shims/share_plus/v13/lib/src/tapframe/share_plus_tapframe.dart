// share_plus on Tapframe (spec › Shims › share): sharing opens the player's share sheet
// (`share.open`) with the title (or subject), text and link; the result is success when the
// visitor shares and dismissed otherwise. Files aren't passed on: the sheet shows the text only.
import 'package:share_plus_platform_interface/share_plus_platform_interface.dart';

import 'bridge/bridge.dart' as tapframe;

const String _module = 'share_plus';

class TapframeShare extends SharePlatform {
  /// Called by Flutter's web plugin registrant before the app's `main`.
  static void registerWith([Object? registrar]) {
    SharePlatform.instance = TapframeShare();
  }

  @override
  Future<ShareResult> share(ShareParams params) async {
    tapframe.logOnce(_module, 'share');
    final String? title = tapframe.asString(params.title) ?? tapframe.asString(params.subject);
    final String? text = tapframe.asString(params.text);
    final Map<String, Object?> reply = await tapframe.request('share.open', <String, Object?>{
      if (title != null) 'title': title,
      if (text != null) 'text': text,
      if (params.uri != null) 'url': params.uri.toString(),
    });
    return reply['action'] == 'shared'
        ? const ShareResult('tapframe.shared', ShareResultStatus.success)
        : const ShareResult('', ShareResultStatus.dismissed);
  }
}
