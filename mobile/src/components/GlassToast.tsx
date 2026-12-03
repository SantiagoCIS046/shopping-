import React, { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { Ionicons } from '@expo/vector-icons';
import { colors, fonts, radius } from '../shop/tokens';
import { fill } from '../theme';

/**
 * Aviso flotante glass con acción opcional. Se oculta solo tras `duration` ms.
 * Va dentro del árbol que lo muestra (p. ej. dentro de un Modal) para quedar encima.
 */
export function GlassToast({
  message,
  actionLabel,
  onAction,
  onHide,
  tone = 'success',
  duration = 3200,
  bottom = 36,
}: {
  message: string | null;
  actionLabel?: string;
  onAction?: () => void;
  onHide: () => void;
  tone?: 'success' | 'error';
  duration?: number;
  bottom?: number;
}) {
  const anim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!message) return undefined;
    Animated.timing(anim, { toValue: 1, duration: 220, useNativeDriver: true }).start();
    const t = setTimeout(() => {
      Animated.timing(anim, { toValue: 0, duration: 220, useNativeDriver: true }).start(() => onHide());
    }, duration);
    return () => clearTimeout(t);
  }, [message, duration, anim, onHide]);

  if (!message) return null;

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[
        styles.wrap,
        { bottom },
        {
          opacity: anim,
          transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }],
        },
      ]}
    >
      <View style={styles.card}>
        <BlurView intensity={40} tint="dark" style={StyleSheet.absoluteFill} />
        <View style={styles.overlay} />
        <Ionicons
          name={tone === 'error' ? 'alert-circle' : 'checkmark-circle'}
          size={18}
          color={tone === 'error' ? colors.danger : colors.success}
        />
        <Text style={styles.text} numberOfLines={2}>
          {message}
        </Text>
        {actionLabel && onAction ? (
          <Pressable accessibilityRole="button" onPress={onAction} hitSlop={8}>
            <Text style={styles.action}>{actionLabel}</Text>
          </Pressable>
        ) : null}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 16, right: 16, alignItems: 'center', zIndex: 200 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    overflow: 'hidden',
    maxWidth: 420,
    width: '100%',
  },
  overlay: { ...fill, backgroundColor: 'rgba(14, 22, 40, 0.72)' },
  text: { flex: 1, color: colors.textPrimary, fontFamily: fonts.bodyMedium, fontSize: 13.5 },
  action: { color: colors.accent, fontFamily: fonts.bodyBold, fontSize: 13.5, fontWeight: '700' },
});
