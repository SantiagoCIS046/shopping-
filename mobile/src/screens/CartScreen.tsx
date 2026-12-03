import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, LayoutAnimation, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList, MainTabParamList } from '../navigation/types';
import { AuthBackdrop } from '../components/AuthBackdrop';
import { GlassCard } from '../components/GlassCard';
import { GlassToast } from '../components/GlassToast';
import { PrimaryButton } from '../components/PrimaryButton';
import { ProductImage } from '../components/ProductImage';
import { CartItem, useCart } from '../context/CartContext';
import { categoryLabel, formatCOP, Product, products } from '../data/products';
import { FREE_SHIPPING_FROM, calcTotals } from '../shop/pricing';
import { Coupon, findCoupon } from '../shop/coupons';
import { colors, fonts, radius, spacing, tabBarSpacing } from '../shop/tokens';
import { useStockIndex, variantOf } from '../shop/stock';

type Toast = { message: string; undo?: () => void };

/**
 * Carrito de compras: barra de envío gratis, líneas con talla y cantidad,
 * guardados para después, "Completa el look", código promocional y resumen.
 * Verifica stock y precio reales con el servidor antes de dejar pagar.
 */
export function CartScreen() {
  const { items, saved, total, count, setQuantity, remove, changeSize, saveForLater, moveToCart, removeSaved, restore, clear, add, sync } =
    useCart();
  const tabNavigation = useNavigation<BottomTabNavigationProp<MainTabParamList>>();
  const rootNavigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  const [savedOpen, setSavedOpen] = useState(false);
  const [couponInput, setCouponInput] = useState('');
  const [coupon, setCoupon] = useState<Coupon | null>(null);
  const [couponError, setCouponError] = useState<string | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const hideToast = useCallback(() => setToast(null), []);

  // Descuento y totales: el envío gratis y el IVA se calculan sobre el subtotal con descuento
  const discount = coupon ? Math.min(total, coupon.discount(total)) : 0;
  const base = Math.max(0, total - discount);
  const totals = calcTotals(base);

  // Barra de envío gratis animada
  const progressTarget = Math.min(1, base / FREE_SHIPPING_FROM);
  const progress = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(progress, { toValue: progressTarget, duration: 500, useNativeDriver: false }).start();
  }, [progressTarget, progress]);

  const goPay = () => rootNavigation.navigate('Checkout', coupon ? { couponCode: coupon.code } : undefined);
  const goExplore = () => tabNavigation.navigate('Tienda');

  // Stock y precio reales del servidor para lo que hay en el carrito
  const isFocused = useIsFocused();
  const index = useStockIndex(
    items.map((i) => i.productId),
    isFocused,
  );

  // Al llegar la información del servidor: ajusta precios y topes de cantidad
  useEffect(() => {
    if (!index) return;
    sync(
      items.map((i) => {
        const v = variantOf(index, i.productId, i.size);
        return {
          productId: i.productId,
          size: i.size,
          price: v?.price ?? i.price,
          available: index[i.productId] ? (v?.available ?? 0) : 0,
        };
      }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index]);

  // Unidades disponibles de una línea (null = aún no sabemos)
  const availableOf = (item: CartItem): number | null => {
    if (!index) return null;
    if (!index[item.productId]) return 0;
    return variantOf(index, item.productId, item.size)?.available ?? 0;
  };

  // Motivo por el que una línea no se puede pagar tal como está (null = ok)
  const problemOf = (item: CartItem): string | null => {
    if (!index) return null;
    if (!index[item.productId]) return 'Este producto ya no está disponible';
    const available = availableOf(item) ?? 0;
    if (available === 0) return `Talla ${item.size} agotada`;
    if (item.quantity > available) return `Solo quedan ${available} en talla ${item.size}`;
    return null;
  };

  const blocked = items.some((i) => problemOf(i) !== null);

  // Tallas de una prenda: las del servidor si ya llegaron, si no las del catálogo local
  const sizesOf = (item: CartItem, product?: Product): string[] => {
    const fromServer = index?.[item.productId]?.sizes.map((s) => s.size);
    if (fromServer?.length) return fromServer;
    return product?.sizes?.length ? product.sizes : [item.size];
  };

  const toastWith = (message: string, undo?: () => void) => setToast({ message, undo });

  const removeLine = (item: CartItem) => {
    remove(item.productId, item.size);
    toastWith(`${item.name} eliminado`, () => restore([item]));
  };

  const clearAll = () => {
    const snapshot = items;
    clear();
    toastWith('Carrito vaciado', () => restore(snapshot));
  };

  const saveLine = (item: CartItem) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    saveForLater(item.productId, item.size);
    toastWith(`${item.name} guardado para después`);
  };

  const applyCoupon = () => {
    const found = findCoupon(couponInput);
    if (!found) {
      setCouponError('Ese código no es válido');
      setCoupon(null);
      return;
    }
    setCouponError(null);
    setCoupon(found);
    setCouponInput('');
  };

  // Prendas para "Completa el look": de otras categorías que aún no están en el carrito
  const suggestions = useMemo(() => {
    const inCart = new Set(items.map((i) => i.productId));
    const cartCategories = new Set(
      items.map((i) => products.find((p) => p.id === i.productId)?.category).filter(Boolean),
    );
    const available = products.filter((p) => !inCart.has(p.id) && p.sizes.length > 0);
    const other = available.filter((p) => !cartCategories.has(p.category));
    return (other.length ? other : available).slice(0, 8);
  }, [items]);

  const addSuggestion = (p: Product) => {
    add({ productId: p.id, name: p.name, price: p.price, size: p.sizes[0] });
    toastWith(`${p.name} agregado a tu carrito`);
  };

  const shippingText = totals.freeShipping
    ? '¡Tienes envío gratis!'
    : `Te faltan ${formatCOP(totals.missingForFreeShipping)} para el envío gratis`;

  return (
    <View style={styles.root}>
      <AuthBackdrop intensity={70} />

      <SafeAreaView style={styles.safe} edges={[]}>
        {/* Encabezado: título, guardados y vaciar */}
        <View style={styles.topBar}>
          <View>
            <Text style={styles.title}>Tu carrito</Text>
            {count > 0 ? (
              <Text style={styles.count}>
                {count} artículo{count === 1 ? '' : 's'}
              </Text>
            ) : null}
          </View>
          <View style={styles.topActions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Artículos guardados, ${saved.length}`}
              onPress={() => {
                LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
                setSavedOpen((v) => !v);
              }}
              style={[styles.pill, savedOpen && styles.pillActive]}
            >
              <Ionicons name="bookmark-outline" size={14} color={savedOpen ? colors.textOnAccent : colors.accent} />
              <Text style={[styles.pillText, savedOpen && styles.pillTextActive]}>Guardados · {saved.length}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Vaciar carrito"
              accessibilityState={{ disabled: items.length === 0 }}
              disabled={items.length === 0}
              onPress={clearAll}
              hitSlop={8}
              style={[styles.pill, items.length === 0 && styles.pillDisabled]}
            >
              <Ionicons name="trash-outline" size={14} color={colors.danger} />
              <Text style={[styles.pillText, { color: colors.danger }]}>Vaciar</Text>
            </Pressable>
          </View>
        </View>

        {/* Cajón de guardados */}
        {savedOpen ? (
          <GlassCard style={styles.savedCard}>
            {saved.length === 0 ? (
              <Text style={styles.muted}>No tienes prendas guardadas. Usa “Guardar” en una prenda del carrito.</Text>
            ) : (
              saved.map((item) => {
                const product = products.find((p) => p.id === item.productId);
                return (
                  <View key={`${item.productId}-${item.size}`} style={styles.savedRow}>
                    <ProductImage product={productOf(item, product)} style={styles.savedThumb} iconSize={14} />
                    <View style={styles.savedInfo}>
                      <Text style={styles.itemName} numberOfLines={1}>
                        {item.name}
                      </Text>
                      <Text style={styles.itemMeta}>
                        Talla {item.size} · {formatCOP(item.price)}
                      </Text>
                    </View>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Mover ${item.name} al carrito`}
                      onPress={() => moveToCart(item.productId, item.size)}
                      style={styles.moveBtn}
                    >
                      <Text style={styles.moveText}>Al carrito</Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Quitar ${item.name} de guardados`}
                      onPress={() => removeSaved(item.productId, item.size)}
                      hitSlop={8}
                    >
                      <Ionicons name="close" size={16} color={colors.textMuted} />
                    </Pressable>
                  </View>
                );
              })
            )}
          </GlassCard>
        ) : null}

        {items.length === 0 ? (
          <View style={styles.empty}>
            <Ionicons name="cart-outline" size={44} color={colors.textMuted} />
            <Text style={styles.emptyTitle}>Tu carrito está vacío</Text>
            <Text style={styles.emptyText}>Explora la tienda y guarda lo que más te guste.</Text>
            <PrimaryButton title="Explorar la tienda" onPress={goExplore} style={styles.emptyButton} />
          </View>
        ) : (
          <>
            <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
              {/* Barra de envío gratis */}
              <GlassCard style={styles.shippingCard}>
                <View style={styles.shippingHead}>
                  <Ionicons
                    name={totals.freeShipping ? 'checkmark-circle' : 'car-outline'}
                    size={16}
                    color={totals.freeShipping ? colors.success : colors.textSecondary}
                  />
                  <Text style={[styles.shippingText, totals.freeShipping && { color: colors.success }]}>
                    {shippingText}
                  </Text>
                </View>
                <View style={styles.track}>
                  <Animated.View
                    style={[
                      styles.trackFill,
                      {
                        width: progress.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }),
                        backgroundColor: totals.freeShipping ? colors.success : colors.accentButton,
                      },
                    ]}
                  />
                </View>
              </GlassCard>

              {items.map((item) => {
                const product = products.find((p) => p.id === item.productId);
                const problem = problemOf(item);
                const available = availableOf(item);
                const plusDisabled = available !== null && item.quantity >= available;
                return (
                  <GlassCard key={`${item.productId}-${item.size}`} style={styles.itemCard}>
                    <View style={styles.itemRow}>
                      <ProductImage product={productOf(item, product)} style={styles.thumb} iconSize={22} />

                      <View style={styles.itemInfo}>
                        <View style={styles.nameRow}>
                          <Text style={styles.itemName} numberOfLines={2}>
                            {item.name}
                          </Text>
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={`Guardar ${item.name} para después`}
                            onPress={() => saveLine(item)}
                            hitSlop={8}
                          >
                            <Ionicons name="bookmark-outline" size={17} color={colors.textSecondary} />
                          </Pressable>
                        </View>
                        <Text style={styles.itemMeta}>
                          {product ? categoryLabel(product.category) : 'Prenda'} · {formatCOP(item.price)}
                        </Text>
                        {problem ? <Text style={styles.itemWarn}>{problem}</Text> : null}

                        {/* Selector rápido de talla */}
                        <View style={styles.sizeRow}>
                          {sizesOf(item, product).map((s) => {
                            const active = s === item.size;
                            const soldOut = index !== null && (variantOf(index, item.productId, s)?.available ?? 0) === 0;
                            return (
                              <Pressable
                                key={s}
                                accessibilityRole="button"
                                accessibilityLabel={`Talla ${s}${soldOut ? ', agotada' : ''}`}
                                accessibilityState={{ selected: active, disabled: soldOut }}
                                disabled={soldOut}
                                onPress={() => !active && changeSize(item.productId, item.size, s)}
                                style={[styles.sizeChip, active && styles.sizeChipActive, soldOut && styles.sizeChipSoldOut]}
                              >
                                <Text
                                  style={[
                                    styles.sizeText,
                                    active && styles.sizeTextActive,
                                    soldOut && styles.sizeTextSoldOut,
                                  ]}
                                >
                                  {s}
                                </Text>
                              </Pressable>
                            );
                          })}
                        </View>

                        <View style={styles.itemControls}>
                          <View style={styles.stepper}>
                            <Pressable
                              accessibilityRole="button"
                              accessibilityLabel={`Quitar una unidad de ${item.name}`}
                              onPress={() => setQuantity(item.productId, item.size, item.quantity - 1)}
                              style={styles.stepBtn}
                            >
                              <Ionicons name="remove" size={16} color={colors.textPrimary} />
                            </Pressable>
                            <Text style={styles.stepValue}>{item.quantity}</Text>
                            <Pressable
                              accessibilityRole="button"
                              accessibilityLabel={`Agregar una unidad de ${item.name}`}
                              accessibilityState={{ disabled: plusDisabled }}
                              disabled={plusDisabled}
                              onPress={() => setQuantity(item.productId, item.size, item.quantity + 1)}
                              style={[styles.stepBtn, plusDisabled && styles.stepDisabled]}
                            >
                              <Ionicons name="add" size={16} color={colors.textPrimary} />
                            </Pressable>
                          </View>

                          <Text style={styles.lineTotal}>{formatCOP(item.price * item.quantity)}</Text>

                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={`Eliminar ${item.name} del carrito`}
                            onPress={() => removeLine(item)}
                            hitSlop={8}
                            style={styles.trash}
                          >
                            <Ionicons name="trash-outline" size={16} color={colors.danger} />
                          </Pressable>
                        </View>
                      </View>
                    </View>
                  </GlassCard>
                );
              })}

              {/* Completa el look */}
              {suggestions.length > 0 ? (
                <View style={styles.lookBlock}>
                  <Text style={styles.sectionTitle}>Completa el look</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.lookRow}>
                    {suggestions.map((p) => (
                      <View key={p.id} style={styles.lookCard}>
                        <ProductImage product={p} style={styles.lookImage} iconSize={26} />
                        <Text style={styles.lookName} numberOfLines={1}>
                          {p.name}
                        </Text>
                        <View style={styles.lookFoot}>
                          <Text style={styles.lookPrice}>{formatCOP(p.price)}</Text>
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={`Agregar ${p.name} al carrito`}
                            onPress={() => addSuggestion(p)}
                            hitSlop={6}
                            style={styles.lookAdd}
                          >
                            <Ionicons name="add" size={16} color={colors.textOnAccent} />
                          </Pressable>
                        </View>
                      </View>
                    ))}
                  </ScrollView>
                </View>
              ) : null}

              {/* Código promocional */}
              <GlassCard>
                <Text style={styles.sectionTitle}>Código promocional</Text>
                {coupon ? (
                  <View style={styles.couponApplied}>
                    <Ionicons name="pricetag" size={15} color={colors.success} />
                    <Text style={styles.couponAppliedText} numberOfLines={1}>
                      {coupon.code} · {coupon.label}
                    </Text>
                    <Pressable accessibilityRole="button" onPress={() => setCoupon(null)} hitSlop={8}>
                      <Text style={styles.couponRemove}>Quitar</Text>
                    </Pressable>
                  </View>
                ) : (
                  <View style={styles.couponRow}>
                    <TextInput
                      value={couponInput}
                      onChangeText={(t) => {
                        setCouponInput(t.toUpperCase());
                        setCouponError(null);
                      }}
                      placeholder="Ingresa tu código"
                      placeholderTextColor={colors.textMuted}
                      autoCapitalize="characters"
                      autoCorrect={false}
                      onSubmitEditing={applyCoupon}
                      returnKeyType="done"
                      style={styles.couponInput}
                    />
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Aplicar código"
                      accessibilityState={{ disabled: !couponInput.trim() }}
                      disabled={!couponInput.trim()}
                      onPress={applyCoupon}
                      style={[styles.couponBtn, !couponInput.trim() && styles.stepDisabled]}
                    >
                      <Text style={styles.couponBtnText}>Aplicar</Text>
                    </Pressable>
                  </View>
                )}
                {couponError ? <Text style={styles.couponError}>{couponError}</Text> : null}
              </GlassCard>

              {/* Resumen */}
              <GlassCard style={styles.summary}>
                <Line label="Subtotal" value={formatCOP(total)} />
                {discount > 0 ? <Line label="Descuento" value={`−${formatCOP(discount)}`} color={colors.success} /> : null}
                <Line label={totals.taxLabel} value={formatCOP(totals.taxAmount)} />
                <Line label="Envío estándar" value={totals.freeShipping ? 'Gratis' : formatCOP(totals.shipping)} color={totals.freeShipping ? colors.success : undefined} />
                <View style={styles.summaryDivider} />
                <View style={styles.totalRow}>
                  <Text style={styles.totalLabel}>Total a pagar</Text>
                  <Text style={styles.totalValue}>{formatCOP(totals.total)}</Text>
                </View>
              </GlassCard>
            </ScrollView>

            {/* Footer fijo con total y paso a pagar */}
            <View style={styles.footer}>
              {blocked ? (
                <Text style={styles.warn}>Quita o ajusta los productos marcados para continuar.</Text>
              ) : null}
              <View style={styles.footerRow}>
                <View>
                  <Text style={styles.footerLabel}>Total</Text>
                  <Text style={styles.footerTotal}>{formatCOP(totals.total)}</Text>
                </View>
                <PrimaryButton title="Finalizar compra" onPress={goPay} disabled={blocked} style={styles.footerBtn} />
              </View>
            </View>
          </>
        )}
      </SafeAreaView>

      <GlassToast
        message={toast?.message ?? null}
        actionLabel={toast?.undo ? 'Deshacer' : undefined}
        onAction={() => {
          toast?.undo?.();
          setToast(null);
        }}
        onHide={hideToast}
        bottom={tabBarSpacing + 120}
      />
    </View>
  );
}

/** Producto para ProductImage: el del catálogo local o uno mínimo con los datos del carrito. */
function productOf(item: CartItem, product?: Product): Product {
  return (
    product ?? {
      id: item.productId,
      name: item.name,
      category: 'otros',
      price: item.price,
      sizes: [item.size],
      image: null,
    }
  );
}

function Line({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <View style={styles.line}>
      <Text style={styles.lineLabel}>{label}</Text>
      <Text style={[styles.lineValue, color ? { color } : null]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  safe: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
    gap: spacing.sm,
  },
  title: { color: colors.textPrimary, fontFamily: fonts.display, fontSize: 24 },
  count: { color: colors.textMuted, fontSize: 13, marginTop: 2 },
  topActions: { flexDirection: 'row', gap: spacing.sm },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    height: 32,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.accentBorder,
    backgroundColor: colors.accentSoft,
  },
  pillActive: { backgroundColor: colors.accentButton, borderColor: colors.accentButton },
  pillDisabled: { opacity: 0.4 },
  pillText: { color: colors.accent, fontFamily: fonts.bodyMedium, fontSize: 12 },
  pillTextActive: { color: colors.textOnAccent },
  content: { paddingHorizontal: spacing.xl, paddingBottom: 150, gap: spacing.md },
  muted: { color: colors.textMuted, fontSize: 13 },
  savedCard: { marginHorizontal: spacing.xl, marginBottom: spacing.md, gap: spacing.sm },
  savedRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  savedThumb: { width: 40, height: 53, borderRadius: radius.sm },
  savedInfo: { flex: 1 },
  moveBtn: {
    paddingHorizontal: 10,
    height: 28,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.accentBorder,
    justifyContent: 'center',
  },
  moveText: { color: colors.accent, fontFamily: fonts.bodyMedium, fontSize: 12 },
  shippingCard: { gap: spacing.sm },
  shippingHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  shippingText: { color: colors.textSecondary, fontFamily: fonts.bodyMedium, fontSize: 12.5, flex: 1 },
  track: { height: 6, borderRadius: 3, backgroundColor: colors.glassFillStrong, overflow: 'hidden' },
  trackFill: { height: 6, borderRadius: 3 },
  itemCard: {},
  itemRow: { flexDirection: 'row', gap: spacing.md },
  thumb: { width: 84, height: 112, borderRadius: radius.sm },
  itemInfo: { flex: 1 },
  nameRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: spacing.sm },
  itemName: { color: colors.textPrimary, fontFamily: fonts.bodyMedium, fontSize: 14.5, flex: 1 },
  itemMeta: { color: colors.textMuted, fontSize: 12.5, marginTop: 2 },
  itemWarn: { color: colors.danger, fontSize: 12, fontWeight: '600', marginTop: 4 },
  sizeRow: { flexDirection: 'row', gap: 6, marginTop: spacing.sm },
  sizeChip: {
    minWidth: 34,
    height: 28,
    paddingHorizontal: 6,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sizeChipActive: { backgroundColor: colors.accentButton, borderColor: colors.accentButton },
  sizeChipSoldOut: { opacity: 0.35 },
  sizeText: { color: colors.textSecondary, fontFamily: fonts.bodyMedium, fontSize: 12 },
  sizeTextActive: { color: colors.textOnAccent, fontFamily: fonts.bodyBold },
  sizeTextSoldOut: { textDecorationLine: 'line-through' },
  itemControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.glassFill,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    borderRadius: radius.pill,
    paddingHorizontal: 4,
    paddingVertical: 2,
  },
  stepBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.glassFillStrong,
  },
  stepDisabled: { opacity: 0.35 },
  stepValue: { color: colors.textPrimary, fontSize: 14, fontWeight: '600', minWidth: 22, textAlign: 'center' },
  lineTotal: { flex: 1, color: colors.accent, fontFamily: fonts.bodyBold, fontSize: 14, textAlign: 'right' },
  trash: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.glassFill,
    borderWidth: 1,
    borderColor: colors.glassBorder,
  },
  lookBlock: { gap: spacing.sm },
  sectionTitle: { color: colors.textPrimary, fontFamily: fonts.display, fontSize: 17, marginBottom: spacing.sm },
  lookRow: { gap: spacing.md, paddingRight: spacing.md },
  lookCard: { width: 128, gap: 6 },
  lookImage: { width: 128, height: 170, borderRadius: radius.md },
  lookName: { color: colors.textPrimary, fontFamily: fonts.bodyMedium, fontSize: 12.5 },
  lookFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  lookPrice: { color: colors.accent, fontFamily: fonts.bodyBold, fontSize: 12.5 },
  lookAdd: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.accentButton,
    alignItems: 'center',
    justifyContent: 'center',
  },
  couponRow: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center' },
  couponInput: {
    flex: 1,
    height: 44,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    backgroundColor: colors.glassFill,
    color: colors.textPrimary,
    fontFamily: fonts.bodyMedium,
    fontSize: 14,
    letterSpacing: 1,
  },
  couponBtn: {
    height: 44,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
    backgroundColor: colors.accentButton,
    alignItems: 'center',
    justifyContent: 'center',
  },
  couponBtnText: { color: colors.textOnAccent, fontFamily: fonts.bodyBold, fontSize: 13.5 },
  couponError: { color: colors.danger, fontSize: 12.5, marginTop: spacing.sm },
  couponApplied: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  couponAppliedText: { flex: 1, color: colors.textPrimary, fontFamily: fonts.bodyMedium, fontSize: 13.5 },
  couponRemove: { color: colors.textMuted, fontSize: 12.5, textDecorationLine: 'underline' },
  summary: { marginTop: spacing.sm },
  line: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 5,
  },
  lineLabel: { color: colors.textSecondary, fontSize: 14 },
  lineValue: { color: colors.textPrimary, fontSize: 14 },
  summaryDivider: { height: 1, backgroundColor: colors.glassBorder, marginVertical: spacing.sm },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  totalLabel: { color: colors.textPrimary, fontSize: 16, fontWeight: '700' },
  totalValue: { color: colors.accent, fontSize: 18, fontWeight: '700' },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
    paddingBottom: tabBarSpacing + spacing.sm,
    backgroundColor: colors.bgElevated,
    borderTopWidth: 1,
    borderTopColor: colors.glassBorder,
  },
  footerRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  footerLabel: { color: colors.textMuted, fontSize: 12 },
  footerTotal: { color: colors.accent, fontFamily: fonts.bodyBold, fontSize: 20 },
  footerBtn: { flex: 1 },
  warn: { color: colors.danger, fontSize: 12.5, textAlign: 'center', marginBottom: spacing.sm },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.xxl, gap: spacing.sm },
  emptyTitle: { color: colors.textPrimary, fontSize: 18, fontWeight: '600' },
  emptyText: { color: colors.textMuted, fontSize: 13.5, textAlign: 'center' },
  emptyButton: { marginTop: spacing.lg, alignSelf: 'stretch' },
});
