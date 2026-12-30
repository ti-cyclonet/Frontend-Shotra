import { useCallback, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../src/services/api';
import { alertDialog, confirmDialog } from '../src/services/dialog';
import { Series, SeriesDate, confirmSeriesDate, seriesApi } from '../src/services/series';
import { useTheme } from '../src/context/ThemeProvider';
import { Badge, Button, Card, IconChip, Text, radius, spacing } from '../src/components/ui';
import { formatServiceDate, frequencyLabel } from '../src/utils/serviceDate';
import { headerTop, useNav } from '../src/web/nav';

/** Contratos con fecha por venir y servicios que se repiten, como solicitante y como ofertante. */
export default function SeriesScreen() {
  const nav = useNav();
  const { theme } = useTheme();
  const [series, setSeries] = useState<Series[] | null>(null);
  const [upcoming, setUpcoming] = useState<any[]>([]);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError(false);
    try {
      const [s, contracts] = await Promise.all([seriesApi.list(), api.get<any[]>('/contracts/mine')]);
      const now = Date.now();
      const inSeries = new Set(s.flatMap((x) => x.dates.map((d) => d.contractId)));
      setSeries(s);
      setUpcoming(
        contracts
          .map((c) => ({ ...c, at: c.scheduledAt ?? c.request?.scheduledAt }))
          .filter((c) => c.at && !inSeries.has(c.id) && ['SIGNED', 'IN_PROGRESS'].includes(c.status) && new Date(c.at).getTime() > now)
          .sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime()),
      );
    } catch {
      setError(true);
    }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const act = async (s: Series, action: 'pause' | 'resume' | 'end' | 'skip') => {
    const next = formatServiceDate(s.nextAt);
    const text = {
      skip: ['Saltar una fecha', `El ${next} no habrá servicio. Las demás fechas siguen igual.`, 'Saltar'],
      pause: ['Pausar servicio', 'No pediremos más fechas hasta que lo reanudes. Lo ya confirmado sigue en pie; lo que falta por confirmar se cancela.', 'Pausar'],
      resume: null,
      end: s.role === 'requester'
        ? ['Terminar servicio', 'No habrá más fechas. Lo ya confirmado sigue en pie; lo que falta por confirmar se cancela.', 'Terminar']
        : ['Dejar de atenderlo', `Le avisaremos a ${s.other.displayName}. Lo que ya confirmaste sigue en pie.`, 'Dejar de atenderlo'],
    }[action];
    if (text && !(await confirmDialog(text[0], text[1], text[2], 'Volver', action === 'end' ? 'danger' : 'warning'))) return;
    setBusy(true);
    try {
      await seriesApi.change(s.id, action, action === 'skip' ? { nextAt: s.nextAt } : {});
    } catch (e: any) {
      await alertDialog('No se pudo guardar', e?.message || 'Intenta de nuevo.', 'danger');
    } finally {
      setBusy(false);
      load();
    }
  };

  const confirm = async (s: Series, d: SeriesDate) => {
    setBusy(true);
    const contractId = await confirmSeriesDate(d.requestId, formatServiceDate(d.scheduledAt), s.price);
    setBusy(false);
    await load();
    if (contractId) nav.open(`/contract/${contractId}`);
  };

  const dateRow = (s: Series, d: SeriesDate) => {
    const mine = s.role === 'provider';
    const status = {
      CONFIRMED: { label: 'Confirmado', color: 'green' as const },
      WAITING: { label: 'Por confirmar', color: 'amber' as const },
      OPEN: { label: 'Abierta a todos', color: 'blue' as const },
    }[d.state];
    const detail = d.state === 'WAITING'
      ? mine
        ? `Responde antes del ${formatServiceDate(d.answerBy)}; después se ofrece a otros.`
        : `${s.other.displayName} tiene hasta el ${formatServiceDate(d.answerBy)}; después buscamos a otra persona.`
      : d.state === 'OPEN'
        ? `${s.other.displayName} no puede esta vez. Revisa las propuestas de otras personas.`
        : null;
    return (
      <View key={d.requestId} style={[styles.date, { borderTopColor: theme.glassBorder }]}>
        <TouchableOpacity
          onPress={() => nav.open(d.contractId ? `/contract/${d.contractId}` : `/request/${d.requestId}`)}
          style={styles.dateRow}
          accessibilityRole="button"
          accessibilityLabel={`${formatServiceDate(d.scheduledAt)}: ${status.label}. Ver detalle`}
        >
          <Text variant="bodyStrong" style={{ flex: 1 }}>{formatServiceDate(d.scheduledAt)}</Text>
          <View><Badge label={status.label} color={status.color} /></View>
          <Ionicons name="chevron-forward" size={18} color={theme.textMuted} />
        </TouchableOpacity>
        {detail && <Text variant="caption" muted>{detail}</Text>}
        {mine && d.state === 'WAITING' && (
          <Button label="Confirmar esta fecha" size="sm" icon="checkmark" disabled={busy} onPress={() => confirm(s, d)} style={{ marginTop: spacing[2] }} />
        )}
      </View>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => nav.back('/(tabs)/profile')} style={styles.icon} accessibilityRole="button" accessibilityLabel="Volver">
          <Ionicons name="arrow-back" size={22} color={theme.text} />
        </TouchableOpacity>
        <Text variant="h2">Servicios programados</Text>
        <View style={styles.icon} />
      </View>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {!series && !error && <ActivityIndicator color={theme.accent} style={{ marginTop: spacing[8] }} />}
        {error && (
          <View style={styles.empty}>
            <Text variant="body" muted>No se pudieron cargar tus servicios.</Text>
            <Button label="Reintentar" variant="outline" size="sm" onPress={load} style={{ marginTop: spacing[3] }} />
          </View>
        )}
        {series?.length === 0 && upcoming.length === 0 && !error && (
          <View style={styles.empty}>
            <IconChip icon="calendar-outline" color="neutral" size={64} rounded={radius['2xl']} />
            <Text variant="h2" style={{ marginTop: spacing[4], textAlign: 'center' }}>No tienes servicios programados</Text>
            <Text variant="body" muted style={{ marginTop: 6, textAlign: 'center' }}>
              Cuando alguien te complete un trabajo, ábrelo y toca «Repetir este servicio» para tenerlo cada semana o cada mes.
            </Text>
            <Button label="Ver mis ofertantes" variant="outline" size="sm" onPress={() => nav.open('/favorites')} style={{ marginTop: spacing[4] }} />
          </View>
        )}

        {!!series?.length && <Text variant="bodyStrong" style={styles.section}>Se repiten</Text>}
        {series?.map((s) => (
          <Card key={s.id} padding={16} rounded={radius.xl} style={{ marginBottom: spacing[3] }}>
            <View style={styles.row}>
              <View style={{ flex: 1 }}>
                <Text variant="cardTitle">{s.title}</Text>
                <Text variant="caption" muted style={{ marginTop: 2 }}>
                  {frequencyLabel(s.frequency)} · {s.role === 'requester' ? 'te lo hace' : 'para'} {s.other.displayName} · ${s.price.toLocaleString()}
                </Text>
              </View>
              {s.status === 'PAUSED' && <Badge label="En pausa" color="neutral" />}
            </View>
            <View style={{ marginTop: s.dates.length ? spacing[3] : 0 }}>{s.dates.map((d) => dateRow(s, d))}</View>
            {s.status === 'ACTIVE' && (
              <View style={[styles.date, { borderTopColor: theme.glassBorder, marginTop: s.dates.length ? 0 : spacing[3] }]}>
                <Text variant="body">Siguiente: {formatServiceDate(s.nextAt)}</Text>
                <Text variant="caption" muted>
                  {s.role === 'requester' ? `Le pedimos confirmar a ${s.other.displayName}` : 'Te pedimos confirmar'} el {formatServiceDate(s.asksAt)}
                </Text>
              </View>
            )}
            <View style={styles.actions}>
              {s.role === 'requester' && s.status === 'ACTIVE' && (
                <>
                  <Button label={`Saltar el ${formatServiceDate(s.nextAt).split(',')[0]}`} variant="outline" size="sm" disabled={busy} onPress={() => act(s, 'skip')} />
                  <Button label="Pausar" variant="outline" size="sm" disabled={busy} onPress={() => act(s, 'pause')} />
                </>
              )}
              {s.role === 'requester' && s.status === 'PAUSED' && <Button label="Reanudar" size="sm" disabled={busy} onPress={() => act(s, 'resume')} />}
              <Button label={s.role === 'requester' ? 'Terminar' : 'Dejar de atenderlo'} variant="ghost" size="sm" disabled={busy} onPress={() => act(s, 'end')} />
            </View>
          </Card>
        ))}

        {upcoming.length > 0 && <Text variant="bodyStrong" style={styles.section}>{series?.length ? 'Otros servicios con fecha' : 'Próximos servicios'}</Text>}
        {upcoming.map((c) => (
          <TouchableOpacity key={c.id} onPress={() => nav.open(`/contract/${c.id}`)} accessibilityRole="button">
            <Card padding={16} rounded={radius.xl} style={{ marginBottom: spacing[2] }}>
              <View style={styles.row}>
                <View style={{ flex: 1 }}>
                  <Text variant="bodyStrong">{formatServiceDate(c.at)}</Text>
                  <Text variant="caption" muted numberOfLines={1}>{c.request?.title} · {c.code}</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={theme.textMuted} />
              </View>
            </Card>
          </TouchableOpacity>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing[3], paddingTop: headerTop(52), paddingBottom: spacing[3] },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  content: { paddingHorizontal: spacing[5], paddingBottom: 60 },
  section: { marginTop: spacing[3], marginBottom: spacing[2] },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing[2] },
  date: { borderTopWidth: 1, paddingVertical: spacing[2] },
  dateRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[2], minHeight: 44 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2], marginTop: spacing[2] },
  empty: { alignItems: 'center', paddingTop: 80, paddingHorizontal: spacing[5] },
});
