import { api } from './client';

/** Ítem del carrito identificado por la variante (talla) del producto. */
export type OrderItemInput = {
  sku: string; // "jean-recto--32"
  quantity: number;
};

export type DocType = 'CC' | 'CE' | 'NIT' | 'PAS';

export type ShippingAddress = {
  city: string;
  address: string;
  neighborhood: string;
};

export type CreatedOrder = {
  id: string;
  orderNumber: string;
  subtotal: number;
  couponCode: string | null;
  discountAmount: number;
  taxName: string;
  taxAmount: number;
  shipping: number;
  total: number;
  status: string;
};

export type OrderHistoryItem = {
  id: string;
  orderNumber: string;
  status: string;
  paymentMethod: string;
  paymentReference: string | null;
  carrier: string | null;
  trackingNumber: string | null;
  customerEmail: string | null;
  phone: string | null;
  shippingAddress: ShippingAddress | null;
  subtotal: number;
  couponCode: string | null;
  discountAmount: number;
  shippingCost: number;
  taxName: string;
  taxAmount: number;
  total: number;
  invoiceNumber: string | null;
  invoiceStatus: string | null;
  createdAt: string;
  items: Array<{
    id: string;
    productId: string; // sku: "slug--talla"
    name: string | null; // snapshot del nombre
    size: string;
    quantity: number;
    unitPrice: number;
  }>;
};

/** Crea el pedido: los precios y el stock los valida el backend. */
export function createOrder(input: {
  items: OrderItemInput[];
  paymentMethod: string;
  country: string;
  customerEmail: string;
  phone: string;
  shippingAddress: ShippingAddress;
  customerDocType: DocType;
  customerDocNumber: string;
  /** Código promocional (MODA15, BIENVENIDO…). El servidor valida y calcula el descuento. */
  couponCode?: string;
  /** Factura a nombre de empresa (opcional): razón social y NIT. */
  companyName?: string;
  companyNit?: string;
}) {
  return api<CreatedOrder>('/orders', {
    method: 'POST',
    body: input,
  });
}

/** Historial de pedidos del usuario. */
export function listOrders() {
  return api<{ orders: OrderHistoryItem[] }>('/orders');
}
