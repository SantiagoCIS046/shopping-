import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { AuthBackdrop } from '../components/AuthBackdrop';
import { GlassCard } from '../components/GlassCard';
import { GlassToast } from '../components/GlassToast';
import { OrderDetailSheet, OrderPanel } from '../components/OrderDetailSheet';
import { PrimaryButton } from '../components/PrimaryButton';
import { ProductImage } from '../components/ProductImage';
import { listOrders, OrderHistoryItem } from '../api/orders';
import { getPaymentLink } from '../api/payments';
import { useCart } from '../context/CartContext';
import { formatCOP } from '../data/products';
import {
  CLOSED_STATUSES,
  formatDate,
  IN_PROGRESS_STATUSES,
  itemCount,
  itemName,
  productFromItem,
  slugOf,
  statusMeta,
} from '../shop/orderStatus';
import { colors, fonts, radius, spacing, tabBarSpacing } from '../shop/tokens';

type FilterKey = 'todos' | 'curso' | 'entregados' | 'cerrados';
type Panel = OrderPanel;
type Toast = { message: string; tone: 'success' | 'error'; cart: boolean };

const FILTERS: Array<{ key: FilterKey; label: string; match: (o: OrderHistoryItem) => boolean }> = [
  { key: 'todos', label: 'Todos', match: () => true },
  { key: 'curso', label: 'En curso', match: (o) => IN_PROGRESS_STATUSES.includes(o.status) },
  { key: 'entregados', label: 'Entregados', match: (o) => o.status === 'entregado' },
  { key: 'cerrados', label: 'Devueltos / Cancelados', match: (o) => CLOSED_STATUSES.includes(o.status) },
];

const MAX_THUMBS = 3;

/**
 * Mis pedidos: historial con búsqueda, filtros por estado, accesos rápidos
 * según el estado del pedido y compra de nuevo al carrito real.
 */
