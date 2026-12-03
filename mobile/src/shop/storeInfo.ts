/**
 * Datos del local físico que se muestran en el pie de la tienda.
 *
 * PENDIENTE DE CONFIRMAR: la dirección exacta, los horarios, el número de
 * WhatsApp y los enlaces de redes son marcadores. Reemplázalos con los datos
 * reales antes de publicar.
 */
export const STORE = {
  name: 'SHOPPING',
  city: 'San Gil, Santander',
  address: 'Dirección exacta por confirmar',
  // Horario por día: 0 = domingo … 6 = sábado. Formato 24 h.
  hours: {
    weekdays: { open: 9, close: 19 },
    saturday: { open: 9, close: 19 },
    sunday: null as null | { open: number; close: number },
  },
  // Solo dígitos, con indicativo de país. Marcador: reemplazar.
  whatsappNumber: '573000000000',
  mapsQuery: 'San Gil, Santander, Colombia',
  social: {
    instagram: 'https://instagram.com/',
    tiktok: 'https://tiktok.com/',
    facebook: 'https://facebook.com/',
  },
} as const;

/** Estado del local en este momento según el horario configurado. */
export function storeOpenNow(now: Date = new Date()): boolean {
  const day = now.getDay();
  const hour = now.getHours() + now.getMinutes() / 60;
  const slot = day === 0 ? STORE.hours.sunday : day === 6 ? STORE.hours.saturday : STORE.hours.weekdays;
  return slot !== null && hour >= slot.open && hour < slot.close;
}

export function formatHour(h: number): string {
  const suffix = h >= 12 ? 'p. m.' : 'a. m.';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:00 ${suffix}`;
}
