import React, { useEffect, useRef, useState } from 'react';
import {
  LayoutAnimation,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  UIManager,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/types';
import { AuthBackdrop } from '../components/AuthBackdrop';
import { GlassCard } from '../components/GlassCard';
import { GlassInput } from '../components/GlassInput';
import { PrimaryButton } from '../components/PrimaryButton';
import { ProductImage } from '../components/ProductImage';
import { PayAgainButton } from '../components/PayAgainButton';
import { colors, fonts, radius, spacing } from '../shop/tokens';
import { formatCOP, Product, products } from '../data/products';
import { useCart } from '../context/CartContext';
import { useAuth } from '../context/AuthContext';
import { createOrder, CreatedOrder, DocType } from '../api/orders';
import { getPaymentLink } from '../api/payments';
import { getProfile, SavedAddress } from '../api/profile';
import { calcTotals, COD_SURCHARGE } from '../shop/pricing';
import { findCoupon } from '../shop/coupons';
import { COUNTRY_CODE } from '../config';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

type PayMethod = 'nequi' | 'card' | 'pse' | 'transfer' | 'cash_on_delivery';
type IconName = React.ComponentProps<typeof Ionicons>['name'];

type PayOption = {
  id: PayMethod;
  title: string;
  hint: string;
  badge: string;
  icon: IconName;
};

// Métodos que acepta el backend (PAYMENT_METHODS en backend/src/orders.ts).
// Los datos de tarjeta, cuotas y banco los pide la pasarela Wompi: la app nunca los guarda.
const PAY_OPTIONS: PayOption[] = [
  {
    id: 'nequi',
    title: 'Nequi / Daviplata',
    hint: 'Paga al instante desde tu celular',
    badge: 'Inmediato',
    icon: 'phone-portrait-outline',
  },
  {
    id: 'card',
    title: 'Tarjeta crédito o débito',
    hint: 'Visa, Mastercard o Amex con cuotas en Wompi',
    badge: 'Cuotas',
    icon: 'card-outline',
  },
  {
    id: 'pse',
    title: 'PSE',
    hint: 'Débito directo desde tu cuenta bancaria',
    badge: 'Bancos CO',
    icon: 'business-outline',
  },
  {
    id: 'transfer',
    title: 'Transferencia bancaria',
    hint: 'Transfiere con referencia única de pago',
    badge: 'Sin tarjeta',
    icon: 'swap-horizontal-outline',
  },
  {
    id: 'cash_on_delivery',
    title: 'Pago contra entrega',
    hint: `Efectivo o datáfono al recibir (+${formatCOP(COD_SURCHARGE)})`,
    badge: `+${formatCOP(COD_SURCHARGE)}`,
    icon: 'cash-outline',
  },
];

const DOC_TYPES: Array<{ id: DocType; label: string }> = [
  { id: 'CC', label: 'Cédula' },
  { id: 'CE', label: 'Extranjería' },
  { id: 'NIT', label: 'NIT' },
  { id: 'PAS', label: 'Pasaporte' },
];

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type SectionKey = 'contacto' | 'documento' | 'entrega' | 'pago';
type Props = {
  onBack: () => void;
  onDone: () => void;
  /** Cupón elegido en el carrito; el servidor vuelve a validarlo y calcula el descuento. */
  couponCode?: string;
};

function catalogProductFor(productId: string, name: string, price: number, size: string): Product {
  return (
    products.find((p) => p.id === productId) ?? {
      id: productId,
      name,
      category: 'camisetas',
      price,
      sizes: [size],
    }
  );
}

/**
 * Checkout visual y fluido: cabecera segura, progreso conectado, resumen con miniaturas,
 * bloques colapsables con estado de completado, selector destacado de pagos y barra fija con total.
 */
export function CheckoutScreen({ onBack, onDone, couponCode }: Props) {
  const { user } = useAuth();
  const { items, total, clear } = useCart();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const coupon = couponCode ? findCoupon(couponCode) : null;
  const discount = coupon ? Math.min(total, coupon.discount(total)) : 0;
  const totals = calcTotals(total - discount);

  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const sectionY = useRef<Partial<Record<SectionKey, number>>>({});

  const [summaryOpen, setSummaryOpen] = useState(false);
  const [openSections, setOpenSections] = useState<Record<SectionKey, boolean>>({
    contacto: true,
    documento: true,
    entrega: true,
    pago: true,
  });

  // Bloque 1 · Contacto
  const [name, setName] = useState(user?.name ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [phone, setPhone] = useState('');
  const [whatsapp, setWhatsapp] = useState(true);

  // Bloque 2 · Documento
  const [docType, setDocType] = useState<DocType>('CC');
  const [docNumber, setDocNumber] = useState('');
  const [wantsInvoice, setWantsInvoice] = useState(false);
  const [companyName, setCompanyName] = useState('');
  const [companyNit, setCompanyNit] = useState('');

  // Bloque 3 · Entrega
  const [city, setCity] = useState('');
  const [address, setAddress] = useState('');
  const [neighborhood, setNeighborhood] = useState('');
  const [savedAddress, setSavedAddress] = useState<SavedAddress | null>(null);

  // Bloque 4 · Pago
  const [payMethod, setPayMethod] = useState<PayMethod | null>(null);
  const [acceptedTerms, setAcceptedTerms] = useState(false);

  // El recargo contra entrega solo aplica si ese es el método elegido (el servidor lo calcula igual)
  const codFee = payMethod === 'cash_on_delivery' ? COD_SURCHARGE : 0;
  const grandTotal = totals.total + codFee;

  const [errors, setErrors] = useState<Partial<Record<string, string>>>({});
  const [placing, setPlacing] = useState(false);
  const [created, setCreated] = useState<CreatedOrder | null>(null);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Precarga lo guardado en el perfil: no hay que escribirlo otra vez
  useEffect(() => {
    let cancelled = false;
    getProfile()
      .then((u) => {
        if (cancelled) return;
        setPhone((v) => v || u.phone || '');
        setDocType((v) => u.docType ?? v);
        setDocNumber((v) => v || u.docNumber || '');
        if (u.address) setSavedAddress(u.address);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const toggleSection = (key: SectionKey) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const toggleSummary = () => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setSummaryOpen((v) => !v);
  };

  const fillSavedAddress = () => {
    if (!savedAddress) return;
    setCity(savedAddress.city);
    setAddress(savedAddress.address);
    setNeighborhood(savedAddress.neighborhood);
  };

  // Estado de completado por bloque para dar feedback visual inmediato
  const contactReady = name.trim().length >= 3 && EMAIL_RE.test(email.trim()) && phone.replace(/\D/g, '').length >= 7;
  const docReady =
    /^[0-9A-Za-z]{5,20}$/.test(docNumber.trim().replace(/[\s.-]/g, '')) &&
    (!wantsInvoice || (companyName.trim().length >= 3 && companyNit.trim().length >= 5));
  const deliveryReady = city.trim().length >= 3 && address.trim().length >= 5 && neighborhood.trim().length >= 3;
  const paymentReady = payMethod !== null && acceptedTerms;

  /** Valida todo y devuelve los errores por campo y el bloque del primero que falte. */
  const validate = () => {
    const e: Partial<Record<string, string>> = {};
    const sections: SectionKey[] = [];
    const flag = (key: string, section: SectionKey, msg: string) => {
      e[key] = msg;
      sections.push(section);
    };
    if (name.trim().length < 3) flag('name', 'contacto', 'Escribe tu nombre y apellidos');
    if (!EMAIL_RE.test(email.trim())) flag('email', 'contacto', 'Escribe un correo válido');
    if (phone.replace(/\D/g, '').length < 7) flag('phone', 'contacto', 'Escribe un celular de contacto');
    if (!/^[0-9A-Za-z]{5,20}$/.test(docNumber.trim().replace(/[\s.-]/g, ''))) {
      flag('docNumber', 'documento', 'Escribe tu número de documento, sin puntos ni espacios');
    }
    if (wantsInvoice && companyName.trim().length < 3) flag('companyName', 'documento', 'Escribe la razón social');
    if (wantsInvoice && companyNit.trim().length < 5) flag('companyNit', 'documento', 'Escribe el NIT de la empresa');
    if (city.trim().length < 3) flag('city', 'entrega', 'Escribe tu ciudad');
    if (address.trim().length < 5) flag('address', 'entrega', 'Escribe la dirección de entrega');
    if (neighborhood.trim().length < 3) flag('neighborhood', 'entrega', 'Escribe el barrio');
    if (!payMethod) flag('payment', 'pago', 'Elige un método de pago');
    if (!acceptedTerms) flag('terms', 'pago', 'Acepta los términos para pagar');
    return { errors: e, firstSection: sections[0] ?? null };
  };

  const pay = async () => {
    setSubmitError(null);
    const { errors: found, firstSection } = validate();
    setErrors(found);
    if (firstSection) {
      setOpenSections((prev) => ({ ...prev, [firstSection]: true }));
      const y = sectionY.current[firstSection] ?? 0;
      setTimeout(() => {
        scrollRef.current?.scrollTo({ y: Math.max(0, y - 12), animated: true });
      }, 60);
      return;
    }
    if (!payMethod) return;

    setPlacing(true);
    try {
      const order = await createOrder({
        paymentMethod: payMethod,
        country: COUNTRY_CODE,
        customerEmail: email.trim(),
        phone: phone.trim(),
        customerDocType: docType,
        customerDocNumber: docNumber.trim().replace(/[\s.-]/g, ''),
        couponCode: coupon?.code,
        companyName: wantsInvoice ? companyName.trim() : undefined,
        companyNit: wantsInvoice ? companyNit.trim() : undefined,
        shippingAddress: {
          city: city.trim(),
          address: address.trim(),
          neighborhood: neighborhood.trim(),
        },
        items: items.map((i) => ({
          sku: `${i.productId}--${i.size}`,
          quantity: i.quantity,
        })),
      });
      clear();
      setCreated(order);

      // Contra entrega no pasa por la pasarela: se paga al recibir
      if (payMethod !== 'cash_on_delivery') {
        try {
          const { url } = await getPaymentLink(order.orderNumber);
          await Linking.openURL(url);
        } catch {
          setPaymentError(
            'Tu pedido quedó creado, pero no pudimos abrir automáticamente la pasarela. Toca el botón de abajo para pagar ahora.',
          );
        }
      }
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'No pudimos crear el pedido');
    } finally {
      setPlacing(false);
    }
  };

  const selectedPay = PAY_OPTIONS.find((o) => o.id === payMethod);
  const payLabel = selectedPay?.title ?? '';
  const totalUnits = items.reduce((acc, i) => acc + i.quantity, 0);

  if (created) {
    const isCod = payMethod === 'cash_on_delivery';
    return (
      <View style={styles.root}>
        <AuthBackdrop intensity={60} />
        <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
          <ScrollView contentContainerStyle={styles.successWrap} showsVerticalScrollIndicator={false}>
            <GlassCard style={styles.successCard}>
              <View style={styles.successGlow}>
                <View style={[styles.successIcon, !isCod && styles.successIconPay]}>
                  <Ionicons
                    name={isCod ? 'checkmark' : 'card-outline'}
                    size={34}
                    color={colors.accent}
                  />
                </View>
              </View>

              <Text style={styles.successKicker}>
                {isCod ? 'PEDIDO CONFIRMADO' : 'PEDIDO LISTO PARA PAGO'}
              </Text>
              <Text style={styles.successTitle}>{isCod ? '¡Gracias por tu compra!' : 'Completa tu pago'}</Text>
              <View style={styles.orderBadge}>
                <Text style={styles.successId}>Pedido #{created.orderNumber}</Text>
              </View>

              <View style={styles.successReceipt}>
                <SummaryRow label="Cliente" value={`${name.trim()} · ${email.trim()}`} />
                <SummaryRow label="Documento" value={`${docType} ${docNumber.trim()}`} />
                <SummaryRow label="Entrega" value={`${address.trim()}, ${neighborhood.trim()}, ${city.trim()}`} />
                <SummaryRow label="Método" value={payLabel} />
                <View style={styles.divider} />
                <SummaryRow label="Total" value={formatCOP(created.total)} strong />
              </View>

              <Text style={styles.successText}>
                {paymentError ??
                  (isCod
                    ? 'Pagas al recibir tu pedido en efectivo o datáfono. Te enviaremos la guía cuando salga de despacho.'
                    : 'Finaliza el pago en la ventana segura de Wompi. Apenas se apruebe, recibirás tu factura por correo.')}
              </Text>

              <View style={styles.successActions}>
                {!isCod ? <PayAgainButton orderNumber={created.orderNumber} /> : null}
                <Pressable
                  accessibilityRole="button"
                  onPress={onDone}
                  style={({ pressed }) => [
                    isCod ? styles.primaryFillBtn : styles.secondaryBtn,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={isCod ? styles.primaryFillBtnText : styles.secondaryBtnText}>
                    Volver a la tienda
                  </Text>
                </Pressable>
              </View>
            </GlassCard>
          </ScrollView>
        </SafeAreaView>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <AuthBackdrop intensity={60} />

      <SafeAreaView style={styles.safe} edges={['top']}>
        {/* Encabezado limpio */}
        <View style={styles.topBar}>
          <Pressable accessibilityRole="button" accessibilityLabel="Volver" onPress={onBack} style={styles.backBtn}>
            <Ionicons name="chevron-back" size={20} color={colors.textPrimary} />
          </Pressable>
          <View style={styles.brandWrap}>
            <Text style={styles.brand}>SHOPPING</Text>
            <Text style={styles.brandSub}>Checkout seguro</Text>
          </View>
          <View style={styles.securePill}>
            <Ionicons name="shield-checkmark" size={13} color={colors.accent} />
            <Text style={styles.secureText}>SSL</Text>
          </View>
        </View>

        {/* Progreso conectado */}
        <View style={styles.progress}>
          <StepPill index={1} label="Bolsa" done />
          <View style={[styles.stepLine, styles.stepLineDone]} />
          <StepPill index={2} label="Datos y pago" active />
          <View style={styles.stepLine} />
          <StepPill index={3} label="Confirmación" />
        </View>

        {/* Resumen interactivo con vista previa de productos */}
        <View style={styles.summaryWrap}>
          <Pressable
            accessibilityRole="button"
            onPress={toggleSummary}
            style={({ pressed }) => [styles.summaryBar, pressed && styles.pressed]}
          >
            <View style={styles.thumbStack}>
              {items.slice(0, 3).map((item, idx) => (
                <View key={`${item.productId}-${item.size}`} style={[styles.miniThumb, idx > 0 && { marginLeft: -10 }]}>
                  <ProductImage
                    product={catalogProductFor(item.productId, item.name, item.price, item.size)}
                    style={styles.fillImg}
                    iconSize={14}
                    contentFit="cover"
                  />
                </View>
              ))}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.summaryBarTitle}>
                {totalUnits} {totalUnits === 1 ? 'prenda' : 'prendas'} en tu pedido
              </Text>
              <Text style={styles.summaryBarSub}>
                {summaryOpen ? 'Toca para ocultar detalle' : 'Toca para ver desglose e IVA'}
              </Text>
            </View>
            <Text style={styles.summaryBarPrice}>{formatCOP(grandTotal)}</Text>
            <Ionicons name={summaryOpen ? 'chevron-up' : 'chevron-down'} size={16} color={colors.accent} />
          </Pressable>

          {summaryOpen ? (
            <GlassCard compact style={styles.summaryCard}>
              <View style={styles.summaryItems}>
                {items.map((i) => (
                  <View key={`${i.productId}-${i.size}`} style={styles.summaryItemRow}>
                    <View style={styles.summaryThumb}>
                      <ProductImage
                        product={catalogProductFor(i.productId, i.name, i.price, i.size)}
                        style={styles.fillImg}
                        iconSize={18}
                        contentFit="cover"
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.summaryItemName} numberOfLines={1}>
                        {i.name}
                      </Text>
                      <Text style={styles.summaryItemMeta}>
                        Talla {i.size} · Cant. {i.quantity}
                      </Text>
                    </View>
                    <Text style={styles.summaryItemPrice}>{formatCOP(i.price * i.quantity)}</Text>
                  </View>
                ))}
              </View>
              <View style={styles.divider} />
              <SummaryRow label="Subtotal" value={formatCOP(total)} />
              {discount > 0 ? <SummaryRow label={`Descuento (${coupon?.code})`} value={`−${formatCOP(discount)}`} good /> : null}
              <SummaryRow label={totals.taxLabel} value={formatCOP(totals.taxAmount)} />
              <SummaryRow label="Envío" value={totals.freeShipping ? 'Gratis' : formatCOP(totals.shipping)} good={totals.freeShipping} />
              {codFee > 0 ? <SummaryRow label="Recargo contra entrega" value={formatCOP(codFee)} /> : null}
            </GlassCard>
          ) : null}
        </View>

        <ScrollView
          ref={scrollRef}
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* 1 · Contacto */}
          <View onLayout={(e) => (sectionY.current.contacto = e.nativeEvent.layout.y)}>
            <GlassCard compact style={styles.block}>
              <SectionHeader
                n={1}
                icon="person-outline"
                title="Contacto"
                preview={name.trim() ? `${name.trim()} · ${phone || email}` : 'Nombre, correo y celular'}
                ready={contactReady}
                open={openSections.contacto}
                onToggle={() => toggleSection('contacto')}
              />
              {openSections.contacto ? (
                <View style={styles.sectionBody}>
                  <Field label="Nombre y apellidos" error={errors.name}>
                    <GlassInput
                      value={name}
                      onChangeText={setName}
                      placeholder="Ej. Laura Gómez"
                      autoCapitalize="words"
                      textContentType="name"
                      style={styles.input}
                    />
                  </Field>
                  <Field label="Correo (factura y guía)" error={errors.email}>
                    <GlassInput
                      value={email}
                      onChangeText={setEmail}
                      placeholder="tu@correo.com"
                      autoCapitalize="none"
                      autoCorrect={false}
                      keyboardType="email-address"
                      textContentType="emailAddress"
                      style={styles.input}
                    />
                  </Field>
                  <Field label="Celular" error={errors.phone}>
                    <View style={styles.phoneRow}>
                      <View style={styles.prefix}>
                        <Text style={styles.prefixFlag}>🇨🇴</Text>
                        <Text style={styles.prefixText}>+57</Text>
                      </View>
                      <GlassInput
                        value={phone}
                        onChangeText={setPhone}
                        placeholder="300 000 0000"
                        keyboardType="phone-pad"
                        textContentType="telephoneNumber"
                        style={[styles.input, styles.phoneInput]}
                      />
                    </View>
                  </Field>
                  <View style={styles.switchPill}>
                    <View style={styles.waBadge}>
                      <Ionicons name="logo-whatsapp" size={16} color={colors.accent} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.switchTitle}>Avisos por WhatsApp</Text>
                      <Text style={styles.switchHint}>Te notificamos al despachar</Text>
                    </View>
                    <Switch
                      value={whatsapp}
                      onValueChange={setWhatsapp}
                      trackColor={{ false: colors.glassFillStrong, true: colors.accentButton }}
                      thumbColor={colors.textOnAccent}
                    />
                  </View>
                </View>
              ) : null}
            </GlassCard>
          </View>

          {/* 2 · Documento */}
          <View onLayout={(e) => (sectionY.current.documento = e.nativeEvent.layout.y)}>
            <GlassCard compact style={styles.block}>
              <SectionHeader
                n={2}
                icon="id-card-outline"
                title="Documento"
                preview={docNumber ? `${docType} ${docNumber}` : 'Para facturación electrónica'}
                ready={docReady}
                open={openSections.documento}
                onToggle={() => toggleSection('documento')}
              />
              {openSections.documento ? (
                <View style={styles.sectionBody}>
                  <View style={styles.chipRow}>
                    {DOC_TYPES.map((d) => {
                      const active = docType === d.id;
                      return (
                        <Pressable
                          key={d.id}
                          accessibilityRole="radio"
                          accessibilityState={{ selected: active }}
                          onPress={() => setDocType(d.id)}
                          style={[styles.chip, active && styles.chipActive]}
                        >
                          <Text style={[styles.chipText, active && styles.chipTextActive]}>{d.label}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                  <Field label="Número de documento" error={errors.docNumber}>
                    <GlassInput
                      value={docNumber}
                      onChangeText={setDocNumber}
                      placeholder="Número sin puntos ni guiones"
                      autoCapitalize="characters"
                      style={styles.input}
                    />
                  </Field>
                  <Pressable
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: wantsInvoice }}
                    onPress={() => setWantsInvoice((v) => !v)}
                    style={styles.checkCard}
                  >
                    <Ionicons
                      name={wantsInvoice ? 'checkbox' : 'square-outline'}
                      size={20}
                      color={wantsInvoice ? colors.accent : colors.textMuted}
                    />
                    <Text style={styles.checkText}>Necesito factura electrónica DIAN a nombre de empresa</Text>
                  </Pressable>
                  {wantsInvoice ? (
                    <View style={styles.invoiceBox}>
                      <Field label="Razón social" error={errors.companyName}>
                        <GlassInput
                          value={companyName}
                          onChangeText={setCompanyName}
                          placeholder="Nombre de la empresa"
                          autoCapitalize="words"
                          style={styles.input}
                        />
                      </Field>
                      <Field label="NIT" error={errors.companyNit}>
                        <GlassInput
                          value={companyNit}
                          onChangeText={setCompanyNit}
                          placeholder="900123456-7"
                          keyboardType="numbers-and-punctuation"
                          style={styles.input}
                        />
                      </Field>
                    </View>
                  ) : null}
                </View>
              ) : null}
            </GlassCard>
          </View>

          {/* 3 · Entrega */}
          <View onLayout={(e) => (sectionY.current.entrega = e.nativeEvent.layout.y)}>
            <GlassCard compact style={styles.block}>
              <SectionHeader
                n={3}
                icon="location-outline"
                title="Dirección de entrega"
                preview={city && address ? `${address}, ${city}` : 'Ciudad, dirección y barrio'}
                ready={deliveryReady}
                open={openSections.entrega}
                onToggle={() => toggleSection('entrega')}
              />
              {openSections.entrega ? (
                <View style={styles.sectionBody}>
                  <View style={styles.segment}>
                    <View style={[styles.segmentItem, styles.segmentActive]}>
                      <Ionicons name="bicycle-outline" size={15} color={colors.textOnAccent} />
                      <Text style={[styles.segmentText, styles.segmentTextActive]}>Envío a domicilio</Text>
                    </View>
                    <View style={[styles.segmentItem, styles.segmentDisabled]}>
                      <Ionicons name="storefront-outline" size={15} color={colors.textMuted} />
                      <Text style={styles.segmentText}>Recoger · Pronto</Text>
                    </View>
                  </View>

                  {savedAddress ? (
                    <Pressable accessibilityRole="button" onPress={fillSavedAddress} style={styles.savedCard}>
                      <View style={styles.savedIcon}>
                        <Ionicons name="bookmark-outline" size={16} color={colors.accent} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.savedLabel}>Usar dirección guardada</Text>
                        <Text style={styles.savedAddress} numberOfLines={1}>
                          {savedAddress.address} · {savedAddress.city}
                        </Text>
                      </View>
                      <Text style={styles.savedUse}>Aplicar</Text>
                    </Pressable>
                  ) : null}

                  <Field label="Dirección exacta" error={errors.address}>
                    <GlassInput
                      value={address}
                      onChangeText={setAddress}
                      placeholder="Calle 00 # 00-00, apto o casa"
                      autoCapitalize="words"
                      textContentType="streetAddressLine1"
                      style={styles.input}
                    />
                  </Field>

                  <View style={styles.twoCol}>
                    <View style={{ flex: 1 }}>
                      <Field label="Ciudad" error={errors.city}>
                        <GlassInput
                          value={city}
                          onChangeText={setCity}
                          placeholder="Bogotá"
                          autoCapitalize="words"
                          textContentType="addressCity"
                          style={styles.input}
                        />
                      </Field>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Field label="Barrio" error={errors.neighborhood}>
                        <GlassInput
                          value={neighborhood}
                          onChangeText={setNeighborhood}
                          placeholder="Barrio"
                          autoCapitalize="words"
                          style={styles.input}
                        />
                      </Field>
                    </View>
                  </View>

                  <View style={styles.etaRow}>
                    <Ionicons name="time-outline" size={14} color={colors.textMuted} />
                    <Text style={styles.eta}>Confirmamos fecha y guía apenas despachamos tu pedido.</Text>
                  </View>
                </View>
              ) : null}
            </GlassCard>
          </View>

          {/* 4 · Pago */}
          <View onLayout={(e) => (sectionY.current.pago = e.nativeEvent.layout.y)}>
            <GlassCard compact style={styles.block}>
              <SectionHeader
                n={4}
                icon="wallet-outline"
                title="Método de pago"
                preview={selectedPay ? selectedPay.title : 'Elige cómo pagar'}
                ready={paymentReady}
                open={openSections.pago}
                onToggle={() => toggleSection('pago')}
              />
              {openSections.pago ? (
                <View style={styles.sectionBody}>
                  <View style={styles.payList}>
                    {PAY_OPTIONS.map((o) => {
                      const active = payMethod === o.id;
                      return (
                        <Pressable
                          key={o.id}
                          accessibilityRole="radio"
                          accessibilityState={{ selected: active }}
                          onPress={() => setPayMethod(o.id)}
                          style={({ pressed }) => [
                            styles.payCard,
                            active && styles.payCardActive,
                            pressed && styles.pressedSoft,
                          ]}
                        >
                          <View style={[styles.payIcon, active && styles.payIconActive]}>
                            <Ionicons
                              name={o.icon}
                              size={20}
                              color={active ? colors.textOnAccent : colors.accent}
                            />
                          </View>
                          <View style={{ flex: 1 }}>
                            <View style={styles.payTitleRow}>
                              <Text style={[styles.payTitle, active && styles.payTitleActive]}>{o.title}</Text>
                              <View style={[styles.payBadge, active && styles.payBadgeActive]}>
                                <Text style={[styles.payBadgeText, active && styles.payBadgeTextActive]}>{o.badge}</Text>
                              </View>
                            </View>
                            <Text style={styles.payHint}>{o.hint}</Text>
                          </View>
                          <Ionicons
                            name={active ? 'checkmark-circle' : 'ellipse-outline'}
                            size={22}
                            color={active ? colors.accent : colors.textMuted}
                          />
                        </Pressable>
                      );
                    })}
                  </View>
                  {errors.payment ? <Text style={styles.error}>{errors.payment}</Text> : null}

                  <Pressable
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: acceptedTerms }}
                    onPress={() => setAcceptedTerms((v) => !v)}
                    style={[styles.checkCard, acceptedTerms && styles.checkCardActive]}
                  >
                    <Ionicons
                      name={acceptedTerms ? 'checkbox' : 'square-outline'}
                      size={20}
                      color={acceptedTerms ? colors.accent : colors.textMuted}
                    />
                    <Text style={styles.checkText}>
                      Acepto los{' '}
                      <Text style={styles.link} onPress={() => navigation.navigate('Legal')}>
                        términos y condiciones
                      </Text>
                      , la política de cambios y el tratamiento de datos.
                    </Text>
                  </Pressable>
                  {errors.terms ? <Text style={styles.error}>{errors.terms}</Text> : null}

                  <View style={styles.notice}>
                    <View style={styles.noticeIcon}>
                      <Ionicons name="lock-closed" size={14} color={colors.accent} />
                    </View>
                    <Text style={styles.noticeText}>
                      Transacción cifrada vía Wompi. Tu app nunca almacena números de tarjeta ni claves.
                    </Text>
                  </View>
                  {submitError ? <Text style={styles.error}>{submitError}</Text> : null}
                </View>
              ) : null}
            </GlassCard>
          </View>
        </ScrollView>

        {/* Barra inferior fija de pago */}
        <View style={styles.footer}>
          <View style={styles.footerRow}>
            <View>
              <Text style={styles.footerLabel}>Total a pagar</Text>
              <Text style={styles.footerTotal}>{formatCOP(grandTotal)}</Text>
            </View>
            <View style={styles.footerPills}>
              {totals.freeShipping ? (
                <View style={styles.freeBadge}>
                  <Ionicons name="checkmark-circle" size={13} color={colors.accent} />
                  <Text style={styles.freeText}>Envío gratis</Text>
                </View>
              ) : null}
              {selectedPay ? (
                <View style={styles.methodChip}>
                  <Ionicons name={selectedPay.icon} size={12} color={colors.accent} />
                  <Text style={styles.methodChipText}>{selectedPay.title.split('/')[0].trim()}</Text>
                </View>
              ) : null}
            </View>
          </View>

          <PrimaryButton
            title={
              payMethod === 'cash_on_delivery'
                ? `Confirmar pedido · ${formatCOP(grandTotal)}`
                : `Pagar ${formatCOP(grandTotal)}`
            }
            onPress={pay}
            loading={placing}
            disabled={items.length === 0}
            style={styles.payBtn}
          />
        </View>
      </SafeAreaView>
    </View>
  );
}

function StepPill({ index, label, active, done }: { index: number; label: string; active?: boolean; done?: boolean }) {
  return (
    <View style={styles.progressStep}>
      <View style={[styles.progressDot, done && styles.progressDotDone, active && styles.progressDotOn]}>
        {done ? (
          <Ionicons name="checkmark" size={12} color={colors.bg} />
        ) : (
          <Text style={[styles.progressNum, active && styles.progressNumOn]}>{index}</Text>
        )}
      </View>
      <Text style={[styles.progressLabel, (active || done) && styles.progressLabelOn]}>{label}</Text>
    </View>
  );
}

function SectionHeader({
  n,
  icon,
  title,
  preview,
  ready,
  open,
  onToggle,
}: {
  n: number;
  icon: IconName;
  title: string;
  preview: string;
  ready: boolean;
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <Pressable accessibilityRole="button" onPress={onToggle} style={styles.blockHeader}>
      <View style={[styles.blockNum, ready && styles.blockNumReady]}>
        {ready ? (
          <Ionicons name="checkmark" size={14} color={colors.bg} />
        ) : (
          <Text style={styles.blockNumText}>{n}</Text>
        )}
      </View>
      <View style={{ flex: 1 }}>
        <View style={styles.blockTitleLine}>
          <Ionicons name={icon} size={15} color={ready ? colors.info : colors.accent} />
          <Text style={styles.blockTitleText}>{title}</Text>
        </View>
        {!open ? (
          <Text style={styles.blockPreview} numberOfLines={1}>
            {preview}
          </Text>
        ) : null}
      </View>
      {ready ? (
        <View style={styles.readyPill}>
          <Text style={styles.readyPillText}>Listo</Text>
        </View>
      ) : null}
      <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={17} color={colors.textMuted} />
    </Pressable>
  );
}

function Field({ label, error, children }: { label: string; error?: string; children: React.ReactNode }) {
  return (
    <View style={styles.field}>
      <Text style={[styles.label, !!error && styles.labelError]}>{label}</Text>
      {children}
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

function SummaryRow({ label, value, strong, good }: { label: string; value: string; strong?: boolean; good?: boolean }) {
  return (
    <View style={styles.line}>
      <Text style={strong ? styles.totalLabel : styles.lineDim}>{label}</Text>
      <Text style={[strong ? styles.totalValue : styles.lineText, good && { color: colors.accent }, { flexShrink: 1, textAlign: 'right' }]}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  safe: { flex: 1 },
  pressed: { opacity: 0.85, transform: [{ scale: 0.985 }] },
  pressedSoft: { opacity: 0.9, transform: [{ scale: 0.992 }] },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.glassFill,
    borderWidth: 1,
    borderColor: colors.glassBorder,
  },
  brandWrap: { alignItems: 'center' },
  brand: { color: colors.textPrimary, fontFamily: fonts.display, fontSize: 16, letterSpacing: 2.5 },
  brandSub: { color: colors.textMuted, fontFamily: fonts.body, fontSize: 10.5, letterSpacing: 0.5 },
  securePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    height: 28,
    borderRadius: radius.pill,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: colors.accentBorder,
  },
  secureText: { color: colors.accent, fontFamily: fonts.bodyBold, fontSize: 11 },
  progress: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.xs,
    paddingBottom: spacing.md,
  },
  progressStep: { alignItems: 'center', gap: 4 },
  stepLine: {
    flex: 1,
    height: 2,
    backgroundColor: colors.glassBorder,
    marginBottom: 16,
    marginHorizontal: 6,
    borderRadius: 1,
  },
  stepLineDone: { backgroundColor: colors.accent },
  progressDot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.glassFill,
  },
  progressDotDone: { backgroundColor: colors.accent, borderColor: colors.accent },
  progressDotOn: {
    backgroundColor: colors.accentButton,
    borderColor: colors.accent,
    shadowColor: colors.accentButton,
    shadowOpacity: 0.45,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  progressNum: { color: colors.textMuted, fontSize: 11, fontFamily: fonts.bodyBold },
  progressNumOn: { color: colors.textOnAccent },
  progressLabel: { color: colors.textMuted, fontSize: 11, fontFamily: fonts.body },
  progressLabelOn: { color: colors.textPrimary, fontFamily: fonts.bodyMedium },
  summaryWrap: { paddingHorizontal: spacing.lg, marginBottom: spacing.sm, gap: spacing.sm },
  summaryBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    borderRadius: radius.md,
    backgroundColor: colors.glassFill,
    borderWidth: 1,
    borderColor: colors.glassBorder,
  },
  thumbStack: { flexDirection: 'row', alignItems: 'center' },
  miniThumb: {
    width: 30,
    height: 30,
    borderRadius: 8,
    overflow: 'hidden',
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: colors.bgElevated,
  },
  fillImg: { width: '100%', height: '100%' },
  summaryBarTitle: { color: colors.textPrimary, fontFamily: fonts.bodyBold, fontSize: 13 },
  summaryBarSub: { color: colors.textMuted, fontFamily: fonts.body, fontSize: 11 },
  summaryBarPrice: { color: colors.accent, fontFamily: fonts.bodyBold, fontSize: 14 },
  summaryCard: { borderRadius: radius.md },
  summaryItems: { gap: spacing.sm },
  summaryItemRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  summaryThumb: { width: 40, height: 40, borderRadius: 8, overflow: 'hidden', backgroundColor: '#FFFFFF' },
  summaryItemName: { color: colors.textPrimary, fontFamily: fonts.bodyMedium, fontSize: 13 },
  summaryItemMeta: { color: colors.textMuted, fontFamily: fonts.body, fontSize: 11.5 },
  summaryItemPrice: { color: colors.textPrimary, fontFamily: fonts.bodyBold, fontSize: 13 },
  scroll: { flex: 1 },
  scrollContent: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxl, gap: spacing.md },
  block: { borderRadius: 20 },
  blockHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  blockNum: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: colors.accentBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  blockNumReady: { backgroundColor: colors.info, borderColor: colors.info },
  blockNumText: { color: colors.accent, fontFamily: fonts.bodyBold, fontSize: 12 },
  blockTitleLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  blockTitleText: { color: colors.textPrimary, fontFamily: fonts.display, fontSize: 16 },
  blockPreview: { color: colors.textMuted, fontFamily: fonts.body, fontSize: 12, marginTop: 2 },
  readyPill: {
    paddingHorizontal: 8,
    height: 22,
    borderRadius: radius.pill,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: colors.accentBorder,
    justifyContent: 'center',
  },
  readyPillText: { color: colors.accent, fontFamily: fonts.bodyBold, fontSize: 10.5 },
  sectionBody: { gap: spacing.sm, marginTop: spacing.md },
  field: { gap: 4 },
  label: { color: colors.textSecondary, fontSize: 12, fontFamily: fonts.bodyMedium },
  labelError: { color: colors.danger },
  input: { height: 46, marginBottom: 0, borderRadius: 12, fontSize: 14 },
  phoneRow: { flexDirection: 'row', gap: spacing.sm },
  prefix: {
    height: 46,
    paddingHorizontal: spacing.md,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    backgroundColor: colors.glassFill,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  prefixFlag: { fontSize: 14 },
  prefixText: { color: colors.textPrimary, fontFamily: fonts.bodyMedium, fontSize: 14 },
  phoneInput: { flex: 1 },
  switchPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.sm + 2,
    borderRadius: radius.md,
    backgroundColor: colors.glassFill,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    marginTop: 2,
  },
  waBadge: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  switchTitle: { color: colors.textPrimary, fontFamily: fonts.bodyMedium, fontSize: 13 },
  switchHint: { color: colors.textMuted, fontFamily: fonts.body, fontSize: 11.5 },
  chipRow: { flexDirection: 'row', gap: 6 },
  chip: {
    flex: 1,
    height: 34,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    backgroundColor: colors.glassFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipActive: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  chipText: { color: colors.textSecondary, fontSize: 12, fontFamily: fonts.bodyMedium },
  chipTextActive: { color: colors.textPrimary, fontFamily: fonts.bodyBold },
  checkCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.glassFill,
    borderWidth: 1,
    borderColor: colors.glassBorder,
  },
  checkCardActive: { borderColor: colors.accentBorder, backgroundColor: colors.accentSoft },
  checkText: { color: colors.textSecondary, fontSize: 12.5, lineHeight: 18, flex: 1 },
  invoiceBox: { gap: spacing.sm, paddingLeft: spacing.md, borderLeftWidth: 2, borderLeftColor: colors.accentBorder },
  segment: {
    flexDirection: 'row',
    gap: 6,
    padding: 4,
    borderRadius: radius.md,
    backgroundColor: colors.glassFill,
    borderWidth: 1,
    borderColor: colors.glassBorder,
  },
  segmentItem: {
    flex: 1,
    height: 36,
    borderRadius: radius.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  segmentActive: { backgroundColor: colors.accentButton },
  segmentDisabled: { opacity: 0.45 },
  segmentText: { color: colors.textSecondary, fontSize: 12.5, fontFamily: fonts.bodyMedium },
  segmentTextActive: { color: colors.textOnAccent, fontFamily: fonts.bodyBold },
  savedCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.sm + 2,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.accentBorder,
    backgroundColor: colors.accentSoft,
  },
  savedIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: 'rgba(158, 206, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  savedLabel: { color: colors.accent, fontFamily: fonts.bodyBold, fontSize: 11.5 },
  savedAddress: { color: colors.textPrimary, fontFamily: fonts.body, fontSize: 12.5 },
  savedUse: { color: colors.accent, fontFamily: fonts.bodyBold, fontSize: 12, paddingHorizontal: 6 },
  twoCol: { flexDirection: 'row', gap: spacing.sm },
  etaRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
  eta: { color: colors.textMuted, fontSize: 11.5, flex: 1 },
  payList: { gap: spacing.sm },
  payCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    backgroundColor: colors.glassFill,
  },
  payCardActive: {
    borderColor: colors.accent,
    borderWidth: 1.5,
    backgroundColor: colors.accentSoft,
  },
  payIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.glassFillStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  payIconActive: {
    backgroundColor: colors.accentButton,
  },
  payTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  payTitle: { color: colors.textPrimary, fontFamily: fonts.bodyBold, fontSize: 14 },
  payTitleActive: { color: colors.textOnAccent },
  payBadge: {
    paddingHorizontal: 7,
    height: 18,
    borderRadius: radius.pill,
    justifyContent: 'center',
    backgroundColor: colors.glassFillStrong,
    borderWidth: 1,
    borderColor: colors.glassBorder,
  },
  payBadgeActive: {
    backgroundColor: colors.accentSoft,
    borderColor: colors.accentBorder,
  },
  payBadgeText: { fontFamily: fonts.bodyBold, fontSize: 10, color: colors.textSecondary },
  payBadgeTextActive: { color: colors.accent },
  payHint: { color: colors.textMuted, fontFamily: fonts.body, fontSize: 12, marginTop: 2 },
  link: { color: colors.accent, textDecorationLine: 'underline' },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: colors.accentBorder,
  },
  noticeIcon: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: colors.glassFillStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  noticeText: { color: colors.textSecondary, fontSize: 12, lineHeight: 17, flex: 1 },
  error: { color: colors.danger, fontSize: 12 },
  footer: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.lg,
    gap: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.glassBorder,
    backgroundColor: colors.bgElevated,
  },
  footerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  footerLabel: { color: colors.textMuted, fontSize: 11.5, fontFamily: fonts.body },
  footerTotal: { color: colors.accent, fontFamily: fonts.bodyBold, fontSize: 21 },
  footerPills: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' },
  freeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    height: 24,
    borderRadius: radius.pill,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: colors.accentBorder,
  },
  freeText: { color: colors.accent, fontSize: 11, fontFamily: fonts.bodyBold },
  methodChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    height: 24,
    borderRadius: radius.pill,
    backgroundColor: colors.glassFillStrong,
    borderWidth: 1,
    borderColor: colors.glassBorder,
  },
  methodChipText: { color: colors.textPrimary, fontSize: 11, fontFamily: fonts.bodyMedium },
  payBtn: { height: 54, borderRadius: 16 },
  line: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4, gap: spacing.sm },
  lineText: { color: colors.textPrimary, fontSize: 13.5 },
  lineDim: { color: colors.textSecondary, fontSize: 13.5 },
  divider: { height: 1, backgroundColor: colors.glassBorder, marginVertical: spacing.sm },
  totalLabel: { color: colors.textPrimary, fontSize: 15, fontFamily: fonts.bodyBold },
  totalValue: { color: colors.accent, fontSize: 16, fontFamily: fonts.bodyBold },
  successWrap: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: spacing.lg, paddingVertical: spacing.xl },
  successCard: { alignItems: 'center', gap: spacing.sm },
  successGlow: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: 'rgba(158, 206, 255, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  successIcon: {
    width: 66,
    height: 66,
    borderRadius: 33,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accentSoft,
    borderWidth: 1.5,
    borderColor: colors.accentBorder,
  },
  successIconPay: {
    backgroundColor: colors.accentSoft,
    borderColor: colors.accent,
  },
  successKicker: {
    color: colors.accent,
    fontFamily: fonts.bodyBold,
    fontSize: 11,
    letterSpacing: 1.6,
  },
  successTitle: { color: colors.textPrimary, fontFamily: fonts.display, fontSize: 24, textAlign: 'center' },
  orderBadge: {
    paddingHorizontal: 14,
    height: 30,
    borderRadius: radius.pill,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: colors.accentBorder,
    justifyContent: 'center',
  },
  successId: { color: colors.accent, fontFamily: fonts.bodyBold, fontSize: 13.5 },
  successReceipt: {
    alignSelf: 'stretch',
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.glassFill,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    marginVertical: spacing.sm,
  },
  successText: { color: colors.textSecondary, fontSize: 13, lineHeight: 19, textAlign: 'center' },
  successActions: { alignSelf: 'stretch', gap: spacing.sm, marginTop: spacing.xs },
  primaryFillBtn: {
    height: 52,
    borderRadius: 16,
    backgroundColor: colors.accentButton,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryFillBtnText: { color: '#FFFFFF', fontSize: 15, fontFamily: fonts.bodyBold },
  secondaryBtn: {
    height: 48,
    borderRadius: 16,
    backgroundColor: colors.glassFill,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: { color: colors.textPrimary, fontSize: 14.5, fontFamily: fonts.bodyMedium },
});
