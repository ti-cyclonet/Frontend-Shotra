/**
 * Fecha del servicio en hora de Colombia (UTC-5 todo el año), sin Intl: en
 * Hermes (Android) el soporte de zonas horarias no es fiable.
 */
const OFFSET_MS = 5 * 60 * 60 * 1000;
const WEEKDAYS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

const pad = (n: number) => String(n).padStart(2, '0');

/** "Reloj" de Colombia: un Date cuyos campos UTC son la hora de Bogotá. */
const bogota = (d: Date) => new Date(d.getTime() - OFFSET_MS);

export interface ServiceDay {
  key: string; // AAAA-MM-DD
  label: string; // "Hoy", "Mañana", "vie 12"
}

/** Los próximos `count` días (desde hoy) para elegir. */
export function upcomingDays(count = 14, now = new Date()): ServiceDay[] {
  const today = bogota(now);
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() + i));
    const key = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
    const label = i === 0 ? 'Hoy' : i === 1 ? 'Mañana' : `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()}`;
    return { key, label };
  });
}

/** Horas para elegir ese día: de 7 a. m. a 6 p. m.; hoy, solo las que faltan (con 1 h de margen). */
export function availableHours(dayKey: string, now = new Date()): number[] {
  const all = Array.from({ length: 12 }, (_, i) => 7 + i);
  const today = upcomingDays(1, now)[0].key;
  if (dayKey !== today) return all;
  const nowHour = bogota(now).getUTCHours() + bogota(now).getUTCMinutes() / 60;
  return all.filter((h) => h >= nowHour + 1);
}

export const hourLabel = (h: number) => `${h % 12 === 0 ? 12 : h % 12}:00 ${h < 12 ? 'a. m.' : 'p. m.'}`;

/** ISO del día y la hora elegidos, en hora de Colombia. */
export const serviceIso = (dayKey: string, hour: number) => new Date(`${dayKey}T${pad(hour)}:00:00-05:00`).toISOString();

/** "jue 12 dic, 9:00 a. m." */
export function formatServiceDate(iso?: string | null): string {
  if (!iso) return '';
  const d = bogota(new Date(iso));
  if (Number.isNaN(d.getTime())) return '';
  const h = d.getUTCHours();
  const time = `${h % 12 === 0 ? 12 : h % 12}:${pad(d.getUTCMinutes())} ${h < 12 ? 'a. m.' : 'p. m.'}`;
  return `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}, ${time}`;
}

export type Frequency = 'WEEKLY' | 'BIWEEKLY' | 'MONTHLY';

export const FREQUENCIES: { key: Frequency; label: string }[] = [
  { key: 'WEEKLY', label: 'Cada semana' },
  { key: 'BIWEEKLY', label: 'Cada dos semanas' },
  { key: 'MONTHLY', label: 'Cada mes' },
];

export const frequencyLabel = (f: Frequency) => FREQUENCIES.find((x) => x.key === f)?.label ?? '';

/** Las primeras `count` fechas de un servicio repetido (igual que el servidor: mensual sin ese día → el último del mes). */
export function repeatDates(firstIso: string, frequency: Frequency, count = 3): string[] {
  const first = new Date(firstIso);
  const co = bogota(first);
  return Array.from({ length: count }, (_, i) => {
    if (frequency !== 'MONTHLY') return new Date(first.getTime() + i * (frequency === 'WEEKLY' ? 7 : 14) * 864e5).toISOString();
    const month = co.getUTCMonth() + i;
    const lastDay = new Date(Date.UTC(co.getUTCFullYear(), month + 1, 0)).getUTCDate();
    return new Date(Date.UTC(co.getUTCFullYear(), month, Math.min(co.getUTCDate(), lastDay), co.getUTCHours(), co.getUTCMinutes()) + OFFSET_MS).toISOString();
  });
}
