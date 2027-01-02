import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Image, Modal, StyleSheet, TextInput, TouchableOpacity, View } from 'react-native';
import { api } from '../services/api';
import { alertDialog, confirmDialog } from '../services/dialog';
import { PHOTO_STEPS, PhotoKind } from '../services/identity';
import { useTheme } from '../context/ThemeProvider';
import { formatServiceDate } from '../utils/serviceDate';
import { Button, Card, Text, radius, spacing } from './ui';

const REASONS = [
  'Las fotos no se leen bien. Tómalas con más luz y sin reflejos.',
  'El nombre que escribiste no coincide con el del documento.',
  'La selfie no permite confirmar que eres la persona del documento.',
  'El documento no es válido o está vencido.',
];

interface PendingIdentity {
  id: string;
  fullName: string;
  submittedAt: string;
  profile: { id: string; displayName: string; email: string; phone?: string | null; completedJobs: number };
}

/** Soporte: identidades por verificar. Las fotos se piden solo al abrir cada caso. */
export function IdentityReview({ onChanged }: { onChanged: () => void }) {
  const { theme } = useTheme();
  const [list, setList] = useState<PendingIdentity[] | null>(null);
  const [error, setError] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [photos, setPhotos] = useState<Partial<Record<PhotoKind, string>>>({});
  const [photoError, setPhotoError] = useState('');
  const [zoom, setZoom] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setError(false);
    return api.get<PendingIdentity[]>('/support/identity').then(setList).catch(() => setError(true));
  }, []);
  useEffect(() => { load(); }, [load]);

  const close = () => {
    setOpenId(null);
    setPhotos({});
    setPhotoError('');
    setNote('');
  };

  // Al abrir un caso se piden sus fotos; si se cambia de caso, las que lleguen tarde se descartan
  useEffect(() => {
    if (!openId) return;
    let current = true;
    for (const s of PHOTO_STEPS) {
      api.get<{ dataUri: string }>(`/support/identity/${openId}/photos/${s.kind}`)
        .then((r) => current && setPhotos((p) => ({ ...p, [s.kind]: r.dataUri })))
        .catch((e) => current && setPhotoError(e?.message || 'No se pudo cargar una foto.'));
    }
    return () => { current = false; };
  }, [openId]);

  const resolve = async (v: PendingIdentity, outcome: 'APPROVE' | 'REJECT') => {
    if (outcome === 'REJECT' && note.trim().length < 10) return alertDialog('Falta el motivo', 'Explica qué debe corregir, en al menos 10 caracteres.', 'warning');
    const ok = await confirmDialog(
      outcome === 'APPROVE' ? '¿Aprobar identidad?' : '¿Rechazar identidad?',
      outcome === 'APPROVE'
        ? `Su nombre visible será ${v.fullName} y tendrá la insignia. Las fotos se borran ahora.`
        : 'La persona leerá el motivo y podrá intentarlo otra vez. Las fotos se borran ahora.',
      outcome === 'APPROVE' ? 'Aprobar' : 'Rechazar',
      'Volver',
      outcome === 'APPROVE' ? 'success' : 'danger',
    );
    if (!ok) return;
    setBusy(true);
    try {
      await api.post(`/support/identity/${v.id}/resolve`, { outcome, note: note.trim() });
      close();
    } catch (e: any) {
      alertDialog('No se pudo resolver', e?.message || 'Intenta de nuevo.', 'danger');
    } finally {
      await load();
      onChanged();
      setBusy(false);
    }
  };

  const loaded = PHOTO_STEPS.every((s) => photos[s.kind]);

  return (
    <View style={{ marginBottom: spacing[4] }}>
      <Text variant="bodyStrong" style={{ marginBottom: spacing[2] }}>Identidades por verificar</Text>
      {error && !list && <Button label="Reintentar" variant="outline" size="sm" accessibilityRole="button" onPress={load} />}
      {list?.length === 0 && <Text variant="body" muted>No hay documentos por revisar.</Text>}
      {list?.map((v) => (
        <Card key={v.id} padding={16} rounded={radius.xl} style={{ marginBottom: spacing[3] }}>
          <Text variant="bodyStrong">{v.fullName}</Text>
          <Text variant="caption" muted>
            Hoy aparece como {v.profile.displayName} · {v.profile.email} · {v.profile.completedJobs === 1 ? '1 trabajo' : `${v.profile.completedJobs} trabajos`} · {formatServiceDate(v.submittedAt)}
          </Text>
          {openId !== v.id ? (
            <Button label="Revisar" fullWidth accessibilityRole="button" accessibilityLabel={`Revisar a ${v.fullName}`} disabled={busy} onPress={() => { close(); setOpenId(v.id); }} style={{ marginTop: spacing[3] }} />
          ) : (
            <>
              <View style={styles.photos}>
                {PHOTO_STEPS.map((s) => (
                  <View key={s.kind} style={styles.photo}>
                    <TouchableOpacity disabled={!photos[s.kind]} onPress={() => setZoom(photos[s.kind]!)} accessibilityRole="imagebutton" accessibilityLabel={`${s.label}. Ampliar`} style={[styles.thumb, { backgroundColor: theme.inputBg }]}>
                      {photos[s.kind] ? <Image source={{ uri: photos[s.kind] }} style={styles.fill} resizeMode="cover" /> : !photoError && <ActivityIndicator color={theme.accent} />}
                    </TouchableOpacity>
                    <Text variant="caption" muted style={{ textAlign: 'center' }}>{s.label}</Text>
                  </View>
                ))}
              </View>
              {!!photoError && <Text variant="caption" color={theme.danger}>{photoError}</Text>}
              <Text variant="caption" muted style={{ marginTop: spacing[2] }}>
                Revisa que el nombre sea el del documento, que esté vigente y que la cara sea la misma. No guardes ni compartas las fotos.
              </Text>
              <View style={styles.reasons}>
                {REASONS.map((r) => (
                  <TouchableOpacity key={r} onPress={() => setNote(r)} style={[styles.reason, { borderColor: note === r ? theme.accent : theme.border }]} accessibilityRole="button">
                    <Text variant="caption" muted={note !== r}>{r}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <TextInput
                value={note}
                onChangeText={setNote}
                placeholder="Motivo, solo si rechazas. Lo lee la persona."
                placeholderTextColor={theme.inputPlaceholder}
                accessibilityLabel="Motivo del rechazo"
                multiline
                maxLength={500}
                style={[styles.input, { color: theme.inputText, backgroundColor: theme.inputBg, borderColor: theme.border }]}
              />
              <View style={styles.buttons}>
                <Button label="Rechazar" variant="outline" accessibilityRole="button" disabled={busy} onPress={() => resolve(v, 'REJECT')} style={{ flex: 1 }} />
                <Button label="Aprobar" accessibilityRole="button" loading={busy} disabled={busy || !loaded} onPress={() => resolve(v, 'APPROVE')} style={{ flex: 1 }} />
              </View>
            </>
          )}
        </Card>
      ))}
      <Modal visible={!!zoom} transparent animationType="fade" onRequestClose={() => setZoom(null)}>
        <TouchableOpacity style={styles.overlay} activeOpacity={1} onPress={() => setZoom(null)} accessibilityRole="button" accessibilityLabel="Cerrar foto">
          {zoom && <Image source={{ uri: zoom }} style={styles.fill} resizeMode="contain" />}
        </TouchableOpacity>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  photos: { flexDirection: 'row', gap: spacing[2], marginVertical: spacing[3] },
  photo: { flex: 1, gap: 4 },
  thumb: { aspectRatio: 1, borderRadius: 12, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  fill: { width: '100%', height: '100%' },
  reasons: { gap: spacing[2], marginTop: spacing[3] },
  reason: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, minHeight: 44, justifyContent: 'center', paddingVertical: 6 },
  input: { borderWidth: 1, borderRadius: 12, padding: 12, minHeight: 64, marginTop: spacing[3], fontSize: 15 },
  buttons: { flexDirection: 'row', gap: spacing[2], marginTop: spacing[3] },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', padding: spacing[4] },
});