export function OrdersScreen({
  onBack,
  onOpenCart,
  onOpenShop,
}: {
  onBack: () => void;
  onOpenCart: () => void;
  onOpenShop: () => void;
}) {
  const { add, count: cartCount } = useCart();

  const [orders, setOrders] = useState<OrderHistoryItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FilterKey>('todos');

  const [payingId, setPayingId] = useState<string | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const hideToast = useCallback(() => setToast(null), []);

  const [sheetOrder, setSheetOrder] = useState<OrderHistoryItem | null>(null);
  const [sheetPanel, setSheetPanel] = useState<Panel>('detail');
  const [sheetOpen, setSheetOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await listOrders();
      setOrders(data.orders);
      setFailed(false);
    } catch {
      setFailed(true);
      setOrders((prev) => prev ?? []);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  // Búsqueda por número de pedido o por nombre de cualquier prenda
  const term = query.trim().replace(/^#/, '').toLowerCase();
  const searched = useMemo(() => {
    const all = orders ?? [];
    if (!term) return all;
    return all.filter(
      (o) =>
        o.orderNumber.toLowerCase().includes(term) ||
        o.items.some((i) => itemName(i).toLowerCase().includes(term)),
    );
  }, [orders, term]);

  // Conteo dinámico por pestaña, sobre lo que coincide con la búsqueda
  const counts = useMemo(
    () => Object.fromEntries(FILTERS.map((f) => [f.key, searched.filter(f.match).length])) as Record<FilterKey, number>,
    [searched],
  );

  const current = FILTERS.find((f) => f.key === filter) ?? FILTERS[0];
  const visible = searched.filter(current.match);
  const total = orders?.length ?? 0;

  const resetView = () => {
    setFilter('todos');
    setQuery('');
    setSearchOpen(false);
  };

  const openSheet = (order: OrderHistoryItem, panel: Panel = 'detail') => {
    setSheetOrder(order);
    setSheetPanel(panel);
    setSheetOpen(true);
  };

  const buyAgain = (order: OrderHistoryItem) => {
    order.items.forEach((item) => {
      for (let n = 0; n < item.quantity; n += 1) {
        add({
          productId: slugOf(item.productId),
          name: itemName(item),
          price: item.unitPrice,
          size: item.size,
        });
      }
    });
    const pieces = itemCount(order);
    setToast({
      message: `${pieces} ${pieces === 1 ? 'prenda agregada' : 'prendas agregadas'} a tu bolsa`,
      tone: 'success',
      cart: true,
    });
  };

  const payOrder = async (order: OrderHistoryItem) => {
    setPayingId(order.id);
    try {
      const { url } = await getPaymentLink(order.orderNumber);
      await Linking.openURL(url);
    } catch {
      setToast({ message: 'No pudimos abrir el pago. Intenta de nuevo.', tone: 'error', cart: false });
    } finally {
      setPayingId(null);
    }
  };

  return (
    <View style={styles.root}>
      <AuthBackdrop intensity={70} />

      <SafeAreaView style={styles.safe} edges={['top']}>
        {/* Cabecera: volver, título + contador, lupa y bolsa */}
        <View style={styles.header}>
          <Pressable accessibilityRole="button" accessibilityLabel="Volver" onPress={onBack} hitSlop={8} style={styles.circleBtn}>
            <Ionicons name="chevron-back" size={20} color="#FFFFFF" />
          </Pressable>

          <View style={styles.titleBlock}>
            <Text style={styles.title}>MIS PEDIDOS</Text>
            {orders ? (
              <Text style={styles.subtitle}>
                {total} {total === 1 ? 'pedido' : 'pedidos'}
              </Text>
            ) : null}
          </View>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={searchOpen ? 'Ocultar búsqueda' : 'Buscar pedidos'}
            onPress={() => setSearchOpen((v) => !v)}
            hitSlop={8}
            style={styles.circleBtn}
          >
            <Ionicons name={searchOpen ? 'close' : 'search-outline'} size={19} color="#FFFFFF" />
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Bolsa de compras, ${cartCount} artículos`}
            onPress={onOpenCart}
            hitSlop={8}
            style={styles.circleBtn}
          >
            <Ionicons name="bag-outline" size={19} color="#FFFFFF" />
            {cartCount > 0 ? (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{cartCount > 99 ? '99+' : cartCount}</Text>
              </View>
            ) : null}
          </Pressable>
        </View>

        {/* Buscador desplegable */}
        {searchOpen ? (
          <View style={styles.searchWrap}>
            <Ionicons name="search-outline" size={18} color={colors.textMuted} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Buscar por #ORD o nombre de prenda"
              placeholderTextColor={colors.textMuted}
              autoCapitalize="characters"
              autoCorrect={false}
              returnKeyType="search"
              style={styles.searchInput}
              autoFocus
            />
            {query.length > 0 ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Limpiar búsqueda" onPress={() => setQuery('')} hitSlop={8}>
                <Ionicons name="close-circle" size={18} color={colors.textMuted} />
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {/* Pestañas de filtro con conteo */}
        {orders ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.tabs}
            style={styles.tabsScroll}
          >
            {FILTERS.map((f) => {
              const active = f.key === filter;
              return (
                <Pressable
                  key={f.key}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  onPress={() => setFilter(f.key)}
                  style={[styles.tab, active && styles.tabActive]}
                >
                  <Text style={[styles.tabText, active && styles.tabTextActive]}>{f.label}</Text>
                  <View style={[styles.tabCount, active && styles.tabCountActive]}>
                    <Text style={[styles.tabCountText, active && styles.tabCountTextActive]}>{counts[f.key]}</Text>
                  </View>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}

        {orders === null ? (
          <ActivityIndicator color={colors.accent} style={styles.loader} />
        ) : (
          <ScrollView
            contentContainerStyle={styles.content}
            showsVerticalScrollIndicator={false}
            refreshControl={
              <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />
            }
          >
            {failed && orders.length === 0 ? (
              <GlassCard>
                <Text style={styles.emptyTitle}>No pudimos cargar tus pedidos</Text>
                <Text style={styles.emptyText}>Revisa tu conexión y desliza hacia abajo para intentar de nuevo.</Text>
              </GlassCard>
            ) : null}

            {!failed && total === 0 ? (
              <GlassCard>
                <View style={styles.emptyIcon}>
                  <Ionicons name="receipt-outline" size={26} color={colors.accent} />
                </View>
                <Text style={styles.emptyTitle}>Aún no tienes pedidos</Text>
                <Text style={styles.emptyText}>Cuando compres algo, aparecerá aquí con su seguimiento.</Text>
                <PrimaryButton title="Explorar tienda" onPress={onOpenShop} />
              </GlassCard>
            ) : null}

            {total > 0 && visible.length === 0 ? (
              <GlassCard>
                <Text style={styles.emptyTitle}>Sin resultados</Text>
                <Text style={styles.emptyText}>
                  {term ? 'Ningún pedido coincide con tu búsqueda.' : 'No hay pedidos en esta categoría.'}
                </Text>
                <PrimaryButton title="Ver todos los pedidos" onPress={resetView} />
              </GlassCard>
            ) : null}

            {visible.map((order) => (
              <OrderCard
                key={order.id}
                order={order}
                paying={payingId === order.id}
                onOpen={(panel) => openSheet(order, panel)}
                onPay={() => payOrder(order)}
                onBuyAgain={() => buyAgain(order)}
              />
            ))}
          </ScrollView>
        )}
      </SafeAreaView>

      <OrderDetailSheet
        order={sheetOrder}
        visible={sheetOpen}
        initialPanel={sheetPanel}
        onClose={() => setSheetOpen(false)}
      />

      <GlassToast
        message={toast?.message ?? null}
        tone={toast?.tone}
        actionLabel={toast?.cart ? 'Ver bolsa' : undefined}
        onAction={() => {
          setToast(null);
          onOpenCart();
        }}
        onHide={hideToast}
      />
    </View>
  );
}

type CardAction = { label: string; icon: React.ComponentProps<typeof Ionicons>['name']; run: () => void; primary?: boolean };

function OrderCard({
  order,
  paying,
  onOpen,
  onPay,
  onBuyAgain,
}: {
  order: OrderHistoryItem;
  paying: boolean;
  onOpen: (panel?: Panel) => void;
  onPay: () => void;
  onBuyAgain: () => void;
}) {
  const meta = statusMeta(order.status);
  const shown = order.items.slice(0, MAX_THUMBS);
  const extra = order.items.length - shown.length;
  const slots = shown.length + (extra > 0 ? 1 : 0);
  const names = order.items.map(itemName);
  const pieces = itemCount(order);

  // Accesos rápidos según el estado del pedido
  const s = order.status;
  const actions: CardAction[] = [];
  if (s === 'pendiente_pago') {
    actions.push({ label: 'Completar pago', icon: 'card-outline', run: onPay, primary: true });
    actions.push({ label: 'Ver detalle', icon: 'document-text-outline', run: () => onOpen() });
  } else if (s === 'pagado' || s === 'enviado' || s === 'en_reparto') {
    actions.push({ label: 'Rastrear', icon: 'navigate-outline', run: () => onOpen(), primary: true });
    actions.push({ label: 'Comprar de nuevo', icon: 'refresh-outline', run: onBuyAgain });
  } else if (s === 'entregado') {
    actions.push({ label: 'Comprar de nuevo', icon: 'refresh-outline', run: onBuyAgain, primary: true });
    actions.push({ label: 'Reseña', icon: 'star-outline', run: () => onOpen('review') });
    actions.push({ label: 'Cambio', icon: 'swap-horizontal-outline', run: () => onOpen('return') });
  } else {
    actions.push({ label: 'Comprar de nuevo', icon: 'refresh-outline', run: onBuyAgain, primary: true });
    actions.push({ label: 'Ver detalle', icon: 'document-text-outline', run: () => onOpen() });
  }

  return (
    <GlassCard>
      <Pressable accessibilityRole="button" accessibilityLabel={`Pedido ${order.orderNumber}`} onPress={() => onOpen()}>
        <View style={styles.cardHead}>
          <View style={styles.cardHeadInfo}>
            <Text style={styles.orderNumber}>#{order.orderNumber}</Text>
            <Text style={styles.orderDate}>{formatDate(order.createdAt)}</Text>
          </View>
          <View style={[styles.statusBadge, { borderColor: meta.color }]}>
            <View style={[styles.statusDot, { backgroundColor: meta.color }]} />
            <Text style={[styles.statusText, { color: meta.color }]}>{meta.label}</Text>
          </View>
        </View>

        <View style={styles.cardBody}>
          {/* Miniaturas apiladas 3:4 */}
          <View style={[styles.stack, { width: (slots - 1) * STEP + THUMB_W }]}>
            {shown.map((item, i) => (
              <View key={item.id} style={[styles.thumb, { left: i * STEP, zIndex: 10 - i }]}>
                <ProductImage product={productFromItem(item)} style={styles.fill} iconSize={18} />
              </View>
            ))}
            {extra > 0 ? (
              <View style={[styles.thumb, styles.moreChip, { left: shown.length * STEP, zIndex: 0 }]}>
                <Text style={styles.moreText}>+{extra}</Text>
              </View>
            ) : null}
          </View>

          <View style={styles.cardInfo}>
            <Text style={styles.piecesText}>
              {pieces} {pieces === 1 ? 'artículo' : 'artículos'}
            </Text>
            <Text style={styles.namesText} numberOfLines={2}>
              {names.slice(0, 2).join(' · ')}
              {names.length > 2 ? ' …' : ''}
            </Text>
          </View>

          <Text style={styles.total}>{formatCOP(order.total)}</Text>
        </View>
      </Pressable>

      <View style={styles.actionsRow}>
        {actions.map((a) => (
          <Pressable
            key={a.label}
            accessibilityRole="button"
            disabled={a.label === 'Completar pago' && paying}
            onPress={a.run}
            style={[styles.actionBtn, a.primary && styles.actionBtnPrimary]}
          >
            {a.label === 'Completar pago' && paying ? (
              <ActivityIndicator size="small" color={colors.accent} />
            ) : (
              <Ionicons name={a.icon} size={15} color={a.primary ? colors.textOnAccent : colors.accent} />
            )}
            <Text style={[styles.actionText, a.primary && styles.actionTextPrimary]}>{a.label}</Text>
          </Pressable>
        ))}
      </View>
    </GlassCard>
  );
}

// Miniatura 3:4 (ancho 54 → alto 72), solapada con un paso de 34 px
const THUMB_W = 54;
const STEP = 34;

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  safe: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  circleBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0F1523',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
  },
  titleBlock: { flex: 1, alignItems: 'center' },
  title: { color: colors.textPrimary, fontFamily: fonts.display, fontSize: 16, letterSpacing: 1.5 },
  subtitle: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
  badge: {
    position: 'absolute',
    top: -3,
    right: -3,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accentButton,
  },
  badgeText: { color: colors.textOnAccent, fontFamily: fonts.bodyBold, fontSize: 9, fontWeight: '700' },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginHorizontal: spacing.lg,
    marginBottom: spacing.sm,
    paddingHorizontal: spacing.md,
    height: 44,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    backgroundColor: colors.glassFillStrong,
  },
  searchInput: {
    flex: 1,
    color: colors.textPrimary,
    fontFamily: fonts.body,
    fontSize: 14,
    paddingVertical: 0,
  },
  tabsScroll: { flexGrow: 0 },
  tabs: { paddingHorizontal: spacing.lg, gap: spacing.sm, paddingBottom: spacing.md },
  tab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingLeft: 14,
    paddingRight: 8,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    backgroundColor: colors.glassFill,
  },
  tabActive: { borderColor: colors.accentBorder, backgroundColor: colors.accentSoft },
  tabText: { color: colors.textSecondary, fontFamily: fonts.bodyMedium, fontSize: 13 },
  tabTextActive: { color: colors.textPrimary, fontFamily: fonts.bodyBold },
  tabCount: {
    minWidth: 20,
    height: 20,
    paddingHorizontal: 6,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  tabCountActive: { backgroundColor: colors.accentButton },
  tabCountText: { color: colors.textSecondary, fontFamily: fonts.bodyBold, fontSize: 11 },
  tabCountTextActive: { color: colors.textOnAccent },
  loader: { marginTop: spacing.xxl },
  content: { paddingHorizontal: spacing.lg, paddingBottom: tabBarSpacing + spacing.xxl, gap: spacing.md },
  emptyIcon: {
    alignSelf: 'center',
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: colors.accentBorder,
    marginBottom: spacing.md,
  },
  emptyTitle: {
    color: colors.textPrimary,
    fontFamily: fonts.display,
    fontSize: 18,
    textAlign: 'center',
    marginBottom: 6,
  },
  emptyText: {
    color: colors.textMuted,
    fontFamily: fonts.body,
    fontSize: 13.5,
    textAlign: 'center',
    marginBottom: spacing.lg,
  },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  cardHeadInfo: { flex: 1 },
  orderNumber: { color: colors.textPrimary, fontFamily: fonts.bodyBold, fontSize: 15 },
  orderDate: { color: colors.textMuted, fontFamily: fonts.body, fontSize: 12, marginTop: 2 },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  statusDot: { width: 6, height: 6, borderRadius: 3 },
  statusText: { fontFamily: fonts.bodyMedium, fontSize: 11.5 },
  cardBody: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.md },
  stack: { height: 72 },
  thumb: {
    position: 'absolute',
    top: 0,
    width: THUMB_W,
    height: 72,
    borderRadius: radius.sm,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.glassBorder,
    backgroundColor: colors.bgCard,
  },
  fill: { width: '100%', height: '100%' },
  moreChip: { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accentSoft },
  moreText: { color: colors.accent, fontFamily: fonts.bodyBold, fontSize: 14 },
  cardInfo: { flex: 1, gap: 3 },
  piecesText: { color: colors.textPrimary, fontFamily: fonts.bodyMedium, fontSize: 13 },
  namesText: { color: colors.textMuted, fontFamily: fonts.body, fontSize: 12, lineHeight: 17 },
  total: { color: colors.accent, fontFamily: fonts.bodyBold, fontSize: 15, alignSelf: 'flex-start' },
  actionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.glassBorder,
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.accentBorder,
    backgroundColor: colors.accentSoft,
  },
  actionBtnPrimary: { backgroundColor: colors.accentButton, borderColor: colors.accentButton },
  actionText: { color: colors.accent, fontFamily: fonts.bodyMedium, fontSize: 12.5 },
  actionTextPrimary: { color: colors.textOnAccent, fontFamily: fonts.bodyBold },
});
