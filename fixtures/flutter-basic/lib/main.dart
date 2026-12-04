// Tapframe Flutter fixture (spec › Testing › Fixture apps): the same screens and buttons as
// fixtures/expo-basic, using the Flutter plugins from the Shims section, plus a long list for the
// drag-to-scroll test. Each button writes `<Label>: <result>` into the result line.
//
// Semantics are always on, so the E2E tests find text and buttons in the DOM (Flutter draws to a
// canvas otherwise); `Semantics(identifier:)` gives the tests ids, like testID in the Expo fixture.
import 'dart:async';
import 'dart:convert';

import 'package:flutter/rendering.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:flutter_web_plugins/url_strategy.dart';
import 'package:geolocator/geolocator.dart';
import 'package:google_sign_in/google_sign_in.dart';
import 'package:http/http.dart' as http;
import 'package:image_picker/image_picker.dart';
import 'package:in_app_purchase/in_app_purchase.dart';
import 'package:local_auth/local_auth.dart';
import 'package:material_ui/material_ui.dart';
import 'package:sensors_plus/sensors_plus.dart';
import 'package:share_plus/share_plus.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:tapframe_flutter/tapframe_flutter.dart';
import 'package:vibration/vibration.dart';

const apiUrl = 'https://api.fixture.test/hello';
const productId = 'fixture.pro';
const listLength = 60;

final notifications = FlutterLocalNotificationsPlugin();

void main() {
  usePathUrlStrategy();
  WidgetsFlutterBinding.ensureInitialized();
  SemanticsBinding.instance.ensureSemantics();
  runApp(const FixtureApp());
}

class FixtureApp extends StatelessWidget {
  const FixtureApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Tapframe Fixture',
      theme: ThemeData(colorSchemeSeed: const Color(0xFF4F46E5)),
      onGenerateRoute: (settings) => MaterialPageRoute<void>(
        settings: settings,
        builder: (_) => switch (settings.name) {
          '/details' => const DetailsScreen(),
          '/settings/delete-account' => const DeleteAccountScreen(),
          _ => const HomeScreen(),
        },
      ),
    );
  }
}

/// Each button: its label and what it shows in the result line.
final List<(String, Future<String> Function())> actions = [
  (
    'Haptics',
    () async {
      await Vibration.vibrate(duration: 50);
      return 'done';
    },
  ),
  (
    'Notify',
    () async {
      await notifications.initialize(settings: const InitializationSettings());
      await notifications.show(
        id: 1,
        title: 'Tapframe Fixture',
        body: 'Hello from the fixture',
      );
      return 'shown';
    },
  ),
  (
    'Camera',
    () async {
      final photo = await ImagePicker().pickImage(source: ImageSource.camera);
      if (photo == null) return 'cancelled';
      final image = await decodeImageFromList(await photo.readAsBytes());
      return '${image.width}x${image.height}';
    },
  ),
  (
    'Location',
    () async {
      final p = await Geolocator.getCurrentPosition();
      return '${p.latitude.toStringAsFixed(4)}, ${p.longitude.toStringAsFixed(4)}';
    },
  ),
  (
    'Share',
    () async {
      final r = await SharePlus.instance.share(
        ShareParams(uri: Uri.parse('https://tapframe.dev'), title: 'Share Tapframe'),
      );
      return r.status == ShareResultStatus.success ? 'shared' : 'closed';
    },
  ),
  ('Buy', buy),
  (
    'Sign in',
    () async {
      await GoogleSignIn.instance.initialize();
      final account = await GoogleSignIn.instance.authenticate();
      return 'signed in as ${account.displayName}';
    },
  ),
  (
    'Biometric',
    () async {
      final ok = await LocalAuthentication().authenticate(localizedReason: 'Confirm it’s you');
      return ok ? 'success' : 'failed';
    },
  ),
  (
    'Sensors',
    () async {
      final e = await accelerometerEventStream().first;
      return [e.x, e.y, e.z].map((v) => v.toStringAsFixed(2)).join(', ');
    },
  ),
];

