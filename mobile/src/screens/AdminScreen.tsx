import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/types';
import { colors, fonts, spacing } from '../shop/tokens';

/**
 * Pantalla del administrador. Por ahora está vacía: el diseño y el contenido
 * se definirán después. El botón "Tienda" lleva a la tienda de clientes.
 */
export function AdminScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <Pressable
          onPress={() => navigation.navigate('Main', { screen: 'Tienda' })}
          style={styles.backButton}
          accessibilityRole="button"
          accessibilityLabel="Ir a la tienda"
        >
          <Ionicons name="storefront-outline" size={18} color={colors.accent} />
          <Text style={styles.backText}>Tienda</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.glassBorder,
  },
  backButton: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 44 },
  backText: { color: colors.accent, fontFamily: fonts.bodyMedium, fontSize: 14 },
});
