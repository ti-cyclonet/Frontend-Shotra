/** Reportar y bloquear personas (/safety en Backend_Shotra). */
import { api } from './api';

/** Mismas claves que REPORT_REASONS en el backend. */
export const REPORT_REASONS = [
  { key: 'UNSAFE', label: 'Me sentí en peligro' },
  { key: 'HARASSMENT', label: 'Acoso o mal trato' },
  { key: 'FRAUD', label: 'Estafa o engaño' },
  { key: 'IMPERSONATION', label: 'No es quien dice ser' },
  { key: 'INAPPROPRIATE', label: 'Contenido inapropiado' },
  { key: 'OTHER', label: 'Otro' },
];
export const reportReasonLabel = (key: string) => REPORT_REASONS.find((r) => r.key === key)?.label ?? 'Otro';

export interface BlockedPerson {
  id: string;
  displayName: string;
  avatarUrl: string | null;
  blockedAt: string;
}
export interface BlockStatus {
  blocked: boolean;
  ongoingContract: boolean;
}
export interface PersonReport {
  profileId: string;
  reason: string;
  description: string;
  requestId?: string;
  contractId?: string;
  block?: boolean;
}

export const blockedPeople = () => api.get<BlockedPerson[]>('/safety/blocks');
export const blockStatus = (id: string) => api.get<BlockStatus>(`/safety/blocks/${id}`);
export const blockPerson = (id: string) => api.post<BlockStatus>(`/safety/blocks/${id}`, {});
export const unblockPerson = (id: string) => api.delete(`/safety/blocks/${id}`);
export const reportPerson = (report: PersonReport) => api.post('/safety/reports', report);

/** Ruta de la pantalla «Reportar o bloquear» con su contexto. */
export function safetyPath(id: string, name?: string | null, context: { requestId?: string; contractId?: string } = {}): string {
  const query = Object.entries({ name: name || '', ...context })
    .filter(([, v]) => !!v)
    .map(([k, v]) => `${k}=${encodeURIComponent(v as string)}`)
    .join('&');
  return `/safety/${id}${query ? `?${query}` : ''}`;
}
