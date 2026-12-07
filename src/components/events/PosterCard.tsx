import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';
import { ImageSourcePropType, Pressable, StyleSheet, Text, View } from 'react-native';

import { PROMO_GOLD } from '../../lib/promotedEvents';
import { EventCardImage } from './EventCardImage';

const MONTHS = ['GEN', 'FEB', 'MAR', 'APR', 'MAG', 'GIU', 'LUG', 'AGO', 'SET', 'OTT', 'NOV', 'DIC'];

// "2026-12-09" → { day: '9', month: 'DIC' }
export function posterDateFromIso(value?: string | null) {
  const match = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  return { day: String(Number(match[3])), month: MONTHS[Number(match[2]) - 1] || '' };
}

type Props = {
  photoUrl?: string;
  fallback?: ImageSourcePropType;
  width?: number | `${number}%`;
  height: number;
  date?: { day: string; month: string } | null;
  kicker?: string;
  title: string;
  meta?: string;
  pill?: string;
  promoted?: boolean;
  topRight?: string;
  accessibilityLabel: string;
  onPress: () => void;
  children?: React.ReactNode;
};

// Scheda "poster" Bajuju: foto intera, sfumatura scura, data in alto, titolo bianco sopra la foto.
export function PosterCard({ photoUrl, fallback, width, height, date, kicker, title, meta, pill, promoted, topRight, accessibilityLabel, onPress, children }: Props) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} onPress={onPress} style={({ pressed }) => [styles.poster, { width: width ?? '100%', height }, promoted && styles.promo, pressed && { opacity: 0.9 }]}>
      {photoUrl || fallback ? <EventCardImage uri={String(photoUrl || '')} fallback={fallback} style={StyleSheet.absoluteFill as any} resizeMode="cover" /> : null}
      <LinearGradient colors={['rgba(20,4,12,0.05)', 'rgba(20,4,12,0.35)', 'rgba(20,4,12,0.95)']} locations={[0, 0.4, 1]} style={StyleSheet.absoluteFill} />
      <View style={styles.top}>
        {date ? (
          <View style={[styles.dateBadge, promoted && styles.dateBadgePromo]}>
            <Text maxFontSizeMultiplier={1.15} style={styles.day}>{date.day}</Text>
            <Text maxFontSizeMultiplier={1.15} style={styles.month}>{date.month}</Text>
          </View>
        ) : <View />}
        <View style={styles.topRight}>
          {promoted ? <Text maxFontSizeMultiplier={1.15} style={styles.premium}>PREMIUM</Text> : null}
          {topRight ? <Text maxFontSizeMultiplier={1.15} style={styles.chip}>{topRight}</Text> : null}
        </View>
      </View>
      {children}
      <View style={styles.bottom}>
        {kicker ? <Text maxFontSizeMultiplier={1.15} style={styles.kicker} numberOfLines={1}>{kicker}</Text> : null}
        <Text maxFontSizeMultiplier={1.15} style={styles.title} numberOfLines={2}>{title}</Text>
        {meta ? <Text maxFontSizeMultiplier={1.15} style={styles.meta} numberOfLines={1}>{meta}</Text> : null}
        {pill ? <View style={styles.pill}><Text maxFontSizeMultiplier={1.15} style={styles.pillText} numberOfLines={1}>{pill}</Text></View> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  poster: { borderRadius: 26, overflow: 'hidden', backgroundColor: '#4B0C2D', justifyContent: 'space-between' },
  promo: { borderWidth: 3, borderColor: PROMO_GOLD },
  top: { position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', padding: 10 },
  topRight: { alignItems: 'flex-end', gap: 6 },
  dateBadge: { width: 50, paddingVertical: 5, borderRadius: 16, backgroundColor: '#FFFFFF', alignItems: 'center' },
  dateBadgePromo: { backgroundColor: '#FFF6D8' },
  day: { color: '#4B0C2D', fontFamily: 'FredokaBold', fontSize: 22, lineHeight: 24 },
  month: { color: '#E43F98', fontFamily: 'FredokaBold', fontSize: 11, letterSpacing: 1 },
  premium: { overflow: 'hidden', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: PROMO_GOLD, color: '#FFFFFF', fontFamily: 'FredokaBold', fontSize: 11, letterSpacing: 1.2 },
  chip: { overflow: 'hidden', paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, backgroundColor: 'rgba(20,4,12,0.55)', color: '#FFFFFF', fontFamily: 'FredokaSemiBold', fontSize: 12 },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: 14, gap: 2 },
  kicker: { color: '#FFB3D9', fontFamily: 'FredokaBold', fontSize: 11, letterSpacing: 1.1 },
  title: { color: '#FFFFFF', fontFamily: 'FredokaBold', fontSize: 20, lineHeight: 23, letterSpacing: -0.3 },
  meta: { color: 'rgba(255,255,255,0.85)', fontFamily: 'FredokaMedium', fontSize: 13 },
  pill: { alignSelf: 'flex-start', marginTop: 6, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: '#E43F98' },
  pillText: { color: '#FFFFFF', fontFamily: 'FredokaSemiBold', fontSize: 12 },
});
