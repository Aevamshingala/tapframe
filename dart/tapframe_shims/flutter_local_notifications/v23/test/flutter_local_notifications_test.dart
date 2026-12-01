import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:flutter_local_notifications/src/tapframe/bridge/bridge.dart' show debugTapframeHost;
import 'package:flutter_local_notifications/src/tapframe/bridge/testing.dart';
import 'package:fake_async/fake_async.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:timezone/data/latest.dart' as tzdata;
import 'package:timezone/timezone.dart' as tz;

// kIsWeb is false on the VM (and resolvePlatformSpecificImplementation looks for the Android
// plugin), so these drive the registered WebFlutterLocalNotificationsPlugin directly: on the web
// the vendored FlutterLocalNotificationsPlugin resolves to that instance and makes these calls.
void main() {
  late RecordingHost page;
  late WebFlutterLocalNotificationsPlugin plugin;
  setUpAll(tzdata.initializeTimeZones);
  setUp(() {
    page = usePage(RecordingHost());
    WebFlutterLocalNotificationsPlugin.registerWith();
    plugin = FlutterLocalNotificationsPlatform.instance as WebFlutterLocalNotificationsPlugin;
  });
  tearDown(() => debugTapframeHost = null);

  test('registered as the platform; initialize and permission succeed', () async {
    expect(WebFlutterLocalNotificationsPlugin.isSupported, isTrue);
    expect(await plugin.initialize(), isTrue);
    expect(await plugin.requestNotificationsPermission(), isTrue);
    expect(plugin.permissionStatus, WebNotificationPermission.granted);
  });

  test('show posts the banner with title and body', () async {
    await plugin.show(id: 1, title: 'Order shipped', body: 'Arrives Friday');
    expect(page.sent.single.type, 'notification.show');
    expect(page.sent.single.payload, <String, Object?>{'title': 'Order shipped', 'body': 'Arrives Friday'});
  });

  test('zonedSchedule fires once after its delay; pending lists it until then; cancel stops it', () {
    fakeAsync((FakeAsync async) {
      final tz.TZDateTime at = tz.TZDateTime.now(tz.UTC).add(const Duration(seconds: 5));
      plugin.zonedSchedule(id: 7, title: 'Reminder', body: 'Stand up', scheduledDate: at);
      plugin.zonedSchedule(id: 8, title: 'Never', scheduledDate: at);
      async.flushMicrotasks();
      plugin.cancel(id: 8);
      List<PendingNotificationRequest>? pending;
      plugin.pendingNotificationRequests().then((List<PendingNotificationRequest> p) => pending = p);
      async.flushMicrotasks();
      expect(pending!.map((PendingNotificationRequest p) => p.id), <int>[7]);
      async.elapse(const Duration(seconds: 4));
      expect(page.sent, isEmpty);
      async.elapse(const Duration(seconds: 2));
      expect(page.sent.single.payload['title'], 'Reminder');
      plugin.pendingNotificationRequests().then((List<PendingNotificationRequest> p) => pending = p);
      async.flushMicrotasks();
      expect(pending, isEmpty);
    });
  });

  test('periodicallyShow repeats every interval until cancelAll', () {
    fakeAsync((FakeAsync async) {
      plugin.periodicallyShow(id: 2, title: 'Tick', repeatInterval: RepeatInterval.everyMinute);
      plugin.periodicallyShowWithDuration(
        id: 3,
        title: 'Tock',
        repeatDurationInterval: const Duration(seconds: 90),
      );
      async.elapse(const Duration(minutes: 3));
      expect(page.sent.where((Sent s) => s.payload['title'] == 'Tick'), hasLength(3));
      expect(page.sent.where((Sent s) => s.payload['title'] == 'Tock'), hasLength(2));
      plugin.cancelAll();
      async.elapse(const Duration(minutes: 3));
      expect(page.sent, hasLength(5));
    });
  });

  test('settings and details types of every platform are part of the API', () {
    const InitializationSettings settings = InitializationSettings(
      android: AndroidInitializationSettings('@mipmap/ic_launcher'),
      iOS: DarwinInitializationSettings(),
      linux: LinuxInitializationSettings(defaultActionName: 'Open'),
      web: WebInitializationSettings(),
    );
    const NotificationDetails details = NotificationDetails(
      android: AndroidNotificationDetails('c', 'Channel', importance: Importance.max),
      iOS: DarwinNotificationDetails(presentSound: true),
    );
    expect(settings.web, isNotNull);
    expect(details.android!.channelId, 'c');
  });
}
