// image_picker on Tapframe (spec › Shims › camera). Picking or taking a photo asks the player for
// its shutter flash (`camera.capture`) and returns the sample photo: `options.photo` from
// `seed/files/`, else the runtime's default. There is no sample video, so video picks return
// nothing, as when the visitor cancels.
import 'package:image_picker_platform_interface/image_picker_platform_interface.dart';

import 'bridge/bridge.dart' as tapframe;

const String _module = 'image_picker';

class TapframeImagePicker extends ImagePickerPlatform {
  /// Called by Flutter's web plugin registrant before the app's `main`.
  static void registerWith([Object? registrar]) {
    ImagePickerPlatform.instance = TapframeImagePicker();
  }

  Future<XFile> _photo(ImageSource source) async {
    await tapframe.request('camera.capture', <String, Object?>{
      'source': source == ImageSource.camera ? 'camera' : 'library',
    });
    return XFile(tapframe.photoUrl(), name: 'photo.jpg', mimeType: 'image/jpeg');
  }

  @override
  Future<XFile?> getImageFromSource({
    required ImageSource source,
    ImagePickerOptions options = const ImagePickerOptions(),
  }) {
    tapframe.logOnce(_module, 'pickImage');
    return _photo(source);
  }

  @override
  Future<List<XFile>> getMultiImageWithOptions({
    MultiImagePickerOptions options = const MultiImagePickerOptions(),
  }) async {
    tapframe.logOnce(_module, 'pickMultiImage');
    return <XFile>[await _photo(ImageSource.gallery)];
  }

  @override
  Future<List<XFile>> getMedia({required MediaOptions options}) async {
    tapframe.logOnce(_module, options.allowMultiple ? 'pickMultipleMedia' : 'pickMedia');
    return <XFile>[await _photo(ImageSource.gallery)];
  }

  @override
  Future<XFile?> getVideo({
    required ImageSource source,
    CameraDevice preferredCameraDevice = CameraDevice.rear,
    Duration? maxDuration,
  }) async {
    tapframe.logOnce(_module, 'pickVideo');
    return null;
  }

  @override
  Future<List<XFile>> getMultiVideoWithOptions({
    MultiVideoPickerOptions options = const MultiVideoPickerOptions(),
  }) async {
    tapframe.logOnce(_module, 'pickMultiVideo');
    return <XFile>[];
  }

  @override
  Future<LostDataResponse> getLostData() async => LostDataResponse.empty();

  @override
  bool supportsImageSource(ImageSource source) => true;
}
