// `purchases` shim → react-native-iap (v12 API) and react-native-purchases (RevenueCat, v12 API): one
// file for both (spec › Shims), so they sell the same `options.products`
// (`[{ id, title, price, description?, currencyCode?, packageType?, entitlement? }]`) and share this
// session's demo purchases: something bought through one shows up in the other's restore. A purchase
// shows the player's sheet (`purchase.sheet`) and resolves per its reply.
//
// Cancelling: react-native-iap reports it to the error listeners and resolves undefined (DECISIONS
// M1.9). react-native-purchases has no other channel for it, so its purchase calls reject with the
// SDK's own cancel error (`code: '1'`, `userCancelled: true`), which every RevenueCat app already
// catches; resolving would send the app down its "purchased" path. Nothing else here rejects.
import { platformLook, request, shimOptions } from '@tapframe/bridge-client';
import { asyncFn, isObject, notify, str, subscription, syncFn } from '../lib/fn.js';

// Shared by both modules

type DemoProduct = {
  id: string;
  title: string;
  price: string;
  description: string;
  currencyCode: string;
  /** react-native-purchases: a PACKAGE_TYPE key (`MONTHLY`, `ANNUAL`, ...) or undefined (custom). */
  packageType: string | undefined;
  /** react-native-purchases: the entitlement the product unlocks. */
  entitlement: string;
};

/** react-native-purchases PACKAGE_TYPE → RevenueCat's package id, ISO 8601 period, months. */
const PERIODS: Record<string, { id: string; period: string | null; months: number }> = {
  LIFETIME: { id: '$rc_lifetime', period: null, months: 0 },
  ANNUAL: { id: '$rc_annual', period: 'P1Y', months: 12 },
  SIX_MONTH: { id: '$rc_six_month', period: 'P6M', months: 6 },
  THREE_MONTH: { id: '$rc_three_month', period: 'P3M', months: 3 },
  TWO_MONTH: { id: '$rc_two_month', period: 'P2M', months: 2 },
  MONTHLY: { id: '$rc_monthly', period: 'P1M', months: 1 },
  WEEKLY: { id: '$rc_weekly', period: 'P1W', months: 0 },
};

/** One demo purchase, in neither module's shape. */
type Owned = { productId: string; transactionId: string; date: number; subscription: boolean };

const owned: Owned[] = [];
/** react-native-purchases customer info listeners: told about a purchase through either module. */
const customerInfoListeners = new Set<(info: CustomerInfo) => void>();

function products(): DemoProduct[] {
  const list = shimOptions('purchases').products;
  if (!Array.isArray(list)) return [];
  return list.filter(isObject).flatMap((p) => {
    const id = str(p.id);
    if (!id) return [];
    const packageType = str(p.packageType).toUpperCase();
    return [
      {
        id,
        title: str(p.title, id),
        price: str(p.price),
        description: str(p.description),
        currencyCode: str(p.currencyCode) || 'USD',
        packageType: Object.prototype.hasOwnProperty.call(PERIODS, packageType)
          ? packageType
          : undefined,
        entitlement: str(p.entitlement) || id,
      },
    ];
  });
}

/** The first number in a price label: `$4.99` → 4.99, `4,99 €` → 4.99; 0 when there is none. */
function rawPrice(price: string): number {
  const m = /\d+(?:[.,]\d+)?/.exec(price);
  return m ? Number(m[0].replace(',', '.')) : 0;
}

/** Shows the player's purchase sheet; true when the visitor chose to buy. */
async function sheet(productId: string): Promise<boolean> {
  const p = products().find((x) => x.id === productId);
  const reply = await request('purchase.sheet', {
    productId,
    title: p?.title ?? productId,
    price: p?.price ?? '',
  });
  return reply.result === 'purchased';
}

function record(productId: string, subscription: boolean): Owned {
  const now = Date.now();
  const purchase: Owned = {
    productId,
    transactionId: `tapframe-${now}-${owned.length + 1}`,
    date: now,
    subscription,
  };
  owned.push(purchase);
  notify(customerInfoListeners, customerInfo());
  return purchase;
}

// react-native-iap

const IAP = 'react-native-iap';

