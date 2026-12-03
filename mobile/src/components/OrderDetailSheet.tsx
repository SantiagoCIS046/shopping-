import React, { useCallback, useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BlurView } from 'expo-blur';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import type { OrderHistoryItem } from '../api/orders';
import { formatCOP } from '../data/products';
import { ProductImage } from './ProductImage';
import { PrimaryButton } from './PrimaryButton';
import { GlassToast } from './GlassToast';
import { formatDate, itemName, paymentLabel, productFromItem, STAGE_REACHED, statusMeta } from '../shop/orderStatus';
import { colors, fonts, radius, spacing } from '../shop/tokens';
import { fill } from '../theme';

export type OrderPanel = 'detail' | 'review' | 'return';
type Panel = OrderPanel;

const STAGES = ['Confirmado', 'Preparando', 'Enviado', 'En reparto', 'Entregado'];

const RETURN_REASONS = [
  'Talla incorrecta',
  'Cambio de color o modelo',
  'Producto con defecto',
  'No era lo que esperaba',
];

/**
 * Detalle del pedido en una hoja deslizable desde abajo: seguimiento,
 * prendas, resumen financiero, entrega, y los sub-flujos de reseña y cambio.
 */
export function OrderDetailSheet({
  order,
  visible,
  onClose,
  initialPanel = 'detail',
}: {
  order: OrderHistoryItem | null;
  visible: boolean;
  onClose: () => void;
  /** Subpanel con el que se abre (p. ej. reseña desde la lista). */
  initialPanel?: Panel;
}) {
  const [panel, setPanel] = useState<Panel>(initialPanel);
  const [toast, setToast] = useState<string | null>(null);
  const hideToast = useCallback(() => setToast(null), []);

  // Al abrir, muestra el subpanel pedido; al cerrar o cambiar de pedido, vuelve al detalle
  useEffect(() => {
    setPanel(visible ? initialPanel : 'detail');
  }, [visible, order?.id, initialPanel]);

  if (!order) return null;

  const meta = statusMeta(order.status);
  const delivered = order.status === 'entregado';

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.modalRoot}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Cerrar detalle" />
        <View style={styles.sheet}>
          <BlurView intensity={50} tint="dark" style={StyleSheet.absoluteFill} />
          <View style={styles.sheetOverlay} />

          <SafeAreaView edges={['bottom']} style={styles.sheetSafe}>
            <View style={styles.handle} />

            {/* Cabecera */}
            <View style={styles.header}>
              {panel === 'detail' ? (
                <View style={styles.headerInfo}>
                  <Text style={styles.title}>#{order.orderNumber}</Text>
                  <Text style={styles.meta}>{formatDate(order.createdAt)}</Text>
                </View>
              ) : (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Volver al detalle"
                  onPress={() => setPanel('detail')}
                  hitSlop={8}
                  style={styles.headerInfo}
                >
                  <View style={styles.backRow}>
                    <Ionicons name="chevron-back" size={18} color={colors.accent} />
                    <Text style={styles.backText}>Volver al pedido</Text>
                  </View>
                </Pressable>
              )}
              <View style={[styles.badge, { borderColor: meta.color }]}>
                <View style={[styles.badgeDot, { backgroundColor: meta.color }]} />
                <Text style={[styles.badgeText, { color: meta.color }]}>{meta.label}</Text>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel="Cerrar" onPress={onClose} hitSlop={10}>
                <Ionicons name="close" size={22} color={colors.textSecondary} />
              </Pressable>
            </View>

            <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
              {panel === 'detail' ? (
                <>
                  <TrackingCard order={order} />

                  {/* Prendas con miniatura 3:4 */}
                  <Section label="Prendas">
                    {order.items.map((item) => (
                      <View key={item.id} style={styles.itemRow}>
                        <View style={styles.itemImage}>
                          <ProductImage product={productFromItem(item)} style={styles.fill} iconSize={22} />
                        </View>
                        <View style={styles.itemInfo}>
                          <Text style={styles.itemName} numberOfLines={2}>
                            {itemName(item)}
                          </Text>
                          <Text style={styles.itemMeta}>
                            Talla {item.size} · × {item.quantity} · {formatCOP(item.unitPrice)} c/u
                          </Text>
                        </View>
                        <Text style={styles.itemTotal}>{formatCOP(item.unitPrice * item.quantity)}</Text>
                      </View>
                    ))}
                  </Section>

                  {/* Resumen financiero */}
                  <Section label="Resumen">
                    <Row label="Subtotal" value={formatCOP(order.subtotal)} />
                    {order.discountAmount > 0 ? (
                      <Row
                        label={`Descuento${order.couponCode ? ` (${order.couponCode})` : ''}`}
                        value={`−${formatCOP(order.discountAmount)}`}
                        valueColor={colors.success}
                      />
                    ) : null}
                    <Row label={order.taxName} value={formatCOP(order.taxAmount)} />
                    <Row
                      label="Envío"
                      value={order.shippingCost === 0 ? 'Gratis' : formatCOP(order.shippingCost)}
                      valueColor={order.shippingCost === 0 ? colors.success : undefined}
                    />
                    <View style={styles.divider} />
                    <Row label="Total" value={formatCOP(order.total)} strong />
                  </Section>

                  {/* Entrega y pago */}
                  <Section label="Entrega y pago">
                    {order.shippingAddress ? (
                      <Row
                        label="Dirección"
                        value={[
                          order.shippingAddress.address,
                          order.shippingAddress.neighborhood,
                          order.shippingAddress.city,
                        ]
                          .filter(Boolean)
                          .join(', ')}
                      />
                    ) : null}
                    {order.phone ? <Row label="Teléfono" value={order.phone} /> : null}
                    <Row label="Pago" value={paymentLabel(order.paymentMethod)} />
                    {order.invoiceNumber ? <Row label="Factura DIAN" value={order.invoiceNumber} /> : null}
                  </Section>

                  {/* Acciones de posventa */}
                  {delivered ? (
                    <View style={styles.actions}>
                      <ActionButton icon="star-outline" label="Dejar reseña" onPress={() => setPanel('review')} />
                      <ActionButton
                        icon="swap-horizontal-outline"
                        label="Cambio / Devolución"
                        onPress={() => setPanel('return')}
                      />
                    </View>
                  ) : null}
                </>
              ) : panel === 'review' ? (
                <ReviewPanel
                  onSubmitted={() => {
                    setPanel('detail');
                    setToast('¡Gracias por tu reseña!');
                  }}
                />
              ) : (
                <ReturnPanel
                  onSubmitted={() => {
                    setPanel('detail');
                    setToast('Recibimos tu solicitud de cambio');
                  }}
                />
              )}
            </ScrollView>
          </SafeAreaView>

          <GlassToast message={toast} onHide={hideToast} bottom={28} />
        </View>
      </View>
    </Modal>
  );
}

