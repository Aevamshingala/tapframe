// in_app_purchase on Tapframe (spec › Shims › purchases). The store is available and sells
// `options.products` (`[{ id, title, price, description?, currencyCode? }]`). Buying shows the
// player's purchase sheet (`purchase.sheet`); the outcome arrives on `purchaseStream` as purchased
// or canceled, as from a real store. Restoring re-sends this session's non-consumable purchases.
import 'dart:async';

import 'package:in_app_purchase_platform_interface/in_app_purchase_platform_interface.dart';

import 'bridge/bridge.dart' as tapframe;

const String _module = 'in_app_purchase';

/// `PurchaseVerificationData` of every demo purchase.
const String demoToken = 'tapframe-demo-token';

/// The first number in a price label: `$4.99` → 4.99, `4,99 €` → 4.99; 0 when there is none.
double rawPrice(String price) {
  final Match? m = RegExp(r'\d+(?:[.,]\d+)?').firstMatch(price);
  return m == null ? 0 : double.parse(m.group(0)!.replaceAll(',', '.'));
}

/// The products in `options.products`; entries without an id are skipped.
List<ProductDetails> demoProducts() {
  final Object? list = tapframe.shimOptions('purchases')['products'];
  final List<ProductDetails> out = <ProductDetails>[];
  for (final Object? item in list is List ? list : const <Object?>[]) {
    final Map<String, Object?>? p = tapframe.asMap(item);
    final String? id = tapframe.asString(p?['id']);
    if (id == null) continue;
    final String price = tapframe.asString(p?['price']) ?? '';
    out.add(
      ProductDetails(
        id: id,
        title: tapframe.asString(p?['title']) ?? id,
        description: tapframe.asString(p?['description']) ?? '',
        price: price,
        rawPrice: rawPrice(price),
        currencyCode: tapframe.asString(p?['currencyCode']) ?? 'USD',
      ),
    );
  }
  return out;
}

class TapframeInAppPurchase extends InAppPurchasePlatform {
  /// Called by Flutter's web plugin registrant before the app's `main`.
  static void registerWith([Object? registrar]) {
    InAppPurchasePlatform.instance = TapframeInAppPurchase();
  }

  final StreamController<List<PurchaseDetails>> _updates =
      StreamController<List<PurchaseDetails>>.broadcast();
  final List<PurchaseDetails> _owned = <PurchaseDetails>[];
  int _count = 0;

  @override
  Stream<List<PurchaseDetails>> get purchaseStream => _updates.stream;

  @override
  Future<bool> isAvailable() async => true;

  @override
  Future<ProductDetailsResponse> queryProductDetails(Set<String> identifiers) async {
    tapframe.logOnce(_module, 'queryProductDetails');
    final List<ProductDetails> found = demoProducts()
        .where((ProductDetails p) => identifiers.contains(p.id))
        .toList();
    final Set<String> foundIds = found.map((ProductDetails p) => p.id).toSet();
    return ProductDetailsResponse(
      productDetails: found,
      notFoundIDs: identifiers.where((String id) => !foundIds.contains(id)).toList(),
    );
  }

  PurchaseDetails _details(String productId, PurchaseStatus status) => PurchaseDetails(
    purchaseID: 'tapframe-${++_count}',
    productID: productId,
    verificationData: PurchaseVerificationData(
      localVerificationData: demoToken,
      serverVerificationData: demoToken,
      source: 'tapframe',
    ),
    transactionDate: '${DateTime.now().millisecondsSinceEpoch}',
    status: status,
  );

  Future<void> _purchase(ProductDetails product, {required bool consumable}) async {
    final Map<String, Object?> reply = await tapframe.request('purchase.sheet', <String, Object?>{
      'productId': product.id,
      'title': product.title,
      'price': product.price,
    });
    final bool bought = reply['result'] == 'purchased';
    final PurchaseDetails details = _details(
      product.id,
      bought ? PurchaseStatus.purchased : PurchaseStatus.canceled,
    )..pendingCompletePurchase = bought;
    if (bought && !consumable) _owned.add(details);
    _updates.add(<PurchaseDetails>[details]);
  }

  /// Like a store: returns as soon as the purchase starts; the outcome comes on [purchaseStream].
  @override
  Future<bool> buyNonConsumable({required PurchaseParam purchaseParam}) async {
    tapframe.logOnce(_module, 'buyNonConsumable');
    unawaited(_purchase(purchaseParam.productDetails, consumable: false));
    return true;
  }

  @override
  Future<bool> buyConsumable({required PurchaseParam purchaseParam, bool autoConsume = true}) async {
    tapframe.logOnce(_module, 'buyConsumable');
    unawaited(_purchase(purchaseParam.productDetails, consumable: true));
    return true;
  }

  @override
  Future<void> completePurchase(PurchaseDetails purchase) async {
    purchase.pendingCompletePurchase = false;
  }

  @override
  Future<void> restorePurchases({String? applicationUserName}) async {
    tapframe.logOnce(_module, 'restorePurchases');
    _updates.add(
      _owned.map((PurchaseDetails p) => _details(p.productID, PurchaseStatus.restored)).toList(),
    );
  }

  @override
  Future<String> countryCode() async => 'US';
}
