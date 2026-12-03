/**
 * Códigos promocionales. Misma tabla que mobile/src/shop/coupons.ts: el
 * cálculo del descuento vive aquí porque el servidor es quien cobra.
 */
export type Coupon = {
  code: string;
  label: string;
  discountFor: (subtotal: number) => number;
};

export const COUPONS: Record<string, Coupon> = {
  MODA15: {
    code: 'MODA15',
    label: '15% de descuento',
    discountFor: (subtotal) => Math.round(subtotal * 0.15),
  },
  BIENVENIDO: {
    code: 'BIENVENIDO',
    label: '$15.000 de descuento',
    discountFor: (subtotal) => Math.min(15000, subtotal),
  },
};

export function findCoupon(input: unknown): Coupon | null {
  if (typeof input !== 'string') return null;
  return COUPONS[input.trim().toUpperCase()] ?? null;
}