export const ErrorCode = {
  E_UNKNOWN: 'E_UNKNOWN',
  E_USER_CANCELLED: 'E_USER_CANCELLED',
  E_ITEM_UNAVAILABLE: 'E_ITEM_UNAVAILABLE',
  E_NOT_PREPARED: 'E_NOT_PREPARED',
} as const;

type Purchase = {
  productId: string;
  transactionId: string;
  transactionDate: number;
  transactionReceipt: string;
  purchaseToken: string;
};
type PurchaseError = { code: string; message: string; productId?: string };

const updated = new Set<(purchase: Purchase) => void>();
const errors = new Set<(error: PurchaseError) => void>();

const iapPurchase = (o: Owned): Purchase => ({
  productId: o.productId,
  transactionId: o.transactionId,
  transactionDate: o.date,
  transactionReceipt: 'tapframe-demo-receipt',
  purchaseToken: 'tapframe-demo-token',
});

const product = (p: DemoProduct, type: 'iap' | 'subs') => ({
  type,
  productId: p.id,
  title: p.title,
  description: '',
  price: p.price,
  localizedPrice: p.price,
  currency: '',
});

const skuList = (arg: unknown): string[] => {
  const skus = isObject(arg) ? arg.skus : arg;
  return Array.isArray(skus) ? skus.map(String) : [];
};

const byIds = (arg: unknown, type: 'iap' | 'subs') => {
  const ids = skuList(arg);
  return products()
    .filter((p) => ids.includes(p.id))
    .map((p) => product(p, type));
};

/** `{ sku }` (iOS) or `{ skus: [...] }` (Android); v11 also took the sku as a plain string. */
const requestedSku = (arg: unknown): string =>
  typeof arg === 'string' ? arg : isObject(arg) ? str(arg.sku) || skuList(arg)[0] || '' : '';

const buy = (subscription: boolean) =>
  async function (arg: unknown): Promise<Purchase | undefined> {
    const productId = requestedSku(arg);
    if (!(await sheet(productId))) {
      notify(errors, { code: ErrorCode.E_USER_CANCELLED, message: 'User cancelled', productId });
      return undefined;
    }
    const purchase = iapPurchase(record(productId, subscription));
    notify(updated, purchase);
    return purchase;
  };

export const initConnection = asyncFn(
  IAP,
  'initConnection',
  () => true,
  () => true,
);
export const endConnection = asyncFn(
  IAP,
  'endConnection',
  () => true,
  () => true,
);

export const getProducts = asyncFn(
  IAP,
  'getProducts',
  (arg: { skus: string[] }) => byIds(arg, 'iap'),
  () => [],
);

export const getSubscriptions = asyncFn(
  IAP,
  'getSubscriptions',
  (arg: { skus: string[] }) => byIds(arg, 'subs'),
  () => [],
);

export const requestPurchase = asyncFn(IAP, 'requestPurchase', buy(false), () => undefined);
export const requestSubscription = asyncFn(IAP, 'requestSubscription', buy(true), () => undefined);

export const finishTransaction = asyncFn(
  IAP,
  'finishTransaction',
  () => true,
  () => true,
);

export const getAvailablePurchases = asyncFn(
  IAP,
  'getAvailablePurchases',
  () => owned.map(iapPurchase),
  () => [],
);

export const getPurchaseHistory = asyncFn(
  IAP,
  'getPurchaseHistory',
  () => owned.map(iapPurchase),
  () => [],
);

export const purchaseUpdatedListener = syncFn(
  IAP,
  'purchaseUpdatedListener',
  (listener: (purchase: Purchase) => void) => subscription(updated, listener),
  () => ({ remove() {} }),
);

export const purchaseErrorListener = syncFn(
  IAP,
  'purchaseErrorListener',
  (listener: (error: PurchaseError) => void) => subscription(errors, listener),
  () => ({ remove() {} }),
);

// react-native-purchases (RevenueCat)

const RC = 'react-native-purchases';
const OFFERING = 'default';
const ANONYMOUS = '$RCAnonymousID:tapframe-demo';
const DAY_MS = 86_400_000;

