import { StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeProvider';
import { safetyPath } from '../services/safety';
import { useNav } from '../web/nav';
import { Text } from './ui';

interface Props {
  profileId?: string | null;
  name?: string | null;
  requestId?: string;
  contractId?: string;
}

/** Enlace discreto a «Reportar o bloquear» a esta persona. */
export function PersonSafetyLink({ profileId, name, requestId, contractId }: Props) {
  const nav = useNav();
  const { theme } = useTheme();
  if (!profileId) return null;
  return (
    <TouchableOpacity
      style={styles.link}
      onPress={() => nav.open(safetyPath(profileId, name, { requestId, contractId }))}
      accessibilityRole="button"
      accessibilityLabel={`Reportar o bloquear a ${name || 'esta persona'}`}
    >
      <Ionicons name="flag-outline" size={15} color={theme.textMuted} />
      <Text variant="caption" muted>Reportar o bloquear</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  link: { flexDirection: 'row', alignItems: 'center', alignSelf: 'center', gap: 6, minHeight: 44, paddingHorizontal: 12 },
});
