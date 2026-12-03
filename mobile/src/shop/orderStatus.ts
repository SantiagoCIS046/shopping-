import type { Product } from '../data/products';
import { products } from '../data/products';
import type { OrderHistoryItem } from '../api/orders';
import { colors } from './tokens';

export type OrderStatusMeta = { label: string; color: string };

/** Etiqueta y color semántico de cada estado de pedido. */
export const ORDER_STATUS: Record<string, OrderStatusMeta> = {
  pendiente_pago: { label: 'Pendiente de pago', color: '#E8B45A' },
  pagado: { label: 'Pagado', color: colors.accent },
  enviado: { label: 'Enviado', color: colors.info },
  en_reparto: { label: 'En reparto', color: colors.info },
  entregado: { label: 'Entregado', color: colors.success },
  cancelado: { label: 'Cancelado', color: colors.danger },
  devuelto: { label: 'Devuelto', color: colors.danger },
};

export const IN_PROGRESS_STATUSES = ['pendiente_pago', 'pagado', 'enviado', 'en_reparto'];
export const CLOSED_STATUSES = ['cancelado', 'devuelto'];

export function statusMeta(status: string): OrderStatusMeta {
  return ORDER_STATUS[status] ?? { label: status, color: colors.textSecondary };
}

/** Índice de la última etapa alcanzada en la línea de tiempo (0 = Confirmado … 4 = Entregado). */
export const STAGE_REACHED: Record<string, number> = {
  pagado: 0,
  enviado: 2,
  en_reparto: 3,
  entregado: 4,
};

const PAYMENT_LABEL: Record<string, string> = {
  card: 'Tarjeta',
  tarjeta: 'Tarjeta',
  pse: 'PSE',
  nequi: 'Nequi',
  transfer: 'Transferencia',
  transferencia: 'Transferencia',
  cash_on_delivery: 'Contra entrega',
};

export function paymentLabel(method: string): string {
  return PAYMENT_LABEL[method.toLowerCase()] ?? method;
}

/** El sku es "slug--talla": el slug identifica al producto. */
export function slugOf(productId: string): string {
  return productId.split('--')[0];
}

/**
 * Producto para ProductImage. Usa el catálogo local si conoce el slug;
 * si no, devuelve un producto mínimo y ProductImage muestra su respaldo visual.
 */
export function productFromItem(item: OrderHistoryItem['items'][number]): Product {
  const slug = slugOf(item.productId);
  const known = products.find((p) => p.id === slug);
  return (
    known ?? {
      id: slug,
      name: item.name ?? slug,
      category: '',
      price: item.unitPrice,
      sizes: [item.size],
      image: null,
    }
  );
}

/** Ítems del pedido con su nombre legible. */
export function itemName(item: OrderHistoryItem['items'][number]): string {
  return item.name ?? slugOf(item.productId);
}

export function itemCount(order: OrderHistoryItem): number {
  return order.items.reduce((sum, i) => sum + i.quantity, 0);
}

export const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('es-CO', { day: '2-digit', month: 'short', year: 'numeric' });
