import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useMemo } from 'react';
import { useTheme } from '../context/ThemeProvider';
import { availableHours, hourLabel, upcomingDays } from '../utils/serviceDate';

export interface ServiceDateValue {
  day: string; // AAAA-MM-DD o '' (sin fecha)
  hour: number | null;
}

/**
 * Día (próximas 2 semanas) y hora (7 a. m. a 6 p. m.) en hora de Colombia,
 * con "Sin fecha" como primera opción (salvo `required`). Botones de 44 px de alto.
 */
export function ServiceDatePicker({ value, onChange, days = 14, required = false }: { value: ServiceDateValue; onChange: (v: ServiceDateValue) => void; days?: number; required?: boolean }) {
  const { theme } = useTheme();
  const dayList = useMemo(() => upcomingDays(days), [days]);
  const hours = useMemo(() => (value.day ? availableHours(value.day) : []), [value.day]);
  const chip = (sel: boolean) => [styles.chip, { borderColor: sel ? theme.accent : theme.glassBorder, backgroundColor: sel ? theme.accentSoft : theme.glass }];

  return (
    <View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {[...(required ? [] : [{ key: '', label: 'Sin fecha' }]), ...dayList].map((d) => {
          const sel = value.day === d.key;
          return (
            <TouchableOpacity key={d.key || 'none'} onPress={() => onChange({ day: d.key, hour: d.key === value.day ? value.hour : null })}
              accessibilityRole="radio" accessibilityState={{ selected: sel }} style={chip(sel)}>
              <Text style={{ color: sel ? theme.accent : theme.text, fontWeight: '700' }}>{d.label}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
      {!!value.day && (hours.length ? (
        <View style={[styles.grid, { marginTop: 8 }]}>
          {hours.map((h) => {
            const sel = value.hour === h;
            return (
              <TouchableOpacity key={h} onPress={() => onChange({ ...value, hour: h })} accessibilityRole="radio" accessibilityState={{ selected: sel }}
                style={[chip(sel), styles.hour]}>
                <Text style={{ color: sel ? theme.accent : theme.text, fontWeight: '700', fontSize: 12 }}>{hourLabel(h)}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      ) : (
        <Text style={{ color: theme.textMuted, fontSize: 12, marginTop: 4 }}>Hoy ya no quedan horas disponibles. Elige otro día.</Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { gap: 8, paddingVertical: 2 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8, minHeight: 44, justifyContent: 'center' },
  hour: { minWidth: 84, alignItems: 'center' },
});