export const PURCHASES_ERROR_CODE = {
  UNKNOWN_ERROR: '0',
  PURCHASE_CANCELLED_ERROR: '1',
  STORE_PROBLEM_ERROR: '2',
  PURCHASE_NOT_ALLOWED_ERROR: '3',
  PURCHASE_INVALID_ERROR: '4',
  PRODUCT_NOT_AVAILABLE_FOR_PURCHASE_ERROR: '5',
  PRODUCT_ALREADY_PURCHASED_ERROR: '6',
  RECEIPT_ALREADY_IN_USE_ERROR: '7',
  INVALID_RECEIPT_ERROR: '8',
  MISSING_RECEIPT_FILE_ERROR: '9',
  NETWORK_ERROR: '10',
  INVALID_CREDENTIALS_ERROR: '11',
  UNEXPECTED_BACKEND_RESPONSE_ERROR: '12',
  RECEIPT_IN_USE_BY_OTHER_SUBSCRIBER_ERROR: '13',
  INVALID_APP_USER_ID_ERROR: '14',
  OPERATION_ALREADY_IN_PROGRESS_ERROR: '15',
  UNKNOWN_BACKEND_ERROR: '16',
  INVALID_APPLE_SUBSCRIPTION_KEY_ERROR: '17',
  INELIGIBLE_ERROR: '18',
  INSUFFICIENT_PERMISSIONS_ERROR: '19',
  PAYMENT_PENDING_ERROR: '20',
  INVALID_SUBSCRIBER_ATTRIBUTES_ERROR: '21',
  LOG_OUT_ANONYMOUS_USER_ERROR: '22',
  CONFIGURATION_ERROR: '23',
  UNSUPPORTED_ERROR: '24',
  EMPTY_SUBSCRIBER_ATTRIBUTES_ERROR: '25',
  PRODUCT_DISCOUNT_MISSING_IDENTIFIER_ERROR: '26',
  PRODUCT_DISCOUNT_MISSING_SUBSCRIPTION_GROUP_IDENTIFIER_ERROR: '28',
  CUSTOMER_INFO_ERROR: '29',
  SYSTEM_INFO_ERROR: '30',
  BEGIN_REFUND_REQUEST_ERROR: '31',
  PRODUCT_REQUEST_TIMED_OUT_ERROR: '32',
  API_ENDPOINT_BLOCKED: '33',
  INVALID_PROMOTIONAL_OFFER_ERROR: '34',
  OFFLINE_CONNECTION_ERROR: '35',
  FEATURE_NOT_AVAILABLE_IN_CUSTOM_ENTITLEMENTS_COMPUTATION_MODE: '36',
  SIGNATURE_VERIFICATION_ERROR: '37',
  FEATURE_NOT_SUPPORTED_WITH_STORE_KIT_1: '38',
  INVALID_WEB_PURCHASE_TOKEN: '39',
  PURCHASE_BELONGS_TO_OTHER_USER: '40',
  EXPIRED_WEB_PURCHASE_TOKEN: '41',
  TEST_STORE_SIMULATED_PURCHASE_ERROR: '42',
} as const;

