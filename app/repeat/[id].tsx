import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../../src/services/api';
import { alertDialog } from '../../src/services/dialog';
import { seriesApi } from '../../src/services/series';
import { useTheme } from '../../src/context/ThemeProvider';
import { Button, Card, Input, Text, radius, spacing } from '../../src/components/ui';
import { ServiceDatePicker, ServiceDateValue } from '../../src/components/ServiceDatePicker';
import { FREQUENCIES, Frequency, formatServiceDate, repeatDates, serviceIso } from '../../src/utils/serviceDate';
import { headerTop, useNav, useRouteParams } from '../../src/web/nav';

/** Repetir un trabajo terminado (id = contrato) con la misma persona y a un precio fijo. */
export default function RepeatServiceScreen() {
  const nav = useNav();
  const { theme } = useTheme();
  const { id } = useRouteParams<{ id: string }>();
  const [contract, setContract] = useState<any>(null);
  const [error, setError] = useState(false);
  const [frequency, setFrequency] = useState<Frequency>('WEEKLY');
  const [date, setDate] = useState<ServiceDateValue>({ day: '', hour: null });
  const [price, setPrice] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api.get<any>(`/contracts/${id}`)
      .then((c) => { setContract(c); setPrice(String(Math.round(c.agreedPrice))); })
      .catch(() => setError(true));
  }, [id]);

  const who = contract?.proposal?.provider?.displayName ?? 'la misma persona';
  const firstAt = date.day && date.hour !== null ? serviceIso(date.day, date.hour) : null;
  const amount = Number(price);

  const save = async () => {
    if (!firstAt) return alertDialog('Falta la fecha', 'Elige el día y la hora del primer servicio.', 'warning');
    if (!(amount > 0)) return alertDialog('Falta el precio', 'Escribe cuánto pagarás por cada servicio.', 'warning');
    setSaving(true);
    try {
      await seriesApi.create({ contractId: id!, frequency, firstAt, price: amount });
      await alertDialog('Servicio programado', `Le avisamos a ${who}. Le pediremos confirmar cada fecha y te contamos cuando lo haga.`, 'success');
      // Volver no debe traer de nuevo este formulario
      if (nav.embedded) {
        nav.back('/series');
        nav.open('/series');
      } else router.replace('/series' as any);
    } catch (e: any) {
      alertDialog('No se pudo programar', e?.message || 'Intenta de nuevo.', 'danger');
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => nav.back('/series')} style={styles.icon} accessibilityRole="button" accessibilityLabel="Volver">
          <Ionicons name="arrow-back" size={22} color={theme.text} />
        </TouchableOpacity>
        <Text variant="h2">Repetir servicio</Text>
        <View style={styles.icon} />
      </View>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {!contract && !error && <ActivityIndicator color={theme.accent} style={{ marginTop: spacing[8] }} />}
        {error && <Text variant="body" muted style={{ textAlign: 'center', marginTop: spacing[8] }}>No se pudo cargar el servicio.</Text>}
        {contract && (
          <>
            <Card padding={16} rounded={radius.xl}>
              <Text variant="bodyStrong">{contract.request?.title}</Text>
              <Text variant="caption" muted>
                Con {who}{contract.request?.address ? ` · ${contract.request.address}` : ''}
              </Text>
            </Card>

            <Text variant="bodyStrong" style={styles.label}>¿Cada cuánto?</Text>
            <View style={styles.chips}>
              {FREQUENCIES.map((f) => {
                const on = f.key === frequency;
                return (
                  <TouchableOpacity
                    key={f.key}
                    onPress={() => setFrequency(f.key)}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: on }}
                    style={[styles.chip, { borderColor: on ? theme.accent : theme.glassBorder, backgroundColor: on ? theme.accentSoft : theme.glass }]}
                  >
                    <Text variant="captionStrong" color={on ? theme.accent : theme.text}>{f.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text variant="bodyStrong" style={styles.label}>Primer servicio</Text>
            <ServiceDatePicker value={date} onChange={setDate} days={31} required />

            <Text variant="bodyStrong" style={styles.label}>Precio por servicio (COP)</Text>
            <Input value={price} onChangeText={(t) => setPrice(t.replace(/\D/g, ''))} keyboardType="number-pad" accessibilityLabel="Precio por servicio" />

            {firstAt && (
              <Card padding={16} rounded={radius.xl} style={{ marginTop: spacing[5] }}>
                <Text variant="captionStrong">Primeras fechas</Text>
                {repeatDates(firstAt, frequency).map((d) => (
                  <Text key={d} variant="body" style={{ marginTop: 4 }}>{formatServiceDate(d)}</Text>
                ))}
              </Card>
            )}

            <Text variant="caption" muted style={{ marginTop: spacing[4] }}>
              Tres días antes de cada fecha le pedimos a {who} que confirme. Al hacerlo queda el contrato firmado por los dos, con este precio.
              Si no puede, buscamos a otra persona y tú decides. Puedes saltar fechas, pausar o terminar cuando quieras.
            </Text>
            <Button label="Programar" variant="gradient" icon="repeat" fullWidth loading={saving} onPress={save} style={{ marginTop: spacing[4] }} />
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing[3], paddingTop: headerTop(52), paddingBottom: spacing[3] },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  content: { paddingHorizontal: spacing[5], paddingBottom: 60 },
  label: { marginTop: spacing[5], marginBottom: spacing[2] },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] },
  chip: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 14, minHeight: 44, justifyContent: 'center' },
});
