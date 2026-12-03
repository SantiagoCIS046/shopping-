import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BlurView } from 'expo-blur';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { GlassInput } from './GlassInput';
import { SecureGlassInput } from './SecureGlassInput';
import { PrimaryButton } from './PrimaryButton';
import { api } from '../api/client';
import { DocType } from '../api/orders';
import { getProfile, saveProfile } from '../api/profile';
import { COUPONS } from '../shop/coupons';
import { Fit, Measurements, NotificationPrefs } from '../shop/profilePrefs';
import { colors, fonts, radius, spacing } from '../shop/tokens';
import { fill } from '../theme';

/* ------------------------------------------------------------------ */
/* Marco común                                                          */
/* ------------------------------------------------------------------ */

/**
 * Sheet como overlay dentro de la propia pantalla (sin Modal). Un Modal de RN
 * vive en otra ventana y no reacciona al teclado; aquí el KeyboardAvoidingView
 * de la pantalla sí sube el sheet y su ScrollView permite llegar a los campos.
 */
function SheetFrame({
  visible,
  title,
  onClose,
  children,
}: {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  // El botón atrás de Android cierra el sheet en lugar de salir de la pantalla.
  useEffect(() => {
    if (!visible) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [visible, onClose]);

  if (!visible) return null;

  return (
    <KeyboardAvoidingView
      style={[styles.modalRoot, StyleSheet.absoluteFill, styles.overlay]}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Cerrar" />
        <View style={styles.sheet}>
          <BlurView intensity={50} tint="dark" style={fill} />
          <View style={styles.sheetOverlay} />
          <SafeAreaView edges={['bottom']} style={styles.sheetSafe}>
            <View style={styles.handle} />
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>{title}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Cerrar" onPress={onClose} hitSlop={10}>
                <Ionicons name="close" size={22} color={colors.textSecondary} />
              </Pressable>
            </View>
            <ScrollView
              contentContainerStyle={styles.sheetBody}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {children}
            </ScrollView>
          </SafeAreaView>
        </View>
    </KeyboardAvoidingView>
  );
}

function Feedback({ text, error }: { text: string | null; error?: boolean }) {
  if (!text) return null;
  return <Text style={[styles.feedback, error && { color: colors.danger }]}>{text}</Text>;
}

function Label({ children }: { children: string }) {
  return <Text style={styles.label}>{children}</Text>;
}

function Chip({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={() => {
        Haptics.selectionAsync().catch(() => undefined);
        onPress();
      }}
      style={[styles.chip, active && styles.chipActive]}
    >
      <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
    </Pressable>
  );
}

/* ------------------------------------------------------------------ */
/* Editar perfil: nombre y contraseña                                  */
/* ------------------------------------------------------------------ */

export function EditProfileSheet({
  visible,
  onClose,
  currentName,
  onNameSaved,
}: {
  visible: boolean;
  onClose: () => void;
  currentName: string;
  onNameSaved: (name: string) => void;
}) {
  const [name, setName] = useState(currentName);
  const [savingName, setSavingName] = useState(false);
  const [nameMsg, setNameMsg] = useState<{ text: string; error: boolean } | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordMsg, setPasswordMsg] = useState<{ text: string; error: boolean } | null>(null);

  useEffect(() => {
    if (visible) setName(currentName);
  }, [visible, currentName]);

  const saveName = async () => {
    setNameMsg(null);
    if (name.trim().length < 2) {
      setNameMsg({ text: 'El nombre debe tener al menos 2 caracteres', error: true });
      return;
    }
    setSavingName(true);
    try {
      await api('/auth/profile', { method: 'PATCH', body: { name: name.trim() } });
      onNameSaved(name.trim());
      setNameMsg({ text: 'Nombre actualizado', error: false });
    } catch (err) {
      setNameMsg({ text: err instanceof Error ? err.message : 'No pudimos guardar el nombre', error: true });
    } finally {
      setSavingName(false);
    }
  };

  const changePassword = async () => {
    setPasswordMsg(null);
    if (newPassword.length < 8 || newPassword.length > 64) {
      setPasswordMsg({ text: 'La nueva contraseña debe tener entre 8 y 64 caracteres', error: true });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordMsg({ text: 'Las contraseñas nuevas no coinciden', error: true });
      return;
    }
    setSavingPassword(true);
    try {
      await api('/auth/change-password', { method: 'POST', body: { currentPassword, newPassword } });
      setPasswordMsg({ text: 'Contraseña actualizada. Vuelve a iniciar sesión la próxima vez.', error: false });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setPasswordMsg({ text: err instanceof Error ? err.message : 'No pudimos cambiar la contraseña', error: true });
    } finally {
      setSavingPassword(false);
    }
  };

  return (
    <SheetFrame visible={visible} title="Editar perfil" onClose={onClose}>
      <Label>Nombre completo</Label>
      <GlassInput value={name} onChangeText={setName} autoCapitalize="words" textContentType="name" style={styles.field} />
      <Feedback text={nameMsg?.text ?? null} error={nameMsg?.error} />
      <PrimaryButton title="Guardar nombre" onPress={saveName} loading={savingName} />

      <View style={styles.divider} />

      <Label>Cambiar contraseña</Label>
      <SecureGlassInput
        value={currentPassword}
        onChangeText={setCurrentPassword}
        placeholder="Contraseña actual"
        textContentType="password"
        style={styles.field}
      />
      <SecureGlassInput
        value={newPassword}
        onChangeText={setNewPassword}
        placeholder="Contraseña nueva"
        textContentType="newPassword"
        style={styles.field}
      />
      <SecureGlassInput
        value={confirmPassword}
        onChangeText={setConfirmPassword}
        placeholder="Confirmar contraseña nueva"
        textContentType="newPassword"
        style={styles.field}
      />
      <Feedback text={passwordMsg?.text ?? null} error={passwordMsg?.error} />
      <PrimaryButton title="Actualizar contraseña" onPress={changePassword} loading={savingPassword} />
    </SheetFrame>
  );
}

/* ------------------------------------------------------------------ */
/* Mis tallas & medidas (se guardan en el dispositivo)                 */
/* ------------------------------------------------------------------ */

const FITS: Fit[] = ['Slim', 'Regular', 'Oversize'];

export function MeasurementsSheet({
  visible,
  onClose,
  value,
  onSave,
}: {
  visible: boolean;
  onClose: () => void;
  value: Measurements;
  onSave: (m: Measurements) => Promise<void>;
}) {
  const [draft, setDraft] = useState<Measurements>(value);
  const [msg, setMsg] = useState<{ text: string; error: boolean } | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (visible) {
      setDraft(value);
      setMsg(null);
    }
  }, [visible, value]);

  const set = <K extends keyof Measurements>(key: K, v: Measurements[K]) => setDraft((d) => ({ ...d, [key]: v }));

  const save = async () => {
    const h = Number(draft.heightCm);
    const w = Number(draft.weightKg);
    if (draft.heightCm && (!Number.isFinite(h) || h < 100 || h > 230)) {
      setMsg({ text: 'La altura debe estar entre 100 y 230 cm', error: true });
      return;
    }
    if (draft.weightKg && (!Number.isFinite(w) || w < 30 || w > 250)) {
      setMsg({ text: 'El peso debe estar entre 30 y 250 kg', error: true });
      return;
    }
    setSaving(true);
    try {
      await onSave(draft);
      onClose();
    } catch {
      setMsg({ text: 'No pudimos guardar tus medidas', error: true });
    } finally {
      setSaving(false);
    }
  };

  return (
    <SheetFrame visible={visible} title="Mis tallas y medidas" onClose={onClose}>
      <View style={styles.row2}>
        <View style={styles.half}>
          <Label>Altura (cm)</Label>
          <GlassInput value={draft.heightCm} onChangeText={(t) => set('heightCm', t)} keyboardType="number-pad" placeholder="170" style={styles.field} />
        </View>
        <View style={styles.half}>
          <Label>Peso (kg)</Label>
          <GlassInput value={draft.weightKg} onChangeText={(t) => set('weightKg', t)} keyboardType="number-pad" placeholder="68" style={styles.field} />
        </View>
      </View>

      <Label>Fit preferido</Label>
      <View style={styles.chipRow}>
        {FITS.map((f) => (
          <Chip key={f} label={f} active={draft.fit === f} onPress={() => set('fit', f)} />
        ))}
      </View>

      <Label>Tallas habituales</Label>
      <View style={styles.row3}>
        <View style={styles.third}>
          <Text style={styles.subLabel}>Superior</Text>
          <GlassInput value={draft.top} onChangeText={(t) => set('top', t.toUpperCase())} maxLength={3} style={styles.field} />
        </View>
        <View style={styles.third}>
          <Text style={styles.subLabel}>Inferior</Text>
          <GlassInput value={draft.bottom} onChangeText={(t) => set('bottom', t)} keyboardType="number-pad" maxLength={3} style={styles.field} />
        </View>
        <View style={styles.third}>
          <Text style={styles.subLabel}>Calzado</Text>
          <GlassInput value={draft.shoe} onChangeText={(t) => set('shoe', t)} keyboardType="number-pad" maxLength={3} style={styles.field} />
        </View>
      </View>

      <Feedback text={msg?.text ?? null} error={msg?.error} />
      <PrimaryButton title="Guardar medidas" onPress={save} loading={saving} />
    </SheetFrame>
  );
}

