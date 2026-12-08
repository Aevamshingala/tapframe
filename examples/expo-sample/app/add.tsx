// Add a plant: a name, a species, optionally where it lives (expo-location), saved to AsyncStorage.
import * as Location from 'expo-location';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { colors, loadPlants, newId, savePlants } from '../lib/plants';

export default function AddPlant() {
  const [name, setName] = useState('');
  const [species, setSpecies] = useState('');
  const [place, setPlace] = useState<string | null>(null);
  const [status, setStatus] = useState('');

  const locate = async () => {
    setStatus('Finding you…');
    const { status: permission } = await Location.requestForegroundPermissionsAsync();
    if (permission !== 'granted') {
      setStatus('Location permission is off');
      return;
    }
    const { coords } = await Location.getCurrentPositionAsync({});
    setPlace(`${coords.latitude.toFixed(4)}, ${coords.longitude.toFixed(4)}`);
    setStatus('');
  };

  const save = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setStatus('Give your plant a name first');
      return;
    }
    const plants = await loadPlants();
    plants.push({
      id: newId(trimmed, plants),
      name: trimmed,
      species: species.trim() || 'Unknown species',
      lastWatered: null,
      ...(place ? { place } : {}),
    });
    await savePlants(plants);
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  return (
    <View style={styles.page}>
      <Text style={styles.label}>Name</Text>
      <TextInput
        testID="input-name"
        value={name}
        onChangeText={setName}
        placeholder="e.g. Kitchen basil"
        style={styles.input}
      />
      <Text style={styles.label}>Species</Text>
      <TextInput
        testID="input-species"
        value={species}
        onChangeText={setSpecies}
        placeholder="e.g. Ocimum basilicum"
        style={styles.input}
      />
      <Pressable testID="btn-locate" onPress={locate} style={styles.secondary}>
        <Text style={styles.secondaryText}>Tag where it lives</Text>
      </Pressable>
      <Text testID="location" style={styles.muted}>
        {place ? `Location: ${place}` : 'No location tagged'}
      </Text>
      <Pressable testID="btn-save" onPress={save} style={styles.primary}>
        <Text style={styles.primaryText}>Save plant</Text>
      </Pressable>
      <Text testID="status" style={styles.status}>
        {status}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { padding: 16, gap: 10 },
  label: { fontWeight: '700', color: colors.ink },
  input: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
  },
  muted: { color: colors.muted },
  secondary: {
    borderColor: colors.leaf,
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  secondaryText: { color: colors.leaf, fontWeight: '700' },
  primary: {
    backgroundColor: colors.leaf,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 8,
  },
  primaryText: { color: '#ffffff', fontWeight: '700', fontSize: 16 },
  status: { color: colors.ink, fontWeight: '600', minHeight: 20 },
});
