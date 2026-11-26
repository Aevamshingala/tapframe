// Excluded in tapframe.config.json: the demo blocks this route and shows a toast instead.
import { Text, View } from 'react-native';

export default function DeleteAccount() {
  return (
    <View style={{ padding: 16 }}>
      <Text testID="delete-account">Delete account (should never show in the demo)</Text>
    </View>
  );
}
