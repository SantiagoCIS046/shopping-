import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/types';
import { AuthBackdrop } from '../components/AuthBackdrop';
import { AdminPanel } from '../components/AdminPanel';
import { GlassCard } from '../components/GlassCard';
import { GlassToast } from '../components/GlassToast';
import { ProductImage } from '../components/ProductImage';
import {
  AddressesSheet,
  CouponsSheet,
  EditProfileSheet,
  HelpSheet,
  LogoutSheet,
  MeasurementsSheet,
  MemberPassSheet,
  NotificationsSheet,
  PaymentMethodsSheet,
} from '../components/ProfileSheets';
import { useAuth } from '../context/AuthContext';
import { useCart, CartItem } from '../context/CartContext';
import { listOrders, OrderHistoryItem } from '../api/orders';
import { formatCOP, Product, products } from '../data/products';
import { COUPONS } from '../shop/coupons';
import { IN_PROGRESS_STATUSES } from '../shop/orderStatus';
import { pointsFromOrders, tierProgress } from '../shop/loyalty';
import {
  DEFAULT_MEASUREMENTS,
  DEFAULT_NOTIFICATIONS,
  loadMeasurements,
  loadNotifications,
  Measurements,
  NotificationPrefs,
  saveMeasurements,
  saveNotifications,
} from '../shop/profilePrefs';
import { VISTA_ENABLED } from '../config';
import { colors, fonts, radius, spacing, tabBarSpacing } from '../shop/tokens';

type SheetKey = 'edit' | 'measure' | 'addresses' | 'payments' | 'notifications' | 'help' | 'coupons' | 'pass' | 'logout';

/**
 * Mi cuenta: cabecera con pase y ajustes, tarjeta VIP con puntos reales del
 * historial, métricas, tallas, favoritos (los guardados del carrito) y la lista
 * de opciones de la cuenta, cada una en su propio bottom-sheet.
 */
