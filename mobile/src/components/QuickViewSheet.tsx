import React, { useEffect, useState } from 'react';
import { BackHandler, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BlurView } from 'expo-blur';
import { Ionicons } from '@expo/vector-icons';
import { CatalogProduct } from '../api/catalog';
import { formatCOP } from '../data/products';
import { VISTA_ENABLED } from '../config';
import { colors, fonts, radius, spacing } from '../shop/tokens';
import { fill } from '../theme';
import { ProductImage } from './ProductImage';

type Props = {
  product: CatalogProduct | null;
  onClose: () => void;
  onAddToCart: (product: CatalogProduct, size: string) => void;
  onOpenFullProduct: (product: CatalogProduct) => void;
};

/**
 * Vista rápida: se abre al tocar una tarjeta. Muestra la foto, el precio, las
 * tallas con stock y las acciones (agregar, probador, ficha completa).
 * Es un overlay dentro de la pantalla (no un Modal) para que conviva con el
 * teclado y con el resto de sheets de la app.
 */
export function QuickViewSheet({ product, onClose, onAddToCart, onOpenFullProduct }: Props) {
  const [size, setSize] = useState<string | null>(null);

  // Al abrir otra prenda, preselecciona la primera talla con stock.
  useEffect(() => {
    if (!product) return;
    const first = product.sizes.find((s) => s.available > 0);
    setSize(first?.size ?? null);
  }, [product]);

  // El botón atrás de Android cierra la vista rápida.
  useEffect(() => {
    if (!product) return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [product, onClose]);

  if (!product) return null;

  const price = product.discountPrice ?? product.price;
  const selected = product.sizes.find((s) => s.size === size);
  const canAdd = !!selected && selected.available > 0;
  const cardProduct = {
    id: product.id,
    name: product.name,
    category: product.category,
    price,
    sizes: product.sizes.map((s) => s.size),
    image: product.image,
  };

  return (
    <View style={[StyleSheet.absoluteFill, styles.overlay]}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Cerrar vista rápida" />
      <View style={styles.sheet}>
        <BlurView intensity={50} tint="dark" style={fill} />
        <View style={styles.sheetTint} />
        <SafeAreaView edges={['bottom']}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <Text style={styles.headerLabel}>VISTA RÁPIDA</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Cerrar" onPress={onClose} hitSlop={10}>
              <Ionicons name="close" size={22} color={colors.textSecondary} />
            </Pressable>
          </View>

          <View style={styles.body}>
            <View style={styles.imageWrap}>
              <ProductImage product={cardProduct} style={styles.image} iconSize={44} contentFit="cover" />
            </View>

            <Text style={styles.name} numberOfLines={2}>
              {product.name}
            </Text>
            <View style={styles.priceRow}>
              <Text style={styles.price}>{formatCOP(price)}</Text>
              {product.discountPrice != null ? (
                <Text style={styles.compareAt}>{formatCOP(product.price)}</Text>
              ) : null}
            </View>

            <Text style={styles.label}>Talla</Text>
            <View style={styles.sizesRow}>
              {product.sizes.map((s) => {
                const active = s.size === size;
                const out = s.available <= 0;
                return (
                  <Pressable
                    key={s.size}
                    accessibilityRole="button"
                    accessibilityLabel={`Talla ${s.size}${out ? ', agotada' : ''}`}
                    accessibilityState={{ selected: active, disabled: out }}
                    disabled={out}
                    onPress={() => setSize(s.size)}
                    style={[styles.sizeChip, active && styles.sizeChipActive, out && styles.sizeChipOut]}
                  >
                    <Text style={[styles.sizeText, active && styles.sizeTextActive, out && styles.sizeTextOut]}>
                      {s.size}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Pressable
              accessibilityRole="button"
              disabled={!canAdd}
              onPress={() => size && onAddToCart(product, size)}
              style={({ pressed }) => [styles.primary, !canAdd && styles.disabled, pressed && canAdd && styles.pressed]}
            >
              <Ionicons name="bag-add-outline" size={18} color={colors.textOnAccent} />
              <Text style={styles.primaryText}>{canAdd ? 'Agregar a la bolsa' : 'Elige una talla disponible'}</Text>
            </Pressable>

            <View style={styles.secondaryRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Probador virtual con IA"
                disabled={!VISTA_ENABLED}
                onPress={() => VISTA_ENABLED && onOpenFullProduct(product)}
                style={[styles.secondary, !VISTA_ENABLED && styles.disabled]}
              >
                <Ionicons name="sparkles-outline" size={16} color={colors.accent} />
                <Text style={styles.secondaryText}>{VISTA_ENABLED ? 'Probador IA' : 'Probador IA · Pronto'}</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => onOpenFullProduct(product)}
                style={styles.secondary}
              >
                <Ionicons name="expand-outline" size={16} color={colors.accent} />
                <Text style={styles.secondaryText}>Ver ficha completa</Text>
              </Pressable>
            </View>
          </View>
        </SafeAreaView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { zIndex: 60, elevation: 60, justifyContent: 'flex-end', backgroundColor: 'rgba(0, 0, 0, 0.5)' },
  sheet: {
    maxHeight: '88%',
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    overflow: 'hidden',
    borderTopWidth: 1,
    borderColor: colors.glassBorder,
  },
  sheetTint: { ...fill, backgroundColor: 'rgba(5, 10, 22, 0.94)' },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    marginTop: spacing.sm,
    backgroundColor: 'rgba(255, 255, 255, 0.25)',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
  },
  headerLabel: { color: colors.textMuted, fontFamily: fonts.bodyMedium, fontSize: 11, letterSpacing: 1.5 },
  body: { paddingHorizontal: spacing.xl, paddingBottom: spacing.xl, gap: spacing.sm },
  imageWrap: {
    aspectRatio: 1,
    maxHeight: 260,
    alignSelf: 'center',
    width: '70%',
    borderRadius: radius.sm,
    overflow: 'hidden',
    backgroundColor: '#FFFFFF',
    marginBottom: spacing.sm,
  },
  image: { width: '100%', height: '100%' },
  name: { color: colors.textPrimary, fontFamily: fonts.display, fontSize: 20 },
  priceRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  price: { color: colors.accent, fontFamily: fonts.bodyBold, fontSize: 17 },
  compareAt: { color: colors.textMuted, fontFamily: fonts.body, fontSize: 13, textDecorationLine: 'line-through' },
  label: {
    color: colors.textMuted,
    fontFamily: fonts.bodyMedium,
    fontSize: 11,
    letterSpacing: 1,
    textTransform: 'uppercase',
    marginTop: spacing.sm,
  },
  sizesRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  sizeChip: {
    minWidth: 48,
    height: 40,
    paddingHorizontal: 12,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    backgroundColor: colors.glassFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sizeChipActive: { borderColor: colors.accentBorder, backgroundColor: colors.accentButton },
  sizeChipOut: { opacity: 0.4 },
  sizeText: { color: colors.textSecondary, fontFamily: fonts.bodyMedium, fontSize: 14 },
  sizeTextActive: { color: colors.textOnAccent, fontFamily: fonts.bodyBold },
  sizeTextOut: { textDecorationLine: 'line-through' },
  primary: {
    height: 50,
    marginTop: spacing.md,
    borderRadius: radius.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    backgroundColor: colors.accentButton,
  },
  primaryText: { color: colors.textOnAccent, fontFamily: fonts.bodyBold, fontSize: 15 },
  secondaryRow: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs },
  secondary: {
    flex: 1,
    height: 44,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    backgroundColor: colors.glassFill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  secondaryText: { color: colors.textPrimary, fontFamily: fonts.bodyMedium, fontSize: 13 },
  disabled: { opacity: 0.45 },
  pressed: { transform: [{ scale: 0.98 }] },
});
