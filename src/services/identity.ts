/** Verificación de identidad del ofertante (/identity en Backend_Shotra). */
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';
import { api } from './api';

export type PhotoKind = 'FRONT' | 'BACK' | 'SELFIE';
export const PHOTO_STEPS: { kind: PhotoKind; label: string; hint: string }[] = [
  { kind: 'FRONT', label: 'Frente del documento', hint: 'Completo, sin reflejos y que se pueda leer' },
  { kind: 'BACK', label: 'Respaldo del documento', hint: 'El mismo documento, por detrás' },
  { kind: 'SELFIE', label: 'Selfie', hint: 'Tu cara de frente, sin gorra ni gafas oscuras' },
];

export interface IdentityState {
  enabled: boolean;
  isProvider: boolean;
  verifiedAt: string | null;
  status: 'DRAFT' | 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED' | 'EXPIRED' | 'REVOKED' | null;
  fullName: string | null;
  submittedAt: string | null;
  reason: string | null;
  photos: PhotoKind[];
}

export const myIdentity = () => api.get<IdentityState>('/identity');
export const startIdentity = (consentVersion: string) => api.post<IdentityState>('/identity/start', { consentVersion });
export const submitIdentity = (fullName: string) => api.post<IdentityState>('/identity/submit', { fullName });
export const withdrawIdentity = () => api.delete<IdentityState>('/identity');

/** Reduce la foto a 1600 px en JPG antes de subirla (en la web la cámara entrega el archivo original). */
async function shrink(uri: string): Promise<string> {
  const img = new (window as any).Image() as HTMLImageElement;
  await new Promise((ok, fail) => {
    img.onload = ok;
    img.onerror = () => fail(new Error('No se pudo leer la foto. Usa una JPG o PNG.'));
    img.src = uri;
  });
  const scale = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.naturalWidth * scale);
  canvas.height = Math.round(img.naturalHeight * scale);
  canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.85);
}

/** Toma (celular) o elige (web) la foto y la sube. Devuelve null si la persona canceló. */
export async function capturePhoto(kind: PhotoKind, onUploading: () => void): Promise<IdentityState | null> {
  const options: ImagePicker.ImagePickerOptions = {
    mediaTypes: ImagePicker.MediaTypeOptions.Images,
    quality: 0.6,
    cameraType: kind === 'SELFIE' ? ImagePicker.CameraType.front : ImagePicker.CameraType.back,
  };
  if (Platform.OS !== 'web') {
    const { granted } = await ImagePicker.requestCameraPermissionsAsync();
    if (!granted) throw new Error('Activa el permiso de cámara en los ajustes del celular.');
  }
  const result = Platform.OS === 'web' ? await ImagePicker.launchImageLibraryAsync(options) : await ImagePicker.launchCameraAsync(options);
  const asset = result.canceled ? null : result.assets?.[0];
  if (!asset) return null;
  onUploading();
  const uri = Platform.OS === 'web' ? await shrink(asset.uri) : asset.uri;
  return api.upload<IdentityState>(`/identity/photos/${kind}`, { uri, name: `${kind.toLowerCase()}.jpg`, type: 'image/jpeg' });
}
