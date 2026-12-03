import React, { useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { PrimaryButton } from './PrimaryButton';
import { getPaymentLink } from '../api/payments';
import { colors, spacing } from '../shop/tokens';

/** Genera un enlace de pago NUEVO para un pedido pendiente (cada enlace sirve para un solo intento). */
export function PayAgainButton({ orderNumber }: { orderNumber: string }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const payAgain = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const { url } = await getPaymentLink(orderNumber);
      await Linking.openURL(url);
    } catch {
      setMsg('No pudimos abrir el pago. Intenta de nuevo.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.wrap}>
      <PrimaryButton title="Ir a pagar en Wompi" onPress={payAgain} loading={busy} />
      {msg ? <Text style={styles.feedback}>{msg}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: spacing.sm, gap: spacing.xs },
  feedback: { color: colors.danger, fontSize: 12.5 },
});
