// Home: the tip of the day (a fetch the demo answers from demo/network.har) and the plant list
// (AsyncStorage, seeded from demo/storage.json). The list reloads whenever the screen is focused,
// so changes made on the other screens show up on the way back.
import { Link, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors, loadPlants, TIP_URL, wateredLabel, type Plant } from '../lib/plants';

export default function Home() {
  const [plants, setPlants] = useState<Plant[] | null>(null);
  const [tip, setTip] = useState('Loading today’s tip…');

  useEffect(() => {
    fetch(TIP_URL)
      .then((r) => r.json())
      .then((j: { tip?: string }) => setTip(j.tip ?? 'No tip today.'))
      .catch(() => setTip('Couldn’t load today’s tip.'));
  }, []);

  useFocusEffect(
    useCallback(() => {
      let live = true;
      loadPlants().then((list) => live && setPlants(list));
      return () => {
        live = false;
      };
    }, []),
  );

  return (
    <ScrollView contentContainerStyle={styles.page}>
      <Text style={styles.title} testID="title">
        My plants
      </Text>
      <View style={styles.tip}>
        <Text style={styles.tipLabel}>Tip of the day</Text>
        <Text testID="tip" style={styles.tipText}>
          {tip}
        </Text>
      </View>
      {plants === null ? (
        <Text style={styles.muted}>Loading…</Text>
      ) : plants.length === 0 ? (
        <Text style={styles.muted}>No plants yet. Add your first one.</Text>
      ) : (
        plants.map((p) => (
          <Link key={p.id} href={`/plant/${p.id}`} asChild>
            <Pressable testID={`plant-${p.id}`} style={styles.row}>
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{p.name.slice(0, 1).toUpperCase()}</Text>
              </View>
              <View style={styles.rowText}>
                <Text style={styles.name}>{p.name}</Text>
                <Text style={styles.muted} testID={`watered-${p.id}`}>
                  {p.species} · {wateredLabel(p)}
                </Text>
              </View>
              <Text style={styles.chevron}>›</Text>
            </Pressable>
          </Link>
        ))
      )}
      <Link href="/add" asChild>
        <Pressable testID="add-plant" style={styles.primary}>
          <Text style={styles.primaryText}>+ Add a plant</Text>
        </Pressable>
      </Link>
      <Text testID="count" style={styles.footer}>
        {plants ? `${plants.length} plant${plants.length === 1 ? '' : 's'}` : ''}
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: 16, gap: 12 },
  title: { fontSize: 26, fontWeight: '800', color: colors.ink },
  tip: {
    backgroundColor: colors.leafSoft,
    borderRadius: 12,
    padding: 14,
    gap: 4,
  },
  tipLabel: { fontSize: 12, fontWeight: '700', color: colors.leaf, textTransform: 'uppercase' },
  tipText: { fontSize: 15, color: colors.ink },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
  },
  badge: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.leaf,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: '#ffffff', fontWeight: '800', fontSize: 18 },
  rowText: { flex: 1, gap: 2 },
  name: { fontSize: 16, fontWeight: '700', color: colors.ink },
  muted: { color: colors.muted },
  chevron: { fontSize: 24, color: colors.muted },
  primary: {
    backgroundColor: colors.leaf,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  primaryText: { color: '#ffffff', fontWeight: '700', fontSize: 16 },
  footer: { color: colors.muted, textAlign: 'center' },
});
