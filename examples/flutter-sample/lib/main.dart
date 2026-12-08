// Trail Log: save the spots you like on your walks. Two screens:
//   /     today's trail conditions (package:http) and your saved spots (shared_preferences),
//         each one shareable (share_plus);
//   /new  a new spot: where you are (geolocator) and a photo (image_picker camera).
//
// Semantics are always on and widgets carry `Semantics(identifier:)`, so the Tapframe acceptance
// test can find them in the DOM (Flutter draws to a canvas otherwise). Nothing here knows about
// Tapframe: `tapframe build` swaps each plugin for its demo shim.
import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter/rendering.dart';
import 'package:flutter_web_plugins/url_strategy.dart';
import 'package:geolocator/geolocator.dart';
import 'package:http/http.dart' as http;
import 'package:image_picker/image_picker.dart';
import 'package:material_ui/material_ui.dart';
import 'package:share_plus/share_plus.dart';
import 'package:shared_preferences/shared_preferences.dart';

const conditionsUrl = 'https://api.sample.test/v1/trails/conditions';
const spotsKey = 'spots';
const forest = Color(0xFF2E6B4F);

void main() {
  usePathUrlStrategy();
  WidgetsFlutterBinding.ensureInitialized();
  SemanticsBinding.instance.ensureSemantics();
  runApp(const TrailLogApp());
}

/// A widget the acceptance test finds by id (`flt-semantics-identifier`).
Widget tagged(String id, Widget child) => Semantics(identifier: id, child: child);

class Spot {
  const Spot({required this.name, required this.note, this.lat, this.lon});

  factory Spot.fromJson(Map<String, dynamic> j) => Spot(
    name: j['name'] as String? ?? 'Unnamed spot',
    note: j['note'] as String? ?? '',
    lat: (j['lat'] as num?)?.toDouble(),
    lon: (j['lon'] as num?)?.toDouble(),
  );

  final String name;
  final String note;
  final double? lat;
  final double? lon;

  String? get place =>
      lat == null || lon == null ? null : '${lat!.toStringAsFixed(4)}, ${lon!.toStringAsFixed(4)}';

  Map<String, Object?> toJson() => {'name': name, 'note': note, 'lat': lat, 'lon': lon};
}

Future<List<Spot>> loadSpots() async {
  final prefs = await SharedPreferences.getInstance();
  final raw = prefs.getString(spotsKey);
  if (raw == null) return [];
  try {
    return [
      for (final j in jsonDecode(raw) as List<dynamic>) Spot.fromJson(j as Map<String, dynamic>),
    ];
  } on FormatException {
    return [];
  }
}

Future<void> saveSpots(List<Spot> spots) async {
  final prefs = await SharedPreferences.getInstance();
  await prefs.setString(spotsKey, jsonEncode([for (final s in spots) s.toJson()]));
}

class TrailLogApp extends StatelessWidget {
  const TrailLogApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Trail Log',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(colorSchemeSeed: forest),
      onGenerateRoute: (settings) => MaterialPageRoute<bool>(
        settings: settings,
        builder: (_) => switch (settings.name) {
          '/new' => const NewSpotScreen(),
          _ => const HomeScreen(),
        },
      ),
    );
  }
}

class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key});

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  List<Spot>? spots;
  String conditions = 'Checking trail conditions…';
  String status = '';

  @override
  void initState() {
    super.initState();
    reload();
    http
        .get(Uri.parse(conditionsUrl))
        .then((r) {
          final j = jsonDecode(r.body) as Map<String, dynamic>;
          return j['summary'] as String? ?? 'No report today.';
        })
        .catchError((Object _) => 'Couldn’t load trail conditions.')
        .then((text) {
          if (mounted) setState(() => conditions = text);
        });
  }

  Future<void> reload() async {
    final list = await loadSpots();
    if (mounted) setState(() => spots = list);
  }

  Future<void> share(Spot spot) async {
    final where = spot.place == null ? '' : ' (${spot.place})';
    final r = await SharePlus.instance.share(
      ShareParams(text: 'A spot I like on my walks: ${spot.name}$where', title: 'Share ${spot.name}'),
    );
    if (!mounted) return;
    setState(
      () => status = r.status == ShareResultStatus.success
          ? 'Shared ${spot.name}'
          : 'Share closed',
    );
  }

  Future<void> addSpot() async {
    final saved = await Navigator.of(context).pushNamed<bool>('/new');
    await reload();
    if (saved == true && mounted) setState(() => status = 'Spot saved');
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final list = spots;
    return Scaffold(
      appBar: AppBar(title: tagged('title', const Text('Trail Log'))),
      floatingActionButton: tagged(
        'new-spot',
        FloatingActionButton.extended(
          onPressed: addSpot,
          icon: const Icon(Icons.add_location_alt),
          label: const Text('New spot'),
        ),
      ),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 96),
        children: [
          Card(
            color: theme.colorScheme.primaryContainer,
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('Trail conditions', style: theme.textTheme.labelLarge),
                  const SizedBox(height: 4),
                  tagged('conditions', Text(conditions)),
                ],
              ),
            ),
          ),
          const SizedBox(height: 12),
          tagged(
            'spot-count',
            Text(
              list == null ? 'Loading spots…' : '${list.length} saved spots',
              style: theme.textTheme.titleMedium,
            ),
          ),
          if (list != null)
            for (final (i, spot) in list.indexed)
              tagged(
                'spot-$i',
                Card(
                  child: ListTile(
                    leading: const Icon(Icons.place, color: forest),
                    title: Text(spot.name),
                    subtitle: tagged(
                      'spot-details-$i',
                      Text([spot.note, ?spot.place].where((s) => s.isNotEmpty).join(' · ')),
                    ),
                    trailing: tagged(
                      'share-$i',
                      IconButton(
                        tooltip: 'Share ${spot.name}',
                        icon: const Icon(Icons.share),
                        onPressed: () => share(spot),
                      ),
                    ),
                  ),
                ),
              ),
          const SizedBox(height: 8),
          tagged('status', Text(status)),
        ],
      ),
    );
  }
}