export const PACKAGE_TYPE = {
  UNKNOWN: 'UNKNOWN',
  CUSTOM: 'CUSTOM',
  LIFETIME: 'LIFETIME',
  ANNUAL: 'ANNUAL',
  SIX_MONTH: 'SIX_MONTH',
  THREE_MONTH: 'THREE_MONTH',
  TWO_MONTH: 'TWO_MONTH',
  MONTHLY: 'MONTHLY',
  WEEKLY: 'WEEKLY',
} as const;
export const INTRO_ELIGIBILITY_STATUS = {
  INTRO_ELIGIBILITY_STATUS_UNKNOWN: 0,
  INTRO_ELIGIBILITY_STATUS_INELIGIBLE: 1,
  INTRO_ELIGIBILITY_STATUS_ELIGIBLE: 2,
  INTRO_ELIGIBILITY_STATUS_NO_INTRO_OFFER_EXISTS: 3,
} as const;
export const PRODUCT_CATEGORY = {
  NON_SUBSCRIPTION: 'NON_SUBSCRIPTION',
  SUBSCRIPTION: 'SUBSCRIPTION',
  UNKNOWN: 'UNKNOWN',
} as const;
export const PRODUCT_TYPE = {
  CONSUMABLE: 'CONSUMABLE',
  NON_CONSUMABLE: 'NON_CONSUMABLE',
  NON_RENEWABLE_SUBSCRIPTION: 'NON_RENEWABLE_SUBSCRIPTION',
  AUTO_RENEWABLE_SUBSCRIPTION: 'AUTO_RENEWABLE_SUBSCRIPTION',
  PREPAID_SUBSCRIPTION: 'PREPAID_SUBSCRIPTION',
  UNKNOWN: 'UNKNOWN',
} as const;
export const PURCHASE_TYPE = { INAPP: 'inapp', SUBS: 'subs' } as const;
export const BILLING_FEATURE = {
  SUBSCRIPTIONS: 0,
  SUBSCRIPTIONS_UPDATE: 1,
  IN_APP_ITEMS_ON_VR: 2,
  SUBSCRIPTIONS_ON_VR: 3,
  PRICE_CHANGE_CONFIRMATION: 4,
} as const;
export const REFUND_REQUEST_STATUS = { SUCCESS: 0, USER_CANCELLED: 1, ERROR: 2 } as const;
export const LOG_LEVEL = {
  VERBOSE: 'VERBOSE',
  DEBUG: 'DEBUG',
  INFO: 'INFO',
  WARN: 'WARN',
  ERROR: 'ERROR',
} as const;
export const PRORATION_MODE = {
  UNKNOWN_SUBSCRIPTION_UPGRADE_DOWNGRADE_POLICY: 0,
  IMMEDIATE_WITH_TIME_PRORATION: 1,
  IMMEDIATE_AND_CHARGE_PRORATED_PRICE: 2,
  IMMEDIATE_WITHOUT_PRORATION: 3,
  DEFERRED: 6,
  IMMEDIATE_AND_CHARGE_FULL_PRICE: 5,
} as const;
export const STORE_REPLACEMENT_MODE = {
  WITHOUT_PRORATION: 'WITHOUT_PRORATION',
  WITH_TIME_PRORATION: 'WITH_TIME_PRORATION',
  CHARGE_FULL_PRICE: 'CHARGE_FULL_PRICE',
  CHARGE_PRORATED_PRICE: 'CHARGE_PRORATED_PRICE',
  DEFERRED: 'DEFERRED',
} as const;
export const BILLING_PLAN_TYPE = {
  UP_FRONT: 'UP_FRONT',
  MONTHLY: 'MONTHLY',
  UNKNOWN: 'UNKNOWN',
} as const;
export const RECURRENCE_MODE = {
  INFINITE_RECURRING: 1,
  FINITE_RECURRING: 2,
  NON_RECURRING: 3,
} as const;
export const OFFER_PAYMENT_MODE = {
  FREE_TRIAL: 'FREE_TRIAL',
  SINGLE_PAYMENT: 'SINGLE_PAYMENT',
  DISCOUNTED_RECURRING_PAYMENT: 'DISCOUNTED_RECURRING_PAYMENT',
} as const;
export const PERIOD_UNIT = {
  DAY: 'DAY',
  WEEK: 'WEEK',
  MONTH: 'MONTH',
  YEAR: 'YEAR',
  UNKNOWN: 'UNKNOWN',
} as const;
export const IN_APP_MESSAGE_TYPE = {
  BILLING_ISSUE: 0,
  PRICE_INCREASE_CONSENT: 1,
  GENERIC: 2,
  WIN_BACK_OFFER: 3,
} as const;
export const ENTITLEMENT_VERIFICATION_MODE = {
  DISABLED: 'DISABLED',
  INFORMATIONAL: 'INFORMATIONAL',
} as const;
export const VERIFICATION_RESULT = {
  NOT_REQUESTED: 'NOT_REQUESTED',
  VERIFIED: 'VERIFIED',
  FAILED: 'FAILED',
  VERIFIED_ON_DEVICE: 'VERIFIED_ON_DEVICE',
} as const;
export const STOREKIT_VERSION = {
  STOREKIT_1: 'STOREKIT_1',
  STOREKIT_2: 'STOREKIT_2',
  DEFAULT: 'DEFAULT',
} as const;
export const PURCHASES_ARE_COMPLETED_BY_TYPE = {
  MY_APP: 'MY_APP',
  REVENUECAT: 'REVENUECAT',
} as const;
export const DEVICE_IDENTIFIER_COLLECTION_MODE = {
  AUTOMATIC: 'AUTOMATIC',
  FUNCTIONAL: 'FUNCTIONAL',
  MANUAL_ONLY: 'MANUAL_ONLY',
} as const;
export const IDENTITY_SOURCE = {
  SIGN_IN_WITH_APPLE: 'apple',
  OIDC: 'oidc',
  GOOGLE: 'google',
  FIREBASE: 'firebase',
  FACEBOOK: 'facebook',
} as const;
export const WebPurchaseRedemptionResultType = {
  SUCCESS: 'SUCCESS',
  ERROR: 'ERROR',
  PURCHASE_BELONGS_TO_OTHER_USER: 'PURCHASE_BELONGS_TO_OTHER_USER',
  INVALID_TOKEN: 'INVALID_TOKEN',
  EXPIRED: 'EXPIRED',
} as const;

