import type { OrderHistoryItem } from '../api/orders';

/**
 * Programa VIP. Regla provisional (decisión de producto pendiente):
 * 1 punto por cada $1.000 en pedidos pagados. Los puntos se calculan
 * desde el historial real; el canje todavía no existe en el backend.
 */
export const POINTS_PER_COP = 1000;
const EARNING_STATUSES = ['pagado', 'enviado', 'en_reparto', 'entregado'];

export type Tier = { id: 'gold' | 'black'; name: string; min: number };

export const TIERS: Tier[] = [
  { id: 'gold', name: 'Insider Gold', min: 0 },
  { id: 'black', name: 'Atelier Black', min: 1000 },
];

export function pointsFromOrders(orders: OrderHistoryItem[]): number {
  return orders
    .filter((o) => EARNING_STATUSES.includes(o.status))
    .reduce((sum, o) => sum + Math.floor(o.total / POINTS_PER_COP), 0);
}

/** Nivel actual, siguiente nivel y progreso (0–1) hacia él. */
export function tierProgress(points: number) {
  const current = [...TIERS].reverse().find((t) => points >= t.min) ?? TIERS[0];
  const next = TIERS.find((t) => t.min > points) ?? null;
  const span = next ? next.min - current.min : 1;
  const progress = next ? Math.min(1, (points - current.min) / span) : 1;
  return { current, next, progress, remaining: next ? next.min - points : 0 };
}
