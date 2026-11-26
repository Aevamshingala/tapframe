// Tapframe fixture home (spec › Testing › Fixture apps): one button per shim, each writing its result
// into <Text testID="result">; a counter stored with AsyncStorage; a fetch answered by seed/network.har.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { GoogleSignin } from '@react-native-google-signin/google-signin';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import * as LocalAuthentication from 'expo-local-authentication';
import * as Location from 'expo-location';
import * as MediaLibrary from 'expo-media-library';
import * as Notifications from 'expo-notifications';
import { Link } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import * as RNIap from 'react-native-iap';

export const API_URL = 'https://api.fixture.test/hello';
const PRODUCT_ID = 'fixture.pro';
/** A 1×1 PNG, so "Save image" needs no network. */
const PIXEL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});
GoogleSignin.configure({});

type SignInResult = {
  data?: { user?: { name?: string | null } } | null;
  user?: { name?: string | null };
};

/** Each button: its label and what it shows in the result line. */
const ACTIONS: [string, () => Promise<string>][] = [
  [
    'Haptics',
    async () => {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      return 'done';
    },
  ],
  [
    'Notify',
    async () => {
      await Notifications.scheduleNotificationAsync({
        content: { title: 'Tapframe Fixture', body: 'Hello from the fixture' },
        trigger: null,
      });
      return 'shown';
    },
  ],
  [
    'Camera',
    async () => {
      const r = await ImagePicker.launchCameraAsync();
      return r.canceled ? 'cancelled' : `${r.assets[0].width}x${r.assets[0].height}`;
    },
  ],
  [
    'Location',
    async () => {
      const { coords } = await Location.getCurrentPositionAsync();
      return `${coords.latitude.toFixed(4)}, ${coords.longitude.toFixed(4)}`;
    },
  ],
  [
    'Share',
    async () => {
      // expo-sharing resolves without saying how the sheet closed.
      await Sharing.shareAsync('https://tapframe.dev', { dialogTitle: 'Share Tapframe' });
      return 'closed';
    },
  ],
  [
    'Buy',
    async () => {
      await RNIap.initConnection();
      const purchase = await RNIap.requestPurchase({ sku: PRODUCT_ID, skus: [PRODUCT_ID] });
      return purchase ? 'purchased' : 'cancelled';
    },
  ],
  [
    'Sign in',
    async () => {
      const r = (await GoogleSignin.signIn()) as SignInResult;
      const name = r?.data?.user?.name ?? r?.user?.name;
      return name ? `signed in as ${name}` : 'cancelled';
    },
  ],
  [
    'Save image',
    async () => {
      await MediaLibrary.saveToLibraryAsync(PIXEL);
      return 'saved';
    },
  ],
  [
    'Biometric',
    async () => {
      const r = await LocalAuthentication.authenticateAsync({ promptMessage: 'Confirm it’s you' });
      return r.success ? 'success' : 'failed';
    },
  ],
];

export default function Home() {
  const [result, setResult] = useState('Tap a button');
  const [count, setCount] = useState<number | null>(null);
  const [api, setApi] = useState('loading…');

  useEffect(() => {
    AsyncStorage.getItem('count').then((v) => setCount(Number(v ?? 0)));
    fetch(API_URL)
      .then((r) => r.json())
      .then((j: { message?: string }) => setApi(j.message ?? 'no message'))
      .catch((e: Error) => setApi(`error: ${e.message}`));
  }, []);

  const run = (label: string, action: () => Promise<string>) => async () => {
    try {
      setResult(`${label}: ${await action()}`);
    } catch (e) {
      setResult(`${label}: error ${(e as Error).message}`);
    }
  };

  const increment = async () => {
    const next = (count ?? 0) + 1;
    setCount(next);
    await AsyncStorage.setItem('count', String(next));
  };

  return (
    <ScrollView contentContainerStyle={styles.page}>
      <Text style={styles.title}>Tapframe Fixture</Text>
      <Text testID="result" style={styles.result}>
        {result}
      </Text>
      <View style={styles.grid}>
        {ACTIONS.map(([label, action]) => (
          <Pressable
            key={label}
            testID={`btn-${label}`}
            onPress={run(label, action)}
            style={styles.button}
          >
            <Text style={styles.buttonText}>{label}</Text>
          </Pressable>
        ))}
      </View>
      <Pressable testID="counter" onPress={increment} style={styles.button}>
        <Text style={styles.buttonText}>Count: {count ?? '…'}</Text>
      </Pressable>
      <Text testID="api">API: {api}</Text>
      <View style={styles.links}>
        <Link href="/details" testID="link-details" style={styles.link}>
          Details
        </Link>
        <Link href="/settings/delete-account" testID="link-delete" style={styles.link}>
          Delete account
        </Link>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: 16, gap: 12 },
  title: { fontSize: 24, fontWeight: '700' },
  result: { fontSize: 16, padding: 8, backgroundColor: '#eef2ff', borderRadius: 6 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  button: {
    backgroundColor: '#4f46e5',
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 8,
  },
  buttonText: { color: '#ffffff', fontWeight: '600' },
  links: { flexDirection: 'row', gap: 16 },
  link: { color: '#4f46e5', fontWeight: '600', paddingVertical: 8 },
});
