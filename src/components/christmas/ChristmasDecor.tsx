import React from 'react';
import { StyleSheet, Text, View, ViewStyle } from 'react-native';

import { XMAS } from '../../theme/christmas';

const BULB_COLORS = [XMAS.red, XMAS.gold, XMAS.green, '#E43F98', '#4DA3FF'];

// Filo di lucine colorate (sotto l'intestazione).
export function ChristmasLights({ count = 14, style }: { count?: number; style?: ViewStyle }) {
  return (
    <View pointerEvents="none" style={[styles.lights, style]}>
      <View style={styles.wire} />
      {Array.from({ length: count }).map((_, index) => {
        const drop = Math.sin((index / (count - 1)) * Math.PI * 3) * 4;
        const color = BULB_COLORS[index % BULB_COLORS.length];
        return (
          <View key={index} style={[styles.bulbWrap, { transform: [{ translateY: Math.abs(drop) }, { rotate: `${index % 2 ? 12 : -12}deg` }] }]}>
            <View style={styles.cap} />
            <View style={[styles.bulb, { backgroundColor: color, shadowColor: color }]} />
          </View>
        );
      })}
    </View>
  );
}

// Fiocchi di neve sparsi sullo sfondo (fissi, non coprono i tocchi).
const FLAKES: Array<[number, number, number]> = [
  [6, 3, 14], [22, 9, 10], [41, 2, 12], [63, 7, 16], [84, 4, 11], [93, 12, 13],
  [12, 22, 12], [33, 28, 9], [55, 24, 14], [77, 30, 10], [90, 36, 15],
  [4, 44, 11], [27, 49, 15], [48, 46, 10], [70, 52, 12], [88, 58, 10],
  [15, 64, 14], [38, 69, 11], [60, 66, 15], [82, 72, 12],
  [8, 82, 10], [30, 86, 13], [52, 90, 11], [74, 84, 14], [94, 92, 10],
];
export function SnowLayer() {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {FLAKES.map(([left, top, size], index) => (
        <Text key={index} style={[styles.flake, { left: `${left}%`, top: `${top}%`, fontSize: size, opacity: 0.55 + (index % 3) * 0.15 }]}>❄</Text>
      ))}
    </View>
  );
}

// Neve sul bordo alto della barra in basso, con piccole gocce che scendono.
export function SnowCap() {
  const drips = [9, 14, 7, 12, 10, 0, 0, 0, 11, 8, 14, 9, 12];
  return (
    <View pointerEvents="none" style={styles.snowCap}>
      <View style={styles.snowBand} />
      <View style={styles.dripRow}>
        {drips.map((size, index) => (
          <View key={index} style={{ flex: 1, alignItems: 'center' }}>
            {size ? <View style={[styles.drip, { height: size + 6, width: 12 + (index % 3) * 4 }]} /> : null}
          </View>
        ))}
      </View>
    </View>
  );
}

// Strisce bianche e rosse da bastoncino di zucchero.
export function CandyStripes() {
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]}>
      {Array.from({ length: 9 }).map((_, index) => (
        <View key={index} style={[styles.stripe, { left: -40 + index * 18 }]} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  lights: { height: 30, flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 6, marginTop: -4, marginBottom: 6 },
  wire: { position: 'absolute', left: 0, right: 0, top: 4, height: 2, borderRadius: 2, backgroundColor: '#2F5E45' },
  bulbWrap: { alignItems: 'center', marginTop: 2 },
  cap: { width: 6, height: 5, borderRadius: 1.5, backgroundColor: '#3D5A4A' },
  bulb: { width: 10, height: 15, borderRadius: 6, shadowOpacity: 0.8, shadowRadius: 6, shadowOffset: { width: 0, height: 0 }, elevation: 3 },
  flake: { position: 'absolute', color: XMAS.flake },
  snowCap: { position: 'absolute', left: 22, right: 22, top: 0, height: 24 },
  snowBand: { height: 6, borderBottomLeftRadius: 6, borderBottomRightRadius: 6, backgroundColor: XMAS.snow },
  dripRow: { flexDirection: 'row', marginTop: -2 },
  drip: { backgroundColor: XMAS.snow, borderBottomLeftRadius: 10, borderBottomRightRadius: 10 },
  stripe: { position: 'absolute', top: -30, bottom: -30, width: 6, backgroundColor: 'rgba(255,255,255,0.45)', transform: [{ rotate: '35deg' }] },
});
