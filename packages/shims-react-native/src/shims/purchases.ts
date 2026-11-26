// `purchases` shim → react-native-iap (v12 API): products from `options.products`
// (`[{ id, title, price }]`); a purchase shows the player's sheet (`purchase.sheet`) and resolves per
// its reply; `getAvailablePurchases` returns this session's demo purchases. A cancelled purchase goes
// to the error listeners and resolves undefined (a shim never rejects). react-native-purchases is a
// later milestone (spec › Milestone 3).
import { request, shimOptions } from '@tapframe/bridge-client';
import { asyncFn, isObject, notify, str, subscription, syncFn } from '../lib/fn.js';

const MODULE = 'react-native-iap';

export const ErrorCode = {
  E_UNKNOWN: 'E_UNKNOWN',
  E_USER_CANCELLED: 'E_USER_CANCELLED',
  E_ITEM_UNAVAILABLE: 'E_ITEM_UNAVAILABLE',
  E_NOT_PREPARED: 'E_NOT_PREPARED',
} as const;

type DemoProduct = { id: string; title: string; price: string };
type Purchase = {
  productId: string;
  transactionId: string;
  transactionDate: number;
  transactionReceipt: string;
  purchaseToken: string;
};
type PurchaseError = { code: string; message: string; productId?: string };

const purchases: Purchase[] = [];
const updated = new Set<(purchase: Purchase) => void>();
const errors = new Set<(error: PurchaseError) => void>();

function products(): DemoProduct[] {
  const list = shimOptions('purchases').products;
  if (!Array.isArray(list)) return [];
  return list.filter(isObject).flatMap((p) => {
    const id = str(p.id);
    return id ? [{ id, title: str(p.title, id), price: str(p.price) }] : [];
  });
}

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

async function buy(arg: unknown): Promise<Purchase | undefined> {
  const productId = requestedSku(arg);
  const p = products().find((x) => x.id === productId);
  const reply = await request('purchase.sheet', {
    productId,
    title: p?.title ?? productId,
    price: p?.price ?? '',
  });
  if (reply.result !== 'purchased') {
    notify(errors, { code: ErrorCode.E_USER_CANCELLED, message: 'User cancelled', productId });
    return undefined;
  }
  const now = Date.now();
  const purchase: Purchase = {
    productId,
    transactionId: `tapframe-${now}-${purchases.length + 1}`,
    transactionDate: now,
    transactionReceipt: 'tapframe-demo-receipt',
    purchaseToken: 'tapframe-demo-token',
  };
  purchases.push(purchase);
  notify(updated, purchase);
  return purchase;
}

export const initConnection = asyncFn(
  MODULE,
  'initConnection',
  () => true,
  () => true,
);
export const endConnection = asyncFn(
  MODULE,
  'endConnection',
  () => true,
  () => true,
);

export const getProducts = asyncFn(
  MODULE,
  'getProducts',
  (arg: { skus: string[] }) => byIds(arg, 'iap'),
  () => [],
);

export const getSubscriptions = asyncFn(
  MODULE,
  'getSubscriptions',
  (arg: { skus: string[] }) => byIds(arg, 'subs'),
  () => [],
);

export const requestPurchase = asyncFn(MODULE, 'requestPurchase', buy, () => undefined);
export const requestSubscription = asyncFn(MODULE, 'requestSubscription', buy, () => undefined);

export const finishTransaction = asyncFn(
  MODULE,
  'finishTransaction',
  () => true,
  () => true,
);

export const getAvailablePurchases = asyncFn(
  MODULE,
  'getAvailablePurchases',
  () => [...purchases],
  () => [],
);

export const getPurchaseHistory = asyncFn(
  MODULE,
  'getPurchaseHistory',
  () => [...purchases],
  () => [],
);

export const purchaseUpdatedListener = syncFn(
  MODULE,
  'purchaseUpdatedListener',
  (listener: (purchase: Purchase) => void) => subscription(updated, listener),
  () => ({ remove() {} }),
);

export const purchaseErrorListener = syncFn(
  MODULE,
  'purchaseErrorListener',
  (listener: (error: PurchaseError) => void) => subscription(errors, listener),
  () => ({ remove() {} }),
);