/** Línea de tiempo de envío, tarjeta de guía o aviso según el estado. */
function TrackingCard({ order }: { order: OrderHistoryItem }) {
  const status = order.status;

  if (status === 'pendiente_pago') {
    return (
      <Notice
        icon="time-outline"
        color="#E8B45A"
        text="Este pedido aún no está pagado. Complétalo desde la lista de pedidos para iniciar el envío."
      />
    );
  }
  if (status === 'cancelado' || status === 'devuelto') {
    return (
      <Notice
        icon="close-circle-outline"
        color={colors.danger}
        text={status === 'cancelado' ? 'Este pedido fue cancelado.' : 'Este pedido fue devuelto.'}
      />
    );
  }

  const reached = STAGE_REACHED[status] ?? 0;
  const hasTracking = Boolean(order.carrier || order.trackingNumber);

  return (
    <Section label="Seguimiento">
      {STAGES.map((label, i) => {
        const done = i <= reached;
        const current = i === reached && status !== 'entregado';
        const last = i === STAGES.length - 1;
        return (
          <View key={label} style={styles.stepRow}>
            <View style={styles.stepRail}>
              <View style={[styles.stepDot, done && styles.stepDotDone, current && styles.stepDotCurrent]}>
                {done && !current ? <Ionicons name="checkmark" size={10} color="#FFFFFF" /> : null}
              </View>
              {!last ? <View style={[styles.stepLine, i < reached && styles.stepLineDone]} /> : null}
            </View>
            <Text style={[styles.stepLabel, !done && styles.stepLabelPending, current && styles.stepLabelCurrent]}>
              {label}
            </Text>
          </View>
        );
      })}

      {hasTracking ? (
        <View style={styles.trackingBox}>
          <View style={styles.trackingInfo}>
            <Text style={styles.trackingLabel}>Transportadora</Text>
            <Text style={styles.trackingValue}>{order.carrier ?? 'Por confirmar'}</Text>
            <Text style={styles.trackingLabel}>Número de guía</Text>
            <Text style={styles.trackingValue}>{order.trackingNumber ?? 'Por confirmar'}</Text>
          </View>
          {order.trackingNumber ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Compartir número de guía"
              onPress={() => {
                Haptics.selectionAsync().catch(() => undefined);
                Share.share({
                  message: `Guía ${order.trackingNumber} · ${order.carrier ?? 'Transportadora'} · Pedido #${order.orderNumber}`,
                }).catch(() => undefined);
              }}
              style={styles.shareBtn}
            >
              <Ionicons name="share-outline" size={16} color={colors.accent} />
              <Text style={styles.shareText}>Compartir</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </Section>
  );
}

function ReviewPanel({ onSubmitted }: { onSubmitted: () => void }) {
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState('');

  const pick = (n: number) => {
    Haptics.selectionAsync().catch(() => undefined);
    setStars(n);
  };

  return (
    <Section label="Tu opinión">
      <View style={styles.starsRow}>
        {[1, 2, 3, 4, 5].map((n) => (
          <Pressable
            key={n}
            accessibilityRole="button"
            accessibilityLabel={`${n} ${n === 1 ? 'estrella' : 'estrellas'}`}
            onPress={() => pick(n)}
            hitSlop={6}
          >
            <Ionicons
              name={n <= stars ? 'star' : 'star-outline'}
              size={32}
              color={n <= stars ? colors.accent : colors.textMuted}
            />
          </Pressable>
        ))}
      </View>
      <TextInput
        value={comment}
        onChangeText={setComment}
        placeholder="Cuéntanos qué te pareció (opcional)"
        placeholderTextColor={colors.textMuted}
        multiline
        maxLength={500}
        style={styles.textArea}
      />
      <PrimaryButton
        title="Enviar reseña"
        disabled={stars === 0}
        onPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
          onSubmitted();
        }}
      />
    </Section>
  );
}

function ReturnPanel({ onSubmitted }: { onSubmitted: () => void }) {
  const [reason, setReason] = useState<string | null>(null);
  const [notes, setNotes] = useState('');

  return (
    <Section label="Cambio / Devolución">
      <Notice
        icon="pricetag-outline"
        color={colors.accent}
        text="Tienes 30 días desde la entrega para cambios o devoluciones. La prenda debe estar sin uso y con las etiquetas puestas."
      />
      <View style={styles.reasons}>
        {RETURN_REASONS.map((r) => {
          const active = reason === r;
          return (
            <Pressable
              key={r}
              accessibilityRole="radio"
              accessibilityState={{ selected: active }}
              onPress={() => {
                Haptics.selectionAsync().catch(() => undefined);
                setReason(r);
              }}
              style={[styles.reason, active && styles.reasonActive]}
            >
              <Ionicons
                name={active ? 'radio-button-on' : 'radio-button-off'}
                size={18}
                color={active ? colors.accent : colors.textMuted}
              />
              <Text style={styles.reasonText}>{r}</Text>
            </Pressable>
          );
        })}
      </View>
      <TextInput
        value={notes}
        onChangeText={setNotes}
        placeholder="Notas adicionales (opcional)"
        placeholderTextColor={colors.textMuted}
        multiline
        maxLength={500}
        style={styles.textArea}
      />
      <PrimaryButton
        title="Solicitar cambio"
        disabled={!reason}
        onPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
          onSubmitted();
        }}
      />
    </Section>
  );
}

