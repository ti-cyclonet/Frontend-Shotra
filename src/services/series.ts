import { api } from './api';
import { alertDialog, confirmDialog } from './dialog';
import type { Frequency } from '../utils/serviceDate';

export interface SeriesDate {
  requestId: string;
  contractId: string | null;
  scheduledAt: string;
  state: 'CONFIRMED' | 'WAITING' | 'OPEN';
  answerBy: string | null;
}

export interface Series {
  id: string;
  role: 'requester' | 'provider';
  other: { id: string; displayName: string; avatarUrl?: string | null };
  title: string;
  category: { name: string; icon?: string | null };
  frequency: Frequency;
  price: number;
  status: 'ACTIVE' | 'PAUSED';
  nextAt: string;
  asksAt: string;
  dates: SeriesDate[];
}

export const seriesApi = {
  list: () => api.get<Series[]>('/series'),
  create: (body: { contractId: string; frequency: Frequency; firstAt: string; price: number }) => api.post<Series>('/series', body),
  change: (id: string, action: 'pause' | 'resume' | 'end' | 'skip', body: object = {}) => api.patch<any>(`/series/${id}/${action}`, body),
};

/** El ofertante confirma una fecha. Devuelve el id del contrato, o null si no se confirmó. */
export async function confirmSeriesDate(requestId: string, when: string, price: number): Promise<string | null> {
  const ok = await confirmDialog('Confirmar servicio', `Te comprometes a ir el ${when} por $${price.toLocaleString()}. El contrato queda firmado por los dos.`, 'Confirmar', 'Volver', 'info');
  if (!ok) return null;
  try {
    const res = await api.post<{ contractId: string }>(`/series/confirm/${requestId}`, {});
    return res.contractId;
  } catch (e: any) {
    await alertDialog('No se pudo confirmar', e?.message || 'Intenta de nuevo.', 'danger');
    return null;
  }
}