/* ------------------------------------------------------------------ */
/* Mis direcciones (datos de envío y documento del perfil)              */
/* ------------------------------------------------------------------ */

const DOC_TYPES: Array<{ id: DocType; label: string }> = [
  { id: 'CC', label: 'Cédula' },
  { id: 'CE', label: 'Extranjería' },
  { id: 'NIT', label: 'NIT' },
  { id: 'PAS', label: 'Pasaporte' },
];

export function AddressesSheet({ visible, onClose, onSaved }: { visible: boolean; onClose: () => void; onSaved: () => void }) {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ text: string; error: boolean } | null>(null);
  const [phone, setPhone] = useState('');
  const [docType, setDocType] = useState<DocType>('CC');
  const [docNumber, setDocNumber] = useState('');
  const [city, setCity] = useState('');
  const [address, setAddress] = useState('');
  const [neighborhood, setNeighborhood] = useState('');

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    setLoading(true);
    setMsg(null);
    getProfile()
      .then((u) => {
        if (cancelled) return;
        setPhone(u.phone ?? '');
        setDocType(u.docType ?? 'CC');
        setDocNumber(u.docNumber ?? '');
        setCity(u.address?.city ?? '');
        setAddress(u.address?.address ?? '');
        setNeighborhood(u.address?.neighborhood ?? '');
      })
      .catch(() => !cancelled && setMsg({ text: 'No pudimos cargar tus datos', error: true }))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [visible]);

  const save = async () => {
    setMsg(null);
    if (phone.replace(/\D/g, '').length < 7) return setMsg({ text: 'Escribe un teléfono de contacto', error: true });
    if (!/^[0-9A-Za-z]{5,20}$/.test(docNumber.replace(/[\s.-]/g, ''))) {
      return setMsg({ text: 'Escribe tu número de documento (sin puntos ni espacios)', error: true });
    }
    if (city.trim().length < 3) return setMsg({ text: 'Escribe tu ciudad', error: true });
    if (address.trim().length < 5) return setMsg({ text: 'Escribe la dirección de entrega', error: true });
    if (neighborhood.trim().length < 3) return setMsg({ text: 'Escribe el barrio', error: true });

    setSaving(true);
    try {
      await saveProfile({
        phone: phone.trim(),
        docType,
        docNumber: docNumber.trim().replace(/[\s.-]/g, ''),
        address: { city: city.trim(), address: address.trim(), neighborhood: neighborhood.trim() },
      });
      onSaved();
      onClose();
    } catch (err) {
      setMsg({ text: err instanceof Error ? err.message : 'No pudimos guardar tus datos', error: true });
    } finally {
      setSaving(false);
    }
  };

  return (
    <SheetFrame visible={visible} title="Mis direcciones" onClose={onClose}>
      {loading ? (
        <ActivityIndicator color={colors.accent} style={{ marginVertical: spacing.lg }} />
      ) : (
        <>
          <Text style={styles.hint}>Se usan para el envío y la factura. Tu pedido más reciente los actualiza también.</Text>
          <Label>Teléfono</Label>
          <GlassInput value={phone} onChangeText={setPhone} keyboardType="phone-pad" textContentType="telephoneNumber" style={styles.field} />
          <Label>Documento</Label>
          <View style={styles.chipRow}>
            {DOC_TYPES.map((d) => (
              <Chip key={d.id} label={d.label} active={docType === d.id} onPress={() => setDocType(d.id)} />
            ))}
          </View>
          <GlassInput value={docNumber} onChangeText={setDocNumber} placeholder="Número" autoCapitalize="characters" style={styles.field} />
          <Label>Dirección de envío</Label>
          <GlassInput value={city} onChangeText={setCity} placeholder="Ciudad" textContentType="addressCity" style={styles.field} />
          <GlassInput value={address} onChangeText={setAddress} placeholder="Dirección" textContentType="fullStreetAddress" style={styles.field} />
          <GlassInput value={neighborhood} onChangeText={setNeighborhood} placeholder="Barrio" style={styles.field} />
          <Feedback text={msg?.text ?? null} error={msg?.error} />
          <PrimaryButton title="Guardar dirección" onPress={save} loading={saving} />
        </>
      )}
    </SheetFrame>
  );
}

