import fs from 'fs';
import path from 'path';
import { Router, Request, Response } from 'express';
import { PrismaClient, Prisma } from '@prisma/client';
import { requireAuth } from './auth';
import { requireAdmin } from './admin';
import { publicRefFor } from './productRef';

/**
 * Gestión del panel admin (web móvil en /admin-panel).
 * Todas las rutas exigen sesión y correo en ADMIN_EMAILS.
 * El precio y el stock viven en cada variante (talla/color), así que
 * "precio por producto" se administra por variante.
 */
const prisma = new PrismaClient();
const router = Router();

const PRODUCTS_DIR = path.join(__dirname, '..', 'uploads', 'products');
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

router.use(requireAuth, requireAdmin);

function slugify(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Guarda una imagen enviada como data URL y devuelve su ruta pública. */
function saveImage(dataUrl: string, base: string): string {
  const match = /^data:image\/(jpeg|jpg|png|webp);base64,(.+)$/.exec(dataUrl);
  if (!match) throw new Error('IMAGEN_INVALIDA');
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length > MAX_IMAGE_BYTES) throw new Error('IMAGEN_MUY_GRANDE');
  const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
  fs.mkdirSync(PRODUCTS_DIR, { recursive: true });
  const fileName = `${base}-${Date.now()}.${ext}`;
  fs.writeFileSync(path.join(PRODUCTS_DIR, fileName), buffer);
  return `/uploads/products/${fileName}`;
}

/** Responde el error de forma clara para la pantalla del admin. */
function sendError(res: Response, err: unknown, label: string) {
  const message = err instanceof Error ? err.message : '';
  if (message === 'IMAGEN_INVALIDA') {
    return res.status(400).json({ error: 'La imagen debe ser JPG, PNG o WEBP' });
  }
  if (message === 'IMAGEN_MUY_GRANDE') {
    return res.status(400).json({ error: 'La imagen supera 5 MB' });
  }
  console.error(`[admin:${label}]`, err);
  return res.status(500).json({ error: 'Error interno del servidor' });
}

function positiveInt(value: unknown): number | null {
  const n = Math.round(Number(value));
  return Number.isFinite(n) && n > 0 ? n : null;
}

function nonNegativeInt(value: unknown): number | null {
  const n = Math.round(Number(value));
  return Number.isFinite(n) && n >= 0 ? n : null;
}

// ---------- Resumen ----------

/** GET /admin/summary — ventas, pedidos por estado y ventas por día (30 días). */
router.get('/summary', async (_req: Request, res: Response) => {
  try {
    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const orders = await prisma.order.findMany({
      where: { createdAt: { gte: since } },
      select: { status: true, total: true, createdAt: true },
    });
    const soldStatuses = ['pagado', 'enviado', 'entregado'];
    const sales = orders.filter((o) => soldStatuses.includes(o.status));
    const salesByDay: Record<string, number> = {};
    for (const o of sales) {
      const day = o.createdAt.toISOString().slice(0, 10);
      salesByDay[day] = (salesByDay[day] ?? 0) + o.total;
    }
    const ordersByStatus: Record<string, number> = {};
    for (const o of orders) {
      ordersByStatus[o.status] = (ordersByStatus[o.status] ?? 0) + 1;
    }
    const stock = await prisma.productVariant.aggregate({ _sum: { stock: true } });
    const today = new Date().toISOString().slice(0, 10);
    res.json({
      salesTotal: sales.reduce((sum, o) => sum + o.total, 0),
      salesToday: salesByDay[today] ?? 0,
      salesByDay,
      ordersByStatus,
      unitsInStock: stock._sum.stock ?? 0,
    });
  } catch (err) {
    sendError(res, err, 'summary');
  }
});

// ---------- Productos ----------

/** GET /admin/products — todos los productos con sus variantes (precio y stock). */
router.get('/products', async (_req: Request, res: Response) => {
  try {
    const products = await prisma.product.findMany({
      orderBy: { createdAt: 'desc' },
      include: { variants: { orderBy: [{ size: 'asc' }, { color: 'asc' }] }, categoryRef: true },
    });
    res.json({ products });
  } catch (err) {
    sendError(res, err, 'products:list');
  }
});

