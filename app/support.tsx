import { useCallback, useState } from 'react';
import { ActivityIndicator, Linking, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import { api } from '../src/services/api';
import { alertDialog, confirmDialog } from '../src/services/dialog';
import { useGlass } from '../src/context/ThemeProvider';
import { disputeReasonLabel } from '../src/components/ContractDispute';
import { PhotoStrip } from '../src/components/DeliveryPhotos';
import { IdentityReview } from '../src/components/IdentityReview';
import { reportReasonLabel } from '../src/services/safety';
import { useNav, headerTop } from '../src/web/nav';

interface Metrics {
  requests: number;
  requestsAlerted: number;
  requestsWithOffer: number;
  medianMinutesToFirstOffer: number | null;
  requestsHired: number;
  requestsDirect: number;
  requestsRehired: number;
  seriesActive: number;
  seriesDates: number;
  seriesConfirmed: number;
  questionsAsked: number;
  questionsAnswered: number;
  contractsCompleted: number;
  contractsWithPhoto: number;
  contractsAutoClosed: number;
  contractsCancelled: number;
  usersReported: number;
  usersBlocked: number;
  commissionAccrued: number;
  now: { openDisputes: number; openReports: number; pendingIdentities: number; verifiedProviders: number; awaitingConfirmation: number; signedWithoutDelivery: number };
}

const money = (n: number) => `$${Math.round(n || 0).toLocaleString('es-CO')}`;
const percent = (n: number, total: number) => (total ? `${n} (${Math.round((n / total) * 100)} %)` : String(n));
function duration(min: number | null) {
  if (min === null) return '—';
  if (min < 60) return `${min} min`;
  return min < 1440 ? `${(min / 60).toFixed(1).replace('.', ',')} h` : `${(min / 1440).toFixed(1).replace('.', ',')} días`;
}

/** Soporte (solo usuarios autorizados en el backend): métricas y problemas por resolver. */
export default function SupportScreen() {
  const nav = useNav();
  const glass = useGlass();
  const theme = glass.theme;
  const [days, setDays] = useState(30);
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [disputes, setDisputes] = useState<any[]>([]);
  const [reports, setReports] = useState<any[]>([]);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [m, d, r] = await Promise.all([api.get<Metrics>(`/support/metrics?days=${days}`), api.get<any[]>('/support/disputes'), api.get<any[]>('/support/reports')]);
      setMetrics(m);
      setDisputes(d);
      setReports(r);
      setError('');
    } catch (err: any) {
      setError(err.message || 'No se pudo cargar');
    }
  }, [days]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const resolve = async (id: string, outcome: 'COMPLETE' | 'CANCEL') => {
    if (note.trim().length < 10) return alertDialog('Falta la explicación', 'Las dos partes la van a leer (mínimo 10 caracteres).');
    const ok = await confirmDialog(
      outcome === 'COMPLETE' ? 'Dar por completado' : 'Cancelar contrato',
      outcome === 'COMPLETE' ? 'Se cierra el servicio y se genera la comisión.' : 'Se cancela el contrato, sin comisión.',
      'Confirmar',
    );
    if (!ok) return;
    setBusy(true);
    try {
      await api.post(`/support/disputes/${id}/resolve`, { outcome, note: note.trim() });
      setSelected(null);
      setNote('');
      await load();
    } catch (err: any) {
      alertDialog('Error', err.message || 'No se pudo resolver');
    } finally {
      setBusy(false);
    }
  };

  const rows: [string, string][] = metrics
    ? [
        ['Solicitudes publicadas', String(metrics.requests)],
        ['Con ofertantes avisados', percent(metrics.requestsAlerted, metrics.requests)],
        ['Con al menos una oferta', percent(metrics.requestsWithOffer, metrics.requests)],
        ['Contratadas', percent(metrics.requestsHired, metrics.requests)],
        ['Enviadas a un ofertante conocido', String(metrics.requestsDirect)],
        ['Recontratadas con esa persona', percent(metrics.requestsRehired, metrics.requestsDirect)],
        ['Servicios que se repiten (activos)', String(metrics.seriesActive ?? 0)],
        ['Fechas repetidas confirmadas', percent(metrics.seriesConfirmed ?? 0, metrics.seriesDates ?? 0)],
        ['Preguntas de ofertantes', String(metrics.questionsAsked)],
        ['Preguntas respondidas', percent(metrics.questionsAnswered, metrics.questionsAsked)],
        ['Tiempo hasta la primera oferta (mediana)', duration(metrics.medianMinutesToFirstOffer)],
        ['Servicios completados', String(metrics.contractsCompleted)],
        ['Con foto de la entrega', percent(metrics.contractsWithPhoto ?? 0, metrics.contractsCompleted)],
        ['Cerrados por plazo', percent(metrics.contractsAutoClosed, metrics.contractsCompleted)],
        ['Personas reportadas', String(metrics.usersReported)],
        ['Bloqueos', String(metrics.usersBlocked)],
        ['Contratos cancelados', String(metrics.contractsCancelled)],
        ['Comisión generada', money(metrics.commissionAccrued)],
      ]
    : [];
  const resolveReport = async (id: string, outcome: 'WARN' | 'DISMISS') => {
    if (note.trim().length < 10) return alertDialog('Falta la explicación', 'Escribe al menos 10 caracteres.');
    const ok = await confirmDialog(
      outcome === 'WARN' ? 'Enviar advertencia' : 'Archivar reporte',
      outcome === 'WARN' ? 'La persona reportada va a leer tu mensaje. No menciones quién la reportó.' : 'Tu nota queda solo para soporte. A la persona reportada no se le avisa.',
      'Confirmar',
    );
    if (!ok) return;
    setBusy(true);
    try {
      await api.post(`/support/reports/${id}/resolve`, { outcome, note: note.trim() });
      setSelected(null);
      setNote('');
      await load();
    } catch (err: any) {
      alertDialog('Error', err.message || 'No se pudo resolver');
    } finally {
      setBusy(false);
    }
  };

  const revokeIdentity = async (profileId: string) => {
    if (note.trim().length < 10) return alertDialog('Falta la explicación', 'Escribe al menos 10 caracteres.');
    if (!(await confirmDialog('Quitar verificación', 'Dejará de verse la insignia. La persona va a leer tu mensaje. No menciones quién la reportó.', 'Quitar'))) return;
    setBusy(true);
    try {
      await api.post(`/support/profiles/${profileId}/identity/revoke`, { note: note.trim() });
      await load();
    } catch (err: any) {
      alertDialog('Error', err.message || 'No se pudo quitar');
    } finally {
      setBusy(false);
    }
  };

  const nowRows: [string, string][] = metrics
    ? [
        ['Problemas abiertos', String(metrics.now.openDisputes)],
        ['Reportes por revisar', String(metrics.now.openReports)],
        ['Identidades por verificar', String(metrics.now.pendingIdentities)],
        ['Ofertantes verificados', String(metrics.now.verifiedProviders)],
        ['Por confirmar', String(metrics.now.awaitingConfirmation)],
        ['Firmados hace más de 7 días sin entregar', String(metrics.now.signedWithoutDelivery)],
      ]
    : [];
  const table = (items: [string, string][]) => items.map(([label, value], i) => (
    <View key={label} style={[styles.row, i > 0 && { borderTopWidth: 1, borderTopColor: theme.glassBorder }]}>
      <Text style={[styles.rowLabel, { color: theme.textMuted }]}>{label}</Text>
      <Text style={[styles.rowValue, { color: theme.text }]}>{value}</Text>
    </View>
  ));
  const person = (role: string, p: any) => (
    <View style={styles.person}>
      <Text style={[styles.body, { color: theme.text, flex: 1 }]}>{role}: {p?.displayName ?? '—'}</Text>
      {!!p?.phone && (
        <TouchableOpacity onPress={() => Linking.openURL(`tel:${p.phone}`)} hitSlop={8} accessibilityRole="link" accessibilityLabel={`Llamar a ${p.displayName}`}>
          <Ionicons name="call-outline" size={20} color={theme.accent} />
        </TouchableOpacity>
      )}
      {!!p?.email && (
        <TouchableOpacity onPress={() => Linking.openURL(`mailto:${p.email}`)} hitSlop={8} accessibilityRole="link" accessibilityLabel={`Escribir a ${p.displayName}`}>
          <Ionicons name="mail-outline" size={20} color={theme.accent} />
        </TouchableOpacity>
      )}
    </View>
  );

  return (
    <ScrollView style={{ flex: 1, backgroundColor: theme.background }} contentContainerStyle={styles.content}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => nav.back('/(tabs)/profile')} hitSlop={8} accessibilityRole="button" accessibilityLabel="Volver">
          <Ionicons name="arrow-back" size={22} color={theme.text} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: theme.text }]}>Soporte</Text>
        <View style={{ width: 22 }} />
      </View>
      {!!error && <Text style={[styles.body, { color: theme.danger, textAlign: 'center' }]}>{error}</Text>}
      {!metrics && !error && <ActivityIndicator color={theme.accent} />}
      {metrics && (
        <>
          <Text style={[styles.section, { color: theme.text }]}>Problemas por resolver</Text>
          {!disputes.length && <Text style={[styles.body, { color: theme.textMuted, marginBottom: 16 }]}>No hay problemas abiertos.</Text>}
          {disputes.map((d) => (
            <View key={d.id} style={[styles.card, glass.card]}>
              <Text style={[styles.rowValue, { color: theme.accent }]}>{d.contract.code} · {money(d.contract.agreedPrice)}</Text>
              <Text style={[styles.title, { color: theme.text }]}>{d.contract.request?.title}</Text>
              <Text style={[styles.body, { color: theme.text }]}>
                {d.openedBy === 'REQUESTER' ? 'El solicitante' : 'El ofertante'}: {disputeReasonLabel(d.reason)}
              </Text>
              <Text style={[styles.body, { color: theme.textMuted, marginBottom: 10 }]}>{d.description}</Text>
              {!!d.contract.deliveryNote && <Text style={[styles.body, { color: theme.text }]}>Nota de entrega: «{d.contract.deliveryNote}»</Text>}
              {d.contract.deliveryPhotos?.length > 0
                ? <PhotoStrip photos={d.contract.deliveryPhotos} />
                : <Text style={[styles.body, { color: theme.textMuted, marginBottom: 10 }]}>Sin fotos de la entrega.</Text>}
              {person('Solicitante', d.requester)}
              {person('Ofertante', d.provider)}
              {selected === d.id ? (
                <>
                  <TextInput
                    style={[styles.input, { color: theme.inputText, backgroundColor: theme.inputBg, borderColor: theme.border }]}
                    value={note}
                    onChangeText={setNote}
                    placeholder="Explica la decisión. La leen las dos partes."
                    placeholderTextColor={theme.inputPlaceholder}
                    accessibilityLabel="Explicación de la decisión"
                    multiline
                    maxLength={1000}
                    textAlignVertical="top"
                  />
                  <View style={styles.buttons}>
                    <TouchableOpacity style={[styles.button, styles.half, { backgroundColor: theme.danger }]} disabled={busy} onPress={() => resolve(d.id, 'CANCEL')} accessibilityRole="button">
                      <Text style={[styles.buttonText, { color: '#fff' }]}>Cancelar contrato</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={[styles.button, styles.half, { backgroundColor: theme.success }]} disabled={busy} onPress={() => resolve(d.id, 'COMPLETE')} accessibilityRole="button">
                      <Text style={[styles.buttonText, { color: '#fff' }]}>Dar por completado</Text>
                    </TouchableOpacity>
                  </View>
                </>
              ) : (
                <TouchableOpacity style={[styles.button, { marginTop: 12, backgroundColor: theme.accent }]} onPress={() => { setSelected(d.id); setNote(''); }} accessibilityRole="button">
                  <Text style={[styles.buttonText, { color: theme.accentText }]}>Resolver</Text>
                </TouchableOpacity>
              )}
            </View>
          ))}
          <Text style={[styles.section, { color: theme.text }]}>Personas reportadas</Text>
          {!reports.length && <Text style={[styles.body, { color: theme.textMuted, marginBottom: 16 }]}>No hay reportes por revisar.</Text>}
          {reports.map((r) => (
            <View key={r.id} style={[styles.card, glass.card, r.reason === 'UNSAFE' && { borderWidth: 1, borderColor: theme.danger }]}>
              <Text style={[styles.title, { color: r.reason === 'UNSAFE' ? theme.danger : theme.text }]}>{reportReasonLabel(r.reason)}</Text>
              {(r.contract || r.request) && (
                <Text style={[styles.body, { color: theme.textMuted }]}>{[r.contract?.code, r.request?.title].filter(Boolean).join(' · ')}</Text>
              )}
              <Text style={[styles.body, { color: theme.text, marginBottom: 10 }]}>{r.description}</Text>
              {person('Reportada', r.target)}
              <Text style={[styles.body, { color: theme.textMuted }]}>
                Personas que la han reportado: {r.targetHistory.reporters} · Advertencias: {r.targetHistory.warnings} · Bloqueos: {r.targetHistory.blockedBy}
              </Text>
              {person('Quien reporta', r.reporter)}
              {selected === r.id ? (
                <>
                  <TextInput
                    style={[styles.input, { color: theme.inputText, backgroundColor: theme.inputBg, borderColor: theme.border }]}
                    value={note}
                    onChangeText={setNote}
                    placeholder="Mensaje de la advertencia, o nota para archivar."
                    placeholderTextColor={theme.inputPlaceholder}
                    accessibilityLabel="Mensaje o nota del reporte"
                    multiline
                    maxLength={1000}
                    textAlignVertical="top"
                  />
                  <View style={styles.buttons}>
                    <TouchableOpacity style={[styles.button, styles.half, { backgroundColor: theme.inputBg }]} disabled={busy} onPress={() => resolveReport(r.id, 'DISMISS')} accessibilityRole="button">
                      <Text style={[styles.buttonText, { color: theme.text }]}>Archivar</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={[styles.button, styles.half, { backgroundColor: theme.danger }]} disabled={busy} onPress={() => resolveReport(r.id, 'WARN')} accessibilityRole="button">
                      <Text style={[styles.buttonText, { color: '#fff' }]}>Advertir</Text>
                    </TouchableOpacity>
                  </View>
                  {!!r.target?.identityVerifiedAt && (
                    <TouchableOpacity style={[styles.button, { marginTop: 8 }]} disabled={busy} onPress={() => revokeIdentity(r.target.id)} accessibilityRole="button">
                      <Text style={[styles.buttonText, { color: theme.danger }]}>Quitar verificación de identidad</Text>
                    </TouchableOpacity>
                  )}
                </>
              ) : (
                <TouchableOpacity style={[styles.button, { marginTop: 12, backgroundColor: theme.accent }]} onPress={() => { setSelected(r.id); setNote(''); }} accessibilityRole="button">
                  <Text style={[styles.buttonText, { color: theme.accentText }]}>Revisar</Text>
                </TouchableOpacity>
              )}
            </View>
          ))}
          <IdentityReview onChanged={load} />
          <Text style={[styles.section, { color: theme.text }]}>Ahora mismo</Text>
          <View style={[styles.card, glass.card]}>{table(nowRows)}</View>
          <View style={styles.header}>
            <Text style={[styles.section, { color: theme.text, marginBottom: 0 }]}>Últimos {days} días</Text>
            <View style={styles.chips}>
              {[7, 30, 90].map((d) => (
                <TouchableOpacity key={d} onPress={() => setDays(d)} style={[styles.chip, glass.chip, days === d && { borderColor: theme.accent }]} accessibilityRole="radio" accessibilityState={{ checked: days === d }}>
                  <Text style={{ color: days === d ? theme.accent : theme.textMuted, fontWeight: '700' }}>{d}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
          <View style={[styles.card, glass.card]}>{table(rows)}</View>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingTop: headerTop(52), paddingBottom: 48 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 },
  headerTitle: { fontSize: 20, fontWeight: '800' },
  section: { fontSize: 16, fontWeight: '700', marginBottom: 12 },
  card: { borderRadius: 16, padding: 16, marginBottom: 18 },
  title: { fontSize: 15, fontWeight: '700', marginVertical: 6 },
  body: { fontSize: 14, lineHeight: 20 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, paddingVertical: 10 },
  rowLabel: { flex: 1, fontSize: 14 },
  rowValue: { fontSize: 15, fontWeight: '800' },
  person: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingVertical: 4 },
  input: { borderRadius: 10, padding: 12, fontSize: 15, borderWidth: 1, height: 96, marginTop: 12 },
  buttons: { flexDirection: 'row', gap: 10, marginTop: 12 },
  half: { flex: 1 },
  button: { alignItems: 'center', justifyContent: 'center', borderRadius: 14, padding: 14 },
  buttonText: { fontSize: 14, fontWeight: '800', textAlign: 'center' },
  chips: { flexDirection: 'row', gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10 },
});
