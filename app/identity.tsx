import { useCallback, useState } from 'react';
import { ActivityIndicator, Platform, ScrollView, StyleSheet, TextInput, TouchableOpacity, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../src/context/ThemeProvider';
import { SHOTRA_IDENTITY_CONSENT } from '../src/legal/shotra-legal';
import { alertDialog, confirmDialog } from '../src/services/dialog';
import { IdentityState, PHOTO_STEPS, PhotoKind, capturePhoto, myIdentity, startIdentity, submitIdentity, withdrawIdentity } from '../src/services/identity';
import { Button, Card, IconChip, SectionLabel, Text, radius, spacing } from '../src/components/ui';
import { headerTop, useNav } from '../src/web/nav';

/** Verificar mi identidad: autorización, tres fotos y el nombre; después, el resultado. */
export default function IdentityScreen() {
  const nav = useNav();
  const { theme } = useTheme();
  const [state, setState] = useState<IdentityState | null>(null);
  const [error, setError] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(false);
    myIdentity().then(setState).catch(() => setError(true));
  }, []);
  useFocusEffect(load);

  const run = async (key: string, action: () => Promise<IdentityState | null>) => {
    setBusy(key);
    try {
      const next = await action();
      if (next) setState(next);
    } catch (e: any) {
      alertDialog('No se pudo completar', e?.message || 'Revisa tu conexión e intenta de nuevo.', 'danger');
    } finally {
      setBusy(null);
    }
  };

  const take = (kind: PhotoKind) => run(kind, () => capturePhoto(kind, () => setBusy(`${kind}:up`)));

  const submit = () => {
    if (!name.trim().includes(' ')) return alertDialog('Falta tu nombre', 'Escribe nombre y apellido como están en tu documento.', 'warning');
    return run('submit', () => submitIdentity(name));
  };

  const withdraw = async (title: string, body: string, label: string) => {
    if (await confirmDialog(title, body, label, 'Volver', 'danger')) {
      setAccepted(false);
      await run('withdraw', withdrawIdentity);
    }
  };

  const message = (icon: any, color: any, title: string, body: string) => (
    <View style={styles.message}>
      <IconChip icon={icon} color={color} size={64} rounded={radius['2xl']} />
      <Text variant="h2" style={styles.center}>{title}</Text>
      <Text variant="body" muted style={{ textAlign: 'center', marginTop: 6 }}>{body}</Text>
    </View>
  );

  const body = () => {
    if (!state) return null;
    if (state.verifiedAt) {
      return (
        <>
          {message('shield-checkmark', 'green', 'Tu identidad está verificada', 'La insignia se ve en tu perfil y en tus ofertas. Ya borramos las fotos de tu documento. Si cambias tu nombre, tendrás que verificarte otra vez.')}
          <Button
            label="Quitar verificación"
            variant="ghost"
            accessibilityRole="button"
            disabled={!!busy}
            onPress={() => withdraw('¿Quitar tu verificación?', 'Dejará de verse la insignia. Para recuperarla tendrás que enviar las fotos otra vez.', 'Quitar')}
          />
        </>
      );
    }
    if (state.status === 'PENDING') {
      return (
        <>
          {message('time-outline', 'blue', 'Estamos revisando tus documentos', `Te avisaremos cuando haya respuesta. Si se aprueba, tu nombre en Shotra será ${state.fullName}.`)}
          <Button
            label="Retirar y borrar fotos"
            variant="outline"
            accessibilityRole="button"
            disabled={!!busy}
            onPress={() => withdraw('¿Retirar tus documentos?', 'Borraremos las fotos ahora mismo y no seguiremos con la revisión.', 'Retirar')}
          />
        </>
      );
    }
    if (!state.enabled) return message('shield-outline', 'neutral', 'Todavía no está disponible', 'Pronto podrás verificar tu identidad.');
    if (!state.isProvider) return message('shield-outline', 'neutral', 'Solo para quienes ofrecen servicios', 'Activa «Ofrecer servicios» en tu perfil para verificarte.');

    if (state.status === 'DRAFT') {
      const missing = PHOTO_STEPS.some((s) => !state.photos.includes(s.kind));
      return (
        <>
          <SectionLabel>Fotos</SectionLabel>
          {PHOTO_STEPS.map((s) => {
            const done = state.photos.includes(s.kind);
            const working = busy === s.kind || busy === `${s.kind}:up`;
            return (
              <Card key={s.kind} padding={14} rounded={radius.xl} style={{ marginBottom: spacing[3] }}>
                <View style={styles.row}>
                  <IconChip icon={done ? 'checkmark' : s.kind === 'SELFIE' ? 'person-outline' : 'card-outline'} color={done ? 'green' : 'neutral'} />
                  <View style={{ flex: 1 }}>
                    <Text variant="bodyStrong">{s.label}</Text>
                    <Text variant="caption" muted>{busy === `${s.kind}:up` ? 'Subiendo…' : done ? 'Lista' : s.hint}</Text>
                  </View>
                  <Button
                    label={done ? 'Cambiar' : Platform.OS === 'web' ? 'Elegir' : 'Tomar'}
                    variant="outline"
                    size="sm"
                    accessibilityRole="button"
                    accessibilityLabel={`${done ? 'Cambiar' : 'Agregar'} foto: ${s.label}`}
                    loading={working}
                    disabled={!!busy}
                    onPress={() => take(s.kind)}
                  />
                </View>
              </Card>
            );
          })}
          <SectionLabel>Tu nombre</SectionLabel>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="Nombre y apellido"
            placeholderTextColor={theme.inputPlaceholder}
            accessibilityLabel="Nombre y apellido como están en tu documento"
            autoCapitalize="words"
            autoComplete="name"
            maxLength={80}
            style={[styles.input, { color: theme.inputText, backgroundColor: theme.inputBg, borderColor: theme.border }]}
          />
          <Text variant="caption" muted style={{ marginTop: 6 }}>Como está en tu documento. Será el nombre que vean los demás en Shotra.</Text>
          <Button label="Enviar a revisión" fullWidth accessibilityRole="button" loading={busy === 'submit'} disabled={!!busy || missing} onPress={submit} style={{ marginTop: spacing[4] }} />
          <Button
            label="Cancelar y borrar fotos"
            variant="ghost"
            accessibilityRole="button"
            disabled={!!busy}
            onPress={() => withdraw('¿Cancelar la verificación?', 'Borraremos las fotos que hayas subido.', 'Borrar')}
          />
        </>
      );
    }

    const notice =
      state.status === 'REJECTED' ? { title: 'No pudimos verificarte', body: state.reason }
      : state.status === 'REVOKED' ? { title: 'Retiramos tu verificación', body: state.reason }
      : state.status === 'EXPIRED' ? { title: 'Tu envío venció', body: 'No alcanzamos a revisarlo y borramos las fotos. Puedes intentarlo otra vez.' }
      : null;
    return (
      <>
        {notice && (
          <Card padding={16} rounded={radius.xl} style={{ borderWidth: 1, borderColor: theme.danger, marginBottom: spacing[4] }}>
            <Text variant="bodyStrong">{notice.title}</Text>
            <Text variant="body" muted style={{ marginTop: 4 }}>{notice.body}</Text>
          </Card>
        )}
        <Text variant="body">
          Quien te contrata verá la insignia «Identidad verificada» en tu perfil y en tus ofertas. Es voluntario: sin ella puedes seguir ofertando igual.
        </Text>
        <SectionLabel>{SHOTRA_IDENTITY_CONSENT.title}</SectionLabel>
        <Card padding={16} rounded={radius.xl}>
          <Text variant="body">{SHOTRA_IDENTITY_CONSENT.intro}</Text>
          {SHOTRA_IDENTITY_CONSENT.sections.map((sec) => (
            <View key={sec.heading} style={{ marginTop: spacing[4] }}>
              <Text variant="bodyStrong">{sec.heading}</Text>
              {[...(sec.paragraphs ?? []), ...(sec.items ?? []).map((i) => `• ${i}`)].map((p) => (
                <Text key={p} variant="body" muted style={{ marginTop: 4 }}>{p}</Text>
              ))}
            </View>
          ))}
          <Text variant="caption" muted style={{ marginTop: spacing[4] }}>Versión {SHOTRA_IDENTITY_CONSENT.version}</Text>
        </Card>
        <TouchableOpacity style={styles.check} onPress={() => setAccepted((v) => !v)} accessibilityRole="checkbox" accessibilityState={{ checked: accepted }}>
          <Ionicons name={accepted ? 'checkbox' : 'square-outline'} size={24} color={accepted ? theme.success : theme.textMuted} />
          <Text variant="body" style={{ flex: 1 }}>Leí y autorizo el uso de las fotos de mi documento y de mi cara para verificar mi identidad.</Text>
        </TouchableOpacity>
        <Button
          label="Continuar"
          fullWidth
          accessibilityRole="button"
          loading={busy === 'start'}
          disabled={!accepted || !!busy}
          onPress={() => run('start', () => startIdentity(SHOTRA_IDENTITY_CONSENT.version))}
        />
      </>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => nav.back('/(tabs)/profile')} style={styles.icon} accessibilityRole="button" accessibilityLabel="Volver">
          <Ionicons name="arrow-back" size={22} color={theme.text} />
        </TouchableOpacity>
        <Text variant="h2">Verificar identidad</Text>
        <View style={styles.icon} />
      </View>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {!state && !error && <ActivityIndicator color={theme.accent} style={{ marginTop: spacing[8] }} />}
        {!state && error && (
          <View style={styles.message}>
            <Text variant="body" muted>No se pudo cargar.</Text>
            <Button label="Reintentar" variant="outline" size="sm" accessibilityRole="button" onPress={load} style={{ marginTop: spacing[3] }} />
          </View>
        )}
        {body()}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, paddingTop: headerTop(48), paddingBottom: 8 },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  content: { padding: spacing[5], paddingBottom: 60 },
  message: { alignItems: 'center', marginTop: spacing[8], marginBottom: spacing[6], paddingHorizontal: spacing[3] },
  center: { marginTop: spacing[4], textAlign: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing[3] },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, minHeight: 48, fontSize: 16 },
  check: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], paddingVertical: spacing[4] },
});