/* ------------------------------------------------------------------ */
/* Métodos de pago (informativo: Wompi procesa el pago)                 */
/* ------------------------------------------------------------------ */

export function PaymentMethodsSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const methods = [
    { icon: 'card-outline' as const, label: 'Tarjeta de crédito o débito' },
    { icon: 'phone-portrait-outline' as const, label: 'Nequi' },
    { icon: 'business-outline' as const, label: 'PSE' },
    { icon: 'swap-horizontal-outline' as const, label: 'Transferencia' },
  ];
  return (
    <SheetFrame visible={visible} title="Métodos de pago" onClose={onClose}>
      {methods.map((m) => (
        <View key={m.label} style={styles.infoRow}>
          <Ionicons name={m.icon} size={18} color={colors.accent} />
          <Text style={styles.infoText}>{m.label}</Text>
        </View>
      ))}
      <Text style={styles.hint}>
        Los pagos se procesan en Wompi al finalizar tu compra. La app no guarda datos de tarjeta.
      </Text>
    </SheetFrame>
  );
}

/* ------------------------------------------------------------------ */
/* Notificaciones (switches; se guardan en el dispositivo)              */
/* ------------------------------------------------------------------ */

const NOTIF_ROWS: Array<{ key: keyof NotificationPrefs; label: string; hint: string }> = [
  { key: 'orders', label: 'Estado de pedidos', hint: 'Pago, envío y entrega' },
  { key: 'offers', label: 'Ofertas y cupones', hint: 'Descuentos y códigos' },
  { key: 'news', label: 'Novedades', hint: 'Nuevas colecciones' },
];

