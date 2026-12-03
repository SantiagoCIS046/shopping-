import React from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { formatHour, STORE, storeOpenNow } from '../shop/storeInfo';
import { colors, fonts, radius, spacing } from '../shop/tokens';

type Props = {
  onOpenLegal: () => void;
};

const LINKS = ['Sobre nosotros', 'Guía de tallas', 'Envíos y devoluciones', 'Términos y privacidad'];
const PAYMENTS = ['Wompi', 'Visa', 'Mastercard', 'Nequi', 'PSE'];
const SOCIALS: Array<{ icon: React.ComponentProps<typeof Ionicons>['name']; label: string; url: string }> = [
  { icon: 'logo-instagram', label: 'Instagram', url: STORE.social.instagram },
  { icon: 'logo-tiktok', label: 'TikTok', url: STORE.social.tiktok },
  { icon: 'logo-facebook', label: 'Facebook', url: STORE.social.facebook },
  { icon: 'logo-whatsapp', label: 'WhatsApp', url: `https://wa.me/${STORE.whatsappNumber}` },
];

/** Pie de la tienda: local físico, horarios, contacto, enlaces legales, redes y pagos. */
export function StoreFooter({ onOpenLegal }: Props) {
  const open = storeOpenNow();
  const weekday = STORE.hours.weekdays;
  const saturday = STORE.hours.saturday;
  const sunday = STORE.hours.sunday;

  const openMaps = () =>
    Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(STORE.mapsQuery)}`);
  const openWhatsApp = () => Linking.openURL(`https://wa.me/${STORE.whatsappNumber}`);

  return (
    <View style={styles.footer}>
      <Text style={styles.brand}>{STORE.name}</Text>
      <Text style={styles.city}>{STORE.city}</Text>

      <View style={styles.statusRow}>
        <View style={[styles.dot, open ? styles.dotOpen : styles.dotClosed]} />
        <Text style={styles.statusText}>{open ? 'Abierto ahora' : 'Cerrado ahora'}</Text>
      </View>

      <View style={styles.block}>
        <Text style={styles.label}>Local</Text>
        <Text style={styles.text}>{STORE.address}</Text>
        <Text style={styles.text}>{STORE.city}</Text>
      </View>

      <View style={styles.block}>
        <Text style={styles.label}>Horario</Text>
        <Text style={styles.text}>
          Lun – Vie {formatHour(weekday.open)} – {formatHour(weekday.close)}
        </Text>
        <Text style={styles.text}>
          Sáb {saturday ? `${formatHour(saturday.open)} – ${formatHour(saturday.close)}` : 'cerrado'}
        </Text>
        <Text style={styles.text}>
          Dom {sunday ? `${formatHour(sunday.open)} – ${formatHour(sunday.close)}` : 'cerrado'}
        </Text>
      </View>

      <View style={styles.actions}>
        <Pressable accessibilityRole="button" onPress={openMaps} style={styles.action}>
          <Ionicons name="navigate-outline" size={16} color={colors.accent} />
          <Text style={styles.actionText}>Cómo llegar</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={openWhatsApp} style={styles.action}>
          <Ionicons name="logo-whatsapp" size={16} color={colors.success} />
          <Text style={styles.actionText}>WhatsApp directo</Text>
        </Pressable>
      </View>

      <View style={styles.links}>
        {LINKS.map((label) => (
          <Pressable key={label} accessibilityRole="link" onPress={onOpenLegal} hitSlop={6}>
            <Text style={styles.link}>{label}</Text>
          </Pressable>
        ))}
      </View>

      <View style={styles.socials}>
        {SOCIALS.map((s) => (
          <Pressable
            key={s.label}
            accessibilityRole="link"
            accessibilityLabel={s.label}
            onPress={() => Linking.openURL(s.url)}
            style={styles.social}
          >
            <Ionicons name={s.icon} size={18} color={colors.textPrimary} />
          </Pressable>
        ))}
      </View>

      <View style={styles.payments}>
        {PAYMENTS.map((p) => (
          <View key={p} style={styles.payChip}>
            <Text style={styles.payText}>{p}</Text>
          </View>
        ))}
      </View>

      <Text style={styles.copy}>© {new Date().getFullYear()} {STORE.name}. Todos los derechos reservados.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  footer: {
    marginTop: spacing.xxl,
    marginHorizontal: -spacing.lg,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.xxl,
    paddingBottom: spacing.xl,
    gap: spacing.md,
    borderTopWidth: 1,
    borderColor: colors.glassBorder,
    backgroundColor: colors.bgElevated,
  },
  brand: { color: colors.textPrimary, fontFamily: fonts.display, fontSize: 22, letterSpacing: 2 },
  city: { color: colors.textSecondary, fontFamily: fonts.body, fontSize: 13, marginTop: -spacing.sm },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  dotOpen: { backgroundColor: colors.success },
  dotClosed: { backgroundColor: colors.danger },
  statusText: { color: colors.textPrimary, fontFamily: fonts.bodyMedium, fontSize: 13 },
  block: { gap: 2 },
  label: {
    color: colors.textMuted,
    fontFamily: fonts.bodyMedium,
    fontSize: 11,
    letterSpacing: 1,
    textTransform: 'uppercase',
    marginBottom: 2,
  },
  text: { color: colors.textSecondary, fontFamily: fonts.body, fontSize: 13, lineHeight: 19 },
  actions: { flexDirection: 'row', gap: spacing.sm },
  action: {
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
  actionText: { color: colors.textPrimary, fontFamily: fonts.bodyMedium, fontSize: 13 },
  links: { gap: spacing.sm, marginTop: spacing.sm },
  link: { color: colors.textSecondary, fontFamily: fonts.body, fontSize: 13 },
  socials: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.sm },
  social: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  payments: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: spacing.sm },
  payChip: {
    paddingHorizontal: 10,
    height: 26,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    justifyContent: 'center',
  },
  payText: { color: colors.textSecondary, fontFamily: fonts.bodyMedium, fontSize: 11 },
  copy: { color: colors.textMuted, fontFamily: fonts.body, fontSize: 11, marginTop: spacing.sm },
});
