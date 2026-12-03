/**
 * Códigos promocionales. La validación es local: el backend todavía no
 * aplica descuentos al crear el pedido (ver CartScreen).
 */
export type Coupon = {
  code: string;
  label: string;
  discount: (subtotal: number) => number;
};

export const COUPONS: Record<string, Coupon> = {
  MODA15: {
    code: 'MODA15',
    label: '15% de descuento',
    discount: (subtotal) => Math.round(subtotal * 0.15),
  },
  BIENVENIDO: {
    code: 'BIENVENIDO',
    label: '$15.000 de descuento',
    discount: (subtotal) => Math.min(15000, subtotal),
  },
};

export function findCoupon(input: string): Coupon | null {
  return COUPONS[input.trim().toUpperCase()] ?? null;
}
