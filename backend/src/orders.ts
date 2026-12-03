import { Router, Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { requireAuth } from './auth';
import { findCoupon } from './coupons';

const prisma = new PrismaClient();
const router = Router();

// cash_on_delivery: el cliente paga al recibir; no pasa por Wompi y se confirma desde el panel admin.
const PAYMENT_METHODS = new Set(['transfer', 'pse', 'nequi', 'card', 'cash_on_delivery']);

// Recargo fijo por pago contra entrega (COP). Debe coincidir con COD_SURCHARGE en mobile/src/shop/pricing.ts.
const COD_SURCHARGE = 5000;

// Impuestos nacionales por país — misma tabla que mobile/src/shop/pricing.ts
const COUNTRY_TAXES: Record<string, { name: string; rate: number }> = {
  CO: { name: 'IVA', rate: 0.19 },
  MX: { name: 'IVA', rate: 0.16 },
  AR: { name: 'IVA', rate: 0.21 },
  CL: { name: 'IVA', rate: 0.19 },
  PE: { name: 'IGV', rate: 0.18 },
  EC: { name: 'IVA', rate: 0.15 },
  ES: { name: 'IVA', rate: 0.21 },
  US: { name: 'Sales Tax', rate: 0.07 },
};

const FREE_SHIPPING_FROM = 300000;

// Envío por tramos según el subtotal. Debe coincidir con mobile/src/shop/pricing.ts.
const SHIPPING_TIERS: Array<{ upTo: number; cost: number }> = [
  { upTo: 50000, cost: 3000 },
  { upTo: 150000, cost: 6000 },
  { upTo: FREE_SHIPPING_FROM, cost: 10000 },
];

function shippingFor(subtotal: number): number {
  if (subtotal <= 0 || subtotal >= FREE_SHIPPING_FROM) return 0;
  return SHIPPING_TIERS.find((t) => subtotal < t.upTo)?.cost ?? 0;
}

type ItemInput = { sku?: unknown; quantity?: unknown };

async function nextOrderNumber(): Promise<string> {
  const count = await prisma.order.count();
  // ORD-1001, ORD-1002… con reintento si choca con una orden previa
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    const candidate = `ORD-${1000 + count + attempt}`;
    const exists = await prisma.order.findUnique({ where: { orderNumber: candidate } });
    if (!exists) return candidate;
  }
  return `ORD-${Date.now().toString(36).toUpperCase()}`;
}

/**
 * POST /orders
 *
 * Crea el pedido en estado PENDIENTE validando stock real por variante.
 * Los precios salen de la base de datos (nunca del cliente) y los ítems
 * quedan como snapshot para que el historial no cambie con precios nuevos.
 */
