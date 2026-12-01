import 'package:flutter_test/flutter_test.dart';
import 'package:in_app_purchase/in_app_purchase.dart';
import 'package:in_app_purchase/src/tapframe/bridge/bridge.dart' show debugTapframeHost;
import 'package:in_app_purchase/src/tapframe/bridge/testing.dart';
import 'package:in_app_purchase/src/tapframe/in_app_purchase_tapframe.dart';

final Map<String, Object?> products = <String, Object?>{
  'products': <Object?>[
    <String, Object?>{'id': 'pro', 'title': 'Pro', 'price': r'$4.99'},
    <String, Object?>{'id': 'coins', 'title': '100 coins', 'price': '0,99 €', 'currencyCode': 'EUR'},
    <String, Object?>{'title': 'no id'},
  ],
};

RecordingHost store(String result) => usePage(RecordingHost(
  manifest: manifestWith('in_app_purchase', 'purchases', products),
  replies: <String, Object?>{'purchase.sheet': <String, Object?>{'result': result}},
));

void main() {
  setUp(TapframeInAppPurchase.registerWith);
  tearDown(() => debugTapframeHost = null);

  test('the store is available and sells options.products', () async {
    store('purchased');
    expect(await InAppPurchase.instance.isAvailable(), isTrue);
    final ProductDetailsResponse r = await InAppPurchase.instance.queryProductDetails(
      <String>{'pro', 'coins', 'missing'},
    );
    expect(r.productDetails.map((ProductDetails p) => p.id), <String>['pro', 'coins']);
    expect(r.notFoundIDs, <String>['missing']);
    expect(r.productDetails.first.rawPrice, 4.99);
    expect(r.productDetails.last.currencyCode, 'EUR');
    expect(r.productDetails.last.rawPrice, 0.99);
    expect(await InAppPurchase.instance.countryCode(), 'US');
  });

  test('buying shows the sheet; the outcome arrives on purchaseStream', () async {
    final RecordingHost page = store('purchased');
    final ProductDetails pro = (await InAppPurchase.instance.queryProductDetails(<String>{'pro'}))
        .productDetails
        .single;
    final Future<List<PurchaseDetails>> next = InAppPurchase.instance.purchaseStream.first;
    expect(await InAppPurchase.instance.buyNonConsumable(purchaseParam: PurchaseParam(productDetails: pro)), isTrue);
    final PurchaseDetails p = (await next).single;
    expect(p.status, PurchaseStatus.purchased);
    expect(p.productID, 'pro');
    expect(p.pendingCompletePurchase, isTrue);
    expect(p.verificationData.serverVerificationData, 'tapframe-demo-token');
    expect(page.sent.single.payload, <String, Object?>{'productId': 'pro', 'title': 'Pro', 'price': r'$4.99'});
    await InAppPurchase.instance.completePurchase(p);
    expect(p.pendingCompletePurchase, isFalse);
  });

  test('cancelling gives canceled; restore re-sends owned non-consumables only', () async {
    store('cancelled');
    final ProductDetailsResponse r = await InAppPurchase.instance.queryProductDetails(<String>{'pro', 'coins'});
    final Future<List<PurchaseDetails>> cancelled = InAppPurchase.instance.purchaseStream.first;
    await InAppPurchase.instance.buyNonConsumable(purchaseParam: PurchaseParam(productDetails: r.productDetails.first));
    expect((await cancelled).single.status, PurchaseStatus.canceled);

    store('purchased');
    for (final ProductDetails p in r.productDetails) {
      final Future<List<PurchaseDetails>> done = InAppPurchase.instance.purchaseStream.first;
      if (p.id == 'coins') {
        await InAppPurchase.instance.buyConsumable(purchaseParam: PurchaseParam(productDetails: p));
      } else {
        await InAppPurchase.instance.buyNonConsumable(purchaseParam: PurchaseParam(productDetails: p));
      }
      await done;
    }
    final Future<List<PurchaseDetails>> restored = InAppPurchase.instance.purchaseStream.first;
    await InAppPurchase.instance.restorePurchases();
    final List<PurchaseDetails> list = await restored;
    expect(list.map((PurchaseDetails p) => p.productID), <String>['pro']);
    expect(list.single.status, PurchaseStatus.restored);
  });

  test('no player: the sheet times out as cancelled', () async {
    final ProductDetails p = ProductDetails(
      id: 'x', title: 'X', description: '', price: '1', rawPrice: 1, currencyCode: 'USD',
    );
    final Future<List<PurchaseDetails>> next = InAppPurchase.instance.purchaseStream.first;
    await InAppPurchase.instance.buyConsumable(purchaseParam: PurchaseParam(productDetails: p));
    expect((await next).single.status, PurchaseStatus.canceled);
  });
}
