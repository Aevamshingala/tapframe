// Tapframe monorepo fixture home: a shim button (expo-haptics), a counter stored with AsyncStorage
// and a string from a workspace package. The dependencies live in the workspace root's node_modules.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { greeting } from '@tapframe-fixture/greeting';
import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';

export default function Home() {
  const [result, setResult] = useState('Tap a button');
  const [count, setCount] = useState<number | null>(null);

  useEffect(() => {
    AsyncStorage.getItem('count').then((v) => setCount(Number(v ?? 0)));
  }, []);

  const haptics = async () => {
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      setResult('Haptics: done');
    } catch (e) {
      setResult(`Haptics: error ${(e as Error).message}`);
    }
  };

  const increment = async () => {
    const next = (count ?? 0) + 1;
    setCount(next);
    await AsyncStorage.setItem('count', String(next));
  };

  return (
    <ScrollView contentContainerStyle={styles.page}>
      <Text style={styles.title}>Tapframe Monorepo Fixture</Text>
      <Text testID="greeting">{greeting}</Text>
      <Text testID="result" style={styles.result}>
        {result}
      </Text>
      <Pressable testID="btn-Haptics" onPress={haptics} style={styles.button}>
        <Text style={styles.buttonText}>Haptics</Text>
      </Pressable>
      <Pressable testID="counter" onPress={increment} style={styles.button}>
        <Text style={styles.buttonText}>Count: {count ?? '…'}</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: 16, gap: 12 },
  title: { fontSize: 24, fontWeight: '700' },
  result: { fontSize: 16, padding: 8, backgroundColor: '#eef2ff', borderRadius: 6 },
  button: {
    alignSelf: 'flex-start',
    backgroundColor: '#4f46e5',
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 8,
  },
  buttonText: { color: '#ffffff', fontWeight: '600' },
});
