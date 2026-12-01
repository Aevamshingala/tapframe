import 'package:flutter_test/flutter_test.dart';
import 'package:image_picker/image_picker.dart';
import 'package:image_picker/src/tapframe/bridge/bridge.dart' show debugTapframeHost;
import 'package:image_picker/src/tapframe/bridge/testing.dart';
import 'package:image_picker/src/tapframe/image_picker_tapframe.dart';

void main() {
  setUp(TapframeImagePicker.registerWith);
  tearDown(() => debugTapframeHost = null);

  test('pickImage asks for the shutter flash and returns the sample photo', () async {
    final RecordingHost page = usePage(RecordingHost(replies: <String, Object?>{
      'camera.capture': <String, Object?>{'ok': true},
    }));
    final XFile? photo = await ImagePicker().pickImage(source: ImageSource.camera, maxWidth: 800);
    expect(photo!.path, '/__tapframe/samples/photo.jpg');
    expect(photo.mimeType, 'image/jpeg');
    expect(page.sent.single.type, 'camera.capture');
    expect(page.sent.single.payload, <String, Object?>{'source': 'camera'});
    await ImagePicker().pickImage(source: ImageSource.gallery);
    expect(page.sent.last.payload, <String, Object?>{'source': 'library'});
  });

  test('options.photo from seed/files is used; multi and media picks return one photo', () async {
    usePage(RecordingHost(
      manifest: manifestWith('image_picker', 'camera', <String, Object?>{'photo': 'cat.jpg'}),
    ));
    final List<XFile> many = await ImagePicker().pickMultiImage(limit: 3);
    expect(many.map((XFile f) => f.path), <String>['/__seed/files/cat.jpg']);
    expect((await ImagePicker().pickMedia())!.path, '/__seed/files/cat.jpg');
    expect(await ImagePicker().pickMultipleMedia(), hasLength(1));
  });

  test('videos: nothing, as when the visitor cancels; no lost data; both sources supported', () async {
    expect(await ImagePicker().pickVideo(source: ImageSource.camera), isNull);
    expect(await ImagePicker().pickMultiVideo(), isEmpty);
    expect((await ImagePicker().retrieveLostData()).isEmpty, isTrue);
    expect(ImagePicker().supportsImageSource(ImageSource.camera), isTrue);
  });

  test('without a player the photo is still returned (timeout value of camera.capture)', () async {
    expect((await ImagePicker().pickImage(source: ImageSource.camera))!.path, isNotEmpty);
  });

  test('the vendored API still validates its arguments like image_picker', () {
    expect(() => ImagePicker().pickMultiImage(limit: 0), throwsArgumentError);
  });
}