/** The SDK's own error classes (never thrown by the shim). */
export class UninitializedPurchasesError extends Error {
  constructor() {
    super('There is no singleton instance. Make sure you configure Purchases first.');
  }
}
export class UnsupportedPlatformError extends Error {
  constructor() {
    super('This method is not available in the current platform.');
  }
}

const ERROR_CODES = new Set<string>(Object.values(PURCHASES_ERROR_CODE));

export const isPurchasesError = (e: unknown): boolean =>
  isObject(e) && typeof e.code === 'string' && ERROR_CODES.has(e.code);

/** What the SDK rejects a cancelled purchase with (after its own error normalising). */
function purchaseCancelledError() {
  return Object.assign(new Error('Purchase was cancelled.'), {
    code: PURCHASES_ERROR_CODE.PURCHASE_CANCELLED_ERROR,
    readableErrorCode: 'PURCHASE_CANCELLED',
    userInfo: { readableErrorCode: 'PURCHASE_CANCELLED' },
    underlyingErrorMessage: '',
    userCancelled: true,
  });
}

type CustomerInfo = ReturnType<typeof customerInfo>;

let configured = false;
let appUserId = ANONYMOUS;
const firstSeen = new Date().toISOString();

const iso = (ms: number) => new Date(ms).toISOString();
const store = () => (platformLook() === 'ios' ? 'APP_STORE' : 'PLAY_STORE');
const productFor = (id: string) => products().find((p) => p.id === id);
const isSubscription = (p: DemoProduct | undefined) =>
  Boolean(p?.packageType && PERIODS[p.packageType]!.period);

/**
 * When a demo subscription would renew: one period after the purchase (a month from 31 January is
 * the end of February, as the stores count it); null for everything else.
 */
function expiresAt(o: Owned): number | null {
  const period = PERIODS[productFor(o.productId)?.packageType ?? ''];
  if (!o.subscription || !period?.period) return null;
  if (period.months === 0) return o.date + 7 * DAY_MS;
  const d = new Date(o.date);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + period.months);
  const daysInMonth = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, daysInMonth));
  return d.getTime();
}

function storeProduct(p: DemoProduct, offering: string | null) {
  const period = p.packageType ? PERIODS[p.packageType]!.period : null;
  return {
    identifier: p.id,
    description: p.description,
    title: p.title,
    price: rawPrice(p.price),
    priceString: p.price,
    pricePerWeek: null,
    pricePerMonth: null,
    pricePerYear: null,
    pricePerWeekString: null,
    pricePerMonthString: null,
    pricePerYearString: null,
    currencyCode: p.currencyCode,
    introPrice: null,
    discounts: null,
    productCategory: period ? PRODUCT_CATEGORY.SUBSCRIPTION : PRODUCT_CATEGORY.NON_SUBSCRIPTION,
    productType: period ? PRODUCT_TYPE.AUTO_RENEWABLE_SUBSCRIPTION : PRODUCT_TYPE.NON_CONSUMABLE,
    subscriptionPeriod: period,
    defaultOption: null,
    subscriptionOptions: null,
    presentedOfferingIdentifier: offering,
    presentedOfferingContext: offering ? context(offering) : null,
    installmentsInfo: null,
  };
}

const context = (offering: string) => ({
  offeringIdentifier: offering,
  placementIdentifier: null,
  targetingContext: null,
});

