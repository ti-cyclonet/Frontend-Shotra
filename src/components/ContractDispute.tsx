import { useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../services/api';
import { alertDialog, confirmDialog } from '../services/dialog';
import { useGlass } from '../context/ThemeProvider';

/** Motivos por rol (mismas claves que DISPUTE_REASONS en Backend_Shotra). */
const REASONS = {
  requester: [
    { key: 'NOT_DONE', label: 'No se hizo' },
    { key: 'INCOMPLETE', label: 'Quedó incompleto' },
    { key: 'BAD_QUALITY', label: 'Quedó mal hecho' },
    { key: 'DAMAGE', label: 'Hubo un daño' },
    { key: 'PRICE', label: 'Cobró diferente' },
    { key: 'OTHER', label: 'Otro' },
  ],
  provider: [
    { key: 'NOT_PAID', label: 'No me pagaron' },
    { key: 'PARTIAL_PAYMENT', label: 'Pagaron incompleto' },
    { key: 'OTHER', label: 'Otro' },
  ],
};

export const disputeReasonLabel = (key: string) =>
  [...REASONS.requester, ...REASONS.provider].find((r) => r.key === key)?.label ?? 'Otro';

export const dueDateLabel = (iso: string) =>
  new Date(iso).toLocaleString('es-CO', { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' });

interface Props {
  contract: any;
  myProfileId: string | null;
  isRequester: boolean;
  /** Vuelve a cargar el contrato tras un cambio. */
  onChanged: () => Promise<void>;
}

/**
 * Problemas con un servicio entregado: reportarlo mientras está por confirmar
 * y, si hay uno abierto, qué se dijo y cómo puede resolverlo cada parte.
 */
export function ContractDispute({ contract, myProfileId, isRequester, onChanged }: Props) {
  const glass = useGlass();
  const theme = glass.theme;
  const [form, setForm] = useState<'report' | 'cancel' | null>(null);
  const [reason, setReason] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);

  const act = async (request: () => Promise<unknown>, title: string, message: string) => {
    setBusy(true);
    try {
      await request();
      setForm(null);
      setReason('');
      setText('');
      await onChanged();
      alertDialog(title, message);
    } catch (err: any) {
      alertDialog('Error', err.message || 'No se pudo completar la acción');
    } finally {
      setBusy(false);
    }
  };

  const report = () => {
    if (!reason) return alertDialog('Falta el motivo', 'Elige qué pasó.');
    if (text.trim().length < 10) return alertDialog('Cuéntanos un poco más', 'Describe qué pasó en al menos 10 caracteres.');
    return act(
      () => api.post(`/contracts/${contract.id}/dispute`, { reason, description: text.trim() }),
      'Problema reportado',
      'Le avisamos a la otra parte. El contrato no se cierra mientras se resuelve; pueden hablarlo por el chat.',
    );
  };

  const withdraw = async () => {
    const ok = await confirmDialog('¿Ya se resolvió?', 'El contrato vuelve a quedar por confirmar, con un plazo nuevo.', 'Sí, se resolvió');
    if (ok) {
      await act(() => api.patch(`/contracts/${contract.id}/dispute/withdraw`, {}), 'Listo', 'El contrato quedó por confirmar.');
    }
  };

  const cancelFree = async () => {
    if (text.trim().length < 5) return alertDialog('Falta el mensaje', 'Escríbele algo al solicitante.');
    const ok = await confirmDialog('Cancelar sin cobro', 'El contrato queda cancelado y no se genera comisión. No se puede deshacer.', 'Cancelar contrato');
    if (ok) {
      await act(() => api.patch(`/contracts/${contract.id}/cancel`, { reason: text.trim() }), 'Contrato cancelado', 'Le avisamos al solicitante.');
    }
  };

  const input = (placeholder: string) => (
    <TextInput
      style={[styles.input, { color: theme.inputText, backgroundColor: theme.inputBg, borderColor: theme.border }]}
      value={text}
      onChangeText={setText}
      placeholder={placeholder}
      placeholderTextColor={theme.inputPlaceholder}
      accessibilityLabel={placeholder}
      multiline
      maxLength={form === 'cancel' ? 500 : 1000}
      textAlignVertical="top"
    />
  );

  const buttons = (label: string, onPress: () => void) => (
    <View style={styles.buttons}>
      <TouchableOpacity style={[styles.button, styles.half, { backgroundColor: theme.inputBg }]} onPress={() => setForm(null)} disabled={busy} accessibilityRole="button">
        <Text style={[styles.buttonText, { color: theme.text }]}>Volver</Text>
      </TouchableOpacity>
      <TouchableOpacity style={[styles.button, styles.half, { backgroundColor: theme.danger }]} onPress={onPress} disabled={busy} accessibilityRole="button">
        <Text style={[styles.buttonText, { color: '#fff' }]}>{busy ? 'Enviando...' : label}</Text>
      </TouchableOpacity>
    </View>
  );

  if (contract.status === 'PENDING_CONFIRMATION') {
    if (form !== 'report') {
      return (
        <TouchableOpacity onPress={() => setForm('report')} style={styles.link} accessibilityRole="button">
          <Ionicons name="alert-circle-outline" size={18} color={theme.danger} />
          <Text style={{ color: theme.danger, fontWeight: '600' }}>Tengo un problema</Text>
        </TouchableOpacity>
      );
    }
    return (
      <View style={[styles.card, glass.card]}>
        <Text style={[styles.title, { color: theme.text }]}>¿Qué pasó?</Text>
        <View style={styles.chips}>
          {REASONS[isRequester ? 'requester' : 'provider'].map((r) => {
            const sel = reason === r.key;
            return (
              <TouchableOpacity
                key={r.key}
                onPress={() => setReason(r.key)}
                style={[styles.chip, glass.chip, sel && { borderColor: theme.accent, backgroundColor: theme.accent + '1a' }]}
                accessibilityRole="radio"
                accessibilityState={{ checked: sel }}
              >
                <Text style={[styles.chipText, { color: sel ? theme.accent : theme.textMuted }]}>{r.label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
        {input('Describe qué pasó. La otra parte y soporte lo van a leer.')}
        {buttons('Reportar', report)}
      </View>
    );
  }

  const d = contract.dispute;
  if (contract.status !== 'DISPUTED' || !d) return null;
  const mine = d.openedById === myProfileId;
  const byRequester = d.openedById === contract.requesterId;
  const hint = mine
    ? isRequester
      ? 'Si ya se resolvió, confirma la recepción aquí abajo o retira el problema.'
      : 'Si ya te pagaron, retira el problema para que el solicitante pueda confirmar.'
    : byRequester
      ? 'Háblalo por el chat. Si se resuelve, el solicitante puede confirmar. También puedes cancelar sin cobro.'
      : 'Háblalo por el chat. Cuando el ofertante retire el problema, podrás confirmar.';
  return (
    <View style={[styles.card, glass.card, { borderWidth: 1, borderColor: theme.danger }]}>
      <Text style={[styles.title, { color: theme.danger }]}>{mine ? 'Reportaste un problema' : 'Reportaron un problema'}</Text>
      <Text style={[styles.reason, { color: theme.text }]}>{disputeReasonLabel(d.reason)}</Text>
      <Text style={[styles.body, { color: theme.textMuted }]}>{d.description}</Text>
      <Text style={[styles.body, { color: theme.text, marginTop: 10 }]}>{hint} Mientras tanto, el contrato no se cierra ni genera comisión.</Text>
      {mine && (
        <TouchableOpacity style={[styles.button, styles.single, { backgroundColor: theme.accent }]} onPress={withdraw} disabled={busy} accessibilityRole="button">
          <Text style={[styles.buttonText, { color: theme.accentText }]}>{busy ? 'Enviando...' : 'Ya se resolvió'}</Text>
        </TouchableOpacity>
      )}
      {!mine && !isRequester && (form === 'cancel' ? (
        <>
          {input('Mensaje para el solicitante')}
          {buttons('Cancelar sin cobro', cancelFree)}
        </>
      ) : (
        <TouchableOpacity onPress={() => setForm('cancel')} style={styles.link} accessibilityRole="button">
          <Text style={{ color: theme.danger, fontWeight: '600' }}>Cancelar sin cobro</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 16, padding: 18, marginBottom: 16 },
  title: { fontSize: 15, fontWeight: '700', marginBottom: 10 },
  reason: { fontSize: 14, fontWeight: '700', marginBottom: 4 },
  body: { fontSize: 14, lineHeight: 20 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 10, borderRadius: 10 },
  chipText: { fontSize: 13, fontWeight: '600' },
  input: { borderRadius: 10, padding: 12, fontSize: 15, borderWidth: 1, height: 96, marginTop: 12 },
  buttons: { flexDirection: 'row', gap: 10, marginTop: 12 },
  half: { flex: 1 },
  button: { alignItems: 'center', justifyContent: 'center', borderRadius: 14, padding: 14 },
  single: { marginTop: 14 },
  buttonText: { fontSize: 15, fontWeight: '800' },
  link: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 12, paddingHorizontal: 16, marginBottom: 12 },
});
