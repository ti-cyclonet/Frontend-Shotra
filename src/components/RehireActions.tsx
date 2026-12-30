import { useEffect, useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { router } from 'expo-router';
import { api } from '../services/api';
import { alertDialog } from '../services/dialog';
import { useNav } from '../web/nav';
import { Button, spacing } from './ui';

/** Abre "Publicar" con los datos de un trabajo anterior, dirigido al mismo ofertante. */
export function rehire(contractId: string) {
  router.navigate({ pathname: '/(tabs)/create', params: { rehire: contractId } } as any);
}

/** Guarda o quita un favorito; devuelve cómo quedó (o cómo estaba, si falló). */
export async function setFavorite(providerId: string, on: boolean): Promise<boolean> {
  try {
    if (on) await api.post(`/favorites/${providerId}`, {});
    else await api.delete(`/favorites/${providerId}`);
    return on;
  } catch (e: any) {
    alertDialog('No se pudo guardar', e?.message || 'Intenta de nuevo.');
    return !on;
  }
}

/** Contrato terminado: volver a contratar a la misma persona o guardarla en favoritos. */
export function RehireActions({ contractId, providerId }: { contractId: string; providerId: string }) {
  const nav = useNav();
  const [provider, setProvider] = useState<any>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.get<any[]>('/favorites').then((l) => setProvider(l.find((p) => p.id === providerId) ?? null)).catch(() => {});
  }, [providerId]);

  if (!provider) return null;
  const toggle = async () => {
    setBusy(true);
    const isFavorite = await setFavorite(providerId, !provider.isFavorite);
    setProvider({ ...provider, isFavorite });
    setBusy(false);
  };
  return (
    <View style={styles.box}>
      {provider.isProvider && (
        <Button label={`Volver a contratar a ${provider.displayName}`} variant="gradient" icon="refresh" fullWidth onPress={() => rehire(contractId)} />
      )}
      {provider.isProvider && (
        <Button label="Repetir este servicio" variant="outline" icon="repeat" fullWidth onPress={() => nav.open(`/repeat/${contractId}`)} />
      )}
      <Button
        label={provider.isFavorite ? 'En tus favoritos' : 'Guardar en favoritos'}
        variant="outline"
        icon={provider.isFavorite ? 'heart' : 'heart-outline'}
        fullWidth
        disabled={busy}
        onPress={toggle}
        accessibilityState={{ selected: provider.isFavorite }}
      />
    </View>
  );
}

const styles = StyleSheet.create({ box: { gap: spacing[2], marginBottom: spacing[4] } });
