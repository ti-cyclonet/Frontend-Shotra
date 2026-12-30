import { useState } from 'react';
import { ActivityIndicator, Image, Modal, Platform, StyleSheet, TextInput, TouchableOpacity, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../services/api';
import { alertDialog, confirmDialog } from '../services/dialog';
import { useTheme } from '../context/ThemeProvider';
import { formatServiceDate } from '../utils/serviceDate';
import { Button, Card, Text, radius, spacing } from './ui';

export interface DeliveryPhoto {
  id: string;
  url: string;
  createdAt: string;
}

/** Mismo máximo que el servidor. */
const MAX = 4;

/** Miniaturas que se amplían al tocarlas; con `onRemove`, cada una se puede quitar. */
export function PhotoStrip({ photos, onRemove }: { photos: DeliveryPhoto[]; onRemove?: (p: DeliveryPhoto) => void }) {
  const { theme } = useTheme();
  const [open, setOpen] = useState<DeliveryPhoto | null>(null);
  return (
    <>
      <View style={styles.strip}>
        {photos.map((p, i) => (
          <View key={p.id}>
            <TouchableOpacity onPress={() => setOpen(p)} accessibilityRole="imagebutton" accessibilityLabel={`Foto ${i + 1} de la entrega. Ampliar`}>
              <Image source={{ uri: p.url }} style={[styles.thumb, { backgroundColor: theme.glassBorder }]} />
            </TouchableOpacity>
            {onRemove && (
              <TouchableOpacity onPress={() => onRemove(p)} hitSlop={8} style={[styles.remove, { backgroundColor: theme.danger }]} accessibilityRole="button" accessibilityLabel={`Quitar foto ${i + 1}`}>
                <Ionicons name="close" size={16} color="#fff" />
              </TouchableOpacity>
            )}
          </View>
        ))}
      </View>
      <Modal visible={!!open} transparent animationType="fade" onRequestClose={() => setOpen(null)}>
        <TouchableOpacity style={styles.overlay} activeOpacity={1} onPress={() => setOpen(null)} accessibilityRole="button" accessibilityLabel="Cerrar foto">
          {open && (
            <>
              <Image source={{ uri: open.url }} style={styles.full} resizeMode="contain" />
              <Text variant="caption" color="#fff">{formatServiceDate(open.createdAt)}</Text>
            </>
          )}
        </TouchableOpacity>
      </Modal>
    </>
  );
}

/**
 * Fotos y nota de la entrega. El ofertante las prepara y marca entregado desde
 * aquí; después solo puede agregar. El solicitante las ve al recibir.
 */
export function DeliveryPhotos({ contract, isProvider, onChanged }: { contract: any; isProvider: boolean; onChanged: () => Promise<void> | void }) {
  const { theme } = useTheme();
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const photos: DeliveryPhoto[] = contract.deliveryPhotos ?? [];
  const preparing = isProvider && ['SIGNED', 'IN_PROGRESS'].includes(contract.status);
  const canAdd = isProvider && (preparing || ['PENDING_CONFIRMATION', 'DISPUTED'].includes(contract.status)) && photos.length < MAX;

  if (!preparing && !canAdd && !photos.length && !contract.deliveryNote) return null;

  const add = async (from: 'camera' | 'library') => {
    try {
      if (from === 'camera') {
        const { granted } = await ImagePicker.requestCameraPermissionsAsync();
        if (!granted) return alertDialog('Sin permiso de cámara', 'Actívalo en los ajustes del celular o elige una foto de la galería.', 'warning');
      }
      const options = { mediaTypes: ImagePicker.MediaTypeOptions.Images, quality: 0.6 };
      const result = from === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
      const asset = result.canceled ? null : result.assets?.[0];
      if (!asset) return;
      setUploading(true);
      await api.upload(`/contracts/${contract.id}/delivery-photos`, {
        uri: asset.uri,
        name: asset.fileName || `entrega_${Date.now()}.jpg`,
        type: asset.mimeType || 'image/jpeg',
      });
      await onChanged();
    } catch (e: any) {
      alertDialog('No se pudo subir la foto', e?.message || 'Revisa tu conexión e intenta de nuevo.', 'danger');
    } finally {
      setUploading(false);
    }
  };

  const remove = async (p: DeliveryPhoto) => {
    try {
      await api.delete(`/contracts/${contract.id}/delivery-photos/${p.id}`);
    } catch (e: any) {
      alertDialog('No se pudo quitar', e?.message || 'Intenta de nuevo.', 'danger');
    }
    await onChanged();
  };

  const deliver = async () => {
    const ok = await confirmDialog(
      'Marcar como entregado',
      photos.length
        ? `El solicitante verá ${photos.length === 1 ? 'la foto' : `las ${photos.length} fotos`} y deberá confirmar la recepción y el pago.`
        : 'No agregaste fotos. Si reportan un problema, una foto te sirve de prueba. ¿Entregar sin foto?',
      'Entregar',
      'Volver',
      photos.length ? 'success' : 'warning',
    );
    if (!ok) return;
    setBusy(true);
    try {
      await api.patch(`/contracts/${contract.id}/deliver`, { note: note.trim() || undefined });
      await onChanged();
      alertDialog('Entrega registrada', 'Esperando que el solicitante confirme la recepción.', 'success');
    } catch (e: any) {
      alertDialog('No se pudo marcar la entrega', e?.message || 'Intenta de nuevo.', 'danger');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card padding={16} rounded={radius.xl} style={{ marginBottom: spacing[4] }}>
      <Text variant="bodyStrong">{preparing ? 'Entrega' : 'Fotos de la entrega'}</Text>
      {preparing && (
        <Text variant="caption" muted style={{ marginTop: 2 }}>
          Toma una foto de cómo quedó o de quién lo recibió. El solicitante la verá cuando marques la entrega.
        </Text>
      )}
      {!preparing && canAdd && !photos.length && (
        <Text variant="caption" muted style={{ marginTop: 2 }}>No agregaste fotos. Todavía puedes hacerlo; ya no se podrán quitar.</Text>
      )}
      {photos.length > 0 && <PhotoStrip photos={photos} onRemove={preparing && !busy ? remove : undefined} />}
      {canAdd && (
        <View style={styles.buttons}>
          {uploading ? (
            <View style={styles.uploading}>
              <ActivityIndicator color={theme.accent} />
              <Text variant="caption" muted>Subiendo foto…</Text>
            </View>
          ) : (
            <>
              {/* En el computador, la cámara del navegador solo abre el selector de archivos */}
              {Platform.OS !== 'web' && <Button label="Tomar foto" variant="outline" size="sm" accessibilityRole="button" icon="camera-outline" disabled={busy} onPress={() => add('camera')} style={{ flexGrow: 1 }} />}
              <Button label={Platform.OS === 'web' ? 'Agregar foto' : 'Galería'} variant="outline" size="sm" accessibilityRole="button" icon="image-outline" disabled={busy} onPress={() => add('library')} style={{ flexGrow: 1 }} />
            </>
          )}
        </View>
      )}
      {!preparing && !!contract.deliveryNote && (
        <Text variant="body" style={{ marginTop: spacing[3] }}>«{contract.deliveryNote}»</Text>
      )}
      {preparing && (
        <>
          <TextInput
            value={note}
            onChangeText={setNote}
            placeholder="Nota (opcional). Ej.: lo recibió el portero"
            placeholderTextColor={theme.inputPlaceholder}
            accessibilityLabel="Nota de la entrega"
            maxLength={300}
            multiline
            style={[styles.note, { color: theme.inputText, backgroundColor: theme.inputBg, borderColor: theme.border }]}
          />
          <TouchableOpacity
            onPress={deliver}
            disabled={busy || uploading}
            accessibilityRole="button"
            style={[styles.deliver, { backgroundColor: theme.success, opacity: busy || uploading ? 0.5 : 1 }]}
          >
            <Ionicons name="checkmark-done" size={18} color="#fff" />
            <Text variant="bodyStrong" color="#fff">{busy ? 'Procesando…' : 'Marcar como entregado'}</Text>
          </TouchableOpacity>
        </>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  strip: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[3], marginTop: spacing[3], marginBottom: spacing[2] },
  thumb: { width: 84, height: 84, borderRadius: 12 },
  remove: { position: 'absolute', top: -8, right: -8, width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', alignItems: 'center', justifyContent: 'center', gap: spacing[3], padding: spacing[4] },
  full: { width: '100%', height: '85%' },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2], marginTop: spacing[3] },
  uploading: { flexDirection: 'row', alignItems: 'center', gap: spacing[2], minHeight: 40 },
  note: { borderWidth: 1, borderRadius: 12, padding: 12, minHeight: 48, marginTop: spacing[3], fontSize: 14 },
  deliver: { flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', borderRadius: 14, minHeight: 50, marginTop: spacing[3] },
});