router.post('/', requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = (req as Request & { userId?: string }).userId;
    const buyer = await prisma.user.findUnique({ where: { id: userId } });

    const {
      items,
      paymentMethod,
      country,
      customerEmail,
      phone,
      shippingAddress,
      customerDocType,
      customerDocNumber,
      couponCode,
      companyName,
      companyNit,
    } = req.body as {
      items?: ItemInput[];
      paymentMethod?: unknown;
      country?: unknown;
      customerEmail?: unknown;
      phone?: unknown;
      shippingAddress?: unknown;
      customerDocType?: unknown;
      customerDocNumber?: unknown;
      couponCode?: unknown;
      companyName?: unknown;
      companyNit?: unknown;
    };

    if (!Array.isArray(items) || items.length === 0 || items.length > 50) {
      return res.status(400).json({ error: 'El carrito está vacío o es demasiado grande' });
    }
    if (typeof paymentMethod !== 'string' || !PAYMENT_METHODS.has(paymentMethod)) {
      return res.status(400).json({ error: 'Método de pago inválido' });
    }

    // Documento para la factura electrónica (DIAN)
    const docType = typeof customerDocType === 'string' ? customerDocType.toUpperCase() : '';
    const docNumber = typeof customerDocNumber === 'string' ? customerDocNumber.replace(/[\s.-]/g, '') : '';
    if (!['CC', 'CE', 'NIT', 'PAS'].includes(docType) || !/^[0-9A-Za-z]{5,20}$/.test(docNumber)) {
      return res.status(400).json({ error: 'Escribe un tipo y número de documento válidos para tu factura' });
    }

    // Factura a nombre de empresa (opcional): razón social y NIT van juntos
    const company = typeof companyName === 'string' ? companyName.trim() : '';
    const nit = typeof companyNit === 'string' ? companyNit.replace(/[\s.]/g, '') : '';
    if ((company || nit) && (company.length < 3 || !/^\d{5,15}(-\d)?$/.test(nit))) {
      return res.status(400).json({ error: 'Escribe la razón social y el NIT de la empresa para la factura' });
    }

    const email =
      typeof customerEmail === 'string' && customerEmail.trim() ? customerEmail.trim().toLowerCase() : buyer?.email;
    if (!email) {
      return res.status(400).json({ error: 'Necesitamos un correo para notificarte el pedido' });
    }

    const countryCode = typeof country === 'string' && COUNTRY_TAXES[country] ? country : 'CO';
    const tax = COUNTRY_TAXES[countryCode];

    // Resuelve variantes por SKU: precio y stock salen del servidor
    const skus = items.map((i) => (typeof i.sku === 'string' ? i.sku : ''));
    if (skus.some((s) => !s)) {
      return res.status(400).json({ error: 'Uno de los productos no es válido' });
    }
    const variants = await prisma.productVariant.findMany({ where: { sku: { in: skus } }, include: { product: true } });
    const bySku = new Map(variants.map((v) => [v.sku, v]));

    let subtotal = 0;
    const orderItems: Array<{
      productId: string;
      name: string;
      size: string;
      quantity: number;
      unitPrice: number;
    }> = [];

    for (const item of items) {
      const sku = item.sku as string;
      const quantity = Number(item.quantity);
      const variant = bySku.get(sku);

      if (!variant || !Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
        return res.status(400).json({ error: 'Uno de los productos del carrito no es válido' });
      }
      if (variant.stock < quantity) {
        return res.status(409).json({
          error: `Solo quedan ${variant.stock} unidades de ${variant.product.name} (talla ${variant.size})`,
        });
      }

      // Precio efectivo: si el producto está en oferta, manda el precio de oferta
      const unitPrice = variant.product.discountPrice ?? variant.price;
      subtotal += unitPrice * quantity;
      orderItems.push({
        productId: variant.sku,
        name: variant.product.name, // snapshot
        size: variant.size,
        quantity,
        unitPrice, // precio del servidor (con oferta si aplica)
      });
    }

    // Cupón: el descuento sale del subtotal; IVA y envío se calculan sobre lo que queda
    let coupon: { code: string; discountAmount: number } | null = null;
    if (couponCode !== undefined && couponCode !== null && couponCode !== '') {
      const found = findCoupon(couponCode);
      if (!found) {
        return res.status(400).json({ error: 'Ese código promocional no es válido' });
      }
      coupon = { code: found.code, discountAmount: Math.min(subtotal, found.discountFor(subtotal)) };
    }
    const discountAmount = coupon?.discountAmount ?? 0;
    const base = subtotal - discountAmount;
    const taxAmount = Math.round(base * tax.rate);
    const shippingCost = shippingFor(base);
    const surchargeAmount = paymentMethod === 'cash_on_delivery' ? COD_SURCHARGE : 0;
    const total = base + taxAmount + shippingCost + surchargeAmount;

    try {
      const order = await prisma.$transaction(async (tx) => {
        // Reserva atómica: bloquea las unidades mientras el cliente paga
        for (const item of orderItems) {
          const reservedRows = await tx.$executeRaw`
            UPDATE "ProductVariant"
            SET "reserved" = "reserved" + ${item.quantity}
            WHERE "sku" = ${item.productId}
              AND ("stock" - "reserved") >= ${item.quantity}`;
          if (reservedRows === 0) {
            throw new Error(`reserva_fallida:${item.productId}`);
          }
        }

        return tx.order.create({
          data: {
            orderNumber: await nextOrderNumber(),
            paymentMethod,
            customerEmail: email,
            phone: typeof phone === 'string' && phone.trim() ? phone.trim() : null,
            customerDocType: docType,
            customerDocNumber: docNumber,
            invoiceStatus: 'pending',
            shippingAddress:
              shippingAddress && typeof shippingAddress === 'object' ? shippingAddress : undefined,
            subtotal,
            couponCode: coupon?.code ?? null,
            discountAmount,
            surchargeAmount,
            companyName: company || null,
            companyNit: nit || null,
            shippingCost,
            taxName: `${tax.name} (${Math.round(tax.rate * 100)}%)`,
            taxAmount,
            total,
            userId: userId ?? null,
            items: { create: orderItems },
          },
          include: { items: true },
        });
      });

      // Guarda los datos de pago y envío del usuario para la próxima compra
      if (userId) {
        const savedAddress = shippingAddress && typeof shippingAddress === 'object' ? shippingAddress : null;
        await prisma.user
          .update({
            where: { id: userId },
            data: {
              phone: typeof phone === 'string' && phone.trim() ? phone.trim() : undefined,
              docType,
              docNumber,
              ...(savedAddress ? { addresses: [savedAddress] } : {}),
            },
          })
          .catch((err) => console.error('[orders:save-profile]', err));
      }

      res.status(201).json({
        id: order.id,
        orderNumber: order.orderNumber,
        subtotal,
        discountAmount,
        couponCode: coupon?.code ?? null,
        taxName: order.taxName,
        taxAmount,
        shipping: shippingCost,
        surcharge: surchargeAmount,
        total: order.total,
        status: order.status,
      });
    } catch (txErr) {
      if (txErr instanceof Error && txErr.message.startsWith('reserva_fallida')) {
        const sku = txErr.message.split(':')[1];
        const variant = bySku.get(sku);
        const available = variant ? variant.stock - variant.reserved : 0;
        return res.status(409).json({
          error: `Quedan ${Math.max(0, available)} unidades disponibles de ${variant?.product.name ?? 'el producto'} (talla ${variant?.size ?? '?'})`,
        });
      }
      throw txErr;
    }
  } catch (err) {
    console.error('[orders:create]', err);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

/** GET /orders — historial de pedidos del usuario */
router.get('/', requireAuth, async (req: Request, res: Response) => {
  const userId = (req as Request & { userId?: string }).userId;
  const orders = await prisma.order.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    include: { items: true },
  });
  res.json({ orders });
});

export default router;