function offering() {
  const list = products();
  if (list.length === 0) return null;
  const availablePackages = list.map((p) => ({
    identifier: p.packageType ? PERIODS[p.packageType]!.id : p.id,
    packageType: p.packageType ?? PACKAGE_TYPE.CUSTOM,
    product: storeProduct(p, OFFERING),
    offeringIdentifier: OFFERING,
    presentedOfferingContext: context(OFFERING),
    webCheckoutUrl: null,
  }));
  const shortcut = (type: string) => availablePackages.find((p) => p.packageType === type) ?? null;
  return {
    identifier: OFFERING,
    serverDescription: 'Tapframe demo offering',
    metadata: {},
    availablePackages,
    lifetime: shortcut(PACKAGE_TYPE.LIFETIME),
    annual: shortcut(PACKAGE_TYPE.ANNUAL),
    sixMonth: shortcut(PACKAGE_TYPE.SIX_MONTH),
    threeMonth: shortcut(PACKAGE_TYPE.THREE_MONTH),
    twoMonth: shortcut(PACKAGE_TYPE.TWO_MONTH),
    monthly: shortcut(PACKAGE_TYPE.MONTHLY),
    weekly: shortcut(PACKAGE_TYPE.WEEKLY),
    webCheckoutUrl: null,
  };
}

function offerings() {
  const current = offering();
  return { all: current ? { [OFFERING]: current } : {}, current };
}

const transaction = (o: Owned) => ({
  transactionIdentifier: o.transactionId,
  productIdentifier: o.productId,
  purchaseDate: iso(o.date),
});

/**
 * Every demo purchase so far, from either module. Maps keyed by product and entitlement ids
 * (strings from options and app code) become objects through Object.fromEntries, so a key like
 * `__proto__` stays an ordinary property.
 */
function customerInfo() {
  const latest = new Map<string, Owned>();
  for (const o of owned) latest.set(o.productId, o);
  const entitlements = new Map<string, ReturnType<typeof entitlement>>();
  const subscriptions = new Map<string, ReturnType<typeof subscriptionInfo>>();
  const expirationDates = new Map<string, string | null>();
  const purchaseDates = new Map<string, string | null>();
  let latestExpiration: number | null = null;
  for (const o of latest.values()) {
    const expires = expiresAt(o);
    if (expires !== null) latestExpiration = Math.max(latestExpiration ?? 0, expires);
    expirationDates.set(o.productId, expires === null ? null : iso(expires));
    purchaseDates.set(o.productId, iso(o.date));
    const e = entitlement(o, expires);
    entitlements.set(e.identifier, e);
    if (o.subscription) subscriptions.set(o.productId, subscriptionInfo(o, expires));
  }
  return {
    entitlements: {
      all: Object.fromEntries(entitlements),
      active: Object.fromEntries(entitlements),
      verification: VERIFICATION_RESULT.NOT_REQUESTED,
    },
    activeSubscriptions: [...subscriptions.keys()],
    allPurchasedProductIdentifiers: [...latest.keys()],
    latestExpirationDate: latestExpiration === null ? null : iso(latestExpiration),
    firstSeen,
    originalAppUserId: appUserId,
    requestDate: new Date().toISOString(),
    allExpirationDates: Object.fromEntries(expirationDates),
    allPurchaseDates: Object.fromEntries(purchaseDates),
    originalApplicationVersion: null,
    originalPurchaseDate: null,
    managementURL: null,
    nonSubscriptionTransactions: owned.filter((o) => !o.subscription).map(transaction),
    subscriptionsByProductIdentifier: Object.fromEntries(subscriptions),
  };
}

function entitlement(o: Owned, expires: number | null) {
  return {
    identifier: productFor(o.productId)?.entitlement ?? o.productId,
    isActive: true,
    willRenew: o.subscription,
    periodType: 'NORMAL',
    latestPurchaseDate: iso(o.date),
    latestPurchaseDateMillis: o.date,
    originalPurchaseDate: iso(o.date),
    originalPurchaseDateMillis: o.date,
    expirationDate: expires === null ? null : iso(expires),
    expirationDateMillis: expires,
    store: store(),
    productIdentifier: o.productId,
    productPlanIdentifier: null,
    isSandbox: true,
    unsubscribeDetectedAt: null,
    unsubscribeDetectedAtMillis: null,
    billingIssueDetectedAt: null,
    billingIssueDetectedAtMillis: null,
    ownershipType: 'PURCHASED',
    verification: VERIFICATION_RESULT.NOT_REQUESTED,
  };
}

