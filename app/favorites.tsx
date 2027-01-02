import { useCallback, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../src/services/api';
import { useTheme } from '../src/context/ThemeProvider';
import { Button, Card, IconChip, Text, radius, spacing } from '../src/components/ui';
import { VerifiedBadge } from '../src/components/VerifiedBadge';
import { ReputationLine } from '../src/components/Reputation';
import { rehire, setFavorite } from '../src/components/RehireActions';
import { headerTop, useNav } from '../src/web/nav';

/** Personas que ya le completaron un trabajo a este usuario; los favoritos van primero. */
export default function FavoritesScreen() {
  const nav = useNav();
  const { theme } = useTheme();
  const [list, setList] = useState<any[] | null>(null);
  const [error, setError] = useState(false);

  const load = useCallback(() => {
    setError(false);
    api.get<any[]>('/favorites').then(setList).catch(() => setError(true));
  }, []);
  useFocusEffect(load);

  const toggle = async (p: any) => {
    const isFavorite = await setFavorite(p.id, !p.isFavorite);
    setList((l) => l && l.map((x) => (x.id === p.id ? { ...x, isFavorite } : x)));
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => nav.back('/(tabs)/profile')} style={styles.icon} accessibilityRole="button" accessibilityLabel="Volver">
          <Ionicons name="arrow-back" size={22} color={theme.text} />
        </TouchableOpacity>
        <Text variant="h2">Mis ofertantes</Text>
        <View style={styles.icon} />
      </View>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {!list && !error && <ActivityIndicator color={theme.accent} style={{ marginTop: spacing[8] }} />}
        {error && !list && (
          <View style={styles.empty}>
            <Text variant="body" muted>No se pudo cargar la lista.</Text>
            <Button label="Reintentar" variant="outline" size="sm" onPress={load} style={{ marginTop: spacing[3] }} />
          </View>
        )}
        {list?.length === 0 && (
          <View style={styles.empty}>
            <IconChip icon="heart-outline" color="neutral" size={64} rounded={radius['2xl']} />
            <Text variant="h2" style={{ marginTop: spacing[4], textAlign: 'center' }}>Aún no has completado trabajos</Text>
            <Text variant="body" muted style={{ marginTop: 6, textAlign: 'center' }}>
              Cuando alguien te complete un servicio aparecerá aquí, para que lo contrates de nuevo.
            </Text>
          </View>
        )}
        {list?.map((p) => (
          <Card key={p.id} padding={16} rounded={radius.xl} style={{ marginBottom: spacing[3] }}>
            <View style={styles.row}>
              <View style={[styles.avatar, { backgroundColor: theme.accentSoft }]}>
                {p.avatarUrl ? <Image source={{ uri: p.avatarUrl }} style={styles.avatar} /> : <Ionicons name="person" size={20} color={theme.accent} />}
              </View>
              <View style={{ flex: 1 }}>
                <Text variant="bodyStrong">{p.displayName}</Text>
                <VerifiedBadge verifiedAt={p.identityVerifiedAt} />
                <Text variant="caption" muted>
                  {p.jobsWithMe === 1 ? '1 trabajo contigo' : `${p.jobsWithMe} trabajos contigo`} · {p.lastJob.category}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => toggle(p)}
                style={styles.icon}
                accessibilityRole="button"
                accessibilityState={{ selected: p.isFavorite }}
                accessibilityLabel={p.isFavorite ? `Quitar a ${p.displayName} de favoritos` : `Guardar a ${p.displayName} en favoritos`}
              >
                <Ionicons name={p.isFavorite ? 'heart' : 'heart-outline'} size={24} color={p.isFavorite ? theme.accent : theme.textMuted} />
              </TouchableOpacity>
            </View>
            <ReputationLine reputation={p.reputation} role="PROVIDER" mutedColor={theme.textMuted} showCriteria={false} />
            <Text variant="caption" muted numberOfLines={2} style={{ marginTop: spacing[2] }}>
              Último: {p.lastJob.title}, ${p.lastJob.price.toLocaleString()}
            </Text>
            {p.isProvider ? (
              <>
                {!p.isAvailable && <Text variant="caption" muted style={{ marginTop: 4 }}>Ahora no está disponible; puede tardar en responder.</Text>}
                <View style={styles.actions}>
                  <Button label="Volver a contratar" size="sm" icon="refresh" onPress={() => rehire(p.lastJob.contractId)} style={{ flexGrow: 1 }} />
                  <Button label="Repetir" variant="outline" size="sm" icon="repeat" onPress={() => nav.open(`/repeat/${p.lastJob.contractId}`)} style={{ flexGrow: 1 }} />
                </View>
              </>
            ) : (
              <Text variant="caption" muted style={{ marginTop: spacing[2] }}>Ya no ofrece servicios en Shotra.</Text>
            )}
          </Card>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing[3], paddingTop: headerTop(52), paddingBottom: spacing[3] },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  content: { paddingHorizontal: spacing[5], paddingBottom: 60 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing[3] },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2], marginTop: spacing[3] },
  avatar: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  empty: { alignItems: 'center', paddingTop: 80, paddingHorizontal: spacing[5] },
});
