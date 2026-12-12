import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';

import { useIsBajujuBlacklisted } from '../../hooks/useBajujuBlacklist';
import { BAJUJU_COLORS, BAJUJU_FONTS } from '../../theme/bajujuTheme';

const LABEL = 'BAJUJU';
// Rosa abat-jour (cipria tenue) per il cerchio degli admin; testo rosa scuro per leggerlo bene.
const RING_COLOR = '#F4C2C2';
const RING_TEXT_COLOR = '#9E4A5E';

type BajujuAdminRingProps = {
  // Diametro della foto che sta dentro al cerchio.
  size: number;
  isAdmin: boolean;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  // Se la persona è nella mia blacklist personale, la foto ha un cerchio nero (lo vedo solo io).
  userId?: string | null;
};

// Cerchio rosa abat-jour con "BAJUJU" scritto sul bordo e stellina: fa riconoscere gli admin ovunque c'è la loro foto.
// Se l'utente non è admin restituisce la foto così com'è.
export function BajujuAdminRing({ size, isAdmin, children, style, userId }: BajujuAdminRingProps) {
  const blacklisted = useIsBajujuBlacklisted(userId);

  if (!isAdmin && blacklisted) {
    const blackRing = Math.min(8, Math.max(3, Math.round(size * 0.09)));
    const blackOuter = size + blackRing * 2;
    return (
      <View
        style={[
          styles.blacklistRing,
          { width: blackOuter, height: blackOuter, borderRadius: blackOuter / 2 },
          style,
        ]}
        accessibilityLabel="Utente nella tua blacklist"
      >
        {children}
      </View>
    );
  }

  if (!isAdmin) {
    return style ? <View style={style}>{children}</View> : <>{children}</>;
  }

  const ring = Math.min(22, Math.max(9, Math.round(size * 0.24)));
  const outer = size + ring * 2;
  const center = outer / 2;
  const letterRadius = size / 2 + ring / 2;
  const fontSize = Math.max(6, ring * 0.72);
  const letterStep = (fontSize * 0.95) / letterRadius;
  const badge = Math.min(34, Math.max(14, Math.round(size * 0.36)));
  const badgeOffset = center + (outer / 2) * 0.72 - badge / 2;

  return (
    <View
      style={[{ width: outer, height: outer }, style]}
      accessibilityLabel="Admin Bajuju"
    >
      <View style={[styles.ring, { width: outer, height: outer, borderRadius: outer / 2 }]}>
        {children}
      </View>

      {LABEL.split('').map((letter, index) => {
        const angle = (index - (LABEL.length - 1) / 2) * letterStep;
        return (
          <Text
            key={`${letter}-${index}`}
            allowFontScaling={false}
            style={[
              styles.letter,
              {
                width: ring,
                height: ring,
                lineHeight: ring,
                fontSize,
                left: center + letterRadius * Math.sin(angle) - ring / 2,
                top: center - letterRadius * Math.cos(angle) - ring / 2,
                transform: [{ rotate: `${angle}rad` }],
              },
            ]}
          >
            {letter}
          </Text>
        );
      })}

      <View
        style={[
          styles.badge,
          { width: badge, height: badge, borderRadius: badge / 2, left: badgeOffset, top: badgeOffset },
        ]}
      >
        <Ionicons name="star" size={Math.round(badge * 0.55)} color={RING_TEXT_COLOR} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  blacklistRing: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#111111',
  },
  ring: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: RING_COLOR,
  },
  letter: {
    position: 'absolute',
    textAlign: 'center',
    includeFontPadding: false,
    color: RING_TEXT_COLOR,
    fontFamily: BAJUJU_FONTS.bold,
  },
  badge: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: BAJUJU_COLORS.white,
    backgroundColor: RING_COLOR,
  },
});