export function NotificationsSheet({
  visible,
  onClose,
  value,
  onChange,
}: {
  visible: boolean;
  onClose: () => void;
  value: NotificationPrefs;
  onChange: (p: NotificationPrefs) => void;
}) {
  return (
    <SheetFrame visible={visible} title="Notificaciones" onClose={onClose}>
      {NOTIF_ROWS.map((row) => (
        <View key={row.key} style={styles.switchRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.infoText}>{row.label}</Text>
            <Text style={styles.hint}>{row.hint}</Text>
          </View>
          <Switch
            accessibilityLabel={row.label}
            value={value[row.key]}
            onValueChange={(v) => onChange({ ...value, [row.key]: v })}
            trackColor={{ false: 'rgba(255,255,255,0.12)', true: colors.accentButton }}
            thumbColor="#FFFFFF"
          />
        </View>
      ))}
    </SheetFrame>
  );
}

/* ------------------------------------------------------------------ */
/* Centro de ayuda                                                      */
/* ------------------------------------------------------------------ */

const FAQ: Array<{ q: string; a: string }> = [
  { q: '¿Cuándo tengo envío gratis?', a: 'Desde $300.000 de subtotal. Por debajo, el envío se calcula por tramos.' },
  { q: '¿Cuánto tengo para cambios?', a: '30 días desde la entrega. La prenda debe estar sin uso y con las etiquetas puestas.' },
  { q: '¿Cómo pago?', a: 'Con tarjeta, PSE, Nequi o transferencia, a través de Wompi.' },
  { q: '¿Dónde está mi factura?', a: 'La factura electrónica llega a tu correo cuando el pago se confirma.' },
  { q: '¿Cómo sigo mi pedido?', a: 'En Mis pedidos: cada pedido muestra su estado y, cuando sale, la transportadora y la guía.' },
];