type VariantInput = { size?: unknown; color?: unknown; price?: unknown; stock?: unknown };

function parseVariant(v: VariantInput) {
  const size = typeof v.size === 'string' ? v.size.trim() : '';
  const color = typeof v.color === 'string' && v.color.trim() ? v.color.trim() : 'Única';
  const price = positiveInt(v.price);
  const stock = nonNegativeInt(v.stock ?? 0);
  if (!size || price === null || stock === null) return null;
  return { size, color, price, stock };
}

/**
 * POST /admin/products — crea producto con imagen opcional y variantes.
 * Body: { name, categoryId?, audience?, discountPrice?, image?, variants: [{size,color?,price,stock}] }
 */
router.post('/products', async (req: Request, res: Response) => {
  try {
    const body = req.body as {
      name?: unknown;
      categoryId?: unknown;
      audience?: unknown;
      discountPrice?: unknown;
      image?: unknown;
      variants?: unknown;
    };
    if (typeof body.name !== 'string' || body.name.trim().length < 2) {
      return res.status(400).json({ error: 'Escribe el nombre del producto' });
    }
    if (!Array.isArray(body.variants) || body.variants.length === 0) {
      return res.status(400).json({ error: 'Agrega al menos una talla con precio' });
    }
    const parsed = (body.variants as VariantInput[]).map(parseVariant);
    const variants = parsed.filter((v): v is NonNullable<typeof v> => v !== null);
    if (variants.length !== parsed.length) {
      return res.status(400).json({ error: 'Cada talla necesita nombre, precio mayor a 0 y stock válido' });
    }

    const baseSlug = slugify(body.name) || 'producto';
    let slug = baseSlug;
    for (let n = 2; await prisma.product.findUnique({ where: { slug } }); n++) {
      slug = `${baseSlug}-${n}`;
    }
    const image = typeof body.image === 'string' && body.image ? saveImage(body.image, slug) : null;

    const product = await prisma.product.create({
      data: {
        slug,
        publicRef: publicRefFor(slug),
        name: body.name.trim(),
        categoryId: typeof body.categoryId === 'number' ? body.categoryId : null,
        audience: typeof body.audience === 'string' ? body.audience : 'unisex',
        discountPrice: positiveInt(body.discountPrice),
        image,
        variants: {
          create: variants.map((v) => ({
            sku: `${slug}--${slugify(v.size)}--${slugify(v.color)}`,
            size: v.size,
            color: v.color,
            price: v.price!,
            stock: v.stock!,
          })),
        },
      },
      include: { variants: true },
    });
    res.status(201).json({ product });
  } catch (err) {
    sendError(res, err, 'products:create');
  }
});

/** PATCH /admin/products/:id — nombre, categoría, público, precio de oferta e imagen. */
router.patch('/products/:id', async (req: Request, res: Response) => {
  try {
    const product = await prisma.product.findUnique({ where: { id: req.params.id } });
    if (!product) return res.status(404).json({ error: 'Producto no encontrado' });

    const body = req.body as Record<string, unknown>;
    const data: Prisma.ProductUncheckedUpdateInput = {};
    if (typeof body.name === 'string' && body.name.trim().length >= 2) data.name = body.name.trim();
    if (body.categoryId === null || typeof body.categoryId === 'number') data.categoryId = body.categoryId;
    if (typeof body.audience === 'string') data.audience = body.audience;
    if (body.discountPrice === null) data.discountPrice = null;
    else if (body.discountPrice !== undefined) data.discountPrice = positiveInt(body.discountPrice);
    if (typeof body.image === 'string' && body.image) data.image = saveImage(body.image, product.slug);

    const updated = await prisma.product.update({
      where: { id: product.id },
      data,
      include: { variants: true },
    });
    res.json({ product: updated });
  } catch (err) {
    sendError(res, err, 'products:update');
  }
});

