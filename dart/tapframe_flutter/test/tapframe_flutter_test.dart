import 'package:flutter_test/flutter_test.dart';
import 'package:tapframe_flutter/tapframe_flutter.dart';

void main() {
  test('isDemo follows --dart-define=TAPFRAME', () {
    expect(Tapframe.isDemo, const bool.fromEnvironment('TAPFRAME'));
  });
}