export function ProfileScreen({ onSignedOut }: { onSignedOut: () => void }) {
  const { user, signOut } = useAuth();
  const { saved, moveToCart } = useCart();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [accountY, setAccountY] = useState(0);

  const [orders, setOrders] = useState<OrderHistoryItem[] | null>(null);
  const [nameOverride, setNameOverride] = useState<string | null>(null);
  const [measurements, setMeasurements] = useState<Measurements>(DEFAULT_MEASUREMENTS);
  const [notifications, setNotifications] = useState<NotificationPrefs>(DEFAULT_NOTIFICATIONS);
  const [sheet, setSheet] = useState<SheetKey | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    listOrders()
      .then((d) => setOrders(d.orders))
      .catch(() => setOrders([]));
    loadMeasurements().then(setMeasurements);
    loadNotifications().then(setNotifications);
  }, []);

  const name = nameOverride ?? user?.name ?? '';
  const initial = name.trim().charAt(0).toUpperCase() || '?';
  const handle = `@${(user?.email?.split('@')[0] ?? 'cliente').toLowerCase().replace(/[^a-z0-9_.]/g, '')}`;

  const points = useMemo(() => pointsFromOrders(orders ?? []), [orders]);
  const tier = tierProgress(points);
  const inProgress = (orders ?? []).filter((o) => IN_PROGRESS_STATUSES.includes(o.status)).length;
  const memberCode = `${tier.current.id === 'black' ? 'AB' : 'IG'}-${(user?.id ?? '').slice(-6).toUpperCase()}`;
  const couponCount = Object.keys(COUPONS).length;

  const openAccount = () => scrollRef.current?.scrollTo({ y: accountY, animated: true });

  const confirmLogout = async () => {
    setSheet(null);
    await signOut();
    setToast('Sesión cerrada');
    setTimeout(onSignedOut, 700);
  };

  const favoriteToCart = (item: CartItem) => {
    moveToCart(item.productId, item.size);
    setToast(`${item.name} está en tu bolsa`);
  };

  return (
    <View style={styles.root}>
      <AuthBackdrop intensity={70} />

      <SafeAreaView style={styles.safe} edges={[]}>
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
        >
          {/* Encabezado: pase de miembro y configuración */}
          <View style={styles.header}>
            <Text style={styles.title}>Mi cuenta</Text>
            <View style={styles.headerActions}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Pase de miembro"
                onPress={() => setSheet('pass')}
                style={styles.circleBtn}
              >
                <Ionicons name="qr-code-outline" size={18} color="#FFFFFF" />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Configuración"
                onPress={openAccount}
                style={styles.circleBtn}
              >
                <Ionicons name="settings-outline" size={18} color="#FFFFFF" />
              </Pressable>
            </View>
          </View>

          {/* Cabecera de usuario */}
          <GlassCard>
            <View style={styles.userRow}>
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>{initial}</Text>
              </View>
              <View style={styles.userInfo}>
                <Text style={styles.name} numberOfLines={1}>
                  {name}
                </Text>
                <Text style={styles.handle} numberOfLines={1}>
                  {handle}
                </Text>
                <Text style={styles.email} numberOfLines={1}>
                  {user?.email ?? ''}
                </Text>
              </View>
            </View>
            <Pressable accessibilityRole="button" onPress={() => setSheet('edit')} style={styles.editBtn}>
              <Ionicons name="create-outline" size={15} color={colors.accent} />
              <Text style={styles.editText}>Editar perfil</Text>
            </Pressable>
          </GlassCard>

          {/* Tarjeta VIP: única superficie con dorado */}
          <Pressable accessibilityRole="button" onPress={() => setSheet('pass')} style={styles.vip}>
            <View style={styles.vipTop}>
              <View>
                <Text style={styles.vipLabel}>MIEMBRO</Text>
                <Text style={styles.vipTier}>{tier.current.name}</Text>
              </View>
              <Text style={styles.vipPoints}>{points.toLocaleString('es-CO')} pts</Text>
            </View>
            <View style={styles.vipTrack}>
              <View style={[styles.vipFill, { width: `${Math.round(tier.progress * 100)}%` }]} />
            </View>
            <Text style={styles.vipNext}>
              {tier.next
                ? `Te faltan ${tier.remaining.toLocaleString('es-CO')} pts para ${tier.next.name}`
                : 'Tienes el nivel máximo'}
            </Text>
          </Pressable>

          {/* Métricas */}
          <View style={styles.metrics}>
            <Metric icon="time-outline" label="En curso" value={inProgress} onPress={() => navigation.navigate('Orders')} />
            <Metric
              icon="bookmark-outline"
              label="Guardados"
              value={saved.length}
              onPress={() => navigation.navigate('Main', { screen: 'Carrito' })}
            />
            <Metric icon="pricetag-outline" label="Cupones" value={couponCount} onPress={() => setSheet('coupons')} />
          </View>

          {/* Mis tallas */}
          <GlassCard>
            <SectionTitle icon="resize-outline" label="Mis tallas" />
            <View style={styles.sizesGrid}>
              <SizeCell label="Superior" value={measurements.top} />
              <SizeCell label="Inferior" value={measurements.bottom} />
              <SizeCell label="Calzado" value={measurements.shoe} />
              <SizeCell label="Fit" value={measurements.fit} />
            </View>
            <Text style={styles.muted}>
              {measurements.heightCm ? `${measurements.heightCm} cm` : 'Altura sin registrar'}
              {' · '}
              {measurements.weightKg ? `${measurements.weightKg} kg` : 'Peso sin registrar'}
            </Text>
            <View style={styles.actionsRow}>
              <Pressable accessibilityRole="button" onPress={() => setSheet('measure')} style={styles.pill}>
                <Text style={styles.pillText}>Editar medidas</Text>
              </Pressable>
              {VISTA_ENABLED ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => navigation.navigate('Main', { screen: 'Vista' })}
                  style={[styles.pill, styles.pillPrimary]}
                >
                  <Ionicons name="sparkles-outline" size={14} color={colors.textOnAccent} />
                  <Text style={[styles.pillText, styles.pillTextPrimary]}>Probador IA</Text>
                </Pressable>
              ) : null}
            </View>
          </GlassCard>

          {/* Favoritos recientes (los guardados del carrito) */}
          <View style={styles.favBlock}>
            <Text style={styles.sectionHeading}>Favoritos recientes</Text>
            {saved.length === 0 ? (
              <Text style={styles.muted}>Guarda prendas desde tu bolsa y aparecerán aquí.</Text>
            ) : (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.favRow}>
                {saved.map((item) => {
                  const product = products.find((p) => p.id === item.productId);
                  return (
                    <View key={`${item.productId}-${item.size}`} style={styles.favCard}>
                      <ProductImage product={productOf(item, product)} style={styles.favImage} iconSize={24} />
                      <Text style={styles.favName} numberOfLines={1}>
                        {item.name}
                      </Text>
                      <Text style={styles.favPrice}>{formatCOP(item.price)}</Text>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Mover ${item.name} al carrito`}
                        onPress={() => favoriteToCart(item)}
                        style={styles.favBtn}
                      >
                        <Ionicons name="bag-add-outline" size={14} color={colors.textOnAccent} />
                        <Text style={styles.favBtnText}>Al carrito</Text>
                      </Pressable>
                    </View>
                  );
                })}
              </ScrollView>
            )}
          </View>

          {/* Cuenta */}
          <View onLayout={(e) => setAccountY(e.nativeEvent.layout.y)}>
            <GlassCard>
              <SectionTitle icon="person-circle-outline" label="Mi cuenta" />
              <Row icon="receipt-outline" label="Mis pedidos" onPress={() => navigation.navigate('Orders')} />
              <Divider />
              <Row icon="location-outline" label="Mis direcciones" onPress={() => setSheet('addresses')} />
              <Divider />
              <Row icon="card-outline" label="Métodos de pago" onPress={() => setSheet('payments')} />
              <Divider />
              <Row icon="notifications-outline" label="Notificaciones" onPress={() => setSheet('notifications')} />
              <Divider />
              <Row icon="help-circle-outline" label="Centro de ayuda" onPress={() => setSheet('help')} />
              <Divider />
              <Row icon="document-text-outline" label="Legal y políticas" onPress={() => navigation.navigate('Legal')} />
            </GlassCard>
          </View>

          {user?.isAdmin ? <AdminPanel /> : null}

          <Pressable accessibilityRole="button" onPress={() => setSheet('logout')} style={styles.signOut}>
            <Ionicons name="log-out-outline" size={19} color={colors.danger} />
            <Text style={styles.signOutText}>Cerrar sesión</Text>
          </Pressable>
        </ScrollView>
      </SafeAreaView>

      <EditProfileSheet
        visible={sheet === 'edit'}
        onClose={() => setSheet(null)}
        currentName={name}
        onNameSaved={(n) => {
          setNameOverride(n);
          setToast('Nombre actualizado');
        }}
      />
      <MeasurementsSheet
        visible={sheet === 'measure'}
        onClose={() => setSheet(null)}
        value={measurements}
        onSave={async (m) => {
          await saveMeasurements(m);
          setMeasurements(m);
          setToast('Medidas guardadas');
        }}
      />
      <AddressesSheet
        visible={sheet === 'addresses'}
        onClose={() => setSheet(null)}
        onSaved={() => setToast('Dirección guardada')}
      />
      <PaymentMethodsSheet visible={sheet === 'payments'} onClose={() => setSheet(null)} />
      <NotificationsSheet
        visible={sheet === 'notifications'}
        onClose={() => setSheet(null)}
        value={notifications}
        onChange={(p) => {
          setNotifications(p);
          saveNotifications(p).catch(() => undefined);
        }}
      />
      <HelpSheet visible={sheet === 'help'} onClose={() => setSheet(null)} />
      <CouponsSheet visible={sheet === 'coupons'} onClose={() => setSheet(null)} />
      <MemberPassSheet
        visible={sheet === 'pass'}
        onClose={() => setSheet(null)}
        tierName={tier.current.name}
        points={points}
        memberCode={memberCode}
        name={name}
      />
      <LogoutSheet visible={sheet === 'logout'} onClose={() => setSheet(null)} onConfirm={confirmLogout} />

      <GlassToast message={toast} onHide={() => setToast(null)} bottom={tabBarSpacing + 24} />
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

function Metric({
  icon,
  label,
  value,
  onPress,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  value: number;
  onPress: () => void;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${value}`} onPress={onPress} style={styles.metric}>
      <Ionicons name={icon} size={16} color={colors.accent} />
      <Text style={styles.metricValue}>{value}</Text>
      <Text style={styles.metricLabel}>{label}</Text>
    </Pressable>
  );
}

function SizeCell({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.sizeCell}>
      <Text style={styles.sizeLabel}>{label}</Text>
      <Text style={styles.sizeValue}>{value}</Text>
    </View>
  );
}

function SectionTitle({ icon, label }: { icon: React.ComponentProps<typeof Ionicons>['name']; label: string }) {
  return (
    <View style={styles.sectionTitle}>
      <Ionicons name={icon} size={17} color={colors.textSecondary} />
      <Text style={styles.sectionTitleText}>{label}</Text>
    </View>
  );
}

function Row({
  icon,
  label,
  onPress,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.row}>
      <Ionicons name={icon} size={17} color={colors.textSecondary} />
      <Text style={styles.rowLabel}>{label}</Text>
      <Ionicons name="chevron-forward" size={14} color={colors.textMuted} />
    </Pressable>
  );
}

