import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Linking, ScrollView, StyleSheet, Switch, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useGlass } from '../../src/context/ThemeProvider';
import { alertDialog, confirmDialog } from '../../src/services/dialog';
import { BlockStatus, REPORT_REASONS, blockPerson, blockStatus, reportPerson, unblockPerson } from '../../src/services/safety';
import { Button, Card, SectionLabel, Text, radius, spacing } from '../../src/components/ui';
import { headerTop, useNav, useRouteParams } from '../../src/web/nav';

/** Reportar a una persona ante soporte, o bloquearla para no volver a cruzarse. */
export default function SafetyScreen() {
  const nav = useNav();
  const glass = useGlass();
  const theme = glass.theme;
  const { id, name, requestId, contractId } = useRouteParams<{ id: string; name: string; requestId: string; contractId: string }>();
  const who = name || 'esta persona';
  const [status, setStatus] = useState<BlockStatus | null>(null);
  const [error, setError] = useState(false);
  const [reason, setReason] = useState('');
  const [text, setText] = useState('');
  const [alsoBlock, setAlsoBlock] = useState(true);
  const [busy, setBusy] = useState<'report' | 'block' | null>(null);

  const load = useCallback(() => {
    if (!id) return;
    setError(false);
    blockStatus(id).then(setStatus).catch(() => setError(true));
  }, [id]);
  useEffect(load, [load]);

  const run = async (key: 'report' | 'block', action: () => Promise<void>) => {
    setBusy(key);
    try {
      await action();
    } catch (e: any) {
      alertDialog('No se pudo completar', e?.message || 'Intenta de nuevo.', 'danger');
    } finally {
      setBusy(null);
    }
  };

  const report = () => {
    if (!reason) return alertDialog('Falta el motivo', 'Elige qué pasó.', 'warning');
    if (text.trim().length < 10) return alertDialog('Cuéntanos un poco más', 'Describe qué pasó en al menos 10 caracteres.', 'warning');
    return run('report', async () => {
      const block = alsoBlock && !status?.blocked;
      await reportPerson({ profileId: id!, reason, description: text.trim(), requestId, contractId, block });
      setReason('');
      setText('');
      load();
      await alertDialog('Recibimos tu reporte', `Soporte lo va a revisar. A ${who} no le diremos que fuiste tú.${block ? ' También quedó bloqueada esta persona.' : ''}`, 'success');
    });
  };

  const toggleBlock = async () => {
    if (status?.blocked) return run('block', async () => {
      await unblockPerson(id!);
      load();
    });
    const ok = await confirmDialog(
      `¿Bloquear a ${who}?`,
      'Se cancelan las ofertas, solicitudes directas y servicios repetidos que tengan pendientes. No le avisaremos.',
      'Bloquear',
      'Volver',
      'danger',
    );
    if (ok) await run('block', async () => setStatus(await blockPerson(id!)));
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => nav.back('/(tabs)/feed')} style={styles.icon} accessibilityRole="button" accessibilityLabel="Volver">
          <Ionicons name="arrow-back" size={22} color={theme.text} />
        </TouchableOpacity>
        <Text variant="h2" numberOfLines={1} style={{ flexShrink: 1 }}>Reportar o bloquear</Text>
        <View style={styles.icon} />
      </View>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {!status && !error && <ActivityIndicator color={theme.accent} style={{ marginTop: spacing[8] }} />}
        {error && !status && (
          <View style={{ alignItems: 'center', marginTop: spacing[8] }}>
            <Text variant="body" muted>No se pudo cargar.</Text>
            <Button label="Reintentar" variant="outline" size="sm" accessibilityRole="button" onPress={load} style={{ marginTop: spacing[3] }} />
          </View>
        )}
        {status && (
          <>
            <SectionLabel>{`Reportar a ${who}`}</SectionLabel>
            <Card padding={16} rounded={radius.xl}>
              <View style={styles.chips}>
                {REPORT_REASONS.map((r) => {
                  const sel = reason === r.key;
                  return (
                    <TouchableOpacity
                      key={r.key}
                      onPress={() => setReason(r.key)}
                      style={[styles.chip, glass.chip, sel && { borderColor: theme.accent, backgroundColor: theme.accent + '1a' }]}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: sel }}
                    >
                      <Text variant="caption" color={sel ? theme.accent : theme.textMuted}>{r.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              {reason === 'UNSAFE' && (
                <TouchableOpacity
                  onPress={() => Linking.openURL('tel:123')}
                  style={[styles.emergency, { borderColor: theme.danger }]}
                  accessibilityRole="link"
                  accessibilityLabel="Llamar a la línea de emergencias 123"
                >
                  <Ionicons name="call" size={18} color={theme.danger} />
                  <Text variant="body" color={theme.danger} style={{ flex: 1 }}>Si estás en peligro ahora, llama al 123.</Text>
                </TouchableOpacity>
              )}
              <TextInput
                value={text}
                onChangeText={setText}
                placeholder="¿Qué pasó? Solo lo lee soporte."
                placeholderTextColor={theme.inputPlaceholder}
                accessibilityLabel="Qué pasó"
                multiline
                maxLength={1000}
                textAlignVertical="top"
                style={[styles.input, { color: theme.inputText, backgroundColor: theme.inputBg, borderColor: theme.border }]}
              />
              {!status.blocked && (
                <View style={styles.switchRow}>
                  <Text variant="body" style={{ flex: 1 }}>Bloquear también</Text>
                  <Switch
                    value={alsoBlock}
                    onValueChange={setAlsoBlock}
                    accessibilityLabel="Bloquear también"
                    trackColor={{ true: theme.success, false: theme.border }}
                    {...({ activeThumbColor: '#fff' } as any)}
                  />
                </View>
              )}
              <Button label="Enviar reporte" icon="flag" fullWidth accessibilityRole="button" loading={busy === 'report'} disabled={!!busy} onPress={report} style={{ marginTop: spacing[3] }} />
            </Card>

            <SectionLabel>{status.blocked ? 'Bloqueo' : `Bloquear a ${who}`}</SectionLabel>
            <Card padding={16} rounded={radius.xl}>
              <Text variant="body" muted>
                {status.blocked
                  ? `Bloqueaste a ${who}: no se cruzan en solicitudes ni ofertas.`
                  : 'No verás sus solicitudes ni ofertas, y esa persona tampoco verá las tuyas.'}
                {status.ongoingContract ? ' El servicio que tienen en curso sigue, con su chat, hasta que termine o lo cancelen.' : ''}
              </Text>
              <Button
                label={status.blocked ? 'Desbloquear' : 'Bloquear'}
                variant="outline"
                icon={status.blocked ? 'lock-open-outline' : 'ban-outline'}
                fullWidth
                accessibilityRole="button"
                loading={busy === 'block'}
                disabled={!!busy}
                onPress={toggleBlock}
                style={{ marginTop: spacing[3] }}
              />
            </Card>
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, paddingTop: headerTop(48), paddingBottom: 8 },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  content: { paddingHorizontal: spacing[5], paddingBottom: 60 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 12, minHeight: 44, justifyContent: 'center', borderRadius: 10 },
  emergency: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderRadius: 12, padding: 12, marginTop: spacing[3] },
  input: { borderWidth: 1, borderRadius: 12, padding: 12, height: 110, marginTop: spacing[3], fontSize: 15 },
  switchRow: { flexDirection: 'row', alignItems: 'center', minHeight: 44, marginTop: spacing[2] },
});
