import * as SecureStore from 'expo-secure-store';

/**
 * Preferencias del perfil guardadas en el dispositivo. Todavía no se
 * sincronizan con el backend (ver ProfileScreen).
 */
export type Fit = 'Slim' | 'Regular' | 'Oversize';

export type Measurements = {
  heightCm: string;
  weightKg: string;
  fit: Fit;
  top: string; // S, M, L, XL…
  bottom: string; // 28–36
  shoe: string; // 36–46
};

export type NotificationPrefs = {
  orders: boolean;
  offers: boolean;
  news: boolean;
};

const MEASURE_KEY = 'profile.measurements.v1';
const NOTIF_KEY = 'profile.notifications.v1';

export const DEFAULT_MEASUREMENTS: Measurements = {
  heightCm: '',
  weightKg: '',
  fit: 'Regular',
  top: 'M',
  bottom: '32',
  shoe: '42',
};

export const DEFAULT_NOTIFICATIONS: NotificationPrefs = { orders: true, offers: true, news: false };

async function read<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = await SecureStore.getItemAsync(key);
    return raw ? { ...fallback, ...(JSON.parse(raw) as T) } : fallback;
  } catch {
    return fallback;
  }
}

export const loadMeasurements = () => read<Measurements>(MEASURE_KEY, DEFAULT_MEASUREMENTS);
export const saveMeasurements = (m: Measurements) =>
  SecureStore.setItemAsync(MEASURE_KEY, JSON.stringify(m));

export const loadNotifications = () => read<NotificationPrefs>(NOTIF_KEY, DEFAULT_NOTIFICATIONS);
export const saveNotifications = (p: NotificationPrefs) =>
  SecureStore.setItemAsync(NOTIF_KEY, JSON.stringify(p));