export function HelpSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <SheetFrame visible={visible} title="Centro de ayuda" onClose={onClose}>
      {FAQ.map((item, i) => {
        const active = open === i;
        return (
          <Pressable
            key={item.q}
            accessibilityRole="button"
            accessibilityState={{ expanded: active }}
            onPress={() => setOpen(active ? null : i)}
            style={styles.faq}
          >
            <View style={styles.faqHead}>
              <Text style={styles.faqQ}>{item.q}</Text>
              <Ionicons name={active ? 'chevron-up' : 'chevron-down'} size={16} color={colors.textMuted} />
            </View>
            {active ? <Text style={styles.faqA}>{item.a}</Text> : null}
          </Pressable>
        );
      })}
    </SheetFrame>
  );
}

/* ------------------------------------------------------------------ */
/* Cupones                                                              */
/* ------------------------------------------------------------------ */

export function CouponsSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  return (
    <SheetFrame visible={visible} title="Cupones" onClose={onClose}>
      <Text style={styles.hint}>Escribe el código en el carrito para aplicarlo al total.</Text>
      {Object.values(COUPONS).map((c) => (
        <View key={c.code} style={styles.coupon}>
          <Ionicons name="pricetag-outline" size={18} color={colors.accent} />
          <View style={{ flex: 1 }}>
            <Text style={styles.couponCode}>{c.code}</Text>
            <Text style={styles.hint}>{c.label}</Text>
          </View>
        </View>
      ))}
    </SheetFrame>
  );
}

/* ------------------------------------------------------------------ */
/* Pase de miembro                                                      */
/* ------------------------------------------------------------------ */

export function MemberPassSheet({
  visible,
  onClose,
  tierName,
  points,
  memberCode,
  name,
}: {
  visible: boolean;
  onClose: () => void;
  tierName: string;
  points: number;
  memberCode: string;
  name: string;
}) {
  return (
    <SheetFrame visible={visible} title="Pase de miembro" onClose={onClose}>
      <View style={styles.pass}>
        <Text style={styles.passTier}>{tierName.toUpperCase()}</Text>
        <Text style={styles.passName}>{name}</Text>
        <Text style={styles.passCode}>{memberCode}</Text>
        <Text style={styles.passPoints}>{points.toLocaleString('es-CO')} puntos</Text>
      </View>
      <Text style={styles.hint}>
        Muestra este código en la tienda física. El canje de puntos todavía no está disponible.
      </Text>
      <View style={styles.disabledBtn}>
        <Text style={styles.disabledText}>Canjear puntos · Próximamente</Text>
      </View>
    </SheetFrame>
  );
}

/* ------------------------------------------------------------------ */
/* Cerrar sesión                                                        */
/* ------------------------------------------------------------------ */

export function LogoutSheet({ visible, onClose, onConfirm }: { visible: boolean; onClose: () => void; onConfirm: () => void }) {
  return (
    <SheetFrame visible={visible} title="¿Cerrar sesión?" onClose={onClose}>
      <Text style={styles.hint}>Tu carrito y tus guardados se conservan en este dispositivo.</Text>
      <Pressable accessibilityRole="button" onPress={onConfirm} style={styles.logoutBtn}>
        <Ionicons name="log-out-outline" size={18} color={colors.danger} />
        <Text style={styles.logoutText}>Cerrar sesión</Text>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={onClose} style={styles.cancelBtn}>
        <Text style={styles.cancelText}>Cancelar</Text>
      </Pressable>
    </SheetFrame>
  );
}


