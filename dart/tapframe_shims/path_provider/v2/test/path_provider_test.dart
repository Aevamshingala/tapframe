import 'dart:io' show Directory;

import 'package:flutter_test/flutter_test.dart';
import 'package:path_provider/path_provider.dart';
import 'package:path_provider/src/tapframe/path_provider_tapframe.dart';

void main() {
  setUp(TapframePathProvider.registerWith);

  test('documents, temporary, support, library and cache folders are the demo paths', () async {
    expect((await getApplicationDocumentsDirectory()).path, '/demo/documents');
    expect((await getTemporaryDirectory()).path, '/demo/cache');
    expect((await getApplicationCacheDirectory()).path, '/demo/cache');
    expect((await getApplicationSupportDirectory()).path, '/demo/support');
    expect((await getLibraryDirectory()).path, '/demo/library');
  });

  test('external storage and downloads: none, as on iOS', () async {
    expect(await getExternalStorageDirectory(), isNull);
    expect(await getExternalCacheDirectories(), isNull);
    expect(await getExternalStorageDirectories(type: StorageDirectory.pictures), isNull);
    final Directory? downloads = await getDownloadsDirectory();
    expect(downloads, isNull);
  });
}