function subscriptionInfo(o: Owned, expires: number | null) {
  return {
    productIdentifier: o.productId,
    purchaseDate: iso(o.date),
    originalPurchaseDate: iso(o.date),
    expiresDate: expires === null ? null : iso(expires),
    store: store(),
    unsubscribeDetectedAt: null,
    isSandbox: true,
    billingIssuesDetectedAt: null,
    gracePeriodExpiresDate: null,
    ownershipType: 'PURCHASED',
    periodType: 'NORMAL',
    refundedAt: null,
    storeTransactionId: o.transactionId,
    isActive: true,
    willRenew: true,
    autoResumeDate: null,
    displayName: null,
    managementURL: null,
    productPlanIdentifier: null,
  };
}

const productIdOf = (product: unknown): string =>
  isObject(product) ? str(product.identifier) || str(product.productIdentifier) : '';
const packageProductId = (pkg: unknown): string =>
  isObject(pkg) ? productIdOf(pkg.product) || str(pkg.identifier) : '';

/**
 * A purchase call: shows the sheet, resolves with `{ productIdentifier, customerInfo,
 * transaction }`, and rejects with the SDK's cancel error when the visitor cancels (or the shim
 * fails, which the app then handles as a cancel).
 */
function purchaseFn<A extends unknown[]>(name: string, productId: (...args: A) => string) {
  const attempt = asyncFn(
    RC,
    name,
    async (...args: A) => {
      const id = productId(...args);
      if (!(await sheet(id))) return null;
      const o = record(id, isSubscription(productFor(id)));
      return { productIdentifier: id, customerInfo: customerInfo(), transaction: transaction(o) };
    },
    () => null,
  );
  return async (...args: A) => {
    const result = await attempt(...args);
    if (!result) throw purchaseCancelledError();
    return result;
  };
}

const resolves = <R>(name: string, value: () => R) => asyncFn(RC, name, value, value);
const nothing = (name: string) => resolves(name, () => undefined);

/** add/remove pairs for listeners the demo never calls. */
function silentListeners(add: string, remove: string) {
  const set = new Set<unknown>();
  return {
    [add]: syncFn(
      RC,
      add,
      (listener: unknown) => void set.add(listener),
      () => undefined,
    ),
    [remove]: syncFn(
      RC,
      remove,
      (listener: unknown) => set.delete(listener),
      () => false,
    ),
  };
}