const styles = StyleSheet.create({
  modalRoot: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0, 0, 0, 0.5)' },
  overlay: { zIndex: 50, elevation: 50 },
  sheet: {
    maxHeight: '88%',
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    overflow: 'hidden',
    borderTopWidth: 1,
    borderColor: colors.glassBorder,
  },
  sheetOverlay: { ...fill, backgroundColor: 'rgba(5, 10, 22, 0.94)' },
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
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.md,
  },
  sheetTitle: { color: colors.textPrimary, fontFamily: fonts.display, fontSize: 19 },
  sheetBody: { paddingHorizontal: spacing.xl, paddingBottom: spacing.xxl, gap: spacing.sm },
  label: {
    color: colors.textSecondary,
    fontFamily: fonts.bodyBold,
    fontSize: 11,
    letterSpacing: 1,
    textTransform: 'uppercase',
    marginTop: spacing.sm,
  },
  subLabel: { color: colors.textMuted, fontSize: 11, marginBottom: 4 },
  hint: { color: colors.textMuted, fontFamily: fonts.body, fontSize: 12.5, lineHeight: 18 },
  feedback: { color: colors.textSecondary, fontSize: 13, textAlign: 'center', marginVertical: spacing.xs },
  field: { marginBottom: spacing.sm },
  divider: { height: 1, backgroundColor: colors.glassBorder, marginVertical: spacing.md },
  row2: { flexDirection: 'row', gap: spacing.md },
  row3: { flexDirection: 'row', gap: spacing.sm },
  half: { flex: 1 },
  third: { flex: 1 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.sm },
  chip: {
    paddingHorizontal: 14,
    height: 36,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    justifyContent: 'center',
    backgroundColor: colors.glassFill,
  },
  chipActive: { backgroundColor: colors.accentButton, borderColor: colors.accentButton },
  chipText: { color: colors.textSecondary, fontFamily: fonts.bodyMedium, fontSize: 13 },
  chipTextActive: { color: colors.textOnAccent, fontFamily: fonts.bodyBold },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    backgroundColor: colors.glassFill,
  },
  infoText: { color: colors.textPrimary, fontFamily: fonts.bodyMedium, fontSize: 14 },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    backgroundColor: colors.glassFill,
  },
  faq: {
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    backgroundColor: colors.glassFill,
    gap: spacing.sm,
  },
  faqHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  faqQ: { flex: 1, color: colors.textPrimary, fontFamily: fonts.bodyMedium, fontSize: 14 },
  faqA: { color: colors.textSecondary, fontFamily: fonts.body, fontSize: 13, lineHeight: 19 },
  coupon: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.accentBorder,
    backgroundColor: colors.accentSoft,
  },
  couponCode: { color: colors.textPrimary, fontFamily: fonts.bodyBold, fontSize: 15, letterSpacing: 1 },
  pass: {
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: '#C5A059',
    backgroundColor: 'rgba(197, 160, 89, 0.08)',
    padding: spacing.xl,
    alignItems: 'center',
    gap: 6,
  },
  passTier: { color: '#C5A059', fontFamily: fonts.bodyBold, fontSize: 12, letterSpacing: 2 },
  passName: { color: colors.textPrimary, fontFamily: fonts.display, fontSize: 20 },
  passCode: { color: colors.textPrimary, fontFamily: fonts.bodyBold, fontSize: 22, letterSpacing: 3, marginTop: spacing.sm },
  passPoints: { color: '#C5A059', fontFamily: fonts.bodyMedium, fontSize: 14 },
  disabledBtn: {
    minHeight: 48,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.sm,
  },
  disabledText: { color: colors.textMuted, fontFamily: fonts.bodyMedium, fontSize: 13 },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 50,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: 'rgba(226, 118, 107, 0.35)',
    backgroundColor: 'rgba(226, 118, 107, 0.10)',
    marginTop: spacing.sm,
  },
  logoutText: { color: colors.danger, fontFamily: fonts.bodyBold, fontSize: 15 },
  cancelBtn: { minHeight: 50, alignItems: 'center', justifyContent: 'center' },
  cancelText: { color: colors.textSecondary, fontFamily: fonts.bodyMedium, fontSize: 14 },
});