/**
 * DELETE /admin/products/:id — borra el producto y sus tallas.
 * Solo si ningún pedido los usa: los pedidos guardan el SKU, y borrarlos
 * rompería el historial. Si ya tiene ventas, se debe dejar sin stock.
 */
router.delete('/products/:id', async (req: Request, res: Response) => {
  try {
    const product = await prisma.product.findUnique({
      where: { id: req.params.id },
      include: { variants: { select: { id: true, sku: true } } },
    });
    if (!product) return res.status(404).json({ error: 'Producto no encontrado' });
    const skus = product.variants.map((v) => v.sku);
    const used = await prisma.orderItem.count({ where: { productId: { in: skus } } });
    if (used > 0) {
      return res.status(409).json({
        error: 'Este producto ya tiene pedidos. Para no perder el historial, déjalo sin stock en vez de borrarlo.',
      });
    }
    await prisma.product.delete({ where: { id: product.id } });
    res.json({ ok: true });
  } catch (err) {
    sendError(res, err, 'products:delete');
  }
});

/** POST /admin/products/:id/variants — agrega una talla/color a un producto existente. */
router.post('/products/:id/variants', async (req: Request, res: Response) => {
  try {
    const product = await prisma.product.findUnique({ where: { id: req.params.id } });
    if (!product) return res.status(404).json({ error: 'Producto no encontrado' });
    const variant = parseVariant(req.body as VariantInput);
    if (!variant) {
      return res.status(400).json({ error: 'Talla, precio mayor a 0 y stock válido son obligatorios' });
    }
    const created = await prisma.productVariant.create({
      data: {
        sku: `${product.slug}--${slugify(variant.size)}--${slugify(variant.color)}`,
        productId: product.id,
        size: variant.size,
        color: variant.color,
        price: variant.price,
        stock: variant.stock,
      },
    });
    res.status(201).json({ variant: created });
  } catch (err) {
    sendError(res, err, 'variants:create');
  }
});

/** PATCH /admin/variants/:id — precio y stock de una talla/color. */
router.patch('/variants/:id', async (req: Request, res: Response) => {
  try {
    const variant = await prisma.productVariant.findUnique({ where: { id: req.params.id } });
    if (!variant) return res.status(404).json({ error: 'Variante no encontrada' });
    const body = req.body as { price?: unknown; stock?: unknown };
    const data: Prisma.ProductVariantUncheckedUpdateInput = {};
    if (body.price !== undefined) {
      const price = positiveInt(body.price);
      if (price === null) return res.status(400).json({ error: 'El precio debe ser mayor a 0' });
      data.price = price;
    }
    if (body.stock !== undefined) {
      const stock = nonNegativeInt(body.stock);
      if (stock === null) return res.status(400).json({ error: 'El stock no puede ser negativo' });
      data.stock = stock;
    }
    const updated = await prisma.productVariant.update({ where: { id: variant.id }, data });
    res.json({ variant: updated });
  } catch (err) {
    sendError(res, err, 'variants:update');
  }
});

// ---------- Categorías ----------

/** GET /admin/categories — todas las categorías con cantidad de productos. */
router.get('/categories', async (_req: Request, res: Response) => {
  try {
    const categories = await prisma.category.findMany({
      orderBy: [{ displayOrder: 'asc' }, { name: 'asc' }],
      include: { _count: { select: { products: true } } },
    });
    res.json({ categories });
  } catch (err) {
    sendError(res, err, 'categories:list');
  }
});