const methods = {
  configure: syncFn(
    RC,
    'configure',
    (config: unknown) => {
      configured = true;
      const id = isObject(config) ? str(config.appUserID) : '';
      if (id) appUserId = id;
    },
    () => undefined,
  ),
  isConfigured: resolves('isConfigured', () => configured),
  getOfferings: resolves('getOfferings', offerings),
  syncAttributesAndOfferingsIfNeeded: resolves('syncAttributesAndOfferingsIfNeeded', offerings),
  getCurrentOfferingForPlacement: resolves('getCurrentOfferingForPlacement', offering),
  getProducts: asyncFn(
    RC,
    'getProducts',
    (ids: unknown) => {
      const wanted = Array.isArray(ids) ? ids.map(String) : [];
      return products()
        .filter((p) => wanted.includes(p.id))
        .map((p) => storeProduct(p, null));
    },
    () => [],
  ),
  purchasePackage: purchaseFn('purchasePackage', packageProductId),
  purchaseStoreProduct: purchaseFn('purchaseStoreProduct', productIdOf),
  purchaseProduct: purchaseFn('purchaseProduct', (id: unknown) => str(id)),
  purchaseDiscountedPackage: purchaseFn('purchaseDiscountedPackage', packageProductId),
  purchaseDiscountedProduct: purchaseFn('purchaseDiscountedProduct', productIdOf),
  purchasePackageWithWinBackOffer: purchaseFn('purchasePackageWithWinBackOffer', packageProductId),
  purchaseProductWithWinBackOffer: purchaseFn('purchaseProductWithWinBackOffer', productIdOf),
  purchaseSubscriptionOption: purchaseFn('purchaseSubscriptionOption', (option: unknown) =>
    isObject(option) ? str(option.productId) : '',
  ),
  getCustomerInfo: resolves('getCustomerInfo', customerInfo),
  restorePurchases: resolves('restorePurchases', customerInfo),
  syncPurchases: nothing('syncPurchases'),
  syncPurchasesForResult: resolves('syncPurchasesForResult', () => ({
    customerInfo: customerInfo(),
  })),
  invalidateCustomerInfoCache: nothing('invalidateCustomerInfoCache'),
  getAppUserID: resolves('getAppUserID', () => appUserId),
  isAnonymous: resolves('isAnonymous', () => appUserId.startsWith('$RCAnonymousID:')),
  logIn: asyncFn(
    RC,
    'logIn',
    (id: unknown) => {
      if (typeof id === 'string' && id !== '') appUserId = id;
      return { customerInfo: customerInfo(), created: false };
    },
    () => ({ customerInfo: customerInfo(), created: false }),
  ),
  logOut: resolves('logOut', () => ((appUserId = ANONYMOUS), customerInfo())),
  canMakePayments: resolves('canMakePayments', () => true),
  checkTrialOrIntroductoryPriceEligibility: asyncFn(
    RC,
    'checkTrialOrIntroductoryPriceEligibility',
    (ids: unknown) =>
      Object.fromEntries(
        (Array.isArray(ids) ? ids : []).map((id) => [
          String(id),
          {
            status: INTRO_ELIGIBILITY_STATUS.INTRO_ELIGIBILITY_STATUS_NO_INTRO_OFFER_EXISTS,
            description: 'No intro offer in this demo',
          },
        ]),
      ),
    () => ({}),
  ),
  getStorefront: resolves('getStorefront', () => ({ countryCode: 'USA' })),
  setLogLevel: nothing('setLogLevel'),
  setDebugLogsEnabled: nothing('setDebugLogsEnabled'),
  setLogHandler: syncFn(
    RC,
    'setLogHandler',
    () => undefined,
    () => undefined,
  ),
  addCustomerInfoUpdateListener: syncFn(
    RC,
    'addCustomerInfoUpdateListener',
    (listener: (info: CustomerInfo) => void) => void subscription(customerInfoListeners, listener),
    () => undefined,
  ),
  removeCustomerInfoUpdateListener: syncFn(
    RC,
    'removeCustomerInfoUpdateListener',
    (listener: (info: CustomerInfo) => void) => customerInfoListeners.delete(listener),
    () => false,
  ),
  ...silentListeners(
    'addShouldPurchasePromoProductListener',
    'removeShouldPurchasePromoProductListener',
  ),
  ...silentListeners('addAuthenticationErrorListener', 'removeAuthenticationErrorListener'),
  ...silentListeners('addAccessTokenUpdatedListener', 'removeAccessTokenUpdatedListener'),
};

const statics = {
  PURCHASES_ERROR_CODE,
  PACKAGE_TYPE,
  INTRO_ELIGIBILITY_STATUS,
  PRODUCT_CATEGORY,
  PURCHASE_TYPE,
  BILLING_FEATURE,
  REFUND_REQUEST_STATUS,
  LOG_LEVEL,
  PRORATION_MODE,
  STORE_REPLACEMENT_MODE,
  BILLING_PLAN_TYPE,
  IN_APP_MESSAGE_TYPE,
  ENTITLEMENT_VERIFICATION_MODE,
  VERIFICATION_RESULT,
  STOREKIT_VERSION,
  PURCHASES_ARE_COMPLETED_BY_TYPE,
  DEVICE_IDENTIFIER_COLLECTION_MODE,
  IDENTITY_SOURCE,
  UninitializedPurchasesError,
  UnsupportedPlatformError,
};

/**
 * RevenueCat's other static methods (attribution setters, refunds, virtual currencies, ...) are all
 * async: any lower-camel name not above answers with a logged function resolving undefined, so an
 * app calling one keeps running.
 */
const fallbacks = new Map<string, () => Promise<undefined>>();
const Purchases = new Proxy(
  { ...methods, ...statics },
  {
    get(target, prop, receiver) {
      if (typeof prop === 'symbol' || prop in target) return Reflect.get(target, prop, receiver);
      if (!/^[a-z][A-Za-z0-9]*$/.test(prop) || prop === 'then' || prop === 'toJSON')
        return undefined;
      let fn = fallbacks.get(prop);
      if (!fn) {
        fn = nothing(prop);
        fallbacks.set(prop, fn);
      }
      return fn;
    },
  },
);

export default Purchases;
