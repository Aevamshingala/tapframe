// path_provider on Tapframe (spec › Shims › filesystem): fixed in-memory paths, documents at
// `/demo/documents` and caches at `/demo/cache`. Only the paths are provided: on the web, dart:io
// file operations on them (File.writeAsString, Directory.list, …) still throw UnsupportedError.
// Folders a phone doesn't have here (external storage, downloads) return null, as on iOS.
import 'package:path_provider_platform_interface/path_provider_platform_interface.dart';

import 'bridge/bridge.dart' as tapframe;

const String _module = 'path_provider';

const String documentsPath = '/demo/documents';
const String cachePath = '/demo/cache';
const String supportPath = '/demo/support';
const String libraryPath = '/demo/library';

class TapframePathProvider extends PathProviderPlatform {
  /// Called by Flutter's web plugin registrant before the app's `main`.
  static void registerWith([Object? registrar]) {
    PathProviderPlatform.instance = TapframePathProvider();
  }

  Future<String?> _path(String fn, String? path) async {
    tapframe.logOnce(_module, fn);
    return path;
  }

  @override
  Future<String?> getTemporaryPath() => _path('getTemporaryDirectory', cachePath);

  @override
  Future<String?> getApplicationSupportPath() =>
      _path('getApplicationSupportDirectory', supportPath);

  @override
  Future<String?> getLibraryPath() => _path('getLibraryDirectory', libraryPath);

  @override
  Future<String?> getApplicationDocumentsPath() =>
      _path('getApplicationDocumentsDirectory', documentsPath);

  @override
  Future<String?> getApplicationCachePath() => _path('getApplicationCacheDirectory', cachePath);

  @override
  Future<String?> getExternalStoragePath() => _path('getExternalStorageDirectory', null);

  @override
  Future<List<String>?> getExternalCachePaths() async {
    tapframe.logOnce(_module, 'getExternalCacheDirectories');
    return null;
  }

  @override
  Future<List<String>?> getExternalStoragePaths({StorageDirectory? type}) async {
    tapframe.logOnce(_module, 'getExternalStorageDirectories');
    return null;
  }

  @override
  Future<String?> getDownloadsPath() => _path('getDownloadsDirectory', null);
}
