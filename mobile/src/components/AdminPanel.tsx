import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/types';
import { GlassCard } from './GlassCard';
import { PrimaryButton } from './PrimaryButton';
import { colors, fonts, spacing } from '../shop/tokens';

/**
 * Acceso al panel de administración desde el perfil (solo para ADMIN_EMAILS).
 * El panel completo (pedidos, productos, categorías, usuarios y ventas) está en la pantalla Admin.
 */
export function AdminPanel() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  return (
    <GlassCard>
      <Text style={styles.title}>Administración</Text>
      <Text style={styles.text}>
        Pedidos con dirección y monto, productos y precios, categorías, usuarios y ventas.
      </Text>
      <PrimaryButton title="Abrir panel" onPress={() => navigation.navigate('Admin')} />
    </GlassCard>
  );
}

const styles = StyleSheet.create({
  title: {
    color: colors.textPrimary,
    fontFamily: fonts.display,
    fontSize: 18,
    marginBottom: spacing.xs,
  },
  text: {
    color: colors.textSecondary,
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 19,
    marginBottom: spacing.md,
  },
});