Future<String> buy() async {
  final store = InAppPurchase.instance;
  final products = await store.queryProductDetails({productId});
  if (products.productDetails.isEmpty) return 'no product';
  final outcome = Completer<String>();
  final sub = store.purchaseStream.listen((purchases) {
    for (final p in purchases.where((p) => p.productID == productId)) {
      if (p.pendingCompletePurchase) unawaited(store.completePurchase(p));
      if (outcome.isCompleted) continue;
      if (p.status == PurchaseStatus.purchased) outcome.complete('purchased');
      if (p.status == PurchaseStatus.canceled) outcome.complete('cancelled');
      if (p.status == PurchaseStatus.error) outcome.complete('error');
    }
  });
  await store.buyNonConsumable(
    purchaseParam: PurchaseParam(productDetails: products.productDetails.first),
  );
  try {
    return await outcome.future;
  } finally {
    await sub.cancel();
  }
}

/// A widget the E2E tests find by id (`flt-semantics-identifier`).
Widget tagged(String id, Widget child) => Semantics(identifier: id, child: child);

class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key});

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  String result = 'Tap a button';
  int? count;
  String api = 'loading…';

  @override
  void initState() {
    super.initState();
    SharedPreferences.getInstance().then((prefs) {
      if (mounted) setState(() => count = prefs.getInt('count') ?? 0);
    });
    http
        .get(Uri.parse(apiUrl))
        .then((r) => (jsonDecode(r.body) as Map<String, dynamic>)['message'] as String? ?? 'no message')
        .catchError((Object e) => 'error: $e')
        .then((text) {
          if (mounted) setState(() => api = text);
        });
  }

  Future<void> run(String label, Future<String> Function() action) async {
    String text;
    try {
      text = '$label: ${await action()}';
    } catch (e) {
      text = '$label: error $e';
    }
    if (mounted) setState(() => result = text);
  }

  Future<void> increment() async {
    final next = (count ?? 0) + 1;
    setState(() => count = next);
    final prefs = await SharedPreferences.getInstance();
    await prefs.setInt('count', next);
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Scaffold(
      body: SafeArea(
        child: tagged(
          'list',
          ListView(
            padding: const EdgeInsets.all(16),
            children: [
              tagged('title', Text('Tapframe Fixture', style: theme.textTheme.headlineSmall)),
              const SizedBox(height: 12),
              tagged(
                'result',
                Container(
                  padding: const EdgeInsets.all(8),
                  color: const Color(0xFFEEF2FF),
                  child: Text(result),
                ),
              ),
              const SizedBox(height: 12),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  for (final (label, action) in actions)
                    tagged(
                      'btn-$label',
                      FilledButton(onPressed: () => run(label, action), child: Text(label)),
                    ),
                ],
              ),
              const SizedBox(height: 12),
              Align(
                alignment: Alignment.centerLeft,
                child: tagged(
                  'counter',
                  FilledButton(onPressed: increment, child: Text('Count: ${count ?? '…'}')),
                ),
              ),
              const SizedBox(height: 12),
              tagged('api', Text('API: $api')),
              tagged('demo', Text('Demo: ${Tapframe.isDemo}')),
              Row(
                children: [
                  tagged(
                    'link-details',
                    TextButton(
                      onPressed: () => Navigator.of(context).pushNamed('/details'),
                      child: const Text('Details'),
                    ),
                  ),
                  tagged(
                    'link-delete',
                    TextButton(
                      onPressed: () => Navigator.of(context).pushNamed('/settings/delete-account'),
                      child: const Text('Delete account'),
                    ),
                  ),
                ],
              ),
              for (var i = 0; i < listLength; i++) ListTile(title: Text('Row $i')),
            ],
          ),
        ),
      ),
    );
  }
}

class DetailsScreen extends StatelessWidget {
  const DetailsScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Details'), automaticallyImplyLeading: false),
      body: Padding(
        padding: const EdgeInsets.all(16),
        child: tagged('details', const Text('This is the details screen.')),
      ),
    );
  }
}

/// Excluded in tapframe.config.json: the demo blocks this route and shows a toast instead.
class DeleteAccountScreen extends StatelessWidget {
  const DeleteAccountScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: tagged('delete-account', const Text('Delete account (should never show in the demo)')),
    );
  }
}