/** POST /admin/categories — crea una categoría (prenda o colección). */
router.post('/categories', async (req: Request, res: Response) => {
  try {
    const body = req.body as { name?: unknown; type?: unknown; displayOrder?: unknown };
    if (typeof body.name !== 'string' || body.name.trim().length < 2) {
      return res.status(400).json({ error: 'Escribe el nombre de la categoría' });
    }
    const type = body.type === 'coleccion' ? 'coleccion' : 'prenda';
    const baseSlug = slugify(body.name) || 'categoria';
    let slug = baseSlug;
    for (let n = 2; await prisma.category.findUnique({ where: { slug } }); n++) {
      slug = `${baseSlug}-${n}`;
    }
    const category = await prisma.category.create({
      data: {
        slug,
        name: body.name.trim(),
        type,
        displayOrder: nonNegativeInt(body.displayOrder ?? 0) ?? 0,
      },
    });
    res.status(201).json({ category });
  } catch (err) {
    sendError(res, err, 'categories:create');
  }
});

/** PATCH /admin/categories/:id — nombre, orden, tipo o activa/inactiva. */
router.patch('/categories/:id', async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    const category = Number.isInteger(id) ? await prisma.category.findUnique({ where: { id } }) : null;
    if (!category) return res.status(404).json({ error: 'Categoría no encontrada' });
    const body = req.body as { name?: unknown; type?: unknown; displayOrder?: unknown; isActive?: unknown };
    const data: Prisma.CategoryUncheckedUpdateInput = {};
    if (typeof body.name === 'string' && body.name.trim().length >= 2) data.name = body.name.trim();
    if (body.type === 'prenda' || body.type === 'coleccion') data.type = body.type;
    if (body.displayOrder !== undefined) data.displayOrder = nonNegativeInt(body.displayOrder) ?? 0;
    if (typeof body.isActive === 'boolean') data.isActive = body.isActive;
    const updated = await prisma.category.update({ where: { id }, data });
    res.json({ category: updated });
  } catch (err) {
    sendError(res, err, 'categories:update');
  }
});

// ---------- Pedidos ----------

/** PATCH /admin/orders/:orderNumber/eta — fecha estimada de entrega que ve el cliente. */
router.patch('/orders/:orderNumber/eta', async (req: Request, res: Response) => {
  try {
    const { estimatedDeliveryAt } = req.body as { estimatedDeliveryAt?: unknown };
    let date: Date | null = null;
    if (estimatedDeliveryAt !== null) {
      if (typeof estimatedDeliveryAt !== 'string' || Number.isNaN(Date.parse(estimatedDeliveryAt))) {
        return res.status(400).json({ error: 'La fecha estimada no es válida' });
      }
      date = new Date(estimatedDeliveryAt);
    }
    const order = await prisma.order.findUnique({ where: { orderNumber: req.params.orderNumber } });
    if (!order) return res.status(404).json({ error: 'Pedido no encontrado' });
    const updated = await prisma.order.update({
      where: { id: order.id },
      data: { estimatedDeliveryAt: date },
    });
    res.json({ order: updated });
  } catch (err) {
    sendError(res, err, 'orders:eta');
  }
});

/** PATCH /admin/orders/:orderNumber/deliver — marca el pedido como entregado. */
router.patch('/orders/:orderNumber/deliver', async (req: Request, res: Response) => {
  try {
    const order = await prisma.order.findUnique({ where: { orderNumber: req.params.orderNumber } });
    if (!order) return res.status(404).json({ error: 'Pedido no encontrado' });
    if (order.status !== 'enviado') {
      return res.status(409).json({ error: 'Solo se pueden marcar entregados los pedidos enviados' });
    }
    const updated = await prisma.order.update({
      where: { id: order.id },
      data: { status: 'entregado' },
    });
    res.json({ order: updated });
  } catch (err) {
    sendError(res, err, 'orders:deliver');
  }
});

// ---------- Usuarios ----------

/** GET /admin/users — clientes registrados con cantidad de pedidos (sin contraseñas). */
router.get('/users', async (_req: Request, res: Response) => {
  try {
    const users = await prisma.user.findMany({
      orderBy: { createdAt: 'desc' },
      take: 200,
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        createdAt: true,
        _count: { select: { orders: true } },
      },
    });
    res.json({ users });
  } catch (err) {
    sendError(res, err, 'users:list');
  }
});

export default router;