function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionLabel}>{label}</Text>
      {children}
    </View>
  );
}

function Row({
  label,
  value,
  strong,
  valueColor,
}: {
  label: string;
  value: string;
  strong?: boolean;
  valueColor?: string;
}) {
  return (
    <View style={styles.row}>
      <Text style={[styles.rowLabel, strong && styles.rowStrong]}>{label}</Text>
      <Text style={[styles.rowValue, strong && styles.rowStrong, valueColor ? { color: valueColor } : null]}>
        {value}
      </Text>
    </View>
  );
}

function Notice({
  icon,
  color,
  text,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  color: string;
  text: string;
}) {
  return (
    <View style={[styles.notice, { borderColor: color }]}>
      <Ionicons name={icon} size={18} color={color} />
      <Text style={styles.noticeText}>{text}</Text>
    </View>
  );
}

function ActionButton({
  icon,
  label,
  onPress,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.actionBtn}>
      <Ionicons name={icon} size={18} color={colors.accent} />
      <Text style={styles.actionText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  modalRoot: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0, 0, 0, 0.5)' },
  sheet: {
    maxHeight: '88%',
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    overflow: 'hidden',
    borderTopWidth: 1,
    borderColor: colors.glassBorder,
  },
  sheetOverlay: { ...fill, backgroundColor: 'rgba(5, 10, 22, 0.92)' },
  sheetSafe: { flexShrink: 1 },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.25)',
    marginTop: spacing.sm,
    marginBottom: spacing.sm,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.md,
  },
  headerInfo: { flex: 1 },
  title: { color: colors.textPrimary, fontFamily: fonts.display, fontSize: 19 },
  meta: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
  backRow: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  backText: { color: colors.accent, fontFamily: fonts.bodyMedium, fontSize: 14 },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  badgeDot: { width: 6, height: 6, borderRadius: 3 },
  badgeText: { fontFamily: fonts.bodyMedium, fontSize: 11.5 },
  body: { paddingHorizontal: spacing.xl, paddingBottom: spacing.xxl, gap: spacing.md },
  section: {
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    backgroundColor: colors.glassFill,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  sectionLabel: {
    color: colors.textSecondary,
    fontFamily: fonts.bodyBold,
    fontSize: 11,
    letterSpacing: 1,
    textTransform: 'uppercase',
    marginBottom: 2,
  },
  notice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    backgroundColor: colors.glassFill,
  },
  noticeText: { flex: 1, color: colors.textSecondary, fontFamily: fonts.body, fontSize: 13, lineHeight: 19 },
  stepRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 30 },
  stepRail: { width: 16, alignItems: 'center' },
  stepDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: colors.textMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepDotDone: { backgroundColor: colors.accentButton, borderColor: colors.accentButton },
  stepDotCurrent: { backgroundColor: colors.accent, borderColor: colors.accent, width: 16, height: 16, borderRadius: 8 },
  stepLine: { position: 'absolute', top: 16, width: 1, height: 18, backgroundColor: colors.textMuted },
  stepLineDone: { backgroundColor: colors.accentButton },
  stepLabel: { color: colors.textPrimary, fontFamily: fonts.bodyMedium, fontSize: 14 },
  stepLabelPending: { color: colors.textMuted },
  stepLabelCurrent: { color: colors.accent, fontFamily: fonts.bodyBold },
  trackingBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginTop: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.accentBorder,
    backgroundColor: colors.accentSoft,
  },
  trackingInfo: { flex: 1, gap: 2 },
  trackingLabel: { color: colors.textMuted, fontSize: 11 },
  trackingValue: { color: colors.textPrimary, fontFamily: fonts.bodyBold, fontSize: 14 },
  shareBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.accentBorder,
  },
  shareText: { color: colors.accent, fontFamily: fonts.bodyMedium, fontSize: 13 },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  itemImage: { width: 56, aspectRatio: 3 / 4, borderRadius: radius.sm, overflow: 'hidden' },
  fill: { width: '100%', height: '100%' },
  itemInfo: { flex: 1, gap: 2 },
  itemName: { color: colors.textPrimary, fontFamily: fonts.bodyMedium, fontSize: 14 },
  itemMeta: { color: colors.textMuted, fontSize: 12 },
  itemTotal: { color: colors.accent, fontFamily: fonts.bodyBold, fontSize: 14 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: spacing.md },
  rowLabel: { color: colors.textSecondary, fontSize: 13.5 },
  rowValue: { color: colors.textPrimary, fontSize: 13.5, flexShrink: 1, textAlign: 'right' },
  rowStrong: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.textPrimary },
  divider: { height: 1, backgroundColor: colors.glassBorder, marginVertical: 2 },
  actions: { flexDirection: 'row', gap: spacing.sm },
  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 48,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.accentBorder,
    backgroundColor: colors.accentSoft,
    paddingHorizontal: spacing.sm,
  },
  actionText: { color: colors.accent, fontFamily: fonts.bodyMedium, fontSize: 13 },
  starsRow: { flexDirection: 'row', justifyContent: 'center', gap: spacing.sm, paddingVertical: spacing.sm },
  textArea: {
    minHeight: 84,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    backgroundColor: colors.glassFill,
    color: colors.textPrimary,
    fontFamily: fonts.body,
    fontSize: 14,
    textAlignVertical: 'top',
  },
  reasons: { gap: spacing.sm },
  reason: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.glassBorder,
  },
  reasonActive: { borderColor: colors.accentBorder, backgroundColor: colors.accentSoft },
  reasonText: { color: colors.textPrimary, fontFamily: fonts.body, fontSize: 14 },
});
