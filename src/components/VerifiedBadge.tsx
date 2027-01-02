import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeProvider';
import { Text } from './ui';

/** Insignia de identidad verificada; no muestra nada si no lo está. */
export function VerifiedBadge({ verifiedAt }: { verifiedAt?: string | null }) {
  const { theme } = useTheme();
  if (!verifiedAt) return null;
  return (
    <View style={styles.row} accessible accessibilityLabel="Identidad verificada">
      <Ionicons name="shield-checkmark" size={14} color={theme.success} />
      <Text variant="caption" color={theme.success}>Identidad verificada</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
});