class NewSpotScreen extends StatefulWidget {
  const NewSpotScreen({super.key});

  @override
  State<NewSpotScreen> createState() => _NewSpotScreenState();
}

class _NewSpotScreenState extends State<NewSpotScreen> {
  final name = TextEditingController(text: 'Old oak by the bridge');
  Position? position;
  Uint8List? photo;
  String photoSize = '';
  String status = '';

  @override
  void dispose() {
    name.dispose();
    super.dispose();
  }

  Future<void> locate() async {
    setState(() => status = 'Finding you…');
    var permission = await Geolocator.checkPermission();
    if (permission == LocationPermission.denied) {
      permission = await Geolocator.requestPermission();
    }
    if (permission == LocationPermission.denied ||
        permission == LocationPermission.deniedForever) {
      if (mounted) setState(() => status = 'Location permission is off');
      return;
    }
    final p = await Geolocator.getCurrentPosition();
    if (mounted) {
      setState(() {
        position = p;
        status = '';
      });
    }
  }

  Future<void> takePhoto() async {
    final file = await ImagePicker().pickImage(source: ImageSource.camera);
    if (file == null) {
      if (mounted) setState(() => status = 'No photo taken');
      return;
    }
    final bytes = await file.readAsBytes();
    final image = await decodeImageFromList(bytes);
    if (mounted) {
      setState(() {
        photo = bytes;
        photoSize = '${image.width}x${image.height}';
      });
    }
  }

  Future<void> save() async {
    final n = name.text.trim();
    if (n.isEmpty) {
      setState(() => status = 'Give the spot a name first');
      return;
    }
    final spots = await loadSpots();
    spots.add(
      Spot(
        name: n,
        note: photo == null ? 'No photo' : 'With photo',
        lat: position?.latitude,
        lon: position?.longitude,
      ),
    );
    await saveSpots(spots);
    if (mounted) Navigator.of(context).pop(true);
  }

  @override
  Widget build(BuildContext context) {
    final p = position;
    final img = photo;
    return Scaffold(
      appBar: AppBar(title: const Text('New spot')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          tagged(
            'name',
            TextField(
              controller: name,
              decoration: const InputDecoration(
                labelText: 'Name',
                border: OutlineInputBorder(),
              ),
            ),
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              tagged(
                'btn-locate',
                OutlinedButton.icon(
                  onPressed: locate,
                  icon: const Icon(Icons.my_location),
                  label: const Text('Use my location'),
                ),
              ),
              const SizedBox(width: 8),
              tagged(
                'btn-photo',
                OutlinedButton.icon(
                  onPressed: takePhoto,
                  icon: const Icon(Icons.photo_camera),
                  label: const Text('Take photo'),
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          tagged(
            'location',
            Text(
              p == null
                  ? 'No location yet'
                  : 'Location: ${p.latitude.toStringAsFixed(4)}, ${p.longitude.toStringAsFixed(4)}',
            ),
          ),
          const SizedBox(height: 12),
          if (img != null) ...[
            ClipRRect(
              borderRadius: BorderRadius.circular(12),
              child: Image.memory(img, height: 200, fit: BoxFit.cover),
            ),
            const SizedBox(height: 4),
            tagged('photo-size', Text('Photo: $photoSize')),
          ] else
            tagged('photo-size', const Text('No photo yet')),
          const SizedBox(height: 16),
          tagged(
            'btn-save',
            FilledButton(onPressed: save, child: const Text('Save spot')),
          ),
          const SizedBox(height: 8),
          tagged('new-status', Text(status)),
        ],
      ),
    );
  }
}
