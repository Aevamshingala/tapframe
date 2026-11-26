// Second screen, for the routing test.
import { Link } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

export default function Details() {
  return (
    <View style={styles.page}>
      <Text style={styles.title}>Details</Text>
      <Text testID="details">This is the details screen.</Text>
      <Link href="/" testID="link-home" style={styles.link}>
        Home
      </Link>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { padding: 16, gap: 12 },
  title: { fontSize: 24, fontWeight: '700' },
  link: { color: '#4f46e5', fontWeight: '600' },
});
