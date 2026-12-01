// Outside a browser (VM tests) there is no page: the bridge sends nothing and uses its defaults.
import 'bridge.dart';

TapframeHost? pageHost() => null;
