// flutter_local_notifications on Tapframe (spec › Shims › notifications). On the web the plugin
// talks to `WebFlutterLocalNotificationsPlugin`, so this class has that name and the public API of
// flutter_local_notifications_web's version. Permissions are granted; `show` posts the player's
// banner (`notification.show`); scheduled notifications fire after their delay with a timer, and
// periodic ones every interval while the demo runs. Repeats set with `matchDateTimeComponents`
// fire once. Tapping the banner doesn't call `onDidReceiveNotificationResponse`.
import 'dart:async';

import 'package:flutter_local_notifications_platform_interface/flutter_local_notifications_platform_interface.dart';
import 'package:timezone/timezone.dart' as tz;

import '../web/details.dart';
import '../web/permission.dart';
import 'bridge/bridge.dart' as tapframe;

const String _module = 'flutter_local_notifications';

/// Longest delay a browser timer supports (about 24.8 days); later notifications never fire.
const Duration maxDelay = Duration(milliseconds: 2147483647);

const Map<RepeatInterval, Duration> repeatDurations = <RepeatInterval, Duration>{
  RepeatInterval.everyMinute: Duration(minutes: 1),
  RepeatInterval.hourly: Duration(hours: 1),
  RepeatInterval.daily: Duration(days: 1),
  RepeatInterval.weekly: Duration(days: 7),
};

class _Pending {
  _Pending(this.request, this.timer);

  final PendingNotificationRequest request;
  final Timer timer;
}

class WebFlutterLocalNotificationsPlugin extends FlutterLocalNotificationsPlatform {
  /// Called by Flutter's web plugin registrant before the app's `main`.
  static void registerWith([Object? registrar]) {
    FlutterLocalNotificationsPlatform.instance = WebFlutterLocalNotificationsPlugin();
  }

  /// Notifications always work in a demo.
  static bool get isSupported => true;

  final Map<int, _Pending> _pending = <int, _Pending>{};

  Future<bool?> initialize({
    DidReceiveNotificationResponseCallback? onDidReceiveNotificationResponse,
  }) async {
    tapframe.logOnce(_module, 'initialize');
    return true;
  }

  Future<bool?> requestNotificationsPermission() async {
    tapframe.logOnce(_module, 'requestNotificationsPermission');
    return true;
  }

  WebNotificationPermission get permissionStatus => WebNotificationPermission.granted;

  void _banner(String? title, String? body) {
    tapframe.emit('notification.show', <String, Object?>{
      'title': title ?? '',
      'body': body ?? '',
    });
  }

  @override
  Future<void> show({
    required int id,
    String? title,
    String? body,
    String? payload,
    WebNotificationDetails? notificationDetails,
  }) async {
    tapframe.logOnce(_module, 'show');
    _banner(title, body);
  }

  void _schedule(int id, String? title, String? body, String? payload, Timer Function(void Function()) start) {
    _pending.remove(id)?.timer.cancel();
    _pending[id] = _Pending(
      PendingNotificationRequest(id, title, body, payload),
      start(() => _banner(title, body)),
    );
  }

  @override
  Future<void> zonedSchedule({
    required int id,
    String? title,
    String? body,
    required tz.TZDateTime scheduledDate,
    String? payload,
    DateTimeComponents? matchDateTimeComponents,
    WebNotificationDetails? notificationDetails,
  }) async {
    tapframe.logOnce(_module, 'zonedSchedule');
    final Duration delay = Duration(
      milliseconds: scheduledDate.millisecondsSinceEpoch - DateTime.now().millisecondsSinceEpoch,
    );
    if (delay > maxDelay) return;
    _schedule(id, title, body, payload, (void Function() fire) {
      return Timer(delay.isNegative ? Duration.zero : delay, () {
        _pending.remove(id);
        fire();
      });
    });
  }

  @override
  Future<void> periodicallyShow({
    required int id,
    String? title,
    String? body,
    required RepeatInterval repeatInterval,
  }) async {
    tapframe.logOnce(_module, 'periodicallyShow');
    final Duration every = repeatDurations[repeatInterval]!;
    _schedule(id, title, body, null, (void Function() fire) => Timer.periodic(every, (_) => fire()));
  }

  @override
  Future<void> periodicallyShowWithDuration({
    required int id,
    String? title,
    String? body,
    required Duration repeatDurationInterval,
  }) async {
    tapframe.logOnce(_module, 'periodicallyShowWithDuration');
    if (repeatDurationInterval > maxDelay || repeatDurationInterval <= Duration.zero) return;
    _schedule(
      id,
      title,
      body,
      null,
      (void Function() fire) => Timer.periodic(repeatDurationInterval, (_) => fire()),
    );
  }

  @override
  Future<void> cancel({required int id}) async {
    _pending.remove(id)?.timer.cancel();
  }

  @override
  Future<void> cancelAll() async {
    for (final _Pending p in _pending.values) {
      p.timer.cancel();
    }
    _pending.clear();
  }

  @override
  Future<void> cancelAllPendingNotifications() => cancelAll();

  @override
  Future<NotificationAppLaunchDetails?> getNotificationAppLaunchDetails() async =>
      const NotificationAppLaunchDetails(false);

  @override
  Future<List<ActiveNotification>> getActiveNotifications() async => <ActiveNotification>[];

  @override
  Future<List<PendingNotificationRequest>> pendingNotificationRequests() async =>
      _pending.values.map((_Pending p) => p.request).toList();
}