function Divider() {
  return <View style={styles.divider} />;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  safe: { flex: 1 },
  content: { paddingHorizontal: spacing.xl, paddingBottom: tabBarSpacing + spacing.xxl, gap: spacing.md, paddingTop: spacing.sm },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { color: colors.textPrimary, fontFamily: fonts.display, fontSize: 24 },
  headerActions: { flexDirection: 'row', gap: spacing.sm },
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
  userRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  avatar: {
    width: 62,
    height: 62,
    borderRadius: 31,
    backgroundColor: colors.accentButton,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: colors.textOnAccent, fontFamily: fonts.bodyBold, fontSize: 24 },
  userInfo: { flex: 1, gap: 2 },
  name: { color: colors.textPrimary, fontFamily: fonts.bodyBold, fontSize: 18 },
  handle: { color: colors.accent, fontFamily: fonts.bodyMedium, fontSize: 13 },
  email: { color: colors.textMuted, fontFamily: fonts.body, fontSize: 12 },
  editBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    marginTop: spacing.md,
    paddingHorizontal: 12,
    height: 34,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.accentBorder,
    backgroundColor: colors.accentSoft,
  },
  editText: { color: colors.accent, fontFamily: fonts.bodyMedium, fontSize: 13 },
  vip: {
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: '#C5A059',
    backgroundColor: 'rgba(197, 160, 89, 0.08)',
    padding: spacing.lg,
    gap: spacing.md,
  },
  vipTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' },
  vipLabel: { color: '#C5A059', fontFamily: fonts.bodyBold, fontSize: 10.5, letterSpacing: 2 },
  vipTier: { color: colors.textPrimary, fontFamily: fonts.display, fontSize: 20, marginTop: 2 },
  vipPoints: { color: '#C5A059', fontFamily: fonts.bodyBold, fontSize: 15 },
  vipTrack: { height: 6, borderRadius: 3, backgroundColor: 'rgba(197, 160, 89, 0.18)', overflow: 'hidden' },
  vipFill: { height: 6, borderRadius: 3, backgroundColor: '#C5A059' },
  vipNext: { color: colors.textSecondary, fontFamily: fonts.body, fontSize: 12.5 },
  metrics: { flexDirection: 'row', gap: spacing.sm },
  metric: {
    flex: 1,
    alignItems: 'flex-start',
    gap: 4,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    backgroundColor: colors.glassFill,
  },
  metricValue: { color: colors.textPrimary, fontFamily: fonts.bodyBold, fontSize: 20 },
  metricLabel: { color: colors.textMuted, fontFamily: fonts.body, fontSize: 12 },
  sectionTitle: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: spacing.md },
  sectionTitleText: { color: colors.textPrimary, fontFamily: fonts.bodyBold, fontSize: 15, flex: 1 },
  sectionHeading: { color: colors.textPrimary, fontFamily: fonts.display, fontSize: 18, marginBottom: spacing.sm },
  sizesGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.sm },
  sizeCell: {
    width: '47%',
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    backgroundColor: colors.glassFill,
  },
  sizeLabel: { color: colors.textMuted, fontSize: 11 },
  sizeValue: { color: colors.textPrimary, fontFamily: fonts.bodyBold, fontSize: 17, marginTop: 2 },
  muted: { color: colors.textMuted, fontFamily: fonts.body, fontSize: 12.5 },
  actionsRow: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 36,
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.accentBorder,
    backgroundColor: colors.accentSoft,
  },
  pillPrimary: { backgroundColor: colors.accentButton, borderColor: colors.accentButton },
  pillText: { color: colors.accent, fontFamily: fonts.bodyMedium, fontSize: 13 },
  pillTextPrimary: { color: colors.textOnAccent },
  favBlock: { gap: spacing.xs },
  favRow: { gap: spacing.md, paddingRight: spacing.md },
  favCard: { width: 132, gap: 6 },
  favImage: { width: 132, height: 176, borderRadius: radius.md },
  favName: { color: colors.textPrimary, fontFamily: fonts.bodyMedium, fontSize: 12.5 },
  favPrice: { color: colors.accent, fontFamily: fonts.bodyBold, fontSize: 12.5 },
  favBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    height: 30,
    borderRadius: radius.pill,
    backgroundColor: colors.accentButton,
  },
  favBtnText: { color: colors.textOnAccent, fontFamily: fonts.bodyBold, fontSize: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  rowLabel: { color: colors.textPrimary, fontFamily: fonts.body, fontSize: 14.5, flex: 1 },
  divider: { height: 1, backgroundColor: colors.glassBorder },
  signOut: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 54,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: 'rgba(226, 118, 107, 0.35)',
    backgroundColor: 'rgba(226, 118, 107, 0.10)',
  },
  signOutText: { color: colors.danger, fontFamily: fonts.bodyBold, fontSize: 15 },
});
