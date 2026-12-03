import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { formatCOP, Product } from '../data/products';
import { colors, fonts, radius, spacing } from '../shop/tokens';
import { ProductImage } from './ProductImage';

type Props = {
  product: Product;
  width?: number;
  /** Precio anterior, para tachar cuando la prenda está en oferta. */
  compareAt?: number | null;
  /** Etiqueta de la esquina: "Nuevo", "-20%"… */
  badge?: string | null;
  favorite?: boolean;
  onToggleFavorite?: (product: Product) => void;
  onOpen: (product: Product) => void;
  onAddToCart: (product: Product) => void;
};

/** Tarjeta de producto: foto 1:1, etiqueta, favorito, nombre, precio y tallas. */
export function ProductCard({
  product,
  width,
  compareAt,
  badge,
  favorite = false,
  onToggleFavorite,
  onOpen,
  onAddToCart,
}: Props) {
  const onSale = compareAt != null && compareAt > product.price;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Ver ${product.name}`}
      onPress={() => onOpen(product)}
      style={[styles.card, width != null && { width }]}
    >
      <View style={styles.imageWrap}>
        {/* Foto 1:1 ocupando todo el cuadro sin bordes interiores */}
        <ProductImage product={product} style={styles.image} iconSize={34} contentFit="cover" />

        {badge ? (
          <View style={[styles.badge, badge.startsWith('-') && styles.badgeSale]}>
            <Text style={styles.badgeText}>{badge}</Text>
          </View>
        ) : null}

        {onToggleFavorite ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={favorite ? `Quitar ${product.name} de favoritos` : `Guardar ${product.name} en favoritos`}
            accessibilityState={{ selected: favorite }}
            onPress={() => onToggleFavorite(product)}
            hitSlop={8}
            style={styles.fav}
          >
            <Ionicons name={favorite ? 'heart' : 'heart-outline'} size={16} color={favorite ? colors.danger : colors.textPrimary} />
          </Pressable>
        ) : null}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Agregar ${product.name} al carrito`}
          onPress={() => onAddToCart(product)}
          hitSlop={8}
          style={styles.add}
        >
          <Ionicons name="add" size={20} color={colors.textOnAccent} />
        </Pressable>
      </View>
      <View style={styles.info}>
        <Text style={styles.name} numberOfLines={2}>
          {product.name}
        </Text>
        <View style={styles.priceRow}>
          <Text style={styles.price}>{formatCOP(product.price)}</Text>
          {onSale ? <Text style={styles.compareAt}>{formatCOP(compareAt!)}</Text> : null}
        </View>
        <Text style={styles.sizes} numberOfLines={1}>
          Tallas {product.sizes.join(' · ')}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
  },
  imageWrap: {
    aspectRatio: 1,
    borderRadius: radius.sm,
    overflow: 'hidden',
    backgroundColor: '#FFFFFF',
  },
  image: {
    width: '100%',
    height: '100%',
  },
  info: {
    paddingHorizontal: 4,
  },
  badge: {
    position: 'absolute',
    left: spacing.sm,
    top: spacing.sm,
    paddingHorizontal: 8,
    height: 22,
    borderRadius: radius.pill,
    justifyContent: 'center',
    backgroundColor: colors.accentButton,
  },
  badgeSale: { backgroundColor: colors.danger },
  badgeText: { color: colors.textOnAccent, fontFamily: fonts.bodyBold, fontSize: 11 },
  fav: {
    position: 'absolute',
    right: spacing.sm,
    top: spacing.sm,
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.78)',
  },
  add: {
    position: 'absolute',
    right: spacing.sm,
    bottom: spacing.sm,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.accentButton,
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: {
    color: colors.textPrimary,
    fontFamily: fonts.bodyMedium,
    fontSize: 14,
    marginTop: spacing.sm + 2,
  },
  priceRow: { flexDirection: 'row', alignItems: 'baseline', gap: 6, marginTop: 2 },
  price: {
    color: colors.accent,
    fontFamily: fonts.bodyBold,
    fontSize: 14,
  },
  compareAt: {
    color: colors.textMuted,
    fontFamily: fonts.body,
    fontSize: 12,
    textDecorationLine: 'line-through',
  },
  sizes: {
    color: colors.textMuted,
    fontFamily: fonts.body,
    fontSize: 12,
    marginTop: 2,
  },
} as const);
