// One plant: water it (haptics + AsyncStorage), take a progress photo (expo-image-picker camera),
// set a watering reminder (expo-notifications, fires after 2 s) and share it (expo-sharing).
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import * as Notifications from 'expo-notifications';
import { Stack, useLocalSearchParams } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useEffect, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors, loadPlants, today, updatePlant, wateredLabel, type Plant } from '../../lib/plants';

const REMINDER_SECONDS = 2;

type Photo = { uri: string; width: number; height: number };

export default function PlantScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [plant, setPlant] = useState<Plant | null | undefined>(undefined);
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [status, setStatus] = useState('');

  useEffect(() => {
    loadPlants().then((list) => setPlant(list.find((p) => p.id === id) ?? null));
  }, [id]);

  if (plant === undefined) return <Text style={styles.pad}>Loading…</Text>;
  if (plant === null) return <Text style={styles.pad}>This plant isn’t in your list.</Text>;

  const water = async () => {
    await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    const list = await updatePlant(plant.id, { lastWatered: today() });
    setPlant(list.find((p) => p.id === plant.id) ?? plant);
    setStatus(`Watered ${plant.name}`);
  };

  const takePhoto = async () => {
    const r = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.8 });
    if (r.canceled) {
      setStatus('No photo taken');
      return;
    }
    const { uri, width, height } = r.assets[0];
    setPhoto({ uri, width, height });
    setStatus(`Photo saved (${width}×${height})`);
  };

  const remind = async () => {
    const { granted } = await Notifications.requestPermissionsAsync();
    if (!granted) {
      setStatus('Reminders are off');
      return;
    }
    await Notifications.scheduleNotificationAsync({
      content: { title: 'Leaf Log', body: `Time to water your ${plant.name}` },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: REMINDER_SECONDS,
      },
    });
    setStatus(`Reminder set for ${plant.name}`);
  };

  const share = async () => {
    // shareAsync resolves when the sheet closes, without saying whether the visitor shared.
    await Sharing.shareAsync(`https://leaflog.sample.test/plants/${plant.id}`, {
      dialogTitle: `Share ${plant.name}`,
    });
    setStatus('Share sheet closed');
  };

  return (
    <ScrollView contentContainerStyle={styles.page}>
      <Stack.Screen options={{ title: plant.name }} />
      <Text style={styles.title} testID="plant-name">
        {plant.name}
      </Text>
      <Text style={styles.muted}>{plant.species}</Text>
      <Text testID="watered" style={styles.watered}>
        {wateredLabel(plant)}
      </Text>
      {plant.place ? (
        <Text testID="place" style={styles.muted}>
          Added at {plant.place}
        </Text>
      ) : null}
      <View style={styles.photoBox}>
        {photo ? (
          <Image
            testID="photo"
            source={{ uri: photo.uri }}
            style={styles.photo}
            resizeMode="cover"
            accessibilityLabel={`Photo of ${plant.name}`}
          />
        ) : (
          <Text style={styles.muted}>No progress photo yet</Text>
        )}
      </View>
      <View style={styles.actions}>
        <Action id="water" label="Water now" onPress={water} primary />
        <Action id="photo" label="Take photo" onPress={takePhoto} />
        <Action id="remind" label="Remind me" onPress={remind} />
        <Action id="share" label="Share" onPress={share} />
      </View>
      <Text testID="status" style={styles.status}>
        {status}
      </Text>
    </ScrollView>
  );
}

function Action(props: { id: string; label: string; onPress: () => void; primary?: boolean }) {
  return (
    <Pressable
      testID={`btn-${props.id}`}
      onPress={props.onPress}
      style={[styles.action, props.primary && styles.actionPrimary]}
    >
      <Text style={[styles.actionText, props.primary && styles.actionTextPrimary]}>
        {props.label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pad: { padding: 16 },
  page: { padding: 16, gap: 10 },
  title: { fontSize: 26, fontWeight: '800', color: colors.ink },
  muted: { color: colors.muted },
  watered: { fontSize: 15, fontWeight: '600', color: colors.leaf },
  photoBox: {
    height: 220,
    borderRadius: 12,
    backgroundColor: colors.leafSoft,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  photo: { width: '100%', height: '100%' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  action: {
    borderColor: colors.leaf,
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 14,
    backgroundColor: colors.card,
  },
  actionPrimary: { backgroundColor: colors.leaf },
  actionText: { color: colors.leaf, fontWeight: '700' },
  actionTextPrimary: { color: '#ffffff' },
  status: { minHeight: 20, color: colors.ink, fontWeight: '600' },
});
