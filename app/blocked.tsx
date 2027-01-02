import { useCallback, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../src/context/ThemeProvider';
import { alertDialog } from '../src/services/dialog';
import { BlockedPerson, blockedPeople, unblockPerson } from '../src/services/safety';
import { Button, Card, IconChip, Text, radius, spacing } from '../src/components/ui';
import { headerTop, useNav } from '../src/web/nav';

/** Personas que bloqueé, para poder desbloquearlas. */
export default function BlockedScreen() {
  const nav = useNav();
  const { theme } = useTheme();
  const [list, setList] = useState<BlockedPerson[] | null>(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(false);
    blockedPeople().then(setList).catch(() => setError(true));
  }, []);
  useFocusEffect(load);

  const unblock = async (p: BlockedPerson) => {
    setBusy(p.id);
    try {
      await unblockPerson(p.id);
      setList((l) => l && l.filter((x) => x.id !== p.id));
    } catch (e: any) {
      alertDialog('No se pudo desbloquear', e?.message || 'Intenta de nuevo.', 'danger');
    } finally {
      setBusy(null);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => nav.back('/(tabs)/profile')} style={styles.icon} accessibilityRole="button" accessibilityLabel="Volver">
          <Ionicons name="arrow-back" size={22} color={theme.text} />
        </TouchableOpacity>
        <Text variant="h2">Personas bloqueadas</Text>
        <View style={styles.icon} />
      </View>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {!list && !error && <ActivityIndicator color={theme.accent} style={{ marginTop: spacing[8] }} />}
        {error && !list && (
          <View style={styles.empty}>
            <Text variant="body" muted>No se pudo cargar la lista.</Text>
            <Button label="Reintentar" variant="outline" size="sm" accessibilityRole="button" onPress={load} style={{ marginTop: spacing[3] }} />
          </View>
        )}
        {list?.length === 0 && (
          <View style={styles.empty}>
            <IconChip icon="ban-outline" color="neutral" size={64} rounded={radius['2xl']} />
            <Text variant="h2" style={{ marginTop: spacing[4], textAlign: 'center' }}>No has bloqueado a nadie</Text>
            <Text variant="body" muted style={{ marginTop: 6, textAlign: 'center' }}>
              Puedes hacerlo desde una solicitud, un contrato, un chat o el perfil de la persona.
            </Text>
          </View>
        )}
        {list?.map((p) => (
          <Card key={p.id} padding={14} rounded={radius.xl} style={{ marginBottom: spacing[3] }}>
            <View style={styles.row}>
              <View style={[styles.avatar, { backgroundColor: theme.accentSoft }]}>
                {p.avatarUrl ? <Image source={{ uri: p.avatarUrl }} style={styles.avatar} /> : <Ionicons name="person" size={20} color={theme.accent} />}
              </View>
              <Text variant="bodyStrong" style={{ flex: 1 }}>{p.displayName}</Text>
              <Button
                label="Desbloquear"
                variant="outline"
                size="sm"
                accessibilityRole="button"
                accessibilityLabel={`Desbloquear a ${p.displayName}`}
                loading={busy === p.id}
                disabled={!!busy}
                onPress={() => unblock(p)}
              />
            </View>
          </Card>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, paddingTop: headerTop(48), paddingBottom: 8 },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  content: { padding: spacing[5], paddingBottom: 60 },
  empty: { alignItems: 'center', marginTop: spacing[10], paddingHorizontal: spacing[4] },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing[3] },
  avatar: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
});
